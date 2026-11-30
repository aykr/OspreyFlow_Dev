"""*Admin › Themes*' store (`06_DECISIONS.md` ADR-152 Amendment 6): the appearance settings that
every page of the deployment is drawn with, before sign-in as well as after, and the logo.

**Where they are kept** (point 3). `osprey.yaml`'s `appearance:` is where a deployment starts. The
first change made in *Admin › Themes* (or on the command line), a logo's included, writes the
**appearance file** (`appearance.yaml`, in the Conduit's own `appearance-settings` volume, `600`)
with every Themes key, which from then on replaces `osprey.yaml`'s Themes keys whole: a key the
file leaves out takes its default, never `osprey.yaml`'s. **`brand` and `govuk_identity` are never
in the file** and always `osprey.yaml`'s (point 4): they decide what the running images hold, so
they change only with a re-render. **The logo** (point 5) sits beside the file
(`appearance-logo.png` or `appearance-logo.svg`, `600`), which records its kind and SHA-256 digest,
never its bytes. A logo is served only when its bytes match that digest **and pass the checks
again as they are read** (`services/api/appearance_logo.py`), so a logo put on the volume by any
other way than the checks is never served.

**One change at a time** across replicas and the command line: `_Exclusive`, the lock *Models* and
*Maps* take (`services/api/model_admin.py`, made cancel-safe by slice CO3m), on `.appearance.lock`
beside the file, waiting `LOCK_WAIT_SECONDS` at most; the file is read afresh under it before each
change. A change that waits too long is refused in words (409), with nothing written. **No cache
here**: each read looks at the files' stamps, so a change made through one replica is read by all
at once (the page service caches, for 30 seconds at most, AD4c).

**Every change is audited** (point 9) in the general audit: `appearance_changed`,
`appearance_logo_changed` and `appearance_reset`, with who, the keys changed with their old and new
values, and the logo's digest, never its bytes. The row is written inside the lock, after the files;
a row that cannot be written puts the files back as they were and the change is refused
(`AuditWriteError`, 503), so no change stands without its row.

A file that does not validate (restored, or edited by hand) is not served: `osprey.yaml`'s Themes
keys are, and the log says why in words (as *Maps* does).

**The command line** (point 10), what `ospreyflow appearance` runs inside the Conduit's container:

    python -m services.api.appearance_admin show [--json]   # what is in force, and from where
    python -m services.api.appearance_admin reset --by <who>  # osprey.yaml back in force
    python -m services.api.appearance_admin logo <file> --by <who>
    python -m services.api.appearance_admin logo --remove --by <who>

Every answer in fixed words; exit 0 on success, 1 when refused. A change made here is audited
under `command-line:<who>`.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import json
import logging
import os
import sys
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final, Literal, Protocol

import yaml
from pydantic import ValidationError

from schemas.appearance import (
    IDENTITY_KEYS,
    THEMES_KEYS,
    WIDER_KEYS,
    AppearanceHeld,
    AppearanceTold,
    LogoRecord,
    LogoTold,
    ThemesSettings,
)
from schemas.deployment import AppearanceConfig
from schemas.domain import Principal

from .appearance_logo import CheckedLogo, LogoRefused, checked_logo
from .model_admin import ModelsFileBusy, _Exclusive
from .settings_file import write_private, write_private_bytes

log = logging.getLogger(__name__)

APPEARANCE_FILE = "appearance.yaml"
LOCK_FILE = ".appearance.lock"
LOGO_FILES: dict[Literal["png", "svg"], str] = {
    "png": "appearance-logo.png",
    "svg": "appearance-logo.svg",
}
#: The logo's one address, on the deployment's own origin (point 5).
LOGO_ADDRESS: Final = "/v1/appearance/logo"
DEFAULT_SETTINGS_DIR = "/run/osprey/appearance-settings"
#: How long a change waits for the appearance file's lock, as *Models* waits for its own
#: (`model_admin.LOCK_WAIT_SECONDS`). A holder keeps it only for a read, a write and a row.
LOCK_WAIT_SECONDS = 30.0

BUSY_WORDS = (
    "The appearance is being changed by someone else, so nothing was changed. Try again shortly."
)
#: Amendment 6 point 4, refused in words for either key.
IDENTITY_WORDS = (
    "The brand and the GOV.UK identity are set when the deployment is set up, not here."
)
NOT_AN_OBJECT_WORDS = "The appearance must be sent as the whole set of Themes settings."
NO_LOGO_WORDS = "There is no logo to remove."
#: The prefix of a command-line change's principal in the audit (the brief's question 5 (a)).
COMMAND_LINE = "command-line:"


class AppearanceRefused(Exception):
    """A change *Themes* will not make, in fixed words that never echo what was sent. `field` names
    the setting refused, when one is."""

    def __init__(self, words: str, *, status: int = 422, field: str | None = None) -> None:
        self.words = words
        self.status = status
        self.field = field
        super().__init__(words)


class AppearanceAudit(Protocol):
    """The general audit's writer (`services/api/audit.AuditWriter.record`), which raises
    `AuditWriteError` when the row cannot be written."""

    async def record(
        self,
        *,
        principal: Principal,
        action: str,
        resolved_query: dict[str, Any],
        result_cardinality: int,
    ) -> None: ...


# --- the files ---------------------------------------------------------------------------------


class AppearanceFile:
    """The appearance file and the logo beside it, in one folder."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.path = folder / APPEARANCE_FILE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] = os.environ) -> AppearanceFile:
        return cls(Path(environ.get("OSPREY_APPEARANCE_SETTINGS_DIR", DEFAULT_SETTINGS_DIR)))

    def _names(self) -> list[str]:
        return [APPEARANCE_FILE, *LOGO_FILES.values()]

    def stamp(self) -> tuple[tuple[int, int, int] | None, ...]:
        """What changes when any of the files is replaced or removed: each one's inode, size and
        modification time (a rename gives a new inode, so two writes within one clock tick are
        still told apart)."""
        stamps: list[tuple[int, int, int] | None] = []
        for name in self._names():
            try:
                held = (self.folder / name).stat()
            except FileNotFoundError:
                stamps.append(None)
                continue
            stamps.append((held.st_ino, held.st_size, held.st_mtime_ns))
        return tuple(stamps)

    def exists(self) -> bool:
        return self.path.is_file()

    def load(self) -> AppearanceHeld | None:
        """The file, or None when there is none. Raises when it does not validate."""
        if not self.path.is_file():
            return None
        raw = yaml.safe_load(self.path.read_text(encoding="utf-8"))
        return AppearanceHeld.model_validate({} if raw is None else raw)

    def save(self, held: AppearanceHeld) -> None:
        text = yaml.safe_dump(held.model_dump(mode="json", exclude_none=True), sort_keys=False)
        write_private(self.path, text, ".appearance-")

    def read_logo(self, kind: Literal["png", "svg"]) -> bytes | None:
        try:
            return (self.folder / LOGO_FILES[kind]).read_bytes()
        except FileNotFoundError:
            return None

    def save_logo(self, logo: CheckedLogo) -> None:
        """The checked bytes, by the same private write; the logo of the other kind removed."""
        write_private_bytes(
            self.folder / LOGO_FILES[logo.kind], logo.data, ".appearance-logo-", f".{logo.kind}"
        )
        for kind, name in LOGO_FILES.items():
            if kind != logo.kind:
                (self.folder / name).unlink(missing_ok=True)

    def remove_logos(self) -> None:
        for name in LOGO_FILES.values():
            (self.folder / name).unlink(missing_ok=True)

    def remove_all(self) -> None:
        self.remove_logos()
        self.path.unlink(missing_ok=True)

    def snapshot(self) -> dict[str, bytes | None]:
        """Every file's bytes now (None for one absent), to put back if a change cannot stand."""
        held: dict[str, bytes | None] = {}
        for name in self._names():
            try:
                held[name] = (self.folder / name).read_bytes()
            except FileNotFoundError:
                held[name] = None
        return held

    def put_back(self, snapshot: Mapping[str, bytes | None]) -> None:
        for name, data in snapshot.items():
            path = self.folder / name
            if data is None:
                path.unlink(missing_ok=True)
            else:
                write_private_bytes(path, data, ".appearance-back-", path.suffix)

    def changed_on(self) -> str | None:
        """The day (UTC) the file was last written, for the operator's sentence."""
        try:
            moment = self.path.stat().st_mtime
        except FileNotFoundError:
            return None
        return datetime.fromtimestamp(moment, tz=UTC).date().isoformat()


