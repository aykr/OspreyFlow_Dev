"""Site geospatial calibration metadata — `spec/00_ARCHITECTURE.md` §1.2
"Geospatial reference data as entities" (site plans row),
`spec/02_GLASS_FRONTEND.md` §3.5, `08_ACCEPTANCE_SCENARIOS.md` A1.

A `Site` is investigation-scoped analyst data — an uploaded image, the
four control points that calibrate it, and a grid definition — not
deployment config. It is a different concern from `MapProvider(kind=image)`
(`packages/schemas/mapconfig.py`), which is an ops-provisioned, already-
georeferenced image registered in `osprey.yaml` ahead of time
(`spec/00_ARCHITECTURE.md` §1.2's `site-4471` example); this checkpoint
does not touch the provider registry at all. Persisted the same way
`services/api/investigations.py` persists investigation metadata:
Postgres, idempotent bootstrap SQL, no migration framework — small,
relational, control-plane data, not graph/analytics content.

**A site carries a marking (ADR-010 Amendment 2).** One classification of the handling scheme,
given at upload and never changed. `SiteStore.get_authorized`, which every site route reads
through, asks it in its own `WHERE` beside the owning unit (`CLAUDE.md` rule 3), so a reader
below it is answered as for a site that does not exist.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import asyncpg
from pydantic import BaseModel, Field, model_validator

from conduit_common.identity import new_id
from ontology.handling import HandlingScheme, load_uk_le_scheme
from schemas.domain import Principal

#: What the shipped site-grid recipe (`recipes/site_grid.yaml`) marks its cells, and so what a
#: site stored before the marking is read as. `test_sites_routes.py` holds it to the recipe.
SITE_GRID_MARKING = "OFFICIAL"

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS sites (
    id TEXT PRIMARY KEY,
    investigation_id TEXT NOT NULL,
    owning_unit TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    created_by TEXT NOT NULL,
    label TEXT NOT NULL,
    image_object_key TEXT NOT NULL,
    image_width_px INTEGER NOT NULL,
    image_height_px INTEGER NOT NULL,
    control_points TEXT,
    grid_rows INTEGER,
    grid_cols INTEGER
);
ALTER TABLE sites ADD COLUMN IF NOT EXISTS marking TEXT;
-- Admin › Maps (WP part A, M2): a removed plan leaves every read; its file is kept 30 days, then
-- purged with its row (`purge_removed`).
ALTER TABLE sites ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;
ALTER TABLE sites ADD COLUMN IF NOT EXISTS removed_by TEXT;
-- C-0137b (ADR-010 Amendment 3 decision 7): a PDF plan of more than one page, sent with no page, is
-- held until its page is chosen; its pages and their titles, as JSON, until then, and NULL after.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS plan_pages TEXT;
-- The race re-check's S1 and S2: the choice of the page claimed (its id and when), so a claim never
-- finished is taken again after a minute; kept after the draw until the held PDF is deleted, so the
-- purge takes one whose delete failed.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS claim_id TEXT;
ALTER TABLE sites ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
"""

#: The race re-check's S1: a claim on a held plan's page older than this was never finished (its
#: process died), and the next choice takes it.
STALE_CLAIM = timedelta(minutes=1)

#: How long a removed site plan's file is kept before the purge takes it (the prototype's words).
KEEP_REMOVED_DAYS = 30


class ControlPointRecord(BaseModel):
    """One correspondence — the persisted shape of
    `packages/geo/bilinear.ControlPoint`. `px`/`py` are image-pixel
    coordinates (top-left origin); `lon`/`lat` are WGS84."""

    px: float
    py: float
    lon: float = Field(ge=-180, le=180)
    lat: float = Field(ge=-90, le=90)


#: Exactly 4, in TL/TR/BR/BL winding order (`packages/geo/bilinear.py`).
ControlPointQuad = tuple[
    ControlPointRecord, ControlPointRecord, ControlPointRecord, ControlPointRecord
]


class PlanPageRecord(BaseModel):
    """One page of a held PDF plan (C-0137b): its number, from 1, and its title, if it has one."""

    page: int
    title: str | None = None


