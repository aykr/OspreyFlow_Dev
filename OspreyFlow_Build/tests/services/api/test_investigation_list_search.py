"""`GET /v1/investigations?q=`: the case list narrowed by name (0.7.5 group 4; the owner's ruling of 5 December 2026, 10:38: the context
bar's Search outside a case is a search of the person's own cases, FRAME_SKETCH_v3 layer 5; `03_CONDUIT_MIDDLEWARE.md`, the case list).

Access control stays where it is (rule 3): the adapter's `list_for` answers only the cases the caller holds a level on, and `q` narrows that
answer, never widens it. So a case the caller cannot see changes nothing, whatever its name: the answer with it is the answer without it,
byte for byte, and no count anywhere moves (rule 3: nothing detectable). Every read path gets an access-control test (rule 4): this is it.

The store is in memory and applies the same level rule the real one does, as `test_investigation_access_routes.py`'s (the real store's
SQL is `test_investigation_access_store.py`'s, against Postgres); `list_for` is the only read the route makes of it. It refuses what the
real store refuses: an account in another unit, or holding no level, is listed nothing.

Which test fails if it is broken (rule 12):
  - `q` not narrowing, or narrowing by letter case                                              -> test_q_keeps_the_cases_whose_name_holds_the_words
  - `q` reaching a case the caller holds no level on, or a hidden case's name moving the answer  -> test_a_case_the_caller_cannot_see_changes_nothing
  - another unit's account finding anything by name                                             -> test_another_units_account_finds_nothing_by_name
  - a blank, too long or repeated `q` answered as a search                                      -> test_q_must_be_one_to_two_hundred_characters
  - no `q` changing the list                                                                    -> test_no_q_is_the_whole_list
  - the hidden-case comparison unable to see a list that skips the access rule (rule 15)          -> test_the_check_finds_a_hidden_case_when_the_access_rule_is_skipped
"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_audit, get_investigations, get_principal
from services.api.investigations import AccessLevel, Investigation

from schemas.domain import Principal

BOB = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
EVE = Principal(id="eve", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])


def _case(case_id: str, name: str) -> Investigation:
    return Investigation(id=case_id, name=name, created_at=datetime(2026, 1, 1, tzinfo=UTC), created_by="alice", owning_unit="unit-1")


class _Store:
    """Cases of unit-1, each with its own grants; `list_for` answers those the caller holds a level on, as the real store's SQL does."""

    def __init__(self, cases: list[tuple[Investigation, dict[str, AccessLevel]]]) -> None:
        self.cases = cases

    async def list_for(self, principal: Principal):  # type: ignore[no-untyped-def]
        if principal.org_unit != "unit-1":
            return []
        return [(case, grants[principal.id]) for case, grants in self.cases if principal.id in grants]

    async def hidden_tab_ids(self, principal: Principal) -> set[str]:
        return set()


class _Audit:
    async def record(self, **kwargs: object) -> None:
        return None


def _as(principal: Principal, store: _Store) -> TestClient:
    app.dependency_overrides[get_investigations] = lambda: store
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_audit] = lambda: _Audit()
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture(autouse=True)
def _clear():  # type: ignore[no-untyped-def]
    yield
    app.dependency_overrides.clear()


VISIBLE = [
    (_case("c-harbour", "Harbour inquiry"), {"bob": AccessLevel.EDITOR}),
    (_case("c-quay", "Quay lights"), {"bob": AccessLevel.VIEWER}),
    (_case("c-moor", "Moor inquiry"), {"bob": AccessLevel.AUTHOR}),
]
#: A case of the same unit Bob holds no level on, named to match every search below.
HIDDEN = (_case("c-secret", "Harbour Quay Moor inquiry (hidden)"), {"alice": AccessLevel.AUTHOR})


def _names(response) -> list[str]:  # type: ignore[no-untyped-def]
    return [c["name"] for c in response.json()]


def test_no_q_is_the_whole_list() -> None:
    response = _as(BOB, _Store(VISIBLE)).get("/v1/investigations")
    assert response.status_code == 200
    assert _names(response) == ["Harbour inquiry", "Quay lights", "Moor inquiry"]


def test_q_keeps_the_cases_whose_name_holds_the_words() -> None:
    client = _as(BOB, _Store(VISIBLE))
    assert _names(client.get("/v1/investigations", params={"q": "inquiry"})) == ["Harbour inquiry", "Moor inquiry"]
    # Letter case aside, and the words' own spaces trimmed.
    assert _names(client.get("/v1/investigations", params={"q": "  QUAY "})) == ["Quay lights"]
    assert client.get("/v1/investigations", params={"q": "lighthouse"}).json() == []


def test_a_case_the_caller_cannot_see_changes_nothing() -> None:
    for q in ("inquiry", "harbour", "hidden", "Moor inquiry (hidden)", "secret"):
        without = _as(BOB, _Store(VISIBLE)).get("/v1/investigations", params={"q": q})
        with_hidden = _as(BOB, _Store([*VISIBLE, HIDDEN])).get("/v1/investigations", params={"q": q})
        assert with_hidden.status_code == without.status_code == 200, q
        # The same answer, byte for byte: no name, no id, no count of the hidden case.
        assert with_hidden.content == without.content, q
        assert "c-secret" not in with_hidden.text, q


def test_another_units_account_finds_nothing_by_name() -> None:
    client = _as(EVE, _Store([*VISIBLE, HIDDEN]))
    for q in ("inquiry", "Harbour", "hidden"):
        response = client.get("/v1/investigations", params={"q": q})
        assert response.status_code == 200, q
        assert response.json() == [], q


def test_q_must_be_one_to_two_hundred_characters() -> None:
    client = _as(BOB, _Store(VISIBLE))
    for bad in ("", "   ", "x" * 201):
        response = client.get("/v1/investigations", params={"q": bad})
        assert response.status_code == 422, repr(bad)
        assert response.json()["detail"]["error"] == "q_refused", repr(bad)
    twice = client.get("/v1/investigations?q=harbour&q=quay")
    assert twice.status_code == 422
    assert twice.json()["detail"]["error"] == "q_refused"
    assert client.get("/v1/investigations", params={"q": "x" * 200}).status_code == 200


class _SkipsAccess(_Store):
    """The defect's own shape: a list that reaches every case of the unit, the caller's level unread (as a name search written as its own
    query, past `list_for`'s rule, would)."""

    async def list_for(self, principal: Principal):  # type: ignore[no-untyped-def]
        if principal.org_unit != "unit-1":
            return []
        return [(case, AccessLevel.VIEWER) for case, _grants in self.cases]


def test_the_check_finds_a_hidden_case_when_the_access_rule_is_skipped() -> None:
    """Rule 15: the hidden-case comparison above is red against a list that skips the access rule."""
    without = _as(BOB, _SkipsAccess(VISIBLE)).get("/v1/investigations", params={"q": "inquiry"})
    with_hidden = _as(BOB, _SkipsAccess([*VISIBLE, HIDDEN])).get("/v1/investigations", params={"q": "inquiry"})
    assert with_hidden.content != without.content
    assert "c-secret" in with_hidden.text
