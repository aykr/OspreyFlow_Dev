"""ADR-052 §7, stage 2: the listing route and the access routes, through the real level
dependencies with an in-memory store that applies the same rules the real one does (the real
store's SQL is `test_investigation_access_store.py`'s, against Postgres). Since R90 (ADR-052
Amendment 13) a level comes from the person's unit and role, and the one grant left to give is a
dashboard identity's Viewer (the access lane's Q2, (b) until Admin › Dashboards chooses)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    app,
    get_audit,
    get_investigations,
    get_principal,
    get_principal_names,
)
from services.api.investigations import (
    AccessHistoryEntry,
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
    is_dashboard,
    role_level,
)

from schemas.domain import Principal

ALICE = Principal(id="alice", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
BOB = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
EVE = Principal(id="eve", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
ROOT = Principal(id="root", clearance="OFFICIAL", org_unit="unit-1", roles=["osprey-admin"])
NOT_ADMIN = Principal(id="mallory", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])


class _Store:
    def __init__(self) -> None:
        self.case = Investigation(
            id="inv-1",
            name="Shared case",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by="alice",
            owning_unit="unit-1",
        )
        self.grants: dict[str, AccessLevel] = {"alice": AccessLevel.AUTHOR}
        self.unit: AccessLevel | None = None
        self.history: list[AccessHistoryEntry] = []

    def _level(self, principal: Principal) -> AccessLevel | None:
        """As `InvestigationStore` reads it (R90): an Author grant; a dashboard's grant at any
        level; else what the person's role gives them. The unit-wide level is not read."""
        grant = self.grants.get(principal.id)
        if grant is not None and (grant is AccessLevel.AUTHOR or is_dashboard(principal)):
            held = [grant]
        else:
            held = []
        if (by_role := role_level(principal)) is not None:
            held.append(by_role)
        return max(held, key=lambda level: level.rank) if held else None

    def _note(self, by: Principal, action: str, subject: str, level: AccessLevel | None) -> None:
        self.history.append(
            AccessHistoryEntry(
                changed_at=datetime(2026, 1, 2, tzinfo=UTC),
                changed_by=by.id,
                action=action,
                subject=subject,
                level=None if level is None else level.value,
            )
        )

    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        level = self._level(principal)
        if investigation_id != "inv-1" or principal.org_unit != "unit-1" or level is None:
            raise InvestigationNotFoundError(investigation_id)
        if level.rank < need.rank:
            raise InsufficientAccessError("too low")
        return self.case

    async def get_for_access_admin(
        self, investigation_id: str, principal: Principal
    ) -> Investigation:
        if investigation_id != "inv-1" or principal.org_unit != "unit-1":
            raise InvestigationNotFoundError(investigation_id)
        return self.case

    async def effective_level(self, investigation_id: str, principal: Principal):  # type: ignore[no-untyped-def]
        return self._level(principal) if principal.org_unit == "unit-1" else None

    async def list_for(self, principal: Principal):  # type: ignore[no-untyped-def]
        level = self._level(principal) if principal.org_unit == "unit-1" else None
        return [] if level is None else [(self.case, level)]

    async def hidden_tab_ids(self, principal: Principal) -> set[str]:
        return set()

    async def list_grants(self, investigation_id: str) -> dict[str, AccessLevel]:
        return dict(self.grants)

    async def authors(self, investigation_id: str) -> list[str]:
        return sorted(a for a, level in self.grants.items() if level is AccessLevel.AUTHOR)

    async def set_grant(self, investigation_id, account_id, level, *, by) -> None:  # type: ignore[no-untyped-def]
        self.grants[account_id] = level
        self._note(by, "grant", account_id, level)

    async def remove_grant(self, investigation_id, account_id, *, by) -> None:  # type: ignore[no-untyped-def]
        self.grants.pop(account_id, None)
        self._note(by, "revoke", account_id, None)

    async def set_unit_level(self, investigation_id, level, *, by) -> None:  # type: ignore[no-untyped-def]
        self.unit = level
        self._note(by, "unit_level", "unit-1", level)

    async def rename(self, investigation_id, name, *, by) -> None:  # type: ignore[no-untyped-def]
        self.case = self.case.model_copy(update={"name": name.strip()})
        self._note(by, "rename", name.strip(), None)

    async def change(self, investigation_id, *, name=None, domains=None, by) -> None:  # type: ignore[no-untyped-def]
        if name is not None:
            await self.rename(investigation_id, name, by=by)

    async def access_history(self, investigation_id: str) -> list[AccessHistoryEntry]:
        return list(self.history)


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


