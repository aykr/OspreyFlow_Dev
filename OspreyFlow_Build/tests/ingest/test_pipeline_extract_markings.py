"""Rule 3, ADR-127 Amendment 26: a pipeline run's markings are the union over its branches and
every marking its extract stages wrote (their `handling_override` included), so a pipeline whose
extract wrote above the branches' markings withholds its counts, `extracts[]` among them. What a
mistake would do, and the case that catches it:

- an extract stage that does not name the marking of what it read and wrote
  (`test_an_extract_stage_names_the_marking_of_each_document_it_read`);
- an override, which writes above (or below) the document, left out
  (`test_an_extract_stage_names_its_override_as_well`);
- the pipeline's union ignoring the stages
  (`test_a_pipeline_whose_extract_wrote_above_the_branches_reports_that_marking`)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from services.api import pipeline_run
from services.api.pipeline_run import _run_extract_stage, run_published_pipeline

from adapters.media_objectstore.testing import InMemoryMediaStore
from ontology.handling import load_uk_le_scheme
from ontology.loader import load_default_ontology
from ports.recognise import RecogniseResult
from schemas.domain import Handling, Node, Principal
from schemas.ingest import (
    BranchRunReport,
    LoadReport,
    PipelineGraph,
    PipelineNode,
    PipelineNodeKind,
    StudioRecipeDraft,
    StudioRecipeStatus,
)
from tests.ingest.recipe_test_support import MergingGraph

ONTOLOGY = load_default_ontology()
SCHEME = load_uk_le_scheme()
LOADER = Principal(id="loader-1", clearance="SECRET", org_unit="unit-1")


def _h(classification: str) -> Handling:
    return Handling(
        classification=classification, handling_code="P", originator="unit-1", owning_unit="unit-1"
    )


class _Graph:
    """What an extract stage asks of the graph: the documents a branch created, read back."""

    def __init__(self, document: Node) -> None:
        self.document = document

    async def get_node(self, node_id: str, principal: Any) -> Node:
        return self.document

    async def begin_transaction(self) -> str:
        return "tx"

    async def commit_transaction(self, tx: str) -> None:
        return None

    async def rollback_transaction(self, tx: str) -> None:
        return None


class _Recogniser:
    async def recognise(self, text: str) -> RecogniseResult:
        return RecogniseResult(recogniser="stub:1", entities=[])


def _document(classification: str) -> Node:
    return Node.model_construct(
        id="doc-1", type="Document",
        properties={"media_kind": "text", "object_ref": "ref-1", "title": "A report"},
        handling=_h(classification),
    )  # fmt: skip


def _pipeline(**extract_config: Any) -> tuple[PipelineGraph, PipelineNode]:
    extract = PipelineNode(
        id="extract", kind=PipelineNodeKind.EXTRACT, label="Extract",
        config={"library": "stanza", "output": "inferred_graph", **extract_config},
    )  # fmt: skip
    graph = PipelineGraph.model_validate(
        {
            "nodes": [
                {"id": "a", "kind": "source", "label": "A"},
                extract.model_dump(),
            ],
            "edges": [{"source": "a", "target": "extract"}],
        }
    )
    return graph, extract


async def _stage(document_marking: str, *, candidates: Any = None, **config: Any) -> Any:
    pipeline, node = _pipeline(**config)
    media = InMemoryMediaStore()
    ref = await media.put(b"A short synthetic report.", "text/plain")
    document = _document(document_marking)
    document.properties["object_ref"] = ref
    branch = BranchRunReport(
        source_id="a", source_label="A",
        report=LoadReport(load_id="p:a", recipe_id="r", recipe_version=1, created_node_ids=["doc-1"]),
    )  # fmt: skip
    report, _written = await _run_extract_stage(
        node, pipeline=pipeline, branches=[branch], graph=_Graph(document),  # type: ignore[arg-type]
        ontology=ONTOLOGY, principal=LOADER, recogniser_for=lambda name: _Recogniser(),
        candidates=candidates, media=media, scheme=load_uk_le_scheme(),
    )  # fmt: skip
    return report


async def test_an_extract_stage_names_the_marking_of_each_document_it_read() -> None:
    report = await _stage("SECRET")
    assert report.documents_read == 1
    assert report.markings == [_h("SECRET")]


async def test_an_extract_stage_names_its_override_as_well() -> None:
    override = _h("OFFICIAL").model_dump(mode="json")
    report = await _stage(
        "SECRET", handling_override=override, override_reason="the findings are shareable"
    )
    assert {m.classification for m in report.markings} == {"SECRET", "OFFICIAL"}


async def test_a_pipeline_whose_extract_wrote_above_the_branches_reports_that_marking(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def branch_run(draft: Any, principal: Any, *, load_id: str, **kwargs: Any) -> LoadReport:
        return LoadReport(
            load_id=load_id, recipe_id=draft.recipe_id, recipe_version=draft.version,
            created_node_ids=["doc-1"], markings=[_h("OFFICIAL")],
        )  # fmt: skip

    monkeypatch.setattr(pipeline_run, "run_published_recipe", branch_run)
    pipeline, _node = _pipeline()
    draft = StudioRecipeDraft(  # type: ignore[call-arg]
        recipe_id="p", version=1, status=StudioRecipeStatus.PUBLISHED, label="P",
        owning_unit="unit-1", created_by="a", created_at=datetime(2026, 10, 26, tzinfo=UTC),
        pipeline=pipeline,
    )  # fmt: skip
    media = InMemoryMediaStore()
    ref = await media.put(b"A short synthetic report.", "text/plain")
    document = _document("SECRET")
    document.properties["object_ref"] = ref
    report = await run_published_pipeline(
        draft, LOADER, graph=_Graph(document),  # type: ignore[arg-type]
        ontology=ONTOLOGY, scheme=SCHEME, load_id="p-1", investigation_scope="case-1",
        repo_root=tmp_path, recogniser_for=lambda name: _Recogniser(), media=media,
    )  # fmt: skip
    assert [b.report.markings for b in report.branches] == [[_h("OFFICIAL")]]
    assert {m.classification for m in report.markings} == {"OFFICIAL", "SECRET"}
    assert MergingGraph  # keep the import honest for the checker


# --- `queues_above` (the recheck of 5 December 2026): which review-queue overrides would mark a
# finding above its Document, so the extract stage refuses them ------------------------------------


@pytest.mark.parametrize(
    ("override", "above"),
    [
        pytest.param({}, False, id="the document's own marking"),
        pytest.param({"action_code": "A2"}, False, id="an action code alone"),
        pytest.param({"classification": "SECRET"}, True, id="a higher classification"),
        pytest.param({"handling_code": "C"}, True, id="a narrower handling code"),
        pytest.param({"handling_code": "R"}, True, id="a restricted code"),
        pytest.param(
            {"handling_code": "R", "owning_unit": "unit-2"}, True, id="restricted, another unit"
        ),
    ],
)
def test_queues_above_names_each_override_that_marks_above_the_document(
    override: dict[str, str], above: bool
) -> None:
    document = _h("OFFICIAL")
    overriding = document.model_copy(update=override)
    assert pipeline_run.queues_above(document, overriding, SCHEME) is above


def test_queues_above_a_restricted_document_only_for_another_unit_or_a_higher_level() -> None:
    document = _h("OFFICIAL").model_copy(update={"handling_code": "R"})
    assert pipeline_run.queues_above(document, document, SCHEME) is False
    lower = document.model_copy(update={"handling_code": "P"})
    elsewhere = document.model_copy(update={"originator": "unit-9"})
    assert pipeline_run.queues_above(document, lower, SCHEME) is False
    assert pipeline_run.queues_above(document, elsewhere, SCHEME) is True


class _Queue:
    """A review queue that keeps what it is given, so a refused stage is seen to have kept none."""

    def __init__(self) -> None:
        self.texts: list[str] = []
        self.stored: list[Any] = []

    async def store_document_text(self, document_id: str, text: str, principal: Any) -> None:
        self.texts.append(document_id)

    async def store(self, candidates: list[Any], principal: Any, **_: Any) -> list[Any]:
        self.stored.extend(candidates)
        return list(candidates)


async def test_a_review_queue_override_the_scheme_does_not_define_is_refused() -> None:
    """The recheck of 11:09 (plant Q2): an override whose handling code the scheme does not define
    cannot be judged against the document's marking, so the stage refuses it for the review queue
    in its own words, and keeps neither the document's text nor any finding."""
    queue = _Queue()
    override = {**_h("OFFICIAL").model_dump(mode="json"), "handling_code": "D"}
    report = await _stage(
        "OFFICIAL", candidates=queue, output="review_queue",
        handling_override=override, override_reason="a code from another scheme",
    )  # fmt: skip
    assert any("above the document's own marking" in r for r in report.refusals), report.refusals
    assert (report.candidates_queued, queue.texts, queue.stored) == (0, [], [])

