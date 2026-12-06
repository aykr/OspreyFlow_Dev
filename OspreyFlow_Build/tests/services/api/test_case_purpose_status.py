"""Rule 5 for the case's questions (R97; the draft ADR-128 Amendment 7, Decision 1): "only a person
marks a question answered, never a model."

Which test fails if the sentence is violated (rule 12): the walks below, over the real source, fail
when anything but the person's own route reaches the transition that marks a question answered.
They are pure: they parse files and open no connection. Rule 15: each walk is also run over a
planted violation, in the shape the real code would take, to show it can fail.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): OspreyFlow_Core/services/,
OspreyFlow_Core/scripts/, OspreyFlow_Core/packages/.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

CORE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core"
SERVICES = CORE / "services"
APP = SERVICES / "api" / "app.py"
MODULE = SERVICES / "api" / "case_purpose.py"
STATUS_ROUTE = "set_case_question_status_route"

#: The files that may name the purpose at all: the module itself, the Conduit's routes, and the seed
#: that writes the demo case's purpose (which answers nothing: asserted below).
MAY_NAME_THE_PURPOSE = {MODULE, APP, CORE / "scripts" / "seed_pid.py"}


def _python_files() -> list[Path]:
    return sorted(
        p
        for root in (SERVICES, CORE / "scripts", CORE / "packages")
        for p in root.rglob("*.py")
        if "__pycache__" not in p.parts
    )


def _names_the_purpose(tree: ast.AST) -> bool:
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and (
            (node.module or "").endswith("case_purpose")
            or any(a.name == "case_purpose" for a in node.names)
        ):
            return True
        if isinstance(node, ast.Import) and any(a.name.endswith("case_purpose") for a in node.names):
            return True
    return False


def files_naming_the_purpose(files: list[Path]) -> list[Path]:
    return [p for p in files if _names_the_purpose(ast.parse(p.read_text()))]


def _calls_with_path(tree: ast.AST, attribute: str | None, name: str | None) -> list[tuple[str, ast.Call]]:
    """Each call of `.attribute(...)` or `name(...)`, with the dotted path of the functions and
    classes it sits in ('' at module level)."""
    found: list[tuple[str, ast.Call]] = []

    def walk(node: ast.AST, path: str) -> None:
        for child in ast.iter_child_nodes(node):
            here = path
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                here = f"{path}.{child.name}" if path else child.name
            if isinstance(child, ast.Call):
                func = child.func
                if attribute and isinstance(func, ast.Attribute) and func.attr == attribute:
                    found.append((path, child))
                if name and isinstance(func, ast.Name) and func.id == name:
                    found.append((path, child))
            walk(child, here)

    walk(tree, "")
    return found


def answer_callers_in_app(source: str) -> set[str]:
    """The functions of `app.py` that call `.answer` on the purpose service (the dependency is named
    `case_purpose`)."""
    return {
        path
        for path, call in _calls_with_path(ast.parse(source), "answer", None)
        if isinstance(call.func.value, ast.Name)  # type: ignore[attr-defined]
        and call.func.value.id == "case_purpose"  # type: ignore[attr-defined]
    }


def test_only_the_modules_that_own_the_purpose_name_it() -> None:
    """No module that talks to a model (questions, the explorer, extraction, the jobs) imports the
    purpose, so none can reach its answer."""
    assert set(files_naming_the_purpose(_python_files())) <= MAY_NAME_THE_PURPOSE


def test_a_question_is_answered_from_one_route_and_it_is_the_persons() -> None:
    assert answer_callers_in_app(APP.read_text()) == {STATUS_ROUTE}


def test_the_transition_is_reached_only_from_the_services_answer() -> None:
    callers = {
        path for path, _ in _calls_with_path(ast.parse(MODULE.read_text()), None, "with_answer")
    }
    assert callers == {"CasePurposeService.answer.change"}
    for path in _python_files():
        if path != MODULE:
            assert "with_answer" not in path.read_text(), path


def test_the_seed_answers_nothing() -> None:
    seed = (CORE / "scripts" / "seed_pid.py").read_text()
    assert ".answer(" not in seed
    assert "with_answer" not in seed


def test_the_status_route_takes_a_person_and_the_words_carry_no_status() -> None:
    from services.api.case_purpose import PurposeTextBody, QuestionStatusBody

    assert "status" not in PurposeTextBody.model_fields
    assert PurposeTextBody.model_config.get("extra") == "forbid"
    assert set(QuestionStatusBody.model_fields) == {"status", "dossiers"}
    assert QuestionStatusBody.model_config.get("extra") == "forbid"


# --- each walk, shown red over a planted violation (rule 15) ---------------------------------


def test_the_app_walk_finds_a_second_caller_planted_in_another_route() -> None:
    planted = (
        "async def set_case_question_status_route(case_purpose):\n"
        "    await case_purpose.answer('i', 'q', p, ['d'])\n"
        "async def ask_model_route(case_purpose):\n"
        "    reply = await model.answer()\n"
        "    await case_purpose.answer('i', 'q', p, ['d'])\n"
    )
    assert answer_callers_in_app(planted) == {STATUS_ROUTE, "ask_model_route"}


def test_the_app_walk_ignores_another_service_that_happens_to_have_an_answer() -> None:
    other = "async def f(questions):\n    await questions.answer('q')\n"
    assert answer_callers_in_app(other) == set()


def test_the_transition_walk_finds_a_second_caller_in_the_module() -> None:
    planted = (
        "class CasePurposeService:\n"
        "    async def answer(self):\n"
        "        async def change(locked):\n"
        "            return with_answer(locked, 'q', ['d'], 'p', now)\n"
        "    async def from_a_model(self):\n"
        "        return with_answer(held, 'q', ['d'], 'model', now)\n"
    )
    callers = {path for path, _ in _calls_with_path(ast.parse(planted), None, "with_answer")}
    assert callers == {"CasePurposeService.answer.change", "CasePurposeService.from_a_model"}


@pytest.mark.parametrize(
    "source",
    ["import services.api.case_purpose\n", "from services.api import case_purpose\n",
     "from .case_purpose import CasePurposeService\n"],
)
def test_the_import_walk_finds_each_spelling_of_the_import(tmp_path: Path, source: str) -> None:
    planted = tmp_path / "questions.py"
    planted.write_text(source)
    assert files_naming_the_purpose([planted]) == [planted]
    assert planted not in MAY_NAME_THE_PURPOSE
