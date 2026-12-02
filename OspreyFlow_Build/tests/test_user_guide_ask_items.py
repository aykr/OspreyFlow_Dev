"""User guide §6, *An answer's items* (v0.6.0 item 5, the owner's closed list), held to the code that decides the view's name
(rule 12): the shared package's `questions/answerActions.ts`, which the page service's answer block uses.

Until 0.7.5 slice D3 this file also held §6 to the React workspace's `questions/AnswerActions.tsx` (the two actions, when each is
offered), `questions/showAnswer.ts` (what it says when it cannot show everything) and `App.tsx` (a saved view closed first, the
saved message). The React workspace is deleted (the owner's ruling F3 of 1 December 2026), and those cases with it: the page
service's answer actions are held by its own scenario (`glass_trees/test_govuk_ask_scenario.py`).
"""

from __future__ import annotations

import re

from tests.test_guides_cloud_platform import CORE, USER, section

#: The answer's actions moved to the shared package (ASK2), for the page service's answer block.
SHARED = CORE / "packages/glass-shared/src"


def screen(path: str) -> str:
    source = (SHARED / path).read_text(encoding="utf-8")
    source = re.sub(r"\{/\*.*?\*/\}|/\*.*?\*/", " ", source, flags=re.DOTALL)
    return re.sub(r"\s+", " ", re.sub(r"(?m)^\s*//.*$", " ", source))


def six() -> str:
    return re.sub(r"\s+", " ", section(USER, "## 6"))


def test_save_as_a_view_names_the_view_as_the_code_does() -> None:
    actions = screen("questions/answerActions.ts")
    assert "words.length > 72 ? `${words.slice(0, 72).replace(/\\s+\\S*$/, \"\")}…` : words;" in actions
    assert 'return cut ? `Answer: ${cut}` : "Answer from Ask & Chat";' in actions
    text = six()
    assert ('named "Answer: " and the question (cut at a word after 72 characters), or "Answer from Ask & Chat" when '
            'there is no question') in text  # fmt: skip
