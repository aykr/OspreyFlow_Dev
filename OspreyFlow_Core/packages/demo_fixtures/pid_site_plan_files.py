"""The demo's two site plans (SITE-STEP2 step 8, ADR-010 Amendment 3): invented, and drawn here.

- **Fenwick Moor Prison: the site plan**, a two-page PDF: page 1, *Site layout*, the wall, wings and
  yards of `pid_plan`'s own frame (`_WALL_CORNERS`, `_WING_RECTS`, `_YARD_OFFSETS`, `_YARD_HALF`),
  the frame the case map draws `SITE_PLAN` from; page 2, *Wing F, ground floor*. It is not a GeoPDF,
  so Add a site's step 2 sends it to step 3; the seed pins it instead. `pid_plan._offset` takes the
  frame onto the map and is affine, and so is the page's drawing of the frame, so the rendered
  page's four corners are known exactly: "pinned by three points it knows" (`fenwick_moor_corners`).
- **Harwood Grange Prison: the site plan**, a GeoTIFF of an invented prison in open country on the
  downs north of East Garston, inside `pid_plan.BASEMAP_EXTENT`: British National Grid (EPSG:27700),
  a tie point and a scale, placed from its own tags as an upload is (`geo.geotiff`).

The committed files are this module's bytes (`tests/test_pid_site_plan_files.py`), written again
with `python -m demo_fixtures.pid_site_plan_files --write`. The PDF is written by hand,
uncompressed, with no date and no identifier; the TIFF with Deflate and no software or date tag, so
neither changes between runs. Synthetic data only: nothing here depicts a real place's buildings.
"""

from __future__ import annotations

import argparse
import io
import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from demo_fixtures import pid_plan
from geo.bilinear import ControlPoint

FOLDER = Path(__file__).parent / "site_plans"
FENWICK_FILE = FOLDER / "pid_fenwick_moor_site_plan.pdf"
HARWOOD_FILE = FOLDER / "pid_harwood_grange_site_plan.tif"
FENWICK_LABEL = "Fenwick Moor Prison: the site plan"
HARWOOD_LABEL = "Harwood Grange Prison: the site plan"

# --- Fenwick Moor: the PDF ------------------------------------------------------------------------

#: Page 1 draws the plan's frame at one point to the metre, so it is 15 by 14 inches, and
#: `read_plan` renders it at 150 pixels to the inch to exactly this many pixels.
_PAGE_1 = (1080, 1008)
_PAGE_2 = (1152, 504)
_PX_PER_PT = 150 / 72
FENWICK_PAGE_PX = (round(_PAGE_1[0] * _PX_PER_PT), round(_PAGE_1[1] * _PX_PER_PT))
#: Where the frame's origin (Wing F) falls on page 1, in points from the page's lower left.
_ORIGIN_X, _ORIGIN_Y = 802, 502


def _page_point(north: float, east: float) -> tuple[float, float]:
    """A point of the plan's frame on page 1, in points from the lower left (PDF's own axes)."""
    return _ORIGIN_X + east, _ORIGIN_Y + north


def fenwick_pixel(north: float, east: float) -> tuple[float, float]:
    """A point of the plan's frame in the rendered page 1's pixels, from its top left."""
    x, y = _page_point(north, east)
    return x * _PX_PER_PT, (_PAGE_1[1] - y) * _PX_PER_PT


def _frame_to_map(north_m: float, east_m: float) -> tuple[float, float]:
    """`pid_plan._offset` without its rounding: (latitude, longitude)."""
    turn = pid_plan._SITE_TURN
    north = north_m * math.cos(turn) - east_m * math.sin(turn)
    east = north_m * math.sin(turn) + east_m * math.cos(turn)
    lat0, lon0 = pid_plan._WING_F_POINT
    return lat0 + north / pid_plan._M_PER_DEG_LAT, lon0 + east / pid_plan._M_PER_DEG_LON


def fenwick_moor_corners() -> tuple[ControlPoint, ControlPoint, ControlPoint, ControlPoint]:
    """Page 1's four corners, TL, TR, BR, BL, at its pixel edges, on the map: the frame is affine
    to the page and to the map, so these are exact, as three pinned points would make them."""
    w, h = FENWICK_PAGE_PX
    corners = []
    for px, py in ((0, 0), (w, 0), (w, h), (0, h)):
        east = px / _PX_PER_PT - _ORIGIN_X
        north = (_PAGE_1[1] - py / _PX_PER_PT) - _ORIGIN_Y
        lat, lon = _frame_to_map(north, east)
        corners.append(ControlPoint(px=px, py=py, lon=lon, lat=lat))
    return corners[0], corners[1], corners[2], corners[3]


