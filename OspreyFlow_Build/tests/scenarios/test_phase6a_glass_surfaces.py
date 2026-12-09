"""Phase 6a's own exit criterion, end to end: "Acceptance scenario B's
B6, B9, B10 and B11 pass end to end against Phase 6's existing API." Four stages with
their own passing tests is not that, per this repository's own precedent: `test_phase3_working_
set.py` and `test_phase6_extraction_and_resolution.py` both exist because a scenario-shaped exit
criterion gets a test that runs the scenario, "against the live stack... rather than trusting each
stage's own tests to add up correctly" (Phase 6's own write-up).

Real FastAPI app (`services.api.app`), real ArcadeDB/Postgres/Valkey (`make dev-up`) — the same
`TestClient`-against-real-lifespan shape `test_phase3_working_set.py` established. "Against Phase
6's existing API" is this document's own phrase for what needs proving; every action below goes
through the same HTTP route the Glass itself calls for that action (`services/api/app.py`'s own
route table), in one investigation, as one principal, in the order Stage 1 seeds the rest: B11
(manual link) -> B9 (move the threshold) -> B10 (explain the resulting cluster) -> B6 (the
Dossier, on the document those two entities were extracted from).

**What this does not attempt, and why.** A literal Playwright-plus-live-Conduit run — the actual
rendered Glass, in a browser, against this same live stack — has no precedent anywhere in this
repository: all four existing Playwright suites (`keyboard/`, `a11y/`, `perf/`, `map-verify/`) boot
an isolated Vite harness with every network call intercepted via `page.route`, never a live Conduit
process. Building that combination — a live auth-token flow reaching the browser, a live Conduit
alongside Playwright's own `webServer`, CORS — is real, unscoped test infrastructure work in its
own right, not an extension of an existing pattern, so it is not attempted here rather than
asserted without having been run. This test proves what `test_phase3_working_set.py` already
established counts as "end to end" for an exit criterion in this codebase: the API surface the
Glass calls composes correctly, against the live stack, in one session. It does not prove a human
can operate the four screens — a disclosed gap, recorded
separately, as still outstanding.

**The two entities are minted by placing real extraction candidates over the real place route
(C-0529, commit 67ab2bd5b: a document's finding is placed on its reader's board, no longer
accepted) — real Postgres, real ArcadeDB, real HTTP — but the candidates themselves are written
directly into Postgres rather than produced by a real model call.** The same choice
`test_phase6_extraction_and_resolution.py` makes for its own resolution clauses ("written
directly... since this clause is about the resolution mechanism, not extraction accuracy"): B6/B9/
B10/B11 are about the four Glass surfaces composing correctly, not about extraction accuracy
(already Phase 6's own, separately-proven concern), and the real pinned model's own documented
run-to-run variance would make the two specific entities this scenario threads through all four
steps nondeterministic for no benefit to what this test actually checks. **Placing** them is
real, over HTTP, through the exact route the reader page calls (`place_document_finding_route`) —
that is the step this scenario needs proven (a pending candidate becoming a real, visible node),
not the extraction call ahead of it.

**B9's own honest mechanics, stated rather than glossed over.** A manual "same as" (B11) writes a
`SAME_AS` edge with `score=1.0` (`01_DOMAIN_MODEL.md` §4) — which exceeds every valid τ
(`SetThresholdRequest.threshold` is bounded `[0.0, 1.0]`). Since FC8 (R94; C-0529) B11 draws it
with the board's Same as… (`Boards.same_as`), which writes the edge at once into the case's layer
and answers the item's id, with no resolution delta: the reader's clusters read the edge as the
reader, so B11 now proves the two are one cluster through the explanation, not a delta count. (The
retired `POST …/resolution/link` reprojected in the same call and answered `merged=1`.) B9's own
subsequent `PUT` in this scenario reports a truthfully empty change (`merged=0`) — the pair is already
one cluster, nothing left to newly merge — and this test asserts that honestly rather than
engineering a second, contrived pair just to force a non-zero count on that specific call. What B9's step actually proves here is what matters for this composed story: the
threshold mechanism runs for real (a real reprojection, a real persisted τ) against a state B11
already produced, and that state survives the move unchanged — the same "a manual assertion is
stable under a subsequent resolution move" property `test_phase6_exit_criterion_end_to_end`'s own
clause 3 already proves for a split. A fresh Strict-to-Broad transition on a *Splink-scored* pair
(a score genuinely between the two bands) is exactly what that existing closing pass's own clause 2
already covers — repeating it here, on an unrelated pair, would not make this scenario more
thorough, only longer.
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from services.api.config import PostgresConfig
from services.api.review import ExtractionCandidateStore
from services.extract.candidates import ExtractionCandidate
from tests.conftest import default_claims, sign_token
from tests.services.api.case_dataset import dataset_for, give_case_its_dataset, post_new_case

from adapters.graph_arcadedb.adapter import GraphArcadeDBAdapter
from adapters.graph_arcadedb.client import ArcadeDBClient, ArcadeDBConfig
from conduit_common.identity import new_id
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from schemas.domain import NodeWrite, Principal, Provenance, ProvenanceState, SourceRef

MESSAGE_TEXT = "Dana Mercer met Alex Doe at the depot."
NAME_A = "Dana Mercer"
NAME_B = "Alex Doe"
PRINCIPAL = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1")


@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    """The same shape `test_phase3_working_set.py`'s own fixture uses — `ApiConfig.from_env()`
    reads these at lifespan startup, not import time, so setting them before `TestClient(app)`
    is entered is enough."""
    previous = {
        key: os.environ.get(key)
        for key in ("OIDC_JWKS_URL", "OIDC_ALGORITHMS", "ARCADEDB_DATABASE")
    }
    os.environ["OIDC_JWKS_URL"] = jwks_url
    os.environ["OIDC_ALGORITHMS"] = "RS256"
    os.environ["ARCADEDB_DATABASE"] = "ospreyflow"
    try:
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def _bearer(private_key: rsa.RSAPrivateKey) -> dict[str, str]:
    token = sign_token(private_key, default_claims())
    return {"Authorization": f"Bearer {token}"}


def _handling() -> dict[str, str | None]:
    return {
        "classification": "OFFICIAL",
        "handling_code": "P",
        "originator": "unit-1",
        "owning_unit": "unit-1",
        "action_code": None,
        "sanitisation_code": None,
    }


def _locator(name: str) -> str:
    start = MESSAGE_TEXT.index(name)
    return f"char span {start}-{start + len(name)}"


def _candidate(
    document_id: str, name: str, given_names: str, family_name: str
) -> ExtractionCandidate:
    return ExtractionCandidate(
        id=new_id(),
        document_id=document_id,
        entity_type="Person",
        properties={"given_names": given_names, "family_name": family_name},
        confidence=0.9,
        model="granite4:1b",
        locator=_locator(name),
        excerpt_hash="irrelevant-here",
        handling=_handling(),  # type: ignore[arg-type]
    )


async def _seed_candidates(document_id: str) -> tuple[str, str]:
    """Writes the document text and two `pending` candidates directly into the real Postgres
    store — see this module's own docstring for why extraction itself is not run for real here.
    Returns the two candidates' own ids, for the accept calls the test drives over HTTP below."""
    store = await ExtractionCandidateStore.connect(PostgresConfig.from_env().dsn)
    try:
        await store.store_document_text(document_id, MESSAGE_TEXT, PRINCIPAL)
        (record_a, record_b) = await store.store(
            [
                _candidate(document_id, NAME_A, "Dana", "Mercer"),
                _candidate(document_id, NAME_B, "Alex", "Doe"),
            ],
            PRINCIPAL,
        )
        return record_a.id, record_b.id
    finally:
        await store.close()


