"""*Admin › Themes*' store (`06_DECISIONS.md` ADR-152 Amendment 6): the appearance settings that
every page of the deployment is drawn with, before sign-in as well as after.

**Where they are kept** (point 3). `osprey.yaml`'s `appearance:` is where a deployment starts. The
first change made in *Admin › Themes* writes the **appearance file** (`appearance.yaml`, in the
Conduit's own `appearance-settings` volume, `600`) with every Themes key, which from then on
replaces `osprey.yaml`'s Themes keys whole: a key the file leaves out takes its default, never
`osprey.yaml`'s. **`brand` and `govuk_identity` are never in the file** and always `osprey.yaml`'s
(point 4): they decide what the running images hold, so they change only with a re-render.

**One change at a time** across replicas and, later, the command line: `_Exclusive`, the lock
*Models* and *Maps* take (`services/api/model_admin.py`, made cancel-safe by slice CO3m), on
`.appearance.lock` beside the file, waiting `LOCK_WAIT_SECONDS` at most; the file is read afresh
under it before each change. A change that waits too long is refused in words (409), with nothing
written. **No cache here**: each read looks at the file's stamp, so a change made through one
replica is read by all at once (the page service caches, for 30 seconds at most, AD4c).

A file that does not validate (restored, or edited by hand) is not served: `osprey.yaml`'s Themes
keys are, and the log says why in words (as *Maps* does).

**Not yet here** (slice AD4a2): the logo, the general audit row of each change, and the command
line (`show`, `reset`). A change made here is not audited until then.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

import yaml
from pydantic import ValidationError

from schemas.appearance import IDENTITY_KEYS, AppearanceTold, ThemesSettings
from schemas.deployment import AppearanceConfig

from .model_admin import ModelsFileBusy, _Exclusive
from .settings_file import write_private

log = logging.getLogger(__name__)

APPEARANCE_FILE = "appearance.yaml"
LOCK_FILE = ".appearance.lock"
DEFAULT_SETTINGS_DIR = "/run/osprey/appearance-settings"
#: How long a change waits for the appearance file's lock, as *Models* waits for its own
#: (`model_admin.LOCK_WAIT_SECONDS`). A holder keeps it only for one read and one write.
LOCK_WAIT_SECONDS = 30.0

BUSY_WORDS = (
    "The appearance is being changed by someone else, so nothing was changed. Try again shortly."
)
#: Amendment 6 point 4, refused in words for either key.
IDENTITY_WORDS = (
    "The brand and the GOV.UK identity are set when the deployment is set up, not here."
)
NOT_AN_OBJECT_WORDS = "The appearance must be sent as the whole set of Themes settings."


class AppearanceRefused(Exception):
    """A change *Themes* will not make, in fixed words that never echo what was sent. `field` names
    the setting refused, when one is."""

    def __init__(self, words: str, *, status: int = 422, field: str | None = None) -> None:
        self.words = words
        self.status = status
        self.field = field
        super().__init__(words)


# --- the file ----------------------------------------------------------------------------------


class AppearanceFile:
    def __init__(self, folder: Path) -> None:
        self.path = folder / APPEARANCE_FILE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] = os.environ) -> AppearanceFile:
        return cls(Path(environ.get("OSPREY_APPEARANCE_SETTINGS_DIR", DEFAULT_SETTINGS_DIR)))

    def stamp(self) -> tuple[int, int, int] | None:
        """What changes when the file is replaced: its inode, size and modification time (a rename
        gives a new inode, so two writes within one clock tick are still told apart)."""
        try:
            held = self.path.stat()
        except FileNotFoundError:
            return None
        return (held.st_ino, held.st_size, held.st_mtime_ns)

    def load(self) -> ThemesSettings | None:
        """The file's Themes keys, or None when there is no file. Raises when it does not
        validate."""
        if not self.path.is_file():
            return None
        raw = yaml.safe_load(self.path.read_text(encoding="utf-8"))
        if raw is None:
            raw = {}
        return ThemesSettings.model_validate(raw)

    def save(self, settings: ThemesSettings) -> None:
        text = yaml.safe_dump(settings.model_dump(mode="json", exclude_none=True), sort_keys=False)
        write_private(self.path, text, ".appearance-")


def load_installed(path: str | Path) -> AppearanceConfig:
    """`osprey.yaml`'s `appearance:`, from the Conduit's own read-only copy (`OSPREY_CONFIG_PATH`,
    `services/api/config.py`)."""
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}
    return AppearanceConfig.model_validate(raw.get("appearance") or {})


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
    """What a change did: the file's Themes keys before it (None when there was no file) and
    after. AD4a2's audit row is made from this."""

    before: ThemesSettings | None
    after: ThemesSettings


class AppearanceAdmin:
    def __init__(self, *, installed: AppearanceConfig, settings_file: AppearanceFile) -> None:
        self._installed = installed
        self._file = settings_file
        self._stamp: tuple[int, int, int] | None = None
        self._held: ThemesSettings | None = None
        self._exclusive = _Exclusive(
            settings_file.path.parent, LOCK_FILE, wait_seconds=LOCK_WAIT_SECONDS
        )
        self._fresh()

    def _fresh(self) -> None:
        stamp = self._file.stamp()
        if stamp is None:
            self._held, self._stamp = None, None
            return
        if stamp == self._stamp:
            return
        try:
            self._held = self._file.load()
        except (ValidationError, ValueError, OSError, yaml.YAMLError) as unreadable:
            # A restored or hand-edited file that does not validate must not take the names away
            # from every page: `osprey.yaml`'s are served, and the log says why (never the
            # file's content).
            log.warning(
                "the appearance file %s cannot be read (%s); serving osprey.yaml's appearance",
                self._file.path,
                type(unreadable).__name__,
            )
            self._held = None
        self._stamp = stamp

    def in_force(self) -> AppearanceConfig:
        """The appearance every page is drawn with: the file's Themes keys, whole, once *Admin ›
        Themes* has changed them (and the file validates), else `osprey.yaml`'s; `brand` and
        `govuk_identity` always `osprey.yaml`'s."""
        self._fresh()
        identity = {key: getattr(self._installed, key) for key in IDENTITY_KEYS}
        if self._held is None:
            return self._installed
        return AppearanceConfig.model_validate({**self._held.model_dump(), **identity})

    def told(self) -> AppearanceTold:
        """`GET /v1/appearance`'s answer: the fixed list, nothing else."""
        held = self.in_force()
        return AppearanceTold(
            brand=held.brand,
            govuk_identity=held.govuk_identity,
            service_name=held.service_name,
            organisation=held.organisation,
            phase=held.phase,
            banner_text=held.banner_text,
        )

    async def change(self, by: str, settings: ThemesSettings) -> AppearanceChange:
        """Replaces the file whole with `settings`, under the lock, the file read afresh first.
        `by` is the person (or, later, the command line) making the change; AD4a2 audits it."""
        del by  # audited from AD4a2 (`appearance_changed`)
        try:
            await self._exclusive.__aenter__()
        except ModelsFileBusy:
            raise AppearanceRefused(BUSY_WORDS, status=409) from None
        try:
            try:
                before = self._file.load()
            except (ValidationError, ValueError, OSError, yaml.YAMLError):
                before = None  # a file that does not validate is replaced, as it is not served
            # Off the loop: a slow disk holds this change alone, never every request.
            await asyncio.to_thread(self._file.save, settings)
            self._fresh()
        finally:
            await self._exclusive.__aexit__()
        return AppearanceChange(before=before, after=settings)
