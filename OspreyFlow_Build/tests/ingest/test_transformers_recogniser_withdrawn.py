"""W8b, `dslim/bert-base-NER`, is out of 0.7.5 (the owner's R273), and with it the transformers recogniser that loads it.

Three proofs, none of which needs a database:

1. the recognisers that stay (Stanza, spaCy) still resolve with the transformers library absent, and the
   transformers recogniser is not loaded even when its library *is* installed;
2. naming it is refused, in a plain sentence that says it is not in this release, at publish and at run: never a
   silent fallback to another recogniser;
3. no page offers it.
"""

from __future__ import annotations

import importlib.util
import re
import types
from pathlib import Path

import pytest
from schemas.ingest import PipelineGraph, PipelineNode, PipelineNodeKind
from services.api import pipeline_run
from services.api.pipeline_run import recogniser_for_deployment
from services.ingest.pipeline import (
    SUPPORTED_EXTRACT_LIBRARIES,
    WITHDRAWN_EXTRACT_LIBRARIES,
    pipeline_run_violations,
)

from tests.ingest.test_pipeline_graph import CHAIN, CHAIN_EDGES, _graph, _node

STANZA = object()
CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


def _extract(library: str) -> PipelineGraph:
    stage = PipelineNode(
        id="stage",
        kind=PipelineNodeKind.EXTRACT,
        label="Extract",
        config={"library": library, "media": "text", "output": "review_queue"},
    )
    return _graph(
        [*CHAIN, stage, _node("load2", PipelineNodeKind.LOAD)],
        [*CHAIN_EDGES, ("map", "stage"), ("stage", "load2")],
    )


def _library_present(monkeypatch: pytest.MonkeyPatch, *present: str) -> None:
    """The libraries named are importable, as in a deployment built with the `extraction` extra."""
    real = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name, *a, **k: types.SimpleNamespace(name=name) if name in present else real(name, *a, **k),
    )


def test_the_recognisers_that_stay_do_not_need_it() -> None:
    assert SUPPORTED_EXTRACT_LIBRARIES == ("stanza", "spacy")
    assert recogniser_for_deployment(STANZA)("stanza") is STANZA  # type: ignore[arg-type]


def test_the_transformers_recogniser_is_not_loaded_even_with_its_library_installed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _library_present(monkeypatch, "transformers")
    loaded: list[str] = []
    real_import = __import__

    def spy(name: str, *args: object, **kwargs: object) -> object:
        if name.startswith("adapters.recognise_transformers"):
            loaded.append(name)
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr("builtins.__import__", spy)
    assert recogniser_for_deployment(STANZA)("transformers") is None  # type: ignore[arg-type]
    assert loaded == []


def test_publishing_a_pipeline_that_names_it_is_refused_in_words() -> None:
    problems = pipeline_run_violations(_extract("transformers"))
    assert len(problems) == 1, problems
    words = problems[0]
    assert "Transformers" in words and "not part of this release" in words, words
    assert "Stanza" in words and "spaCy" in words, words  # what to choose instead
    assert pipeline_run_violations(_extract("spacy")) == []
    assert pipeline_run_violations(_extract("stanza")) == []


def test_an_unknown_library_is_still_refused_by_the_general_sentence() -> None:
    (words,) = pipeline_run_violations(_extract("nonsense"))
    assert "not part of this release" not in words and "nonsense" in words


def test_the_run_refuses_it_in_the_same_words_and_runs_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Not the lookup's "not available in this deployment", which would say it could be installed."""
    assert "transformers" in WITHDRAWN_EXTRACT_LIBRARIES
    source = Path(pipeline_run.__file__).read_text(encoding="utf-8")
    assert "WITHDRAWN_EXTRACT_LIBRARIES" in source, "the runner must refuse a withdrawn library by its own sentence"
    assert source.index("WITHDRAWN_EXTRACT_LIBRARIES[library]") < source.index("recogniser = recogniser_for(library)")


@pytest.mark.parametrize("folder", ["apps/pages/server", "apps/pages/tree-govuk", "apps/pages/modules"])
def test_no_page_offers_the_transformers_recogniser(folder: str) -> None:
    """A page names a library either as an option value or as a row in the words table the Studio's Extract choices read:
    neither may hold `transformers`."""
    offered = re.compile(r"""value=["']transformers["']|\btransformers\s*:\s*["'`]|["']transformers["']\s*:""")
    found = [
        str(path.relative_to(CORE))
        for path in sorted((CORE / folder).rglob("*"))
        if path.suffix in {".ts", ".njk", ".html", ".tsx"} and offered.search(path.read_text(encoding="utf-8"))
    ]
    assert found == [], found


def test_the_check_for_pages_finds_a_planted_offer(tmp_path: Path) -> None:
    """The shape the real words table has (`transformers: "…"`) and a select's option, so the scan can fail."""
    offered = re.compile(r"""value=["']transformers["']|\btransformers\s*:\s*["'`]|["']transformers["']\s*:""")
    assert offered.search('  transformers: "Transformers NER (fast recogniser)",')
    assert offered.search('<option value="transformers">Transformers</option>')
    assert not offered.search('stanza: "Stanza (fast recogniser)",')
