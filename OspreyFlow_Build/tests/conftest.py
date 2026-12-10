"""Repo-wide pytest fixtures.

The OIDC fixtures below back every test that needs a real, signed bearer
token against `services/api/auth.py`'s `PrincipalResolver` — an RSA
keypair plus a loopback HTTP server serving the resulting JWKS document.
`PyJWKClient` (the underlying OIDC client) rejects any URI scheme but
`http`/`https`, so this is a real ephemeral HTTP server, not a `file://`
URL — see `services/api/auth.py`'s module docstring for why.

`token_exchange_url` (`06_DECISIONS.md` ADR-043, Phase 8 Stage 1) is the same class of fixture
for `PrincipalResolver.resolve_for_owner` — a real, loopback, ephemeral HTTP server implementing
enough of RFC 8693's token endpoint to exercise the real request/refusal/response shapes, not a
mock of the Python method. See `services/api/auth.py`'s own module docstring for exactly what is
and isn't replicated relative to a full Keycloak deployment.
"""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from functools import partial
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

# The owner's answer of 1 November 2026: no test run reaches a live deployment on this machine
# (ports 2480, 5432, 80, 8080, 8081), refused at start-up and at every connection.
from tests.port_guard import outside_reserved, pytest_configure, pytest_report_header  # noqa: F401

# `pytest.mark.store`, enforced at the connection (admin's T1 part 2): an unmarked test that reaches a store's port is
# reported, or failed with OSPREY_STORE_MARK=fail (tests/store_mark.py).
# A test that calls the docker CLI skips at once, in words, where local stacks are off (T2,
# tests/local_docker_guard.py).
# tests.worker_isolation: each pytest-xdist worker its own stores (admin T1 part 4); a no-op without -n.
# tests.clock_skew: OSPREY_TEST_CLOCK_SKEW_SECONDS moves the clock past collection (CO2b); a no-op unset.
# tests.faulthandler_timeout: pytest.mark.faulthandler_timeout(seconds), one slow test's own stack-dump timeout in place
# of pytest.ini's 300 s (0.7.5 UX item 3); a no-op for a test without the mark.
pytest_plugins = [
    "tests.store_mark",
    "tests.local_docker_guard",
    "tests.worker_isolation",
    "tests.clock_skew",
    "tests.faulthandler_timeout",
]


@pytest.fixture(autouse=True)
def _no_test_gives_a_real_folder_to_the_conduit(monkeypatch: pytest.MonkeyPatch) -> None:
    """`harness.ingest_uploads` (ADR-114 Amendment 33) changes a host folder's owner through Docker
    before every `up`, on Linux only. Run on a Linux CI runner by a test that drives `apply`,
    `refresh` or `update` for some other reason, it would make real folders (as root, where the
    runner is root) and add a command that test never meant to stand in for. Every test therefore
    runs as on Docker Desktop, where the step does nothing; `tests/harness/test_ingest_uploads.py`
    turns Linux back on, against its own stand-in for the kernel and Docker Engine."""
    try:
        from harness import ingest_uploads
    except ImportError:  # a suite run without the harness on its path
        return
    monkeypatch.setattr(ingest_uploads, "DOCKER_ENFORCES_OWNERSHIP", False)


@pytest.fixture(autouse=True)
def _no_test_moves_a_real_deployments_stores(monkeypatch: pytest.MonkeyPatch) -> None:
    """`harness.store_volumes` (ADR-114 Amendment 35) asks Docker for the deployment's containers
    before every `up` that follows a re-render, and moves their data. A test that drives `apply`,
    `refresh`, `update` or `start` for another reason must never reach this machine's own Docker, so
    the move is off; `tests/harness/test_store_volumes.py` and the wiring tests turn it on against
    their own stand-in for Docker."""
    try:
        from harness import store_volumes
    except ImportError:  # a suite run without the harness on its path
        return
    monkeypatch.setattr(store_volumes, "ENABLED", False)


class _UnitsOfTestsNotAboutUnits:
    """The organisation's units for a test that starts no lifespan, is not about units, and gives
    the app no store of its own: every unit is declared. `get_principal` fails closed without a
    store (`app._with_declared_unit`, the access lane's N3), so without this such a test's every
    principal would open nothing. A test about units sets its own store (`InMemoryOrgUnitStore`,
    or the real one through the lifespan), which replaces this for its run."""

    async def is_declared(self, name: str | None) -> bool:
        return bool(name)


@pytest.fixture(autouse=True)
def _units_for_tests_not_about_units() -> Iterator[None]:
    import sys

    module = sys.modules.get("services.api.app")
    if module is None or getattr(module.app.state, "org_units", None) is not None:
        yield
        return
    module.app.state.org_units = _UnitsOfTestsNotAboutUnits()
    try:
        yield
    finally:
        if isinstance(getattr(module.app.state, "org_units", None), _UnitsOfTestsNotAboutUnits):
            module.app.state.org_units = None


