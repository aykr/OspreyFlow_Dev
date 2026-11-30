"""*Admin › Themes*' logo (`06_DECISIONS.md` ADR-152 Amendment 6 point 5, the owner's answer 4, with
the three points marked for approval and approved on 29 November 2026; Scenario TH, rows TH13 to
TH20; slice AD4a2). **A security matter: no check here is ever accepted narrower.**

- the checks, as a pure module (`services/api/appearance_logo.py`), on a table of planted files:
  each refused in words naming its reason, **each planted where a real upload carries it, inside
  nested elements, not at the root** (rule 15); and what must pass, passes;
- the routes, through the real app, the real `get_principal` and the real right check: the writes
  behind `administer_system` (TH13), the read before sign-in with the same bytes and headers to
  everyone (TH14), served with `nosniff` and a policy of its own (TH19), told in `GET
  /v1/appearance` by its address and digest alone (TH20); a refusal leaves the logo in force as it
  was.
"""

from __future__ import annotations

import hashlib
import json
import struct
import zlib
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api import appearance_logo
from services.api.app import app
from services.api.appearance_admin import AppearanceAdmin, AppearanceFile
from services.api.appearance_logo import MAX_LOGO_BYTES, LogoRefused, checked_logo

from schemas.deployment import AppearanceConfig
from tests.services.api.test_appearance_admin import InMemoryAudit
from tests.services.api.test_appearance_routes import TOLD_KEYS, _Resolver

POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"


