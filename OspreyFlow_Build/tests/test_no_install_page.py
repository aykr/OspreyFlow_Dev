"""The guided install page is gone (0.7.5, R12: the owner's ruling (a) of 2 December 2026: "Remove apps/harness with the --gui
option. 0.7.5 ships no React").

What went: the React app (`OspreyFlow_Core/apps/harness`), `ospreyflow install --gui`, and the Python that served and built the
page alone: `harness.webapp` (the Set-up console's server), `harness.webapp_auth`, `harness.screens`, `harness.install_page`
and `harness.install_page_build`. The command-line install stays.

No tracked file outside the records of history names any of them in code, and no guide tells a reader to run them: the
same rule, and the same records of history, as `test_no_react_workspace.py` (whose comment and docstring reader this uses).
The owner's three files (`OspreyFlow_Core/Makefile`, the two workflow folders) are checked on their own, by
`test_the_owner_s_files_name_no_install_page`, which stays red until the tip commit that carries their change.

Which test fails if it is broken: `test_no_tracked_file_names_the_install_page` names each file and line;
`test_install_gui_is_an_unknown_option` runs the real command's parser; `test_the_finder_counts_a_path_and_not_a_comment`
shows the finder red for each planted shape and green for the same words in a comment (rule 15).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from tests.test_no_react_workspace import BLOCK, HISTORY, LINE_COMMENT, OWNER_EDITS, ROOT, _blank, tracked

#: Each shape the page is reached by: its folder as a path (`apps/harness`, `"apps" / "harness"`, `join("apps", "harness")`),
#: a module that served or built it (`harness.webapp`, `from harness import install_page`, `-m harness.install_page_build`), the
#: option, and the release's packed page (`install-page.tar.gz`).
SHAPES = re.compile(
    r"apps/harness\b|[\"']apps[\"']\s*[/,]\s*[\"']harness[\"']"
    r"|\bharness\.(?:webapp|webapp_auth|screens|install_page|install_page_build)\b"
    r"|\bfrom\s+harness\s+import\s+[^\n]*\b(?:webapp|webapp_auth|screens|install_page|install_page_build)\b"
    r"|(?<![\w-])--gui\b|\binstall-page\b"
)

#: Beyond `test_no_react_workspace.HISTORY`: this test, which names each shape to forbid it, and the two that assert the bare
#: `python -m harness` no longer sends a person to the option.
OWN = (
    "OspreyFlow_Build/tests/test_no_install_page.py",
    "OspreyFlow_Build/tests/harness/test_harness_main.py",
    "OspreyFlow_Build/tests/test_old_entry_points_removed.py",
)
#: A guide's document control (its version history) is a record of what each version said, as `CHANGELOG.md` is.
DOCUMENT_CONTROL = re.compile(r"<!-- document-control:begin -->.*?<!-- document-control:end -->", re.S)


def code_lines(name: str, text: str) -> list[int]:
    """The lines on which the install page is reached outside a comment or a docstring."""
    suffix = Path(name).suffix
    if suffix in (".diff", ".patch", ".pdf"):
        return []
    body = (
        BLOCK.sub(_blank, text)
        if suffix in (".py", ".ts", ".tsx", ".mts", ".mjs", ".js", ".css", ".njk", ".html")
        else DOCUMENT_CONTROL.sub(_blank, text)
        if suffix == ".md"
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


def reaches(names: list[str]) -> list[str]:
    found: list[str] = []
    for name in names:
        if (
            name.startswith("OspreyFlow_Core/apps/harness/")
            or name.startswith(HISTORY)
            or name.startswith(OWNER_EDITS)
            or name in OWN
        ):
            continue
        path = ROOT / name
        if not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if not SHAPES.search(text):
            continue
        found += [f"{name}:{line}" for line in code_lines(name, text)]
    return found


def test_the_install_page_s_folder_and_modules_are_gone() -> None:
    gone = (
        "OspreyFlow_Core/apps/harness/",
        "OspreyFlow_Core/harness/webapp.py",
        "OspreyFlow_Core/harness/webapp_auth.py",
        "OspreyFlow_Core/harness/screens.py",
        "OspreyFlow_Core/harness/install_page.py",
        "OspreyFlow_Core/harness/install_page_build.py",
    )
    assert not [name for name in tracked() if name.startswith(gone)]


def test_no_tracked_file_names_the_install_page() -> None:
    assert reaches(tracked()) == []


def test_install_gui_is_an_unknown_option(capsys: pytest.CaptureFixture[str]) -> None:
    """The real parser: `--gui` is refused as an option it does not know (argparse's exit 2), so nothing is installed."""
    from ospreyflow.main import _parser

    with pytest.raises(SystemExit) as refused:
        _parser().parse_args(["install", "--gui"])
    assert refused.value.code == 2
    assert "unrecognized arguments: --gui" in capsys.readouterr().err


def test_the_owner_s_files_name_no_install_page() -> None:
    """Red until the tip commit that carries the owner's change to the Core Makefile, ci.yml and release.yml (the owner's
    ruling (e) of 2 December 2026): the lines it removes are named here."""
    owned = [name for name in tracked() if name.startswith(OWNER_EDITS)]
    assert "OspreyFlow_Core/Makefile" in owned
    still = [
        f"{name}:{n}"
        for name in owned
        if (ROOT / name).is_file()
        for n in code_lines(name, (ROOT / name).read_text(encoding="utf-8"))
    ]
    assert still == []


def test_the_finder_counts_a_path_and_not_a_comment() -> None:
    assert code_lines("x.json", '{"workspaces": ["apps/harness", "apps/pages"]}\n') == [1]
    assert code_lines("x.py", 'FRONTEND_DIST = CORE / "apps" / "harness" / "dist"\n') == [1]
    assert code_lines("x.mjs", 'const app = join(root, "apps", "harness");\n') == [1]
    assert code_lines("x.py", "from harness.webapp import create_app\n") == [1]
    assert code_lines("x.py", "from harness import install_page_build, render\n") == [1]
    assert code_lines("x.py", 'argv = [python, "-m", "harness.install_page", "--token", t]\n') == [1]
    assert code_lines("x.md", "Run `ospreyflow install --gui` to answer on a page.\n") == [1]
    assert code_lines("x.yml", "  run: tar -czf install-page.tar.gz .\n") == [1]
    assert code_lines("x.py", "from harness import render, apply\n") == []
    assert code_lines("x.py", '"""Once served by harness.webapp."""\nA = 1  # apps/harness once\n') == []
    assert code_lines("x.ts", "// words first written in apps/harness/src/a.tsx\nconst a = 1;\n") == []
    assert code_lines("x.md", "ospreyflow install --mode lite --yes\n") == []
    control = "<!-- document-control:begin -->\n| 2.30 | the guided page (`ospreyflow install --gui`) |\n<!-- document-control:end -->\n"
    assert code_lines("x.md", control) == []
    assert code_lines("x.md", control + "Run `ospreyflow install --gui`.\n") == [4]
    assert code_lines("x.diff", "+  apps/harness\n") == []
