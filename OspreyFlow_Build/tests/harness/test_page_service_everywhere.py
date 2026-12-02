"""The page service runs on every install, with no switch (the owner's ruling F1 of 1 December 2026,
slice P1 of 0.7.5): "The server-rendered pages are the front end of the whole site, on every
install, a laptop included. Remove the `pages.enabled` setting. There is no switch."

**What is asked, and which case fails if it is broken (rule 12).**

* Every shape that renders (local-lite over HTTPS, small, cluster), under each brand, from a file
  that says nothing about the page service, renders the `pages` service with its sign-in:
  `test_every_shape_renders_the_page_service_with_nothing_asked`.
* The refusals of `harness.page_addresses` stay, in words, and none names a setting that no longer
  exists: `test_lite_over_plain_http_is_refused_in_words`, `test_no_refusal_names_a_setting`.
* The cloud-platform shape is out of this release (it needs organisation sign-in, which the page
  service does not have there): its render stays refused, in words, whatever the file says:
  `test_the_cloud_platform_render_is_refused_in_words`.
* No GOV.UK tree state turns anything on or off any more (the I22 cutover is gone): a complete
  tree renders exactly what a partial one does: `test_the_govuk_tree_state_changes_nothing`.

Renders with the reference render's pinned resolver; writes nothing; needs no Docker.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any
from unittest import mock

import pytest
import yaml
from harness import page_addresses
from tools import reference_render as ref

from schemas.deployment import OspreyConfig
from tests.harness.page_addresses_fixtures import render_of

LITE_HTTPS = "https://ospreyflow.localhost"


def _config(shape: str, brand: str, *, origin: str | None = None) -> OspreyConfig:
    raw = ref.raw_config(shape)
    if shape == "local-lite":
        raw["network"]["public_origin"] = origin or LITE_HTTPS
    if brand == "govuk":
        raw["appearance"] = dict(ref.GOVUK_APPEARANCE)
    return OspreyConfig.model_validate(raw)


def _pages_environment(shape: str, artefacts: dict[str, str]) -> dict[str, str] | None:
    if shape in ("local-lite", "small"):
        services = yaml.safe_load(artefacts["compose.yaml"])["services"]
        found = services.get("pages")
        return None if found is None else {k: str(v) for k, v in found["environment"].items()}
    workloads = {w["name"]: w for w in yaml.safe_load(artefacts["values.yaml"])["workloads"]}
    found = workloads.get("pages")
    if found is None:
        return None
    return {e["name"]: str(e.get("value", e.get("secret"))) for e in found.get("env", [])}


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("shape", ["local-lite", "small", "cluster"])
def test_every_shape_renders_the_page_service_with_nothing_asked(shape: str, brand: str) -> None:
    config = _config(shape, brand)
    environment = _pages_environment(shape, render_of(config))
    assert environment is not None, f"{shape} ({brand}) renders no page service"
    for variable in (
        page_addresses.ORIGIN_VARIABLE,
        page_addresses.ISSUER_VARIABLE,
        page_addresses.CLIENT_ID_VARIABLE,
    ):
        assert variable in environment, (shape, brand, variable)


def test_lite_over_plain_http_is_refused_in_words() -> None:
    config = _config("local-lite", "ospreyflow", origin="http://ospreyflow.localhost")
    with pytest.raises(page_addresses.PageServiceNeedsHttps, match="over plain HTTP") as refused:
        render_of(config)
    assert "pages.enabled" not in str(refused.value)


def test_no_refusal_names_a_setting() -> None:
    texts = [
        value
        for name, value in vars(page_addresses).items()
        if name.isupper() and isinstance(value, str)
    ]
    texts += [part for value in vars(page_addresses).values() if isinstance(value, tuple)
              for part in value if isinstance(part, str)]  # fmt: skip
    assert texts, "no refusal words found to read"
    assert [text for text in texts if "pages.enabled" in text] == []
    assert not hasattr(page_addresses, "CUTOVER")
    assert "cutover" not in page_addresses.ERRORS


@pytest.mark.cloud_platform_refused
@pytest.mark.parametrize("name", ["development", "poc"])
def test_the_cloud_platform_render_is_refused_in_words(name: str) -> None:
    from harness.render import render

    raw = yaml.safe_load((ref.CLOUD_PLATFORM_FIXTURES / f"{name}.yaml").read_text("utf-8"))
    config = OspreyConfig.model_validate(raw)
    with pytest.raises(page_addresses.PageServiceNotOnThisShape) as refused:
        render(config, resolver=ref.resolver)
    words = str(refused.value)
    assert "cloud-platform shape" in words and "sign in" in words, words
    assert "pages.enabled" not in words


def test_the_conftest_takes_the_refusal_out_for_the_renderers_other_tests() -> None:
    """The suite's own bypass (`tests/conftest.py`) is in force for an unmarked test, so a cloud
    render here gets past the page service's refusal (and is refused for nothing else)."""
    from harness.cloud_platform import _page_service_cannot_sign_in

    raw = yaml.safe_load((ref.CLOUD_PLATFORM_FIXTURES / "development.yaml").read_text("utf-8"))
    assert _page_service_cannot_sign_in(OspreyConfig.model_validate(raw)) is None


@pytest.fixture
def _tree_state() -> Iterator[Any]:
    from scripts import tree_parity

    with mock.patch.object(tree_parity, "govuk_tree_state") as state:
        yield state


@pytest.mark.parametrize("shape", ["small", "cluster"])
def test_the_govuk_tree_state_changes_nothing(shape: str, _tree_state: Any) -> None:
    from scripts import tree_parity

    config = _config(shape, "govuk")
    _tree_state.return_value = "partial"
    with ref.pinned_inputs():
        partial = render_of(config)
    _tree_state.return_value = tree_parity.COMPLETE
    with ref.pinned_inputs():
        complete = render_of(config)
    assert complete == partial