class Site(BaseModel):
    id: str
    investigation_id: str
    owning_unit: str
    created_at: datetime
    created_by: str
    label: str
    image_object_key: str
    image_width_px: int
    image_height_px: int
    control_points: ControlPointQuad | None = None
    grid_rows: int | None = None
    grid_cols: int | None = None
    #: ADR-010 Amendment 2. `None` only for a site stored before the marking: it is read as
    #: `unmarked_reads_as` says, and nothing is written into it.
    marking: str | None = None
    #: C-0137b (ADR-010 Amendment 3 decision 7): the held PDF's pages while its page is to choose;
    #: `None` once the plan is drawn (and for every plan that never waited). Until then the site has
    #: no image, and its image, control points and grid are refused (`plan_page_not_chosen`).
    plan_pages: list[PlanPageRecord] | None = None

    @model_validator(mode="after")
    def _grid_needs_control_points(self) -> Site:
        if (self.grid_rows, self.grid_cols) != (None, None) and self.control_points is None:
            raise ValueError("a grid cannot be set before the site has 4 control points")
        return self


class SiteCreated(Site):
    """The created site, and how step 2 placed it (ADR-010 Amendment 3 decision 4): placed from the
    file's own coordinates, or, for a PDF or a TIFF that could not be, why, in words for step 3. A
    PNG or JPEG is not looked at for coordinates, so says nothing of it."""

    placed_from_file: bool = False
    not_placed_why: str | None = None


class SiteSummary(BaseModel):
    """One line of `GET .../sites` (security batch S7): what the sites list shows, and nothing
    else: not the image's object key, its control points or who made it."""

    id: str
    label: str
    #: The site's own marking, or what a site stored before the marking reads as.
    marking: str
    calibrated: bool
    grid_drawn: bool
    #: C-0137b: its plan's page is still to choose (step 2 of Add a site, its list).
    page_to_choose: bool = False


def summary(site: Site, scheme: HandlingScheme) -> SiteSummary:
    return SiteSummary(
        id=site.id,
        label=site.label,
        marking=site.marking if site.marking is not None else unmarked_reads_as(scheme),
        calibrated=site.control_points is not None,
        grid_drawn=site.grid_rows is not None,
        page_to_choose=site.plan_pages is not None,
    )


class SiteNotFoundError(Exception):
    """Also raised — deliberately, not a 403 — when the site exists but
    `principal.org_unit` does not match `owning_unit`, or its marking is above
    the principal's clearance (ADR-010 Amendment 2): the same
    existence-leak discipline `InvestigationNotFoundError`
    (`services/api/investigations.py`) already applies."""


class PlanPageChosenError(Exception):
    """C-0137b: the plan's page was already chosen (or the site never waited for one)."""


class SiteMarkingRefused(Exception):
    """A marking an upload may not give a site, refused in words before the image or the record
    is stored (ADR-010 Amendment 2 decision 2)."""

    def __init__(self, code: str, message: str, *, status: int = 409) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def unmarked_reads_as(scheme: HandlingScheme) -> str:
    """What a site stored with no marking is read as (decision 7): the shipped recipe's own, or
    the scheme's highest where the scheme does not define that word."""
    if SITE_GRID_MARKING in scheme.classification:
        return SITE_GRID_MARKING
    return scheme.classification[-1]


def cell_marking(site: Site, recipe_marking: str, scheme: HandlingScheme) -> str:
    """What a site's grid cells and polygons are marked (decision 5): the higher of the site's
    marking and the recipe's own; where the scheme does not define the recipe's word, the
    site's."""
    own = site.marking if site.marking is not None else unmarked_reads_as(scheme)
    if recipe_marking not in scheme.classification:
        return own
    return max((own, recipe_marking), key=scheme.classification.index)


