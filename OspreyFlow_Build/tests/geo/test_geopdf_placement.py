"""`geo.geopdf` (SITE-STEP2, ADR-010 Amendment 3 decision 4): a GeoPDF plan is placed from the
chosen page's own geospatial measure (ISO 32000-2 12.10: the page's `/VP` viewports, a `/Measure` of
`/Subtype /GEO` with `/GPTS`, latitude and longitude, paired with `/LPTS` in the viewport's unit
square, and its `/GCS`, by `/EPSG` or `/WKT`).

Each file here is written by hand, as a GIS writes one, and read through `read_plan`, the Conduit's
own call: the page drawn by pdfium, the measure read from the file's own objects, whether direct or
packed into a compressed object stream behind an xref stream. The corners expected are worked out
here from the page, the viewport and `pyproj`, never from the module's own arithmetic.

A plan whose coordinates cannot be read is never refused for it: it is not placed, with the reason
in words, and is pinned by three points at step 3."""

from __future__ import annotations

import io
import zlib

import pytest
from pyproj import Transformer

from geo.geotiff import NO_COORDINATES, NO_SYSTEM, Placed, Unplaced, unknown_system
from geo.site_plan_file import read_plan

#: The page, in points; drawn at 150 to the inch (decision 3), so 800 by 600 pixels.
PAGE_W, PAGE_H = 384, 288
PX_W, PX_H = 800, 600

#: A synthetic place in open country (rule 9): its four corners, as latitude and longitude.
WEST, EAST, SOUTH, NORTH = -1.2, -1.19, 51.444, 51.45

UNIT_SQUARE = b"[0 0 0 1 1 1 1 0]"


def _gpts_wgs84() -> bytes:
    # Paired with UNIT_SQUARE's points: (0,0) the bottom left, (0,1) top left, (1,1), (1,0).
    return b"[%r %r %r %r %r %r %r %r]" % (SOUTH, WEST, NORTH, WEST, NORTH, EAST, SOUTH, EAST)


def _measure(gpts: bytes, lpts: bytes | None = UNIT_SQUARE, gcs: bytes | None = None) -> bytes:
    gcs = b"<< /Type /GEOGCS /EPSG 4326 >>" if gcs is None else gcs
    out = b"<< /Type /Measure /Subtype /GEO /Bounds [0 0 0 1 1 1 1 0] /GPTS " + gpts
    if lpts is not None:
        out += b" /LPTS " + lpts
    if gcs != b"":
        out += b" /GCS " + gcs
    return out + b" >>"


class Page:
    def __init__(
        self, measure: bytes | None = None, bbox: tuple[float, ...] | None = None, rotate: int = 0
    ) -> None:
        self.measure = measure
        self.bbox = bbox or (0, 0, PAGE_W, PAGE_H)
        self.rotate = rotate


def geopdf(pages: list[Page], *, packed: bool = False) -> bytes:
    """A PDF of `pages`. Each page's viewport names its measure by reference. `packed`: the pages
    and measures in one Flate-compressed object stream, found through an xref stream, as most
    writers since PDF 1.5 do."""
    direct: dict[int, bytes] = {}
    inside: dict[int, bytes] = {}
    kids: list[int] = []
    n = 3
    for page in pages:
        page_no, content_no = n, n + 1
        n += 2
        body = b"0 g 10 10 50 50 re f"
        direct[content_no] = b"<< /Length %d >>\nstream\n%s\nendstream" % (len(body), body)
        vp = b""
        if page.measure is not None:
            measure_no = n
            n += 1
            (inside if packed else direct)[measure_no] = page.measure
            vp = b" /VP [<< /Type /Viewport /BBox [%s] /Measure %d 0 R >>]" % (
                b" ".join(b"%r" % v for v in page.bbox),
                measure_no,
            )
        rotate = b" /Rotate %d" % page.rotate if page.rotate else b""
        (inside if packed else direct)[page_no] = (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Contents %d 0 R%s%s >>"
            % (PAGE_W, PAGE_H, content_no, vp, rotate)
        )
        kids.append(page_no)
    direct[1] = b"<< /Type /Catalog /Pages 2 0 R >>"
    direct[2] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (
        b" ".join(b"%d 0 R" % k for k in kids),
        len(kids),
    )
    where: dict[
        int, tuple[int, int, int]
    ] = {}  # number -> (type, field 2, field 3) of its xref row
    out = io.BytesIO()
    out.write(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    for no in sorted(direct):
        where[no] = (1, out.tell(), 0)
        out.write(b"%d 0 obj\n%s\nendobj\n" % (no, direct[no]))
    if not packed:
        size = max(where) + 1
        xref = out.tell()
        out.write(b"xref\n0 %d\n0000000000 65535 f \n" % size)
        for no in range(1, size):
            out.write(
                b"%010d 00000 n \n" % where[no][1] if no in where else b"0000000000 65535 f \n"
            )
        out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (size, xref))
        return out.getvalue()
    stm_no, xref_no = n, n + 1
    numbers = sorted(inside)
    head, bodies, offset = [], [], 0
    for i, no in enumerate(numbers):
        head.append(b"%d %d" % (no, offset))
        bodies.append(inside[no])
        offset += len(inside[no]) + 1
        where[no] = (2, stm_no, i)
    header = b" ".join(head) + b"\n"
    raw = zlib.compress(header + b"\n".join(bodies) + b"\n")
    where[stm_no] = (1, out.tell(), 0)
    out.write(
        b"%d 0 obj\n<< /Type /ObjStm /N %d /First %d /Filter /FlateDecode /Length %d >>\nstream\n"
        % (stm_no, len(numbers), len(header), len(raw))
    )
    out.write(raw + b"\nendstream\nendobj\n")
    where[xref_no] = (1, out.tell(), 0)
    size = xref_no + 1
    rows = b"".join(
        bytes([where[no][0]]) + where[no][1].to_bytes(4, "big") + where[no][2].to_bytes(2, "big")
        if no in where
        else b"\x00\x00\x00\x00\x00\xff\xff"
        for no in range(size)
    )
    out.write(
        b"%d 0 obj\n<< /Type /XRef /Size %d /W [1 4 2] /Root 1 0 R /Length %d >>\nstream\n"
        % (xref_no, size, len(rows))
    )
    xref = where[xref_no][1]
    out.write(rows + b"\nendstream\nendobj\nstartxref\n%d\n%%%%EOF\n" % xref)
    return out.getvalue()


