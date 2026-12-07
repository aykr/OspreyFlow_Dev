"""The plan sent at Add a site's step 2 (SITE-STEP2, ADR-010 Amendment 3 decisions 1 to 4).

Read by its bytes, never by its name or the content type a browser claims: a PDF, a PNG, a JPEG or
a TIFF. Checked against the caps and refused in words before anything is stored. Drawn as the one
image the site keeps: a PNG or JPEG as sent; a PDF's chosen page rendered by `pypdfium2` (R106, no
poppler), and a TIFF's raster read by `tifffile` (R106, no GDAL), each written as a PNG
(`geo.png_write`). A GeoTIFF comes back placed from its own tags (`geo.geotiff`), a GeoPDF from
its page's measure (`geo.geopdf`); a PDF or a TIFF whose coordinates cannot be read comes back
`Unplaced`, to be pinned by three points; a PNG or JPEG is not looked at for any.
"""

from __future__ import annotations

import io
import zlib
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from geo.geopdf import placement_of_pdf
from geo.geotiff import Placed, Unplaced, placement_of_tiff
from geo.image_dimensions import UnsupportedImageFormatError, image_dimensions
from geo.png_write import encode_png

#: Decision 3: the largest plan taken, 50 MB (the prototype's words), the Conduit's own cap.
MAX_PLAN_BYTES = 50 * 1024 * 1024
#: Decision 3: a page is drawn at 150 pixels to the inch, and never more than this on its
#: longer side.
MAX_SIDE_PX = 8000
PDF_PIXELS_PER_INCH = 150
#: Decision 3: a plan with more pixels than this is refused rather than shrunk: a TIFF before a
#: pixel is read, a PNG or JPEG from its header (the SITE-STEP2 review's S1), as every browser that
#: draws the site would otherwise be sent it.
MAX_PLAN_PIXELS = 100_000_000

#: The TIFF compressions read without an extra library: none, and Deflate (zlib) in both its codes.
_READABLE_COMPRESSION = {1, 8, 32946}
_PALETTE = 3

Kind = Literal["png", "jpeg", "pdf", "tiff"]


class PlanRefused(ValueError):
    """The plan is not taken: `code` for the Conduit's answer, `words` for the page."""

    def __init__(self, code: str, words: str) -> None:
        super().__init__(words)
        self.code = code
        self.words = words


@dataclass(frozen=True)
class PlanRead:
    """What the site keeps (`image`, its size) and, for a PDF or a TIFF, where it is
    (`placement`)."""

    kind: Kind
    image: bytes
    width: int
    height: int
    placement: Placed | Unplaced | None
    pages: int | None = None


TOO_LARGE = "The plan is larger than 50 MB. Send a smaller file: a PDF of the one page, say."
NOT_A_PLAN = (
    "The file is not a plan this service reads. Send a PDF, a PNG or JPEG image, or a GeoTIFF. "
    "A CAD drawing (DWG or DXF) is exported to PDF first."
)
UNREADABLE_PDF = "The PDF could not be opened. It may be damaged, or protected by a password."
TIFF_COMPRESSION = (
    "The TIFF is compressed in a way this service cannot read. Save it uncompressed or with "
    "Deflate (zlib) compression, then send it again."
)
TIFF_DAMAGED = (
    "The TIFF could not be read: it may be damaged or cut short. Save it again, then send it again."
)
TIFF_SAMPLES = (
    "The TIFF's pixels are not ones this service draws. Save it as an 8-bit greyscale, RGB or "
    "RGBA image, then send it again."
)


def no_such_page(page: int, count: int) -> str:
    pages = "1 page" if count == 1 else f"{count} pages"
    return (
        f"This PDF has {pages}: give a page from 1 to {count}."
        if count > 1
        else (f"This PDF has {pages}: give page 1.")
    )


def tiff_too_large(pixels: int) -> str:
    return (
        f"The TIFF has {pixels:,} pixels, more than the {MAX_PLAN_PIXELS:,} this service draws. "
        "Send a smaller image of the plan."
    )


def image_too_large(pixels: int) -> str:
    return (
        f"The image has {pixels:,} pixels, more than the {MAX_PLAN_PIXELS:,} this service draws. "
        "Send a smaller image of the plan."
    )


