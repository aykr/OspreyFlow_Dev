"""*Admin › Themes*' logo checks (`06_DECISIONS.md` ADR-152 Amendment 6 point 5, the owner's
answer 4, with the three points for approval approved on 29 November 2026). **A security matter:
no check here is ever accepted narrower.** Pure: bytes and a content type in, a `CheckedLogo` or a
`LogoRefused` in words out, so the route, the command line and the read of a stored logo run the
same checks.

- **A PNG or an SVG**, at most 256 KB and 2,000 by 2,000 pixels; the content type and the bytes
  must agree (a PNG sent as `image/svg+xml` is refused).
- **A PNG** is read by its signature and its `IHDR` chunk, which must come first; nothing else of it
  is decoded (no image library is a dependency).
- **An SVG** is parsed by `defusedxml` with document type declarations, entities and external
  references forbidden, so the parser fetches nothing and expands nothing. It is refused if, at
  whatever depth, it holds a `script` element, an attribute whose local name begins `on` (any
  case), a `foreignObject`, an `href` or `xlink:href` that is not a same-document fragment
  (`#name`), an animation (`set`, `animate`, …) that sets an `href` or an `on` attribute, or a
  processing instruction. Its size is its `width` and `height` in pixels, else its `viewBox`; an
  SVG with neither is refused.

Each refusal names its reason and never echoes the file.
"""

from __future__ import annotations

import hashlib
import re
import struct
from dataclasses import dataclass
from typing import Literal
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml import ElementTree as DefusedET

MAX_LOGO_BYTES = 256 * 1024
MAX_LOGO_PIXELS = 2000
KINDS: dict[str, Literal["png", "svg"]] = {"image/png": "png", "image/svg+xml": "svg"}
CONTENT_TYPES = {kind: content_type for content_type, kind in KINDS.items()}
SVG_NAMESPACE = "http://www.w3.org/2000/svg"
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_FRAGMENT = re.compile(r"#[A-Za-z_][A-Za-z0-9_.\-]*")
_PIXELS = re.compile(r"\s*([0-9]+(?:\.[0-9]+)?)\s*(px)?\s*")
_ANIMATIONS = {"set", "animate", "animatemotion", "animatetransform", "animatecolor"}

TOO_LARGE = "The logo is larger than 256 KB."
NOT_A_KIND = "The logo must be a PNG (image/png) or an SVG (image/svg+xml)."
NOT_PNG = "The logo is not a PNG: its first bytes are not a PNG's."
NO_HEADER = "The logo is not a PNG: its first chunk is not its header."
NOT_XML = "The logo is not an SVG: it cannot be read as XML."
NOT_SVG = "The logo is not an SVG: its root element is not svg."
DOCTYPE = "The logo holds a document type declaration or an entity, which is refused."
PI = "The logo holds a processing instruction, which is refused."
NO_SIZE_SVG = "The logo has no size: an SVG must give its width and height, or a viewBox."
NO_SIZE = "The logo has no size: its width and height must be at least 1 pixel."
NOT_PIXELS = "The logo's width and height must be in pixels."
OUTSIDE_HREF = (
    "The logo links outside itself (href), which is refused: only a link to a part of the logo "
    "(#name) is allowed."
)


class LogoRefused(Exception):
    def __init__(self, words: str, status: int = 422) -> None:
        self.words = words
        self.status = status
        super().__init__(words)


@dataclass(frozen=True)
class CheckedLogo:
    kind: Literal["png", "svg"]
    data: bytes
    sha256: str
    size: tuple[int, int]

    @property
    def content_type(self) -> str:
        return CONTENT_TYPES[self.kind]


def kind_of(content_type: str | None) -> Literal["png", "svg"]:
    media = (content_type or "").split(";", 1)[0].strip().lower()
    try:
        return KINDS[media]
    except KeyError:
        raise LogoRefused(NOT_A_KIND) from None