def load_installed(path: str | Path) -> AppearanceConfig:
    """`osprey.yaml`'s `appearance:`, from the Conduit's own read-only copy (`OSPREY_CONFIG_PATH`,
    `services/api/config.py`)."""
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}
    return AppearanceConfig.model_validate(raw.get("appearance") or {})


def themes_of(appearance: AppearanceConfig | AppearanceHeld) -> ThemesSettings:
    return ThemesSettings.model_validate({key: getattr(appearance, key) for key in THEMES_KEYS})


# --- a change's body ------------------------------------------------------------------------------


def _words_for(error: Mapping[str, object]) -> tuple[str, str]:
    """One validation error as its field and fixed words, never the value sent."""
    where = error.get("loc") or ()
    field = str(where[0]) if isinstance(where, tuple) and where else "the appearance"
    kind = error.get("type")
    if kind == "extra_forbidden":
        return field, f"{field} is not a Themes setting."
    if kind == "literal_error" and field == "phase":
        return field, "the phase must be alpha, beta, live or none"
    if kind == "string_too_short":
        return field, f"{field} must be at least 1 character"
    if kind == "string_type":
        return field, f"{field} must be text"
    if kind == "value_error":
        context = error.get("ctx")
        cause = context.get("error") if isinstance(context, Mapping) else None
        if cause is not None:
            return field, str(cause)
    return field, f"{field} is not a valid setting"


