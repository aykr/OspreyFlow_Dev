"""A GeoPDF plan placed from its own coordinates (SITE-STEP2, ADR-010 Amendment 3 decision 4).

Read from the chosen page's geospatial measure, as ISO 32000-2 12.10 has it: the page's `/VP`
viewports, each a `/BBox` on the page with a `/Measure` of `/Subtype /GEO`, whose `/GPTS` are
latitude and longitude paired with `/LPTS` in the viewport's unit square (the `/Bounds`, or the
whole square, when there are none), in the coordinate system its `/GCS` names by `/EPSG` or `/WKT`.
Where a page has several, the largest is read. The points are taken into the system's own plane by
`pyproj`, fitted to the drawn image's pixels (through the viewport and the page's crop box), and the
image's four corners, turned to WGS84, become the site's four control points, TL, TR, BR, BL, as a
GeoTIFF's do (`geo.geotiff`).

pdfium draws the page but gives no reading of a page's dictionaries, so the measure is read here
from the file's own objects, with no new library (R106): each `n g obj` in the file, and each object
packed in a Flate-compressed object stream, unpacked no further than `MAX_UNPACKED_BYTES`. The file
is a stranger's: nesting, references and unpacking are all bounded, and anything this reader does
not follow leaves the plan **not placed**, with the reason in words. It is never refused for it: it
is pinned by three points at step 3.
"""

from __future__ import annotations

import math
import re
import zlib
from dataclasses import dataclass
from typing import Any

import numpy as np
from pyproj import CRS, Transformer
from pyproj.exceptions import CRSError, ProjError

from geo.bilinear import ControlPoint
from geo.geotiff import NO_COORDINATES, NO_SYSTEM, OFF_THE_EARTH, Placed, Unplaced, unknown_system

#: The most bytes one compressed object stream is unpacked to, and twice this over the whole file.
MAX_UNPACKED_BYTES = 32 * 1024 * 1024
#: The deepest nesting of arrays and dictionaries read, and the most references followed in a row.
MAX_DEPTH = 32
#: The most pages walked in the page tree.
MAX_PAGES = 100_000

TURNED = "The PDF's page is turned, and map coordinates are not read from a turned page."
UNREADABLE_SYSTEM = "The file names its coordinate system in a way this service cannot read."

#: ISO 32000-2 12.10.1: the viewport's whole unit square, the default `/Bounds`.
_WHOLE_SQUARE = [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.0]


class Name(str):
    """A PDF name, without its `/`."""


@dataclass(frozen=True)
class Ref:
    num: int
    gen: int


class _Bad(Exception):
    """Something in the file this reader does not follow."""


_WHITE = b" \t\r\n\f\x00"
_DELIMS = b"()<>[]{}/%"
_REF = re.compile(rb"(\d{1,10})[ \t\r\n\f\x00]+(\d{1,5})[ \t\r\n\f\x00]+R(?![A-Za-z0-9])")
_NUMBER = re.compile(rb"[+-]?(?:\d+\.?\d*|\.\d+)")
_OBJ = re.compile(
    rb"(?<![0-9])(\d{1,10})[ \t\r\n\f\x00]+(\d{1,5})[ \t\r\n\f\x00]+obj(?![A-Za-z0-9])"
)
_TRAILER = re.compile(rb"trailer[ \t\r\n\f\x00]*(?=<<)")
_ESCAPES = {ord("n"): b"\n", ord("r"): b"\r", ord("t"): b"\t", ord("b"): b"\b", ord("f"): b"\f"}


