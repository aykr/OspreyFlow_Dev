"""`geo.site_plan_file` (SITE-STEP2, ADR-010 Amendment 3 decisions 1 to 4): the plan a person sends at Add
a site's step 2, read by its bytes (never its name or content type), checked against the caps, and drawn
as the one image the site keeps: a PNG or JPEG as sent, a PDF's chosen page or a TIFF as a PNG. A
GeoTIFF comes back placed (`geo.geotiff`); anything the reader cannot take is refused in words before
anything is stored.

The PDFs here are written by hand (a page of known size, a black rectangle at a known place), so what
the renderer draws can be checked without a PDF library of the test's own."""

from __future__ import annotations

import io
import struct
import zlib

import numpy as np
import pytest
import tifffile

from geo import site_plan_file as spf
from geo.geotiff import Placed, Unplaced
from geo.image_dimensions import image_content_type, image_dimensions
from geo.png_write import encode_png


def pdf(pages: list[tuple[int, int, tuple[int, int, int, int] | None]]) -> bytes:
    """A PDF of `pages`, each (width pt, height pt, a black rectangle x, y, w, h in points or None)."""
    objects: list[bytes] = []
    kids = []
    for n, (w, h, rect) in enumerate(pages):
        body = b"0 g %d %d %d %d re f" % rect if rect else b""
        content_no = 3 + 2 * n + 1
        page_no = 3 + 2 * n
        kids.append(page_no)
        objects.append(
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Contents %d 0 R >>"
            % (w, h, content_no)
        )
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(body), body))
    head = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [%s] /Count %d >>"
        % (b" ".join(b"%d 0 R" % k for k in kids), len(kids)),
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for no, obj in enumerate(head + objects, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n%s\nendobj\n" % (no, obj))
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(offsets) + 1))
    for off in offsets:
        out.write(b"%010d 00000 n \n" % off)
    out.write(
        b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(offsets) + 1, xref)
    )
    return out.getvalue()


def _png(width: int, height: int) -> bytes:
    return encode_png(np.full((height, width, 3), 200, dtype=np.uint8))


def _pixels(png: bytes) -> np.ndarray:
    """The PNG's pixels by the specification (filter 0 rows, as `png_write` writes them)."""
    at, idat, header = 8, b"", b""
    while at < len(png):
        length = int.from_bytes(png[at : at + 4], "big")
        kind, body = png[at + 4 : at + 8], png[at + 8 : at + 8 + length]
        if kind == b"IHDR":
            header = body
        elif kind == b"IDAT":
            idat += body
        at += 12 + length
    width, height = (
        int.from_bytes(header[0:4], "big"),
        int.from_bytes(header[4:8], "big"),
    )
    channels = {0: 1, 2: 3, 6: 4}[header[9]]
    raw = np.frombuffer(zlib.decompress(idat), dtype=np.uint8).reshape(height, 1 + width * channels)
    return raw[:, 1:].reshape(height, width, channels)


# --- what is kept ---------------------------------------------------------------------------------


def test_a_png_is_kept_as_sent_and_not_placed() -> None:
    data = _png(30, 20)
    read = spf.read_plan(data)
    assert (read.kind, read.image, read.width, read.height, read.placement) == (
        "png",
        data,
        30,
        20,
        None,
    )


def test_a_pdf_page_is_drawn_as_a_png_of_the_page_with_its_marks_where_the_page_has_them() -> None:
    # 144 x 72 pt; a black square 36 pt from the left and 18 pt up, 18 pt a side.
    read = spf.read_plan(pdf([(144, 72, (36, 18, 18, 18))]))
    assert read.kind == "pdf" and read.pages == 1
    assert image_content_type(read.image) == "image/png"
    assert image_dimensions(read.image) == (read.width, read.height)
    scale = read.width / 144
    assert read.width == 300 and read.height == 150  # 150 pixels to the inch
    pixels = _pixels(read.image)[:, :, :3].astype(int)
    inside = pixels[int((72 - 27) * scale), int(45 * scale)]
    outside = pixels[int(10 * scale), int(10 * scale)]
    assert inside.max() < 60 and outside.min() > 200, (inside, outside)
    assert isinstance(read.placement, Unplaced)


def test_the_chosen_page_is_the_one_drawn() -> None:
    data = pdf([(144, 72, None), (72, 144, (0, 0, 72, 144))])
    first, second = spf.read_plan(data, page=1), spf.read_plan(data, page=2)
    assert (first.width, first.height) == (300, 150) and (
        second.width,
        second.height,
    ) == (150, 300)
    assert _pixels(second.image)[:, :, :3].max() < 60, "page 2 is the black one"
    assert _pixels(first.image)[:, :, :3].min() > 200


