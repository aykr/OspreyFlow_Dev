"""Report packs removed; dossiers publish (the owner's ruling R124 of 6 December 2026, which supersedes R118; ADR-113 Amendment 6).

No deployment holds report packs, so they are removed with no migration, the smaller way: off every page, the menu and the route table,
with no reachable pack feature; the store code (`services/api/packs.py`, `PackStore`, its store tests and the helpers other areas import)
is removed in 0.7.6, as Amendment 6 names. "Publish a closed version" stays a dossier feature.

Each invariant and the case that fails without it:
- no Conduit route under a case's `/packs` answers, nor the packs-only `GET …/published` list; the ingest Studio's domain packs and
  Admin's demo packs, other things of the same word, stay (`test_no_report_pack_route_is_in_the_route_table`);
- the Conduit connects no pack store at start (`test_the_conduit_connects_no_pack_store`);
- no guide says anything of report packs, the README and the demo guide included: no Packs place, no pack export, no pack's alert item
  (`test_the_guides_say_nothing_of_packs`, over `SCANNED`; `test_the_check_fails_for_a_pack_sentence_in_each_scanned_file` plants one in each).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): OspreyFlow_Core/docs/*.md, OspreyFlow_Core/README.md, OspreyFlow_Core/DEMO_GUIDE.md, OspreyFlow_Core/services/api/app.py.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from fastapi.routing import APIRoute

CORE = Path(__file__).resolve().parents[4] / "OspreyFlow_Core"

#: Other things called packs, which R124 does not touch: the Studio's domain packs and Admin's demo packs.
NOT_REPORT_PACKS = {"/v1/ingest/packs", "/v1/admin/demo-packs"}


def test_no_report_pack_route_is_in_the_route_table() -> None:
    from services.api.app import app

    paths = {(m, r.path) for r in app.routes if isinstance(r, APIRoute) for m in r.methods}
    packs = sorted((m, p) for m, p in paths if "pack" in p and p not in NOT_REPORT_PACKS)
    assert packs == []
    assert ("GET", "/v1/investigations/{investigation_id}/published") not in paths
    # Dossiers publish: the publishing routes stay.
    assert ("POST", "/v1/investigations/{investigation_id}/dossiers/{dossier_id}/publish") in paths
    assert ("GET", "/v1/investigations/{investigation_id}/published/dossiers") in paths


def test_the_conduit_connects_no_pack_store() -> None:
    source = (CORE / "services" / "api" / "app.py").read_text(encoding="utf-8")
    assert "PackStore" not in source
    assert "from .packs import" not in source


HISTORY = re.compile(r"^\| \d+\.\d+ \| \d{4}-\d{2}-\d{2} \|")  # a version table keeps its history
REPORT_PACK_WORDS = re.compile(
    r"\b(report packs?|Packs\b|a pack\b|a new pack\b|the pack\b|pack's|pack exports?|pack and feed exports?)"
)

#: Every place the repository's prose could still describe report packs as live: the guides, the README and the demo guide.
SCANNED = [
    "docs/user-guide.md",
    "docs/administration-guide.md",
    "docs/architecture-guide.md",
    "docs/developer-guide.md",
    "README.md",
    "DEMO_GUIDE.md",
]


def _said_of_packs(text: str) -> list[str]:
    return [
        line.strip()
        for line in text.splitlines()
        if not HISTORY.match(line) and REPORT_PACK_WORDS.search(line) and "domain pack" not in line
    ]


@pytest.mark.parametrize("name", SCANNED)
def test_the_guides_say_nothing_of_packs(name: str) -> None:
    assert _said_of_packs((CORE / name).read_text(encoding="utf-8")) == []


@pytest.mark.parametrize("name", SCANNED)
def test_the_check_fails_for_a_pack_sentence_in_each_scanned_file(name: str, tmp_path: Path) -> None:
    """Rule 15: the real file with one sentence planted in it, as a prose line, is flagged."""
    planted = tmp_path / Path(name).name
    planted.write_text(
        (CORE / name).read_text(encoding="utf-8") + "\nAlerts go into report packs.\n", encoding="utf-8"
    )
    assert "Alerts go into report packs." in _said_of_packs(planted.read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "sentence",
    [
        "report, assessment, pack and feed exports go in a ledger.",
        "- *Reports → Packs*: add R1 as an alert item.",
        "Back in the pack, Refresh R1's item.",
        "start a new pack before the next rehearsal.",
    ],
)
def test_the_check_flags_each_wording_the_guides_used(sentence: str) -> None:
    assert _said_of_packs(sentence) == [sentence]


def test_the_check_leaves_domain_and_demo_packs_alone() -> None:
    assert _said_of_packs("The demo packs load into cases of their own; every domain pack stays.") == []
