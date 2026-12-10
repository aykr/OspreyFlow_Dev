"""Free disk against the projected staging volume — `05_DEPLOYMENT.md` §2.1's second check.

**The projection is a placeholder and is labelled as one.** Nothing in the specification derives a
staging volume from a deployment's own inputs yet: §2.1 says "disk against the projected staging
volume" without saying what projects it. This check compares free space at the configured staging
root against `PreflightContext.projected_staging_bytes`, whose default is a round 20GiB — and the
failure wording names it as an assumption rather than presenting it as a computed requirement.
Raised as a gap in `05_DEPLOYMENT.md` §2.1 rather than quietly invented here.

**Verdicts on the container runtime's own filesystem, not this process's own host — round 10, the
same finding `memory.py`'s own docstring has the full account of.** `harness/render.py`'s own
rendered `compose.yaml` backs `osprey-data`/`osprey-staging` as named volumes (`driver: local`) —
Docker's `local` driver stores a named volume's own data inside the daemon's data root, never at
the literal host path `osprey.yaml`'s `components.storage.*` names (that string is only the
in-container mount point). So free space at the *host* path this check used to measure was never
the figure the staged data would actually run out of. `context.disk_probe()` now reads the
runtime's own filesystem, via a one-shot container's `df` (`context.py`'s own docstring has why,
over `docker system df`/`docker info`); the host path's own free space
(`context.host_disk_probe()`) is still read and still reported, in `detail`, as context only.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from harness.preflight.context import PreflightContext
from harness.preflight.result import CheckResult, failed, passed, skipped, warned

NAME = "disk"

#: OpenSearch's own defaults for how full a disk may be before it acts (R228, item 6; the owner's
#: ruling of 10 December 2026), the settings `cluster.routing.allocation.disk.watermark.flood_stage`
#: and `cluster.routing.allocation.disk.watermark.high`. At the flood stage OpenSearch makes every
#: index on the disk read-only (`index_create_block_exception`, a 403, on the next write: run 3 r2's
#: pack-walkthroughs failed so at the search index stage); at the high one it starts moving shards
#: away. **The deployment does not override them**: `harness/render.py` gives OpenSearch only
#: `discovery.type: single-node` (read on 10 December 2026), so the defaults are what runs. A
#: deployment that sets either one in its own OpenSearch settings must change these two to match.
OPENSEARCH_FLOOD_STAGE = 0.95
OPENSEARCH_HIGH_WATERMARK = 0.90


def _gib(value: int) -> str:
    return f"{value / 1024**3:.1f}GiB"


def _nearest_existing(path: Path) -> Path:
    """Free space is a property of the filesystem, not of a directory that does not exist yet. A
    staging root the deployment has not created is normal at Preflight time, so walk up to the
    nearest parent that does exist rather than failing on a missing directory — that would report a
    disk problem for what is actually a not-yet-created path."""
    candidate = path
    while not candidate.exists() and candidate != candidate.parent:
        candidate = candidate.parent
    return candidate


def check(context: PreflightContext) -> CheckResult:
    staging = Path(context.config.components.storage.staging)
    measured_at = _nearest_existing(staging)
    required = context.projected_staging_bytes

    try:
        total, used, free = context.disk_probe(measured_at)
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        return skipped(
            NAME,
            reason=(
                f"the container runtime's own filesystem could not be read ({error}), so the "
                "staging-volume floor was not checked at all — never a pass on a runtime that "
                "could not be reached"
            ),
        )

    try:
        _host_total, _host_used, host_free = context.host_disk_probe(measured_at)
        host_note = f"this host's own free space at {measured_at}: {_gib(host_free)}"
    except OSError as error:
        host_note = f"host free space could not be read ({error})"

    # **The ingest root is reported, not gated** (owner ruling R6, 27 September 2026). Unlike
    # `osprey-data`/`osprey-staging`, which are named volumes living inside the daemon's own data
    # root (this module's docstring has that finding), the ingest root is a real **bind mount** of
    # a real host path — so its free space is a genuinely different number, and an operator who
    # drops twenty gigabytes of evidence into a full filesystem should be able to see that here.
    #
    # It is deliberately **not** a floor: nothing in `docs/` projects how much evidence a
    # deployment will be given, and inventing a threshold would be the "arithmetic promoted to a
    # requirement" this check's sibling (`memory.py`) explicitly warns against. A missing
    # directory is likewise reported rather than failed — Docker creates a bind-mount source that
    # does not exist, so at Preflight time its absence is normal, and the useful signal is that
    # an analyst would open the Studio to an empty list.
    ingest = context.host_folder(context.config.components.storage.ingest)
    try:
        _i_total, _i_used, ingest_free = context.host_disk_probe(_nearest_existing(ingest))
        ingest_note = (
            f"ingest root (read-only into the Conduit): {ingest} — "
            f"{'exists' if ingest.exists() else 'does not exist yet; Docker will create it empty'}"
            f", {_gib(ingest_free)} free on its filesystem"
        )
    except OSError as error:
        ingest_note = f"ingest root: {ingest} — free space could not be read ({error})"

    detail = (
        f"staging root: {staging}",
        "free space measured at: the container runtime's own filesystem",
        f"free: {_gib(free)}",
        f"projected staging volume: {_gib(required)} (an assumed default, not a derived figure)",
        host_note,
        ingest_note,
    )
    if free >= required:
        return _by_share(total, used, required, detail)

    return failed(
        NAME,
        what_is_wrong=(
            f"the container runtime's own filesystem has {_gib(free)} free and this deployment "
            f"is projected to need {_gib(required)}. Staged Parquet is the layer every migration "
            "and every rebuild replays from, so running it out of space loses the recovery path, "
            "not just the next load."
        ),
        what_to_do=(
            "Free space in the container runtime's own storage (on Docker Desktop: Settings → "
            "Resources → Disk usage, or `docker system prune`), or point components.storage."
            "staging at a larger volume in osprey.yaml and re-render. If the projection itself is "
            "wrong for your data, it is an assumed 20GiB default rather than a figure derived "
            "from your sources — override it deliberately rather than working around it."
        ),
        detail=detail,
    )


def _gb_to_free(used_after: int, total: int, limit: float) -> int:
    """Whole gigabytes (10^9 bytes, rounded up) to take off `used_after` so the share in use is
    below `limit`."""
    over = used_after - int(total * limit)
    return max(1, -(-over // 10**9))


def _by_share(total: int, used: int, projected: int, detail: tuple[str, ...]) -> CheckResult:
    """The share of the disk in use **after the projected growth**, against OpenSearch's watermarks.
    The projection is the only growth the code projects (the staging volume's placeholder); the
    images and the indexes an install adds are not projected anywhere, so they are not guessed here
    (a gap named in `05_DEPLOYMENT.md` §2.1's note above)."""
    if total <= 0:
        return passed(NAME, detail=detail)
    after = used + projected
    share = after / total
    percent = f"{share * 100:.0f}%"
    shown = (*detail, f"share of the disk in use after the projected growth: {percent}")
    if share >= OPENSEARCH_FLOOD_STAGE:
        return failed(
            NAME,
            what_is_wrong=(
                f"the disk would be {percent} full after the build; OpenSearch stops writing at "
                f"{OPENSEARCH_FLOOD_STAGE * 100:.0f}% (its flood stage), and the search index "
                "would fail with a 403 the first time it is written."
            ),
            what_to_do=(
                f"Free about {_gb_to_free(after, total, OPENSEARCH_FLOOD_STAGE)} GB (on Docker "
                "Desktop: Settings → Resources → Disk usage, or `docker system prune`), then run "
                "the install again."
            ),
            detail=shown,
        )
    if share >= OPENSEARCH_HIGH_WATERMARK:
        return warned(
            NAME,
            what_is_wrong=(
                f"the disk would be {percent} full after the build; OpenSearch starts moving "
                f"shards away at {OPENSEARCH_HIGH_WATERMARK * 100:.0f}% and stops writing at "
                f"{OPENSEARCH_FLOOD_STAGE * 100:.0f}%, so the next large load could fail."
            ),
            what_to_do=(
                f"Free about {_gb_to_free(after, total, OPENSEARCH_HIGH_WATERMARK)} GB to stay "
                "clear of the high watermark. The install goes on."
            ),
            detail=shown,
        )
    return passed(NAME, detail=shown)
