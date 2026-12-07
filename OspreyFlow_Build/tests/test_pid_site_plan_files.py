"""The demo's two site plans (SITE-STEP2 step 8, ADR-010 Amendment 3): Fenwick Moor's PDF,
pinned by the seed from the plan's own frame, and Harwood Grange's GeoTIFF, placed by its tags.

Each committed file is the generator's bytes, so a change to the drawing is made in code and
written again (`python -m demo_fixtures.pid_site_plan_files --write`), never edited by hand. Each is
read here as an upload is, through `geo.site_plan_file.read_plan`.
"""

from __future__ import annotations

import io
import math

import numpy as np
import pytest
import tifffile

from demo_fixtures import pid_plan, pid_site_plan_files
from geo.geotiff import Placed, Unplaced
from geo.site_plan_file import read_plan

_M_PER_DEG_LAT = 111_320.0


def _metres_apart(a: tuple[float, float], b: tuple[float, float]) -> float:
    """(latitude, longitude) points on a flat local grid, as the site report measured."""
    north = (a[0] - b[0]) * _M_PER_DEG_LAT
    east = (a[1] - b[1]) * _M_PER_DEG_LAT * math.cos(math.radians(a[0]))
    return math.hypot(north, east)


def _through(
    corners: tuple[object, ...], px: float, py: float, w: int, h: int
) -> tuple[float, float]:
    """A pixel of the image to (latitude, longitude) through its four control points, as the
    map draws the plan (`geo.bilinear`: TL, TR, BR, BL)."""
    tl, tr, br, bl = corners
    u, v = px / w, py / h
    weights = ((1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v)
    lat = sum(k * c.lat for k, c in zip(weights, (tl, tr, br, bl), strict=True))  # type: ignore[attr-defined]
    lon = sum(k * c.lon for k, c in zip(weights, (tl, tr, br, bl), strict=True))  # type: ignore[attr-defined]
    return lat, lon


# --- the committed files are the generator's -------------------------------------------------


def test_the_committed_pdf_is_the_generators_bytes() -> None:
    assert pid_site_plan_files.FENWICK_FILE.read_bytes() == pid_site_plan_files.fenwick_moor_pdf()


def test_the_committed_tiff_is_the_generators_bytes() -> None:
    assert (
        pid_site_plan_files.HARWOOD_FILE.read_bytes() == pid_site_plan_files.harwood_grange_tiff()
    )


def test_the_generator_gives_the_same_bytes_twice() -> None:
    assert pid_site_plan_files.fenwick_moor_pdf() == pid_site_plan_files.fenwick_moor_pdf()
    assert pid_site_plan_files.harwood_grange_tiff() == pid_site_plan_files.harwood_grange_tiff()


# --- Fenwick Moor: a two-page PDF, pinned from the plan's own frame ---------------------------


def test_fenwick_moors_pdf_has_its_two_pages_and_neither_places_itself() -> None:
    data = pid_site_plan_files.fenwick_moor_pdf()
    first = read_plan(data, page=1)
    second = read_plan(data, page=2)
    assert first.kind == "pdf" and first.pages == 2
    assert (first.width, first.height) == pid_site_plan_files.FENWICK_PAGE_PX
    # Not a GeoPDF: step 2 sends it to step 3, and the seed pins it by its known points.
    assert isinstance(first.placement, Unplaced)
    assert isinstance(second.placement, Unplaced)
    assert b"(Fenwick Moor Prison: site layout)" in data
    assert b"(Wing F, ground floor)" in data


def test_fenwick_moors_pdf_names_its_pages_as_the_prototype_lists_them() -> None:
    """C-0137b: uploaded with no page, the PDF's list reads "Page 1: Site layout" and "Page 2: Wing F,
    ground floor", as the prototype draws it: from the PDF's outline, as a CAD export names its sheets."""
    from geo.site_plan_file import PlanPage, plan_pages

    assert plan_pages(pid_site_plan_files.fenwick_moor_pdf()) == [
        PlanPage(page=1, title="Site layout"),
        PlanPage(page=2, title="Wing F, ground floor"),
    ]


def test_fenwick_moors_corners_put_every_wall_corner_where_the_case_map_draws_it() -> None:
    """The wall the PDF draws, carried through the seed's four control points, lands on the wall
    `pid_plan.SITE_PLAN` gives the case map, within half a metre (its own rounding is 0.1 m)."""
    corners = pid_site_plan_files.fenwick_moor_corners()
    w, h = pid_site_plan_files.FENWICK_PAGE_PX
    assert [(c.px, c.py) for c in corners] == [(0, 0), (w, 0), (w, h), (0, h)]
    wall = next(p for p in pid_plan.SITE_PLAN if p.kind == "wall")
    for frame, on_map in zip(pid_plan._WALL_CORNERS, wall.ring, strict=True):
        px, py = pid_site_plan_files.fenwick_pixel(*frame)
        assert _metres_apart(_through(corners, px, py, w, h), on_map) < 0.5, frame


def test_fenwick_moors_page_one_draws_the_wall_at_the_pixels_the_corners_name() -> None:
    """The drawing and the pinning agree: at each wall corner's pixel the rendered page is dark
    (the wall's line), and at the middle of Yard 03 it is not."""
    plan = read_plan(pid_site_plan_files.fenwick_moor_pdf(), page=1)
    pixels = _decode_png(plan.image)
    for frame in pid_plan._WALL_CORNERS:
        px, py = pid_site_plan_files.fenwick_pixel(*frame)
        assert pixels[round(py), round(px)].mean() < 128, frame
    yx = pid_site_plan_files.fenwick_pixel(*pid_plan._YARD_OFFSETS["03"])
    assert pixels[round(yx[1]), round(yx[0])].mean() > 128


# --- Harwood Grange: a GeoTIFF that places itself -------------------------------------------


def test_harwood_granges_tiff_places_itself_in_the_basemaps_box_far_from_fenwick_moor() -> None:
    plan = read_plan(pid_site_plan_files.harwood_grange_tiff())
    assert plan.kind == "tiff"
    assert isinstance(plan.placement, Placed)
    lats = [c.lat for c in plan.placement.corners]
    lons = [c.lon for c in plan.placement.corners]
    lo_lat, hi_lat, lo_lon, hi_lon = pid_plan.BASEMAP_EXTENT
    assert all(lo_lat < lat < hi_lat for lat in lats)
    assert all(lo_lon < lon < hi_lon for lon in lons)
    centre = (sum(lats) / 4, sum(lons) / 4)
    assert _metres_apart(centre, pid_site_plan_files.HARWOOD_CENTRE) < 50
    assert _metres_apart(centre, pid_plan.PLACE_POINTS["wing:F"]) > 5_000


def test_harwood_granges_tiff_is_deflated_and_carries_no_software_or_date() -> None:
    """Stable bytes: Deflate, and no tag that changes with the library's version or the clock."""
    with tifffile.TiffFile(io.BytesIO(pid_site_plan_files.harwood_grange_tiff())) as tif:
        page = tif.pages.first
        assert int(page.compression) in (8, 32946)
        assert 305 not in page.tags  # Software
        assert 306 not in page.tags  # DateTime
        directory = [int(v) for v in page.tags[34735].value]
        keys = {directory[i]: directory[i + 3] for i in range(4, len(directory), 4)}
        assert keys[3072] == 27700  # ProjectedCSTypeGeoKey: British National Grid


@pytest.mark.parametrize("plan", pid_site_plan_files.SEED_PLANS, ids=lambda p: p.label)
def test_each_seed_plan_is_pinned_one_way_only(plan: pid_site_plan_files.SeedPlan) -> None:
    """A plan the file places is not also pinned by the seed, and one it cannot is."""
    read = read_plan(plan.file.read_bytes(), page=plan.page)
    assert isinstance(read.placement, Placed) != (plan.corners is not None)


def _decode_png(data: bytes) -> np.ndarray:
    """`geo.png_write`'s own shape back: one IDAT, filter type 0 on every row, 8-bit RGB."""
    import struct
    import zlib

    width, height = struct.unpack(">II", data[16:24])
    channels = {0: 1, 2: 3, 6: 4}[data[25]]
    at, body = 8, b""
    while at < len(data):
        (length,) = struct.unpack(">I", data[at : at + 4])
        if data[at + 4 : at + 8] == b"IDAT":
            body += data[at + 8 : at + 8 + length]
        at += 12 + length
    rows = np.frombuffer(zlib.decompress(body), dtype=np.uint8).reshape(
        height, 1 + width * channels
    )
    return rows[:, 1:].reshape(height, width, channels)
