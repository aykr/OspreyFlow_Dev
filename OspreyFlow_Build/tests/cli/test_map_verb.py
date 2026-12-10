"""`ospreyflow map` (`06_DECISIONS.md` ADR-147 decision 6): list, verify, prefetch and build, each
through the Conduit's own *Maps* code inside its container (`python -m services.api.map_admin`), so
the command line and *Admin › Maps* are one code with one audit.

What a mistake would do, and the case that catches it (rule 12):
- a verb run on the host instead of in the Conduit (a second code, its own files) —
  `test_each_verb_runs_the_conduit_s_own_maps_code_in_its_container`;
- a refusal inside the Conduit reported as success — `test_a_refusal_in_the_conduit_fails_the_verb`;
- the jar not where the Conduit's build reads it, or the build not said to run in the Conduit —
  `test_build_places_the_jar_and_says_where_the_build_runs`;
- a map extract taken for the jar — `test_build_refuses_a_jar_that_is_not_one`;
- WP part A, M1c: a tile server's key put on a command line (where `ps` and the shell's history keep it), or not handed to the Conduit
  by name in the environment — `test_map_key_hands_the_key_in_the_environment_never_an_argument`; a key's removal or a base map's
  addition not run in the Conduit — `test_map_remove_key_and_add_run_in_the_conduit`.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from .conftest import BASE_CONFIG, Rig

MAP_PATH = ["python", "-m", "services.api.map_admin"]


def _compose(rig: Rig) -> list[str]:
    return [
        "docker", "compose",
        "--env-file", str(rig.deployment / "deployment.env"),
        "-f", str(rig.deployment / "compose.yaml"),
    ]  # fmt: skip


def _installed(rig: Rig, tiles: Path) -> None:
    config = {**BASE_CONFIG, "components": {"storage": {"data": "/var/lib/osprey/data",
                                                         "tiles": str(tiles)}}}  # fmt: skip
    (rig.product / "osprey.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")
    rig.install_deployment()


def test_each_verb_runs_the_conduit_s_own_maps_code_in_its_container(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, tmp_path / "tiles")
    rig.responses["list"] = [(0, "osm-local (default)  tier 1  key: none  Ready\n")]

    assert rig("map", "list") == 0
    assert "osm-local (default)  tier 1" in capsys.readouterr().out
    assert rig.captured[-1] == [*_compose(rig), "exec", "-T", "api", *MAP_PATH, "list"]

    assert rig("map", "verify") == 0
    assert rig("map", "prefetch") == 0
    assert rig("map", "build", "rutland", "--unit", "unit-7") == 0
    # The build's sources are fetched on the host first (item 1b): the Conduit's calls are these.
    argvs = [c.argv for c in rig.runner.calls if "services.api.map_admin" in c.argv]
    assert [a[a.index("services.api.map_admin") + 1:] for a in argvs] == [
        ["verify", "--by", argvs[0][-1]], ["prefetch", "--by", argvs[1][-1]],
        ["build", "rutland", "--by", argvs[2][-3], "--unit", "unit-7"],
    ]  # fmt: skip
    assert all(a[: len(_compose(rig)) + 3] == [*_compose(rig), "exec", "-T", "api"] for a in argvs)
    assert all(a[a.index("--by") + 1].startswith("cli:") for a in argvs)


def test_build_fetches_its_sources_on_the_host_before_it_asks_the_conduit(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Item 1b (R218): the Conduit stays off the internet. The extract and planetiler's sources
    are fetched by the checkout's own script, run here on the host, into the tiles folder; only then
    is the Conduit asked to build, from those files."""
    tiles = tmp_path / "tiles"
    _installed(rig, tiles)
    assert rig("map", "build", "berkshire", "--unit", "unit-1") == 0
    argvs = [c.argv for c in rig.runner.calls]
    fetch = [a for a in argvs if "scripts.fetch_map_sources" in a]
    assert len(fetch) == 1
    assert fetch[0][-6:] == ["-m", "scripts.fetch_map_sources", "--tiles-root", str(tiles),
                             "--region", "berkshire"]  # fmt: skip
    assert "exec" not in fetch[0], "fetched on the host, never in a container"
    build = [i for i, a in enumerate(argvs) if "services.api.map_admin" in a]
    assert build and argvs.index(fetch[0]) < build[0]
    out = capsys.readouterr().out
    assert f"fetched on this machine into {tiles / 'sources'}" in out
    assert "with its own downloads off" in out


@pytest.mark.parametrize(("code", "why"), [
    (1, "not the one the licence register records"), (2, "could not be reached"),
    (3, "broke off before it was whole"),
])  # fmt: skip
def test_a_fetch_that_fails_stops_the_build_before_the_conduit_is_asked(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str], code: int, why: str
) -> None:
    _installed(rig, tmp_path / "tiles")
    rig.runner.fail["scripts.fetch_map_sources"] = code
    assert rig("map", "build", "berkshire", "--unit", "unit-1") == 1
    assert not [c for c in rig.runner.calls if "services.api.map_admin" in c.argv]
    said = capsys.readouterr().err
    assert why in said and "nothing was built" in said