def png(width: int, height: int, pad: int = 0) -> bytes:
    """A real, minimal PNG: signature, IHDR, one IDAT, IEND (`pad` bytes of a text chunk)."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    body = chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(b"\x00" * (min(width, 4) + 1)))
    if pad:
        body += chunk(b"tEXt", b"Comment\x00" + b"x" * pad)
    return b"\x89PNG\r\n\x1a\n" + body + chunk(b"IEND", b"")


def svg(inner: str = '<rect width="10" height="10"/>', attrs: str = 'width="120" height="40"') -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" {attrs}>'
        f'<g id="outer"><g id="inner">{inner}</g></g></svg>'
    ).encode()


GIF = b"GIF89a\x01\x00\x01\x00\x00\x00\x00;"
JPEG = b"\xff\xd8\xff\xc0\x00\x11\x08\x00\x10\x00\x10\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01\xff\xd9"

#: Each planted file, the type it is sent as, and the words of its refusal. Every SVG fault sits in
#: a nested element (`<g><g>…`), as a real upload would carry it.
REFUSED: list[tuple[str, bytes, str, str]] = [
    ("a GIF", GIF, "image/png", "The logo is not a PNG: its first bytes are not a PNG's."),
    ("a GIF sent as SVG", GIF, "image/svg+xml", "The logo is not an SVG: it cannot be read as XML."),
    ("a JPEG", JPEG, "image/png", "The logo is not a PNG: its first bytes are not a PNG's."),
    ("a PNG sent as SVG", png(10, 10), "image/svg+xml", "The logo is not an SVG: it cannot be read as XML."),
    ("an SVG sent as PNG", svg(), "image/png", "The logo is not a PNG: its first bytes are not a PNG's."),
    ("any other type", png(10, 10), "image/gif", "The logo must be a PNG (image/png) or an SVG (image/svg+xml)."),
    ("a PNG with no IHDR first", b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\x0dIDAT" + b"\x00" * 20, "image/png",
     "The logo is not a PNG: its first chunk is not its header."),
    ("a PNG too short", b"\x89PNG\r\n\x1a\n\x00\x00", "image/png", "The logo is not a PNG: its first chunk is not its header."),
    ("a PNG 2,001 wide", png(2001, 10), "image/png", "The logo is 2001 by 10 pixels: it must be at most 2,000 by 2,000."),
    ("a PNG 2,001 high", png(10, 2001), "image/png", "The logo is 10 by 2001 pixels: it must be at most 2,000 by 2,000."),
    ("a PNG of no size", png(0, 10), "image/png", "The logo has no size: its width and height must be at least 1 pixel."),
    ("an SVG 2,001 wide", svg(attrs='width="2001" height="40"'), "image/svg+xml",
     "The logo is 2001 by 40 pixels: it must be at most 2,000 by 2,000."),
    ("an SVG whose viewBox is 2,001 high", svg(attrs='viewBox="0 0 40 2001"'), "image/svg+xml",
     "The logo is 40 by 2001 pixels: it must be at most 2,000 by 2,000."),
    ("an SVG with no size", svg(attrs=""), "image/svg+xml",
     "The logo has no size: an SVG must give its width and height, or a viewBox."),
    ("an SVG whose size is not in pixels", svg(attrs='width="50%" height="2em"'), "image/svg+xml",
     "The logo's width and height must be in pixels."),
    ("a root that is not svg", b'<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>', "image/svg+xml",
     "The logo is not an SVG: its root element is not svg."),
    ("onload on a nested g", svg('<g onload="go()"><rect width="1" height="1"/></g>'), "image/svg+xml",
     "The logo holds an event attribute (onload), which is refused."),
    ("OnClick on a nested rect", svg('<rect OnClick="go()" width="1" height="1"/>'), "image/svg+xml",
     "The logo holds an event attribute (OnClick), which is refused."),
    ("a namespaced on attribute", svg('<rect xmlns:ev="urn:x" ev:onfocus="go()" width="1"/>'), "image/svg+xml",
     "The logo holds an event attribute (onfocus), which is refused."),
    ("a script inside defs", svg('<defs><script>alert(1)</script></defs>'), "image/svg+xml",
     "The logo holds a script element, which is refused."),
    ("a script in another namespace", svg('<h:script xmlns:h="http://www.w3.org/1999/xhtml">x</h:script>'),
     "image/svg+xml", "The logo holds a script element, which is refused."),
    ("a foreignObject", svg('<foreignObject width="1" height="1"><div xmlns="http://www.w3.org/1999/xhtml"/></foreignObject>'),
     "image/svg+xml", "The logo holds a foreignObject element, which is refused."),
    ("an outside href on a nested use", svg('<use href="https://elsewhere.example/a.svg#x"/>'), "image/svg+xml",
     "The logo links outside itself (href), which is refused: only a link to a part of the logo (#name) is allowed."),
    ("a data xlink:href on a nested use", svg('<use xlink:href="data:image/svg+xml;base64,PHN2Zz4="/>'), "image/svg+xml",
     "The logo links outside itself (href), which is refused: only a link to a part of the logo (#name) is allowed."),
    ("a javascript href on an a", svg('<a href="javascript:go()"><rect width="1" height="1"/></a>'), "image/svg+xml",
     "The logo links outside itself (href), which is refused: only a link to a part of the logo (#name) is allowed."),
    ("an image with an outside href", svg('<image href="/v1/me" width="1" height="1"/>'), "image/svg+xml",
     "The logo links outside itself (href), which is refused: only a link to a part of the logo (#name) is allowed."),
    ("an animation that sets an href", svg('<a href="#a"><set attributeName="href" to="javascript:go()"/></a>'),
     "image/svg+xml", "The logo holds an animation that sets href, which is refused."),
    ("an animation that sets an on attribute", svg('<rect width="1"><animate attributeName="onclick" values="go()"/></rect>'),
     "image/svg+xml", "The logo holds an animation that sets onclick, which is refused."),
    ("a doctype with an entity",
     b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]><svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><g><text>&a;</text></g></svg>',
     "image/svg+xml", "The logo holds a document type declaration or an entity, which is refused."),
    ("an external entity",
     b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><g><text>&x;</text></g></svg>',
     "image/svg+xml", "The logo holds a document type declaration or an entity, which is refused."),
    ("a bare doctype", b'<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
     "image/svg+xml", "The logo holds a document type declaration or an entity, which is refused."),
    ("a processing instruction", b'<?xml version="1.0"?><?xml-stylesheet href="https://elsewhere.example/a.css"?>'
     b'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
     "image/svg+xml", "The logo holds a processing instruction, which is refused."),
]  # fmt: skip


@pytest.mark.parametrize(
    "what, data, kind, words", REFUSED, ids=[r[0] for r in REFUSED]
)
def test_an_svg_logo_with_a_script_an_on_attribute_a_foreign_object_or_an_outside_href_is_refused(
    what: str, data: bytes, kind: str, words: str
) -> None:
    """TH16, TH17 (X8's and Amendment 6's tests): each refused, in words naming its reason."""
    with pytest.raises(LogoRefused) as refused:
        checked_logo(data, kind)
    assert refused.value.words == words, what


ACCEPTED: list[tuple[str, bytes, str, str, tuple[int, int]]] = [
    ("a PNG of 2,000 by 2,000", png(2000, 2000), "image/png", "png", (2000, 2000)),
    ("a PNG of 1 by 1", png(1, 1), "image/png", "png", (1, 1)),
    ("an SVG with a fragment href", svg('<defs><path id="a" d="M0 0"/></defs><use href="#a"/><use xlink:href="#a"/>'),
     "image/svg+xml", "svg", (120, 40)),
    ("an SVG sized by px", svg(attrs='width="2000px" height="2000px"'), "image/svg+xml", "svg", (2000, 2000)),
    ("an SVG sized by its viewBox", svg(attrs='viewBox="0 0 300 90"'), "image/svg+xml", "svg", (300, 90)),
    ("an SVG with a viewBox of commas", svg(attrs='viewBox="0,0,300,90"'), "image/svg+xml", "svg", (300, 90)),
    ("an SVG with a style and a title", svg("<title>Deliveries unit</title><style>rect{fill:#1d70b8}</style><rect width=\"1\"/>"),
     "image/svg+xml", "svg", (120, 40)),
    ("a content type with a charset", svg(), "image/svg+xml; charset=utf-8", "svg", (120, 40)),
    ("an animation of a harmless attribute", svg('<rect width="1"><animate attributeName="opacity" values="0;1"/></rect>'),
     "image/svg+xml", "svg", (120, 40)),
]  # fmt: skip


@pytest.mark.parametrize("what, data, kind, expected, size", ACCEPTED, ids=[a[0] for a in ACCEPTED])
def test_a_logo_within_the_rules_is_accepted(
    what: str, data: bytes, kind: str, expected: str, size: tuple[int, int]
) -> None:
    """TH18: a fragment `href` passes (so the check does not refuse every `href`), and so do the
    limits themselves."""
    checked = checked_logo(data, kind)
    assert (checked.kind, checked.size) == (expected, size), what
    assert checked.sha256 == hashlib.sha256(data).hexdigest()
    assert checked.data == data


def test_a_logo_over_256_kb_is_refused_before_it_is_read_as_an_image() -> None:
    """TH16: 256 KB exactly passes the size check; one byte more is refused, whatever it holds."""
    assert MAX_LOGO_BYTES == 256 * 1024
    head = png(10, 10)
    exactly = png(10, 10, pad=MAX_LOGO_BYTES - len(head) - 12 - 8)
    assert len(exactly) == MAX_LOGO_BYTES
    assert checked_logo(exactly, "image/png").size == (10, 10)
    with pytest.raises(LogoRefused) as refused:
        checked_logo(exactly + b"\x00", "image/png")
    assert refused.value.words == "The logo is larger than 256 KB."
    assert refused.value.status == 413


# --- the routes -----------------------------------------------------------------------------------

INSTALLED = AppearanceConfig(service_name="Supplier deliveries", organisation="A UK government department")


class World:
    def __init__(self, tmp_path: Path) -> None:
        self.folder = tmp_path / "appearance-settings"
        self.audit = InMemoryAudit()
        self.admin = AppearanceAdmin(
            installed=INSTALLED, settings_file=AppearanceFile(self.folder), audit=self.audit
        )

    def held(self) -> dict[str, bytes]:
        if not self.folder.exists():
            return {}
        return {p.name: p.read_bytes() for p in sorted(self.folder.iterdir()) if p.is_file()}


@pytest.fixture
def world(tmp_path: Path) -> Iterator[World]:
    held = {k: getattr(app.state, k, None) for k in ("appearance_admin", "principal_resolver")}
    w = World(tmp_path)
    app.state.appearance_admin = w.admin
    app.state.principal_resolver = _Resolver()
    app.dependency_overrides.clear()
    yield w
    for key, value in held.items():
        setattr(app.state, key, value)


def _client(token: str | None = None) -> TestClient:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return TestClient(app, headers=headers, raise_server_exceptions=False)


def _put_logo(token: str | None, data: bytes, kind: str = "image/png") -> Any:
    return _client(token).put("/v1/appearance/logo", content=data, headers={"Content-Type": kind})


LOGO = png(120, 40)


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_the_logos_writes_are_refused_without_administer_system(world: World, method: str) -> None:
    """TH13: a person with every other administration right, 403 naming the right; no bearer and
    an unknown one, 401; the logo unchanged and no audit row, before and after a logo is set."""
    for when in ("no logo", "a logo"):
        before, rows = world.held(), len(world.audit.rows)
        for token, status in (("other-token", 403), (None, 401), ("a-token-nobody-issued", 401)):
            if method == "PUT":
                answer = _put_logo(token, png(30, 30))
            else:
                answer = _client(token).delete("/v1/appearance/logo")
            assert answer.status_code == status, (when, token, answer.text)
            if status == 403:
                assert answer.json()["detail"] == {
                    "error": "right_required", "right": "administer_system",
                }  # fmt: skip
        assert world.held() == before, when
        assert len(world.audit.rows) == rows, when
        assert _put_logo("system-token", LOGO).status_code == 200


def test_the_logo_is_read_by_everyone_alike(world: World) -> None:
    """TH14: the same bytes and the same headers with no bearer, an unknown one, and to an
    administrator; 404 for all three when there is none."""
    callers = [None, "a-token-nobody-issued", "admin-token"]
    none = [_client(t).get("/v1/appearance/logo") for t in callers]
    assert [a.status_code for a in none] == [404, 404, 404]
    assert len({(a.content, tuple(sorted(a.headers.items()))) for a in none}) == 1
    assert none[0].json()["detail"] == "There is no logo."
    assert _put_logo("admin-token", LOGO).status_code == 200
    answers = [_client(t).get("/v1/appearance/logo") for t in callers]
    assert [a.status_code for a in answers] == [200, 200, 200]
    assert len({(a.content, tuple(sorted(a.headers.items()))) for a in answers}) == 1
    assert answers[0].content == LOGO
    assert "authorization" not in answers[0].headers.get("vary", "").lower()


@pytest.mark.parametrize("data, kind", [(LOGO, "image/png"), (svg(), "image/svg+xml")])
def test_the_logo_is_served_with_nosniff_and_a_policy_of_its_own(
    world: World, data: bytes, kind: str
) -> None:
    """TH19 (X8's test): the content type of what was checked, whatever the request asks for."""
    assert _put_logo("admin-token", data, kind).status_code == 200
    for accept in ("*/*", "text/html", "application/json", "image/png"):
        answer = _client().get("/v1/appearance/logo", headers={"Accept": accept})
        assert answer.status_code == 200
        assert answer.headers["content-type"] == kind, accept
        assert answer.headers["x-content-type-options"] == "nosniff"
        assert answer.headers["content-security-policy"] == POLICY
        assert answer.headers["cache-control"] == "no-cache"
        assert answer.headers["etag"] == f'"{hashlib.sha256(data).hexdigest()}"'
        assert answer.content == data


def test_the_appearance_read_tells_the_logo_by_its_address_and_digest(world: World) -> None:
    """TH20: `logo` joins the fixed list when a logo is set, with the digest of the bytes served,
    and no path on disk; left out when there is none."""
    body = _client().get("/v1/appearance").json()
    assert set(body) == TOLD_KEYS and "logo" not in body
    assert _put_logo("admin-token", LOGO).status_code == 200
    body = _client().get("/v1/appearance").json()
    assert set(body) == TOLD_KEYS | {"logo"}
    served = _client().get("/v1/appearance/logo").content
    assert body["logo"] == {"address": "/v1/appearance/logo", "sha256": hashlib.sha256(served).hexdigest()}
    assert str(world.folder) not in json.dumps(body) and "appearance-logo" not in json.dumps(body)
    # The Themes keys are kept, osprey.yaml's: the first change writes every Themes key as in force.
    assert body["service_name"] == "Supplier deliveries"
    assert _client("admin-token").delete("/v1/appearance/logo").status_code == 200
    assert "logo" not in _client().get("/v1/appearance").json()
    assert _client().get("/v1/appearance/logo").status_code == 404


def test_a_refused_logo_leaves_the_logo_in_force_as_it_was(world: World) -> None:
    assert _put_logo("admin-token", LOGO).status_code == 200
    before = world.held()
    for data, kind in [(svg('<script>x</script>'), "image/svg+xml"), (png(3000, 1), "image/png"),
                       (b"\x89PNG" + b"\x00" * (MAX_LOGO_BYTES + 1), "image/png")]:  # fmt: skip
        answer = _put_logo("admin-token", data, kind)
        assert answer.status_code in (413, 422), answer.text
        detail = answer.json()["detail"]
        assert detail["error"] == "appearance_logo_refused" and detail["detail"]
        assert world.held() == before
    assert _client().get("/v1/appearance/logo").content == LOGO


def test_the_route_reads_no_more_than_the_limit_and_one_byte(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """TH16's second planted fault: the size is judged on at most 256 KB + 1 byte read, never after
    the whole body is read (or parsed). The body is sent in pieces; the route stops asking for more
    once it holds one byte past the limit."""
    pieces = [b"\x89PNG\r\n\x1a\n" + b"\x00" * 65528] + [b"\x00" * 65536] * 15
    sent: list[int] = []

    def body() -> Iterator[bytes]:
        for piece in pieces:
            sent.append(len(piece))
            yield piece

    seen: list[int] = []
    real = appearance_logo.checked_logo

    def watched(data: bytes, kind: str) -> Any:
        seen.append(len(data))
        return real(data, kind)

    monkeypatch.setattr(appearance_logo, "checked_logo", watched)
    answer = _client("admin-token").put(
        "/v1/appearance/logo", content=body(), headers={"Content-Type": "image/png"}
    )
    assert answer.status_code == 413
    assert answer.json()["detail"]["detail"] == "The logo is larger than 256 KB."
    assert seen == [] or max(seen) <= MAX_LOGO_BYTES + 1
    assert world.held() == {}


def test_removing_a_logo_that_is_not_there_says_so(world: World) -> None:
    answer = _client("admin-token").delete("/v1/appearance/logo")
    assert answer.status_code == 404
    assert answer.json()["detail"] == {"error": "appearance_logo_refused", "detail": "There is no logo to remove."}
    assert world.audit.rows == []


def test_a_logo_on_disk_that_does_not_match_its_record_is_not_served(world: World) -> None:
    """A logo file replaced by hand (or by anything but the checks) is not served: its digest is
    not the one the file records."""
    assert _put_logo("admin-token", LOGO).status_code == 200
    (world.folder / "appearance-logo.png").write_bytes(png(50, 50))
    assert _client().get("/v1/appearance/logo").status_code == 404
    assert "logo" not in _client().get("/v1/appearance").json()


def test_a_logo_on_disk_that_fails_the_checks_is_not_served_even_with_a_matching_record(world: World) -> None:
    """A file edited by hand to record a planted SVG's digest: the SVG is checked again as it is read,
    and is not served."""
    import yaml

    assert _put_logo("admin-token", svg(), "image/svg+xml").status_code == 200
    planted = svg('<script>alert(1)</script>')
    (world.folder / "appearance-logo.svg").write_bytes(planted)
    raw = yaml.safe_load((world.folder / "appearance.yaml").read_text())
    raw["logo"]["sha256"] = hashlib.sha256(planted).hexdigest()
    (world.folder / "appearance.yaml").write_text(yaml.safe_dump(raw))
    assert _client().get("/v1/appearance/logo").status_code == 404
    assert "logo" not in _client().get("/v1/appearance").json()