def themes_body(raw: bytes) -> ThemesSettings:
    """A `PUT`'s body, read here rather than by FastAPI, whose 422 carries the input back. The whole
    Themes set (Amendment 6 point 3); `brand` and `govuk_identity` refused in their own words
    first, before anything else is judged."""
    try:
        sent = json.loads(raw)
    except ValueError:
        raise AppearanceRefused(NOT_AN_OBJECT_WORDS) from None
    if not isinstance(sent, dict):
        raise AppearanceRefused(NOT_AN_OBJECT_WORDS)
    for key in IDENTITY_KEYS:
        if key in sent:
            raise AppearanceRefused(IDENTITY_WORDS, field=key)
    try:
        return ThemesSettings.model_validate(sent)
    except ValidationError as invalid:
        field, words = _words_for(invalid.errors(include_url=False, include_input=False)[0])
        raise AppearanceRefused(words, field=field) from None


# --- the service -------------------------------------------------------------------------------


@dataclass(frozen=True)
class AppearanceChange:
    """What a change did: the file before it (None when there was none) and after."""

    before: AppearanceHeld | None
    after: AppearanceHeld


def _principal(by: Principal | str) -> Principal:
    """A route's principal as it is; a name (the command line's, a test's) as a principal that
    reads nothing, for the audit row alone."""
    if isinstance(by, Principal):
        return by
    return Principal(id=by, clearance="", org_unit="", datasets=[])


def _changed(old: ThemesSettings, new: ThemesSettings) -> dict[str, dict[str, object]]:
    """Each key whose value changed, with both values; nothing for one that did not."""
    # As JSON: a link list is models in memory, and the audit row is written as JSON (slice AD4e).
    before, after = old.model_dump(mode="json"), new.model_dump(mode="json")
    return {
        key: {"old": before[key], "new": after[key]}
        for key in THEMES_KEYS
        if before[key] != after[key]
    }