async def _fetch_node_json(node_id: str) -> dict[str, Any]:
    """The node the place route (called over HTTP below) just drew, fetched
    back directly against the same real `ospreyflow` ArcadeDB database the running `TestClient`
    app's own lifespan connects to (`api_env` above) — not `adapters.graph_arcadedb.testing.
    arcadedb_adapter`, which provisions its own, separate, uniquely-named database and would see
    nothing the app just wrote. The same direct-client pattern `test_phase3_working_set.py`'s own
    `_arrange_graph` already uses."""
    client = ArcadeDBClient(ArcadeDBConfig.from_env(database="ospreyflow"))
    try:
        graph = GraphArcadeDBAdapter(client, load_uk_le_scheme())
        node = await graph.get_node(node_id, PRINCIPAL)
        assert node is not None
        return node.model_dump(mode="json")
    finally:
        await client.aclose()


async def _write_document_node(document_id: str, datasets: list[str]) -> None:
    """The Document the two entities were extracted from, as a node of the case (A12, the owner's
    rulings of 5 December 2026): the Dossier sends a document's text, and the review queue lists
    and accepts its findings, only where the reader can read a Document node for it in the case.
    Written in the case's dataset, against the same `ospreyflow` database as `_fetch_node_json`,
    the way this module writes the candidates (directly, not by a model)."""
    client = ArcadeDBClient(ArcadeDBConfig.from_env(database="ospreyflow"))
    try:
        graph = GraphArcadeDBAdapter(client, load_uk_le_scheme())
        graph.use_schema(load_default_ontology())  # the app's lifespan applied it to this database
        document = NodeWrite(
            id=document_id,
            type="Document",
            # A held text file's shape (C-0529, 67ab2bd5b: a finding is placed from an uploaded file,
            # `DocumentContentService._held_document`). Its text is read from the candidate store,
            # as the document view always read it; the file itself is not written, as no step reads it.
            properties={"title": "Depot message", "media_kind": "text", "object_ref": f"documents/{document_id}.txt"},
            provenance=Provenance(
                state=ProvenanceState.ASSERTED,
                sources=[SourceRef(document_id=document_id, locator="whole file", excerpt_hash="")],
                first_seen=datetime.now(UTC),
            ),
            handling=_handling(),  # type: ignore[arg-type]
            created_by=PRINCIPAL.id,
            created_at=datetime.now(UTC),
            datasets=datasets,
        )
        tx = await graph.begin_transaction()
        await graph.upsert_nodes([document], tx)
        await graph.commit_transaction(tx)
    finally:
        await client.aclose()


