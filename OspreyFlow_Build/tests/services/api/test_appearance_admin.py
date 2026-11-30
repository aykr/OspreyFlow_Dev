"""*Admin › Themes*' store (`06_DECISIONS.md` ADR-152 Amendment 6 point 3; Scenario TH, rows TH8 to
TH10, slice AD4a1): `appearance.yaml`, `600` from the moment it exists, written by a rename, one change
at a time under the lock it shares with *Models* and *Maps* (`_Exclusive`, fixed by slice CO3m), the
file read afresh under the lock before each change.

The race is driven on purpose, never found by repetition: the first change is held inside the lock,
at its write, by the test; the second is then started and shown not to have read the file while the
first holds it, and to read it as the first left it once let go.
"""

from __future__ import annotations

import asyncio
import fcntl
import os
import stat
import threading
from pathlib import Path
from typing import Any

import pytest
import yaml
from services.api import appearance_admin as appearance_module
from services.api import settings_file
from services.api.appearance_admin import (
    APPEARANCE_FILE,
    BUSY_WORDS,
    AppearanceAdmin,
    AppearanceFile,
    AppearanceRefused,
    load_installed,
    themes_of,
)

from schemas.appearance import ThemesSettings
from schemas.deployment import AppearanceConfig

INSTALLED = AppearanceConfig(service_name="Supplier deliveries", organisation="A UK government department")
FIRST = ThemesSettings(service_name="Orders", phase="alpha")
SECOND = ThemesSettings(service_name="Deliveries", phase="beta", banner_text="Synthetic orders only.")
LOCK_FILE = ".appearance.lock"
PATIENCE = 5.0


class InMemoryAudit:
    """`AuditWriter.record` as the store calls it: each row's arguments kept, and, while `failing`,
    refused as the real writer refuses (`AuditWriteError`)."""

    def __init__(self) -> None:
        self.rows: list[dict[str, Any]] = []
        self.failing = False

    async def record(self, **row: Any) -> None:
        from services.api.audit import AuditWriteError

        if self.failing:
            raise AuditWriteError(f"audit write failed for action {row['action']!r}: planted")
        self.rows.append(row)


def _admin(folder: Path) -> AppearanceAdmin:
    return AppearanceAdmin(
        installed=INSTALLED, settings_file=AppearanceFile(folder), audit=InMemoryAudit()
    )


# --- TH9: the write ----------------------------------------------------------------------------