class AppearanceAdmin:
    def __init__(
        self,
        *,
        installed: AppearanceConfig,
        settings_file: AppearanceFile,
        audit: AppearanceAudit,
    ) -> None:
        self._installed = installed
        self._file = settings_file
        self._audit = audit
        self._stamp: tuple[tuple[int, int, int] | None, ...] | None = None
        self._held: AppearanceHeld | None = None
        self._logo: CheckedLogo | None = None
        self._exclusive = _Exclusive(
            settings_file.folder, LOCK_FILE, wait_seconds=LOCK_WAIT_SECONDS
        )
        self._fresh()

    # --- reading --------------------------------------------------------------------------

    def _fresh(self) -> None:
        stamp = self._file.stamp()
        if stamp == self._stamp and self._stamp is not None:
            return
        self._held, self._logo = self._read()
        self._stamp = stamp

    def _read(self) -> tuple[AppearanceHeld | None, CheckedLogo | None]:
        try:
            held = self._file.load()
        except (ValidationError, ValueError, OSError, yaml.YAMLError) as unreadable:
            # A restored or hand-edited file that does not validate must not take the names away
            # from every page: `osprey.yaml`'s are served, and the log says why (never the
            # file's content).
            log.warning(
                "the appearance file %s cannot be read (%s); serving osprey.yaml's appearance",
                self._file.path,
                type(unreadable).__name__,
            )
            return None, None
        if held is None or held.logo is None:
            return held, None
        return held, self._checked_logo(held.logo)

    def _checked_logo(self, record: LogoRecord) -> CheckedLogo | None:
        """The logo the file records, only if its bytes are there, match the digest, and pass the
        checks again."""
        data = self._file.read_logo(record.kind)
        if data is None:
            log.warning("the appearance file records a logo that is not there; none is served")
            return None
        try:
            logo = checked_logo(data, "image/png" if record.kind == "png" else "image/svg+xml")
        except LogoRefused as refused:
            log.warning("the logo on the volume is refused (%s); none is served", refused.words)
            return None
        if logo.sha256 != record.sha256:
            log.warning("the logo on the volume is not the one the file records; none is served")
            return None
        return logo

    def in_force(self) -> AppearanceConfig:
        """The appearance every page is drawn with: the file's Themes keys, whole, once *Admin ›
        Themes* has changed them (and the file validates), else `osprey.yaml`'s; `brand` and
        `govuk_identity` always `osprey.yaml`'s."""
        self._fresh()
        if self._held is None:
            return self._installed
        identity = {key: getattr(self._installed, key) for key in IDENTITY_KEYS}
        return AppearanceConfig.model_validate({**themes_of(self._held).model_dump(), **identity})

    def logo(self) -> CheckedLogo | None:
        self._fresh()
        return self._logo

    def told(self) -> AppearanceTold:
        """`GET /v1/appearance`'s answer: the fixed list, nothing else."""
        held = self.in_force()
        logo = self.logo()
        return AppearanceTold(
            brand=held.brand,
            govuk_identity=held.govuk_identity,
            service_name=held.service_name,
            organisation=held.organisation,
            phase=held.phase,
            banner_text=held.banner_text,
            **{key: getattr(held, key) for key in WIDER_KEYS},
            logo=LogoTold(address=LOGO_ADDRESS, sha256=logo.sha256) if logo is not None else None,
        )

    def shown(self) -> dict[str, Any]:
        """`show --json`: what is in force, and from where, for the operator's command."""
        in_force = self.in_force()
        logo = self.logo()
        from_file = self._held is not None
        return {
            "in_force_from": "Admin › Themes" if from_file else "osprey.yaml",
            "changed_on": self._file.changed_on() if from_file else None,
            "themes": themes_of(in_force).model_dump(mode="json"),
            "brand": in_force.brand,
            "govuk_identity": in_force.govuk_identity,
            "logo": {"kind": logo.kind, "sha256": logo.sha256} if logo is not None else None,
        }

    # --- changing -------------------------------------------------------------------------

    @contextlib.asynccontextmanager
    async def _held_lock(self) -> AsyncIterator[None]:
        try:
            await self._exclusive.__aenter__()
        except ModelsFileBusy:
            raise AppearanceRefused(BUSY_WORDS, status=409) from None
        try:
            yield
        finally:
            await self._exclusive.__aexit__()

    def _read_under_lock(self) -> AppearanceHeld | None:
        try:
            return self._file.load()
        except (ValidationError, ValueError, OSError, yaml.YAMLError):
            return None  # a file that does not validate is replaced, as it is not served

    async def _audit_row(
        self,
        snapshot: Mapping[str, bytes | None],
        by: Principal | str,
        action: str,
        resolved_query: dict[str, Any],
    ) -> None:
        """The row, after the files; if it cannot be written the files are put back as they were,
        and the failure goes on (a route answers 503)."""
        try:
            await self._audit.record(
                principal=_principal(by),
                action=action,
                resolved_query=resolved_query,
                result_cardinality=1,
            )
        except BaseException:
            await asyncio.to_thread(self._file.put_back, snapshot)
            self._fresh()
            raise

    async def _write(self, work: Callable[[], None]) -> None:
        # Off the loop: a slow disk holds this change alone, never every request.
        await asyncio.to_thread(work)

    async def change(self, by: Principal | str, settings: ThemesSettings) -> AppearanceChange:
        """Replaces the Themes keys whole with `settings`, under the lock, the file read afresh
        first; the logo kept. Audited `appearance_changed`."""
        async with self._held_lock():
            snapshot = await asyncio.to_thread(self._file.snapshot)
            before = self._read_under_lock()
            old = themes_of(before) if before is not None else themes_of(self._installed)
            after = AppearanceHeld.model_validate(
                {**settings.model_dump(), "logo": before.logo if before is not None else None}
            )
            await self._write(lambda: self._file.save(after))
            await self._audit_row(
                snapshot, by, "appearance_changed", {"changed": _changed(old, settings)}
            )
            self._fresh()
        return AppearanceChange(before=before, after=after)

    async def set_logo(self, by: Principal | str, logo: CheckedLogo) -> AppearanceChange:
        """The checked logo put in place, its kind and digest recorded in the file; the first
        change writes every Themes key as in force. Audited `appearance_logo_changed`."""
        async with self._held_lock():
            snapshot = await asyncio.to_thread(self._file.snapshot)
            before = self._read_under_lock()
            themes = themes_of(before) if before is not None else themes_of(self._installed)
            after = AppearanceHeld.model_validate(
                {**themes.model_dump(), "logo": {"kind": logo.kind, "sha256": logo.sha256}}
            )

            def write() -> None:
                self._file.save_logo(logo)
                self._file.save(after)

            await self._write(write)
            previous = before.logo.sha256 if before is not None and before.logo else None
            await self._audit_row(
                snapshot, by, "appearance_logo_changed",
                {"kind": logo.kind, "sha256": logo.sha256, "previous_sha256": previous},
            )  # fmt: skip
            self._fresh()
        return AppearanceChange(before=before, after=after)

    async def remove_logo(self, by: Principal | str) -> AppearanceChange:
        """The logo removed; refused in words (404) when there is none. Audited
        `appearance_logo_changed` with no kind."""
        async with self._held_lock():
            snapshot = await asyncio.to_thread(self._file.snapshot)
            before = self._read_under_lock()
            if before is None or before.logo is None:
                raise AppearanceRefused(NO_LOGO_WORDS, status=404)
            after = before.model_copy(update={"logo": None})

            def write() -> None:
                self._file.save(after)
                self._file.remove_logos()

            await self._write(write)
            await self._audit_row(
                snapshot, by, "appearance_logo_changed",
                {"kind": None, "sha256": None, "previous_sha256": before.logo.sha256},
            )  # fmt: skip
            self._fresh()
        return AppearanceChange(before=before, after=after)

    async def reset(self, by: Principal | str) -> bool:
        """The file and the logo removed, so `osprey.yaml` is in force again; False, with nothing
        written, when there is nothing to reset. Audited `appearance_reset`."""
        async with self._held_lock():
            snapshot = await asyncio.to_thread(self._file.snapshot)
            if all(data is None for data in snapshot.values()):
                return False
            before = self._read_under_lock()
            await self._write(self._file.remove_all)
            await self._audit_row(
                snapshot, by, "appearance_reset",
                {
                    "previous": themes_of(before).model_dump(mode="json") if before else None,
                    "previous_logo_sha256": before.logo.sha256 if before and before.logo else None,
                },
            )  # fmt: skip
            self._fresh()
        return True