def test_a_large_page_is_drawn_no_more_than_eight_thousand_pixels_on_its_longer_side() -> None:
    # An A0 sheet at 150 to the inch would be 7016 x 4961; a sheet 4 m long would be far past the cap.
    read = spf.read_plan(pdf([(11339, 2835, None)]))
    assert max(read.width, read.height) == spf.MAX_SIDE_PX == 8000


def _tiff(pixels: np.ndarray, **kw: object) -> bytes:
    out = io.BytesIO()
    tifffile.imwrite(out, pixels, **kw)  # type: ignore[arg-type]
    return out.getvalue()


def test_a_tiff_is_drawn_as_a_png_and_placed_from_its_tags() -> None:
    keys = (1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 27700)
    data = _tiff(
        np.zeros((40, 60, 3), dtype=np.uint8),
        photometric="rgb",
        compression="zlib",
        extratags=[(33550, "d", 3, (1.0, 1.0, 0.0), False),
                   (33922, "d", 6, (0, 0, 0, 400000.0, 300000.0, 0), False),
                   (34735, "H", len(keys), keys, False)],
    )  # fmt: skip
    read = spf.read_plan(data)
    assert (read.kind, read.width, read.height) == ("tiff", 60, 40)
    assert image_content_type(read.image) == "image/png"
    assert isinstance(read.placement, Placed)


def test_a_grey_tiff_and_one_without_tags_are_drawn_and_not_placed() -> None:
    read = spf.read_plan(_tiff(np.full((10, 12), 9, dtype=np.uint8)))
    assert (read.width, read.height) == (12, 10)
    assert isinstance(read.placement, Unplaced)
    assert int(_pixels(read.image).max()) == 9


# --- what is refused, in words, before anything is stored ----------------------------------------


def _refused(data: bytes, **kw: int) -> spf.PlanRefused:
    with pytest.raises(spf.PlanRefused) as refused:
        spf.read_plan(data, **kw)
    assert refused.value.words.strip(), "said in words"
    return refused.value


def test_a_file_over_fifty_megabytes_is_refused_by_its_size() -> None:
    over = _png(4, 4) + b"\0" * (spf.MAX_PLAN_BYTES - len(_png(4, 4)) + 1)
    assert len(over) == 50 * 1024 * 1024 + 1
    assert _refused(over).code == "plan_too_large"
    assert spf.read_plan(over[:-1]).kind == "png", "exactly 50 MB is taken"


@pytest.mark.parametrize(
    "data",
    [
        b"GIF89a....",
        b"<svg xmlns='http://www.w3.org/2000/svg'/>",
        b"PK\x03\x04 a DWG in a zip",
        b"",
    ],
    ids=["gif", "svg", "zip", "empty"],
)
def test_a_file_that_is_no_plan_this_service_reads_is_refused_whatever_its_name(
    data: bytes,
) -> None:
    assert _refused(data).code == "not_a_plan"


def test_a_page_past_the_end_is_refused_with_the_count() -> None:
    refused = _refused(pdf([(72, 72, None), (72, 72, None)]), page=3)
    assert (
        refused.code == "no_such_page" and "2 pages" in refused.words and "1 to 2" in refused.words
    )
    assert _refused(pdf([(72, 72, None)]), page=0).code == "no_such_page"


def test_a_pdf_that_cannot_be_opened_is_refused() -> None:
    assert _refused(b"%PDF-1.4\nthis is not a PDF at all").code == "unreadable_pdf"


def test_a_tiff_compressed_in_a_way_this_service_cannot_read_is_refused() -> None:
    """LZW, as many GIS exports write it, needs the `imagecodecs` this build does not ship: the file is
    written uncompressed and its Compression tag (259) then says LZW (5), the shape such a file has."""
    data = bytearray(_tiff(np.zeros((8, 8), dtype=np.uint8)))
    with tifffile.TiffFile(io.BytesIO(bytes(data))) as tif:
        at = tif.pages.first.tags[259].valueoffset
    data[at : at + 2] = (5).to_bytes(2, "little")
    refused = _refused(bytes(data))
    assert refused.code == "tiff_not_drawable" and "Deflate" in refused.words


def test_a_sixteen_bit_tiff_is_refused_not_shrunk() -> None:
    assert _refused(_tiff(np.zeros((8, 8), dtype=np.uint16))).code == "tiff_not_drawable"


