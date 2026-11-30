"""The appearance file and the logo in a backup set, and back again (`06_DECISIONS.md` ADR-152 Amendment 6
point 3: "backed up and restored as `maps.yaml` is"; Scenario TH, row TH24; slice AD4a2).

The Conduit's volume is a real folder, written by the real `AppearanceAdmin`; the backup's and the
restore's shell commands are run for real (`sh -c`, the container's folder named as that folder),
so the bytes that come back are the bytes the commands carry, a binary PNG included. A fresh
deployment has no appearance file, and its set holds nothing for it.
"""

from __future__ import annotations

import asyncio
import os
import stat
import subprocess
from pathlib import Path

import pytest
from harness import backup, restore
from services.api.appearance_admin import AppearanceAdmin, AppearanceFile
from services.api.appearance_logo import checked_logo

from schemas.appearance import ThemesSettings
from schemas.deployment import AppearanceConfig
from tests.harness.test_gateway_backup import SALT_HERE, _env
from tests.services.api.test_appearance_admin import InMemoryAudit
from tests.services.api.test_appearance_logo import png

IN_CONDUIT = "/run/osprey/appearance-settings"
LOGO = png(120, 40) + bytes(range(256))  # every byte value, after a real PNG's own chunks


def _volume(folder: Path) -> None:
    admin = AppearanceAdmin(
        installed=AppearanceConfig(), settings_file=AppearanceFile(folder), audit=InMemoryAudit()
    )
    asyncio.run(admin.change("admin-1", ThemesSettings(service_name="Order tracking", phase="live")))
    asyncio.run(admin.set_logo("admin-1", checked_logo(LOGO, "image/png")))


def _as_the_conduit(volume: Path, seen: list[str] | None = None):  # type: ignore[no-untyped-def]
    """`_run` as the Conduit's container would run the command: its script, for real, with the
    container's folder being `volume`."""

    def run(command: list[str], *, item: str, input: str | None = None, **_kw: object) -> str:
        script = command[-1]
        if seen is not None:
            seen.append(script)
        here = script.replace(IN_CONDUIT, str(volume))
        done = subprocess.run(["sh", "-c", here], input=input, capture_output=True, text=True, check=False)
        assert done.returncode == 0, done.stderr
        return done.stdout

    return run


def test_the_appearance_file_and_the_logo_come_back_byte_for_byte_from_a_backup(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """TH24 (Amendment 6's test)."""
    source = tmp_path / "source-volume"
    _volume(source)
    held = {p.name: p.read_bytes() for p in source.iterdir() if not p.name.startswith(".")}
    assert sorted(held) == ["appearance-logo.png", "appearance.yaml"]
    compose = _env(tmp_path / "dep", SALT_HERE)
    seen: list[str] = []
    monkeypatch.setattr(backup, "_run", _as_the_conduit(source, seen))
    taken = backup.backup_appearance_files(compose, tmp_path / "set" / "config" / "appearance")
    assert sorted(p.name for p in taken) == sorted(held)
    for path in taken:
        assert path.read_bytes() == held[path.name]
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert all(IN_CONDUIT in s for s in seen) and all(".appearance.lock" not in s for s in seen)

    target = tmp_path / "target-volume"
    target.mkdir()
    (target / "appearance-logo.svg").write_bytes(b"<svg/>")  # a logo of another kind, to go
    old = target / "appearance.yaml"
    old.write_text("phase: alpha\n")
    os.link(old, tmp_path / "a-link-to-the-old-file")
    monkeypatch.setattr(restore, "_run", _as_the_conduit(target))
    restore.restore_appearance_files(compose, taken)
    back = {p.name: p.read_bytes() for p in target.iterdir() if not p.name.startswith(".")}
    assert back == held, "not byte for byte"
    for name in held:
        assert stat.S_IMODE((target / name).stat().st_mode) == 0o600, name
    assert (tmp_path / "a-link-to-the-old-file").read_text() == "phase: alpha\n", "written in place"
    # And it is what the Conduit then serves.
    admin = AppearanceAdmin(installed=AppearanceConfig(), settings_file=AppearanceFile(target),
                            audit=InMemoryAudit())  # fmt: skip
    assert admin.in_force().service_name == "Order tracking"
    assert admin.logo() is not None and admin.logo().data == LOGO  # type: ignore[union-attr]


def test_a_fresh_deployment_backs_up_no_appearance_and_says_so(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    empty = tmp_path / "volume"
    empty.mkdir()
    monkeypatch.setattr(backup, "_run", _as_the_conduit(empty))
    assert backup.backup_appearance_files(_env(tmp_path / "dep", SALT_HERE), tmp_path / "set") == []
    assert not (tmp_path / "set").exists()
    monkeypatch.setattr(backup, "_run", _as_the_conduit(tmp_path / "no-such-folder"))
    assert backup.backup_appearance_files(_env(tmp_path / "dep2", SALT_HERE), tmp_path / "set") == []


def test_the_set_names_the_appearance_as_an_item_and_a_restore_puts_it_back() -> None:
    """The whole set's wiring: the backup takes it, the restore reads the item."""
    source = Path(backup.__file__).read_text()
    assert 'backup_appearance_files(compose_file, target / "config" / "appearance")' in source
    assert 'by_item.get("appearance", [])' in Path(restore.__file__).read_text()


def test_the_cloud_platform_backs_up_the_shared_appearance_folder() -> None:
    from harness.cloud_platform_backups import SHARED_PARTS

    assert {"name": "shared-appearance-settings", "subPath": "appearance-settings"} in SHARED_PARTS
