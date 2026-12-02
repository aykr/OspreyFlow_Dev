"""The shared package (`packages/glass-shared`) as a plain package the page service and the harness build from (ADR-152
decision 6, "logic, stores, the panel pattern, the Conduit client, the keyboard action registry"; slice PL4c, the third of
the PL4 slices; the owner's confirmations of 20 November 2026).

Until 0.7.5 this file was the proof of PL4c's move of six plain TypeScript files out of the React workspace into the package:
that none was left behind, that each moved byte for byte but its imports, that nothing named an old path and that every
importer reached the package by its name. The React workspace is deleted (slice D3; the owner's ruling F3 of 1 December
2026), so those cases, whose subject was the move, were withdrawn. What is held still is the package itself.

Which test fails if the invariant is broken (rule 12):

* the manifest listing more or less than `graphology`, `graphology-communities-louvain` and `zustand` as dependencies,
  Louvain (the package's alone since GG2g3; the owner's answer to Q-GRAPH1-4, 29 November 2026) at another range than
  `^2.0.2`, or a name from the React family anywhere, or a source file importing `zustand` other than through
  `zustand/vanilla` (whose main entry pulls React in): `test_the_manifest_lists_graphology_and_zustand_and_nothing_from_react`,
  `test_the_source_imports_zustand_only_through_vanilla`, `test_the_lint_rule_refuses_the_zustand_that_pulls_in_react` and
  (for `import("zustand")` as a type or an expression, in every extension) `test_the_lint_selectors_refuse_the_zustand_that_pulls_in_react_as_a_type_or_a_dynamic_import`;
* each of four gates (`make colour-drift-check`, `design-check`, `ui-words-check`, `no-branches-check`) that stops
  reading `packages/glass-shared/src`, or reads fewer files than it did after D3: `test_each_gate_reads_packages_glass_shared_src`,
  `test_each_gate_reads_no_fewer_files_than_before` and one plant case for each gate, shown clean beside it;
* the two images that build from the package (the page service's and the harness's front-end stage) not copying its source,
  or copying more than its source and manifest: `test_the_two_images_copy_the_package_s_source`.

Each guard is shown red on a planted regression in the shape the real code writes it (rule 15), each case first showing the
same file clean.

**This file walks:** `OspreyFlow_Core/packages/glass-shared/` (its source and manifest), and temporary copies of
`packages/glass-shared/src` for the plants (copied, never written: `make test` runs on several workers, and a plant in the
real folder would be seen by every reader of it). It also reads `harness/Dockerfile` and `apps/pages/Dockerfile` by name,
and the four gates walk what they are configured to walk.
"""

# The planted lines below are the real call-site shapes, kept on one line as the tree wrote them (rule 15), and the
# prose beside them names whole paths: neither is wrapped. `OspreyFlow_Build` is not under ruff's line-length rule.
# ruff: noqa: E501

from __future__ import annotations

import json
import re
import shutil
import subprocess
from collections.abc import Iterable
from pathlib import Path

import pytest
from tools import colour_drift_check, design_check, no_branches_check, ui_words_check
from tools.layout import CORE, ROOT

PACKAGE = "OspreyFlow_Core/packages/glass-shared/"
SHARED = PACKAGE + "src/"
SHARED_SRC = CORE / "packages" / "glass-shared" / "src"
# ------------------------------------------------------------------------------------------------ the manifest and zustand

_REACT_FAMILY = re.compile(
    r"^(react|react-dom|react-.+|@types/react|@types/react-dom|@types/react-.+|preact.*)$"
)
_ZUSTAND = re.compile(
    r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)["'](zustand(?:/[^"']*)?)["']"""
)
LOUVAIN_RANGE = "^2.0.2"


def manifest_problems(shared_manifest: dict[str, dict[str, str]]) -> list[str]:
    problems = []
    dependencies = shared_manifest.get("dependencies", {})
    names = ["graphology", "graphology-communities-louvain", "zustand"]
    if sorted(dependencies) != names:
        problems.append(f"dependencies are {sorted(dependencies)}, not {names}")
    louvain = dependencies.get("graphology-communities-louvain")
    if louvain != LOUVAIN_RANGE:
        problems.append(f"graphology-communities-louvain is {louvain!r}, not {LOUVAIN_RANGE!r}")
    for kind in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
        for name in shared_manifest.get(kind, {}):
            if _REACT_FAMILY.match(name):
                problems.append(f"{kind} names {name}")
    return problems


def zustand_problems(root: Path) -> tuple[list[str], int]:
    """Each import of `zustand` in the package's source other than `zustand/vanilla`, and the imports of it looked at."""
    bad: list[str] = []
    seen = 0
    for path in sorted((root / "packages" / "glass-shared" / "src").rglob("*.ts")):
        for hit in _ZUSTAND.finditer(path.read_text(encoding="utf-8")):
            seen += 1
            if hit.group(1) != "zustand/vanilla":
                bad.append(f"{path.relative_to(root).as_posix()}: {hit.group(1)}")
    return bad, seen


