"""The Admin area's routes (`06_DECISIONS.md` ADR-110 Amendment 1, ADR-112): people's roles and
dashboard identities, behind their rights, audited — and a dashboard can never read above the
clearance of the administrator who registers it (rule 3)."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_graph,
    get_handling_scheme,
    get_identity_admin,
    get_investigations,
    get_principal,
    get_report_freshness,
    get_valkey,
)
from services.api.identity_admin import (
    PersonActionRefused,
    PersonExistsError,
    UnknownRoleError,
    allowed_role,
)
from services.api.report_freshness import Freshness

from ontology.handling import load_uk_le_scheme
from schemas.admin import (
    AccessInput,
    DashboardIdentity,
    InviteInput,
    PersonAccount,
    RegisteredDashboard,
    SignInDelivery,
)
from schemas.domain import Principal


@pytest.fixture(autouse=True)
def _units_on_the_list() -> Iterator[None]:
    """R89 (ADR-145 Amendment 21): a person is given only a unit on the organisation's list; these
    are the units this file gives."""
    from services.api.org_units import InMemoryOrgUnitStore

    before = getattr(app.state, "org_units", None)
    app.state.org_units = InMemoryOrgUnitStore(
        ["unit-1", "unit-2", "unit-3", "u", "intel", "verify", "x"]
    )
    yield
    app.state.org_units = before


ADMIN = Principal(id="admin-1", clearance="OFFICIAL", org_unit="verify", roles=["osprey-admin"])
ANALYST = Principal(id="analyst-1", clearance="SECRET", org_unit="verify", roles=["analyst"])


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.records.append(kwargs)


LAST_ADMIN = "admin.last is the only enabled person who can manage people."
ALREADY_JOINED = "joined is already joined to an organisation account."


class _Identity:
    def __init__(self) -> None:
        self.made: list[tuple[str, str]] = []
        self.application_ids: list[str | None] = []

    async def list_people(self) -> list[PersonAccount]:
        return [PersonAccount(id="u1", username="osprey-demo-analyst", name="Demo Analyst", enabled=True, roles=["analyst"]),
                # L2.5: the administrator acting, so a change to u1 never locks every administrator out.
                PersonAccount(id="admin-1", username="admin", name="Admin", enabled=True, roles=["osprey-admin"])]

    async def set_roles(self, user_id: str, roles: list[str]) -> PersonAccount:
        if not all(allowed_role(r) for r in roles):
            raise UnknownRoleError("not a role")
        return PersonAccount(id=user_id, username="x", name="x", enabled=True, roles=roles)

    # ADR-114 Amendment 5 (B4b)
    async def invite(self, invite: InviteInput) -> SignInDelivery:
        if invite.username == "taken":
            raise PersonExistsError("taken")
        if not all(allowed_role(r) for r in invite.roles):
            raise UnknownRoleError("not a role")
        self.made.append(("invite", invite.username))
        return SignInDelivery(person=PersonAccount(id="u-new", username=invite.username, name=invite.username,
                                                   enabled=True, roles=invite.roles, must_set_password=True),
                              delivery="one_time_code", one_time_code="ABCD-EFGH-JKLM-NPQR")  # fmt: skip

    async def set_access(self, user_id: str, access: AccessInput, *, givable: Any = None) -> PersonAccount:
        self.made.append(("access", user_id))
        return PersonAccount(id=user_id, username="x", name="x", enabled=True, roles=[], clearance=access.clearance)

    async def set_enabled(self, user_id: str, enabled: bool) -> PersonAccount:
        self.made.append(("enabled" if enabled else "disabled", user_id))
        return PersonAccount(id=user_id, username="x", name="x", enabled=enabled, roles=[])

    async def reset_sign_in(self, user_id: str) -> SignInDelivery:
        self.made.append(("reset", user_id))
        return SignInDelivery(person=PersonAccount(id=user_id, username="x", name="x", enabled=True, roles=[]),
                              delivery="one_time_code", one_time_code="WXYZ-WXYZ-WXYZ-WXYZ")  # fmt: skip

    # ADR-112 Amendment 3 (build order step 33 (a))
    async def remove_person(self, user_id: str, custom: Any = None) -> PersonAccount:
        if user_id == "last-admin":
            raise PersonActionRefused("last_administrator", LAST_ADMIN)
        self.made.append(("removed", user_id))
        return PersonAccount(id=user_id, username="leaver", name="Lee Leaver", enabled=True,
                             roles=["analyst"], email="leaver@example.org")  # fmt: skip

    # ADR-112 Amendment 3 (b)
    async def list_arrivals(self) -> list[Any]:
        from datetime import UTC, datetime

        from schemas.admin import OrganisationArrival

        self.made.append(("arrivals", ""))
        return [OrganisationArrival(subject="sub-1", provider_username="pat.example",
                                    last_refused=datetime(2026, 11, 5, 9, tzinfo=UTC), attempts=2)]

    async def link_organisation(self, user_id: str, subject: str) -> tuple[PersonAccount, Any]:
        if user_id == "joined":
            raise PersonActionRefused("already_linked", ALREADY_JOINED)
        (arrival,) = [a for a in await self.list_arrivals() if a.subject == subject]
        self.made.append(("linked", f"{user_id}:{subject}"))
        return PersonAccount(id=user_id, username="pat.local", name="Pat Local", enabled=True,
                             roles=["analyst"], organisation_linked=True), arrival  # fmt: skip

    async def list_dashboards(self) -> list[DashboardIdentity]:
        return [DashboardIdentity(client_id="osprey-dashboard-board", account_id="sa-1"),
                DashboardIdentity(client_id="osprey-dashboard-new", account_id="sa-2")]  # fmt: skip

    async def create_dashboard(self, name: str, *, clearance: str, org_unit: str,
                               application_id: str | None = None) -> RegisteredDashboard:
        self.made.append((name, clearance))
        self.application_ids.append(application_id)
        return RegisteredDashboard(dashboard=DashboardIdentity(client_id="osprey-dashboard-x", account_id="sa-1",
                                                               clearance=clearance, org_unit=org_unit), secret="s")  # fmt: skip


    async def delete_dashboard(self, client_id: str) -> None:
        if client_id not in {d.client_id for d in await self.list_dashboards()}:
            raise PersonActionRefused("no_such_dashboard", f"{client_id} is not registered.")
        self.made.append(("deleted", client_id))

    # ADR-114 Amendment 36: the Conduit's own credential, as Keycloak answered it.
    credential = "accepted"

    async def credential_check(self) -> Any:
        from services.api.identity_admin import CredentialCheck

        return CredentialCheck(state=self.credential, millis=7, detail=None)


class _Freshness:
    """The mart's side of a removal, in the order the route calls it (stamp, then purge). It holds no
    rows, so one the provider did not list and that has none is not known to it."""

    def __init__(self) -> None:
        self.stamped: list[str] = []
        self.removed: list[str] = []
        self.reopened: list[str] = []

    async def holds_rows(self, client_id: str) -> bool:
        return False

    async def stamp(self, client_id: str) -> bool:
        self.stamped.append(client_id)
        return True

    async def purge(self, client_id: str) -> int:
        self.removed.append(client_id)
        return 0

    async def reopen(self, client_id: str) -> bool:
        """A registration lifts the removal stamp of the same name, after the provider has accepted
        it. This one holds no stamp, so nothing was lifted."""
        self.reopened.append(client_id)
        return False

    async def by_dashboard(self) -> dict[str, Freshness]:
        from datetime import UTC, datetime

        return {"osprey-dashboard-board": Freshness(
            last_pulled=datetime(2026, 10, 11, 10, 24, tzinfo=UTC), last_failure="the feed was refused (403)",
            failed_at=datetime(2026, 10, 11, 10, 39, tzinfo=UTC), cases_pulled=2)}  # fmt: skip


class _NoCustomRoles:
    """L2.5: a deployment with no custom role and no team (`test_admin_roles_routes.py` has them)."""

    async def current_rights(self, ids: Any = None) -> dict[str, Any]:
        return {}

    async def teams(self, today: Any) -> list[Any]:
        return []

    def people_lock(self) -> Any:
        from contextlib import asynccontextmanager

        @asynccontextmanager
        async def held() -> Any:
            yield

        return held()


class _OwnsNothing:
    """L2.5's *Disable…* for a person who owns nothing: no item, so no transfer is asked for."""

    async def transfer(self, person: str, transfers: Any, who: Any, **_: Any) -> tuple[list[Any], int]:
        assert list(transfers) == []
        return [], 0

    async def refuse_if_withheld(self, person: str, **_: Any) -> None:
        """Nothing withheld: they own nothing anywhere (L2.5b)."""

    async def end_covers(self, person: str, **_: Any) -> None:
        """They cover for no team."""


