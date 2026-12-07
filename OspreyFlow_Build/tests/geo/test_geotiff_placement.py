"""`geo.geotiff` (SITE-STEP2, ADR-010 Amendment 3 decision 4): a GeoTIFF plan is placed from its own
coordinates. Each file here is written by `tifffile` with the GeoTIFF tags as a GIS writes them
(ModelPixelScale 33550, ModelTiepoint 33922, ModelTransformation 34264, GeoKeyDirectory 34735), and
read back through `placement_of_tiff`, the shape the Conduit's upload has. The corners expected are
worked out here from the tags and `pyproj`, never from the module's own arithmetic.

A plan whose coordinates cannot be read is not refused: it is "not placed", with the reason in
words, and goes to step 3 to be pinned by three points (decision 4)."""

from __future__ import annotations

import io

import numpy as np
import pytest
import tifffile
from pyproj import Transformer

from geo import geotiff
from geo.bilinear import ControlPoint
from geo.geotiff import NO_COORDINATES, Placed, Unplaced, placement, placement_of_tiff

WIDTH, HEIGHT = 200, 100

#: GeoKey ids (OGC GeoTIFF 1.1): the model type, the raster type, the geographic and projected
#: systems.
MODEL_TYPE, RASTER_TYPE, GEOGRAPHIC, PROJECTED = 1024, 1025, 2048, 3072
PROJECTED_MODEL, GEOGRAPHIC_MODEL, PIXEL_IS_AREA, PIXEL_IS_POINT, USER_DEFINED = 1, 2, 1, 2, 32767


def _keys(*pairs: tuple[int, int]) -> tuple[int, ...]:
    """A GeoKeyDirectory: its header (version 1, revision 1.0, the count), then each key's id,
    location 0 (the value inline), count 1 and value."""
    out = [1, 1, 0, len(pairs)]
    for key, value in pairs:
        out += [key, 0, 1, value]
    return tuple(out)


def _geotiff(*, scale=None, tiepoint=None, transformation=None, keys=None) -> bytes:  # type: ignore[no-untyped-def]
    tags = []
    if scale is not None:
        tags.append((33550, "d", 3, scale, False))
    if tiepoint is not None:
        tags.append((33922, "d", 6, tiepoint, False))
    if transformation is not None:
        tags.append((34264, "d", 16, transformation, False))
    if keys is not None:
        tags.append((34735, "H", len(keys), keys, False))
    out = io.BytesIO()
    pixels = np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
    tifffile.imwrite(out, pixels, photometric="rgb", extratags=tags)
    return out.getvalue()


def _placed(data: bytes) -> tuple[ControlPoint, ...]:
    with tifffile.TiffFile(io.BytesIO(data)) as tif:
        said = placement_of_tiff(tif.pages[0])
    assert isinstance(said, Placed), said
    return said.corners


def _expected(epsg: int, corners_xy: list[tuple[float, float]]) -> list[tuple[float, float]]:
    to_wgs84 = Transformer.from_crs(f"EPSG:{epsg}", "EPSG:4326", always_xy=True)
    return [to_wgs84.transform(x, y) for x, y in corners_xy]


def _assert_corners(corners: tuple[ControlPoint, ...], lonlat: list[tuple[float, float]]) -> None:
    # TL, TR, BR, BL: the image's own corners, its pixel edges.
    assert [(c.px, c.py) for c in corners] == [(0, 0), (WIDTH, 0), (WIDTH, HEIGHT), (0, HEIGHT)]
    for corner, (lon, lat) in zip(corners, lonlat, strict=True):
        assert corner.lon == pytest.approx(lon, abs=1e-9)
        assert corner.lat == pytest.approx(lat, abs=1e-9)