def _ifd_claiming(width: int, height: int) -> bytes:
    """A little-endian TIFF whose one IFD claims `width` x `height` 8-bit grey pixels, uncompressed,
    in one strip, and holds none of them: the strip's offset points past the end of the file. Any
    read of a pixel fails; only the header is there to be read."""
    entries = [
        (256, 4, 1, width),  # ImageWidth, LONG
        (257, 4, 1, height),  # ImageLength
        (258, 3, 1, 8),  # BitsPerSample
        (259, 3, 1, 1),  # Compression: none
        (262, 3, 1, 1),  # Photometric: black is zero
        (273, 4, 1, 1_000_000),  # StripOffsets: past the end
        (277, 3, 1, 1),  # SamplesPerPixel
        (278, 4, 1, height),  # RowsPerStrip
        (279, 4, 1, width * height % 2**32),  # StripByteCounts
    ]
    ifd = struct.pack("<H", len(entries))
    for tag, kind, count, value in entries:
        ifd += struct.pack("<HHI", tag, kind, count) + (
            struct.pack("<HH", value, 0) if kind == 3 else struct.pack("<I", value)
        )
    return b"II*\x00" + struct.pack("<I", 8) + ifd + struct.pack("<I", 0)


def test_a_tiff_over_the_pixel_cap_is_refused_before_it_is_read() -> None:
    """At the real cap (S2): an IFD claiming 10,001 x 10,000 pixels, with no pixel in the file, is
    refused for its size. Were the pixels read first, the read would fail another way."""
    assert spf.MAX_PLAN_PIXELS == 100_000_000
    refused = _refused(_ifd_claiming(10_001, 10_000))
    assert refused.code == "tiff_too_large" and "100,010,000" in refused.words
    # And at the cap exactly, not refused for its size: the pixels' absence is then what is said.
    assert _refused(_ifd_claiming(10_000, 10_000)).code == "tiff_not_drawable"


@pytest.mark.parametrize("kind", ["png", "jpeg"])
def test_a_png_or_jpeg_over_the_pixel_cap_is_refused_from_its_header(kind: str) -> None:
    """S1: the same cap as a TIFF's, read from the header alone: a PNG whose header claims
    100,000 x 100,000 pixels, with no image data, and a JPEG whose frame says as much."""
    if kind == "png":
        data = encode_png(np.zeros((1, 1, 3), dtype=np.uint8))
        data = data[:16] + struct.pack(">II", 100_000, 100_000) + data[24:]
    else:
        data = (
            b"\xff\xd8\xff\xc0\x00\x11\x08" + struct.pack(">HH", 50_000, 2_001) + b"\x03" + bytes(9)
        )
    refused = _refused(data)
    assert refused.code == "image_too_large", refused.words
    assert "100,000,000" in refused.words
    # One at the cap is taken.
    at_cap = encode_png(np.zeros((1, 1, 3), dtype=np.uint8))
    at_cap = at_cap[:16] + struct.pack(">II", 10_000, 10_000) + at_cap[24:]
    assert (spf.read_plan(at_cap).width, spf.read_plan(at_cap).height) == (10_000, 10_000)


# --- a damaged TIFF is refused in words, never a server error (M1) -------------------------------


def _strip_tiff(compression: str | None) -> tuple[bytearray, int, int]:
    """An RGB TIFF of noise (so its strip does not compress away), with its first strip's offset and
    length; its IFD is ahead of the strip, so cutting the strip leaves the IFD whole."""
    pixels = np.random.default_rng(7).integers(0, 255, size=(100, 100, 3), dtype=np.uint8)
    data = _tiff(pixels, photometric="rgb", compression=compression, rowsperstrip=100)
    with tifffile.TiffFile(io.BytesIO(data)) as tif:
        page = tif.pages.first
        offset, length = int(page.dataoffsets[0]), int(page.databytecounts[0])
    (ifd_at,) = struct.unpack("<I", data[4:8])
    assert ifd_at < offset, "the IFD must come before the strip for the cut to leave it whole"
    return bytearray(data), offset, length