@pytest.fixture
def client() -> Any:
    from services.api.app import get_admin_people, get_custom_roles

    audit, identity = _Audit(), _Identity()
    app.dependency_overrides[get_custom_roles] = _NoCustomRoles
    app.dependency_overrides[get_admin_people] = _OwnsNothing
    freshness = _Freshness()
    app.dependency_overrides[get_report_freshness] = lambda: freshness
    app.dependency_overrides[get_audit] = lambda: audit
    app.dependency_overrides[get_identity_admin] = lambda: identity
    app.dependency_overrides[get_handling_scheme] = load_uk_le_scheme
    test_client = TestClient(app)
    test_client.audit, test_client.identity = audit, identity  # type: ignore[attr-defined]
    test_client.freshness = freshness  # type: ignore[attr-defined]
    yield test_client
    app.dependency_overrides.clear()


def _as(who: Principal) -> None:
    app.dependency_overrides[get_principal] = lambda: who


def test_an_administrator_sets_roles_and_the_change_is_audited(client: Any) -> None:
    _as(ADMIN)
    response = client.put("/v1/admin/people/u1/roles", json={"roles": ["analyst", "reports_viewer"]})
    assert response.status_code == 200, response.text
    assert response.json()["roles"] == ["analyst", "reports_viewer"]
    assert [r["action"] for r in client.audit.records] == ["set_person_roles"]