def test_a_british_national_grid_plan_is_placed_from_its_tie_point_and_scale() -> None:
    data = _geotiff(
        scale=(2.0, 2.0, 0.0),
        tiepoint=(0, 0, 0, 400000.0, 300000.0, 0),
        keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (RASTER_TYPE, PIXEL_IS_AREA), (PROJECTED, 27700)),
    )
    corners_xy = [(400000, 300000), (400400, 300000), (400400, 299800), (400000, 299800)]
    _assert_corners(_placed(data), _expected(27700, corners_xy))


def test_a_tie_point_away_from_the_first_pixel_is_read_as_that_pixel() -> None:
    # Pixel (50, 20)'s corner at (400100, 299960), 2 m a pixel: the image's top left is 100 m west
    # and 40 m north of it.
    data = _geotiff(
        scale=(2.0, 2.0, 0.0),
        tiepoint=(50, 20, 0, 400100.0, 299960.0, 0),
        keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (RASTER_TYPE, PIXEL_IS_AREA), (PROJECTED, 27700)),
    )
    corners_xy = [(400000, 300000), (400400, 300000), (400400, 299800), (400000, 299800)]
    _assert_corners(_placed(data), _expected(27700, corners_xy))


def test_pixel_is_point_moves_the_edges_half_a_pixel_out() -> None:
    # The tie point names the first pixel's centre, so the image's edge is half a pixel beyond it.
    data = _geotiff(
        scale=(2.0, 2.0, 0.0),
        tiepoint=(0, 0, 0, 400001.0, 299999.0, 0),
        keys=_keys(
            (MODEL_TYPE, PROJECTED_MODEL), (RASTER_TYPE, PIXEL_IS_POINT), (PROJECTED, 27700)
        ),
    )
    corners_xy = [(400000, 300000), (400400, 300000), (400400, 299800), (400000, 299800)]
    _assert_corners(_placed(data), _expected(27700, corners_xy))


def test_a_plan_in_longitude_and_latitude_is_placed_as_it_says() -> None:
    data = _geotiff(
        scale=(0.0001, 0.00005, 0.0),
        tiepoint=(0, 0, 0, -1.5, 54.25, 0),
        keys=_keys(
            (MODEL_TYPE, GEOGRAPHIC_MODEL), (RASTER_TYPE, PIXEL_IS_AREA), (GEOGRAPHIC, 4326)
        ),
    )
    lonlat = [(-1.5, 54.25), (-1.48, 54.25), (-1.48, 54.245), (-1.5, 54.245)]
    _assert_corners(_placed(data), lonlat)


def test_a_turned_plan_is_placed_from_its_transformation() -> None:
    # 2 m a pixel, turned: x = 400000 + 1.6 i + 1.2 j, y = 300000 + 1.2 i - 1.6 j.
    matrix = (1.6, 1.2, 0, 400000.0, 1.2, -1.6, 0, 300000.0, 0, 0, 0, 0, 0, 0, 0, 1)
    data = _geotiff(
        transformation=matrix,
        keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (RASTER_TYPE, PIXEL_IS_AREA), (PROJECTED, 27700)),
    )

    def at(i: float, j: float) -> tuple[float, float]:
        return 400000 + 1.6 * i + 1.2 * j, 300000 + 1.2 * i - 1.6 * j

    corners_xy = [at(0, 0), at(WIDTH, 0), at(WIDTH, HEIGHT), at(0, HEIGHT)]
    _assert_corners(_placed(data), _expected(27700, corners_xy))


