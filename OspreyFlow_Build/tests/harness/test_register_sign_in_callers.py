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
- a list holding `"harness.register_sign_in"` (an argv for `python -m harness.register_sign_in`);
- a list handed to `register_sign_in.main(...)`;
- a list holding `"--keycloak-url"` (the argv a tool hands to `main` through a seam of its own, as
  `scripts/refresh.py` hands it to its injectable `register`).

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


def _is_register_main(call: ast.Call) -> bool:
    func = call.func
    return (
        isinstance(func, ast.Attribute)
        and func.attr == "main"
        and isinstance(func.value, ast.Name)
        and func.value.id == "register_sign_in"
    )


def callers_in(source: str, file: str) -> list[Caller]:
    tree = ast.parse(source)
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
        if isinstance(node, ast.List) and {"harness.register_sign_in", "--keycloak-url"} & {
            e.value for e in node.elts if isinstance(e, ast.Constant) and isinstance(e.value, str)
        }:
            argv = node
        elif isinstance(node, ast.Call) and _is_register_main(node):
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