def _kind(data: bytes) -> Kind | None:
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8"):
        return "jpeg"
    if data[:4] in (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+"):
        return "tiff"
    return None


#: C-0137b: a page's title is one line, cut to this many characters with an ellipsis (rule 2:
#: said, not dropped), so step 2's list stays a list of lines.
MAX_TITLE_CHARS = 120


@dataclass(frozen=True)
class PlanPage:
    """One page of a PDF plan, for step 2's list (C-0137b): its number, from 1, which is what the
    list sends, and its title, `None` when the PDF gives it none."""

    page: int
    title: str | None


def _line(text: str) -> str | None:
    """`text`'s first non-blank line, at most `MAX_TITLE_CHARS`, or `None`."""
    for line in text.replace("\r", "\n").split("\n"):
        words = " ".join(line.split())
        if words:
            if len(words) <= MAX_TITLE_CHARS:
                return words
            return words[: MAX_TITLE_CHARS - 1] + "…"
    return None


def plan_pages(data: bytes) -> list[PlanPage] | None:
    """A PDF plan's pages and their titles (C-0137b; ADR-010 Amendment 3 decision 7), or `None`
    for a plan that is not a PDF. A page's title is the outline (bookmark) entry pointing at it,
    the first such, as a CAD export names its sheets; else the page's first line of text; else none.
    Nothing is drawn. An unreadable PDF is refused in words, as `read_plan` refuses it."""
    if _kind(data) != "pdf":
        return None
    import pypdfium2 as pdfium

    try:
        document = pdfium.PdfDocument(data)
    except pdfium.PdfiumError:
        raise PlanRefused("unreadable_pdf", UNREADABLE_PDF) from None
    try:
        count = len(document)
        outline: dict[int, str] = {}
        for mark in document.get_toc():
            dest = mark.get_dest()
            index = dest.get_index() if dest is not None else None
            title = _line(mark.get_title() or "")
            if index is not None and 0 <= index < count and title and index not in outline:
                outline[index] = title
        pages = []
        for index in range(count):
            title = outline.get(index)
            if title is None:
                sheet = document[index]
                try:
                    text = sheet.get_textpage()
                    try:
                        title = _line(text.get_text_range())
                    finally:
                        text.close()
                finally:
                    sheet.close()
            pages.append(PlanPage(page=index + 1, title=title))
        return pages
    finally:
        document.close()


def read_plan(data: bytes, *, page: int = 1) -> PlanRead:
    """`data`, the plan as sent, read and drawn; `page`, for a PDF, counted from 1."""
    if len(data) > MAX_PLAN_BYTES:
        raise PlanRefused("plan_too_large", TOO_LARGE)
    kind = _kind(data)
    if kind is None:
        raise PlanRefused("not_a_plan", NOT_A_PLAN)
    if kind == "pdf":
        return _pdf(data, page)
    if kind == "tiff":
        return _tiff(data)
    try:
        width, height = image_dimensions(data)
    except UnsupportedImageFormatError:
        raise PlanRefused("not_a_plan", NOT_A_PLAN) from None
    if width * height > MAX_PLAN_PIXELS:
        raise PlanRefused("image_too_large", image_too_large(width * height))
    return PlanRead(kind=kind, image=data, width=width, height=height, placement=None)


def _pdf(data: bytes, page: int) -> PlanRead:
    import pypdfium2 as pdfium

    try:
        document = pdfium.PdfDocument(data)
    except pdfium.PdfiumError:
        raise PlanRefused("unreadable_pdf", UNREADABLE_PDF) from None
    try:
        count = len(document)
        if not 1 <= page <= count:
            raise PlanRefused("no_such_page", no_such_page(page, count))
        sheet = document[page - 1]
        try:
            width_pt, height_pt = sheet.get_size()
            scale = min(PDF_PIXELS_PER_INCH / 72, MAX_SIDE_PX / max(width_pt, height_pt))
            bitmap = sheet.render(scale=scale, rev_byteorder=True, fill_color=(255, 255, 255, 255))
            pixels = np.ascontiguousarray(bitmap.to_numpy()[:, :, :3])
            crop, rotation = sheet.get_cropbox(), sheet.get_rotation()
        finally:
            sheet.close()
    finally:
        document.close()
    height, width = pixels.shape[:2]
    return PlanRead(
        kind="pdf",
        image=encode_png(pixels),
        width=width,
        height=height,
        # Decision 4: a GeoPDF placed from the chosen page's own measure; any other PDF not placed.
        placement=placement_of_pdf(data, page, crop, rotation, width, height),
        pages=count,
    )


def _tiff(data: bytes) -> PlanRead:
    import tifffile

    try:
        tif = tifffile.TiffFile(io.BytesIO(data))
    except (tifffile.TiffFileError, ValueError):
        raise PlanRefused("not_a_plan", NOT_A_PLAN) from None
    with tif:
        sheet = tif.pages.first
        pixels_count = int(sheet.imagewidth) * int(sheet.imagelength)
        if pixels_count > MAX_PLAN_PIXELS:
            raise PlanRefused("tiff_too_large", tiff_too_large(pixels_count))
        if int(sheet.compression) not in _READABLE_COMPRESSION:
            raise PlanRefused("tiff_not_drawable", TIFF_COMPRESSION)
        if int(sheet.photometric) == _PALETTE and sheet.colormap is not None:
            indices = _decoded(sheet)
            colours = (np.asarray(sheet.colormap).T // 257).astype(np.uint8)
            try:
                pixels = colours[indices]
            except IndexError:
                raise PlanRefused("tiff_not_drawable", TIFF_DAMAGED) from None
        else:
            if sheet.dtype != np.uint8 or sheet.samplesperpixel not in (1, 3, 4):
                raise PlanRefused("tiff_not_drawable", TIFF_SAMPLES)
            pixels = _decoded(sheet)
        placement = placement_of_tiff(sheet)
    if pixels.ndim == 3 and pixels.shape[2] not in (1, 3, 4):
        raise PlanRefused("tiff_not_drawable", TIFF_SAMPLES)
    height, width = pixels.shape[:2]
    return PlanRead(
        kind="tiff",
        image=encode_png(np.ascontiguousarray(pixels)),
        width=width,
        height=height,
        placement=placement,
    )


def _decoded(sheet: Any) -> np.ndarray:
    """The page's pixels, or the plan refused in words (the review's M1): a strip that does not
    inflate, or a file cut short, is a damaged file, never a server error."""
    import tifffile

    try:
        pixels: np.ndarray = sheet.asarray()
    except (ValueError, EOFError, OSError, zlib.error, tifffile.TiffFileError):
        raise PlanRefused("tiff_not_drawable", TIFF_DAMAGED) from None
    return pixels