@pytest.mark.parametrize(
    ("data", "why"),
    [
        (_geotiff(), "holds no map coordinates"),
        (
            _geotiff(scale=(2.0, 2.0, 0.0), tiepoint=(0, 0, 0, 400000.0, 300000.0, 0)),
            "do not say which coordinate system",
        ),
        (
            _geotiff(
                scale=(2.0, 2.0, 0.0),
                tiepoint=(0, 0, 0, 400000.0, 300000.0, 0),
                keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (PROJECTED, USER_DEFINED)),
            ),
            "a coordinate system of its own",
        ),
        (
            _geotiff(
                scale=(2.0, 2.0, 0.0),
                tiepoint=(0, 0, 0, 400000.0, 300000.0, 0),
                keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (PROJECTED, 29999)),
            ),
            "a coordinate system this service does not know (EPSG:29999)",
        ),
        (
            _geotiff(
                scale=(2.0, 2.0, 0.0),
                tiepoint=(0, 0, 0, 400000.0, 300000.0, 0),
                keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (PROJECTED, 32700)),
            ),
            "a coordinate system this service does not know (EPSG:32700)",
        ),
        (
            _geotiff(
                tiepoint=(0, 0, 0, 400000.0, 300000.0, 0),
                keys=_keys((MODEL_TYPE, PROJECTED_MODEL), (PROJECTED, 27700)),
            ),
            "holds no map coordinates",
        ),
    ],
    ids=[
        "no-tags",
        "no-system",
        "user-defined",
        "unknown-epsg",
        "untransformable-epsg",
        "tie-point-without-scale",
    ],
)
def test_a_plan_whose_coordinates_cannot_be_read_is_not_placed_and_says_why(
    data: bytes, why: str
) -> None:
    with tifffile.TiffFile(io.BytesIO(data)) as tif:
        said = placement_of_tiff(tif.pages[0])
    assert isinstance(said, Unplaced) and why in said.why, said


# --- malformed tags: not placed, never an error (M1); corners with no area: not placed (S3) ---


BNG = _keys((MODEL_TYPE, PROJECTED_MODEL), (PROJECTED, 27700))


@pytest.mark.parametrize(
    "tags",
    [
        # A GeoKeyDirectory whose count (3) runs past the one key it holds.
        {
            33550: (1.0, 1.0, 0.0),
            33922: (0, 0, 0, 400000.0, 300000.0, 0),
            34735: (1, 1, 0, 3, 3072, 0, 1, 27700),
        },
        # A ModelTransformation of four values where sixteen are due.
        {34264: (1.0, 0.0, 0.0, 400000.0), 34735: BNG},
        # A tie point of three values where six are due.
        {33550: (1.0, 1.0, 0.0), 33922: (0, 0, 0), 34735: BNG},
        # A pixel scale of one value.
        {33550: (1.0,), 33922: (0, 0, 0, 400000.0, 300000.0, 0), 34735: BNG},
    ],
    ids=["short-key-directory", "short-transformation", "short-tie-point", "short-scale"],
)
def test_malformed_tags_leave_the_plan_not_placed_and_raise_nothing(
    tags: dict[int, tuple[float, ...]],
) -> None:
    said = placement(tags, WIDTH, HEIGHT)
    assert isinstance(said, Unplaced) and said.why == NO_COORDINATES, said


@pytest.mark.parametrize(
    "tags",
    [
        # A pixel scale of nought: all four corners at the tie point.
        {33550: (0.0, 0.0, 0.0), 33922: (0, 0, 0, 400000.0, 300000.0, 0), 34735: BNG},
        # Nought one way: the corners on a line.
        {33550: (1.0, 0.0, 0.0), 33922: (0, 0, 0, 400000.0, 300000.0, 0), 34735: BNG},
        # A singular transformation: each row a multiple of the other, the corners on a line.
        {
            34264: (1.0, 2.0, 0.0, 400000.0, 2.0, 4.0, 0.0, 300000.0, 0, 0, 0, 0, 0, 0, 0, 1),
            34735: BNG,
        },
    ],
    ids=["scale-nought", "scale-nought-one-way", "singular-transformation"],
)
def test_corners_with_no_area_are_not_placed(tags: dict[int, tuple[float, ...]]) -> None:
    """S3: as GeoPDF leaves such a fit unplaced (`matrix_rank < 3`), so GeoTIFF: the route would
    otherwise store four control points with no area on the site."""
    said = placement(tags, WIDTH, HEIGHT)
    assert isinstance(said, Unplaced), said
    assert said.why == geotiff.NO_AREA
