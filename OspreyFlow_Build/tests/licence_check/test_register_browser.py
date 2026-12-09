"""The register's `browser` kind (the owner's ruling R208 (b), 9 December 2026; rules 12 and 15).

What Playwright downloads for the pages' browser specs and the pack walkthroughs, with `npx playwright install --only-shell chromium`
(R208 (a) and (c1)): Chrome's headless shell and Playwright's own ffmpeg build (that install's dry run at 1.64.1 names both). Each
is a row per platform CI runs on (linux/amd64 and linux/arm64), pinned `<revision> <platform>`, and held to the revision
`node_modules/playwright-core/browsers.json` gives, the playwright-core installed being the version `apps/pages/package.json` pins.
The code "names" each download through that file (`licence_register.named_by_code`), so the register's own comparison applies: a
download with no row, a row whose revision is not the one fetched, a row naming nothing.

Each case builds the sources as `read_sources` reads them and calls the real `named_by_code` and `find_register_violations`.
What would fail: a browser download unregistered, its revision moved (a Playwright bump) with the rows left, one platform's row
missing, `node_modules` unread, or the installed playwright-core not the pinned one, passing silently.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

from tools import licence_register as reg

MANIFEST = "apps/pages/package.json"
REAL_SOURCES = reg.read_sources()


def _sources(*, shell: str = "1248", ffmpeg: str = "1013", installed: str = "1.64.1", pinned: str = "1.64.1",
             unread: bool = False) -> dict[str, str]:  # fmt: skip
    sources = {MANIFEST: json.dumps({"devDependencies": {"@playwright/test": pinned}}, indent=2)}
    if not unread:
        sources["node_modules/playwright-core/browsers.json"] = json.dumps({"browsers": [
            {"name": "chromium", "revision": shell}, {"name": "chromium-headless-shell", "revision": shell},
            {"name": "ffmpeg", "revision": ffmpeg}, {"name": "firefox", "revision": "1555"},
        ]})  # fmt: skip
        sources["node_modules/playwright-core/package.json"] = json.dumps({"name": "playwright-core", "version": installed})
    return sources


def _row(row_id: str, name: str, pin: str, licence: str) -> dict[str, Any]:
    return {
        "id": row_id, "kind": "browser", "name": name, "pin": pin, "ships": "fetched by CI's Playwright install, never shipped",
        "named_in": [MANIFEST], "licence": licence, "where_read": "the download's own licence file, 9 December 2026",
        "test": "osi-software", "status": "confirmed",
    }  # fmt: skip


ROWS = [
    _row("W1", "chromium-headless-shell", "1248 linux/amd64", "BSD-3-Clause"),
    _row("W2", "chromium-headless-shell", "1248 linux/arm64", "BSD-3-Clause"),
    _row("W3", "ffmpeg", "1013 linux/amd64", "LGPL-2.1-or-later"),
    _row("W4", "ffmpeg", "1013 linux/arm64", "LGPL-2.1-or-later"),
]


def _found(rows: list[dict[str, Any]], planted: dict[str, str], tmp_path: Path) -> list[str]:
    """The real sources, the browser files replaced by the case's own (or left out, for `unread`), through the real
    `named_by_code`; its browser entries alone, so the case holds only what it plants."""
    sources = dict(REAL_SOURCES)
    for name in (reg.BROWSERS_JSON, reg.PLAYWRIGHT_CORE_PACKAGE):
        sources.pop(name, None)
    sources.update(planted)
    (tmp_path / "apps/pages").mkdir(parents=True, exist_ok=True)
    (tmp_path / MANIFEST).write_text(planted[MANIFEST], encoding="utf-8")
    named = [n for n in reg.named_by_code(sources) if n.kind == "browser"]
    return reg.find_register_violations(rows, named, core=tmp_path)


def test_the_downloads_registered_at_their_revisions_agree(tmp_path: Path) -> None:
    assert _found(ROWS, _sources(), tmp_path) == []


def test_a_moved_revision_is_found(tmp_path: Path) -> None:
    found = _found(ROWS, _sources(shell="1250"), tmp_path)
    assert any("browser 'chromium-headless-shell': pin differs" in f and "'1250 linux/amd64'" in f for f in found), found


def test_a_download_with_no_row_is_found(tmp_path: Path) -> None:
    found = _found([r for r in ROWS if r["name"] != "ffmpeg"], _sources(), tmp_path)
    assert any(f.startswith("browser 'ffmpeg'") and "is not in the register" in f for f in found), found


def test_one_platforms_row_missing_is_found(tmp_path: Path) -> None:
    found = _found([r for r in ROWS if r["id"] != "W2"], _sources(), tmp_path)
    assert any("'chromium-headless-shell'" in f and "1248 linux/arm64" in f for f in found), found


def test_node_modules_unread_is_found(tmp_path: Path) -> None:
    found = _found(ROWS, _sources(unread=True), tmp_path)
    assert any("node_modules/playwright-core" in f for f in found), found


def test_the_installed_playwright_core_not_the_pinned_one_is_found(tmp_path: Path) -> None:
    found = _found(ROWS, _sources(installed="1.65.0"), tmp_path)
    assert any("playwright-core 1.65.0 is installed" in f and "pins 1.64.1" in f for f in found), found


def test_a_browser_row_naming_nothing_fetched_is_found(tmp_path: Path) -> None:
    rows = copy.deepcopy(ROWS) + [_row("W5", "firefox", "1555 linux/amd64", "MPL-2.0")]
    found = _found(rows, _sources(), tmp_path)
    assert any("W5 'firefox'" in f and "names something no code names" in f for f in found), found