@pytest.fixture(autouse=True, scope="session")
def _the_cloud_platform_renderer_kept_tested_without_its_refusal() -> Iterator[None]:
    """The cloud-platform shape is out of 0.7.5 (the owner's ruling F1 of 1 December 2026): the
    page service, every deployment's front end, has no sign-in there, so the product refuses every
    render of the shape, in words (`harness.cloud_platform._page_service_cannot_sign_in`). Its
    renderer stays, for the release that gives the page service organisation sign-in, and so do its
    tests: the session runs with that one refusal taken out (session-wide, so a module's own
    rendered fixture is covered too), and the rest of the renderer (its policies, its egress, its
    Ingress, its images) stays tested while no deployment can reach it. A test of the refusal
    itself is marked `cloud_platform_refused` and runs with it in place
    (`_the_cloud_platform_refusal_for_a_marked_test`)."""
    try:
        from harness import cloud_platform
    except ImportError:  # a suite run without the harness on its path
        yield
        return
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(cloud_platform, "_page_service_cannot_sign_in", lambda config: None)
        yield


@pytest.fixture(autouse=True)
def _the_cloud_platform_refusal_for_a_marked_test(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The refusal put back, for a test marked `cloud_platform_refused`."""
    if request.node.get_closest_marker("cloud_platform_refused") is None:
        return
    from harness import cloud_platform, page_addresses

    monkeypatch.setattr(
        cloud_platform, "_page_service_cannot_sign_in", lambda config: page_addresses.require(config)
    )


DEFAULT_KID = "test-signing-key-1"
TOKEN_EXCHANGE_CLIENT_ID = "conduit-service-account"
TOKEN_EXCHANGE_CLIENT_SECRET = "test-client-secret"  # noqa: S105 - test fixture only


@pytest.fixture
def keypair() -> tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return private_key, private_key.public_key()


@pytest.fixture
def jwks_dir(tmp_path: Path) -> Iterator[tuple[Path, str]]:
    """A loopback HTTP server rooted at `tmp_path`, serving whatever
    `jwks.json` it finds there fresh on every request — a test can
    overwrite the file mid-test (a key-rotation scenario) and the next
    fetch sees the new content, the same as a real JWKS endpoint's
    content changing without the server restarting."""
    handler = partial(SimpleHTTPRequestHandler, directory=str(tmp_path))
    server = outside_reserved(lambda: ThreadingHTTPServer(("127.0.0.1", 0), handler))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address[0], server.server_address[1]
        yield tmp_path, f"http://{host}:{port}/jwks.json"
    finally:
        server.shutdown()
        thread.join()


@pytest.fixture
def jwks_url(
    jwks_dir: tuple[Path, str], keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> str:
    directory, url = jwks_dir
    _, public_key = keypair
    jwk = RSAAlgorithm.to_jwk(public_key, as_dict=True)
    jwk["kid"] = DEFAULT_KID
    jwk["use"] = "sig"
    jwk["alg"] = "RS256"
    (directory / "jwks.json").write_text(json.dumps({"keys": [jwk]}))
    return url


def sign_token(
    private_key: rsa.RSAPrivateKey, claims: dict[str, object], *, kid: str = DEFAULT_KID
) -> str:
    return jwt.encode(claims, private_key, algorithm="RS256", headers={"kid": kid})


class TokenExchangeRegistry:
    """The mutable per-test state a `token_exchange_url` handler reads on every request —
    `subject -> claims` for a subject the exchange should succeed for, absent or explicitly
    `None` for one it should refuse (`06_DECISIONS.md` ADR-044's own "refused" case: a disabled
    or unknown account, distinct from the server being unreachable at all, which a test gets by
    pointing `oidc_token_exchange_url` at a closed port instead of using this fixture)."""

    def __init__(self) -> None:
        self.subjects: dict[str, dict[str, object]] = {}
        #: Claims for this client's *own* token, returned by the `client_credentials` grant. The
        #: resolver needs one as the exchange's `subject_token`; it is never resolved into a
        #: `Principal`, so the claim set only has to be signable.
        self.client_claims: dict[str, object] = {
            "sub": "osprey-conduit",
            "clearance": "OFFICIAL",
            "org_unit": "conduit",
            "receivable_handling_codes": [],
            "roles": ["service-account"],
        }

    def register(self, principal_id: str, claims: dict[str, object]) -> None:
        self.subjects[principal_id] = claims

    def disable(self, principal_id: str) -> None:
        self.subjects.pop(principal_id, None)


def _make_token_exchange_handler(
    registry: TokenExchangeRegistry, private_key: rsa.RSAPrivateKey
) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002 - stdlib signature
            pass  # quiet by default, matching SimpleHTTPRequestHandler's own test usage elsewhere

        def do_POST(self) -> None:  # noqa: N802 - stdlib handler method name
            length = int(self.headers.get("Content-Length", "0"))
            body = parse_qs(self.rfile.read(length).decode())
            grant_type = body.get("grant_type", [None])[0]
            client_id = body.get("client_id", [None])[0]
            client_secret = body.get("client_secret", [None])[0]
            requested_subject = body.get("requested_subject", [None])[0]

            def _error(status: int, error: str) -> None:
                payload = json.dumps({"error": error}).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            valid_client = (
                client_id == TOKEN_EXCHANGE_CLIENT_ID
                and client_secret == TOKEN_EXCHANGE_CLIENT_SECRET
            )

            # `client_credentials` is served because a real token endpoint serves it and the
            # resolver needs its own token as the exchange's `subject_token` — RFC 8693 §2.1 makes
            # that field REQUIRED, and this fixture previously accepted an exchange without it,
            # which is exactly why the omission survived until it was run against a real Keycloak
            # (06_DECISIONS.md ADR-043's amendment, 24 September 2026). A fixture that accepts a
            # request the real server rejects is worse than no fixture: it makes the wrong thing
            # look tested.
            if grant_type == "client_credentials":
                if not valid_client:
                    _error(401, "invalid_client")
                    return
                token = sign_token(private_key, dict(registry.client_claims))
                payload = json.dumps({"access_token": token, "token_type": "Bearer"}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return

            if grant_type != "urn:ietf:params:oauth:grant-type:token-exchange":
                _error(400, "unsupported_grant_type")
                return
            if not valid_client:
                _error(401, "invalid_client")
                return
            if not body.get("subject_token", [None])[0]:
                # A real Keycloak refuses this outright. The fixture now does too.
                _error(400, "invalid_request")
                return
            claims = registry.subjects.get(requested_subject or "")
            if claims is None:
                # Same OAuth2-shaped refusal for "never registered" and "explicitly disabled" —
                # `TokenExchangeRegistry.disable` removes the entry rather than flagging it, since
                # the IdP's own real refusal looks identical either way from the caller's side.
                _error(400, "invalid_grant")
                return
            token = sign_token(private_key, dict(claims))
            payload = json.dumps({"access_token": token, "token_type": "Bearer"}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    return Handler


@pytest.fixture
def token_exchange_registry() -> TokenExchangeRegistry:
    return TokenExchangeRegistry()


@pytest.fixture
def token_exchange_url(
    token_exchange_registry: TokenExchangeRegistry,
    keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey],
) -> Iterator[str]:
    """A real, loopback, ephemeral RFC-8693-shaped token endpoint — `06_DECISIONS.md` ADR-043.
    Signs with the same keypair `jwks_url` publishes, so a token this endpoint issues verifies
    against that same fixture's own JWKS document without a second keypair to keep in sync."""
    private_key, _ = keypair
    handler = _make_token_exchange_handler(token_exchange_registry, private_key)
    server = outside_reserved(lambda: ThreadingHTTPServer(("127.0.0.1", 0), handler))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address[0], server.server_address[1]
        yield f"http://{host}:{port}/token-exchange"
    finally:
        server.shutdown()
        thread.join()


def default_claims(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "sub": "analyst-1",
        "clearance": "OFFICIAL",
        "org_unit": "unit-1",
        "receivable_handling_codes": [],
        "roles": ["analyst"],
        "iat": int(time.time()),
        "exp": int(time.time()) + 300,
    }
    base.update(overrides)
    return base


def pytest_sessionfinish(session: pytest.Session, exitstatus: int) -> None:
    """**The conformance fixture must not leave a database behind, and now something checks.**

    Round 13bb, 27 September 2026. `packages/adapters/graph_arcadedb/testing.py`'s per-test
    teardown has always dropped the database it created, in a `finally` — and that invariant was
    stated in a docstring and exercised by nothing, which is why round 13 could only *suspect*
    that a full `make test-all` accumulated `conformance_*` databases and exhausted the server.
    Measured, it does not: the count never exceeded one at a time, and the real cause was a 6GB
    JVM heap (`harness/profiles.py` has the server's own log). The hypothesis was reasonable and
    unfalsifiable; this makes it falsifiable either way, for a few lines.

    A no-op for any session that never used the fixture, which is every run of `make test` — it
    asserts against the names *this process* created, never a count of what is on the server, so
    it is correct under concurrency and needs no ArcadeDB connection to decide.
    """
    from adapters.graph_arcadedb.testing import (
        LeakedConformanceDatabasesError,
        assert_no_leaked_conformance_databases,
    )

    try:
        assert_no_leaked_conformance_databases()
    except LeakedConformanceDatabasesError as leaked:
        # Reported *and* failed: a session that leaks is not a green run, and
        # `pytest_sessionfinish` is past the point where a raise would be attributed to any one
        # test — so it is printed and the exit status is set, rather than thrown into the void.
        print(f"\nERROR: {leaked}")
        session.exitstatus = pytest.ExitCode.TESTS_FAILED


@pytest.fixture(autouse=True)
def _ingest_root_for_tests(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """A recipe's source is read only from inside `OSPREY_INGEST_ROOT` (`studio_profile._confined`,
    the security review of 18 October 2026). Most tests read a temporary file or an in-repo
    fixture and are not about where a source may live, so the root is the whole filesystem for
    them unless a test sets its own — `tests/services/api/test_source_confinement.py` does, and
    proves the refusals with a real root."""
    monkeypatch.setenv("OSPREY_INGEST_ROOT", str(tmp_path))