def checked_logo(data: bytes, content_type: str | None) -> CheckedLogo:
    """The logo as checked, or `LogoRefused` in words. The size is judged first, before anything is
    parsed."""
    if len(data) > MAX_LOGO_BYTES:
        raise LogoRefused(TOO_LARGE, status=413)
    kind = kind_of(content_type)
    size = _png_size(data) if kind == "png" else _svg_size(data)
    width, height = size
    if width < 1 or height < 1:
        raise LogoRefused(NO_SIZE)
    if width > MAX_LOGO_PIXELS or height > MAX_LOGO_PIXELS:
        raise LogoRefused(
            f"The logo is {width} by {height} pixels: it must be at most 2,000 by 2,000."
        )
    return CheckedLogo(kind=kind, data=data, sha256=hashlib.sha256(data).hexdigest(), size=size)


def _png_size(data: bytes) -> tuple[int, int]:
    if not data.startswith(_PNG_SIGNATURE):
        raise LogoRefused(NOT_PNG)
    if len(data) < 24 or data[8:16] != b"\x00\x00\x00\x0dIHDR":
        raise LogoRefused(NO_HEADER)
    width, height = struct.unpack(">II", data[16:24])
    return int(width), int(height)


def _local(name: str) -> str:
    return name.rpartition("}")[2] if name.startswith("{") else name.rpartition(":")[2]


def _svg_size(data: bytes) -> tuple[int, int]:
    if _has_processing_instruction(data):
        raise LogoRefused(PI)
    try:
        root = DefusedET.fromstring(
            data, forbid_dtd=True, forbid_entities=True, forbid_external=True
        )
    except DefusedXmlException:
        raise LogoRefused(DOCTYPE) from None
    except (SyntaxError, ValueError):  # ParseError is a SyntaxError
        raise LogoRefused(NOT_XML) from None
    if root.tag != f"{{{SVG_NAMESPACE}}}svg" and root.tag != "svg":
        raise LogoRefused(NOT_SVG)
    for element in root.iter():
        _refuse_what_it_holds(element)
    return _declared_size(root)


def _has_processing_instruction(data: bytes) -> bool:
    """Any `<?…?>` but the XML declaration at the very start (a BOM and spaces before it allowed).
    ElementTree drops instructions as it parses, so they are looked for in the bytes."""
    text = data.lstrip(b"\xef\xbb\xbf").lstrip()
    if text[:6].lower() == b"<?xml " or text[:6].lower() == b"<?xml\t":
        end = text.find(b"?>")
        if end < 0:
            return False  # not XML: the parser says so
        text = text[end + 2 :]
    return b"<?" in text


def _refuse_what_it_holds(element: Element) -> None:
    tag = element.tag if isinstance(element.tag, str) else ""
    name = _local(tag).lower()
    if name == "script":
        raise LogoRefused("The logo holds a script element, which is refused.")
    if name == "foreignobject":
        raise LogoRefused("The logo holds a foreignObject element, which is refused.")
    for attribute, value in element.attrib.items():
        local = _local(attribute)
        if local.lower().startswith("on"):
            raise LogoRefused(f"The logo holds an event attribute ({local}), which is refused.")
        if local.lower() == "href" and not _FRAGMENT.fullmatch(value.strip()):
            raise LogoRefused(OUTSIDE_HREF)
    if name in _ANIMATIONS:
        target = _local(element.attrib.get("attributeName", "")).strip()
        if target.lower() == "href" or target.lower().startswith("on"):
            raise LogoRefused(
                f"The logo holds an animation that sets {target}, which is refused."
            )


def _pixels(value: str) -> float:
    matched = _PIXELS.fullmatch(value)
    if matched is None:
        raise LogoRefused(NOT_PIXELS)
    return float(matched.group(1))


def _declared_size(root: Element) -> tuple[int, int]:
    width, height = root.attrib.get("width"), root.attrib.get("height")
    if width is not None and height is not None:
        return _whole(_pixels(width)), _whole(_pixels(height))
    box = root.attrib.get("viewBox")
    if box is not None:
        parts = [p for p in re.split(r"[\s,]+", box.strip()) if p]
        try:
            numbers = [float(p) for p in parts]
        except ValueError:
            raise LogoRefused(NO_SIZE_SVG) from None
        if len(numbers) == 4:
            return _whole(numbers[2]), _whole(numbers[3])
    raise LogoRefused(NO_SIZE_SVG)


def _whole(value: float) -> int:
    """Pixels as a whole number, rounded up, so 2000.5 is over the limit, never under it."""
    whole = int(value)
    return whole if whole == value else whole + 1
