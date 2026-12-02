"""The user guide's §6, Ask & Chat, held to the Conduit as built (ADR-098 Amendment 7, Part D of v0.5.2; ADR-144 decision 4):
the refusal of a question too long to search, and the case level asking needs. Each case reads the code that says it, so the
guide's sentence turns red when the route changes (rule 12).

Until 0.7.5 slice D3 this file also held §6 to the React panel's own words (its *Read from* choices, its *About* and *Will
read* lines, its markers, its drawer and page). The React workspace is deleted (the owner's ruling F3 of 1 December 2026),
and those cases with it: what the page service says is held by its own scenario (`glass_trees/test_govuk_ask_scenario.py`).
"""

from __future__ import annotations

import re
from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"
GUIDE = (CORE / "docs" / "user-guide.md").read_text(encoding="utf-8")


def ask_paragraph() -> str:
    """§6's paragraph on Ask & Chat, whitespace folded."""
    m = re.search(r"^## 6\. Ask & Chat.*?^(\*\*Ask & Chat\*\*.*?)(?:\n\n)", GUIDE, re.MULTILINE | re.DOTALL)
    assert m, "§6's Ask & Chat paragraph"
    return re.sub(r"\s+", " ", m.group(1))


def test_section_6_says_whole_case_refuses_a_question_too_long_as_the_conduit_does() -> None:
    """ADR-098 Amendment 9: the Conduit's 200-character refusal, read from the code that says it."""
    text = ask_paragraph()
    from services.api.questions import MAX_QUERY_CHARS, QuestionTooLongToSearchError

    refused = QuestionTooLongToSearchError(MAX_QUERY_CHARS + 1).words
    assert f"at most {MAX_QUERY_CHARS} characters" in refused and "Shorten the question" in refused
    assert f"a question of more than {MAX_QUERY_CHARS} characters is refused, with what to do" in text
    assert "Whole case is not available" not in text and "not available yet" not in text


def test_section_6_gives_asking_the_case_level_the_route_requires() -> None:
    app = (CORE / "services" / "api" / "app.py").read_text(encoding="utf-8")
    m = re.search(r'@app\.post\(\s*"/v1/investigations/\{investigation_id\}/questions",.*?\)\nasync def ask_question_route\(\s*investigation: (\w+)', app, re.DOTALL)
    assert m, "the ask route"
    level = {"InvestigationEditorDep": "Editor", "InvestigationViewerDep": "Viewer"}[m.group(1)]
    assert f"Asking needs {level}." in ask_paragraph()