def _eslint_messages(source: str, filename: str, rule_suffix: str) -> list[str]:
    done = subprocess.run(
        ["npx", "--no-install", "eslint", "--stdin", "--stdin-filename", f"packages/glass-shared/src/{filename}", "--format", "json"],
        cwd=CORE, input=source, capture_output=True, text=True, check=False,
    )  # fmt: skip
    results = json.loads(done.stdout)
    return [
        m["message"]
        for r in results
        for m in r["messages"]
        if str(m.get("ruleId", "")).endswith(rule_suffix)
    ]


def eslint_refusals(source: str) -> list[str]:
    """The `no-restricted-imports` messages ESLint gives `source` read as a file of the shared package (a name, never a file)."""
    return _eslint_messages(source, "planted.ts", "no-restricted-imports")


def eslint_syntax_refusals(source: str, filename: str = "planted.ts") -> list[str]:
    """The `no-restricted-syntax` messages: the selectors for `import("name")` as a type and as an expression."""
    return _eslint_messages(source, filename, "no-restricted-syntax")


# ---------------------------------------------------------------------------------------------------- the images

PAGES_DOCKERFILE = "OspreyFlow_Core/apps/pages/Dockerfile"
HARNESS_DOCKERFILE = "OspreyFlow_Core/harness/Dockerfile"
_COPY = re.compile(r"^COPY\s+(packages/glass-shared/\S*)\s+(\S+)\s*$", re.M)


def _frontend_stage(dockerfile: str) -> str:
    return dockerfile.split("AS frontend-builder", 1)[1].split("\nFROM ", 1)[0]


def image_problems(text: str) -> list[str]:
    """What is wrong with the lines of one image's build stage that copy the package: its `src` is copied, to the same
    place, and nothing but `src` and the manifest is (the tests and the config stay out)."""
    copies = _COPY.findall(text)
    problems = []
    if ("packages/glass-shared/src", "./packages/glass-shared/src") not in [
        (s.rstrip("/"), t.rstrip("/")) for s, t in copies
    ]:
        problems.append("no `COPY packages/glass-shared/src ./packages/glass-shared/src`")
    problems += [
        f"copies {s}"
        for s, _ in copies
        if s.rstrip("/") not in {"packages/glass-shared/src", "packages/glass-shared/package.json"}
    ]
    return problems


# ----------------------------------------------------------------------------------------------- the real tree: cases


def test_the_manifest_lists_graphology_and_zustand_and_nothing_from_react() -> None:
    shared = json.loads(
        (CORE / "packages" / "glass-shared" / "package.json").read_text(encoding="utf-8")
    )
    assert manifest_problems(shared) == []


def test_a_manifest_that_lists_more_or_less_or_react_is_found() -> None:
    """Red for the check above: the real manifest, then the manifest planted in each of its failings."""
    real = json.loads((CORE / "packages" / "glass-shared" / "package.json").read_text(encoding="utf-8"))
    good = {"dependencies": dict(real["dependencies"])}
    assert manifest_problems(good) == []
    assert manifest_problems({"dependencies": {"graphology": good["dependencies"]["graphology"]}})  # two short
    without = {k: v for k, v in good["dependencies"].items() if k != "graphology-communities-louvain"}
    assert manifest_problems({"dependencies": without})  # Louvain alone short
    louvain_moved = {**good["dependencies"], "graphology-communities-louvain": "^2.0.1"}
    assert manifest_problems({"dependencies": louvain_moved}) == [
        "graphology-communities-louvain is '^2.0.1', not '^2.0.2'"
    ]
    assert manifest_problems({"dependencies": {**good["dependencies"], "immer": "^11.1.21"}})  # one more
    assert manifest_problems({"dependencies": {**good["dependencies"], "react": "^19.3.1"}})  # React
    assert manifest_problems({**good, "devDependencies": {"@types/react": "^19.3.0"}})  # React's types


