"""The React workspace is gone (0.7.5 foundation, slice D3; the owner's ruling F3 of 1 December 2026: "Delete, with their
tests: the React workspace (`apps/workspace`)").

No tracked file outside the deleted folder names `apps/workspace`, except the records of history: the build record
(`OspreyFlow_Build/process/`), the specification and its decision log (`OspreyFlow_Build/spec/`), the release notes
(`CHANGELOG.md`), and the marketing sites' own archive. A comment that says where a page's words were first written is
history too, and is allowed in the product's source as a comment; a path that a build, a test, a script or a setting reads,
or a guide that tells a reader to run the workspace, is not.

Three places are the owner's to change (`OspreyFlow_Core/Makefile` and the two workflow folders): `OWNER_EDITS` names them, and the
slice's report carries their change as a diff. `test_the_owner_s_files_are_listed_with_what_they_still_name` prints what
they still name, so they are not forgotten.

Which test fails if it is broken: `test_no_tracked_file_names_the_workspace` names each file and line that still reaches
for the folder; `test_the_finder_counts_a_path_and_not_a_comment` shows the finder red for a planted path and green for
the same words in a comment (rule 15).
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NEEDLE = "apps/workspace"
#: The folder named in the other shapes code builds a path in: `CORE / "apps" / "workspace"`, `join("apps", "workspace")`, and a
#: relative import from a sibling of `apps/` (`../../workspace/src/...`).
SHAPES = re.compile(
    r"apps/workspace|[\"']apps[\"']\s*[/,]\s*[\"']workspace[\"']|\.\./workspace/"
    r"|[\"']\.\.[\"']\s*,\s*[\"']workspace[\"']"
    r"|[\"']workspace[\"']\s*[/,]\s*[\"'](?:src|keyboard|public|scripts|live|a11y|perf|map-verify|map-build|compute-tier1|nginx\.conf\.template|package\.json|Dockerfile|index\.html)[\"']"
)

#: Folders and files that are a record of what was, not a thing that runs: they may name the folder.
HISTORY = (
    "OspreyFlow_Build/process/",
    "OspreyFlow_Build/spec/",
    "OspreyFlow_Build/marketing_site/",
    "OspreyFlow_Build/scripts/slice_line/",
    "OspreyFlow_Core/CHANGELOG.md",
    "OspreyFlow_Core/notices/",
    # The page service's records of where each function lived in the React workspace (the inventory's `where` column).
    "OspreyFlow_Core/apps/pages/FUNCTIONS.yaml",
    "OspreyFlow_Core/apps/pages/functions.d/",
    # The React workspace's own files kept, word for word, as the oracles the page's tests compare the page with.
    "OspreyFlow_Core/apps/pages/test/react-record/",
    # The deleted folder's record, and the one helper that maps a citation of it to the record (`tests/react_record.py`).
    "OspreyFlow_Build/tests/fixtures/react_record/",
    "OspreyFlow_Build/tests/react_record.py",
    # Allowlists and maps of cited paths that no longer exist: what they hold is the record of a citation, not a path read.
    "OspreyFlow_Build/tests/fixtures/citation_allowlist.txt",
    "OspreyFlow_Build/tools/doc_citations_check.py",
    # These tests name the folder in order to forbid it, or plant it to show a check finds it (rule 15).
    "OspreyFlow_Build/tests/test_no_react_workspace.py",
    "OspreyFlow_Core/apps/pages/test/server/noWorkspace.test.ts",
    "OspreyFlow_Build/tests/harness/test_no_workspace_service.py",
)

#: A comment, by the file's kind: what follows one of these on a line is not read by anything.
LINE_COMMENT = {
    ".py": "#",
    ".toml": "#",
    ".yaml": "#",
    ".yml": "#",
    ".sh": "#",
    ".ts": "//",
    ".tsx": "//",
    ".mts": "//",
    ".mjs": "//",
    ".js": "//",
    ".css": None,
    ".njk": None,
}
BLOCK = re.compile(r"/\*.*?\*/|\{#.*?#\}|<!--.*?-->|\"\"\".*?\"\"\"", re.S)


def _blank(match: re.Match[str]) -> str:
    return re.sub(r"[^\n]", " ", match.group(0))


def code_lines(name: str, text: str) -> list[int]:
    """The lines on which `apps/workspace` is named outside a comment or a docstring."""
    suffix = Path(name).suffix
    if suffix in (".diff", ".patch"):
        return []  # a change recorded for the owner to apply: a record, not a thing that runs
    body = (
        BLOCK.sub(_blank, text)
        if suffix in (".py", ".ts", ".tsx", ".mts", ".mjs", ".js", ".css", ".njk", ".html")
        else text
    )
    marker = LINE_COMMENT.get(
        suffix,
        "#" if suffix in ("", ".cfg", ".ini", ".conf", ".dockerignore", ".gitignore") else None,
    )
    found = []
    for number, line in enumerate(body.splitlines(), start=1):
        if marker is not None and marker in line:
            line = line.split(marker, 1)[0]
        if SHAPES.search(line):
            found.append(number)
    return found


#: The owner's files (the brief's hard limits): changed only by the owner, from the diff in the report.
OWNER_EDITS = (
    "OspreyFlow_Core/Makefile",
    ".github/workflows/",
    "OspreyFlow_Core/.github/workflows/",
)


#: Files that still name the deleted folder, owed a rewrite by a later slice and listed so they are not forgotten (0.7.5 slice
#: D3's report names each and why). Each is a test of the build line: a scenario guard that holds the React source a page was
#: read from as data (its `where` rows and its planted citations, read from the record), or a gate's own test built on a scratch
#: tree shaped as the workspace was (the PL4 moves' proofs, the theme and font rules, the drawing-version checks). The list may
#: only shrink: `test_the_owed_list_names_only_files_that_still_name_the_folder` fails for an entry that no longer does.
OWED = (
    "OspreyFlow_Build/tests/fixtures/reference_render/cluster-govuk/values.yaml",
    "OspreyFlow_Build/tests/glass_trees/test_dataset_map_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_design_css_location.py",
    "OspreyFlow_Build/tests/glass_trees/test_design_tokens_location.py",
    "OspreyFlow_Build/tests/glass_trees/test_fonts_list.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_admin_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_canvas_logic.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_case_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_leaves.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_link_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_plain_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_plain_logic.py",
    "OspreyFlow_Build/tests/glass_trees/test_glass_shared_report_clients.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_admin_index_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_admin_system_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_alert_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_ask_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_assessment_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_boards_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_document_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_explore_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_metrics_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_ownership_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_pack_trends_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_patterns_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_drawer_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_pipeline_editing_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_published_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_resolution_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_rules_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_screening_lists_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_search_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_connect_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_drawn_merge_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_external_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_promotions_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_runs_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_studio_verify_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_timeline_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_trends_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_govuk_watches_scenario.py",
    "OspreyFlow_Build/tests/glass_trees/test_no_sigma_page_merges_in_the_window.py",
    "OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py",
    "OspreyFlow_Build/tests/glass_trees/test_pages_image_carries_no_react.py",
    "OspreyFlow_Build/tests/glass_trees/test_same_drawing_versions.py",
    "OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py",
    "OspreyFlow_Build/tests/glass_trees/test_theme_rules.py",
    "OspreyFlow_Build/tests/glass_trees/test_version_isolation_check.py",
    "OspreyFlow_Build/tests/harness/test_superset_no_outside_address.py",
    "OspreyFlow_Build/tests/test_guides_step5_freeze.py",
)


def tracked() -> list[str]:
    out = subprocess.run(
        ["git", "-C", str(ROOT), "ls-files", "-z"], check=True, capture_output=True
    ).stdout
    return [name for name in out.decode("utf-8").split("\0") if name]


def reaches(names: list[str]) -> list[str]:
    found: list[str] = []
    for name in names:
        if (
            name.startswith("OspreyFlow_Core/apps/workspace/")
            or name.startswith(HISTORY)
            or name.startswith(OWNER_EDITS)
            or name in OWED
        ):
            continue
        path = ROOT / name
        if not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if NEEDLE not in text and not SHAPES.search(text):
            continue
        found += [f"{name}:{line}" for line in code_lines(name, text)]
    return found


def test_the_workspace_folder_is_gone() -> None:
    assert not [name for name in tracked() if name.startswith("OspreyFlow_Core/apps/workspace/")]


def test_no_tracked_file_names_the_workspace() -> None:
    assert reaches(tracked()) == []


def test_the_finder_counts_a_path_and_not_a_comment(tmp_path: Path) -> None:
    assert code_lines("x.ts", 'import { a } from "../../apps/workspace/src/a";\n') == [1]
    assert code_lines("x.py", 'WORKSPACE = CORE / "apps/workspace"\n') == [1]
    assert code_lines("x.py", 'APP = CORE / "apps" / "workspace" / "src"\n') == [1]
    assert code_lines("x.mjs", 'const app = join(root, "apps", "workspace");\n') == [1]
    assert code_lines("x.ts", 'import { a } from "../../workspace/src/a";\n') == [1]
    assert code_lines(
        "x.ts", 'const f = resolve(HERE, "..", "..", "..", "workspace", "keyboard", "f.json");\n'
    ) == [1]
    assert code_lines("x.py", 'APP = SCRATCH / "workspace" / "src"\n') == [1]
    assert (
        code_lines("x.mjs", 'spawnSync("npm", ["run", "build", "--workspace", "apps/pages"]);\n')
        == []
    )
    assert code_lines("x.json", '{"workspaces": ["apps/workspace"]}\n') == [1]
    assert (
        code_lines(
            "x.ts",
            "// words first written in apps/workspace/src/a.tsx\n/** and apps/workspace */\nconst a = 1;\n",
        )
        == []
    )
    assert (
        code_lines("x.py", '"""Moved from apps/workspace."""\nA = 1  # apps/workspace once\n') == []
    )
    assert code_lines("x.md", "Run `npm run dev --workspace apps/workspace`\n") == [1]
    assert code_lines("x.diff", "+  apps/workspace\n") == []


def test_the_owner_s_files_are_listed_with_what_they_still_name() -> None:
    """Not a pass for them: the lines the owner's diff removes, said so a reader of this run sees them."""
    owned = [name for name in tracked() if name.startswith(OWNER_EDITS)]
    assert "OspreyFlow_Core/Makefile" in owned
    still = [
        f"{name}:{n}"
        for name in owned
        for n in code_lines(name, (ROOT / name).read_text(encoding="utf-8"))
    ]
    print("still naming apps/workspace, for the owner's diff:", still)


def test_the_owed_list_names_only_files_that_still_name_the_folder() -> None:
    """The owed list shrinks as each file is rewritten: an entry that names the folder no more is taken out."""
    still = {
        hit.rsplit(":", 1)[0]
        for hit in reaches([name for name in tracked() if name in OWED and (ROOT / name).is_file()])
    }
    still |= {
        name
        for name in OWED
        if (ROOT / name).is_file() and code_lines(name, (ROOT / name).read_text(encoding="utf-8"))
    }
    assert sorted(set(OWED) - still) == []