def test_realm_administration_is_not_a_role_that_can_be_handed_out(client: Any) -> None:
    _as(ADMIN)
    response = client.put("/v1/admin/people/u1/roles", json={"roles": ["realm-admin"]})
    assert response.status_code == 422 and response.json()["error"] == "not_allowed"


def test_an_analyst_is_refused_the_admin_area(client: Any) -> None:
    _as(ANALYST)
    assert client.get("/v1/admin/people").status_code == 403
    assert client.post("/v1/admin/dashboards", json={"name": "b", "clearance": "OFFICIAL", "org_unit": "verify"}).status_code == 403


def test_a_dashboard_cannot_read_above_its_registrars_clearance(client: Any) -> None:
    _as(ADMIN)
    above = client.post("/v1/admin/dashboards", json={"name": "b", "clearance": "SECRET", "org_unit": "verify"})
    assert above.status_code == 403 and above.json()["detail"]["error"] == "dashboard_above_your_clearance"
    assert client.identity.made == [], "refused before the identity provider was asked"
    made = client.post("/v1/admin/dashboards", json={"name": "Board", "clearance": "OFFICIAL", "org_unit": "verify"})
    assert made.status_code == 201 and made.json()["secret"] == "s"
    assert client.identity.made == [("Board", "OFFICIAL")]
    assert client.freshness.reopened == ["osprey-dashboard-x"], (
        "the registration lifts a removal stamp of the same name, once the provider has accepted it"
    )


class _Broken:
    async def type_counts(self, principal: Principal) -> object:
        raise ConnectionError("graph store unreachable")


class _Fine:
    async def list_for(self, principal: Principal) -> list[object]:
        return []

    async def ping(self) -> bool:
        return True