def _n(value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def _text(x: float, y: float, words: str, *, size: float, bold: bool = False) -> str:
    escaped = words.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /{'F2' if bold else 'F1'} {_n(size)} Tf {_n(x)} {_n(y)} Td ({escaped}) Tj ET"


def _path(points: Sequence[tuple[float, float]], paint: str) -> str:
    (x0, y0), rest = points[0], points[1:]
    moves = [f"{_n(x0)} {_n(y0)} m", *(f"{_n(x)} {_n(y)} l" for x, y in rest)]
    return " ".join(moves) + f" h {paint}"


def _rect_path(x: float, y: float, w: float, h: float, paint: str) -> str:
    return f"{_n(x)} {_n(y)} {_n(w)} {_n(h)} re {paint}"


def _scale_bar(x: float, y: float, length_pt: float, words: str) -> list[str]:
    return [
        "0 G 1 w",
        f"{_n(x)} {_n(y)} m {_n(x + length_pt)} {_n(y)} l S",
        f"{_n(x)} {_n(y - 4)} m {_n(x)} {_n(y + 4)} l S",
        f"{_n(x + length_pt)} {_n(y - 4)} m {_n(x + length_pt)} {_n(y + 4)} l S",
        "0 g",
        _text(x - 2, y - 16, "0", size=9),
        _text(x + length_pt - 8, y - 16, words, size=9),
    ]


def _site_layout() -> str:
    ops = ["0 g", _text(36, 975, "Fenwick Moor Prison: site layout", size=18, bold=True)]
    ops.append(
        _text(
            36,
            958,
            "An invented prison, drawn for the demonstration. Plan north is up; one point to the "
            "metre.",
            size=9,
        )
    )
    # The yards, light, each named above its north side.
    for code, (north, east) in sorted(pid_plan._YARD_OFFSETS.items()):
        half = pid_plan._YARD_HALF
        x, y = _page_point(north - half, east - half)
        ops += ["0.88 g 0.4 G 0.75 w", _rect_path(x, y, 2 * half, 2 * half, "B")]
        ops += ["0 g", _text(x, y + 2 * half + 3, f"Yard {code}", size=8)]
    # The wings, dark, each named above its north-west corner.
    for wing, ((s, w), (n, e)) in pid_plan._WING_RECTS.items():
        x, y = _page_point(s, w)
        ops += ["0.45 g 0 G 0.75 w", _rect_path(x, y, e - w, n - s, "B")]
        ops += ["0 g", _text(x, y + (n - s) + 3, f"Wing {wing}", size=9, bold=True)]
    # The outer wall, a heavy line, mitred, so its every corner is drawn at its point.
    wall = [_page_point(n, e) for n, e in pid_plan._WALL_CORNERS]
    ops += ["0 G 4 w 0 j", _path(wall, "S")]
    ops += _scale_bar(36, 40, 100, "100 m")
    # Plan north.
    ops += [
        "0 G 1.5 w",
        "1040 900 m 1040 960 l S",
        "0 g 1032 948 m 1040 966 l 1048 948 l h f",
        _text(1026, 885, "Plan N", size=9),
    ]
    return "\n".join(ops)


def _wing_f_ground_floor() -> str:
    """Wing F at ten points to the metre. In the plan's frame it runs 100 m north to south and 20 m
    across (`pid_plan._WING_RECTS`), so the page lies it along its length: plan north is to the
    right, plan west is up."""
    scale, x0, y0 = 10.0, 76.0, 150.0  # Wing F's south-east corner on the page

    def at(north: float, west: float) -> tuple[float, float]:
        return x0 + (north + 50) * scale, y0 + (west + 10) * scale

    ops = ["0 g", _text(36, 460, "Wing F, ground floor", size=18, bold=True)]
    ops.append(
        _text(
            36,
            443,
            "Landing F1 of Fenwick Moor Prison, an invented prison. Plan north is to the right.",
            size=9,
        )
    )
    ops += ["0 G 2 w 1 g", _rect_path(*at(-50, -10), 100 * scale, 20 * scale, "B")]
    ops += ["0.94 g 0 G 0.5 w", _rect_path(*at(-50, -2), 75 * scale, 4 * scale, "B")]
    ops += ["0 g", _text(at(-48, -2)[0], at(-48, -2)[1] + 14, "Landing F1", size=10, bold=True)]
    # Fifteen cells along each side, 5 m wide: F1-01 to F1-15 south to north on the west side, and
    # F1-16 to F1-30 north to south on the east.
    for i in range(15):
        north = -50 + 5 * i
        for west, number in ((2, i + 1), (-10, 30 - i)):
            x, y = at(north, west)
            ops += ["0 G 0.75 w", _rect_path(x, y, 5 * scale, 8 * scale, "S")]
            ops += ["0 g", _text(x + 8, y + 36, f"F1-{number:02d}", size=8)]
    for start, side, length, name in (
        (25.0, 2, 12.5, "Stairs"),
        (37.5, 2, 12.5, "Wing office"),
        (25.0, -10, 12.5, "Showers"),
        (37.5, -10, 12.5, "Servery"),
    ):
        x, y = at(start, side)
        ops += ["0.85 g 0 G 0.75 w", _rect_path(x, y, length * scale, 8 * scale, "B")]
        ops += ["0 g", _text(x + 8, y + 36, name, size=9)]
    x, y = at(25, -2)
    ops += ["0.94 g 0 G 0.5 w", _rect_path(x, y, 25 * scale, 4 * scale, "B")]
    ops += _scale_bar(76, 90, 10 * scale, "10 m")
    # Plan north, to the right.
    ops += [
        "0 G 1.5 w",
        "1010 90 m 1070 90 l S",
        "0 g 1058 82 m 1076 90 l 1058 98 l h f",
        _text(1020, 70, "Plan N", size=9),
    ]
    return "\n".join(ops)


def _pdf(objects: Sequence[bytes]) -> bytes:
    out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    return bytes(out)


def _stream(content: str) -> bytes:
    data = content.encode("latin-1")
    return f"<< /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"


def fenwick_moor_pdf() -> bytes:
    font = "<< /Type /Font /Subtype /Type1 /BaseFont /{} /Encoding /WinAnsiEncoding >>"
    resources = "<< /Font << /F1 3 0 R /F2 4 0 R >> >>"

    def page(size: tuple[int, int], contents: int) -> bytes:
        return (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {size[0]} {size[1]}] "
            f"/Resources {resources} /Contents {contents} 0 R >>"
        ).encode()

    return _pdf(
        [
            # C-0137b: an outline naming each sheet, as a CAD export does, so step 2's list reads
            # the prototype's "Page 1: Site layout" and "Page 2: Wing F, ground floor".
            b"<< /Type /Catalog /Pages 2 0 R /Outlines 9 0 R >>",
            b"<< /Type /Pages /Kids [5 0 R 7 0 R] /Count 2 >>",
            font.format("Helvetica").encode(),
            font.format("Helvetica-Bold").encode(),
            page(_PAGE_1, 6),
            _stream(_site_layout()),
            page(_PAGE_2, 8),
            _stream(_wing_f_ground_floor()),
            b"<< /Type /Outlines /First 10 0 R /Last 11 0 R /Count 2 >>",
            b"<< /Title (Site layout) /Parent 9 0 R /Next 11 0 R /Dest [5 0 R /Fit] >>",
            b"<< /Title (Wing F, ground floor) /Parent 9 0 R /Prev 10 0 R /Dest [7 0 R /Fit] >>",
        ]
    )