def test_the_source_imports_zustand_only_through_vanilla() -> None:
    bad, seen = zustand_problems(ROOT / "OspreyFlow_Core")
    assert seen >= 1, (
        "the walk found no import of zustand in the package: the store is not there, or the pattern does not match it"
    )
    assert bad == []


def test_an_import_of_zustand_other_than_vanilla_is_found(tmp_path: Path) -> None:
    """Red for the check above, at the store's own line: the real store's `zustand/vanilla` import is clean, and
    `import { create } from "zustand"` in its place (and `zustand/react`, and a type import) is not."""
    store = (SHARED_SRC / "workingset" / "store.ts").read_text(encoding="utf-8")
    line = 'import { createStore, type StoreApi } from "zustand/vanilla";'
    assert line in store, "the store no longer imports zustand/vanilla by that line"
    target = tmp_path / "packages" / "glass-shared" / "src" / "workingset" / "store.ts"
    target.parent.mkdir(parents=True)
    target.write_text(store, encoding="utf-8")
    assert zustand_problems(tmp_path) == ([], 1)
    for planted in (
        'import { create } from "zustand";',
        'import { useStore } from "zustand/react";',
        'import type { StoreApi } from "zustand";',
        'import { create } from "zustand/traditional";',
    ):
        target.write_text(store.replace(line, planted, 1), encoding="utf-8")
        assert len(zustand_problems(tmp_path)[0]) == 1, f"{planted} is not found"


def test_the_lint_rule_refuses_the_zustand_that_pulls_in_react() -> None:
    """The lint block for the package is what sees a type import and a name no bundle reaches (`eslint.config.js`).
    The real store's line is let through; the main entry, `zustand/react` and their type imports are refused."""
    assert (
        eslint_refusals(
            'import { createStore } from "zustand/vanilla";\nexport const s = createStore;\n'
        )
        == []
    )
    for planted in (
        'import { create } from "zustand";\nexport const s = create;\n',
        'import { useStore } from "zustand/react";\nexport const s = useStore;\n',
        'import type { StoreApi } from "zustand";\nexport type S = StoreApi<number>;\n',
    ):
        assert eslint_refusals(planted), f"the lint rule lets {planted.splitlines()[0]!r} through"


@pytest.mark.parametrize("filename", ["planted.ts", "planted.tsx", "planted.mts", "planted.cts"])
def test_the_lint_selectors_refuse_the_zustand_that_pulls_in_react_as_a_type_or_a_dynamic_import(
    filename: str,
) -> None:
    """The `zustand(?!\\/vanilla$)` part of `SHARED_BANNED_MODULE` (rule 15): feeds the two selectors for the
    `import("zustand")` that is not an import statement. The `zustand/vanilla` entry is let through in both shapes first,
    so what is refused is the lookahead's work and not a blanket ban on the name; then the main entry and `zustand/react`
    are refused in both, in every extension the lint block covers."""
    for allowed in (
        'export type S = import("zustand/vanilla").StoreApi<number>;\n',
        'export const later = () => import("zustand/vanilla");\n',
    ):
        assert eslint_syntax_refusals(allowed, filename) == [], f"{allowed.strip()!r} is refused"
    for planted in (
        'export type S = import("zustand").StoreApi<number>;\n',
        'export type S = import("zustand/react").UseBoundStore<number>;\n',
        'export const later = () => import("zustand");\n',
        'export const later = () => import("zustand/react");\n',
    ):
        assert len(eslint_syntax_refusals(planted, filename)) == 1, (
            f"the lint selectors let {planted.strip()!r} through in {filename}"
        )


# --------------------------------------------------------------------------------------------------- the four gates

#: The files each gate read once 0.7.5 slice D3 had deleted the React workspace (so a later change that dropped a root, or a
#: gate that read fewer files, shows as a fall): the number each reported or, where it reports none, the files its own rules
#: select. (Before D3 the figures were higher by the workspace's own files: 482, 890, 488 and 1734.)
FILES_BEFORE = {"colour-drift": 422, "design-check": 340, "ui-words": 168, "no-branches": 1341}


