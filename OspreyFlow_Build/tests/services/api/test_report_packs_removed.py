"""Report packs removed; dossiers publish (the owner's ruling R124 of 6 December 2026, which supersedes R118; ADR-113 Amendment 6).

No deployment holds report packs, so they are removed with no migration, the smaller way: off every page, the menu and the route table,
with no reachable pack feature; the store code (`services/api/packs.py`, `PackStore`, its store tests and the helpers other areas import)
is removed in 0.7.6, as Amendment 6 names. "Publish a closed version" stays a dossier feature.

Each invariant and the case that fails without it:
- no Conduit route under a case's `/packs` answers, nor the packs-only `GET …/published` list; the ingest Studio's domain packs and
  Admin's demo packs, other things of the same word, stay (`test_no_report_pack_route_is_in_the_route_table`);
- the Conduit connects no pack store at start (`test_the_conduit_connects_no_pack_store`);
- the user guide says nothing of report packs: no Packs place, no pack export, no pack's alert item (`test_the_guide_says_nothing_of_packs`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): OspreyFlow_Core/docs/user-guide.md, OspreyFlow_Core/services/api/app.py.
"""

from __future__ import annotations

import re
from pathlib import Path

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


def test_the_guide_says_nothing_of_packs() -> None:
    guide = (CORE / "docs" / "user-guide.md").read_text(encoding="utf-8")
    history = re.compile(r"^\| \d+\.\d+ \| \d{4}-\d{2}-\d{2} \|")  # the version table keeps its history
    said = [
        line.strip()
        for line in guide.splitlines()
        if not history.match(line)
        and re.search(r"\b(report packs?|Packs\b|a pack\b|the pack\b|pack's|pack exports?)", line)
        and "domain pack" not in line
    ]
    assert said == []
