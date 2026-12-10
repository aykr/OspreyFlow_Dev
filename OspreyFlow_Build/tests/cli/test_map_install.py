"""The Lite map set-up (R207): the install fetches the map fonts and planetiler itself, records the
unit `ospreyflow map build` names when given none, and ends by naming the one command left.

What a mistake would do, and the case that catches it:
- the default unit guessed, or not the demo/starting unit the install's own choices make, or
  overriding an explicit `--unit` — `test_the_install_records_the_unit_map_build_defaults_to`,
  `test_an_explicit_unit_wins_over_the_recorded_one`;
- a deployment with none recorded built for a guessed unit —
  `test_with_no_unit_recorded_map_build_asks_for_one` (also in `test_map_verb.py`);
- the two units named in the command drifting from the checkout's own —
  `test_the_units_are_the_checkouts_own`;
- the fetch not run, run against the wrong folder, or its refusal lost —
  `test_the_install_fetches_the_fonts_and_planetiler_into_the_tiles_folder`,
  `test_a_refused_download_is_said_in_words_and_the_install_goes_on`,
  `test_a_download_that_cannot_be_reached_is_skipped_in_one_line`;
- the closing line missing, wrong, or shown under `--quiet` —
  `test_the_install_ends_by_naming_the_map_command_with_the_unit`;
- `map build` replacing the downloaded jar when none is given, or ignoring one that is given —
  `test_map_build_uses_the_downloaded_jar_unless_one_is_given`.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from .conftest import Rig

PACKS = {"hmp": "verify", "operation-ledger": "verify"}


def _answers(tmp_path: Path, **extra: object) -> Path:
    path = tmp_path / "answers.yaml"
    path.write_text(
        yaml.safe_dump({"mode": "lite", "folders": {"tiles": str(tmp_path / "tiles")}, **extra}),
        encoding="utf-8",
    )
    return path


def _recorded(rig: Rig) -> object:
    return (rig.config().get("deployment") or {}).get("map_unit")  # type: ignore[attr-defined]


@pytest.mark.parametrize(
    ("extra", "flags", "unit"),
    [
        ({"demo_packs": ["hmp"]}, [], "verify"),  # demo packs with the demo accounts: the demo unit
        ({"demo_packs": ["hmp"]}, ["--no-demo-accounts"], "administration"),  # the admin's case
        ({}, [], "administration"),  # no demo packs: the starting unit
    ],
)
def test_the_install_records_the_unit_map_build_defaults_to(
    rig: Rig, tmp_path: Path, extra: dict[str, object], flags: list[str], unit: str
) -> None:
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path, **extra)),
               "--force", *flags) == 0  # fmt: skip
    assert _recorded(rig) == unit
    rig.install_deployment()
    rig.runner.calls.clear()
    assert rig("map", "build", "rutland") == 0
    argv = rig.runner.with_word("services.api.map_admin")[0].argv  # after the host's fetch
    assert argv[argv.index("--unit") + 1] == unit


def test_an_explicit_unit_wins_over_the_recorded_one(rig: Rig, tmp_path: Path) -> None:
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    rig.install_deployment()
    rig.runner.calls.clear()
    assert rig("map", "build", "rutland", "--unit", "hmp-hollywood") == 0
    argv = rig.runner.with_word("services.api.map_admin")[0].argv  # after the host's fetch
    assert argv[argv.index("--unit") + 1] == "hmp-hollywood"


def test_with_no_unit_recorded_map_build_asks_for_one(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """An install made before the unit was recorded, and one made from the owner's own settings
    file, which is used exactly as it is and so records nothing."""
    own = tmp_path / "mine.yaml"
    own.write_text(yaml.safe_dump({**rig.config(), "components": {"storage": {
        "tiles": str(tmp_path / "tiles")}}}), encoding="utf-8")  # fmt: skip
    answers = tmp_path / "answers.yaml"
    answers.write_text(yaml.safe_dump({"mode": "lite", "config": str(own)}), encoding="utf-8")
    assert rig("install", "--mode", "lite", "--config", str(answers), "--force") == 0
    assert _recorded(rig) is None
    rig.install_deployment()
    rig.runner.calls.clear()
    assert rig("map", "build", "rutland") == 1
    said = capsys.readouterr().err
    assert "records no unit" in said and "--unit UNIT" in said
    assert rig.runner.calls == []


def test_the_units_are_the_checkouts_own() -> None:
    """The command cannot import the checkout, so its two units are written there and held here."""
    from harness.realm import STARTING_UNITS
    from ospreyflow.maps import DEMO_UNIT, STARTING_UNIT
    from scripts.seed_internal import DEMO_UNIT as SEEDED

    assert DEMO_UNIT == SEEDED
    assert STARTING_UNIT == STARTING_UNITS[0]
    assert DEMO_UNIT in STARTING_UNITS


def test_the_install_fetches_the_fonts_and_planetiler_into_the_tiles_folder(
    rig: Rig, tmp_path: Path
) -> None:
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    python = str(rig.product / ".venv" / "bin" / "python")
    tiles = str(tmp_path / "tiles")
    fetched = [a for a in rig.captured if a[2].startswith("scripts.fetch_")]
    assert fetched == [
        [python, "-m", "scripts.fetch_basemap_glyphs", "--tiles-root", tiles],
        [python, "-m", "scripts.fetch_planetiler", "--tiles-root", tiles],
    ]


def test_a_refused_download_is_said_in_words_and_the_install_goes_on(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Decided: a fetch whose checksum differs writes nothing and does not fail the install, which
    would cost a finished build for a map's names; it says what to do, and the install ends."""
    rig.responses["scripts.fetch_basemap_glyphs"] = [(1, "")]
    rig.responses["scripts.fetch_planetiler"] = [(1, "")]
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    said = capsys.readouterr()
    assert "the map fonts were refused: the download is not the release this version pins" in said.err
    assert "planetiler was refused" in said.err and "nothing was written" in said.err
    assert "OspreyFlow is installed" in said.out
    assert rig.runner.with_word("harness.apply")