def _design_files(roots: Iterable[Path]) -> int:
    return sum(
        1
        for root in roots
        for path in root.rglob("*")
        if path.is_file()
        and path.suffix in {".css", ".ts", ".tsx"}
        and "node_modules" not in path.parts
    )


def _ui_words_files(roots: Iterable[Path]) -> int:
    return sum(
        1
        for root in roots
        for path in root.rglob("*")
        if path.is_file()
        and path.suffix in ui_words_check.SUFFIXES
        and "node_modules" not in path.parts
        and not ui_words_check._skipped(path.relative_to(root))
    )


def _ui_words_roots() -> list[Path]:
    return [
        ui_words_check.DESIGN_PACKAGE,
        *([p] if (p := getattr(ui_words_check, "SHARED_SRC", None)) else []),
    ]


def test_each_gate_reads_packages_glass_shared_src() -> None:
    assert SHARED_SRC.is_dir()
    roots = {
        "colour-drift": [root for root, _ in colour_drift_check.SCANNED],
        "design-check": list(design_check.SCANNED),
        "ui-words": _ui_words_roots(),
        "no-branches": [CORE / top for top in no_branches_check.SCANNED],
    }
    for gate, held in roots.items():
        assert SHARED_SRC in held, f"{gate} does not read packages/glass-shared/src"


def test_each_gate_reads_no_fewer_files_than_before() -> None:
    now = {
        "colour-drift": colour_drift_check.scanned_count(),
        "design-check": _design_files(design_check.SCANNED),
        "ui-words": _ui_words_files(_ui_words_roots()),
        "no-branches": len(no_branches_check.tree_files()),
    }
    assert fewer_than_before(now) == [], f"a gate reads fewer files than before: now {now}, before {FILES_BEFORE}"


def fewer_than_before(now: dict[str, int]) -> list[str]:
    return [gate for gate, before in FILES_BEFORE.items() if now[gate] < before]


def test_a_gate_reading_one_file_fewer_is_found() -> None:
    """Red for the count (rule 15): each gate's floor, then one file below it."""
    assert fewer_than_before(dict(FILES_BEFORE)) == []
    for gate in FILES_BEFORE:
        assert fewer_than_before({**FILES_BEFORE, gate: FILES_BEFORE[gate] - 1}) == [gate]


@pytest.fixture
def shared_copy(tmp_path: Path) -> Path:
    """`<tmp>/packages/glass-shared/src`, a copy of the real folder; the real one is never written."""
    copy = tmp_path / "packages" / "glass-shared" / "src"
    shutil.copytree(SHARED_SRC, copy, ignore=shutil.ignore_patterns("node_modules"))
    return copy