# --- the command line ----------------------------------------------------------------------------


def command_parser() -> argparse.ArgumentParser:
    """Every caller's argv meets this (`ospreyflow appearance`), so a test standing in for the
    container parses with it and refuses what it refuses."""
    parser = argparse.ArgumentParser(prog="python -m services.api.appearance_admin")
    sub = parser.add_subparsers(dest="verb", required=True)
    sub.add_parser("show").add_argument("--json", action="store_true")
    sub.add_parser("reset").add_argument("--by", required=True)
    logo = sub.add_parser("logo")
    logo.add_argument("file", nargs="?", type=Path)
    logo.add_argument("--remove", action="store_true")
    logo.add_argument("--by", required=True)
    return parser


def show_lines(shown: Mapping[str, Any]) -> list[str]:
    if shown["in_force_from"] == "osprey.yaml":
        lines = ["osprey.yaml's appearance is in force."]
    else:
        lines = [f"Admin › Themes changed the appearance on {shown['changed_on']}."]
    for key, value in shown["themes"].items():
        lines.append(f"{key}: {value if value is not None else '(none)'}")
    lines.append(f"brand: {shown['brand']} (set when the deployment is set up)")
    lines.append(
        f"GOV.UK identity: {'on' if shown['govuk_identity'] else 'off'} "
        "(set when the deployment is set up)"
    )
    logo = shown["logo"]
    lines.append(f"logo: {logo['kind'].upper()} {logo['sha256']}" if logo else "logo: none")
    return lines


