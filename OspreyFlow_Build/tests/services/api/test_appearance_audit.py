"""Every *Admin › Themes* change is audited in the general audit (`06_DECISIONS.md` ADR-152 Amendment 6
point 9, the owner's answer 8; Scenario TH, rows TH21 to TH23; slice AD4a2): `appearance_changed`,
`appearance_logo_changed` and `appearance_reset`, each one row with who, the action, the keys
changed with their old and new values (only those that changed), and the logo's digest, **never its
bytes**. A change whose row cannot be written does not stand: the file and the logo are put back
as they were, and the route answers 503 (`audit_unavailable`).

The rows are written through the real app's routes, to a stand-in of `AuditWriter.record` that
holds the same arguments and refuses as the real one does (`AuditWriteError`).
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app
from services.api.appearance_admin import AppearanceAdmin, AppearanceFile
from services.api.appearance_logo import checked_logo

from schemas.appearance import ThemesSettings
from schemas.deployment import AppearanceConfig
from tests.services.api.test_appearance_admin import InMemoryAudit
from tests.services.api.test_appearance_logo import png, svg
from tests.services.api.test_appearance_routes import CHANGED, _Resolver

INSTALLED = AppearanceConfig(
    service_name="Supplier deliveries", organisation="A UK government department", phase="beta"
)
LOGO = png(120, 40)


class World:
    def __init__(self, tmp_path: Path) -> None:
        self.folder = tmp_path / "appearance-settings"
        self.audit = InMemoryAudit()
        self.admin = AppearanceAdmin(
            installed=INSTALLED, settings_file=AppearanceFile(self.folder), audit=self.audit
        )

    def held(self) -> dict[str, bytes]:
        if not self.folder.exists():
            return {}
        return {
            p.name: p.read_bytes()
            for p in sorted(self.folder.iterdir())
            if p.is_file() and not p.name.startswith(".")
        }


@pytest.fixture
def world(tmp_path: Path) -> Iterator[World]:
    held = {k: getattr(app.state, k, None) for k in ("appearance_admin", "principal_resolver")}
    w = World(tmp_path)
    app.state.appearance_admin = w.admin
    app.state.principal_resolver = _Resolver()
    app.dependency_overrides.clear()
    yield w
    for key, value in held.items():
        setattr(app.state, key, value)


def _client(token: str = "admin-token") -> TestClient:
    return TestClient(app, headers={"Authorization": f"Bearer {token}"}, raise_server_exceptions=False)


def _everything_said(rows: list[dict[str, Any]]) -> str:
    return json.dumps(rows, default=str)


def test_every_appearance_change_is_audited_with_who_made_it(world: World) -> None:
    """TH21 (X8's test): a change, a logo set, a logo removed, each one row naming who, with only
    the keys that changed and the logo's digest, never its bytes (searched for raw, base64 and
    hex)."""
    client = _client()
    assert client.put("/v1/appearance", content=json.dumps(CHANGED)).status_code == 200
    assert client.put("/v1/appearance", content=json.dumps({**CHANGED, "phase": "alpha"})).status_code == 200
    assert client.put(
        "/v1/appearance/logo", content=LOGO, headers={"Content-Type": "image/png"}
    ).status_code == 200
    replacement = svg()
    assert client.put(
        "/v1/appearance/logo", content=replacement, headers={"Content-Type": "image/svg+xml"}
    ).status_code == 200
    assert client.delete("/v1/appearance/logo").status_code == 200

    rows = world.audit.rows
    assert [r["action"] for r in rows] == [
        "appearance_changed", "appearance_changed",
        "appearance_logo_changed", "appearance_logo_changed", "appearance_logo_changed",
    ]  # fmt: skip
    assert {r["principal"].id for r in rows} == {"admin-1"}
    first, second = rows[0]["resolved_query"], rows[1]["resolved_query"]
    # The first: every key that differs from what was in force (osprey.yaml's), with both values.
    assert first == {"changed": {
        "service_name": {"old": "Supplier deliveries", "new": "Order tracking"},
        "organisation": {"old": "A UK government department", "new": "Deliveries unit"},
        "phase": {"old": "beta", "new": "live"},
        "banner_text": {"old": None, "new": "Deliveries are shown by the day."},
    }}  # fmt: skip
    assert second == {"changed": {"phase": {"old": "live", "new": "alpha"}}}
    png_sha, svg_sha = hashlib.sha256(LOGO).hexdigest(), hashlib.sha256(replacement).hexdigest()
    assert rows[2]["resolved_query"] == {"kind": "png", "sha256": png_sha, "previous_sha256": None}
    assert rows[3]["resolved_query"] == {"kind": "svg", "sha256": svg_sha, "previous_sha256": png_sha}
    assert rows[4]["resolved_query"] == {"kind": None, "sha256": None, "previous_sha256": svg_sha}

    said = _everything_said(rows)
    for data in (LOGO, replacement):
        for form in (data.decode("latin-1"), base64.b64encode(data).decode(), data.hex()):
            assert form[8:64] not in said, "a logo's bytes are in the audit"


def test_a_change_that_changes_nothing_is_audited_with_nothing_changed(world: World) -> None:
    client = _client()
    assert client.put("/v1/appearance", content=json.dumps(CHANGED)).status_code == 200
    assert client.put("/v1/appearance", content=json.dumps(CHANGED)).status_code == 200
    assert world.audit.rows[1]["resolved_query"] == {"changed": {}}


def test_a_refused_change_writes_no_row(world: World) -> None:
    client = _client()
    assert client.put("/v1/appearance", content=json.dumps({**CHANGED, "brand": "govuk"})).status_code == 422
    assert client.put(
        "/v1/appearance/logo", content=svg("<script>x</script>"), headers={"Content-Type": "image/svg+xml"}
    ).status_code == 422
    assert _client("other-token").put("/v1/appearance", content=json.dumps(CHANGED)).status_code == 403
    assert world.audit.rows == []


@pytest.mark.parametrize("change", ["themes", "logo set", "logo removed"])
def test_a_change_whose_audit_cannot_be_written_does_not_stand(world: World, change: str) -> None:
    """TH22: 503 `audit_unavailable`, and the file and the logo exactly as they were before."""
    client = _client()
    assert client.put("/v1/appearance", content=json.dumps(CHANGED)).status_code == 200
    if change == "logo removed":
        assert client.put(
            "/v1/appearance/logo", content=LOGO, headers={"Content-Type": "image/png"}
        ).status_code == 200
    before, told = world.held(), client.get("/v1/appearance").content
    world.audit.failing = True
    if change == "themes":
        answer = client.put("/v1/appearance", content=json.dumps({**CHANGED, "phase": "alpha"}))
    elif change == "logo set":
        answer = client.put("/v1/appearance/logo", content=LOGO, headers={"Content-Type": "image/png"})
    else:
        answer = client.delete("/v1/appearance/logo")
    assert answer.status_code == 503, answer.text
    assert answer.json()["error"] == "audit_unavailable"
    assert world.held() == before, "a change stood without its audit row"
    assert client.get("/v1/appearance").content == told


def test_a_first_change_whose_audit_cannot_be_written_leaves_no_file(world: World) -> None:
    world.audit.failing = True
    answer = _client().put("/v1/appearance", content=json.dumps(CHANGED))
    assert answer.status_code == 503
    assert world.held() == {}
    assert _client().get("/v1/appearance").json()["service_name"] == "Supplier deliveries"


async def test_two_logo_changes_at_once_are_both_applied_one_after_the_other(tmp_path: Path) -> None:
    """TH23: one from the route's code and one from the command line's (two `AppearanceAdmin` on one
    folder), the first held inside the lock at its logo's write: the second waits, then both are
    applied in turn, and the file's digest is the last logo's."""
    folder = tmp_path / "appearance-settings"
    audit = InMemoryAudit()
    one = AppearanceAdmin(installed=INSTALLED, settings_file=AppearanceFile(folder), audit=audit)
    two = AppearanceAdmin(installed=INSTALLED, settings_file=AppearanceFile(folder), audit=audit)
    at_write, go = threading.Event(), threading.Event()
    real = one._file.save_logo

    def held(logo: Any) -> None:
        at_write.set()
        assert go.wait(5.0)
        real(logo)

    one._file.save_logo = held  # type: ignore[method-assign]
    first_logo, second_logo = checked_logo(LOGO, "image/png"), checked_logo(svg(), "image/svg+xml")
    first = asyncio.create_task(one.set_logo("admin-1", first_logo))
    loop = asyncio.get_running_loop()
    deadline = loop.time() + 5.0
    while not at_write.is_set():
        assert loop.time() < deadline
        await asyncio.sleep(0.01)
    second = asyncio.create_task(two.set_logo("command-line:test-operator", second_logo))
    await asyncio.sleep(0.3)
    assert not second.done(), "the second logo change did not wait for the first"
    go.set()
    await asyncio.wait_for(first, 5.0)
    await asyncio.wait_for(second, 5.0)
    told = two.told()
    assert told.logo is not None and told.logo.sha256 == second_logo.sha256
    assert [r["resolved_query"]["previous_sha256"] for r in audit.rows] == [None, first_logo.sha256]
    assert sorted(p.name for p in folder.iterdir() if not p.name.startswith(".")) == [
        "appearance-logo.svg", "appearance.yaml",
    ]  # fmt: skip


async def test_the_themes_keys_are_kept_when_a_logo_is_set(tmp_path: Path) -> None:
    folder = tmp_path / "appearance-settings"
    admin = AppearanceAdmin(installed=INSTALLED, settings_file=AppearanceFile(folder), audit=InMemoryAudit())
    await admin.change("admin-1", ThemesSettings(service_name="Orders", phase="live"))
    await admin.set_logo("admin-1", checked_logo(LOGO, "image/png"))
    assert admin.in_force().service_name == "Orders" and admin.in_force().phase == "live"
    await admin.change("admin-1", ThemesSettings(service_name="Deliveries"))
    assert admin.told().logo is not None, "a Themes change took the logo away"
