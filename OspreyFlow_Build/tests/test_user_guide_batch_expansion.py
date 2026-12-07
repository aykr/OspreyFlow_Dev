"""The user guide's §5.2 on the cap's batch job (ADR-151, Amendment 1), held to the code: its limits
are the working set's own figures, and each claim the guide makes about the job is one the code
keeps. R146 (no saved views in 0.7.5): the guide offers no smaller view and says the result is kept
with the job, never saved as a view. Red with the guide's old sentence, and with either figure
changed in the code."""

from __future__ import annotations

import re
from pathlib import Path

from services.api import batch_expansion
from services.api.working_set.models import MAX_EDGES, MAX_NODES

GUIDE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core" / "docs" / "user-guide.md"
BATCH_WORDS = Path(__file__).resolve().parents[2] / "OspreyFlow_Core" / "apps" / "pages" / "server" / "views" / "batchWords.ts"


def _section_5_2() -> str:
    text = GUIDE.read_text(encoding="utf-8")
    start = text.index("### 5.2 The graph")
    return text[start : text.index("\n### ", start + 1)]


def test_section_5_2_offers_the_batch_job_at_the_cap() -> None:
    section = _section_5_2()
    flat = re.sub(r"\s+", " ", section)
    # The cap prompt's button, exactly (case's canvas/CapRefusalPrompt.tsx).
    assert "**Run as a batch job**" in flat
    assert "keeps what it finds with the job, for you alone, for a day" in flat
    assert "nothing is added to the case's own graph and no view is saved" in flat
    assert "counted again as you are each time you look" in flat
    # R146: no smaller view, no view's name, no view to open; the job's own words say the same.
    for gone in ("Save a smaller view", "Name for the view", "Open the view", "private view"):
        assert gone not in flat, gone
    assert "for you alone for a day" in batch_expansion.done_words(2, 1)
    assert "no view was saved" in batch_expansion.done_words(2, 1)
    assert "One batch job of yours runs in a case at a time" in flat
    # The batch job page's own sentence, quoted whole (0.7.5's pages, `BATCH_WORDS.closing`; until the guides lane of
    # 4 December 2026, the React panel's): the Conduit's 409 follows the reader's running batch in the case, and only while
    # it runs.
    closing = (
        "Closing this page does not stop the job. While it runs, asking for a batch expansion in this case again follows it."
    )
    assert f'closing: "{closing}",' in BATCH_WORDS.read_text(encoding="utf-8")
    assert f'"{closing}"' in flat


def test_the_guides_figures_are_the_working_sets_limits() -> None:
    flat = re.sub(r"\s+", " ", _section_5_2())
    assert f"more than **{MAX_NODES:,}** nodes or **{MAX_EDGES:,}** links" in flat
    assert (batch_expansion.MAX_NODES, batch_expansion.MAX_EDGES) == (MAX_NODES, MAX_EDGES)
    # "narrow it by link type, depth or dates": the refusal's own advice.
    assert "Narrow it by link type, depth or dates" in batch_expansion._NARROW  # noqa: SLF001
    assert "narrow it by link type, depth or dates" in flat