class _Names:
    """ADR-106's directory: names an id only when asked, and records what it was asked."""

    def __init__(self) -> None:
        self.asked: list[str] = []

    async def display_names(self, ids):  # type: ignore[no-untyped-def]
        ids = list(ids)
        self.asked.extend(ids)
        known = {"alice": "Alice Author", "bob": "Bob Viewer"}
        return {i: known[i] for i in ids if i in known}

    async def people(self, ids):  # type: ignore[no-untyped-def]
        """L2.5: no directory here, so who may hold a level is not checked (`_may_hold_a_level`)."""
        return None


@pytest.fixture
def store() -> _Store:
    return _Store()


def _as(principal: Principal, store: _Store, names: _Names | None = None) -> TestClient:
    names = names or _Names()
    app.dependency_overrides[get_investigations] = lambda: store
    app.dependency_overrides[get_principal_names] = lambda: names
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_audit] = lambda: _Audit()
    return TestClient(app, raise_server_exceptions=False)


class _Dashboards:
    """The identity provider's dashboard identities (`list_dashboards`): one, `dash-1`."""

    async def list_dashboards(self):  # type: ignore[no-untyped-def]
        from types import SimpleNamespace

        return [SimpleNamespace(account_id="dash-1")]


@pytest.fixture(autouse=True)
def _clear():  # type: ignore[no-untyped-def]
    before = getattr(app.state, "identity_admin", None)
    app.state.identity_admin = _Dashboards()
    yield
    app.dependency_overrides.clear()
    app.state.identity_admin = before


def test_the_list_offers_only_cases_the_account_holds_a_level_on_with_that_level(
    store: _Store,
) -> None:
    """R90: an Analyst of the case's unit holds it at Editor with no grant; another unit's none."""
    bobs = _as(BOB, store).get("/v1/investigations").json()
    eves = _as(EVE, store).get("/v1/investigations").json()

    assert [(c["id"], c["name"], c["level"]) for c in bobs] == [("inv-1", "Shared case", "editor")]
    assert eves == []


def test_an_author_reads_the_dashboards_and_anyone_else_the_unit_and_author(
    store: _Store,
) -> None:
    store.grants["dash-1"] = AccessLevel.VIEWER

    author_view = _as(ALICE, store).get("/v1/investigations/inv-1/access").json()
    editor_view = _as(BOB, store).get("/v1/investigations/inv-1/access").json()

    assert author_view == {
        "your_level": "author", "unit": "unit-1", "authors": ["alice"],
        "names": {"alice": "Alice Author"}, "dashboards": ["dash-1"],
    }  # fmt: skip
    assert editor_view == {
        "your_level": "editor", "unit": "unit-1", "authors": ["alice"],
        "names": {"alice": "Alice Author"}, "dashboards": None,
    }  # fmt: skip


def test_only_the_author_and_the_dashboards_are_named(store: _Store) -> None:
    """ADR-106: only the ids the answer carries are looked up: the Author, and to the Author the
    dashboards; a grant left from before to a person is neither shown nor named."""
    store.grants["dash-1"] = AccessLevel.VIEWER
    store.grants["bob"] = AccessLevel.VIEWER
    names = _Names()

    _as(ALICE, store, names).get("/v1/investigations/inv-1/access")
    assert sorted(names.asked) == ["alice", "bob", "dash-1"]
    names.asked.clear()
    _as(BOB, store, names).get("/v1/investigations/inv-1/access")
    assert names.asked == ["alice"]