def test_a_download_that_cannot_be_reached_is_skipped_in_one_line(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """The command has no offline setting (nothing in `ospreyflow` says an install is offline), so
    an unreachable download is what an offline install meets: skipped, said once each, by hand."""
    rig.responses["scripts.fetch_basemap_glyphs"] = [(2, "")]
    rig.responses["scripts.fetch_planetiler"] = [(2, "")]
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    out = capsys.readouterr().out
    lines = [x for x in out.splitlines() if "could not be fetched" in x]
    assert len(lines) == 2
    assert "the map fonts could not be fetched" in lines[0] and "--from-zip" in lines[0]
    assert "planetiler could not be fetched" in lines[1] and "--planetiler-jar" in lines[1]
    # S2: a server that trickles is skipped alike.
    assert all("did not answer, or was too slow" in line for line in lines)


def test_a_download_that_broke_off_is_said_as_that_and_the_install_goes_on(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """S7 (the review of 246b75b2a): a download that broke off before it was whole (the scripts'
    exit 3) is said as that, never as a refusal of a release that is not the pinned one, and the
    install goes on, with the way to add it by hand."""
    rig.responses["scripts.fetch_basemap_glyphs"] = [(3, "")]
    rig.responses["scripts.fetch_planetiler"] = [(3, "")]
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    said = capsys.readouterr()
    lines = [x for x in said.err.splitlines() if "broke off" in x]
    assert len(lines) == 2, said.err
    fonts, jar = lines
    assert fonts.startswith("install: the map fonts' download broke off before it was whole")
    assert jar.startswith("install: planetiler's download broke off before it was whole")
    assert "--from-zip" in fonts and "--planetiler-jar" in jar
    assert "refused" not in said.err and "checksum" not in said.err
    assert "(exit 3)" not in said.err
    assert "OspreyFlow is installed" in said.out


def test_the_install_ends_by_naming_the_map_command_with_the_unit(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    answers = _answers(tmp_path, demo_packs=["hmp"])
    assert rig("install", "--mode", "lite", "--config", str(answers), "--force") == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines[-2:] == [
        "To build the map, run: ospreyflow map build <region> --unit verify",
        "(ospreyflow map build --help lists the regions.)",
    ]
    assert lines[-3].startswith("Look after it with: ospreyflow status")
    # Under --quiet: neither line, nor a fetch's stage lines.
    rig.runner.calls.clear()
    assert rig("install", "--mode", "lite", "--config", str(answers), "--force", "--quiet") == 0
    out = capsys.readouterr().out
    assert "ospreyflow map build" not in out and "install: fetch" not in out


def test_map_build_uses_the_downloaded_jar_unless_one_is_given(rig: Rig, tmp_path: Path) -> None:
    assert rig("install", "--mode", "lite", "--config", str(_answers(tmp_path)), "--force") == 0
    rig.install_deployment()
    placed = tmp_path / "tiles" / "planetiler" / "planetiler.jar"
    placed.parent.mkdir(parents=True)
    placed.write_bytes(b"the downloaded jar")
    assert rig("map", "build", "rutland") == 0
    assert placed.read_bytes() == b"the downloaded jar"  # the Conduit reads it where it is
    mine = tmp_path / "mine.jar"
    mine.write_bytes(b"the owner's own jar")
    assert rig("map", "build", "rutland", "--planetiler-jar", str(mine)) == 0
    assert placed.read_bytes() == b"the owner's own jar"  # the owner's keeps today's behaviour
