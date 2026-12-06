"""Rule 5 for the case's questions (R97; the draft ADR-128 Amendment 7, Decision 1): "only a person
marks a question answered, never a model."

Which test fails if the sentence is violated (rule 12): the walks below, over the real source, fail
when anything but the person's own route reaches the transition that marks a question answered.
They are pure: they parse files and open no connection. Rule 15: each walk is also run over a
planted violation, in the shape the real code would take, to show it can fail.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): OspreyFlow_Core/services/,
OspreyFlow_Core/scripts/, OspreyFlow_Core/packages/, OspreyFlow_Core/cli/, OspreyFlow_Core/harness/.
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
#: (which answers nothing: asserted below; until FE11 it writes the brief, the FS5 review's M3).
MAY_NAME_THE_PURPOSE = {MODULE, APP, CORE / "scripts" / "seed_pid.py"}
#: The roots walked (the FS5 review, M2: the command and the harness too).
ROOTS = ("services", "scripts", "packages", "cli", "harness")
#: The service's names as a parameter's type (the FS5 review, M2).
SERVICE_TYPES = {"CasePurposeDep", "CasePurposeService"}


def _python_files() -> list[Path]:
    return sorted(
        p
        for root in (CORE / name for name in ROOTS)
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


def _type_names(annotation: ast.expr | None) -> set[str]:
    """The type names an annotation can stand for: a name, `module.Name`, a string, and through
    `Annotated[T, …]` (app.py's inline dependencies), `Optional[T]` and `T | None` (the FS5
    recheck, M2-R)."""
    if isinstance(annotation, ast.Name):
        return {annotation.id}
    if isinstance(annotation, ast.Attribute):
        return {annotation.attr}
    if isinstance(annotation, ast.Constant) and isinstance(annotation.value, str):
        try:
            return _type_names(ast.parse(annotation.value, mode="eval").body)
        except SyntaxError:
            return {annotation.value.rsplit(".", 1)[-1]}
    if isinstance(annotation, ast.BinOp) and isinstance(annotation.op, ast.BitOr):
        return _type_names(annotation.left) | _type_names(annotation.right)
    if isinstance(annotation, ast.Subscript) and _type_names(annotation.value) & {
        "Annotated",
        "Optional",
        "Union",
    }:
        inner = annotation.slice
        if isinstance(inner, ast.Tuple):
            annotated = "Annotated" in _type_names(annotation.value)
            elements = inner.elts[:1] if annotated else inner.elts
            return set().union(*(_type_names(e) for e in elements))
        return _type_names(inner)
    return set()


def _is_getattr_of_the_service(node: ast.AST) -> bool:
    """`getattr(<anything>, "case_purpose"[, default])`: the service's own getter's shape."""
    return (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "getattr"
        and len(node.args) >= 2
        and isinstance(node.args[1], ast.Constant)
        and node.args[1].value in ("case_purpose", "get_case_purpose")
    )


def _reaches_the_service(node: ast.expr, names: set[str]) -> bool:
    """Whether an expression is the purpose service, in any shape the codebase uses (the FS5 review,
    M2): a name bound to it, an `….case_purpose` attribute (`request.app.state.case_purpose`), a
    `getattr(…, "case_purpose")` call (the recheck, M2-R), or a `get_case_purpose(...)` call."""
    if _is_getattr_of_the_service(node):
        return True
    if isinstance(node, ast.Name):
        return node.id in names
    if isinstance(node, ast.Attribute):
        return node.attr == "case_purpose"
    if isinstance(node, ast.Call):
        func = node.func
        return (isinstance(func, ast.Name) and func.id == "get_case_purpose") or (
            isinstance(func, ast.Attribute) and func.attr == "get_case_purpose"
        )
    if isinstance(node, ast.Await):
        return _reaches_the_service(node.value, names)
    return False


def answer_callers_in_app(source: str) -> set[str]:
    """The functions of `app.py` that call `.answer` on the purpose service, whatever its receiver's
    shape: the name `case_purpose`, a parameter typed `CasePurposeDep` or `CasePurposeService`, a
    local bound to the service, `….case_purpose`, or `get_case_purpose(...)`."""
    found: set[str] = set()
    for function in ast.walk(ast.parse(source)):
        if not isinstance(function, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        names = {"case_purpose"}
        args = function.args
        for arg in [*args.posonlyargs, *args.args, *args.kwonlyargs]:
            if _type_names(arg.annotation) & SERVICE_TYPES:
                names.add(arg.arg)
        for node in ast.walk(function):
            if isinstance(node, ast.Assign) and _reaches_the_service(node.value, names):
                names |= {t.id for t in node.targets if isinstance(t, ast.Name)}
            if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
                if _type_names(node.annotation) & SERVICE_TYPES or (
                    node.value is not None and _reaches_the_service(node.value, names)
                ):
                    names.add(node.target.id)
        for node in ast.walk(function):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "answer"
                and _reaches_the_service(node.func.value, names)
            ):
                found.add(function.name)
    return found


def files_reaching_the_service(files: list[Path]) -> list[Path]:
    """The files that reach the purpose service without importing it: through `….case_purpose`
    (`app.state`), `getattr(…, "case_purpose")` (the recheck, M2-R) or `get_case_purpose` (the FS5
    review, M2)."""
    out: list[Path] = []
    for path in files:
        for node in ast.walk(ast.parse(path.read_text())):
            if (
                (isinstance(node, ast.Attribute) and node.attr in ("case_purpose", "get_case_purpose"))
                or (isinstance(node, ast.Name) and node.id == "get_case_purpose")
                or _is_getattr_of_the_service(node)
            ):
                out.append(path)
                break
    return out


def test_only_the_modules_that_own_the_purpose_name_it() -> None:
    """No module that talks to a model (questions, the explorer, extraction, the jobs) imports the
    purpose, so none can reach its answer."""
    assert set(files_naming_the_purpose(_python_files())) <= MAY_NAME_THE_PURPOSE


def test_a_question_is_answered_from_one_route_and_it_is_the_persons() -> None:
    assert answer_callers_in_app(APP.read_text()) == {STATUS_ROUTE}


def test_no_other_module_reaches_the_service_through_the_app_or_its_dependency() -> None:
    """A module can reach the service with no import, through `app.state` (as `promotion_ageing.py`,
    `sign_in_events.py` and `auth.py` reach theirs) or its dependency: only the routes may."""
    assert set(files_reaching_the_service(_python_files())) <= {APP}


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


@pytest.mark.parametrize(
    "shape",
    [
        "async def ask_model_route(request):\n"
        "    await request.app.state.case_purpose.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(purposes: CasePurposeDep):\n"
        "    await purposes.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(request):\n"
        "    await get_case_purpose(request).answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(request):\n"
        "    service = request.app.state.case_purpose\n"
        "    await service.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(purposes: 'CasePurposeService'):\n"
        "    await purposes.answer('i', 'q', p, ['d'])\n",
        # The FS5 recheck, M2-R: the getter's own shape, and app.py's inline dependencies.
        "async def ask_model_route(request):\n"
        "    svc = getattr(request.app.state, \"case_purpose\", None)\n"
        "    await svc.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(request):\n"
        "    await getattr(request.app.state, \"case_purpose\").answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(\n"
        "    purposes: Annotated[CasePurposeService, Depends(get_case_purpose)],\n"
        "):\n"
        "    await purposes.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(\n"
        "    purposes: typing.Annotated['CasePurposeService', Depends(get_case_purpose)],\n"
        "):\n"
        "    await purposes.answer('i', 'q', p, ['d'])\n",
        "async def ask_model_route(purposes: CasePurposeService | None = None):\n"
        "    await purposes.answer('i', 'q', p, ['d'])\n",
    ],
    ids=[
        "app-state",
        "dependency-named-otherwise",
        "get-call",
        "bound-local",
        "string-type",
        "getattr-bound-local",
        "getattr-inline",
        "annotated",
        "annotated-qualified-string",
        "optional-union",
    ],
)
def test_the_app_walk_finds_each_real_shape_of_a_second_caller(shape: str) -> None:
    """Rule 15's second paragraph: the plant takes the shapes the code really uses (the FS5 review,
    M2), each a second `.answer(...)` beside the status route's."""
    planted = (
        "async def set_case_question_status_route(case_purpose):\n"
        "    await case_purpose.answer('i', 'q', p, ['d'])\n" + shape
    )
    assert answer_callers_in_app(planted) == {STATUS_ROUTE, "ask_model_route"}


@pytest.mark.parametrize(
    "source",
    [
        "async def age(app):\n    await app.state.case_purpose.answer('i', 'q', p, ['d'])\n",
        "def wire(request):\n    return get_case_purpose(request)\n",
        # The FS5 recheck, M2-R: the getter's own shape, from another module.
        "async def age(app):\n"
        "    await getattr(app.state, \"case_purpose\").answer('i', 'q', p, ['d'])\n",
        "async def age(app):\n"
        "    svc = getattr(app.state, \"case_purpose\", None)\n"
        "    await svc.answer('i', 'q', p, ['d'])\n",
    ],
    ids=["app-state", "dependency", "getattr-inline", "getattr-bound-local"],
)
def test_the_reach_walk_finds_a_module_that_reaches_the_service_without_an_import(
    tmp_path: Path, source: str
) -> None:
    planted = tmp_path / "ageing.py"
    planted.write_text(source)
    assert files_reaching_the_service([planted]) == [planted]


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