def test_the_colour_drift_check_reports_a_plant_in_the_package(
    shared_copy: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    # The shape a stray colour takes in a plain module: a hex in a style object.
    plant = shared_copy / "planted.ts"
    mirrors = dict(colour_drift_check.SCANNED).get(SHARED_SRC)
    assert mirrors is not None, "the colour-drift check does not read packages/glass-shared/src"
    monkeypatch.setattr(colour_drift_check, "CORE", shared_copy.parent.parent.parent)
    monkeypatch.setattr(colour_drift_check, "SCANNED", ((shared_copy, mirrors),))
    assert colour_drift_check.main() == 0, "the clean copy of the package is already reported"
    capsys.readouterr()
    plant.write_text(
        'export const stripe = { background: "#12ab34", padding: 8 };\n', encoding="utf-8"
    )
    assert colour_drift_check.main() == 1
    assert "packages/glass-shared/src/planted.ts:1: #12ab34" in capsys.readouterr().out


def test_the_design_detector_reports_a_plant_in_the_package(
    shared_copy: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert SHARED_SRC in design_check.SCANNED, (
        "the design check does not read packages/glass-shared/src"
    )
    # The gate's own call is `unexcused(detect(SCANNED))`, its package root pointed at the copy.
    monkeypatch.setattr(design_check, "SCANNED", [shared_copy])
    assert design_check.unexcused(design_check.detect(design_check.SCANNED)) == [], (
        "the clean copy already has findings"
    )
    plant = shared_copy / "planted.ts"
    # The shape the old toast had, as a plain module holds a style: a side stripe on a card-like object.
    plant.write_text(
        "export const TOAST_STYLE = {\n"
        '  background: "var(--surface-raised)", borderLeft: "3px solid var(--error)", borderRadius: "8px",\n'
        '  padding: "12px 16px", boxShadow: "var(--overlay-shadow)",\n'
        "};\n",
        encoding="utf-8",
    )
    found = design_check.unexcused(design_check.detect(design_check.SCANNED))
    assert [(Path(f["file"]).name, f["antipattern"]) for f in found] == [("planted.ts", "side-tab")]


def test_the_ui_words_check_reports_a_plant_in_the_package(
    shared_copy: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert getattr(ui_words_check, "SHARED_SRC", None) == SHARED_SRC, (
        "the UI-words check does not read packages/glass-shared/src"
    )
    empty = shared_copy.parent.parent / "no-src"
    empty.mkdir()
    monkeypatch.setattr(ui_words_check, "SHARED_SRC", shared_copy)
    monkeypatch.setattr(ui_words_check, "DESIGN_PACKAGE", empty)
    assert ui_words_check.main() == 0, "the clean copy of the package is already reported"
    capsys.readouterr()
    # The shape a words table's constant takes in a plain module.
    (shared_copy / "planted.ts").write_text(
        'export const LABEL = "Target model";\n', encoding="utf-8"
    )
    assert ui_words_check.main() == 1
    assert "packages/glass-shared/src/planted.ts:1:" in capsys.readouterr().out


def test_the_no_branches_check_reports_a_plant_in_the_package(
    shared_copy: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    top = "packages/glass-shared/src"
    assert top in no_branches_check.SCANNED, (
        "the no-branches check does not read packages/glass-shared/src"
    )
    # `tree_files` binds its defaults at definition: the gate's walk is replaced, not a constant. It is given the
    # gate's own SCANNED entry for the package, in the temporary copy's place.
    walk = no_branches_check.tree_files
    tmp_core = shared_copy.parent.parent.parent
    monkeypatch.setattr(no_branches_check, "tree_files", lambda: walk(tmp_core, [top]))
    assert no_branches_check.main() == 0, "the clean copy of the package is already reported"
    capsys.readouterr()
    (shared_copy / "planted.ts").write_text(
        'export const BRANCH_CASE = "branch-by-filter";\n', encoding="utf-8"
    )
    assert no_branches_check.main() == 1
    assert f"{top}/planted.ts:1:" in capsys.readouterr().out


def test_the_no_branches_check_still_excuses_only_the_registry_s_one_pipeline_line() -> None:
    """The registry holds one action named for a pipeline's branch in the Studio's DAG, which the check now reads (it
    sat outside `apps/workspace/src`). It is excused by that line's exact text, not the file: a case's branch written
    anywhere else in the registry is still found."""
    registry = (SHARED_SRC / "keyboard" / "actionRegistry.ts").read_text(encoding="utf-8")
    path = "packages/glass-shared/src/keyboard/actionRegistry.ts"
    assert no_branches_check.findings({path: registry}) == []
    assert (
        no_branches_check.findings({path: registry + '\nexport const X = "branch-by-filter";\n'})
        != []
    )


# ---------------------------------------------------------------------------------------------------- the images


def test_the_two_images_copy_the_package_s_source() -> None:
    pages = (ROOT / PAGES_DOCKERFILE).read_text(encoding="utf-8")
    harness = _frontend_stage((ROOT / HARNESS_DOCKERFILE).read_text(encoding="utf-8"))
    assert image_problems(pages) == [], "apps/pages/Dockerfile"
    assert image_problems(harness) == [], "harness/Dockerfile's frontend-builder"


def test_an_image_without_the_copy_or_with_more_is_found() -> None:
    """Red for the check above (rule 15): each real stage with only the line taken out, as the Dockerfile writes it,
    and with the whole folder copied in its place."""
    line = "COPY packages/glass-shared/src ./packages/glass-shared/src\n"
    for path, stage in ((PAGES_DOCKERFILE, lambda t: t), (HARNESS_DOCKERFILE, _frontend_stage)):
        real = stage((ROOT / path).read_text(encoding="utf-8"))
        assert line in real, f"{path} has no `{line.strip()}` line"
        assert image_problems(real) == []
        assert image_problems(real.replace(line, "", 1))
        assert image_problems(
            real.replace(line, "COPY packages/glass-shared ./packages/glass-shared\n", 1)
        )