# --- Harwood Grange: the GeoTIFF ------------------------------------------------------------------

#: Half a metre to the pixel, 550 m by 500 m, its top left on the British National Grid.
_METRES_PER_PX = 0.5
_TIFF_SIZE = (1100, 1000)
_TOP_LEFT_BNG = (436_600.0, 179_950.0)
#: The image's centre, (latitude, longitude): on the downs north of East Garston, in farmland.
HARWOOD_CENTRE = (51.51503, -1.46999)

_GRASS, _GROUND, _WALL = (215, 228, 200), (246, 245, 240), (40, 40, 40)
_WING, _YARD, _ROAD = (92, 92, 104), (205, 205, 195), (172, 172, 172)
#: In metres from the image's top left, (x right, y down).
_H_WALL = ((80, 60), (470, 50), (505, 250), (460, 450), (90, 440), (50, 250))
_H_WINGS = (
    ((150, 120), (390, 140)),
    ((150, 360), (390, 380)),
    ((150, 140), (170, 360)),
    ((370, 140), (390, 360)),
    ((260, 140), (280, 360)),
)
_H_YARDS = (((185, 160), (245, 220)), ((295, 160), (355, 220)), ((185, 280), (245, 340)))
_H_GATE = ((240, 425), (310, 460))
_H_ROAD = ((265, 460), (285, 500))


