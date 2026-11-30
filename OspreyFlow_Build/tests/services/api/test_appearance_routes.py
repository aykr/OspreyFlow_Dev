"""*Admin › Themes*' two Conduit routes (`06_DECISIONS.md` ADR-152 Amendment 6; Scenario TH, rows TH1
to TH8 and TH11, slice AD4a1), through the real app, the real `get_principal` and the real right
check:

- `PUT /v1/appearance` is behind `administer_system` alone (rule 4): refused, and nothing written,
  for a person holding every other administration right, for no bearer and for a bearer the Conduit
  does not know;
- `GET /v1/appearance` answers before sign-in, the same bytes to everyone, a fixed list of keys and
  nothing of who, when or where (X8's two tests);
- `brand` and `govuk_identity` are refused in words, and so is a value outside its limits;
- the file replaces `osprey.yaml`'s Themes keys whole, and one that does not validate is not
  served.

The principal is resolved by the real `get_principal` from a stand-in resolver (`_Resolver`), which
refuses a token it does not know exactly as the real one does (`PrincipalResolutionError`, a 401):
no `dependency_overrides`, so a route declared without a principal is not given one here.
"""

from __future__ import annotations

import json
import logging
import stat
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app
from services.api.appearance_admin import (
    APPEARANCE_FILE,
    IDENTITY_WORDS,
    AppearanceAdmin,
    AppearanceFile,
)

from principal_auth import PrincipalResolutionError
from tests.services.api.test_appearance_admin import InMemoryAudit
from schemas.deployment import AppearanceConfig
from schemas.domain import Principal

ADMIN = Principal(id="admin-1", clearance="OFFICIAL", org_unit="u", roles=["osprey-admin"])
SYSTEM_ONLY = Principal(
    id="sys-1", clearance="OFFICIAL", org_unit="u", roles=["right:administer_system"]
)
#: Every administration right but `administer_system`, granted singly.
EVERY_OTHER_ADMIN_RIGHT = Principal(
    id="admin-2",
    clearance="OFFICIAL",
    org_unit="u",
    roles=[
        f"right:{r}" for r in ("manage_people", "manage_models", "manage_geospatial", "read_audit")
    ],
)
TOKENS = {"admin-token": ADMIN, "system-token": SYSTEM_ONLY, "other-token": EVERY_OTHER_ADMIN_RIGHT}

#: The fixed list of keys the public read answers (Amendment 6 point 7), written here, never read
#: from the model, so a field added to the model is a red here until this list is changed on
#: purpose. `banner_text` only when set.
TOLD_KEYS = {"brand", "govuk_identity", "service_name", "organisation", "phase"}
TOLD_KEYS_WITH_BANNER = TOLD_KEYS | {"banner_text"}

INSTALLED = AppearanceConfig(
    brand="govuk",
    service_name="Supplier deliveries",
    organisation="A UK government department",
    phase="beta",
    banner_text="Orders placed here are synthetic.",
)
#: A whole Themes set, as the form always sends it.
CHANGED = {
    "service_name": "Order tracking",
    "organisation": "Deliveries unit",
    "phase": "live",
    "banner_text": "Deliveries are shown by the day.",
}


class _Resolver:
    """As the real resolver answers: a principal for a token it knows, `PrincipalResolutionError`
    (which `get_principal` turns into a 401) for any other."""

    async def resolve_principal(self, token: str) -> Principal:
        try:
            return TOKENS[token]
        except KeyError:
            raise PrincipalResolutionError("the token is not valid") from None


class World:
    def __init__(self, tmp_path: Path, installed: AppearanceConfig = INSTALLED) -> None:
        self.folder = tmp_path / "appearance-settings"
        self.file = self.folder / APPEARANCE_FILE
        self.audit = InMemoryAudit()
        self.admin = AppearanceAdmin(
            installed=installed, settings_file=AppearanceFile(self.folder), audit=self.audit
        )

    def stamp(self) -> tuple[bool, bytes]:
        return (self.file.exists(), self.file.read_bytes() if self.file.exists() else b"")


@pytest.fixture
def world(tmp_path: Path) -> Iterator[World]:
    held = {k: getattr(app.state, k, None) for k in ("appearance_admin", "principal_resolver")}
    w = World(tmp_path)
    app.state.appearance_admin = w.admin
    app.state.principal_resolver = _Resolver()
    app.dependency_overrides.clear()
    yield w
    for key, value in held.items():
        setattr(app.state, key, value)