class _Parser:
    """One PDF value at a time from `data`, from `pos`."""

    def __init__(self, data: bytes, pos: int) -> None:
        self.data = data
        self.pos = pos

    def skip(self) -> None:
        data, n = self.data, len(self.data)
        while self.pos < n:
            c = data[self.pos]
            if c in _WHITE:
                self.pos += 1
            elif c == 0x25:  # %: a comment, to the end of the line
                while self.pos < n and data[self.pos] not in b"\r\n":
                    self.pos += 1
            else:
                return

    def value(self, depth: int = 0) -> Any:
        if depth > MAX_DEPTH:
            raise _Bad
        self.skip()
        data, pos = self.data, self.pos
        if pos >= len(data):
            raise _Bad
        c = data[pos : pos + 1]
        if data.startswith(b"<<", pos):
            return self._dict(depth)
        if c == b"[":
            self.pos += 1
            out: list[Any] = []
            while True:
                self.skip()
                if data.startswith(b"]", self.pos):
                    self.pos += 1
                    return out
                out.append(self.value(depth + 1))
        if c == b"/":
            return self._name()
        if c == b"(":
            return self._literal()
        if c == b"<":
            end = data.find(b">", pos)
            if end < 0:
                raise _Bad
            hexed = bytes(b for b in data[pos + 1 : end] if b not in _WHITE)
            self.pos = end + 1
            return bytes.fromhex((hexed + b"0" * (len(hexed) % 2)).decode("ascii"))
        ref = _REF.match(data, pos)
        if ref is not None:
            self.pos = ref.end()
            return Ref(int(ref.group(1)), int(ref.group(2)))
        number = _NUMBER.match(data, pos)
        if number is not None:
            self.pos = number.end()
            text = number.group(0)
            return float(text) if b"." in text else int(text)
        for word, meant in ((b"true", True), (b"false", False), (b"null", None)):
            if data.startswith(word, pos):
                self.pos += len(word)
                return meant
        raise _Bad

    def _dict(self, depth: int) -> dict[str, Any]:
        self.pos += 2
        out: dict[str, Any] = {}
        while True:
            self.skip()
            if self.data.startswith(b">>", self.pos):
                self.pos += 2
                return out
            key = self.value(depth + 1)
            if not isinstance(key, Name):
                raise _Bad
            out[key] = self.value(depth + 1)

    def _name(self) -> Name:
        data, start = self.data, self.pos + 1
        end = start
        while end < len(data) and data[end] not in _WHITE and data[end] not in _DELIMS:
            end += 1
        self.pos = end
        raw = re.sub(rb"#([0-9A-Fa-f]{2})", lambda m: bytes([int(m.group(1), 16)]), data[start:end])
        return Name(raw.decode("latin-1"))

    def _literal(self) -> bytes:
        data, n = self.data, len(self.data)
        self.pos += 1
        out = bytearray()
        level = 1
        while self.pos < n:
            c = data[self.pos]
            self.pos += 1
            if c == 0x5C:  # a backslash: the next character as itself, or its escape
                if self.pos >= n:
                    break
                e = data[self.pos]
                self.pos += 1
                if e in _ESCAPES:
                    out += _ESCAPES[e]
                elif 0x30 <= e <= 0x37:
                    digits = bytes([e])
                    while len(digits) < 3 and self.pos < n and 0x30 <= data[self.pos] <= 0x37:
                        digits += data[self.pos : self.pos + 1]
                        self.pos += 1
                    out.append(int(digits, 8) & 0xFF)
                elif e not in b"\r\n":
                    out.append(e)
                continue
            if c == 0x28:
                level += 1
            elif c == 0x29:
                level -= 1
                if level == 0:
                    return bytes(out)
            out.append(c)
        raise _Bad


def _inflate(raw: bytes, limit: int = MAX_UNPACKED_BYTES) -> bytes | None:
    """`raw` unpacked (Flate), or `None` when it is not Flate or would unpack past `limit`."""
    try:
        unpacker = zlib.decompressobj()
        out = unpacker.decompress(raw, limit + 1)
    except zlib.error:
        return None
    return None if len(out) > limit else out


