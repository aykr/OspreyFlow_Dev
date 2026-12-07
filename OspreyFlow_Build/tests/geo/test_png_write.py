"""`geo.png_write` (SITE-STEP2, ADR-010 Amendment 3 decision 5): a plan drawn on the server (a PDF page, a GeoTIFF) is
kept as a PNG written by the standard library alone, so no image library is added. Each case decodes what was written
by the PNG specification itself (each chunk's CRC, the IHDR fields, the inflated scanlines), not by the writer's own
code, and `image_dimensions` (the Conduit's existing reader) must read its size."""

from __future__ import annotations

import struct
import zlib

import numpy as np
import pytest
from geo.image_dimensions import image_content_type, image_dimensions
from geo.png_write import PngRefused, encode_png

SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _chunks(data: bytes) -> list[tuple[bytes, bytes]]:
    assert data.startswith(SIGNATURE)
    at, out = len(SIGNATURE), []
    while at < len(data):
        (length,) = struct.unpack(">I", data[at : at + 4])
        kind, body = data[at + 4 : at + 8], data[at + 8 : at + 8 + length]
        (crc,) = struct.unpack(">I", data[at + 8 + length : at + 12 + length])
        assert crc == zlib.crc32(kind + body), f"{kind!r}'s CRC"
        out.append((kind, body))
        at += 12 + length
    return out


def _decoded(data: bytes) -> tuple[int, int, int, int, np.ndarray]:
    """(width, height, bit depth, colour type, pixels) by the specification: filter type 0 on every row."""
    chunks = _chunks(data)
    kinds = [k for k, _ in chunks]
    assert kinds[0] == b"IHDR" and kinds[-1] == b"IEND"
    width, height, depth, colour, compression, filtering, interlace = struct.unpack(
        ">IIBBBBB", chunks[0][1]
    )
    assert (compression, filtering, interlace) == (0, 0, 0)
    raw = zlib.decompress(b"".join(body for kind, body in chunks if kind == b"IDAT"))
    channels = {0: 1, 2: 3, 6: 4}[colour]
    stride = width * channels
    rows = []
    for r in range(height):
        line = raw[r * (stride + 1) : (r + 1) * (stride + 1)]
        assert line[0] == 0, "filter type 0"
        rows.append(np.frombuffer(line[1:], dtype=np.uint8))
    return width, height, depth, colour, np.stack(rows).reshape(height, width, channels)


@pytest.mark.parametrize(
    ("shape", "colour"), [((3, 5), 0), ((3, 5, 3), 2), ((3, 5, 4), 6)]
)
def test_each_kind_of_pixels_is_written_as_the_specification_reads_it(
    shape: tuple[int, ...], colour: int
) -> None:
    pixels = (np.arange(int(np.prod(shape))) % 251).astype(np.uint8).reshape(shape)
    data = encode_png(pixels)
    width, height, depth, written_colour, read = _decoded(data)
    assert (width, height, depth, written_colour) == (5, 3, 8, colour)
    assert np.array_equal(read.reshape(shape), pixels)
    assert image_dimensions(data) == (5, 3) and image_content_type(data) == "image/png"


def test_a_single_grey_channel_given_as_a_third_axis_is_grey() -> None:
    pixels = np.full((2, 2, 1), 200, dtype=np.uint8)
    assert _decoded(encode_png(pixels))[3] == 0


@pytest.mark.parametrize(
    "pixels",
    [np.zeros((2, 2), dtype=np.uint16), np.zeros((2, 2, 2), dtype=np.uint8), np.zeros((0, 4), dtype=np.uint8),
     np.zeros((2,), dtype=np.uint8)],
    ids=["sixteen-bit", "two-channels", "empty", "one-axis"],
)  # fmt: skip
def test_what_it_cannot_write_is_refused_not_guessed(pixels: np.ndarray) -> None:
    with pytest.raises(PngRefused):
        encode_png(pixels)
