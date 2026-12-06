"""`python -m services.api.map_admin key|remove-key|add` (WP part A, M1c), the second routes Admin › Maps names, run in the Conduit's
container by `ospreyflow map`: one code with Admin, one audit. On a temporary tiles folder; `open_admin` stood in by the same `MapAdmin`
the routes use.

Each invariant and the case that fails without it (rule 12):
- the key is read from the environment by name (`OSPREY_MAP_KEY_GIVEN`), never an argument, set as Admin sets it, and never printed:
  `test_key_comes_from_the_environment_and_is_set_as_admin_sets_it`;
- no key in the environment is refused in words and nothing is set: `test_no_key_given_is_refused`;
- `add` takes the same check as Admin's Add a base map: a file that does not read as tiles is refused in words, nothing added:
  `test_add_checks_the_file_as_admin_does`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from services.api import map_admin
from services.api.map_admin import BUILT_FOLDER, InMemoryMapAdminAudit, MapAdmin, MapKeyFile, MapSettingsFile

from schemas.mapconfig import MapConfig

from .test_map_admin_files import LOCAL, pmtiles

HOSTED = {
    "id": "hosted-tiles", "label": "Hosted tiles", "kind": "raster",
    "source": "https://tiles.example.test/{z}/{x}/{y}.png?key={credential}",
    "proxy": "required", "cache": {"ttl_days": 30}, "attribution": "Example",
    "licence": {"id": "example", "redistributable": False, "client_scope": "per-deployment"},
}  # fmt: skip
KEY = "sk-test-0000-synthetic-map"


@pytest.fixture
def admin(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> MapAdmin:
    monkeypatch.setattr(map_admin, "resolve_host", lambda host: [])
    tiles = tmp_path / "tiles"
    (tiles / BUILT_FOLDER).mkdir(parents=True)
    made = MapAdmin(
        installed=MapConfig.model_validate({"default": "osm-local", "providers": [LOCAL, HOSTED]}),
        settings_file=MapSettingsFile(tmp_path / "settings"), key_file=MapKeyFile(tmp_path / "settings"),
        audit=InMemoryMapAdminAudit(), tiles_root=tiles, now=lambda: datetime(2026, 12, 6, 11, 0, tzinfo=UTC),
        java=lambda _name: None,
    )  # fmt: skip

    async def opened() -> tuple[MapAdmin, Any]:
        async def close() -> None:
            return None

        return made, close

    monkeypatch.setattr(map_admin, "open_admin", opened)
    return made


async def test_key_comes_from_the_environment_and_is_set_as_admin_sets_it(
    admin: MapAdmin, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("OSPREY_MAP_KEY_GIVEN", KEY)
    assert await map_admin._main(["key", "hosted-tiles", "--by", "cli:admin"]) == 0
    row = next(p for p in admin.view().providers if p.provider.id == "hosted-tiles")
    assert row.key_state == "set"
    out = capsys.readouterr()
    assert KEY not in out.out + out.err
    assert await map_admin._main(["remove-key", "hosted-tiles", "--by", "cli:admin"]) == 0
    assert next(p for p in admin.view().providers if p.provider.id == "hosted-tiles").key_state == "none"


async def test_no_key_given_is_refused(admin: MapAdmin, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.delenv("OSPREY_MAP_KEY_GIVEN", raising=False)
    assert await map_admin._main(["key", "hosted-tiles", "--by", "cli:admin"]) == 1
    assert "No key was given" in capsys.readouterr().err
    assert next(p for p in admin.view().providers if p.provider.id == "hosted-tiles").key_state == "none"


async def test_add_checks_the_file_as_admin_does(admin: MapAdmin, tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    folder = tmp_path / "tiles" / BUILT_FOLDER
    (folder / "detail.pmtiles").write_bytes(pmtiles(min_zoom=2, max_zoom=14))
    (folder / "empty.pmtiles").write_bytes(pmtiles(tiles=0))
    args = ["--label", "Local map, detailed", "--credit", "© OpenStreetMap contributors", "--licence", "ODbL-1.0", "--by", "cli:admin"]
    assert await map_admin._main(["add", "empty.pmtiles", *args]) == 1
    assert "holds no tiles" in capsys.readouterr().err
    assert await map_admin._main(["add", "detail.pmtiles", *args]) == 0
    added = next(p.provider for p in admin.view().providers if p.provider.label == "Local map, detailed")
    assert (added.zoom_min, added.zoom_max) == (2, 14)