def _client(token: str | None = None) -> TestClient:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return TestClient(app, headers=headers, raise_server_exceptions=False)


def _put(token: str | None, body: object) -> Any:
    return _client(token).put("/v1/appearance", content=json.dumps(body))


# --- TH1, TH2: the write's access control ----------------------------------------------------------


def test_only_a_holder_of_administer_system_changes_the_appearance(world: World) -> None:
    """TH1 (X8's test): a person with every other administration right is refused, in the right's
    words, and nothing is written; a holder of `administer_system` alone changes it."""
    refused = _put("other-token", CHANGED)
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "administer_system"}
    assert world.stamp() == (False, b"")
    assert not world.folder.exists() or list(world.folder.iterdir()) == []

    changed = _put("system-token", CHANGED)
    assert changed.status_code == 200, changed.text
    assert {k: changed.json()[k] for k in CHANGED} == CHANGED
    assert world.file.exists()


@pytest.mark.parametrize("token", [None, "a-token-nobody-issued"], ids=["no-bearer", "unknown"])
def test_a_change_with_no_sign_in_is_refused_and_writes_nothing(world: World, token: str | None) -> None:
    """TH2: no bearer, or one the Conduit does not know, is a 401, and nothing is written."""
    refused = _put(token, CHANGED)
    assert refused.status_code == 401, refused.text
    assert world.stamp() == (False, b"")
    # And with a file already there, it stays as it was, byte for byte.
    assert _put("admin-token", CHANGED).status_code == 200
    before = world.stamp()
    assert _put(token, {**CHANGED, "phase": "alpha"}).status_code == 401
    assert world.stamp() == before


# --- TH3, TH4: the public read -----------------------------------------------------------------


def test_the_public_appearance_read_carries_only_the_presentational_settings(world: World) -> None:
    """TH3 (X8's test): the same bytes with no bearer, an unknown bearer and to an administrator;
    exactly the fixed keys, whatever else a file edited by hand holds."""
    callers = [None, "a-token-nobody-issued", "admin-token"]
    answers = [_client(t).get("/v1/appearance") for t in callers]
    assert [a.status_code for a in answers] == [200, 200, 200]
    assert len({a.content for a in answers}) == 1, "a caller is told something the others are not"
    body = answers[0].json()
    assert set(body) == TOLD_KEYS_WITH_BANNER
    assert body == {
        "brand": "govuk",
        "govuk_identity": False,
        "service_name": "Supplier deliveries",
        "organisation": "A UK government department",
        "phase": "beta",
        "banner_text": "Orders placed here are synthetic.",
    }

    # Once changed: the file's values, the same for all three, the same keys.
    assert _put("admin-token", CHANGED).status_code == 200
    answers = [_client(t).get("/v1/appearance") for t in callers]
    assert len({a.content for a in answers}) == 1
    assert set(answers[0].json()) == TOLD_KEYS_WITH_BANNER

    # A key the list does not hold, written into the file by hand (with the Themes keys valid
    # beside it), is never answered: the file then does not validate, and is not served whole.
    raw = world.file.read_text(encoding="utf-8")
    world.file.write_text(raw + "audit_last_by: admin-1\nnote: planted by hand\n", encoding="utf-8")
    body = _client().get("/v1/appearance").json()
    assert set(body) == TOLD_KEYS_WITH_BANNER
    assert "admin-1" not in json.dumps(body) and "planted" not in json.dumps(body)


def test_a_banner_left_unset_is_not_answered(tmp_path: Path) -> None:
    """`banner_text` is left out when unset, as `AppearanceConfig.told()` leaves it."""
    held = {k: getattr(app.state, k, None) for k in ("appearance_admin", "principal_resolver")}
    app.state.appearance_admin = World(tmp_path, AppearanceConfig()).admin
    try:
        body = _client().get("/v1/appearance").json()
    finally:
        for key, value in held.items():
            setattr(app.state, key, value)
    assert set(body) == TOLD_KEYS
    assert body == {
        "brand": "ospreyflow", "govuk_identity": False, "service_name": None,
        "organisation": None, "phase": "none",
    }  # fmt: skip