class _File:
    """The file's objects by number: each `n g obj`, the last of a number winning (a later update
    replaces an earlier one), then each packed in an object stream that no direct one names."""

    def __init__(self, data: bytes) -> None:
        self.data = data
        self.objects: dict[int, Any] = {}
        streams: list[tuple[dict[str, Any], bytes]] = []
        for match in _OBJ.finditer(data):
            parser = _Parser(data, match.end())
            try:
                value = parser.value()
            except (_Bad, ValueError, IndexError, RecursionError):
                continue
            self.objects[int(match.group(1))] = value
            if isinstance(value, dict) and value.get("Type") == "ObjStm":
                stream = self._stream(value, parser)
                if stream is not None:
                    streams.append((value, stream))
        budget = 2 * MAX_UNPACKED_BYTES
        for head, raw in streams:
            unpacked = self._unpacked(head, raw, min(budget, MAX_UNPACKED_BYTES))
            if unpacked is None:
                continue
            budget -= len(unpacked)
            self._unpack(head, unpacked)

    def _stream(self, head: dict[str, Any], parser: _Parser) -> bytes | None:
        data = self.data
        parser.skip()
        if not data.startswith(b"stream", parser.pos):
            return None
        start = parser.pos + 6
        start += (
            2
            if data.startswith(b"\r\n", start)
            else 1
            if data[start : start + 1] in (b"\n", b"\r")
            else 0
        )
        length = head.get("Length")
        if isinstance(length, int) and 0 <= length and start + length <= len(data):
            return data[start : start + length]
        end = data.find(b"endstream", start)
        return None if end < 0 else data[start:end].rstrip(b"\r\n")

    def _unpacked(self, head: dict[str, Any], raw: bytes, limit: int) -> bytes | None:
        if limit <= 0 or head.get("DecodeParms") is not None:
            return None
        filters = head.get("Filter")
        filters = filters if isinstance(filters, list) else [] if filters is None else [filters]
        if filters == []:
            return raw[:limit] if len(raw) <= limit else None
        if filters != ["FlateDecode"]:
            return None
        return _inflate(raw, limit)

    def _unpack(self, head: dict[str, Any], unpacked: bytes) -> None:
        count, first = head.get("N"), head.get("First")
        if (
            not isinstance(count, int)
            or not isinstance(first, int)
            or not 0 <= first <= len(unpacked)
        ):
            return
        parser = _Parser(unpacked[:first], 0)
        pairs: list[tuple[int, int]] = []
        try:
            for _ in range(min(count, first)):
                number, offset = parser.value(), parser.value()
                if not isinstance(number, int) or not isinstance(offset, int):
                    return
                pairs.append((number, offset))
        except (_Bad, ValueError, IndexError):
            return
        for number, offset in pairs:
            if number in self.objects:
                continue
            try:
                self.objects[number] = _Parser(unpacked, first + offset).value()
            except (_Bad, ValueError, IndexError, RecursionError):
                continue

    def get(self, value: Any) -> Any:
        """`value`, its reference followed (no further than `MAX_DEPTH` in a row)."""
        for _ in range(MAX_DEPTH):
            if not isinstance(value, Ref):
                return value
            value = self.objects.get(value.num)
        raise _Bad

    def root(self) -> dict[str, Any] | None:
        found: Any = None
        for match in _TRAILER.finditer(self.data):
            try:
                trailer = _Parser(self.data, match.end()).value()
            except (_Bad, ValueError, IndexError, RecursionError):
                continue
            if isinstance(trailer, dict) and "Root" in trailer:
                found = trailer["Root"]
        for value in self.objects.values():
            if (
                found is None
                and isinstance(value, dict)
                and value.get("Type") == "XRef"
                and "Root" in value
            ):
                found = value["Root"]
        catalog = self.get(found) if found is not None else None
        if not isinstance(catalog, dict):
            catalogs = [
                v
                for v in self.objects.values()
                if isinstance(v, dict) and v.get("Type") == "Catalog"
            ]
            catalog = catalogs[-1] if catalogs else None
        return catalog

    def page(self, index: int) -> dict[str, Any] | None:
        """The page at `index` (from 0) by the page tree's own order."""
        catalog = self.root()
        if catalog is None:
            return None
        stack: list[Any] = [catalog.get("Pages")]
        seen: set[int] = set()
        walked = 0
        while stack and walked < MAX_PAGES:
            ref = stack.pop()
            if isinstance(ref, Ref):
                if ref.num in seen:
                    continue
                seen.add(ref.num)
            node = self.get(ref)
            if not isinstance(node, dict):
                continue
            kids = self.get(node.get("Kids"))
            if node.get("Type") == "Pages" or (
                node.get("Type") != "Page" and isinstance(kids, list)
            ):
                if isinstance(kids, list):
                    stack.extend(reversed(kids))
                continue
            if walked == index:
                return node
            walked += 1
        return None


def _numbers(file: _File, value: Any) -> list[float] | None:
    value = file.get(value)
    if not isinstance(value, list):
        return None
    out = []
    for item in value:
        item = file.get(item)
        if isinstance(item, bool) or not isinstance(item, int | float) or not math.isfinite(item):
            return None
        out.append(float(item))
    return out


def _measure(file: _File, page: dict[str, Any]) -> tuple[list[float], dict[str, Any]] | None:
    """The page's largest GEO viewport: its box (x0, y0, x1, y1) and its measure."""
    viewports = file.get(page.get("VP"))
    best: tuple[float, list[float], dict[str, Any]] | None = None
    for viewport in viewports if isinstance(viewports, list) else []:
        viewport = file.get(viewport)
        if not isinstance(viewport, dict):
            continue
        measure = file.get(viewport.get("Measure"))
        box = _numbers(file, viewport.get("BBox"))
        if (
            not isinstance(measure, dict)
            or measure.get("Subtype") != "GEO"
            or box is None
            or len(box) != 4
        ):
            continue
        x0, x1 = sorted((box[0], box[2]))
        y0, y1 = sorted((box[1], box[3]))
        area = (x1 - x0) * (y1 - y0)
        if area > 0 and (best is None or area > best[0]):
            best = (area, [x0, y0, x1, y1], measure)
    return None if best is None else (best[1], best[2])