def test_phase6a_exit_criterion_end_to_end(
    api_env: None, keypair: tuple[rsa.RSAPrivateKey, rsa.RSAPublicKey]
) -> None:
    private_key, _ = keypair
    headers = _bearer(private_key)

    document_id = new_id()
    candidate_a_id, candidate_b_id = asyncio.run(_seed_candidates(document_id))

    from services.api.app import app

    with TestClient(app) as client:
        created = post_new_case(client, headers)
        assert created.status_code == 201, created.text
        investigation_id = created.json()["id"]
        # A12 (the owner's rulings and the review of 5 December 2026): the review queue accepts only
        # a finding of a Document the reader can read in the case, so the message is a Document of
        # this case, in its dataset, before its findings are accepted.
        asyncio.run(give_case_its_dataset(investigation_id, PRINCIPAL))
        asyncio.run(_write_document_node(document_id, [dataset_for(PRINCIPAL)]))

        # === Preamble: two real, pending findings become two real, visible nodes — over the
        # === exact HTTP route the reader's own "Place on the board" calls, not a direct GraphPort
        # === write. The conductor's ruling C-0529 (commit 67ab2bd5b, R94) removed the document
        # === findings' accept: a finding is now a suggestion a person places on their own board,
        # === drawn there as Added, asserted by them, the Document its evidence, never promoted on
        # === their behalf (rule 5). So the criterion now shows a placed suggestion, not a published
        # === node. Every step after this preamble is as it was except B6's: its spans now read
        # === `asserted`, not `inferred` (the placed item is the placer's own assertion, Added, never
        # === promoted), and it checks the item is Added.
        # A finding is placed from its Document as the reader's page shows it: on the case
        # (`DocumentContentService` reads it in the case's working set), so it is seeded first.
        on_case = client.post(
            f"/v1/investigations/{investigation_id}/seed",
            headers=headers,
            json={"nodes": [asyncio.run(_fetch_node_json(document_id))], "edges": []},
        )
        assert on_case.status_code == 200, on_case.text
        board = client.post(
            f"/v1/investigations/{investigation_id}/boards", headers=headers, json={"name": "Depot"}
        )
        assert board.status_code == 201, board.text
        place = {
            "board_id": board.json()["id"],
            "marking": "OFFICIAL",
            "grading": {"source": "B", "intelligence": "2", "handling": "1"},
        }
        placed_a = client.post(
            f"/v1/investigations/{investigation_id}/documents/{document_id}/candidates/"
            f"{candidate_a_id}/place",
            headers=headers,
            json=place,
        )
        assert placed_a.status_code == 201, placed_a.text
        node_a_id = placed_a.json()["element_id"]

        placed_b = client.post(
            f"/v1/investigations/{investigation_id}/documents/{document_id}/candidates/"
            f"{candidate_b_id}/place",
            headers=headers,
            json=place,
        )
        assert placed_b.status_code == 201, placed_b.text
        node_b_id = placed_b.json()["element_id"]

        node_a_json = asyncio.run(_fetch_node_json(node_a_id))
        node_b_json = asyncio.run(_fetch_node_json(node_b_id))
        assert node_a_json["datasets"], "the place route stamped no dataset of the case"

        seeded = client.post(
            f"/v1/investigations/{investigation_id}/seed",
            headers=headers,
            json={"nodes": [node_a_json, node_b_json], "edges": []},
        )
        assert seeded.status_code == 200, seeded.text

        # === B11 (Stage 1) — the manual "these two are the same" link, seeding everything below.
        # === The conductor's ruling C-0529 (the owner's ruling on phase 6a's exit criterion): the
        # === link is drawn with the board's own *Same as…*, on the placer's board, where the two
        # === findings were placed. The graph's direct `POST …/resolution/link` is gone (FC8, R94:
        # === it answers 422 `no_link_to_confirm`). *Same as…* writes the SAME_AS edge at once into
        # === the case's layer (score 1.0, asserted, source `manual:{a}:{b}`) and returns the item's
        # === id; it does not re-project at write time, so there is no resolution delta to assert
        # === here. What B11 now proves is what the reader's clusters see: the two are one cluster.
        link_response = client.post(
            f"/v1/investigations/{investigation_id}/boards/{board.json()['id']}/same-as",
            headers=headers,
            json={"a": node_a_id, "b": node_b_id},
        )
        assert link_response.status_code == 201, link_response.text
        assert link_response.json()["edge_id"]
        cluster_id = min(node_a_id, node_b_id)  # `compute_clusters`'s own tie-break convention
        linked = client.get(
            f"/v1/investigations/{investigation_id}/resolution/explain/{cluster_id}",
            headers=headers,
        )
        assert linked.status_code == 200, linked.text
        assert set(linked.json()["member_node_ids"]) == {node_a_id, node_b_id}

        # === B9 (Stage 2) — move the threshold, for real: a genuine `PUT`, a genuine persisted τ,
        # === a genuine (truthfully empty) change summary — see this module's docstring for why
        # === `merged` is correctly 0 here rather than forced non-zero.
        threshold_response = client.put(
            f"/v1/investigations/{investigation_id}/resolution/threshold",
            headers=headers,
            json={"threshold": 0.80},
        )
        assert threshold_response.status_code == 200, threshold_response.text
        threshold_delta = threshold_response.json()
        assert threshold_delta["merged"] == 0
        assert threshold_delta["split"] == 0

        persisted = client.get(
            f"/v1/investigations/{investigation_id}/resolution/threshold", headers=headers
        )
        assert persisted.status_code == 200, persisted.text
        assert persisted.json()["threshold"] == 0.80

        # === B10 (Stage 3) — explain the resulting cluster: the per-comparison weights, not just
        # === the total, and (since this pair was manually asserted, not Splink-scored) the
        # === "Basis" column's own "Asserted by analyst" branch, driven by a real field, not text.
        explain_response = client.get(
            f"/v1/investigations/{investigation_id}/resolution/explain/{cluster_id}",
            headers=headers,
        )
        assert explain_response.status_code == 200, explain_response.text
        explanation = explain_response.json()
        assert set(explanation["member_node_ids"]) == {node_a_id, node_b_id}
        (pair,) = explanation["pairs"]
        assert {pair["node_a"], pair["node_b"]} == {node_a_id, node_b_id}
        assert pair["edge_type"] == "SAME_AS"
        assert pair["manually_asserted"] is True
        assert pair["score"] == 1.0

        # === B6 (Stage 4) — the Dossier, on the document those two entities were extracted from.
        dossier_response = client.get(
            f"/v1/investigations/{investigation_id}/dossier/documents/{document_id}",
            headers=headers,
        )
        assert dossier_response.status_code == 200, dossier_response.text
        document_view = dossier_response.json()
        assert document_view["text"] == MESSAGE_TEXT
        spans_by_node = {span["node_id"]: span for span in document_view["spans"]}
        assert set(spans_by_node) == {node_a_id, node_b_id}
        # Placed (C-0529, 67ab2bd5b): each is the placer's own assertion, as drawn (`asserted`),
        # and stays Added: never verified or merged on anyone's behalf (rule 5).
        assert spans_by_node[node_a_id]["provenance_state"] == "asserted"
        assert spans_by_node[node_b_id]["provenance_state"] == "asserted"
        submitted = client.get(f"/v1/investigations/{investigation_id}/submissions", headers=headers)
        assert submitted.status_code == 200, submitted.text
        states = {s["item_id"]: s["state"] for s in submitted.json()}
        placed_items = {placed_a.json()["item_id"], placed_b.json()["item_id"]}
        assert {states.get(i) for i in placed_items} == {"added"}, states
        a_start, a_end = spans_by_node[node_a_id]["start"], spans_by_node[node_a_id]["end"]
        assert document_view["text"][a_start:a_end] == NAME_A
        b_start, b_end = spans_by_node[node_b_id]["start"], spans_by_node[node_b_id]["end"]
        assert document_view["text"][b_start:b_end] == NAME_B
