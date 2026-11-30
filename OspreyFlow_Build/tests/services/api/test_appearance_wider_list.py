"""Admin › Themes, the wider list (slice AD4e; `06_DECISIONS.md` ADR-152 Amendment 6 point 6 and Amendment 1 decision 4): header and
footer links, the standard wording's two new slots and the three statement links, typed and bounded in one set of validators shared
by `osprey.yaml`'s `appearance:` and the Conduit's appearance file, written through `PUT /v1/appearance` behind `administer_system`
and read by everyone through `GET /v1/appearance`. Scenario TH's TH55 to TH59.

Which test fails if the invariant is broken (rule 12):
  - the public read answering any key but the fixed list, written out here, not read from the model -> TH55
  - the new keys written by a person without `administer_system`                                    -> TH56
  - an address that is not a same-origin path or an `https://` address with a host, accepted         -> TH57
  - a wording or a link text with markup, template syntax, a line break or past its limit, accepted -> TH58
  - a link list past 8, accepted; or good values refused, or their order lost                       -> TH57, TH59
Synthetic throughout (rule 9).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from services.api.app import app

from schemas.deployment import AppearanceConfig
from tests.services.api.test_appearance_routes import CHANGED, INSTALLED, World, _Resolver

#: The public read's whole key list once every key is set: written out, never read from the model, so a new field fails it (TH55).
ALL_TOLD_KEYS = {
    "brand", "govuk_identity", "service_name", "organisation", "phase", "banner_text",
    "header_links", "footer_links", "footer_statement", "sign_in_sentence",
    "accessibility_statement", "privacy_notice", "cookies",
}  # fmt: skip
#: The seven keys this slice adds, each left out of the read while unset.
WIDER = {
    "header_links": [
        {"text": "Help", "href": "/help"},
        {"text": "Contact us", "href": "https://www.example.gov.uk/contact"},
    ],
    "footer_links": [{"text": "Deliveries guidance", "href": "/help"}],
    "footer_statement": "Orders and deliveries shown here are synthetic.",
    "sign_in_sentence": "Sign in with the account your department gave you.",
    "accessibility_statement": "https://www.example.gov.uk/accessibility",
    "privacy_notice": "https://www.example.gov.uk/privacy",
    "cookies": "/accessibility-statement#cookies",
}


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


def _put(token: str | None, body: object) -> Any:
    return _client(token).put("/v1/appearance", content=json.dumps(body))


def test_th55_the_public_read_answers_exactly_the_fixed_list_with_the_seven_keys(
    world: World,
) -> None:
    """TH55 (X8's key-list test, written with the new keys): the same bytes to everyone, exactly the fixed list."""
    assert _put("admin-token", {**CHANGED, **WIDER}).status_code == 200
    answers = [
        _client(t).get("/v1/appearance") for t in (None, "a-token-nobody-issued", "admin-token")
    ]
    assert len({a.content for a in answers}) == 1
    body = answers[0].json()
    assert set(body) == ALL_TOLD_KEYS
    assert {k: body[k] for k in WIDER} == WIDER
    # Unset, the seven are left out, so a deployment that sets none is told what it was before.
    assert _put("admin-token", CHANGED).status_code == 200
    assert set(_client().get("/v1/appearance").json()) == ALL_TOLD_KEYS - set(WIDER)


def test_th56_the_new_keys_are_written_only_by_a_holder_of_administer_system(world: World) -> None:
    """TH56: a person with every other administration right is refused, 403, and nothing is written; no bearer is 401."""
    refused = _put("other-token", {**CHANGED, **WIDER})
    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"] == {"error": "right_required", "right": "administer_system"}
    assert _put(None, {**CHANGED, **WIDER}).status_code == 401
    assert world.stamp() == (False, b"")
    assert _put("system-token", {**CHANGED, **WIDER}).status_code == 200


LINK_REFUSALS = [
    ("javascript:alert(1)", "the address must start with / or https://"),
    ("JaVaScRiPt:alert(1)", "the address must start with / or https://"),
    ("data:text/html,<b>x</b>", "the address must start with / or https://"),
    ("http://example.invalid/", "the address must start with / or https://"),
    ("//example.invalid/", "the address must start with / or https://"),
    ("help", "the address must start with / or https://"),
    ("https://user:pw@example.invalid/", "the address must not hold a name or a password"),
    ("https:///x", "the address must name a host"),
    ("/a\\b", "the address must hold no backslash and no control character"),
    ("/a\nb", "the address must hold no backslash and no control character"),
]


@pytest.mark.parametrize(("href", "reason"), LINK_REFUSALS, ids=[h for h, _ in LINK_REFUSALS])
def test_th57_an_address_that_is_not_a_path_or_https_is_refused_naming_the_link(
    world: World, href: str, reason: str
) -> None:
    """TH57: 422 naming the link by its place and the reason, nothing written; `osprey.yaml` refuses it too."""
    links = [
        {"text": "Help", "href": "/help"},
        {"text": "Contact", "href": "/help"},
        {"text": "Elsewhere", "href": href},
    ]
    refused = _put("admin-token", {**CHANGED, "footer_links": links})
    assert refused.status_code == 422, refused.text
    assert refused.json()["detail"] == {
        "error": "appearance_refused",
        "field": "footer_links",
        "detail": f"Footer link 3: {reason}.",
    }
    assert world.stamp() == (False, b"")
    with pytest.raises(ValueError):
        AppearanceConfig.model_validate({"footer_links": links})
    # The same rule holds a statement link, named by its field.
    refused = _put("admin-token", {**CHANGED, "privacy_notice": href})
    assert refused.status_code == 422, refused.text
    assert refused.json()["detail"]["detail"] == f"Privacy notice: {reason}."


def test_th57_a_link_text_past_60_characters_and_a_ninth_link_are_refused(world: World) -> None:
    long = [{"text": "x" * 61, "href": "/help"}]
    refused = _put("admin-token", {**CHANGED, "header_links": long})
    assert (
        refused.json()["detail"]["detail"]
        == "Header link 1: the link text must be 1 to 60 characters."
    )
    nine = [{"text": f"Link {n}", "href": "/help"} for n in range(9)]
    refused = _put("admin-token", {**CHANGED, "header_links": nine})
    assert refused.status_code == 422
    assert refused.json()["detail"]["detail"] == "There may be at most 8 header links."
    extra = [{"text": "Help", "href": "/help", "rel": "opener"}]
    assert _put("admin-token", {**CHANGED, "header_links": extra}).status_code == 422
    assert world.stamp() == (False, b"")


WORDING_REFUSALS = [
    "<b>bold</b>",
    "a > b",
    "{{ x }}",
    "{% if 1 %}",
    "{# note #}",
    "one\ntwo",
    "one\rtwo",
    "y" * 501,
    "   ",
]


@pytest.mark.parametrize("words", WORDING_REFUSALS, ids=[w[:12] for w in WORDING_REFUSALS])
@pytest.mark.parametrize("field", ["footer_statement", "sign_in_sentence"])
def test_th58_a_wording_with_markup_template_syntax_a_line_break_or_past_500_is_refused(
    world: World, field: str, words: str
) -> None:
    """TH58: refused in the slot's words, nothing written; `osprey.yaml` refuses it too. A link text is held to the same plain rule."""
    refused = _put("admin-token", {**CHANGED, field: words})
    assert refused.status_code == 422, refused.text
    label = {
        "footer_statement": "The footer statement",
        "sign_in_sentence": "The sign-in sentence",
    }[field]
    assert refused.json()["detail"] == {
        "error": "appearance_refused",
        "field": field,
        "detail": f"{label} must be plain text of at most 500 characters: no < or >, no {{{{, {{% or {{#, and no line break.",
    }
    assert world.stamp() == (False, b"")
    with pytest.raises(ValueError):
        AppearanceConfig.model_validate({field: words})


def test_th58_a_link_text_with_markup_is_refused(world: World) -> None:
    refused = _put(
        "admin-token",
        {**CHANGED, "header_links": [{"text": "<script>x</script>", "href": "/help"}]},
    )
    assert refused.status_code == 422
    assert refused.json()["detail"]["detail"] == (
        "Header link 1: the link text must be plain text: no < or >, no {{, {% or {#, and no line break."
    )


def test_th59_good_values_are_saved_in_order_and_audited(world: World) -> None:
    """TH59: `/help`, an `https://` address on another host, and 8 links of 60 characters, saved and read back in order."""
    eight = [{"text": f"{n}" * 60, "href": f"/help?part={n}"} for n in range(1, 9)]
    body = {**CHANGED, "header_links": eight, "footer_links": WIDER["footer_links"], "privacy_notice": "https://www.example.gov.uk/privacy",
            "footer_statement": "z" * 500}  # fmt: skip
    saved = _put("admin-token", body)
    assert saved.status_code == 200, saved.text
    told = _client().get("/v1/appearance").json()
    assert told["header_links"] == eight
    assert told["privacy_notice"] == "https://www.example.gov.uk/privacy"
    row = world.audit.rows[-1]
    assert set(row["resolved_query"]["changed"]) >= {
        "header_links",
        "footer_links",
        "privacy_notice",
        "footer_statement",
    }
    assert row["resolved_query"]["changed"]["header_links"]["new"] == eight
    # `osprey.yaml` takes the same values, and its dump leaves the unset ones out.
    config = AppearanceConfig.model_validate({"brand": "govuk", "header_links": eight})
    assert (
        "footer_links" not in config.model_dump() and config.model_dump()["header_links"] == eight
    )
    assert "header_links" not in INSTALLED.model_dump()


#: The shared table of refusals (`OspreyFlow_Core/apps/pages/test/fixtures/appearance_wider/refusals.json`, beside the page tests): the page tests' fixture Conduit answers each row
#: in the same words (`admin-themes.test.ts`, TH60), so this case holds the fixture to the real check (rule 15).
TABLE = json.loads(
    (Path(__file__).resolve().parents[4] / "OspreyFlow_Core" / "apps" / "pages" / "test" / "fixtures" / "appearance_wider" / "refusals.json").read_text(encoding="utf-8")
)["rows"]


@pytest.mark.parametrize("row", TABLE, ids=[f"{r['key']}-{n}" for n, r in enumerate(TABLE)])
def test_th57_the_shared_table_is_the_real_checks_words(world: World, row: dict[str, Any]) -> None:
    refused = _put("admin-token", {**CHANGED, row["key"]: row["value"]})
    assert refused.status_code == 422, refused.text
    assert refused.json()["detail"] == {"error": "appearance_refused", "field": row["key"], "detail": row["detail"]}
    assert world.stamp() == (False, b"")
