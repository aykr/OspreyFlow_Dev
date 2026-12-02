"""ADR-152 invariants I1 and I13: the shared package (`packages/glass-shared`) imports no `sigma`, `@sigma/*`,
`maplibre-gl`, React or `zustand` (but `zustand/vanilla`), as a value or a type: the `no-restricted-imports` and
`no-restricted-syntax` blocks for `packages/glass-shared/**` in `OspreyFlow_Core/eslint.config.js` (slice PL4a).

Until 0.7.5 this file also held `scripts/version_isolation_check.mjs`, which bundled the React workspace and the shared
package and held each front end's drawing libraries to its own manifest's range. With the workspace deleted (slice D3; the
owner's ruling F3 of 1 December 2026) there is no second front end for the page service's versions to be isolated from;
the script and its cases were removed, and the page service's one version of each drawing library is held by
`scripts/same_drawing_versions_check.mjs` (`test_same_drawing_versions.py`). This rule, which reads the package's own
source, is what still holds I13 for the shared package, value import and type import alike.

Which test fails if the invariant is broken (rule 12): an import of a drawing library or React in the shared package, by
any import form, fails `test_the_lint_rule_refuses_a_drawing_library_or_react_by_any_import_form`; a block that does not
reach a source extension fails `test_the_lint_rule_reaches_every_extension_a_source_file_of_the_package_may_have`; a rule
too wide fails `test_the_lint_rule_lets_other_imports_through`. Each plant is linted with the real config at a path inside
the package, as `eslint .` meets the package's own files (rule 15).
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"


def node() -> str:
    found = shutil.which("node")
    assert found, "node is needed"
    return found


def lint(source: str, filename: str = "planted.ts") -> list[dict[str, object]]:
    """ESLint over `source` as if it were `packages/glass-shared/src/<filename>`, with the real config."""
    done = subprocess.run(
        [node(), str(CORE / "node_modules/eslint/bin/eslint.js"), "--stdin", "--stdin-filename", f"packages/glass-shared/src/{filename}", "--format", "json"],
        cwd=CORE,
        input=source,
        capture_output=True,
        text=True,
        timeout=120,
    )
    report = json.loads(done.stdout)
    assert len(report) == 1, done.stdout + done.stderr
    return list(report[0]["messages"])


@pytest.mark.parametrize(
    "source, rule",
    [
        ('import type { Map } from "maplibre-gl";\nexport type M = Map;\n', "@typescript-eslint/no-restricted-imports"),
        ('import type Sigma from "sigma";\nexport type S = Sigma;\n', "@typescript-eslint/no-restricted-imports"),
        ('import { type NodeBorder } from "@sigma/node-border";\nexport type B = NodeBorder;\n', "@typescript-eslint/no-restricted-imports"),
        ('import type { Foo } from "sigma/utils";\nexport type F = Foo;\n', "@typescript-eslint/no-restricted-imports"),
        ('export type { Map } from "maplibre-gl";\n', "@typescript-eslint/no-restricted-imports"),
        ('import type { ReactNode } from "react";\nexport type N = ReactNode;\n', "@typescript-eslint/no-restricted-imports"),
        ('import type { Root } from "react-dom/client";\nexport type R = Root;\n', "@typescript-eslint/no-restricted-imports"),
        ('export type M = import("maplibre-gl").Map;\n', "no-restricted-syntax"),
        ('export type S = import("@sigma/layer-maplibre").Layer;\n', "no-restricted-syntax"),
        ('export const later = () => import("sigma");\n', "no-restricted-syntax"),
        ('import Sigma from "sigma";\nexport default Sigma;\n', "@typescript-eslint/no-restricted-imports"),
    ],
)
def test_the_lint_rule_refuses_a_drawing_library_or_react_by_any_import_form(source: str, rule: str) -> None:
    """The planted `import type` of the owner's evidence, and the other forms a type can name a library by."""
    messages = lint(source)
    assert [m["ruleId"] for m in messages if m["severity"] == 2] == [rule], messages


@pytest.mark.parametrize("extension", ["ts", "tsx", "mts", "cts"])
@pytest.mark.parametrize(
    "source",
    [
        'import type { Map } from "maplibre-gl";\nexport type M = Map;\n',
        'import type Sigma from "sigma";\nexport type S = Sigma;\n',
        'export type M = import("maplibre-gl").Map;\n',
    ],
)
def test_the_lint_rule_reaches_every_extension_a_source_file_of_the_package_may_have(source: str, extension: str) -> None:
    """The brief: the block is for `packages/glass-shared/**`. A type-only `import` in a `.mts` (or `.tsx`, `.cts`) file
    is invisible to the bundler (it drops the import) and to the React check, so the lint rule is the only thing that
    can refuse it; a block limited to `*.ts` leaves `eslint .` not reading the file at all."""
    messages = [m for m in lint(source, f"planted.{extension}") if m["severity"] == 2]
    assert messages, f"nothing refused a type import of a drawing library in planted.{extension}"
    assert {m["ruleId"] for m in messages} <= {"@typescript-eslint/no-restricted-imports", "no-restricted-syntax"}, messages


@pytest.mark.parametrize(
    "source",
    [
        'import type { Graph } from "graphology-types";\nexport type G = Graph;\n',
        'import Graph from "graphology";\nexport const g = new Graph();\n',
        'import { local } from "./sigma";\nexport const l = local;\n',
        'export type L = import("./local").Thing;\n',
        'import { createStore } from "zustand/vanilla";\nexport const s = createStore;\n',
        'import type { Reactive } from "reactive-banana";\nexport type R = Reactive;\n',
    ],
)
def test_the_lint_rule_lets_other_imports_through(source: str) -> None:
    assert [m for m in lint(source) if m["severity"] == 2] == [], source
