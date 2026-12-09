"""Lane a1, ADR-010 Amendment 3 decision 7 (rule 12): every write that can change the stored handling of a node
that already exists asks for its events to follow (`services/api/end_handling.request_after_write`), or says here why
it never changes one.

A node is written by `GraphPort.upsert_nodes`; the store joins a write onto a live node of the same id (never lower,
ADR-102), so a write onto an existing id can raise it. Each module under `services/` that calls `upsert_nodes` is
listed below with its verdict, read from the code on 3 December 2026. A new caller fails
`test_every_node_writer_has_a_verdict` until it is given one, so a re-marking write cannot be added without its
request. The planted case shows the check flags such a caller."""

from __future__ import annotations

from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"

REQUESTS = "requests its events' new marking"

#: Each caller of `upsert_nodes` under `services/`, and why it is safe.
VERDICTS: dict[str, str] = {
    "services/api/boards.py": REQUESTS,  # `edit` raises a drawn node in place; every other write is a fresh id
    "services/api/case_gazetteers.py": REQUESTS,  # a copy written again over a held copy (fixed copy ids)
    "services/api/dataset_scope.py": "the stamping wrapper: passes its callers' writes on, a writer of none itself",
    "services/api/app.py": "the site grid's move writes the node again at its own stored handling",
    "services/api/document_content.py": "a Document by its content's hash: a HOLDS target, which has no instant, "
    "so no event names it",
    "services/api/entity_pictures.py": "a picture Document: a DEPICTS target, which has no instant, so no event "
    "names it",
    "services/api/email_extraction.py": "an email's Document, by its event's id, written each time at that "
    "event's handling: never changed, and named by no event",
    # services/api/document_reader.py wrote a mark's node until FC10 (R94; C-0529): a mark is a suggestion now.
    "services/api/drawn_merge.py": "fresh ids in the dataset merged into",
    "services/api/rule_evaluation.py": "Alert nodes and a screening match's listed party, fresh ids; no event "
    "names an Alert",
    # services/extract/writer.py wrote an extraction's Document until A12 (ca43ef93d): the accept writes none, the node
    # already exists, and its confirmation or retraction is a replacement, not `upsert_nodes`.
    "services/ingest/engine.py": "created nodes take fresh ids; a matched node is written nothing; a Document "
    "merged by its hash is a HOLDS target, named by no event",
}


def _callers(root: Path) -> set[str]:
    return {
        path.relative_to(root).as_posix()
        for path in (root / "services").rglob("*.py")
        if ".upsert_nodes(" in path.read_text(encoding="utf-8")
    }


def _without_verdict(root: Path, verdicts: dict[str, str]) -> list[str]:
    return sorted(_callers(root) - verdicts.keys())


def test_every_node_writer_has_a_verdict() -> None:
    assert _without_verdict(CORE, VERDICTS) == []


def test_no_verdict_names_a_module_that_no_longer_writes_nodes() -> None:
    assert sorted(VERDICTS.keys() - _callers(CORE)) == []


def test_a_writer_that_requests_does_request() -> None:
    for module, verdict in VERDICTS.items():
        if verdict == REQUESTS:
            assert "request_after_write(" in (CORE / module).read_text(encoding="utf-8"), module


def test_the_check_flags_a_new_node_writer(tmp_path: Path) -> None:
    """Rule 15: a planted caller, in the shape the real ones have (`await graph.upsert_nodes([write], tx)`)."""
    (tmp_path / "services" / "api").mkdir(parents=True)
    (tmp_path / "services" / "api" / "remark.py").write_text(
        "async def remark(graph, write, tx):\n    await graph.upsert_nodes([write], tx)\n", encoding="utf-8"
    )
    assert _without_verdict(tmp_path, VERDICTS) == ["services/api/remark.py"]