def test_a_refusal_in_the_conduit_fails_the_verb(rig: Rig, tmp_path: Path) -> None:
    _installed(rig, tmp_path / "tiles")
    rig.runner.fail["verify"] = 1
    assert rig("map", "verify") != 0


def test_build_places_the_jar_and_says_where_the_build_runs(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """The jar goes where the Conduit's build reads it; the build itself runs in the Conduit, which
    the command says, so a refusal there ("Java is not installed in the Conduit") reads as the
    Conduit's. `built/` is made and given to the Conduit before every `up`
    (`harness.ingest_uploads.prepare`), not here."""
    tiles = tmp_path / "tiles"
    _installed(rig, tiles)
    jar = tmp_path / "planetiler-0.9.jar"
    jar.write_bytes(b"PK jar")

    assert rig("map", "build", "rutland", "--unit", "unit-1", "--planetiler-jar", str(jar)) == 0

    assert (tiles / "planetiler" / "planetiler.jar").read_bytes() == b"PK jar"
    assert "built by the Conduit, in its container" in capsys.readouterr().out


def test_build_refuses_a_jar_that_is_not_one(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, tmp_path / "tiles")
    extract = tmp_path / "rutland.osm.pbf"
    extract.write_bytes(b"OSMHeader")
    assert rig("map", "build", "rutland", "--unit", "unit-1", "--planetiler-jar", str(extract)) != 0
    assert "not a .jar" in capsys.readouterr().err
    assert rig.runner.calls == []


def test_build_with_no_unit_recorded_and_none_given_asks_for_one(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """ADR-147 Amendment 2 (the owner's ruling 8): the unit is the build's setting, never the
    recipe's `unit-1`; the Conduit refuses one that holds nothing, in words. R207: left out, it is
    the one the install recorded (`test_map_install.py`); with none recorded (an install made before
    it was) the command asks for `--unit` and runs nothing."""
    _installed(rig, tmp_path / "tiles")
    assert rig("map", "build", "rutland") == 1
    assert "--unit" in capsys.readouterr().err
    assert rig.runner.calls == []


PLANTED_KEY = "sk-test-0000-synthetic-map"


def test_map_key_hands_the_key_in_the_environment_never_an_argument(
    rig: Rig, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _installed(rig, tmp_path / "tiles")
    rig.env["OSPREY_MAP_KEY"] = PLANTED_KEY
    assert rig("map", "key", "hosted-tiles") == 0
    call = rig.runner.calls[-1]
    assert PLANTED_KEY not in " ".join(call.argv)
    assert call.argv[: len(_compose(rig)) + 4] == [*_compose(rig), "exec", "-T", "-e", "OSPREY_MAP_KEY_GIVEN"]
    assert call.argv[call.argv.index("services.api.map_admin") + 1 :][:2] == ["key", "hosted-tiles"]
    assert (call.env or {}).get("OSPREY_MAP_KEY_GIVEN") == PLANTED_KEY
    out = capsys.readouterr()
    assert PLANTED_KEY not in out.out + out.err
    # With none in the terminal it is asked for, never echoed.
    del rig.env["OSPREY_MAP_KEY"]
    rig.secret_replies.append(PLANTED_KEY)
    assert rig("map", "key", "hosted-tiles") == 0
    assert rig.secret_prompts and "hosted-tiles" in rig.secret_prompts[-1]
    assert (rig.runner.calls[-1].env or {}).get("OSPREY_MAP_KEY_GIVEN") == PLANTED_KEY


def test_map_remove_key_and_add_run_in_the_conduit(rig: Rig, tmp_path: Path) -> None:
    _installed(rig, tmp_path / "tiles")
    assert rig("map", "remove-key", "hosted-tiles") == 0
    assert rig("map", "add", "detail.pmtiles", "--name", "Local map, detailed", "--credit", "© OpenStreetMap contributors", "--licence", "ODbL-1.0") == 0
    argvs = [c.argv for c in rig.runner.calls[-2:]]
    tails = [a[a.index("services.api.map_admin") + 1 :] for a in argvs]
    assert tails[0][:2] == ["remove-key", "hosted-tiles"] and tails[0][2] == "--by"
    assert tails[1][:8] == ["add", "detail.pmtiles", "--label", "Local map, detailed", "--credit", "© OpenStreetMap contributors", "--licence", "ODbL-1.0"]
    assert all(a[: len(_compose(rig)) + 3] == [*_compose(rig), "exec", "-T", "api"] for a in argvs)