def _placed(data: bytes, page: int = 1) -> Placed:
    read = read_plan(data, page=page)
    assert (read.width, read.height) == (PX_W, PX_H)
    assert isinstance(read.placement, Placed), read.placement
    return read.placement


def _unplaced(data: bytes, page: int = 1) -> str:
    read = read_plan(data, page=page)
    assert isinstance(read.placement, Unplaced), read.placement
    return read.placement.why


def _assert_corners(placed: Placed, lonlat: list[tuple[float, float]], tol: float = 1e-7) -> None:
    # TL, TR, BR, BL: the drawn image's own corners, its pixel edges.
    assert [(c.px, c.py) for c in placed.corners] == [(0, 0), (PX_W, 0), (PX_W, PX_H), (0, PX_H)]
    for corner, (lon, lat) in zip(placed.corners, lonlat, strict=True):
        assert corner.lon == pytest.approx(lon, abs=tol)
        assert corner.lat == pytest.approx(lat, abs=tol)


WGS84_CORNERS = [(WEST, NORTH), (EAST, NORTH), (EAST, SOUTH), (WEST, SOUTH)]


def test_a_geopdf_in_wgs84_is_placed_from_its_pages_measure() -> None:
    _assert_corners(_placed(geopdf([Page(_measure(_gpts_wgs84()))])), WGS84_CORNERS)


def test_the_measure_is_read_from_a_compressed_object_stream_found_through_an_xref_stream() -> None:
    _assert_corners(_placed(geopdf([Page(_measure(_gpts_wgs84()))], packed=True)), WGS84_CORNERS)


def test_a_planted_wrong_point_moves_the_corners() -> None:
    # The north-east point a hundredth of a degree further east: the measure places the plan.
    gpts = b"[%r %r %r %r %r %r %r %r]" % (
        SOUTH,
        WEST,
        NORTH,
        WEST,
        NORTH,
        EAST + 0.01,
        SOUTH,
        EAST,
    )
    placed = _placed(geopdf([Page(_measure(gpts))]))
    assert placed.corners[1].lon != pytest.approx(EAST, abs=1e-4)


