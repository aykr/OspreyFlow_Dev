"""ADR-152 invariant I20 (ADR-002 Amendment 1), with one front end: the page service resolves one version of each of
`sigma`, `@sigma/*`, `maplibre-gl` and `graphology`, a plugin bound to the renderer binds to the page service's own copy,
and `apps/pages/VERSION_WINDOW.yaml` lists nothing (slice WS4a; since 0.7.5 slice D3 deleted the React workspace, the
other front end, there is no second front end for a version to differ from, so any entry in the window is one that
outlived its difference).

`OspreyFlow_Core/scripts/same_drawing_versions_check.mjs [root] [--release]` reads the resolved tree in
`package-lock.json`. Every planted fault below is planted in a copy of **the real lockfile**, in the shape npm itself
writes (rule 15: the shape the check meets at its own call site, not a hand-written approximation): a plugin's private
copy under `node_modules/<plugin>/node_modules/`, a page service pin nested under `apps/pages/node_modules/`, a window
entry in the file's one shape.

Which test fails if the invariant is broken (rule 12):
* a nested duplicate inside the front end, which no entry excuses: `test_a_nested_duplicate_*`;
* a bound plugin given a renderer of its own: `test_the_map_layer_bound_to_a_copy_of_sigma_of_its_own_fails`;
* any window entry (there is nothing for it to excuse), one with no day, a day that is not one, or a library I20 does not
  hold: `test_an_entry_*`;
* a release with anything listed: `test_a_release_is_refused_while_the_window_lists_anything`;
* a library listed twice, so that one entry hides another: `test_a_library_listed_twice_is_refused`;
* a check that compares nothing: `test_a_missing_*_does_not_pass`.

The cases that held the two front ends to each other (a difference with nothing in the window, a difference written with
its day, Sigma 4 pinned beside the ported workspace) went with the workspace.
"""

from __future__ import annotations

import copy
import json
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"
SCRIPT = CORE / "scripts" / "same_drawing_versions_check.mjs"
REAL_LOCK = json.loads((CORE / "package-lock.json").read_text(encoding="utf-8"))
WINDOW = "apps/pages/VERSION_WINDOW.yaml"
EMPTY = "# no difference open\nwindows: []\n"
#: A Sigma that is not the page service's own: the version the React workspace left (WS4b).
OTHER_SIGMA = "3.0.3"


def node() -> str:
    found = shutil.which("node")
    assert found, "node is needed"
    return found


def run_check(root: Path, *flags: str) -> tuple[int, str]:
    done = subprocess.run([node(), str(SCRIPT), str(root), *flags], cwd=CORE, capture_output=True, text=True, timeout=60)
    return done.returncode, done.stdout + done.stderr


def own_sigma() -> str:
    return REAL_LOCK["packages"]["apps/pages/node_modules/sigma"]["version"]


def entry(package: str, pages: str, opened: str | None = "2026-11-26") -> str:
    """A window entry in the file's one shape, naming the one front end's version."""
    lines = [f"  - package: {package}", f"    apps/pages: {pages}"]
    if opened is not None:
        lines.append(f"    opened: {opened}")
    return "\n".join(lines) + "\n"


def scratch(tmp_path: Path, lock: dict | None = None, window: str | None = EMPTY) -> Path:
    (tmp_path / "apps/pages").mkdir(parents=True, exist_ok=True)
    (tmp_path / "package-lock.json").write_text(json.dumps(lock if lock is not None else REAL_LOCK), encoding="utf-8")
    if window is not None:
        (tmp_path / WINDOW).write_text(window, encoding="utf-8")
    return tmp_path


def test_the_real_tree_passes() -> None:
    """The merge check and the release check pass, and the window lists nothing."""
    code, output = run_check(CORE)
    assert code == 0 and "PASS" in output, output
    assert yaml.safe_load((CORE / WINDOW).read_text(encoding="utf-8"))["windows"] == []
    code, output = run_check(CORE, "--release")
    assert code == 0, output


def test_the_planted_faults_start_from_a_tree_that_passes(tmp_path: Path) -> None:
    """Each fault below is planted on the real lockfile: it passes as it is, so a red there is the planted fault's."""
    code, output = run_check(scratch(tmp_path), "--release")
    assert code == 0, output


def test_an_entry_with_nothing_to_excuse_is_refused(tmp_path: Path) -> None:
    """One front end: there is no second for a version to differ from, so an entry has outlived its difference."""
    window = "windows:\n" + entry("sigma", own_sigma())
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "do not differ in it: take the entry out" in output


def test_an_entry_with_no_day_is_refused(tmp_path: Path) -> None:
    window = "windows:\n" + entry("sigma", own_sigma(), opened=None)
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "the entry for sigma gives no day it opened" in output


@pytest.mark.parametrize("day", ["2026-11-31", "26 November 2026", "2026-1-5", "soon"])
def test_an_entry_whose_day_is_not_a_day_is_refused(tmp_path: Path, day: str) -> None:
    window = "windows:\n" + entry("sigma", own_sigma(), opened=day)
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "which is not a day" in output


def test_an_entry_for_a_library_i20_does_not_hold_is_refused(tmp_path: Path) -> None:
    window = "windows:\n" + entry("react", "19.2.0")
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "not a drawing library I20 holds equal" in output