def test_an_author_grants_a_dashboard_viewer_and_never_a_person_or_a_team(store: _Store) -> None:
    client = _as(ALICE, store)

    for who in ("bob", "team:leads", "someone-unknown"):
        refused = client.put(
            f"/v1/investigations/inv-1/access/grants/{who}", json={"level": "viewer"}
        )
        assert refused.status_code == 409, who
        assert refused.json()["detail"]["error"] == "not_shared_one_at_a_time"
    above = client.put("/v1/investigations/inv-1/access/grants/dash-1", json={"level": "editor"})
    assert above.status_code == 409 and above.json()["detail"]["error"] == "service_account"
    assert set(store.grants) == {"alice"}
    granted = client.put("/v1/investigations/inv-1/access/grants/dash-1", json={"level": "viewer"})
    assert granted.status_code == 204
    assert store.grants["dash-1"] is AccessLevel.VIEWER
    assert client.delete("/v1/investigations/inv-1/access/grants/dash-1").status_code == 204
    assert "dash-1" not in store.grants
    kept = client.delete("/v1/investigations/inv-1/access/grants/alice")
    assert kept.status_code == 409 and kept.json()["detail"]["error"] == "hand_over_instead"


def test_there_is_no_unit_wide_level_to_set(store: _Store) -> None:
    """R90: the unit-wide level's route is gone."""
    response = _as(ALICE, store).put(
        "/v1/investigations/inv-1/access", json={"unit_level": "viewer"}
    )
    assert response.status_code == 405


def test_an_editor_cannot_manage_access_and_gets_a_403(store: _Store) -> None:
    store.grants["bob"] = AccessLevel.EDITOR
    client = _as(BOB, store)

    put = client.put("/v1/investigations/inv-1/access/grants/bob", json={"level": "author"})
    delete = client.delete("/v1/investigations/inv-1/access/grants/alice")

    assert put.status_code == delete.status_code == 403
    assert store.grants == {"alice": AccessLevel.AUTHOR, "bob": AccessLevel.EDITOR}


def test_an_account_with_no_level_cannot_tell_the_access_routes_exist(store: _Store) -> None:
    response = _as(EVE, store).put(
        "/v1/investigations/inv-1/access/grants/dash-1", json={"level": "viewer"}
    )

    assert response.status_code == 404


def test_the_administrator_gives_no_grant(store: _Store) -> None:
    """The administrator's safety net is Admin › Cases' Change Author now (R90): an administrator
    holds no `work_cases`, so is refused the grants before the case is looked for, in their own
    unit or another, and reading the case still needs a level."""
    other_admin = Principal(
        id="root2", clearance="OFFICIAL", org_unit="unit-2", roles=["osprey-admin"]
    )
    for admin in (ROOT, other_admin):
        response = _as(admin, store).put(
            "/v1/investigations/inv-1/access/grants/dash-1", json={"level": "viewer"}
        )
        assert response.status_code == 403
        assert response.json()["detail"] == {"error": "right_required", "right": "work_cases"}
    assert set(store.grants) == {"alice"}
    assert _as(ROOT, store).get("/v1/investigations/inv-1").status_code == 404


def test_an_author_renames_the_case_and_a_blank_name_is_refused(store: _Store) -> None:
    client = _as(ALICE, store)

    assert client.patch("/v1/investigations/inv-1", json={"name": " Renamed "}).status_code == 200
    assert store.case.name == "Renamed"
    assert client.patch("/v1/investigations/inv-1", json={"name": "  "}).status_code == 422


