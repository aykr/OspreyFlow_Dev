"""A PNG writer on the standard library alone (SITE-STEP2, ADR-010 Amendment 3 decision 5).

A site plan drawn on the server (a PDF page rendered by `pypdfium2`, a GeoTIFF's raster read by
`tifffile`) is kept as a PNG, the one image format the site's proxy route and the map both read
(`image_dimensions`). Writing it here, with `zlib`, adds no image library: 8-bit grey, RGB or RGBA,
every scanline filter type 0, no interlace. Anything else is refused by name, never converted on a
guess.
"""

from __future__ import annotations

import struct
import zlib

import numpy as np

_SIGNATURE = b"\x89PNG\r\n\x1a\n"
#: Channels -> the PNG colour type: grey (0), truecolour (2), truecolour with alpha (6).
_COLOUR_TYPE = {1: 0, 3: 2, 4: 6}


class PngRefused(ValueError):
    """The pixels are of a shape or kind this writer does not write."""


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def encode_png(pixels: np.ndarray, *, level: int = 6) -> bytes:
    """`pixels`, `uint8`, as (height, width) or (height, width, channels) with 1, 3 or 4
    channels, as PNG bytes."""
    if pixels.dtype != np.uint8:
        raise PngRefused(f"only 8-bit pixels are written, not {pixels.dtype}")
    if pixels.ndim == 2:
        pixels = pixels[:, :, np.newaxis]
    if pixels.ndim != 3 or pixels.shape[2] not in _COLOUR_TYPE:
        raise PngRefused(f"pixels of shape {pixels.shape} are not grey, RGB or RGBA")
    height, width, channels = pixels.shape
    if height == 0 or width == 0:
        raise PngRefused("an image with no pixels is not written")
    header = struct.pack(">IIBBBBB", width, height, 8, _COLOUR_TYPE[channels], 0, 0, 0)
    rows = np.ascontiguousarray(pixels).reshape(height, width * channels)
    # Each scanline led by its filter type, 0 (none).
    scanlines = np.concatenate([np.zeros((height, 1), dtype=np.uint8), rows], axis=1)
    data = zlib.compress(scanlines.tobytes(), level)
    return _SIGNATURE + _chunk(b"IHDR", header) + _chunk(b"IDAT", data) + _chunk(b"IEND", b"")
