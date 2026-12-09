"""The case's History route (FS7; R96; rule 4: every read path has its access case). `GET …/case-history` at Viewer with
`investigate`, as the step history is read; the real `CaseHistoryService` over the in-memory dossiers and submissions and a graph that
refuses as the adapter does.

Each invariant and the case that fails without it:
- a Viewer reads the four kinds, newest first, with each kind's count, and the read is audited (`test_a_viewer_reads_the_history`);
- someone with no level gets the missing case's 404; a Reports viewer is refused by the right (R100, R103)
  (`test_no_level_is_missing_and_a_reports_viewer_is_refused`);
- a hidden dossier and an item the reader may not see give no entry and no count (`test_what_the_reader_may_not_see_is_not_there`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from itertools import count
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import (
    get_handling_scheme,
    app,
    get_audit,
    get_dossiers,
    get_graph,
    get_history,
    get_investigations,
    get_principal,
    get_principal_names,
    get_submissions,
    get_valkey,
    get_working_set,
)
from services.api.dossier_service import DossierService
from services.api.dossiers import InMemoryDossiers
from services.api.history import HistoryStepSummary
from services.api.investigations import AccessHistoryEntry
from services.api.submissions import InMemorySubmissionStore

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Principal

from .test_case_brief_routes import EDITOR, STRANGER, VIEWER, _Audit, _LevelAware, _Valkey, _Working
from .test_dossier_service import SECRET_SOURCE, VANCE, _Graph

C = "/v1/investigations/inv-1"
CLEARED = EDITOR.model_copy(update={"clearance": "SECRET"})
REPORTS_VIEWER = VIEWER.model_copy(update={"roles": ["reports_viewer"]})
T0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)


class _Cases(_LevelAware):
    async def access_history(self, investigation_id: str) -> list[AccessHistoryEntry]:
        return [AccessHistoryEntry(changed_at=T0, changed_by="editor-1", action="create", subject=investigation_id)]


class _Steps:
    async def list_steps_by(self, investigation_id: str) -> list[tuple[HistoryStepSummary, str]]:
        return [(HistoryStepSummary(id="s-1", label="Seeded", created_at=T0), "editor-1")]


class _Names:
    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: {"editor-1": "Alex Morgan"}.get(i, i) for i in ids}


class _Rig:
    def __init__(self) -> None:
        self.audit = _Audit()
        self.graph = _Graph(VANCE, SECRET_SOURCE)
        self.submissions = InMemorySubmissionStore()
        ids = count(1)

        async def no_questions(_case: str) -> set[str]:
            return set()

        self.dossiers = DossierService(
            InMemoryDossiers(), self.graph, load_uk_le_scheme(), load_phia_yardstick().labels(), questions=no_questions,
            new_id=lambda: f"d-{next(ids)}", now=lambda: datetime(2026, 12, 2, tzinfo=UTC),
        )  # fmt: skip
        self.principal = EDITOR
        self.client = TestClient(app, raise_server_exceptions=False)
        app.dependency_overrides[get_investigations] = lambda: _Cases()
        app.dependency_overrides[get_principal] = lambda: self.principal
        app.dependency_overrides[get_audit] = lambda: self.audit
        app.dependency_overrides[get_history] = lambda: _Steps()
        app.dependency_overrides[get_working_set] = lambda: _Working()
        app.dependency_overrides[get_valkey] = lambda: _Valkey()
        app.dependency_overrides[get_graph] = lambda: self.graph
        app.dependency_overrides[get_dossiers] = lambda: self.dossiers
        app.dependency_overrides[get_submissions] = lambda: self.submissions
        app.dependency_overrides[get_principal_names] = lambda: _Names()
        # The scheme the case's history reads its submitted items by, as a Conduit holds it (who may view each, `submissions.of_case`).
        app.dependency_overrides[get_handling_scheme] = load_uk_le_scheme

    def as_(self, principal: Principal) -> _Rig:
        self.principal = principal
        return self


@pytest.fixture
def rig() -> Iterator[_Rig]:
    made = _Rig()
    try:
        yield made
    finally:
        app.dependency_overrides.clear()


def test_a_viewer_reads_the_history(rig: _Rig) -> None:
    rig.as_(EDITOR).client.post(f"{C}/dossiers", json={"hypothesis": "Vance runs the supply"})
    read = rig.as_(VIEWER).client.get(f"{C}/case-history")
    assert read.status_code == 200, read.text
    body = read.json()
    assert [(e["kind"], e["what"]) for e in body["entries"]] == [
        ("dossier", "Dossier “Vance runs the supply”: version 1 (started the dossier)"),
        ("case_step", "Seeded"),
        ("case", "Created the case"),
    ]
    assert body["counts"] == {"case_step": 1, "dossier": 1, "data": 0, "case": 1}
    assert body["entries"][1]["by_name"] == "Alex Morgan"
    assert rig.audit.actions[-1] == "get_case_history"


def test_no_level_is_missing_and_a_reports_viewer_is_refused(rig: _Rig) -> None:
    missing = rig.as_(STRANGER).client.get("/v1/investigations/nope/case-history").json()
    answer = rig.client.get(f"{C}/case-history")
    assert (answer.status_code, answer.json()) == (404, missing)
    refused = rig.as_(REPORTS_VIEWER).client.get(f"{C}/case-history")
    assert refused.status_code == 403 and refused.json()["detail"]["error"] == "right_required"


async def test_what_the_reader_may_not_see_is_not_there(rig: _Rig) -> None:
    hidden = rig.as_(CLEARED).client.post(f"{C}/dossiers", json={"hypothesis": "A source names the supplier"}).json()["id"]
    rig.client.post(f"{C}/dossiers/{hidden}/items", json={"node_id": "node-source", "side": "for"})
    # The item's own handling, as a drawing records it (`SubmissionStore.add`): with none, the store shows it to no one.
    await rig.submissions.add("node-source", case_id="inv-1", dataset_id="ds-1", by="editor-1", handlings=[SECRET_SOURCE.handling])
    shown = rig.as_(VIEWER).client.get(f"{C}/case-history").json()
    assert shown["counts"]["dossier"] == 0 and shown["counts"]["data"] == 0
    assert "Source 41" not in str(shown) and "A source names" not in str(shown)
    cleared = rig.as_(CLEARED).client.get(f"{C}/case-history").json()
    assert cleared["counts"]["dossier"] == 2 and cleared["counts"]["data"] == 1
