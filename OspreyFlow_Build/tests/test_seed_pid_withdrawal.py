"""WP-DEMO for FC15 part 2 (the conductor, 6 December 2026, 09:17): the PID seed refreshes one pipeline, Number owners, as a full snapshot
with one row dropped, once, so Load data's provenance report shows a real Rows withdrawn on the Preview (ADR-110 Amendment 21).

Each invariant and the case that fails without it (rule 12):
- the refresh reads the file without its last row, the header and every other row as they were, written beneath the listed folder
  where the Studio's listing does not look: `test_the_refreshed_file_is_the_source_less_its_last_row`;
- the run is a source refresh of Number owners' own stage, a full snapshot that withdraws dropped rows, read from that file:
  `test_one_refresh_of_number_owners_withdraws`;
- a reseed does not refresh again once a refresh is in the ledger, and a seed without the stage does nothing:
  `test_a_reseed_does_not_refresh_again`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from demo_fixtures.pid_files import SEED_ORDER
from scripts.seed_pid import (
    WITHDRAWAL_FILE,
    Resolved,
    incoming_folder,
    seed_one_withdrawal,
    without_last_row,
)

ROWS = "owner_ref,number\nP-1,07700900001\nP-2,07700900002\nP-3,07700900003\n"


def _stage(root: Path, file: str = WITHDRAWAL_FILE) -> Resolved:
    stage = next(s for s in SEED_ORDER if s.file == file)
    folder = root / "uploaded" / "pid"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / file).write_text(ROWS, encoding="utf-8")
    return Resolved(stage, "recipe-owners", 1, str(folder / file))


def test_the_refreshed_file_is_the_source_less_its_last_row(tmp_path: Path) -> None:
    source = tmp_path / "owners.csv"
    source.write_text(ROWS, encoding="utf-8")
    out = without_last_row(source, tmp_path / "out" / "owners.csv")
    assert (
        out.read_text(encoding="utf-8")
        == "owner_ref,number\nP-1,07700900001\nP-2,07700900002\n"
    )
    assert source.read_text(encoding="utf-8") == ROWS


async def test_one_refresh_of_number_owners_withdraws(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stage = _stage(tmp_path)
    other = Resolved(
        next(s for s in SEED_ORDER if s.file != WITHDRAWAL_FILE),
        "recipe-other",
        1,
        "elsewhere.csv",
    )
    asked: list[dict[str, Any]] = []

    async def run(item: Resolved, *, source_location: str, refresh: Any) -> str:
        asked.append({"item": item, "source": source_location, "refresh": refresh})
        return "report"

    said = await seed_one_withdrawal(
        [other, stage], root=tmp_path, refreshed_before=False, run=run
    )
    assert said == "report"
    (call,) = asked
    assert call["item"] is stage
    assert (
        call["refresh"].withdraws
        and call["refresh"].mode == "snapshot"
        and call["refresh"].dropped_rows == "withdraw"
    )
    read = Path(call["source"])
    # Beneath the listed folder, where the listing does not look.
    assert read.parent == incoming_folder(tmp_path)
    assert read.read_text(encoding="utf-8").count("\n") == 3


async def test_a_reseed_does_not_refresh_again(tmp_path: Path) -> None:
    stage = _stage(tmp_path)
    asked: list[Any] = []

    async def run(item: Resolved, *, source_location: str, refresh: Any) -> str:
        asked.append(item)
        return "report"

    assert (
        await seed_one_withdrawal(
            [stage], root=tmp_path, refreshed_before=True, run=run
        )
        is None
    )
    other = Resolved(
        next(s for s in SEED_ORDER if s.file != WITHDRAWAL_FILE),
        "recipe-other",
        1,
        "elsewhere.csv",
    )
    assert (
        await seed_one_withdrawal(
            [other], root=tmp_path, refreshed_before=False, run=run
        )
        is None
    )
    assert asked == []