def _inside(xs: np.ndarray, ys: np.ndarray, ring: Sequence[tuple[float, float]]) -> np.ndarray:
    """Even-odd: each pixel centre's crossings of the ring's edges."""
    inside = np.zeros(xs.shape, dtype=bool)
    for (x1, y1), (x2, y2) in zip(ring, (*ring[1:], ring[0]), strict=True):
        crosses = (y1 > ys) != (y2 > ys)
        with np.errstate(divide="ignore", invalid="ignore"):
            at_x = (x2 - x1) * (ys - y1) / (y2 - y1) + x1
        inside ^= crosses & (xs < at_x)
    return inside


def _near_ring(
    xs: np.ndarray, ys: np.ndarray, ring: Sequence[tuple[float, float]], half_width: float
) -> np.ndarray:
    near = np.zeros(xs.shape, dtype=bool)
    for (x1, y1), (x2, y2) in zip(ring, (*ring[1:], ring[0]), strict=True):
        dx, dy = x2 - x1, y2 - y1
        t = np.clip(((xs - x1) * dx + (ys - y1) * dy) / (dx * dx + dy * dy), 0, 1)
        near |= np.hypot(xs - (x1 + t * dx), ys - (y1 + t * dy)) <= half_width
    return near


def _fill_rects(
    pixels: np.ndarray,
    rects: Iterable[tuple[tuple[float, float], tuple[float, float]]],
    colour: tuple[int, int, int],
) -> None:
    for (x1, y1), (x2, y2) in rects:
        c1, r1 = round(x1 / _METRES_PER_PX), round(y1 / _METRES_PER_PX)
        c2, r2 = round(x2 / _METRES_PER_PX), round(y2 / _METRES_PER_PX)
        pixels[r1:r2, c1:c2] = colour


def _harwood_pixels() -> np.ndarray:
    width, height = _TIFF_SIZE
    rows, cols = np.mgrid[0:height, 0:width]
    xs, ys = (cols + 0.5) * _METRES_PER_PX, (rows + 0.5) * _METRES_PER_PX
    pixels = np.empty((height, width, 3), dtype=np.uint8)
    pixels[:] = _GRASS
    pixels[_inside(xs, ys, _H_WALL)] = _GROUND
    _fill_rects(pixels, (_H_ROAD,), _ROAD)
    _fill_rects(pixels, _H_YARDS, _YARD)
    _fill_rects(pixels, _H_WINGS, _WING)
    _fill_rects(pixels, (_H_GATE,), _WING)
    pixels[_near_ring(xs, ys, _H_WALL, 1.5)] = _WALL
    return pixels


def harwood_grange_tiff() -> bytes:
    import tifffile

    e, n = _TOP_LEFT_BNG
    geo_keys = (1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 27700)
    out = io.BytesIO()
    tifffile.imwrite(
        out,
        _harwood_pixels(),
        photometric="rgb",
        compression="zlib",
        software=False,
        metadata=None,
        extratags=[
            (33550, "d", 3, (_METRES_PER_PX, _METRES_PER_PX, 0.0), False),
            (33922, "d", 6, (0.0, 0.0, 0.0, e, n, 0.0), False),
            (34735, "H", len(geo_keys), geo_keys, False),
        ],
    )
    return out.getvalue()


# --- what the seed adds ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SeedPlan:
    """One plan the seed adds to the demo case: its file, the page taken (a PDF's), and the
    corners it is pinned by, `None` for a plan its own file places."""

    label: str
    file: Path
    page: int
    corners: tuple[ControlPoint, ControlPoint, ControlPoint, ControlPoint] | None


SEED_PLANS: tuple[SeedPlan, ...] = (
    SeedPlan(FENWICK_LABEL, FENWICK_FILE, 1, fenwick_moor_corners()),
    SeedPlan(HARWOOD_LABEL, HARWOOD_FILE, 1, None),
)


def write_files() -> list[Path]:
    FOLDER.mkdir(exist_ok=True)
    FENWICK_FILE.write_bytes(fenwick_moor_pdf())
    HARWOOD_FILE.write_bytes(harwood_grange_tiff())
    return [FENWICK_FILE, HARWOOD_FILE]


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("--write", action="store_true", help="write the committed files again")
    args = parser.parse_args(argv)
    if not args.write:
        same = FENWICK_FILE.read_bytes() == fenwick_moor_pdf() and (
            HARWOOD_FILE.read_bytes() == harwood_grange_tiff()
        )
        print("the committed files are the generator's" if same else "the files differ: --write")
        return 0 if same else 1
    for path in write_files():
        print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