def test_the_public_appearance_read_names_no_person_and_no_time(world: World) -> None:
    """TH4 (Amendment 6's test): after a change by a named person, nothing in the body or the
    headers names that person, a time, the file's path or whether the file exists."""
    before = _client().get("/v1/appearance")
    assert _put("admin-token", CHANGED).status_code == 200
    after = _client().get("/v1/appearance")
    for answer in (before, after):
        assert answer.headers["cache-control"] == "no-cache"
        said = answer.text + " ".join(f"{k}: {v}" for k, v in answer.headers.items())
        for leak in ("admin-1", "admin", str(world.folder), APPEARANCE_FILE, "appearance-settings",
                     "2026", "changed", "_at", "_by", "exists", "osprey.yaml"):  # fmt: skip
            assert leak not in said, (leak, said)
        # The app's CORS layer adds `Vary: Origin` to every answer; it says nothing of the file.
        assert {h.lower() for h in answer.headers} <= {
            "content-type", "content-length", "cache-control", "vary",
        }, answer.headers  # fmt: skip
        assert answer.headers.get("vary", "Origin") == "Origin"
    # The headers are the same shape before and after the file exists: nothing tells them apart.
    assert set(before.headers) == set(after.headers)


# --- TH6, TH7: refusals in words ----------------------------------------------------------------


@pytest.mark.parametrize("key, value", [("brand", "ospreyflow"), ("brand", "govuk")])
def test_the_brand_cannot_be_changed_through_the_themes_route(
    world: World, key: str, value: object
) -> None:
    """TH6 (X8's test): refused in words naming the field, and nothing is written, the rest of the
    body included."""
    _refused_naming(world, key, value)


@pytest.mark.parametrize("value", [True, False])
def test_the_govuk_identity_cannot_be_changed_through_the_themes_route(
    world: World, value: bool
) -> None:
    """TH6 (Amendment 6's test)."""
    _refused_naming(world, "govuk_identity", value)


def _refused_naming(world: World, key: str, value: object) -> None:
    for when in ("before the file exists", "after"):
        before = world.stamp()
        refused = _put("admin-token", {**CHANGED, "phase": "alpha", key: value})
        assert refused.status_code == 422, (when, refused.text)
        assert refused.json()["detail"] == {
            "error": "appearance_refused", "field": key, "detail": IDENTITY_WORDS,
        }, when  # fmt: skip
        assert world.stamp() == before, f"{when}: a refused change wrote the file"
        assert _put("admin-token", CHANGED).status_code == 200
    assert IDENTITY_WORDS == (
        "The brand and the GOV.UK identity are set when the deployment is set up, not here."
    )


def test_a_key_that_is_not_a_themes_setting_is_refused_in_the_same_shape(world: World) -> None:
    refused = _put("admin-token", {**CHANGED, "logo_path": "/etc/passwd"})
    assert refused.status_code == 422
    detail = refused.json()["detail"]
    assert detail["error"] == "appearance_refused" and detail["field"] == "logo_path"
    assert detail["detail"] == "logo_path is not a Themes setting."
    assert "/etc/passwd" not in refused.text
    assert world.stamp() == (False, b"")


#: Each value outside its limits, the field it names, and the words of its refusal.
OUTSIDE: list[tuple[str, object, str]] = [
    ("phase", "gamma", "the phase must be alpha, beta, live or none"),
    ("banner_text", "x" * 201, "appearance.banner_text must be one line of at most 200 characters"),
    ("banner_text", "one line\nand another", "appearance.banner_text must be one line of at most 200 characters"),
    ("banner_text", "   ", "appearance.banner_text must be one line of at most 200 characters"),
    ("service_name", "", "service_name must be at least 1 character"),
    ("organisation", "", "organisation must be at least 1 character"),
    ("service_name", 7, "service_name must be text"),
]  # fmt: skip


@pytest.mark.parametrize("field, value, words", OUTSIDE)
def test_a_value_outside_its_limits_is_refused_in_words_and_osprey_yaml_refuses_it_too(
    world: World, field: str, value: object, words: str
) -> None:
    """TH7: refused in the field's words, nothing written, the value not echoed; and
    `osprey.yaml`'s `appearance:` refuses the same value, since one set of validators holds both."""
    refused = _put("admin-token", {**CHANGED, field: value})
    assert refused.status_code == 422, refused.text
    assert refused.json()["detail"] == {
        "error": "appearance_refused", "field": field, "detail": words,
    }  # fmt: skip
    assert world.stamp() == (False, b"")
    if isinstance(value, str) and value.strip():
        assert value not in refused.text
    with pytest.raises(ValueError):
        AppearanceConfig.model_validate({field: value})