def test_the_system_screen_says_which_component_failed_and_still_answers(client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from services.api import readiness as readiness_module

    async def ready() -> object:
        return readiness_module.Readiness(ready=True, models=[])

    async def reachable() -> None:
        return None

    monkeypatch.setattr(readiness_module, "deployment_readiness", ready)
    client.identity.reachable = reachable
    app.dependency_overrides[get_graph] = _Broken
    app.dependency_overrides[get_investigations] = _Fine
    app.dependency_overrides[get_valkey] = _Fine
    _as(ADMIN)
    status = client.get("/v1/admin/system")
    assert status.status_code == 200, status.text
    by_name = {c["name"]: c for c in status.json()["components"]}
    assert by_name["Graph store"]["ok"] is False and "unreachable" in by_name["Graph store"]["detail"]
    assert all(c["ok"] for n, c in by_name.items() if n != "Graph store")
    _as(ANALYST)
    assert client.get("/v1/admin/system").status_code == 403


def test_the_dashboards_screen_says_how_fresh_each_feed_is_and_never_which_cases(client: Any) -> None:
    """ADR-111 Amendment 2: the Admin area sees a stale or failing feed; a dashboard never pulled
    says so by absence; no case identifier reaches the screen. A dashboard
    with no unit is nobody's: the cases it reads are not said (FE10)."""
    app.dependency_overrides[get_investigations] = _Fine
    _as(ADMIN)
    response = client.get("/v1/admin/dashboards")
    assert response.status_code == 200, response.text
    board, new = response.json()
    assert board["last_pulled"].startswith("2026-10-11T10:24")
    assert (board["last_failure"], board["cases_pulled"]) == ("the feed was refused (403)", 2)
    assert (new["last_pulled"], new["last_failure"], new["cases_pulled"]) == (None, None, 0)
    assert "case_id" not in response.text
    assert (board["cases_read"], new["cases_read"]) == (None, None)



# --- ADR-114 Amendment 5 (B4b): invite, access, disable, enable, reset — behind manage_people ----

INVITE = {"username": "new.person", "first_name": "New", "last_name": "Person", "email": None,
          "clearance": "OFFICIAL", "org_unit": "verify", "receivable_handling_codes": [], "roles": ["analyst"]}  # fmt: skip
ACCESS = {"clearance": "OFFICIAL", "org_unit": "verify", "receivable_handling_codes": []}
ROUTES = [("post", "/v1/admin/people", INVITE), ("put", "/v1/admin/people/u1/access", ACCESS),
          ("post", "/v1/admin/people/u1/disable", None), ("post", "/v1/admin/people/u1/enable", None),
          ("post", "/v1/admin/people/u1/reset-sign-in", None)]  # fmt: skip


@pytest.mark.parametrize(("verb", "path", "body"), ROUTES)
def test_each_people_route_is_refused_without_manage_people(client: Any, verb: str, path: str, body: Any) -> None:
    _as(ANALYST)
    response = getattr(client, verb)(path, **({"json": body} if body is not None else {}))
    assert response.status_code == 403
    assert client.identity.made == [] and client.audit.records == []


def test_an_invitation_hands_the_code_over_once_and_never_into_the_audit(client: Any) -> None:
    _as(ADMIN)
    response = client.post("/v1/admin/people", json=INVITE)
    assert response.status_code == 201, response.text
    assert response.json()["one_time_code"] == "ABCD-EFGH-JKLM-NPQR"
    (record,) = client.audit.records
    assert record["action"] == "invite_person"
    assert "ABCD-EFGH-JKLM-NPQR" not in repr(record), "the code is the person's, never the log's"
    reset = client.post("/v1/admin/people/u1/reset-sign-in")
    assert reset.status_code == 200 and "WXYZ" not in repr(client.audit.records[-1])
    assert client.audit.records[-1]["action"] == "reset_person_sign_in"


def test_nobody_is_given_more_than_the_administrator_holds(client: Any) -> None:
    """The dashboard rule (rule 3) for people: inviting someone, or setting their access, above one's
    own clearance or with a handling code one cannot receive would be a way to read above it."""
    _as(ADMIN)
    above = client.post("/v1/admin/people", json={**INVITE, "clearance": "SECRET"})
    assert above.status_code == 403 and above.json()["detail"]["error"] == "above_your_clearance"
    codes = client.put("/v1/admin/people/u1/access", json={**ACCESS, "receivable_handling_codes": ["C"]})
    assert codes.status_code == 403 and codes.json()["detail"]["error"] == "handling_code_you_do_not_hold"
    unknown = client.put("/v1/admin/people/u1/access", json={**ACCESS, "clearance": "COSMIC"})
    assert unknown.status_code == 422
    assert client.identity.made == [], "refused before the identity provider was asked"
    fine = client.put("/v1/admin/people/u1/access", json=ACCESS)
    assert fine.status_code == 200 and client.audit.records[-1]["action"] == "set_person_access"


def test_an_administrator_cannot_disable_their_own_account(client: Any) -> None:
    _as(ADMIN)
    response = client.post(f"/v1/admin/people/{ADMIN.id}/disable")
    assert response.status_code == 409 and response.json()["detail"]["error"] == "cannot_disable_yourself"
    assert client.identity.made == []
    assert client.post("/v1/admin/people/u1/disable").json()["enabled"] is False
    assert client.post("/v1/admin/people/u1/enable").json()["enabled"] is True
    assert [r["action"] for r in client.audit.records] == ["disable_person", "enable_person"]


def test_a_name_already_held_is_a_conflict_said_in_words(client: Any) -> None:
    _as(ADMIN)
    response = client.post("/v1/admin/people", json={**INVITE, "username": "taken"})
    assert response.status_code == 409 and response.json()["error"] == "person_exists"


def _system(client: Any, monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from services.api import readiness as readiness_module

    async def ready() -> object:
        return readiness_module.Readiness(ready=True, models=[])

    async def reachable() -> None:
        return None

    monkeypatch.setattr(readiness_module, "deployment_readiness", ready)
    client.identity.reachable = reachable
    app.dependency_overrides[get_graph] = _Fine
    app.dependency_overrides[get_investigations] = _Fine
    app.dependency_overrides[get_valkey] = _Fine
    _as(ADMIN)
    response = client.get("/v1/admin/system")
    assert response.status_code == 200, response.text
    return response


def test_the_system_screen_says_the_working_sets_rebuilt_and_what_was_not_read_back(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Q4-2 (a) (the conductor's C-1009): the rebuild's counts, to an administrator alone, with no
    case or item named; a reader is refused the screen (403), as before."""
    from services.api import readiness as readiness_module
    from services.api.working_set import rebuild as rebuild_module

    async def ready() -> object:
        return readiness_module.Readiness(ready=True, models=[])

    async def reachable() -> None:
        return None

    monkeypatch.setattr(readiness_module, "deployment_readiness", ready)
    client.identity.reachable = reachable
    app.dependency_overrides[get_graph] = _Fine
    app.dependency_overrides[get_investigations] = _Fine
    app.dependency_overrides[get_valkey] = _Fine
    book = rebuild_module.RebuildBook()
    book.note(rebuild_module.RebuildOutcome(read=5, not_read=2))
    monkeypatch.setattr(rebuild_module, "REBUILDS", book)
    _as(ADMIN)
    status = client.get("/v1/admin/system")
    assert status.status_code == 200, status.text
    line = {c["name"]: c for c in status.json()["components"]}[rebuild_module.SYSTEM_LINE]
    assert line["ok"] is False
    assert line["detail"] == (
        "1 case's working set rebuilt since the Conduit started; 2 items could not be read back"
    )
    _as(ANALYST)
    assert client.get("/v1/admin/system").status_code == 403


def test_the_system_screen_counts_the_cases_made_views_in_the_administrators_unit(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-144 decision 6: *Admin › System* says how many cases made from another became views, in
    how many cases, asked of the store with the administrator's own unit
    (`test_admin_converted_views.py` runs its SQL); and when the store does not answer, the count
    says so in words rather than being left undrawn."""
    from schemas.admin import ConvertedViews

    asked: list[str | None] = []

    class _Store:
        async def converted_views(self, unit: str | None) -> ConvertedViews:
            asked.append(unit)
            return ConvertedViews(views=3, cases=2)

    monkeypatch.setattr(app.state, "admin_people", _Store(), raising=False)
    body = _system(client, monkeypatch).json()
    assert body["converted_views"] == {"views": 3, "cases": 2, "problem": None}
    assert asked == [ADMIN.org_unit]

    class _Down:
        async def converted_views(self, unit: str | None) -> ConvertedViews:
            raise OSError("Postgres unreachable")

    monkeypatch.setattr(app.state, "admin_people", _Down(), raising=False)
    down = _system(client, monkeypatch).json()["converted_views"]
    assert down["problem"] == "Not known: the count could not be read (OSError)"
    assert "Postgres" not in down["problem"], "the exception's own words are not sent"
    monkeypatch.setattr(app.state, "admin_people", None, raising=False)
    assert _system(client, monkeypatch).json()["converted_views"]["problem"].startswith("Not known")


def test_the_system_screen_shows_each_roles_model_and_where_it_runs(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-114 decision 11, Amendment 6: the choice is shown, with the notice that case content
    then leaves the deployment — and the provider's key is in no answer."""
    key = "sk-client-NEVER-IN-A-RESPONSE"
    monkeypatch.setenv("OSPREY_MODEL_PROVIDER_KEY", key)
    monkeypatch.setenv("OSPREY_EXTRACTION_MODEL", "granite4:tiny-h")
    # ADR-135: what the renderer and Compose tell the Conduit of the single provider.
    monkeypatch.setenv("OSPREY_MODEL_ENGINES", '[{"name":"openai","label":"OpenAI",'
                       '"roles":{"extraction":"openai/gpt-4o-mini"}}]')  # fmt: skip
    monkeypatch.setenv("OSPREY_MODEL_DEFAULTS", '{"extraction":"openai"}')
    monkeypatch.setenv("OSPREY_MODEL_KEY_PRESENT_OPENAI", "yes")
    monkeypatch.setenv("OSPREY_SENDABLE_HANDLING_CODES", "P")
    response = _system(client, monkeypatch)
    assert key not in response.text
    body = response.json()
    roles = {m["role"]: m for m in body["models"]}
    assert roles["extraction"] == {
        "role": "extraction", "model": "openai/gpt-4o-mini", "runs_at": "openai",
        "local_model": "granite4:tiny-h",
    }  # fmt: skip
    assert roles["vision"]["runs_at"] == "this deployment"
    # No default named for Ask, so Ask follows extraction to openai (ADR-135 Amendment 16), and the
    # notice says Ask's material goes there too (Amendment 18; FIX_M_PROBE cause 4).
    assert roles["ask"]["runs_at"] == "openai"
    assert body["model_notice"] == (
        "Case content with handling code P is sent to openai for extraction and ask, but only from a "
        "dataset whose egress allows it (Admin, Datasets; every dataset is none until an "
        "administrator changes it). Anything else runs on this deployment's own models."
    )


def test_the_system_screen_has_no_notice_when_every_model_is_local(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("OSPREY_MODEL_ENGINES", "OSPREY_SENDABLE_HANDLING_CODES"):
        monkeypatch.delenv(name, raising=False)
    body = _system(client, monkeypatch).json()
    assert body["model_notice"] is None
    assert all(m["runs_at"] == "this deployment" for m in body["models"])


# --- the version and the update notice (ADR-114 decision 13, Amendment 8 points 1–2) -----------


def test_the_system_screen_says_the_deployments_version_and_the_last_check(
    client: Any, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    import json

    notice = {"current": "v0.4.1", "checked_at": "2026-10-13T08:00:00Z", "latest": "v0.5.0",
              "update_available": True, "notes": "- Find connections",
              "url": "https://github.com/acme/ospreyflow/releases/tag/v0.5.0", "problem": None}  # fmt: skip
    (tmp_path / "update.json").write_text(json.dumps(notice))
    monkeypatch.setenv("OSPREY_RELEASE_VERSION", "v0.4.1")
    monkeypatch.setenv("OSPREY_STATE_DIR", str(tmp_path))
    body = _system(client, monkeypatch).json()
    assert body["version"] == "v0.4.1"
    assert body["update"] == notice


def test_the_system_screen_says_the_deployments_highest_marking(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-148 decision 10: System says the deployment's marking ceiling, the scheme's highest
    when none is set."""
    from services.api.app import app

    # The route prefers the ceiling the start read; one left by an earlier test's start is not
    # this test's, so the environment is read as a start with no ceiling held would.
    monkeypatch.delattr(app.state, "deployment_ceiling", raising=False)
    monkeypatch.setenv("OSPREY_HIGHEST_MARKING", "OFFICIAL-SENSITIVE")
    assert _system(client, monkeypatch).json()["highest_marking"] == "OFFICIAL-SENSITIVE"
    monkeypatch.delenv("OSPREY_HIGHEST_MARKING")
    assert _system(client, monkeypatch).json()["highest_marking"] == "SECRET"


def test_the_notice_is_read_on_each_request_so_a_check_needs_no_restart(
    client: Any, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    monkeypatch.setenv("OSPREY_RELEASE_VERSION", "v0.4.1")
    monkeypatch.setenv("OSPREY_STATE_DIR", str(tmp_path))
    assert _system(client, monkeypatch).json()["update"] is None  # never checked
    (tmp_path / "update.json").write_text(
        '{"current": "v0.4.1", "checked_at": "2026-10-13T09:00:00Z", "latest": "v0.4.1", '
        '"update_available": false, "notes": null, "url": null, "problem": null}'
    )
    assert _system(client, monkeypatch).json()["update"]["latest"] == "v0.4.1"


def test_a_damaged_notice_reads_as_never_checked_and_the_screen_still_answers(
    client: Any, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    (tmp_path / "update.json").write_text('{"latest": 5')
    monkeypatch.setenv("OSPREY_STATE_DIR", str(tmp_path))
    assert _system(client, monkeypatch).json()["update"] is None


# --- ADR-114 Amendment 36 (build order step 28 (d)): the Conduit cannot act for people ---

REPAIR = "The Conduit cannot act for people: run `ospreyflow repair-sign-in`"


def _system_as(client: Any, monkeypatch: pytest.MonkeyPatch, who: Principal) -> Any:
    from services.api import readiness as readiness_module

    async def ready() -> object:
        return readiness_module.Readiness(ready=True, models=[])

    monkeypatch.setattr(readiness_module, "deployment_readiness", ready)
    app.dependency_overrides[get_graph] = _Fine
    app.dependency_overrides[get_investigations] = _Fine
    app.dependency_overrides[get_valkey] = _Fine
    _as(who)
    return client.get("/v1/admin/system")


def test_a_refused_credential_says_what_to_run_and_the_identity_provider_still_answered(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D2 (step 18a): after a wipe the realm holds a secret Keycloak made, and every rule, hotlist
    and screening run is refused. Admin -> System now says so, and what to run."""
    client.identity.credential = "refused"
    response = _system_as(client, monkeypatch, ADMIN)
    assert response.status_code == 200, response.text
    by_name = {c["name"]: c for c in response.json()["components"]}
    acting = by_name["Acting for people"]
    assert acting["ok"] is False and acting["notice"] == REPAIR
    assert by_name["Identity provider"]["ok"] is True, "Keycloak answered: it refused"


def test_an_accepted_credential_raises_no_notice_and_an_unreachable_one_is_not_called_refused(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    by_name = {c["name"]: c for c in _system_as(client, monkeypatch, ADMIN).json()["components"]}
    acting = by_name["Acting for people"]
    assert acting["ok"] is True and acting["notice"] is None
    client.identity.credential = "unreachable"
    by_name = {c["name"]: c for c in _system_as(client, monkeypatch, ADMIN).json()["components"]}
    assert by_name["Identity provider"]["ok"] is False
    assert by_name["Acting for people"]["ok"] is False
    assert "repair-sign-in" not in (by_name["Acting for people"]["notice"] or "")


def _roles_with_and_without_the_right() -> list[tuple[str, bool]]:
    from schemas.rights import LEGACY_ROLE_RIGHTS, ROLE_RIGHTS, Right

    every = {**ROLE_RIGHTS, **LEGACY_ROLE_RIGHTS}
    return [(role, Right.ADMINISTER_SYSTEM in rights) for role, rights in every.items()] + [
        ("", False), ("right:administer_system", True), ("right:manage_people", False)]  # fmt: skip


@pytest.mark.parametrize(("role", "sees"), _roles_with_and_without_the_right())
def test_only_a_role_that_sees_system_health_sees_the_credential_line(
    client: Any, monkeypatch: pytest.MonkeyPatch, role: str, sees: bool
) -> None:
    """Rule 4: the line is System health's, behind `administer_system` as the screen is — every role
    the rights tables know, a single-right grant, and a person with no role."""
    client.identity.credential = "refused"
    who = Principal(id="p-1", clearance="SECRET", org_unit="verify", roles=[role] if role else [])
    response = _system_as(client, monkeypatch, who)
    if sees:
        assert response.status_code == 200, response.text
        assert REPAIR in response.text
    else:
        assert response.status_code == 403, response.text
        assert "repair-sign-in" not in response.text and "Acting for people" not in response.text


# --- ADR-112 Amendment 3 (build order step 33): remove a person ---------------------------------


def _every_grant() -> list[str]:
    """Every role the rights tables know, every single-right grant, and a person with no role."""
    from schemas.rights import LEGACY_ROLE_RIGHTS, ROLE_RIGHTS, Right

    return [*ROLE_RIGHTS, *LEGACY_ROLE_RIGHTS, *(f"right:{r.value}" for r in Right), ""]


def _manages_people(role: str) -> bool:
    from schemas.rights import Right, rights_for

    return Right.MANAGE_PEOPLE in rights_for([role] if role else [])


@pytest.mark.parametrize("role", _every_grant())
def test_only_a_role_that_manages_people_removes_a_person(client: Any, role: str) -> None:
    """Rule 4, over every role: only `manage_people` removes; everyone else is 403 and the identity
    provider is never asked."""
    _as(Principal(id="p-1", clearance="SECRET", org_unit="verify", roles=[role] if role else []))
    response = client.delete("/v1/admin/people/u1")
    if _manages_people(role):
        assert response.status_code == 200, response.text
        assert client.identity.made == [("removed", "u1")]
    else:
        assert response.status_code == 403, response.text
        assert client.identity.made == [] and client.audit.records == []


def test_a_removal_is_audited_with_who_the_id_was(client: Any) -> None:
    _as(ADMIN)
    response = client.delete("/v1/admin/people/u1")
    assert response.status_code == 200 and response.json()["username"] == "leaver"
    (record,) = client.audit.records
    assert record["action"] == "remove_person"
    assert record["resolved_query"] == {"user_id": "u1", "username": "leaver", "name": "Lee Leaver",
                                        "email": "leaver@example.org"}  # fmt: skip


def test_an_administrator_cannot_remove_their_own_account(client: Any) -> None:
    _as(ADMIN)
    response = client.delete(f"/v1/admin/people/{ADMIN.id}")
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "cannot_remove_yourself"
    assert client.identity.made == [] and client.audit.records == []


def test_a_refused_removal_is_said_in_words_and_not_audited(client: Any) -> None:
    _as(ADMIN)
    response = client.delete("/v1/admin/people/last-admin")
    assert response.status_code == 409
    assert response.json() == {"error": "last_administrator", "detail": LAST_ADMIN}
    assert client.audit.records == []


# --- ADR-112 Amendment 3 (build order step 33 (b)): join a refused organisation arrival --------


@pytest.mark.parametrize("role", _every_grant())
def test_only_a_role_that_manages_people_sees_or_joins_a_refused_arrival(
    client: Any, role: str
) -> None:
    """Rule 4, over every role: the refused arrivals (people's names at the organisation) and the
    join are `manage_people`'s; everyone else is 403 and the identity provider is never asked."""
    _as(Principal(id="p-1", clearance="SECRET", org_unit="verify", roles=[role] if role else []))
    listed = client.get("/v1/admin/organisation-arrivals")
    joined = client.post("/v1/admin/people/u1/organisation-link", json={"subject": "sub-1"})
    if _manages_people(role):
        assert listed.status_code == 200 and listed.json()[0]["provider_username"] == "pat.example"
        assert joined.status_code == 200 and joined.json()["organisation_linked"] is True
    else:
        assert (listed.status_code, joined.status_code) == (403, 403)
        assert "pat.example" not in listed.text
        assert client.identity.made == [] and client.audit.records == []


def test_a_join_is_audited_with_both_accounts(client: Any) -> None:
    _as(ADMIN)
    response = client.post("/v1/admin/people/u1/organisation-link", json={"subject": "sub-1"})
    assert response.status_code == 200, response.text
    (record,) = client.audit.records
    assert record["action"] == "link_organisation_account"
    assert record["resolved_query"] == {"user_id": "u1", "username": "pat.local",
                                        "subject": "sub-1",
                                        "provider_username": "pat.example"}  # fmt: skip


def test_a_refused_join_is_said_in_words_and_not_audited(client: Any) -> None:
    _as(ADMIN)
    response = client.post("/v1/admin/people/joined/organisation-link", json={"subject": "sub-1"})
    assert response.status_code == 409
    assert response.json() == {"error": "already_linked", "detail": ALREADY_JOINED}
    assert client.audit.records == []
    empty = client.post("/v1/admin/people/u1/organisation-link", json={"subject": ""})
    assert empty.status_code == 422


class _Grants:
    def __init__(self) -> None:
        self.revoked: list[tuple[str, str]] = []

    async def revoke_everywhere(self, account_id: str, *, by: Principal) -> list[str]:
        self.revoked.append((account_id, by.id))
        return ["case-1", "case-2"]


def test_removing_a_dashboard_revokes_every_case_grant_its_account_holds(client: Any) -> None:
    """Its account (Keycloak's service account, Entra's application id) is what a case Author
    granted Viewer to; a dashboard registered again later must not find those grants waiting
    (ADR-148 Amendment 10, the lane review of 009a889). Nothing is revoked for one not registered."""
    grants = _Grants()
    app.dependency_overrides[get_investigations] = lambda: grants
    _as(ADMIN)
    assert client.delete("/v1/admin/dashboards/osprey-dashboard-board").status_code == 204
    assert ("deleted", "osprey-dashboard-board") in client.identity.made
    assert grants.revoked == [("sa-1", ADMIN.id)]
    record = client.audit.records[-1]
    assert record["action"] == "remove_dashboard"
    assert record["resolved_query"] == {"client_id": "osprey-dashboard-board", "grants_revoked": 2}
    assert client.freshness.stamped == ["osprey-dashboard-board"], "stamped before the provider"
    assert client.freshness.removed == ["osprey-dashboard-board"], "its mart rows go with it (N19)"
    refused = client.delete("/v1/admin/dashboards/osprey-dashboard-gone")
    assert refused.status_code == 409 and grants.revoked == [("sa-1", ADMIN.id)]
    assert client.freshness.stamped == ["osprey-dashboard-board"], "one not registered is not stamped"
    assert client.freshness.removed == ["osprey-dashboard-board"], "one not registered purges nothing"


def test_the_register_route_passes_the_application_id_on(client: Any) -> None:
    _as(ADMIN)
    made = client.post("/v1/admin/dashboards", json={
        "name": "Board", "clearance": "OFFICIAL", "org_unit": "verify",
        "application_id": "dddddddd-eeee-4fff-8000-111111111111"})  # fmt: skip
    assert made.status_code == 201, made.text
    assert client.identity.application_ids == ["dddddddd-eeee-4fff-8000-111111111111"]


class _GrantsFail(_Grants):
    async def revoke_everywhere(self, account_id: str, *, by: Principal) -> list[str]:
        raise OSError("the case store is down")


def test_a_failed_revoke_keeps_the_registration_so_a_retry_still_revokes(client: Any) -> None:
    """The grants go first, while the registration still names the account: a failure leaves the
    dashboard registered (its grants and the registration as they were), so removing it again finds
    the account and revokes (the lane review of 2b42dea)."""
    app.dependency_overrides[get_investigations] = lambda: _GrantsFail()
    _as(ADMIN)
    failed = TestClient(app, raise_server_exceptions=False).delete(
        "/v1/admin/dashboards/osprey-dashboard-board"
    )
    assert failed.status_code == 500
    assert ("deleted", "osprey-dashboard-board") not in client.identity.made
    grants = _Grants()
    app.dependency_overrides[get_investigations] = lambda: grants
    assert client.delete("/v1/admin/dashboards/osprey-dashboard-board").status_code == 204
    assert grants.revoked == [("sa-1", ADMIN.id)]
