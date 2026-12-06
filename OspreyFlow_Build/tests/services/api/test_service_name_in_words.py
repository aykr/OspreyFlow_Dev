"""The Conduit's words never name the product (0.7.5 lane B2, FC17; the owner's ruling R102: "Service name: one setting ... used
for every name a person sees ... internal names (server command, packages, API paths, env vars) stay; a test refuses a
hard-coded product name in user-facing words").

What the Conduit says to a person (a refusal, a status, a notice the pages show) is a string in its code. Each string constant
that is not a docstring is read from the Conduit's own source (`services/`, through `ast`, so a comment or a docstring is never
counted) and none may say "OspreyFlow", except the internal names R102 keeps, listed below with why. The pages' own words are
`apps/pages/test/b2/service-name.test.ts`'s.

Which test fails if it is broken (rule 12; rule 15 by its planted cases):
- a user-facing string naming the product                                       -> test_no_conduit_string_names_the_product
- the scan blind to a plain string, an f-string's text, or blind to a docstring's exemption -> test_the_scan_finds_each_planted_name
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

CORE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core"
SERVICES = CORE / "services"
#: FC17 part 3: the principal package says the Conduit's refusal words too (`ACCESS_OUT_OF_DATE_WORDS`), so it is read.
SCANNED = (SERVICES, CORE / "packages" / "principal_auth")

#: Internal names R102 keeps: what no person reads as the service's name.
KEPT: tuple[re.Pattern[str], ...] = (
    re.compile(r"^OspreyFlow$"),  # the export mark's value, a data stamp the pages check (`export.py`)
    re.compile(r"^OspreyFlow Ingest Studio <osprey@localhost>$"),  # a git commit identity, internal
    re.compile(r"^OspreyFlow (Conduit|Laurium|recogniser)$"),  # an API's title, internal
    re.compile(r"OspreyFlow_(Data|Core|Build)"),  # a folder
    re.compile(r"^OspreyFlow\.Run$"),  # an app role's name in the identity provider, internal (`RUN_APP_ROLE`)
)


def _docstrings(tree: ast.AST) -> set[int]:
    found: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Module | ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            body = node.body
            if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
                found.add(id(body[0].value))
    return found


def named(source: str, where: str = "<planted>") -> list[str]:
    """Each string constant in `source`, not a docstring, that names the product, less the kept internal names."""
    tree = ast.parse(source)
    docs = _docstrings(tree)
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in docs:
            text = node.value
            if "OspreyFlow" in text and not any(k.search(text) for k in KEPT):
                found.append(f"{where}:{node.lineno}: {text.strip()[:90]}")
    return found


def test_no_conduit_string_names_the_product() -> None:
    found = []
    for path in sorted(p for root in SCANNED for p in root.rglob("*.py")):
        if "/tests/" in str(path) or path.name.startswith("test_"):
            continue
        found += named(path.read_text(encoding="utf-8"), str(path.relative_to(CORE)))
    assert found == []


def test_the_scan_finds_each_planted_name() -> None:
    assert len(named('MESSAGE = "its owner has not signed in to OspreyFlow"')) == 1
    assert len(named('def f(who):\n    return f"{who} is an account OspreyFlow itself uses"')) == 1
    assert named('def f():\n    """OspreyFlow, in a docstring."""\n    return 1') == []
    assert named("# OspreyFlow in a comment\nX = 1") == []
    assert named('PATH = "../OspreyFlow_Data/x.duckdb"') == []
