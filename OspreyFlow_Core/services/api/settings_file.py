"""The private write the Conduit's own settings files share (`maps.yaml` and `map-keys.yaml`,
ADR-147; `appearance.yaml`, ADR-152 Amendment 6 point 3): atomic, and `600` from the moment the
file exists, so a reader never sees half a file and no other user can read one even for a moment.
Moved here from `services/api/map_admin.py` (slice AD4a1), behaviour unchanged, so that two
owners' modules do not share a private name."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


def write_private(path: Path, text: str, prefix: str) -> None:
    """Atomic, and `600` from the moment it exists (a temporary file renamed over the old)."""
    write_private_bytes(path, text.encode("utf-8"), prefix, ".yaml")


def write_private_bytes(path: Path, data: bytes, prefix: str, suffix: str) -> None:
    """`write_private` for bytes (the appearance's logo, slice AD4a2): the same atomic, private
    write."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=prefix, suffix=suffix)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "wb") as out:
            out.write(data)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