async def test_the_appearance_file_is_written_atomically_and_600(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """TH9 (Amendment 6's test): the temporary file is already `600` when it is renamed over the old
    one (so the file is never readable by another, even for a moment); the old file is replaced,
    not rewritten (a hard link made to it keeps the old bytes); and a write cut off after its
    temporary file leaves the old file whole and nothing beside it."""
    folder = tmp_path / "appearance-settings"
    admin = _admin(folder)
    renamed: list[tuple[int, str, str]] = []
    real_replace = os.replace

    def watched(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
        renamed.append((stat.S_IMODE(os.stat(src).st_mode), Path(src).name, Path(dst).name))
        real_replace(src, dst)

    monkeypatch.setattr(settings_file.os, "replace", watched)
    await admin.change("admin-1", FIRST)
    path = folder / APPEARANCE_FILE
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert len(renamed) == 1 and renamed[0][0] == 0o600 and renamed[0][2] == APPEARANCE_FILE
    assert renamed[0][1].startswith(".appearance-"), renamed

    old = path.read_bytes()
    os.link(path, tmp_path / "a-link-to-the-old-file")
    await admin.change("admin-1", SECOND)
    assert (tmp_path / "a-link-to-the-old-file").read_bytes() == old, "rewritten in place"
    assert yaml.safe_load(path.read_text()) == SECOND.model_dump(exclude_none=True)

    current = path.read_bytes()

    def cut_off(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
        raise OSError("the disk went away")

    monkeypatch.setattr(settings_file.os, "replace", cut_off)
    with pytest.raises(OSError):
        await admin.change("admin-1", FIRST)
    assert path.read_bytes() == current
    assert sorted(p.name for p in folder.iterdir()) == [LOCK_FILE, APPEARANCE_FILE]
    monkeypatch.setattr(settings_file.os, "replace", real_replace)
    assert admin.in_force().service_name == "Deliveries", "a failed write changed what is in force"


def test_the_maps_file_is_written_by_the_same_shared_write(tmp_path: Path) -> None:
    """`_write_private` moved to `services/api/settings_file.py`, which both import; Maps unchanged."""
    from services.api import map_admin

    assert map_admin.write_private is settings_file.write_private
    assert appearance_module.write_private is settings_file.write_private


# --- TH10: one change at a time ----------------------------------------------------------------


async def test_two_changes_at_once_are_both_applied_one_after_the_other(tmp_path: Path) -> None:
    """TH10 (Amendment 6's test): two replicas (two `AppearanceAdmin` on one folder). The first is
    held inside the lock at its write; the second, started then, has not read the file while the
    first holds it; once the first is let go the second reads the file as the first left it, and
    both are applied in turn."""
    folder = tmp_path / "appearance-settings"
    one, two = _admin(folder), _admin(folder)
    at_write, go = threading.Event(), threading.Event()
    real_save = one._file.save

    def held_save(settings: Any) -> None:
        at_write.set()
        assert go.wait(PATIENCE), "the test never let the first change go"
        real_save(settings)

    one._file.save = held_save  # type: ignore[method-assign]
    reads: list[str] = []
    real_load = two._file.load

    def watched_load() -> Any:
        reads.append("read")
        return real_load()

    two._file.load = watched_load  # type: ignore[method-assign]
    first = asyncio.create_task(one.change("admin-1", FIRST))
    loop = asyncio.get_running_loop()
    deadline = loop.time() + PATIENCE
    while not at_write.is_set():
        assert loop.time() < deadline, "the first change never reached its write"
        await asyncio.sleep(0.01)
    reads.clear()  # what `two` read at its own start is not the race
    second = asyncio.create_task(two.change("admin-2", SECOND))
    await asyncio.sleep(0.3)  # the second has had every chance to read
    assert reads == [], "the second change read the file while the first held the lock"
    assert not second.done()
    go.set()
    made_first = await asyncio.wait_for(first, PATIENCE)
    made_second = await asyncio.wait_for(second, PATIENCE)
    assert made_first.before is None and themes_of(made_first.after) == FIRST
    assert made_second.before is not None and themes_of(made_second.before) == FIRST, (
        "the second did not read the file as the first left it"
    )
    assert themes_of(made_second.after) == SECOND
    assert one.in_force().service_name == two.in_force().service_name == "Deliveries"


class _Holder:
    """Another replica holding the lock: its own open file description on the lock file."""

    def __init__(self, folder: Path) -> None:
        folder.mkdir(parents=True, exist_ok=True)
        self._fd: int | None = os.open(folder / LOCK_FILE, os.O_RDWR | os.O_CREAT, 0o600)
        fcntl.flock(self._fd, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def release(self) -> None:
        if self._fd is not None:
            os.close(self._fd)
            self._fd = None


def test_the_wait_for_the_appearance_lock_is_thirty_seconds(tmp_path: Path) -> None:
    assert appearance_module.LOCK_WAIT_SECONDS == 30.0
    assert _admin(tmp_path)._exclusive.wait_seconds == 30.0


async def test_a_change_that_waits_too_long_is_refused_in_words_and_changes_nothing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(appearance_module, "LOCK_WAIT_SECONDS", 0.2)
    folder = tmp_path / "appearance-settings"
    admin = _admin(folder)
    await admin.change("admin-1", FIRST)
    before = (folder / APPEARANCE_FILE).read_bytes()
    holder = _Holder(folder)
    try:
        with pytest.raises(AppearanceRefused) as refused:
            await asyncio.wait_for(admin.change("admin-2", SECOND), PATIENCE)
    finally:
        holder.release()
    assert (refused.value.words, refused.value.status) == (BUSY_WORDS, 409)
    assert BUSY_WORDS == (
        "The appearance is being changed by someone else, so nothing was changed. Try again shortly."
    )
    assert (folder / APPEARANCE_FILE).read_bytes() == before
    await admin.change("admin-2", SECOND)  # try again shortly: it takes
    assert admin.in_force().service_name == "Deliveries"


async def test_the_lock_is_released_when_the_write_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    folder = tmp_path / "appearance-settings"
    admin = _admin(folder)

    def broken(path: Path, text: str, prefix: str) -> None:
        raise OSError("no space left")

    monkeypatch.setattr(appearance_module, "write_private", broken)
    with pytest.raises(OSError):
        await admin.change("admin-1", FIRST)
    _Holder(folder).release()  # nobody holds it
    monkeypatch.undo()
    await asyncio.wait_for(admin.change("admin-1", FIRST), PATIENCE)


# --- what is in force, and osprey.yaml ------------------------------------------------------------


def test_what_is_in_force_is_osprey_yamls_until_the_file_exists(tmp_path: Path) -> None:
    admin = _admin(tmp_path / "appearance-settings")
    assert admin.in_force() == INSTALLED
    assert not (tmp_path / "appearance-settings").exists(), "a read made the folder or the file"


async def test_a_change_made_by_another_replica_is_seen_at_once(tmp_path: Path) -> None:
    """No cache in the Conduit (the brief's question 4 (a)): each read looks at the file's stamp."""
    folder = tmp_path / "appearance-settings"
    one, two = _admin(folder), _admin(folder)
    assert two.in_force().service_name == "Supplier deliveries"
    await one.change("admin-1", FIRST)
    assert two.in_force().service_name == "Orders"
    await one.change("admin-1", SECOND)
    assert two.in_force().service_name == "Deliveries"


def test_osprey_yamls_appearance_is_read_from_the_conduits_own_copy(tmp_path: Path) -> None:
    path = tmp_path / "osprey.yaml"
    path.write_text(
        "profile: small\nappearance:\n  brand: govuk\n  govuk_identity: true\n"
        "  service_name: Supplier deliveries\n  phase: beta\n",
        encoding="utf-8",
    )
    installed = load_installed(path)
    assert installed.brand == "govuk" and installed.govuk_identity is True
    assert installed.service_name == "Supplier deliveries" and installed.phase == "beta"
    path.write_text("profile: small\n", encoding="utf-8")
    assert load_installed(path) == AppearanceConfig()


def test_the_themes_keys_are_appearance_configs_less_the_brand_and_the_identity() -> None:
    """One model of the Themes keys, shared: `AppearanceConfig`'s fields are the Themes keys plus
    `brand` and `govuk_identity`, and each Themes field is declared once, in `schemas.appearance`."""
    from schemas import appearance

    assert set(AppearanceConfig.model_fields) - set(ThemesSettings.model_fields) == {
        "brand", "govuk_identity",
    }  # fmt: skip
    assert set(ThemesSettings.model_fields) == {
        "service_name", "organisation", "phase", "banner_text",
        # The wider list (slice AD4e; Amendment 6 point 6), written out.
        "header_links", "footer_links", "footer_statement", "sign_in_sentence",
        "accessibility_statement", "privacy_notice", "cookies",
    }  # fmt: skip
    for name, field in ThemesSettings.model_fields.items():
        theirs = AppearanceConfig.model_fields[name]
        assert (field.annotation, field.default, field.metadata) == (
            theirs.annotation, theirs.default, theirs.metadata,
        ), name  # fmt: skip
    assert appearance.THEMES_KEYS == (
        "service_name", "organisation", "phase", "banner_text",
        "header_links", "footer_links", "footer_statement", "sign_in_sentence",
        "accessibility_statement", "privacy_notice", "cookies",
    )  # fmt: skip