def _logo_from(path: Path) -> CheckedLogo:
    kinds = {".png": "image/png", ".svg": "image/svg+xml"}
    if not path.is_file():
        raise AppearanceRefused(f"There is no file at {path}.")
    data = path.read_bytes()
    try:
        return checked_logo(data, kinds.get(path.suffix.lower()))
    except LogoRefused as refused:
        raise AppearanceRefused(refused.words) from None


async def run(admin: AppearanceAdmin, argv: Sequence[str]) -> int:
    """The command line's verbs, on an admin made as the Conduit makes it (`open_admin`)."""
    from .audit import AuditWriteError

    args = command_parser().parse_args(list(argv))
    try:
        if args.verb == "show":
            shown = admin.shown()
            print(json.dumps(shown) if args.json else "\n".join(show_lines(shown)))
            return 0
        who = f"{COMMAND_LINE}{args.by}"
        if args.verb == "reset":
            if await admin.reset(who):
                print("osprey.yaml's appearance is in force again.")
            else:
                print("There is nothing to reset: osprey.yaml's appearance is in force.")
            return 0
        if args.verb == "logo":
            if args.remove == (args.file is not None):
                print("Name a logo file, or --remove, not both.", file=sys.stderr)
                return 1
            if args.remove:
                await admin.remove_logo(who)
                print("The logo is removed.")
                return 0
            logo = _logo_from(args.file)
            await admin.set_logo(who, logo)
            print(f"The logo is in place: {logo.kind.upper()}, SHA-256 {logo.sha256}.")
            return 0
    except AppearanceRefused as refused:
        print(refused.words, file=sys.stderr)
        return 1
    except AuditWriteError:
        print("The audit could not be written, so nothing was changed.", file=sys.stderr)
        return 1
    return 1


async def open_admin(
    environ: Mapping[str, str] = os.environ,
) -> tuple[AppearanceAdmin, Callable[[], Awaitable[None]]]:
    """The admin as the Conduit makes it, for the command line: `osprey.yaml`'s appearance, the
    appearance file, the general audit."""
    from .audit import AuditWriter
    from .config import PostgresConfig

    installed = load_installed(environ.get("OSPREY_CONFIG_PATH", "/app/osprey.yaml"))
    audit = await AuditWriter.connect(PostgresConfig.from_env().dsn)
    admin = AppearanceAdmin(
        installed=installed, settings_file=AppearanceFile.from_env(environ), audit=audit
    )
    return admin, audit.close


async def _main(argv: Sequence[str]) -> int:
    command_parser().parse_args(list(argv))  # refused before anything is opened
    admin, close = await open_admin()
    try:
        return await run(admin, argv)
    finally:
        await close()


if __name__ == "__main__":
    sys.exit(asyncio.run(_main(sys.argv[1:])))
