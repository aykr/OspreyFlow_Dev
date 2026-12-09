"""Every caller of the sign-in registration names the deployment's own settings (`--config`).

`harness.register_sign_in.main` renders the identity provider's clients (their redirect addresses)
and the realm's display name from `--config`, which defaults to the checkout's `osprey.yaml`: the
`default` deployment's. A caller acting on a deployment kept by name (ADR-138) that leaves it out
writes another deployment's addresses onto that one's Keycloak, which then refuses its own
`redirect_uri`. Two callers did (`scripts/refresh.py` for `start --build`, and
`harness/restore.py`), and the owner's "sweep" was locked out (9 December 2026). Each was found by
its own behavioural test (`test_start_build_named_sign_in.py`) only after the fact; this one finds
the next caller by reading the product's sources (rule 12).

**What counts as a caller**, read from the syntax tree of every module under the product's `cli/`,
`harness/`, `scripts/`, `services/` and `packages/`:
- a list holding `"harness.register_sign_in"`, or a name the module binds to that string (an argv
  for `python -m harness.register_sign_in`);
- a list handed to the module's `main`, however it is reached: `register_sign_in.main`,
  `harness.register_sign_in.main`, a module alias (`import harness.register_sign_in as rsi`,
  `from harness import register_sign_in as rsi`), or `main` imported under any name
  (`from harness.register_sign_in import main as register`);
- a list holding `"--keycloak-url"` (the argv a tool hands to `main` through a seam of its own, as
  `scripts/refresh.py` hands it to its injectable `register`).

**What it does not find:** an argv built a piece at a time (`argv.append(...)`) or held in a
variable before it is handed over, other than the shapes above; an import made by `importlib`; a
caller outside those five folders. A new caller in one of those shapes needs its own case here.

Each must name `--config`, as a literal anywhere in it (`*(["--config", ...] if ... else [])`
counts), or through `named_args()`, the CLI's arguments for a deployment kept by name. A caller that
can never act on a named deployment is listed in `NEVER_NAMED`, with why.

The finder is shown to find the known callers (`test_the_finder_finds_every_known_caller`), and to
flag a caller in the shape `scripts/refresh.py` had (`test_a_caller_without_config_is_flagged`).
"""

from __future__ import annotations

import ast
from dataclasses import dataclass
from pathlib import Path

import pytest

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
SCANNED = ("cli", "harness", "scripts", "services", "packages")

#: (file, function): callers that can never act on a deployment kept by name, and why.
NEVER_NAMED = {
    ("cli/ospreyflow/main.py", "_install_on_server"): (
        "a Small server's own install; `install --name` is refused for any mode but lite"
    ),
}

#: The callers there are today, found by reading them (9 December 2026).
KNOWN = {
    ("cli/ospreyflow/main.py", "_install"),
    ("cli/ospreyflow/main.py", "_install_on_server"),
    ("cli/ospreyflow/main.py", "_repair_sign_in"),
    ("scripts/refresh.py", "_refresh"),
    ("harness/restore.py", "_register_sign_in"),
    ("harness/apply.py", "_register_organisation_sign_in"),
}


@dataclass(frozen=True)
class Caller:
    file: str
    function: str
    line: int
    names_config: bool


def _constants(node: ast.AST) -> set[str]:
    return {
        n.value for n in ast.walk(node) if isinstance(n, ast.Constant) and isinstance(n.value, str)
    }


def _names_config(argv: ast.List) -> bool:
    for element in argv.elts:
        if "--config" in _constants(element):
            return True
        if isinstance(element, ast.Starred) and any(
            isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and n.func.attr == "named_args"
            for n in ast.walk(element)
        ):
            return True
    return False


_MODULE = "harness.register_sign_in"


@dataclass(frozen=True)
class _Bindings:
    """The names a module gives the registration: the module itself, its `main`, its name."""

    modules: frozenset[str]
    mains: frozenset[str]
    module_names: frozenset[str]


def _bindings(tree: ast.AST) -> _Bindings:
    modules, mains, module_names = {"register_sign_in"}, set(), set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name == _MODULE and alias.asname:
                    modules.add(alias.asname)
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if node.module == "harness" and alias.name == "register_sign_in":
                    modules.add(alias.asname or alias.name)
                elif node.module == _MODULE and alias.name == "main":
                    mains.add(alias.asname or alias.name)
        elif isinstance(node, ast.Assign | ast.AnnAssign):
            value = node.value
            if isinstance(value, ast.Constant) and value.value == _MODULE:
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                module_names |= {n.id for n in targets if isinstance(n, ast.Name)}
    return _Bindings(frozenset(modules), frozenset(mains), frozenset(module_names))


def _is_register_main(call: ast.Call, bound: _Bindings) -> bool:
    func = call.func
    if isinstance(func, ast.Name):
        return func.id in bound.mains
    if not (isinstance(func, ast.Attribute) and func.attr == "main"):
        return False
    owner = func.value
    if isinstance(owner, ast.Name):
        return owner.id in bound.modules
    return (
        isinstance(owner, ast.Attribute)
        and owner.attr == "register_sign_in"
        and isinstance(owner.value, ast.Name)
        and owner.value.id == "harness"
    )


def _is_argv(node: ast.List, bound: _Bindings) -> bool:
    for element in node.elts:
        if isinstance(element, ast.Constant) and element.value in (_MODULE, "--keycloak-url"):
            return True
        if isinstance(element, ast.Name) and element.id in bound.module_names:
            return True
    return False


