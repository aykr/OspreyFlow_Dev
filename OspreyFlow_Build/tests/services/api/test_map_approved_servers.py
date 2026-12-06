"""Admin › Maps' approved tile servers and keys (the owner's R105, 6 December 2026; ADR-147 Amendment 7). The list is the
installer's, in `osprey.yaml` under `map_approved_servers:` (never under `map:`, which Admin's first change copies into the maps
file); 0.7.5 ships it empty, and the demo's map is its tile pack. A tile server is added only from the list, never by an address
typed in; no key is set by anyone but the owner, on the server (`ospreyflow map key`).

Each invariant and the case that fails without it (rule 12):
- the list is read from its own key, an absent key an empty list: `test_the_list_is_read_from_its_own_key`;
- an address not on the list is refused on add and on edit, one on it admitted: `test_a_hosted_address_must_be_on_the_list`;
- a maps file edited by hand cannot bring an unlisted address back; the installer's own and a listed one stand:
  `test_the_maps_file_as_read_leaves_out_an_unlisted_address`;
- a server is added from the list by its entry's id alone, exactly as the list gives it; an id the list does not hold is a
  404: `test_a_server_is_added_from_the_list_by_its_id`;
- the view offers the list's names, credits and licences, never an address or a key: `test_the_view_offers_the_list`;
- the key route refuses every caller in words, and writes nothing; Remove key stays; the command on the server still sets one
  (`test_map_admin_commands.py`'s `test_key_comes_from_the_environment_and_is_set_as_admin_sets_it`):
  `test_the_key_route_refuses_every_caller`;
- the routes: adding from the list is behind the right, and the page's address never reaches it:
  `test_the_add_from_the_list_route`.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): pytest's own temporary folder.
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from pydantic import SecretStr
from services.api.app import app, get_principal
from services.api.map_admin import InMemoryMapAdminAudit, MapAdmin, MapAdminRefused, MapKeyFile, MapSettingsFile
from services.api.mapconfig_loader import load_approved_servers

from schemas.domain import Principal
from schemas.mapconfig import MapConfig, MapProvider

OSM = {
    "id": "osm-local", "label": "OpenStreetMap", "kind": "vector",
    "source": "file:///data/tiles/gb.pmtiles", "style": "bundled:osprey-dark",
    "attribution": "© OpenStreetMap contributors",
    "licence": {"id": "ODbL-1.0", "redistributable": True, "client_scope": "open"},
}  # fmt: skip
LISTED = {
    "id": "listed-tiles", "label": "Listed tiles", "kind": "raster",
    "source": "https://tiles.listed.test/{z}/{x}/{y}.png?key={credential}",
    "proxy": "required", "attribution": "Listed Ltd",
    "licence": {"id": "listed-terms", "redistributable": False, "client_scope": "per-deployment"},
}  # fmt: skip
FREE = {**LISTED, "id": "free-tiles", "label": "Free tiles", "source": "https://tiles.free.test/{z}/{x}/{y}.png"}
ADMIN = Principal(id="admin-1", clearance="OFFICIAL", org_unit="u", roles=["osprey-admin"])
MAPS_ONLY = Principal(id="g-1", clearance="OFFICIAL", org_unit="u", roles=["right:manage_geospatial"])
PLANTED = "k-PLANTED-approved-key-Q7-do-not-leak"


@pytest.fixture(autouse=True)
def _no_real_dns(monkeypatch: pytest.MonkeyPatch) -> None:
    from services.api import map_admin

    monkeypatch.setattr(map_admin, "resolve_host", lambda host: [])


def _admin(tmp_path: Path, approved: list[dict] | None = None, installed: list[dict] | None = None) -> MapAdmin:
    folder = tmp_path / "map-settings"
    return MapAdmin(
        installed=MapConfig.model_validate({"default": "osm-local", "providers": installed or [OSM]}),
        approved=[MapProvider.model_validate(p) for p in (approved or [])],
        settings_file=MapSettingsFile(folder),
        key_file=MapKeyFile(folder),
        audit=InMemoryMapAdminAudit(),
        tiles_root=tmp_path / "tiles",
    )


def test_the_list_is_read_from_its_own_key(tmp_path: Path) -> None:
    config = tmp_path / "osprey.yaml"
    config.write_text(yaml.safe_dump({"map": {"default": "osm-local", "providers": [OSM]}, "map_approved_servers": [LISTED]}))
    assert [p.id for p in load_approved_servers(str(config))] == ["listed-tiles"]
    config.write_text(yaml.safe_dump({"map": {"default": "osm-local", "providers": [OSM, LISTED]}}))
    assert load_approved_servers(str(config)) == [], "a provider under map: is not on the list"
    assert load_approved_servers(str(tmp_path / "absent.yaml")) == []


async def test_a_hosted_address_must_be_on_the_list(tmp_path: Path) -> None:
    admin = _admin(tmp_path, approved=[LISTED])
    with pytest.raises(MapAdminRefused) as refused:
        await admin.add_provider("admin-1", MapProvider.model_validate(FREE))
    assert "approved" in refused.value.words and refused.value.status == 422
    await admin.add_provider("admin-1", MapProvider.model_validate(LISTED))
    moved = MapProvider.model_validate({**LISTED, "source": FREE["source"]})
    with pytest.raises(MapAdminRefused):
        await admin.edit_provider("admin-1", "listed-tiles", moved)
    # The list empty (0.7.5): no hosted address at all.
    with pytest.raises(MapAdminRefused):
        await _admin(tmp_path / "empty").add_provider("admin-1", MapProvider.model_validate(LISTED))


async def test_the_maps_file_as_read_leaves_out_an_unlisted_address(tmp_path: Path) -> None:
    corporate = {**FREE, "id": "corporate", "label": "Corporate", "source": "https://tiles.corporate.test/{z}/{x}/{y}.png"}
    admin = _admin(tmp_path, approved=[LISTED], installed=[OSM, corporate])
    folder = tmp_path / "map-settings"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "maps.yaml").write_text(yaml.safe_dump({"map": {"default": "osm-local", "providers": [OSM, corporate, LISTED, FREE]}}))
    assert [p.id for p in admin.config().providers] == ["osm-local", "corporate", "listed-tiles"]


async def test_a_server_is_added_from_the_list_by_its_id(tmp_path: Path) -> None:
    admin = _admin(tmp_path, approved=[LISTED])
    view = await admin.add_approved("admin-1", "listed-tiles")
    added = next(p.provider for p in view.providers if p.provider.id == "listed-tiles")
    assert added == MapProvider.model_validate(LISTED)
    with pytest.raises(MapAdminRefused) as refused:
        await admin.add_approved("admin-1", "free-tiles")
    assert refused.value.status == 404


async def test_the_view_offers_the_list(tmp_path: Path) -> None:
    view = _admin(tmp_path, approved=[LISTED]).view()
    assert [(a.id, a.label, a.attribution, a.licence_id) for a in view.approved] == [
        ("listed-tiles", "Listed tiles", "Listed Ltd", "listed-terms")
    ]
    assert "tiles.listed.test" not in view.model_dump_json(include={"approved"})
    assert _admin(tmp_path / "empty").view().approved == []


@pytest.fixture
def client(tmp_path: Path) -> Iterator[tuple[TestClient, MapAdmin]]:
    admin = _admin(tmp_path, approved=[LISTED])
    app.state.map_admin = admin
    app.dependency_overrides[get_principal] = lambda: ADMIN
    yield TestClient(app), admin
    app.dependency_overrides.clear()
    del app.state.map_admin


def test_the_key_route_refuses_every_caller(client: tuple[TestClient, MapAdmin]) -> None:
    http, admin = client
    for who in (ADMIN, MAPS_ONLY):
        app.dependency_overrides[get_principal] = lambda who=who: who
        answer = http.put("/v1/admin/maps/providers/osm-local/key", json={"key": PLANTED})
        assert answer.status_code == 403
        assert answer.json()["detail"]["detail"] == "A map key is entered by the owner on the server: `ospreyflow map key osm-local`."
        assert PLANTED not in answer.text
    assert all(p.key_state == "none" for p in admin.view().providers)


async def test_remove_key_stays_and_the_command_sets_one(client: tuple[TestClient, MapAdmin]) -> None:
    http, admin = client
    await admin.add_approved("admin-1", "listed-tiles")
    await admin.set_key("cli:owner", "listed-tiles", SecretStr(PLANTED))
    assert next(p for p in admin.view().providers if p.provider.id == "listed-tiles").key_state == "set"
    assert http.delete("/v1/admin/maps/providers/listed-tiles/key").status_code == 200
    assert next(p for p in admin.view().providers if p.provider.id == "listed-tiles").key_state == "none"


def test_the_add_from_the_list_route(client: tuple[TestClient, MapAdmin]) -> None:
    http, admin = client
    app.dependency_overrides[get_principal] = lambda: Principal(id="analyst", clearance="OFFICIAL", org_unit="u", roles=["analyst"])
    assert http.post("/v1/admin/maps/approved/listed-tiles").status_code == 403
    assert all(p.provider.id != "listed-tiles" for p in admin.view().providers)
    app.dependency_overrides[get_principal] = lambda: ADMIN
    added = http.post("/v1/admin/maps/approved/listed-tiles")
    assert added.status_code == 200
    assert any(p["provider"]["id"] == "listed-tiles" for p in added.json()["providers"])
    assert http.post("/v1/admin/maps/approved/free-tiles").status_code == 404


def test_the_deployment_config_takes_the_list_and_ships_it_empty() -> None:
    """`osprey.yaml` is validated whole (`OspreyConfig`, extra keys forbidden): the list is a field of its own, each entry a
    `MapProvider`; the committed file holds no approved server (R105: empty in 0.7.5). The committed `osprey.yaml` is the owner's
    file, never staged by a lane, so naming the key there, empty, is an owner diff."""
    from schemas.deployment import OspreyConfig

    held = OspreyConfig.model_validate({"map_approved_servers": [LISTED]})
    assert [p.id for p in held.map_approved_servers] == ["listed-tiles"]
    with pytest.raises(ValueError):
        OspreyConfig.model_validate({"map_approved_servers": [{"id": "no-licence", "label": "x"}]})
    committed = Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "osprey.yaml"
    raw = yaml.safe_load(committed.read_text())
    assert raw.get("map_approved_servers", []) == []
    assert OspreyConfig.model_validate(raw).map_approved_servers == []