@pytest.mark.parametrize(
    "window",
    [
        "",  # empty file
        "windows:\n",  # open, with nothing in it
        "windows: []\n  - package: sigma\n",  # says empty, then lists
        "windows:\n- package: sigma\n",  # indented otherwise than the file's one shape
        "versions: []\n",
    ],
)
def test_a_window_file_it_cannot_read_does_not_pass(tmp_path: Path, window: str) -> None:
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert WINDOW in output


@pytest.mark.parametrize(
    "pages_versions",
    [("3.0.2", OTHER_SIGMA), (OTHER_SIGMA, "3.0.2"), (OTHER_SIGMA, OTHER_SIGMA)],
    ids=["the wrong entry first", "the wrong entry last", "the same entry twice"],
)
def test_a_library_listed_twice_is_refused(tmp_path: Path, pages_versions: tuple[str, str]) -> None:
    """One entry per library, in either order: a second one would hide the first from the comparison with the tree."""
    window = "windows:\n" + "".join(entry("sigma", v) for v in pages_versions)
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "it lists sigma more than once" in output


def test_a_library_listed_twice_is_refused_however_its_name_is_quoted(tmp_path: Path) -> None:
    window = "windows:\n" + entry('"sigma"', "3.0.2") + entry("sigma", OTHER_SIGMA)
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 1, output
    assert "it lists sigma more than once" in output


def test_a_release_is_refused_while_the_window_lists_anything(tmp_path: Path) -> None:
    window = "windows:\n" + entry("sigma", own_sigma())
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window), "--release")
    assert code == 1, output
    assert "no release while apps/pages/VERSION_WINDOW.yaml lists anything" in output
    assert "sigma (" in output and "opened 2026-11-26" in output


def test_a_nested_duplicate_under_a_plugin_fails(tmp_path: Path) -> None:
    """`@sigma/node-image`, which the page service pins, given a private copy of Sigma, as npm nests one when the plugin's
    range excludes the root's: the page would draw its images with one renderer and the rest with another."""
    planted = copy.deepcopy(REAL_LOCK)
    plugin = "node_modules/@sigma/node-image"
    assert plugin in planted["packages"], "the page service pins @sigma/node-image, hoisted to the root"
    planted["packages"][f"{plugin}/node_modules/sigma"] = {"version": OTHER_SIGMA, "license": "MIT"}
    planted["packages"][plugin]["dependencies"] = {"sigma": OTHER_SIGMA}
    code, output = run_check(scratch(tmp_path, planted))
    assert code == 1, output
    assert "apps/pages reaches two versions of sigma" in output
    assert f"{OTHER_SIGMA} ({plugin}/node_modules/sigma)" in output


def test_the_map_layer_bound_to_a_copy_of_sigma_of_its_own_fails(tmp_path: Path) -> None:
    """Slice GG5f: `@sigma/layer-maplibre` given a private copy of Sigma at **the same version** as the page service's own,
    as npm nests one when a range moves under it. No version differs, so only `BOUND`'s check can see it: the map's
    bundle would hold two renderers, and the layer would bind to the one the page never made. Planted in the real
    lockfile, beside the real window, at the key npm writes."""
    planted = copy.deepcopy(REAL_LOCK)
    packages = planted["packages"]
    layer = "apps/pages/node_modules/@sigma/layer-maplibre"
    assert layer in packages, "the page service pins the map layer (slice GG5f)"
    packages[f"{layer}/node_modules/sigma"] = {"version": own_sigma(), "dev": True, "license": "MIT"}
    window = (CORE / WINDOW).read_text(encoding="utf-8")
    code, output = run_check(scratch(tmp_path, planted, window))
    assert code == 1, output
    assert f"apps/pages's @sigma/layer-maplibre binds to sigma at {layer}/node_modules/sigma, not apps/pages's own apps/pages/node_modules/sigma" in output
    assert "two versions" not in output
    # The same tree without the plant passes: the plant is the only fault.
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window))
    assert code == 0, output


def test_a_nested_duplicate_is_not_excused_by_the_window(tmp_path: Path) -> None:
    """The page service's own Sigma nested at another version while a Sigma plugin it pins is hoisted to the root, so the
    plugin's peer `sigma` resolves to the root's: an entry in the window does not excuse two renderers inside one front end."""
    planted = copy.deepcopy(REAL_LOCK)
    planted["packages"]["apps/pages/node_modules/sigma"] = {"version": OTHER_SIGMA, "dev": True, "license": "MIT"}
    window = "windows:\n" + entry("sigma", OTHER_SIGMA)
    code, output = run_check(scratch(tmp_path, planted, window))
    assert code == 1, output
    assert "apps/pages reaches two versions of sigma" in output


def test_a_missing_window_file_does_not_pass(tmp_path: Path) -> None:
    code, output = run_check(scratch(tmp_path, REAL_LOCK, window=None))
    assert code == 1, output
    assert "no apps/pages/VERSION_WINDOW.yaml" in output


def test_a_missing_front_end_does_not_pass(tmp_path: Path) -> None:
    planted = copy.deepcopy(REAL_LOCK)
    del planted["packages"]["apps/pages"]
    code, output = run_check(scratch(tmp_path, planted))
    assert code == 1, output
    assert "no front end apps/pages" in output


def test_a_missing_lockfile_does_not_pass(tmp_path: Path) -> None:
    (tmp_path / "apps/pages").mkdir(parents=True)
    (tmp_path / WINDOW).write_text(EMPTY, encoding="utf-8")
    code, output = run_check(tmp_path)
    assert code == 1, output
    assert "no package-lock.json" in output