def callers_in(source: str, file: str) -> list[Caller]:
    tree = ast.parse(source)
    bound = _bindings(tree)
    parent = {child: node for node in ast.walk(tree) for child in ast.iter_child_nodes(node)}

    def enclosing(node: ast.AST) -> str:
        while node in parent:
            node = parent[node]
            if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
                return node.name
        return "<module>"

    found: dict[int, Caller] = {}
    for node in ast.walk(tree):
        argv: ast.List | None = None
        if isinstance(node, ast.List) and _is_argv(node, bound):
            argv = node
        elif isinstance(node, ast.Call) and _is_register_main(node, bound):
            first = node.args[0] if node.args else None
            argv = first if isinstance(first, ast.List) else None
        if argv is not None:
            found[argv.lineno] = Caller(file, enclosing(argv), argv.lineno, _names_config(argv))
    return sorted(found.values(), key=lambda c: c.line)


def product_callers() -> list[Caller]:
    callers: list[Caller] = []
    for folder in SCANNED:
        for path in sorted((CORE / folder).rglob("*.py")):
            if ".venv" in path.parts or "node_modules" in path.parts:
                continue
            text = path.read_text(encoding="utf-8")
            if "register_sign_in" not in text and "--keycloak-url" not in text:
                continue
            callers += callers_in(text, path.relative_to(CORE).as_posix())
    return callers


def test_the_finder_finds_every_known_caller() -> None:
    """Not vacuous: each caller read by hand is found, so a gate that found none would fail here."""
    found = {(c.file, c.function) for c in product_callers()}
    assert found >= KNOWN, f"not found: {sorted(KNOWN - found)}"


def test_every_caller_that_may_act_on_a_named_deployment_names_its_own_settings() -> None:
    missing = [
        f"{c.file}:{c.line} ({c.function})"
        for c in product_callers()
        if not c.names_config and (c.file, c.function) not in NEVER_NAMED
    ]
    assert not missing, (
        "these hand the sign-in registration no --config, so for a deployment kept by name it "
        f"renders the checkout's (the default deployment's) addresses and name: {missing}"
    )


#: `scripts/refresh.py`'s call as it was at f0bdcb72d: the shape that locked "sweep" out.
REFRESH_AS_IT_WAS = """
def _refresh(directory, repo_root, *, run, register, docker):
    identity = _identity_origin(directory / "deployment.env")
    code = register(
        [
            "--out-root",
            str(directory.parent),
            "--profile",
            directory.name,
            "--keycloak-url",
            identity,
        ]
    )
"""

#: And as it is now.
REFRESH_AS_IT_IS = REFRESH_AS_IT_WAS.replace(
    "            directory.name,\n",
    "            directory.name,\n"
    '            *(["--config", str(settings)] if settings.is_file() else []),\n',
)


def test_a_caller_without_config_is_flagged() -> None:
    (was,) = callers_in(REFRESH_AS_IT_WAS, "scripts/refresh.py")
    assert (was.function, was.names_config) == ("_refresh", False)
    (now,) = callers_in(REFRESH_AS_IT_IS, "scripts/refresh.py")
    assert now.names_config
    # And the CLI's shape: an argv for the module with no named_args() and no --config.
    (cli,) = callers_in(
        "def _repair_sign_in(args, ctx):\n"
        '    step = [*ctx.python, "-m", "harness.register_sign_in", "--profile", "x"]\n',
        "cli/ospreyflow/main.py",
    )
    assert not cli.names_config


#: Each way a module may reach the registration, with an argv that names no --config.
SHAPES = {
    "main imported under another name": (
        "from harness.register_sign_in import main as register\n"
        "def go(out):\n"
        '    register(["--out-root", str(out), "--profile", "x"])\n'
    ),
    "main imported as itself": (
        "from harness.register_sign_in import main\n"
        "def go(out):\n"
        '    main(["--out-root", str(out), "--profile", "x"])\n'
    ),
    "the module imported under another name": (
        "import harness.register_sign_in as rsi\n"
        "def go(out):\n"
        '    rsi.main(["--out-root", str(out), "--profile", "x"])\n'
    ),
    "the module from its package under another name": (
        "from harness import register_sign_in as signing\n"
        "def go(out):\n"
        '    signing.main(["--out-root", str(out), "--profile", "x"])\n'
    ),
    "the module by its dotted name": (
        "import harness.register_sign_in\n"
        "def go(out):\n"
        '    harness.register_sign_in.main(["--out-root", str(out), "--profile", "x"])\n'
    ),
    "the module's name held in a constant": (
        'SIGN_IN = "harness.register_sign_in"\n'
        "def go(ctx):\n"
        '    ctx.step("sign in", [*ctx.python, "-m", SIGN_IN, "--profile", "x"])\n'
    ),
}


@pytest.mark.parametrize("shape", SHAPES)
def test_each_way_of_reaching_the_registration_is_found_and_flagged(shape: str) -> None:
    (found,) = callers_in(SHAPES[shape], "harness/new.py")
    assert (found.function, found.names_config) == ("go", False), shape
    named = SHAPES[shape].replace('"--profile", "x"', '"--profile", "x", "--config", "c"')
    (fixed,) = callers_in(named, "harness/new.py")
    assert fixed.names_config, shape