def test_every_change_is_readable_in_the_history_by_whoever_opens_the_case(
    store: _Store,
) -> None:
    _as(ALICE, store).put("/v1/investigations/inv-1/access/grants/dash-1", json={"level": "viewer"})

    for who in (ALICE, BOB):
        history = _as(who, store).get("/v1/investigations/inv-1/access/history").json()
        assert [(h["action"], h["subject"], h["level"], h["changed_by"]) for h in history] == [
            ("grant", "dash-1", "viewer", "alice")
        ]
    assert _as(EVE, store).get("/v1/investigations/inv-1/access/history").status_code == 404


def test_a_grantee_name_must_be_a_plain_non_empty_account_name(store: _Store) -> None:
    client = _as(ALICE, store)

    blank = client.put("/v1/investigations/inv-1/access/grants/%20", json={"level": "viewer"})
    too_long = client.put(
        "/v1/investigations/inv-1/access/grants/" + "x" * 300, json={"level": "viewer"}
    )
    bad_level = client.put(
        "/v1/investigations/inv-1/access/grants/dash-1", json={"level": "root"}
    )

    assert blank.status_code == too_long.status_code == bad_level.status_code == 422
    assert set(store.grants) == {"alice"}


# --- removing a case (ADR-052 Amendment 7) ---


def _with_remove(store: _Store) -> _Store:
    async def remove(investigation_id, *, by) -> None:  # type: ignore[no-untyped-def]
        store.removed = True
        store._note(by, "remove", investigation_id, None)

    store.remove = remove  # type: ignore[attr-defined]
    store.removed = False  # type: ignore[attr-defined]
    return store


def test_an_author_removes_the_case_with_a_204_and_it_is_recorded(store: _Store) -> None:
    _with_remove(store)

    response = _as(ALICE, store).delete("/v1/investigations/inv-1")

    assert response.status_code == 204
    assert store.removed  # type: ignore[attr-defined]
    assert store.history[-1].action == "remove"
    assert store.history[-1].changed_by == "alice"


def test_an_editor_or_viewer_cannot_remove_a_case_and_gets_a_403(store: _Store) -> None:
    _with_remove(store)
    reader = Principal(id="rae", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])

    assert _as(BOB, store).delete("/v1/investigations/inv-1").status_code == 403
    assert _as(reader, store).delete("/v1/investigations/inv-1").status_code == 403
    assert not store.removed  # type: ignore[attr-defined]


def test_an_account_with_no_level_cannot_tell_the_case_exists_when_it_tries_to_remove_it(
    store: _Store,
) -> None:
    _with_remove(store)
    assert _as(EVE, store).delete("/v1/investigations/inv-1").status_code == 404
    # R90: an Analyst of the unit (NOT_ADMIN) holds the case at Editor, so is told 403 instead.
    assert _as(NOT_ADMIN, store).delete("/v1/investigations/inv-1").status_code == 403
    assert not store.removed  # type: ignore[attr-defined]


def test_the_administrator_of_the_cases_own_unit_can_remove_a_stranded_case(
    store: _Store,
) -> None:
    """Reading of ADR-052 §4: the safety net that lets an administrator manage a case's access
    also lets them remove a case no Author is left to remove (the blank cases the old Glass made).
    It confers no read access."""
    _with_remove(store)
    store.grants.clear()

    response = _as(ROOT, store).delete("/v1/investigations/inv-1")

    assert response.status_code == 204
    assert store.history[-1].changed_by == "root"
    # R90: the history is the case's, read with a level the administrator does not hold.
    assert _as(ROOT, store).get("/v1/investigations/inv-1/access/history").status_code == 404


def test_the_administrator_of_another_unit_cannot_remove_it(store: _Store) -> None:
    _with_remove(store)
    other_admin = Principal(
        id="root2", clearance="OFFICIAL", org_unit="unit-2", roles=["osprey-admin"]
    )
    assert _as(other_admin, store).delete("/v1/investigations/inv-1").status_code == 404
    assert not store.removed  # type: ignore[attr-defined]
