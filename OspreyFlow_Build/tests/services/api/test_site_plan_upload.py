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

from services.api.site_images import held_plan_key_for

from schemas.domain import Principal
from tests.geo.test_site_plan_file import pdf, titled_pdf
from tests.services.api.test_site_marking import (  # noqa: F401
    _BASE,
    _CONTROL_POINTS,
    SECRET,
    _png_bytes,
    _World,
    PUBLIC,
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



# --- C-0137b: a PDF of more than one page waits for its page, chosen from a list of its titles -------

TWO_SHEETS = titled_pdf([("Site layout", None), (None, "Wing F, ground floor")])


@pytest.fixture
def deletions(world: _World, monkeypatch: pytest.MonkeyPatch) -> list[str]:  # noqa: F811
    """The media store's deletions, on the world's images."""
    deleted: list[str] = []

    def delete(*, storage: object, object_key: str) -> bool:
        deleted.append(object_key)
        return world.images.pop(object_key, None) is not None

    monkeypatch.setattr("services.api.app.delete_site_image", delete)
    return deleted


def _choose(world: _World, site_id: str, page: object, reader: Principal = SECRET) -> Any:  # noqa: F811
    return world.call("PATCH", f"/{site_id}/page", {"page": page}, reader)


def test_a_pdf_of_more_than_one_page_sent_with_no_page_waits_for_its_page(
    world: _World,  # noqa: F811
) -> None:
    """The site is made with its plan's pages and their titles, the PDF held under the site's own
    key, and nothing drawn: no image, no control points, no grid until a page is chosen."""
    response = _send(world, TWO_SHEETS)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["plan_pages"] == [
        {"page": 1, "title": "Site layout"},
        {"page": 2, "title": "Wing F, ground floor"},
    ]
    assert world.images == {held_plan_key_for(body["id"]): TWO_SHEETS}
    assert body["placed_from_file"] is False and body["not_placed_why"] is None
    for method, suffix, payload in (("GET", "/image", None), ("PATCH", "/control-points", {"control_points": _CONTROL_POINTS}),
                                    ("POST", "/grid", {"rows": 2, "cols": 2})):  # fmt: skip
        refused = world.call(method, f"/{body['id']}{suffix}", payload, SECRET)
        assert refused.status_code == 409, (suffix, refused.text)
        assert refused.json()["detail"]["error"] == "plan_page_not_chosen"


def test_choosing_the_page_draws_it_and_deletes_the_held_pdf(
    world: _World, deletions: list[str]  # noqa: F811
) -> None:
    site_id = _send(world, TWO_SHEETS).json()["id"]
    chosen = _choose(world, site_id, 2)
    assert chosen.status_code == 200, chosen.text
    body = chosen.json()
    assert body["plan_pages"] is None
    assert deletions == [held_plan_key_for(site_id)]
    (stored,) = world.images.values()
    assert image_content_type(stored) == "image/png"
    assert image_dimensions(stored) == (body["image_width_px"], body["image_height_px"])
    assert "no map coordinates" in body["not_placed_why"]
    assert "choose_site_plan_page" in [e["action"] for e in world.audit.records]
    # Chosen once: a second choice is refused, and changes nothing.
    again = _choose(world, site_id, 1)
    assert again.status_code == 409 and again.json()["detail"]["error"] == "plan_page_chosen"


def test_a_page_the_pdf_does_not_have_is_refused_in_words_and_nothing_changes(
    world: _World, deletions: list[str]  # noqa: F811
) -> None:
    site_id = _send(world, TWO_SHEETS).json()["id"]
    refused = _choose(world, site_id, 3)
    assert refused.status_code == 422, refused.text
    assert refused.json()["error"] == "no_such_page"
    assert deletions == [] and world.images == {held_plan_key_for(site_id): TWO_SHEETS}
    assert world.call("GET", f"/{site_id}", None, SECRET).json()["plan_pages"] is not None


def test_the_page_is_chosen_only_by_whoever_may_add_plans_to_the_case(
    world: _World, deletions: list[str]  # noqa: F811
) -> None:
    """Rule 4: the right first (403), then the site as the store reads it for the reader, its unit
    and marking asked in its own WHERE: another unit's reader and one below the plan's marking meet
    a site that is not there (404), as for a site never made. Nothing is drawn or deleted."""
    site_id = _send(world, TWO_SHEETS).json()["id"]
    no_right = Principal(id="rules-1", clearance="SECRET", org_unit="unit-1", roles=["rule_author"])
    assert _choose(world, site_id, 1, no_right).status_code == 403
    other_unit = Principal(id="other-1", clearance="SECRET", org_unit="unit-2", roles=["analyst"])
    for reader in (other_unit, PUBLIC):
        seen = _choose(world, site_id, 1, reader)
        missing = _choose(world, "01SITETHATWASNEVERMADE00000", 1, reader)
        assert (seen.status_code, seen.content) == (missing.status_code, missing.content) == (404, missing.content)
    assert deletions == [] and list(world.images) == [held_plan_key_for(site_id)]


def test_a_pdf_of_one_page_is_drawn_at_once_as_before(world: _World) -> None:  # noqa: F811
    response = _send(world, titled_pdf([("Site layout", None)]))
    assert response.status_code == 201, response.text
    assert response.json()["plan_pages"] is None
    (stored,) = world.images.values()
    assert image_content_type(stored) == "image/png"



def test_two_choices_at_once_leave_the_winners_page_whole(
    world: _World,  # noqa: F811
    deletions: list[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The page list's review, M1: two editors choosing different pages at once. The store's claim
    (its `UPDATE … WHERE plan_pages IS NOT NULL`) waits for a second plan image to be written, or
    half a second, so a route that writes the image before it claims lets the loser's image land
    over the winner's. Exactly one choice is taken (200, the other 409), and the image kept is the
    winner's page: its size the size the site records."""
    import asyncio

    import httpx
    from services.api.app import app

    two_sizes = pdf([(144, 72, None), (72, 144, None)])  # page 1 drawn 300 by 150, page 2 150 by 300
    site_id = _send(world, two_sizes).json()["id"]
    written: list[str] = []
    second_write = asyncio.Event()
    real_write = world.images.__setitem__

    def write_image(data: bytes, *, storage: object, object_key: str) -> None:
        real_write(object_key, data)
        written.append(object_key)
        if len(written) >= 2:
            second_write.set()

    monkeypatch.setattr("services.api.app.write_site_image", write_image)
    real_fetchrow = world.pool.fetchrow
    # The claims go through in the order they arrived, as a row lock grants them.
    queue: list[object] = []

    async def fetchrow(sql: str, *args: Any) -> Any:
        if not (sql.lstrip().startswith("UPDATE sites SET") and "plan_pages" in sql):
            return await real_fetchrow(sql, *args)
        me = object()
        queue.append(me)
        try:
            await asyncio.wait_for(second_write.wait(), timeout=0.5)
        except TimeoutError:
            pass
        while queue[0] is not me:
            await asyncio.sleep(0.01)
        try:
            return await real_fetchrow(sql, *args)
        finally:
            queue.pop(0)

    monkeypatch.setattr(world.pool, "fetchrow", fetchrow)
    world.reader = SECRET

    async def both() -> list[httpx.Response]:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
            return list(await asyncio.gather(
                client.patch(f"{_BASE}/{site_id}/page", json={"page": 1}),
                client.patch(f"{_BASE}/{site_id}/page", json={"page": 2}),
            ))  # fmt: skip

    answers = asyncio.run(both())
    assert sorted(a.status_code for a in answers) == [200, 409], [a.text for a in answers]
    (won,) = [a.json() for a in answers if a.status_code == 200]
    stored = world.images[won["image_object_key"]]
    assert image_dimensions(stored) == (won["image_width_px"], won["image_height_px"])
    assert held_plan_key_for(site_id) not in world.images



def test_a_site_that_cannot_be_made_leaves_no_held_pdf(
    world: _World, deletions: list[str], monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    """The page list's review, S1: the held PDF is written before the site's row; if the row cannot
    be written, the file is deleted, so no copy of a plan is left in the bucket with no site."""

    async def fails(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("the store refused")

    monkeypatch.setattr(world.sites, "create", fails)
    with pytest.raises(RuntimeError):
        _send(world, TWO_SHEETS)
    assert world.images == {}
    assert len(deletions) == 1 and deletions[0].endswith("/plan.pdf")



def test_a_claim_never_finished_is_taken_again_after_a_minute(
    world: _World, deletions: list[str]  # noqa: F811
) -> None:
    """The race re-check's S1: a choice claimed and never finished (the process died between the
    claim and the draw) does not lose the site. A claim under a minute old still answers
    `plan_page_chosen`; an older one is taken by the next choice, which draws the page."""
    import asyncio
    from datetime import UTC, datetime, timedelta

    site_id = _send(world, TWO_SHEETS).json()["id"]
    asyncio.run(world.sites.claim_plan_page(site_id, SECRET))  # and then nothing: the crash
    assert _choose(world, site_id, 1).status_code == 409
    # A minute and more later (the store's own clock, as a claim's age is read).
    stale = (datetime.now(UTC) - timedelta(minutes=2)).replace(tzinfo=None)
    world.pool.con.execute("UPDATE sites SET claimed_at = ? WHERE id = ?", [stale, site_id])
    taken = _choose(world, site_id, 1)
    assert taken.status_code == 200, taken.text
    assert taken.json()["plan_pages"] is None
    stored = world.images[taken.json()["image_object_key"]]
    assert image_dimensions(stored) == (taken.json()["image_width_px"], taken.json()["image_height_px"])


def test_while_a_page_is_drawn_the_site_still_lists_its_pages(world: _World) -> None:  # noqa: F811
    """The claim keeps the pages until the page is drawn, so a reader opening the site during the
    draw is shown the list, never a site that cannot be read."""
    import asyncio

    site_id = _send(world, TWO_SHEETS).json()["id"]
    asyncio.run(world.sites.claim_plan_page(site_id, SECRET))
    assert world.call("GET", f"/{site_id}", None, SECRET).json()["plan_pages"] is not None