def test_a_body_that_is_not_a_themes_object_is_refused_in_words(world: World) -> None:
    for body in ("not json", "[1, 2]", "null"):
        refused = _client("admin-token").put("/v1/appearance", content=body)
        assert refused.status_code == 422, (body, refused.text)
        assert refused.json()["detail"]["error"] == "appearance_refused", body
    assert world.stamp() == (False, b"")


# --- TH8, TH11: what is in force -----------------------------------------------------------------


def test_the_appearance_file_replaces_osprey_yamls_themes_keys_whole(
    world: World, tmp_path: Path
) -> None:
    """TH8 (Amendment 6's test): the first change writes every Themes key; then a change with the
    banner left out leaves no banner, never `osprey.yaml`'s; and an `osprey.yaml` changed later is
    not read for the Themes keys, while its brand and identity still are."""
    assert _put("admin-token", CHANGED).status_code == 200
    import yaml

    written = yaml.safe_load(world.file.read_text(encoding="utf-8"))
    assert written == CHANGED, "the first change did not write every Themes key"

    without_banner = {k: v for k, v in CHANGED.items() if k != "banner_text"}
    answer = _put("admin-token", without_banner)
    assert answer.status_code == 200
    assert "banner_text" not in answer.json(), "the banner fell back to osprey.yaml's"
    assert "banner_text" not in _client().get("/v1/appearance").json()

    # The same folder, a Conduit started again from an osprey.yaml whose Themes keys and identity
    # both changed: the file's Themes keys are served, osprey.yaml's brand and identity.
    restarted = AppearanceAdmin(
        installed=AppearanceConfig(
            brand="ospreyflow", govuk_identity=True, service_name="Another name",
            organisation="Another organisation", phase="alpha", banner_text="Another banner",
        ),
        settings_file=AppearanceFile(world.folder), audit=InMemoryAudit(),
    )  # fmt: skip
    app.state.appearance_admin = restarted
    body = _client().get("/v1/appearance").json()
    assert body == {
        "brand": "ospreyflow", "govuk_identity": True, "service_name": "Order tracking",
        "organisation": "Deliveries unit", "phase": "live",
    }  # fmt: skip


def test_a_file_that_does_not_validate_is_not_served(
    world: World, caplog: pytest.LogCaptureFixture
) -> None:
    """TH11: `osprey.yaml`'s Themes keys are served, the log says why in words, and the next change
    replaces the file."""
    world.folder.mkdir(parents=True)
    world.file.write_text("phase: gamma\nservice_name: Edited by hand\n", encoding="utf-8")
    world.file.chmod(0o600)
    with caplog.at_level(logging.WARNING, logger="services.api.appearance_admin"):
        answer = _client().get("/v1/appearance")
    assert answer.status_code == 200
    assert answer.json()["service_name"] == "Supplier deliveries"
    assert answer.json()["phase"] == "beta"
    said = [r.getMessage() for r in caplog.records]
    assert any("cannot be read" in s and "osprey.yaml" in s for s in said), said
    assert not any("Edited by hand" in s for s in said), "the log echoed the file's content"

    # Not YAML at all: the same.
    world.file.write_text(": : [unclosed\n", encoding="utf-8")
    assert _client().get("/v1/appearance").json()["service_name"] == "Supplier deliveries"

    assert _put("admin-token", CHANGED).status_code == 200
    assert _client().get("/v1/appearance").json()["service_name"] == "Order tracking"
    assert stat.S_IMODE(world.file.stat().st_mode) == 0o600


def test_the_read_answers_503_in_words_when_themes_is_not_running(tmp_path: Path) -> None:
    held = getattr(app.state, "appearance_admin", None)
    app.state.appearance_admin = None
    try:
        answer = _client().get("/v1/appearance")
    finally:
        app.state.appearance_admin = held
    assert answer.status_code == 503
    assert answer.json()["detail"] == "the appearance settings are not running"