def test_a_projected_measure_on_part_of_the_page_places_the_whole_page() -> None:
    """British National Grid (EPSG:27700), the viewport a box inside the page: the points are the
    viewport's corners, the image's corners are worked out beyond them on the grid, then turned to
    WGS84."""
    x0, y0, x1, y1 = 48.0, 36.0, 336.0, 252.0
    # 60 km by 45 km (4:3, as the box is): wide enough that a fit in latitude and longitude, not
    # on the grid, is out by more than the tolerance, so this case proves the projected reading.
    e0, n0, e1, n1 = 400_000.0, 150_000.0, 460_000.0, 195_000.0
    to_ll = Transformer.from_crs(
        "EPSG:27700", "EPSG:4277", always_xy=True
    )  # GPTS: the grid's own datum
    pts = [(e0, n0), (e0, n1), (e1, n1), (e1, n0)]  # with UNIT_SQUARE's (0,0), (0,1), (1,1), (1,0)
    lonlat = [to_ll.transform(e, n) for e, n in pts]
    gpts = b"[" + b" ".join(b"%r %r" % (lat, lon) for lon, lat in lonlat) + b"]"
    gcs = b"<< /Type /PROJCS /EPSG 27700 >>"
    placed = _placed(geopdf([Page(_measure(gpts, gcs=gcs), bbox=(x0, y0, x1, y1))]))
    to_wgs84 = Transformer.from_crs("EPSG:27700", "EPSG:4326", always_xy=True)
    expected = []
    for px, py in ((0, 0), (PX_W, 0), (PX_W, PX_H), (0, PX_H)):
        x, y = px * PAGE_W / PX_W, PAGE_H - py * PAGE_H / PX_H  # the page's own space, y up
        e = e0 + (x - x0) / (x1 - x0) * (e1 - e0)
        nn = n0 + (y - y0) / (y1 - y0) * (n1 - n0)
        expected.append(to_wgs84.transform(e, nn))
    _assert_corners(placed, expected, tol=1e-6)


def test_a_wkt_coordinate_system_is_read() -> None:
    wkt = (
        b'(GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],'
        b'PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]])'
    )
    gcs = b"<< /Type /GEOGCS /WKT " + wkt + b" >>"
    _assert_corners(_placed(geopdf([Page(_measure(_gpts_wgs84(), gcs=gcs))])), WGS84_CORNERS)


def test_without_lpts_the_points_are_the_bounds() -> None:
    _assert_corners(_placed(geopdf([Page(_measure(_gpts_wgs84(), lpts=None))])), WGS84_CORNERS)


def test_the_chosen_pages_measure_is_the_one_read() -> None:
    data = geopdf([Page(), Page(_measure(_gpts_wgs84()))])
    assert _unplaced(data, page=1) == NO_COORDINATES
    _assert_corners(_placed(data, page=2), WGS84_CORNERS)


def test_a_pdf_without_a_measure_is_not_placed_and_says_why() -> None:
    assert _unplaced(geopdf([Page()])) == NO_COORDINATES


def test_a_measure_naming_no_system_is_not_placed_and_says_why() -> None:
    assert _unplaced(geopdf([Page(_measure(_gpts_wgs84(), gcs=b""))])) == NO_SYSTEM


def test_a_measure_naming_a_system_this_service_does_not_know_is_not_placed() -> None:
    gcs = b"<< /Type /PROJCS /EPSG 999999 >>"
    assert _unplaced(geopdf([Page(_measure(_gpts_wgs84(), gcs=gcs))])) == unknown_system(999999)


def test_points_in_a_line_place_nothing() -> None:
    gpts = b"[%r %r %r %r %r %r]" % (
        SOUTH,
        WEST,
        NORTH,
        EAST,
        (SOUTH + NORTH) / 2,
        (WEST + EAST) / 2,
    )
    lpts = b"[0 0 1 1 0.5 0.5]"
    assert _unplaced(geopdf([Page(_measure(gpts, lpts=lpts))])) == NO_COORDINATES


def test_a_turned_page_is_not_placed_and_says_why() -> None:
    why = _unplaced(geopdf([Page(_measure(_gpts_wgs84()), rotate=90)]))
    assert "turned" in why


def test_a_page_tree_that_loops_or_a_measure_of_the_wrong_shape_is_not_placed_never_an_error() -> (
    None
):
    for measure in (
        b"<< /Type /Measure /Subtype /GEO /GPTS 7 /GCS << /EPSG 4326 >> >>",
        b"<< /Type /Measure /Subtype /GEO /GPTS [1 2 3] /LPTS [0 0] /GCS << /EPSG 4326 >> >>",
        b"<< /Type /Measure /Subtype /GEO /GPTS [(a) (b) 1 2 3 4] /GCS << /EPSG 4326 >> >>",
        b"<< /Type /Measure /Subtype /RL /R (1 in = 1 ft) >>",
        b"[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[",
    ):
        assert _unplaced(geopdf([Page(measure)])) == NO_COORDINATES, measure
    # The measure refers to itself.
    data = geopdf([Page(_measure(_gpts_wgs84()))]).replace(b"/GPTS [", b"/GPTS 5 0 R /X [", 1)
    assert isinstance(read_plan(data).placement, Unplaced)


def test_a_compressed_stream_that_would_unpack_past_the_cap_is_not_unpacked_whole() -> None:
    from geo import geopdf as module

    bomb = zlib.compress(b"0" * (module.MAX_UNPACKED_BYTES + 1))
    assert module._inflate(bomb) is None