def _row_to_site(row: asyncpg.Record) -> Site:
    data = dict(row)
    # The removal's own columns (M2) are the store's: a removed plan is never read as a site.
    data.pop("removed_at", None)
    data.pop("removed_by", None)
    # The claim's own columns (C-0137b) are the store's, never the site's.
    data.pop("claim_id", None)
    data.pop("claimed_at", None)
    pages_raw = data.pop("plan_pages", None)
    data["plan_pages"] = (
        [PlanPageRecord(**p) for p in json.loads(pages_raw)] if pages_raw is not None else None
    )
    control_points_raw = data.pop("control_points")
    control_points = (
        tuple(ControlPointRecord(**cp) for cp in json.loads(control_points_raw))
        if control_points_raw is not None
        else None
    )
    return Site(control_points=control_points, **data)  # type: ignore[arg-type]


class SiteStore:
    def __init__(self, pool: asyncpg.Pool, scheme: HandlingScheme | None = None) -> None:
        """`scheme` is what a reader's clearance is judged by; the Conduit passes its own. With
        none given it is the UK scheme, the one the Conduit loads (`DeploymentCeiling.from_env`'s
        rule). A scheme that is not the deployment's knows none of its clearances, so reads no
        site."""
        self._pool = pool
        self._scheme = scheme or load_uk_le_scheme()

    @classmethod
    async def connect(cls, dsn: str, scheme: HandlingScheme | None = None) -> SiteStore:
        # `min_size`/`max_size` — `hotlists.py::HotlistStore.connect`'s own comment has the full
        # Stage 6c connection-ceiling reasoning.
        pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5)
        async with pool.acquire() as conn:
            await conn.execute(_BOOTSTRAP_SQL)
        return cls(pool, scheme)

    async def close(self) -> None:
        await self._pool.close()

    async def create(
        self,
        principal: Principal,
        *,
        investigation_id: str,
        label: str,
        image_object_key: str,
        image_width_px: int,
        image_height_px: int,
        marking: str,
        site_id: str | None = None,
        plan_pages: list[PlanPageRecord] | None = None,
    ) -> Site:
        """`site_id` is normally left to mint itself, exactly like
        `InvestigationStore.create`'s `id`. The one exception is the
        `POST .../sites` route (`app.py`), which needs the id *before* this
        call to name the uploaded image's object key
        (`services/api/site_images.py`'s `object_key_for`) — minting it
        there and passing it through keeps that one id, rather than this
        store silently generating a second one nothing would ever use.

        `marking` is the caller's to have judged (the route's `refuse_site_marking`); nothing
        here or later changes it."""
        site = Site(
            id=site_id or new_id(),
            investigation_id=investigation_id,
            owning_unit=principal.org_unit,
            created_at=datetime.now(UTC),
            created_by=principal.id,
            label=label,
            image_object_key=image_object_key,
            image_width_px=image_width_px,
            image_height_px=image_height_px,
            marking=marking,
            plan_pages=plan_pages,
        )
        pages = json.dumps([p.model_dump() for p in plan_pages]) if plan_pages is not None else None
        async with self._pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO sites (id, investigation_id, owning_unit, created_at, "
                "created_by, label, image_object_key, image_width_px, image_height_px, marking, "
                "plan_pages) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
                site.id,
                site.investigation_id,
                site.owning_unit,
                site.created_at,
                site.created_by,
                site.label,
                site.image_object_key,
                site.image_width_px,
                site.image_height_px,
                site.marking,
                pages,
            )
        return site

    async def claim_plan_page(self, site_id: str, principal: Principal) -> str:
        """C-0137b, the page list's review M1 and its re-check's S1: the right to choose the held
        plan's page, claimed before anything is drawn or written. Read as the reader first
        (`get_authorized`, its own WHERE); then one `UPDATE … WHERE plan_pages IS NOT NULL` that
        takes the claim when none is held, or when the one held is older than `STALE_CLAIM` (a
        choice whose process died). Of two choices made at once exactly one claims it and the
        other is told it is chosen (`PlanPageChosenError`), having written nothing. The pages stay
        until the page is drawn, so the site lists them meanwhile. Answers the claim's id."""
        await self.get_authorized(site_id, principal)
        claim = new_id()
        now = datetime.now(UTC)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "UPDATE sites SET claim_id = $1, claimed_at = $2 WHERE id = $3 "
                "AND plan_pages IS NOT NULL AND removed_at IS NULL "
                "AND (claimed_at IS NULL OR claimed_at < $4) RETURNING id",
                claim,
                now,
                site_id,
                now - STALE_CLAIM,
            )
        if row is None:
            raise PlanPageChosenError(site_id)
        return claim

    async def release_claim(self, site_id: str, claim: str) -> None:
        """A claim whose draw failed (a page the PDF lacks, a read or write that failed) is given
        back, so the page can be chosen again; only while it is still this claim's."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE sites SET claim_id = NULL, claimed_at = NULL WHERE id = $1 "
                "AND claim_id = $2 AND plan_pages IS NOT NULL",
                site_id,
                claim,
            )

    async def finish_plan(
        self,
        site_id: str,
        principal: Principal,
        claim: str,
        *,
        image_object_key: str,
        width: int,
        height: int,
    ) -> Site:
        """The claimed page drawn: the image the claim's holder wrote (under its own key), its size,
        and the pages cleared, only while the claim is still this one's. A holder slower than
        `STALE_CLAIM`, whose claim was taken, is told it is chosen (`PlanPageChosenError`), and its
        image is not the site's. The claim's id stays until the held PDF is deleted
        (`held_plan_deleted`), so the purge can take a held PDF whose delete failed."""
        await self.get_authorized(site_id, principal)
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "UPDATE sites SET image_object_key = $1, image_width_px = $2, "
                "image_height_px = $3, plan_pages = NULL WHERE id = $4 AND claim_id = $5 "
                "AND plan_pages IS NOT NULL RETURNING id",
                image_object_key,
                width,
                height,
                site_id,
                claim,
            )
        if row is None:
            raise PlanPageChosenError(site_id)
        return await self.get_authorized(site_id, principal)

    async def held_plan_deleted(self, site_id: str) -> None:
        """The drawn site's held PDF is deleted: nothing more waits on it."""
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE sites SET claim_id = NULL, claimed_at = NULL WHERE id = $1 "
                "AND plan_pages IS NULL",
                site_id,
            )

    async def held_plans_left(self) -> list[str]:
        """The race re-check's S2: the live sites drawn from a held PDF whose delete failed, for the
        purge (`site_purge`)."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT id FROM sites WHERE plan_pages IS NULL AND claim_id IS NOT NULL "
                "AND removed_at IS NULL ORDER BY id"
            )
        return [row["id"] for row in rows]

    async def get(self, site_id: str) -> Site:
        """No authorization check here — this is the raw record lookup.
        `app.py`'s authorized dependency is what wraps this with the
        `owning_unit` check every route actually uses."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM sites WHERE id = $1 AND removed_at IS NULL", site_id
            )
        if row is None:
            raise SiteNotFoundError(site_id)
        return _row_to_site(row)

    async def get_authorized(self, site_id: str, principal: Principal) -> Site:
        """`owning_unit` filtered in the query itself, not after fetch — `06_DECISIONS.md`
        ADR-041's own fix, the same shape `review.py`'s `get_authorized`/`get_document_text`
        and `pattern_store.py`'s `get_authorized` already use. A hazard, not a leak, before this
        fix: the Python-side check below it replaced correctly rejected a mismatched principal
        (checked directly — no caller of `get()` elsewhere bypasses it), it just pulled the full
        row into process memory first.

        The marking is asked in the same `WHERE` (ADR-010 Amendment 2 decision 4): the site's
        own, or `unmarked_reads_as` for one with none, is among the classifications at or below
        the reader's clearance. A clearance the scheme does not know reads no site. A query
        added later that reads sites asks the same."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM sites WHERE id = $1 AND owning_unit = ANY($2::text[]) "
                "AND COALESCE(marking, $3) = ANY($4::text[]) AND removed_at IS NULL",
                site_id,
                principal.units,
                unmarked_reads_as(self._scheme),
                self._scheme.cleared_by(principal.clearance),
            )
        if row is None:
            raise SiteNotFoundError(site_id)
        return _row_to_site(row)

    async def list_of_case(self, investigation_id: str, principal: Principal) -> list[Site]:
        """The case's sites `principal` may see, oldest first (security batch S7, slice A11).
        The owning unit and the marking are asked in the query's own `WHERE`, exactly as
        `get_authorized` asks them (rule 3; ADR-010 Amendment 2 decision 4), so a site of another
        unit, or marked above the reader, is never fetched, and nothing in the answer says it
        was there."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM sites WHERE investigation_id = $1 AND owning_unit = ANY($2::text[]) "
                "AND COALESCE(marking, $3) = ANY($4::text[]) AND removed_at IS NULL "
                "ORDER BY created_at, id",
                investigation_id,
                principal.units,
                unmarked_reads_as(self._scheme),
                self._scheme.cleared_by(principal.clearance),
            )
        return [_row_to_site(row) for row in rows]

    async def list_of_units(self, principal: Principal) -> list[Site]:
        """Every site plan of `principal`'s units at or below their clearance, not removed, by
        unit then age (Admin › Maps, WP part A, M2). The unit and the marking are asked in the
        query's own `WHERE`, as `get_authorized` asks them (rule 3), so a plan of another unit, or
        marked above the reader, is never fetched."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM sites WHERE owning_unit = ANY($1::text[]) "
                "AND COALESCE(marking, $2) = ANY($3::text[]) AND removed_at IS NULL "
                "ORDER BY owning_unit, created_at, id",
                principal.units,
                unmarked_reads_as(self._scheme),
                self._scheme.cleared_by(principal.clearance),
            )
        return [_row_to_site(row) for row in rows]

    async def remove(self, site_id: str, principal: Principal, *, now: datetime) -> Site:
        """A plan removed by `principal` (Admin › Maps, M2): it leaves every read at once, and its
        file is kept until `purge_removed` takes it. Only a plan `principal` may see is removed,
        under the same `WHERE` as `get_authorized`; any other, and one already removed, is
        `SiteNotFoundError`, the same answer as a plan that does not exist (rule 3)."""
        async with self._pool.acquire() as conn:
            row = await conn.fetchrow(
                "UPDATE sites SET removed_at = $5, removed_by = $6 WHERE id = $1 "
                "AND owning_unit = ANY($2::text[]) AND COALESCE(marking, $3) = ANY($4::text[]) "
                "AND removed_at IS NULL RETURNING *",
                site_id,
                principal.units,
                unmarked_reads_as(self._scheme),
                self._scheme.cleared_by(principal.clearance),
                now,
                principal.id,
            )
        if row is None:
            raise SiteNotFoundError(site_id)
        return _row_to_site(row)

    async def purge_removed(
        self, *, now: datetime, keep_days: int = KEEP_REMOVED_DAYS
    ) -> list[str]:
        """The plans removed more than `keep_days` ago, deleted for good; answers their files'
        object keys, for the caller to delete from the media store."""
        async with self._pool.acquire() as conn:
            rows = await conn.fetch(
                "DELETE FROM sites WHERE removed_at IS NOT NULL AND removed_at < $1 "
                "RETURNING image_object_key",
                now - timedelta(days=keep_days),
            )
        return [row["image_object_key"] for row in rows]

    async def summaries_of_case(
        self, investigation_id: str, principal: Principal
    ) -> list[SiteSummary]:
        """`list_of_case`, each as the list shows it."""
        return [
            summary(s, self._scheme) for s in await self.list_of_case(investigation_id, principal)
        ]

    async def set_control_points(
        self, site_id: str, principal: Principal, control_points: ControlPointQuad
    ) -> Site:
        await self.get_authorized(site_id, principal)
        payload = json.dumps([cp.model_dump() for cp in control_points])
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE sites SET control_points = $1 WHERE id = $2", payload, site_id
            )
        return await self.get_authorized(site_id, principal)

    async def set_grid(self, site_id: str, principal: Principal, *, rows: int, cols: int) -> Site:
        site = await self.get_authorized(site_id, principal)
        if site.control_points is None:
            raise ValueError("cannot set a grid before the site has 4 control points")
        async with self._pool.acquire() as conn:
            await conn.execute(
                "UPDATE sites SET grid_rows = $1, grid_cols = $2 WHERE id = $3",
                rows,
                cols,
                site_id,
            )
        return await self.get_authorized(site_id, principal)