def _system(file: _File, measure: dict[str, Any]) -> CRS | Unplaced:
    gcs = file.get(measure.get("GCS"))
    if not isinstance(gcs, dict):
        return Unplaced(NO_SYSTEM)
    code = file.get(gcs.get("EPSG"))
    if isinstance(code, int) and not isinstance(code, bool):
        try:
            return CRS.from_epsg(code)
        except (CRSError, ProjError):
            return Unplaced(unknown_system(code))
    wkt = file.get(gcs.get("WKT"))
    if isinstance(wkt, bytes):
        try:
            return CRS.from_wkt(wkt.decode("latin-1"))
        except (CRSError, ProjError):
            return Unplaced(UNREADABLE_SYSTEM)
    return Unplaced(NO_SYSTEM)


def _placement(
    data: bytes,
    index: int,
    crop: tuple[float, float, float, float],
    rotation: int,
    width: int,
    height: int,
) -> Placed | Unplaced:
    file = _File(data)
    page = file.page(index)
    found = None if page is None else _measure(file, page)
    if found is None:
        return Unplaced(NO_COORDINATES)
    (bx0, by0, bx1, by1), measure = found
    gpts = _numbers(file, measure.get("GPTS"))
    lpts = (
        _numbers(file, measure["LPTS"])
        if "LPTS" in measure
        else _numbers(file, measure.get("Bounds"))
    )
    if lpts is None and "LPTS" not in measure and "Bounds" not in measure:
        lpts = _WHOLE_SQUARE
    if gpts is None or lpts is None or len(gpts) != len(lpts) or len(gpts) < 6 or len(gpts) % 2:
        return Unplaced(NO_COORDINATES)
    if rotation % 360:
        return Unplaced(TURNED)
    system = _system(file, measure)
    if isinstance(system, Unplaced):
        return system
    geodetic = system.geodetic_crs or system
    lat, lon = np.array(gpts[0::2]), np.array(gpts[1::2])
    if system.is_projected:
        mx, my = Transformer.from_crs(geodetic, system, always_xy=True).transform(
            lon, lat, errcheck=True
        )
        model_to_wgs84 = Transformer.from_crs(system, "EPSG:4326", always_xy=True)
    else:
        mx, my = lon, lat
        model_to_wgs84 = Transformer.from_crs(geodetic, "EPSG:4326", always_xy=True)
    # The unit square to the viewport's box on the page (y up), then to the drawn image's pixels.
    left, bottom, right, top = crop
    u, v = np.array(lpts[0::2]), np.array(lpts[1::2])
    x = bx0 + u * (bx1 - bx0)
    y = by0 + v * (by1 - by0)
    px = (x - left) * width / (right - left)
    py = (top - y) * height / (top - bottom)
    design = np.column_stack([px, py, np.ones_like(px)])
    if np.linalg.matrix_rank(design) < 3:
        return Unplaced(NO_COORDINATES)
    fit_x = np.linalg.lstsq(design, np.asarray(mx, dtype=float), rcond=None)[0]
    fit_y = np.linalg.lstsq(design, np.asarray(my, dtype=float), rcond=None)[0]
    corners = []
    for cx, cy in ((0, 0), (width, 0), (width, height), (0, height)):
        at = np.array([cx, cy, 1.0])
        lon_c, lat_c = model_to_wgs84.transform(float(at @ fit_x), float(at @ fit_y), errcheck=True)
        if not (
            math.isfinite(lon_c)
            and math.isfinite(lat_c)
            and -180 <= lon_c <= 180
            and -90 <= lat_c <= 90
        ):
            return Unplaced(OFF_THE_EARTH)
        corners.append(ControlPoint(px=cx, py=cy, lon=lon_c, lat=lat_c))
    return Placed(corners=(corners[0], corners[1], corners[2], corners[3]))


def placement_of_pdf(
    data: bytes,
    page: int,
    crop: tuple[float, float, float, float],
    rotation: int,
    width: int,
    height: int,
) -> Placed | Unplaced:
    """Page `page`'s (from 1) placement: `crop` its crop box in points (left, bottom, right, top),
    `rotation` its turn in degrees, `width` and `height` the image it was drawn as, in pixels."""
    try:
        return _placement(data, page - 1, crop, rotation, width, height)
    except (ProjError, CRSError):
        return Unplaced(OFF_THE_EARTH)
    except Exception:  # noqa: BLE001 - a stranger's file: a measure not read is a plan not placed, never a refusal
        return Unplaced(NO_COORDINATES)
