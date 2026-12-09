"""The routes spec/08's AS10, AS21, AS35, GW93, GW151, PQ30 and DR31 cite still ask the right each row names (r2 item 1, rule 12).

F2/C4's investigate sweep added `Depends(require_right(Right.INVESTIGATE))` beside each route's own right, so the rows' quotes of the
one-line `dependencies=[…]` no longer matched and were brought up to the text as it stands. A quote is text; this file is the proof the
text means what the row says: for each route, someone holding every right but the row's (`investigate` included) is refused 403
`right_required` naming exactly it, before the case is looked for; and someone holding it is let past that check.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_principal

from schemas.domain import Principal
from schemas.rights import Right

#: (row, method, path under the case, the right the row names).
CITED = [
    ("AS10", "POST", "/judgements", Right.RECORD_ASSESSMENT),
    ("AS10", "POST", "/gaps", Right.RECORD_ASSESSMENT),
    ("AS10", "POST", "/assumptions", Right.RECORD_ASSESSMENT),
    ("AS21", "POST", "/export", Right.EXPORT),
    ("AS35", "POST", "/export", Right.EXPORT),
    ("GW93", "POST", "/nodes/n-x/suppression-mark", Right.EDIT_GRAPH),
    ("GW93", "DELETE", "/nodes/n-x/suppression-mark", Right.EDIT_GRAPH),
    ("GW151", "PUT", "/nodes/n-x/picture", Right.EDIT_GRAPH),
    ("GW151", "DELETE", "/nodes/n-x/picture", Right.EDIT_GRAPH),
    ("PQ30", "POST", "/patterns/ask", Right.ASK_MODEL),
    ("DR31", "POST", "/documents", Right.EXTRACT_FILES),
]


@pytest.fixture
def client() -> Iterator[TestClient]:
    try:
        yield TestClient(app, raise_server_exceptions=False)
    finally:
        app.dependency_overrides.clear()


def _holding(rights: set[Right]) -> Principal:
    return Principal(id="cited-1", clearance="OFFICIAL", org_unit="unit-1", roles=[f"right:{r.value}" for r in sorted(rights)])


@pytest.mark.parametrize(("row", "method", "path", "right"), CITED, ids=[f"{r} {m} {p}" for r, m, p, _ in CITED])
def test_each_cited_route_refuses_without_the_right_its_row_names(client: TestClient, row: str, method: str, path: str, right: Right) -> None:
    app.dependency_overrides[get_principal] = lambda: _holding(set(Right) - {right})
    answer = client.request(method, f"/v1/investigations/inv-cited{path}", json={})
    assert (answer.status_code, answer.json()) == (403, {"detail": {"error": "right_required", "right": right.value}}), row


@pytest.mark.parametrize(("row", "method", "path", "right"), CITED, ids=[f"{r} {m} {p}" for r, m, p, _ in CITED])
def test_each_cited_route_lets_its_right_past_that_check(client: TestClient, row: str, method: str, path: str, right: Right) -> None:
    """Rule 15's other half: the refusal above is for the row's right, not any: holding it (and investigate), the route goes on."""
    app.dependency_overrides[get_principal] = lambda: _holding({right, Right.INVESTIGATE})
    answer = client.request(method, f"/v1/investigations/inv-cited{path}", json={})
    # Past the check the route goes on to stores this file holds none of, so its answer may be anything but this refusal.
    assert not (answer.status_code == 403 and f'"right":"{right.value}"' in answer.text), (row, answer.status_code, answer.text)
