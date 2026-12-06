"""`POST /v1/investigations/{id}/sites` takes Add a site's step 2's plan (SITE-STEP2, ADR-010 Amendment 3):
a PDF (its page by number), PNG, JPEG or TIFF, at most 50 MB, read by its bytes. Each refusal stores
nothing, neither the image nor the record; a PDF page or a TIFF is kept drawn as a PNG; a GeoTIFF's site
is created placed, its four control points from the file; one that is not placed says why.

Driven through the real route (`TestClient(app)`) on `test_site_marking.py`'s world: the real store
over DuckDB, the image store in memory. The size refusal is sent whole, at its real size, as a caller
other than the page service would send it (the page's own cap is held by the page's tests)."""

from __future__ import annotations

import io
from typing import Any

import numpy as np
import pytest
import tifffile
from geo.image_dimensions import image_content_type, image_dimensions
from geo.site_plan_file import MAX_PLAN_BYTES

from tests.geo.test_site_plan_file import pdf
from tests.services.api.test_site_marking import (  # noqa: F401
    _BASE,
    SECRET,
    _png_bytes,
    _World,
    world,
)


def _send(
    world: _World, plan: bytes, *, name: str = "plan", page: int | None = None
) -> Any:  # noqa: F811
    world.reader = SECRET
    data = {"label": "North wing plan", "marking": "OFFICIAL"}
    if page is not None:
        data["page"] = str(page)
    return world.client.post(
        _BASE, data=data, files={"image": (name, plan, "application/octet-stream")}
    )


def _stored_nothing(world: _World) -> None:  # noqa: F811
    assert world.images == {}
    assert world.pool.rows() == []


def _geotiff() -> bytes:
    keys = (1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 27700)
    out = io.BytesIO()
    tifffile.imwrite(
        out,
        np.zeros((40, 60, 3), dtype=np.uint8),
        photometric="rgb",
        extratags=[(33550, "d", 3, (1.0, 1.0, 0.0), False),
                   (33922, "d", 6, (0, 0, 0, 400000.0, 300000.0, 0), False),
                   (34735, "H", len(keys), keys, False)],
    )  # fmt: skip
    return out.getvalue()


def test_a_plan_over_fifty_megabytes_is_refused_and_nothing_is_stored(
    world: _World,
) -> None:  # noqa: F811
    png = _png_bytes(2000, 1500)
    over = png + b"\0" * (MAX_PLAN_BYTES - len(png) + 1)
    response = _send(world, over)
    assert response.status_code == 413, response.text
    assert response.json()["error"] == "plan_too_large" and response.json()["detail"]
    _stored_nothing(world)


@pytest.mark.parametrize(
    ("plan", "page", "error"),
    [
        (b"GIF89a" + b"\0" * 20, None, "not_a_plan"),
        (pdf([(72, 72, None), (72, 72, None)]), 3, "no_such_page"),
        (b"%PDF-1.4\nnot a PDF", None, "unreadable_pdf"),
    ],
    ids=["gif", "page-past-the-end", "unreadable-pdf"],
)
def test_a_plan_the_reader_refuses_is_said_and_nothing_is_stored(
    world: _World,  # noqa: F811
    plan: bytes,
    page: int | None,
    error: str,
) -> None:
    response = _send(world, plan, page=page)
    assert response.status_code == 422, response.text
    assert response.json()["error"] == error and response.json()["detail"]
    _stored_nothing(world)


def test_the_marking_is_judged_before_the_plan_is_read(world: _World) -> None:  # noqa: F811
    world.reader = SECRET
    response = world.client.post(
        _BASE,
        data={"label": "North wing plan", "marking": "NOT A MARKING"},
        files={"image": ("plan", b"GIF89a", "image/gif")},
    )
    assert response.json()["error"] == "not_a_marking"


def test_a_pdf_s_chosen_page_is_kept_drawn_as_a_png(world: _World) -> None:  # noqa: F811
    response = _send(world, pdf([(144, 72, None), (72, 144, None)]), page=2)
    assert response.status_code == 201, response.text
    body = response.json()
    (stored,) = world.images.values()
    assert image_content_type(stored) == "image/png"
    assert (
        image_dimensions(stored)
        == (150, 300)
        == (body["image_width_px"], body["image_height_px"])
    )
    assert body["control_points"] is None and body["placed_from_file"] is False
    assert "no map coordinates" in body["not_placed_why"]


def test_a_png_is_kept_as_sent_and_says_nothing_of_placing(world: _World) -> None:  # noqa: F811
    png = _png_bytes(2000, 1500)
    body = _send(world, png).json()
    assert list(world.images.values()) == [png]
    assert body["placed_from_file"] is False and body["not_placed_why"] is None


def test_a_geotiff_s_site_is_created_placed_from_the_file(world: _World) -> None:  # noqa: F811
    response = _send(world, _geotiff())
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["placed_from_file"] is True and body["not_placed_why"] is None
    points = body["control_points"]
    assert [(p["px"], p["py"]) for p in points] == [(0, 0), (60, 0), (60, 40), (0, 40)]
    assert all(-8 < p["lon"] < 2 and 49 < p["lat"] < 61 for p in points), points
    # Read back as stored: the store holds the points, not only the answer.
    again = world.client.get(f"{_BASE}/{body['id']}").json()
    assert again["control_points"] == points