def test_a_deflated_tiff_with_a_damaged_strip_is_refused_in_words() -> None:
    data, offset, length = _strip_tiff("zlib")
    data[offset + length // 2 : offset + length // 2 + 40] = bytes(40)
    refused = _refused(bytes(data))
    assert refused.code == "tiff_not_drawable" and refused.words == spf.TIFF_DAMAGED


def test_a_deflated_tiff_cut_short_is_refused_in_words() -> None:
    data, offset, length = _strip_tiff("zlib")
    refused = _refused(bytes(data[: offset + length // 2]))
    assert refused.code == "tiff_not_drawable" and refused.words == spf.TIFF_DAMAGED


def test_an_uncompressed_tiff_cut_short_is_refused_in_words() -> None:
    data, offset, _ = _strip_tiff(None)
    refused = _refused(bytes(data[: offset + 100]))
    assert refused.code == "tiff_not_drawable" and refused.words == spf.TIFF_DAMAGED


def test_a_tiff_whose_geotiff_tags_are_malformed_is_drawn_and_not_placed() -> None:
    """M1, end to end: a tie point of three values where six are due is not a refusal and not an
    error; the plan is drawn, and left unplaced for three points."""
    keys = (1, 1, 0, 1, 3072, 0, 1, 27700)
    data = _tiff(
        np.zeros((10, 12, 3), dtype=np.uint8),
        photometric="rgb",
        extratags=[(33550, "d", 3, (1.0, 1.0, 0.0), False),
                   (33922, "d", 3, (0, 0, 0), False),
                   (34735, "H", len(keys), keys, False)],
    )  # fmt: skip
    read = spf.read_plan(data)
    assert (read.width, read.height) == (12, 10)
    assert isinstance(read.placement, Unplaced)



# --- C-0137b: a PDF's pages and their titles, for step 2's list -------------------------------------


def titled_pdf(pages: list[tuple[str | None, str | None]]) -> bytes:
    """A PDF of letter-sized pages, each (its outline entry's title or None, its first line of text or
    None): the outline is written only when a page has an entry, as a CAD export's sheet list is."""
    n = len(pages)
    # Objects: 1 catalog, 2 pages, 3 font, then per page (page, content), then the outline and its items.
    page_no = [4 + 2 * i for i in range(n)]
    entries = [(i, title) for i, (title, _) in enumerate(pages) if title is not None]
    outlines_no = 4 + 2 * n
    item_no = [outlines_no + 1 + k for k in range(len(entries))]
    objects: dict[int, bytes] = {}
    catalog = b"<< /Type /Catalog /Pages 2 0 R" + (b" /Outlines %d 0 R" % outlines_no if entries else b"") + b" >>"
    objects[1] = catalog
    objects[2] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b" ".join(b"%d 0 R" % k for k in page_no), n)
    objects[3] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
    for i, (_, text) in enumerate(pages):
        body = b"BT /F1 18 Tf 36 700 Td (%s) Tj ET" % text.encode() if text else b""
        objects[page_no[i]] = (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> "
            b"/Contents %d 0 R >>" % (page_no[i] + 1)
        )
        objects[page_no[i] + 1] = b"<< /Length %d >>\nstream\n%s\nendstream" % (len(body), body)
    if entries:
        objects[outlines_no] = b"<< /Type /Outlines /First %d 0 R /Last %d 0 R /Count %d >>" % (item_no[0], item_no[-1], len(entries))
        for k, (i, title) in enumerate(entries):
            links = b""
            if k > 0:
                links += b" /Prev %d 0 R" % item_no[k - 1]
            if k < len(entries) - 1:
                links += b" /Next %d 0 R" % item_no[k + 1]
            objects[item_no[k]] = b"<< /Title (%s) /Parent %d 0 R /Dest [%d 0 R /Fit]%s >>" % (
                title.encode(), outlines_no, page_no[i], links)  # fmt: skip
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = {}
    for no in sorted(objects):
        offsets[no] = out.tell()
        out.write(b"%d 0 obj\n%s\nendobj\n" % (no, objects[no]))
    xref = out.tell()
    size = max(objects) + 1
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % size)
    for no in range(1, size):
        out.write(b"%010d 00000 n \n" % offsets[no])
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (size, xref))
    return out.getvalue()


def test_a_pdf_s_pages_are_titled_from_its_outline_else_its_first_line() -> None:
    """C-0137b: each page's title is the outline entry pointing at it; else the page's first line of
    text; else none. The page number is what the list sends."""
    data = titled_pdf([("Site layout", "Fenwick Moor Prison: site layout"), (None, "Wing F, ground floor"), (None, None)])
    assert spf.plan_pages(data) == [
        spf.PlanPage(page=1, title="Site layout"),
        spf.PlanPage(page=2, title="Wing F, ground floor"),
        spf.PlanPage(page=3, title=None),
    ]


def test_a_plan_that_is_not_a_pdf_has_no_pages_to_choose() -> None:
    assert spf.plan_pages(b"\x89PNG\r\n\x1a\n" + b"\0" * 20) is None
    assert spf.plan_pages(b"GIF89a") is None


def test_an_unreadable_pdf_is_refused_in_words() -> None:
    with pytest.raises(spf.PlanRefused) as refused:
        spf.plan_pages(b"%PDF-1.4\nnot a PDF")
    assert refused.value.code == "unreadable_pdf"


def test_a_long_title_is_cut_to_a_line_and_said_so() -> None:
    """A title is one line of at most 120 characters, ended with an ellipsis when cut (rule 2: never
    silently), so the list stays a list of lines."""
    long = "Wing F " + "x" * 200
    (only,) = spf.plan_pages(titled_pdf([(long, None)])) or []
    assert only.title is not None and len(only.title) == 120 and only.title.endswith("…")
