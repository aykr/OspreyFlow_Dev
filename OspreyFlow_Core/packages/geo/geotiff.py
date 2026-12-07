"""A GeoTIFF plan placed from its own coordinates (SITE-STEP2, ADR-010 Amendment 3 decision 4).

Read from the GeoTIFF tags `tifffile` gives (OGC GeoTIFF 1.1): ModelPixelScale (33550) with
ModelTiepoint (33922), or ModelTransformation (34264), and the GeoKeyDirectory (34735) naming the
coordinate system by its EPSG code. The image's four corners, at its pixel edges, are turned into
WGS84 longitude and latitude by `pyproj`, and become the site's four control points (TL, TR, BR, BL,
`geo.bilinear`), as three points pinned by hand would. No GDAL (R106).

A plan whose coordinates cannot be read is never refused for it: it is `Unplaced`, with the reason
in words, and is pinned by three points instead.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from pyproj import CRS, Transformer
from pyproj.exceptions import CRSError, ProjError

from geo.bilinear import ControlPoint

_PIXEL_SCALE, _TIEPOINT, _TRANSFORMATION, _GEO_KEYS = 33550, 33922, 34264, 34735
_MODEL_TYPE, _RASTER_TYPE, _GEOGRAPHIC, _PROJECTED = 1024, 1025, 2048, 3072
_PROJECTED_MODEL, _GEOGRAPHIC_MODEL = 1, 2
_PIXEL_IS_POINT = 2
_USER_DEFINED = 32767

NO_COORDINATES = "The file holds no map coordinates."
NO_SYSTEM = "The file's map coordinates do not say which coordinate system they are in."
OWN_SYSTEM = "The file's map coordinates are in a coordinate system of its own, not an EPSG one."

OFF_THE_EARTH = "The file's map coordinates put it off the Earth's surface."
NO_AREA = (
    "The file's map coordinates give the plan no area: its corners fall on one point or one line."
)


def unknown_system(code: int) -> str:
    return f"The file names a coordinate system this service does not know (EPSG:{code})."


@dataclass(frozen=True)
class Placed:
    """The image's corners, TL, TR, BR, BL, at its pixel edges, in WGS84."""

    corners: tuple[ControlPoint, ControlPoint, ControlPoint, ControlPoint]


@dataclass(frozen=True)
class Unplaced:
    """Not placed from the file: `why`, in words, for the page to say."""

    why: str


def _geo_keys(directory: Sequence[int]) -> dict[int, int]:
    """The directory's inline short values (location 0): every key this module reads is one."""
    keys: dict[int, int] = {}
    count = directory[3] if len(directory) >= 4 else 0
    for n in range(count):
        key, location, _, value = directory[4 + 4 * n : 8 + 4 * n]
        if location == 0:
            keys[key] = value
    return keys


def _epsg(keys: dict[int, int]) -> int | Unplaced:
    model = keys.get(_MODEL_TYPE)
    code = keys.get(_GEOGRAPHIC if model == _GEOGRAPHIC_MODEL else _PROJECTED)
    if code is None:
        code = keys.get(_PROJECTED, keys.get(_GEOGRAPHIC))
    if code is None:
        return Unplaced(NO_SYSTEM)
    if code == _USER_DEFINED:
        return Unplaced(OWN_SYSTEM)
    return code


def placement(tags: dict[int, Any], width: int, height: int) -> Placed | Unplaced:
    """The plan's placement from its tag values (`tag id -> value`) and its size in pixels. Tags
    too short for what they hold, or of the wrong kind, leave it not placed (the SITE-STEP2
    review's M1), never an error: decision 4's "never refused for it"."""
    try:
        return _placement(tags, width, height)
    except (ValueError, IndexError, TypeError, OverflowError):
        return Unplaced(NO_COORDINATES)


def _has_area(points: list[tuple[float, float]]) -> bool:
    """The four corners in the model's plane enclose an area: the shoelace sum, taken from the first
    corner (so a large false easting loses no precision), against the square of the longest side."""
    x0, y0 = points[0]
    rel = [(x - x0, y - y0) for x, y in points]
    twice = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(rel, (*rel[1:], rel[0]), strict=True))
    side = max(
        math.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(rel, (*rel[1:], rel[0]), strict=True)
    )
    return math.isfinite(twice) and side > 0 and abs(twice) > 1e-9 * side * side


def _placement(tags: dict[int, Any], width: int, height: int) -> Placed | Unplaced:
    if _TRANSFORMATION in tags:
        m = [float(v) for v in tags[_TRANSFORMATION]]

        def model(i: float, j: float) -> tuple[float, float]:
            return m[0] * i + m[1] * j + m[3], m[4] * i + m[5] * j + m[7]

    elif _TIEPOINT in tags and _PIXEL_SCALE in tags:
        ti, tj, _, tx, ty, _ = (float(v) for v in tags[_TIEPOINT][:6])
        sx, sy = (float(v) for v in tags[_PIXEL_SCALE][:2])

        def model(i: float, j: float) -> tuple[float, float]:
            return tx + (i - ti) * sx, ty - (j - tj) * sy

    else:
        return Unplaced(NO_COORDINATES)
    if _GEO_KEYS not in tags:
        return Unplaced(NO_SYSTEM)
    keys = _geo_keys([int(v) for v in tags[_GEO_KEYS]])
    code = _epsg(keys)
    if isinstance(code, Unplaced):
        return code
    try:
        to_wgs84 = Transformer.from_crs(CRS.from_epsg(code), "EPSG:4326", always_xy=True)
    except (CRSError, ProjError):
        return Unplaced(unknown_system(code))
    # PixelIsPoint: the model names each pixel's centre, so an edge is half a pixel before it.
    shift = -0.5 if keys.get(_RASTER_TYPE) == _PIXEL_IS_POINT else 0.0
    edges = ((0, 0), (width, 0), (width, height), (0, height))
    # The review's S3: a scale of nought or a singular transformation puts the corners on one point
    # or one line; stored as control points they would place nothing.
    if not _has_area([model(px + shift, py + shift) for px, py in edges]):
        return Unplaced(NO_AREA)
    corners = []
    for px, py in ((0, 0), (width, 0), (width, height), (0, height)):
        try:
            lon, lat = to_wgs84.transform(*model(px + shift, py + shift), errcheck=True)
        except ProjError:
            return Unplaced(unknown_system(code))
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            return Unplaced(OFF_THE_EARTH)
        corners.append(ControlPoint(px=px, py=py, lon=lon, lat=lat))
    return Placed(corners=(corners[0], corners[1], corners[2], corners[3]))


def placement_of_tiff(page: Any) -> Placed | Unplaced:
    """`placement` of a `tifffile` page: its GeoTIFF tags' values and its size."""
    wanted = (_PIXEL_SCALE, _TIEPOINT, _TRANSFORMATION, _GEO_KEYS)
    tags = {tag: page.tags[tag].value for tag in wanted if tag in page.tags}
    return placement(tags, int(page.imagewidth), int(page.imagelength))
