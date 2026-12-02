"""No deployment runs the React workspace (the owner's rulings of 1 December 2026: React is removed
from the product; slice D2 of 0.7.5). The page service is the whole front end: the front proxy
sends every path the workspace answered to `pages:8090`, the workspace image is not built, pulled,
tagged or signed, and the page service loads the GOV.UK tree whatever `appearance.brand` says.

**What is asked, and which case fails if it is broken (rule 12).**

* Every compose shape, under each brand, renders `pages` and no `workspace`, and names no
  workspace image: `test_every_compose_shape_has_pages_and_no_workspace`.
* The cluster's values hold no workspace workload, image, port or replica count:
  `test_the_cluster_render_has_no_workspace`.
* The front proxy sends `/`, an arbitrary page's path and `/v1/...` to the page service, which
  forwards `/v1` itself (`apps/pages/server/forward.ts`) and the live stream (`stream.ts`); the
  sign-in page's `/assets/govuk/` comes from it too; no upstream is the workspace:
  `test_the_front_proxy_sends_every_path_to_the_page_service`, with the resolver shown red on a
  Caddyfile that still sends `/` to the workspace
  (`test_the_route_check_is_red_for_a_workspace_route`).
* `OSPREY_PAGES_TREE` is `govuk` under both brands: `test_the_tree_is_govuk_under_every_brand`.
* The release's signed images name the page service and not the workspace:
  `test_the_signed_images_are_the_page_services_not_the_workspaces`.

Renders with the reference render's pinned resolver; writes nothing; needs no Docker or Caddy.
"""

from __future__ import annotations

import re

import pytest
import yaml
from tools import reference_render as ref

from schemas.deployment import OspreyConfig
from tests.harness.page_addresses_fixtures import render_of

PAGES = "pages:8090"
SHAPE_ORIGINS = {"local-lite": "https://ospreyflow.localhost", "small": None, "cluster": None}


def _config(shape: str, brand: str) -> OspreyConfig:
    raw = ref.raw_config(shape)
    if SHAPE_ORIGINS[shape]:
        raw["network"]["public_origin"] = SHAPE_ORIGINS[shape]
    if brand == "govuk":
        raw["appearance"] = dict(ref.GOVUK_APPEARANCE)
    return OspreyConfig.model_validate(raw)


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("shape", ["local-lite", "small"])
def test_every_compose_shape_has_pages_and_no_workspace(shape: str, brand: str) -> None:
    artefacts = render_of(_config(shape, brand))
    services = yaml.safe_load(artefacts["compose.yaml"])["services"]
    assert "pages" in services
    assert "workspace" not in services
    images = [str(s.get("image", "")) for s in services.values()]
    assert [i for i in images if "/workspace" in i] == []
    assert "apps/workspace" not in artefacts["compose.yaml"]
    assert "/workspace" not in artefacts["versions.lock"]


@pytest.mark.parametrize("brand", ref.BRANDS)
def test_the_cluster_render_has_no_workspace(brand: str) -> None:
    from harness import cluster

    values = yaml.safe_load(render_of(_config("cluster", brand))["values.yaml"])
    names = [w["name"] for w in values["workloads"]]
    assert "pages" in names and "workspace" not in names, names
    images = [str(w.get("image", "")) for w in values["workloads"]]
    assert [i for i in images if "/workspace" in i] == []
    assert "workspace" not in cluster.REPLICAS and "workspace" not in cluster.PORTS
    assert "workspace" not in cluster.READY_WITHOUT_HEALTHCHECK


def _site_blocks(caddyfile: str) -> dict[str, list[str]]:
    """Each site block of a Caddyfile by its first address's host, as its lines."""
    blocks: dict[str, list[str]] = {}
    current: list[str] | None = None
    depth = 0
    for line in caddyfile.splitlines():
        if current is None:
            opened = re.match(r"^(https?://[^\s,{]+)[^{]*\{\s*$", line)
            if opened:
                host = opened.group(1).split("://", 1)[1].split(":")[0]
                current, depth = blocks.setdefault(host, []), 1
            continue
        depth += line.count("{") - line.count("}")
        if depth <= 0:
            current = None
            continue
        current.append(line)
    return blocks


def upstream_for(caddyfile: str, host: str, path: str) -> str | None:
    """Where the site `host` sends `path`: its named `path` matchers read, its `handle` blocks in
    order (the first whose matcher takes the path), or a bare `reverse_proxy`. Enough of Caddy's
    rules for the Caddyfiles `harness.site` writes, and no more."""
    lines = _site_blocks(caddyfile)[host]
    matchers: dict[str, list[str]] = {}
    for line in lines:
        named = re.match(r"^\s*@(\S+)\s+path\s+(.+)$", line)
        if named:
            matchers[named.group(1)] = named.group(2).split()

    def takes(patterns: list[str]) -> bool:
        return any(
            path == p or (p.endswith("*") and path.startswith(p[:-1])) for p in patterns
        )

    handler: list[str] | None = None
    for index, line in enumerate(lines):
        opened = re.match(r"^\s*handle(?:\s+(\S+))?\s*\{\s*$", line)
        if opened:
            matcher = opened.group(1)
            if matcher is None:
                patterns = ["*"]
            elif matcher.startswith("@"):
                patterns = matchers.get(matcher[1:], [])
            else:
                patterns = [matcher]
            if patterns == ["*"] or takes(patterns):
                handler = lines[index + 1 :]
                break
    for line in handler if handler is not None else lines:
        proxied = re.match(r"^\s*reverse_proxy\s+(\S+)\s*$", line)
        if proxied:
            return proxied.group(1)
    return None


PATHS = ("/", "/cases/c-1/graph", "/studio/datasets", "/session/callback", "/v1/me")


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("shape", ["local-lite", "small", "cluster"])
def test_the_front_proxy_sends_every_path_to_the_page_service(shape: str, brand: str) -> None:
    from harness.site import render_caddyfile, sites

    config = _config(shape, brand)
    caddyfile = render_caddyfile(config, doors=shape != "cluster")
    names = sites(config)
    for path in PATHS:
        assert upstream_for(caddyfile, names.host, path) == PAGES, (shape, brand, path)
    assert "workspace" not in caddyfile
    if brand == "govuk":
        assert upstream_for(caddyfile, names.identity_host, "/assets/govuk/x.css") == PAGES


def test_the_route_check_is_red_for_a_workspace_route() -> None:
    """Rule 15: the shape the Caddyfile had with the workspace, a `@pages` matcher for the page
    service's own paths and everything else to the workspace, read by the same resolver."""
    planted = "\n".join([
        "https://osprey.example.org {",
        "\t@pages path /session /session/* /assets/pages /assets/pages/*",
        "\thandle @pages {",
        f"\t\treverse_proxy {PAGES}",
        "\t}",
        "\thandle {",
        "\t\treverse_proxy workspace:8080",
        "\t}",
        "}",
    ])  # fmt: skip
    assert upstream_for(planted, "osprey.example.org", "/session/callback") == PAGES
    assert upstream_for(planted, "osprey.example.org", "/") == "workspace:8080"
    assert upstream_for(planted, "osprey.example.org", "/cases/c-1/graph") == "workspace:8080"


@pytest.mark.parametrize("brand", ref.BRANDS)
@pytest.mark.parametrize("shape", ["local-lite", "small", "cluster"])
def test_the_tree_is_govuk_under_every_brand(shape: str, brand: str) -> None:
    artefacts = render_of(_config(shape, brand))
    if shape == "cluster":
        values = yaml.safe_load(artefacts["values.yaml"])
        pages = next(w for w in values["workloads"] if w["name"] == "pages")
        tree = {e["name"]: e.get("value") for e in pages["env"]}["OSPREY_PAGES_TREE"]
    else:
        services = yaml.safe_load(artefacts["compose.yaml"])["services"]
        tree = services["pages"]["environment"]["OSPREY_PAGES_TREE"]
    assert tree == "govuk"


def test_the_signed_images_are_the_page_services_not_the_workspaces() -> None:
    from harness import render, signatures

    assert "workspace" not in signatures.SIGNED_SERVICES
    assert "pages" in signatures.OWNED_SERVICES
    assert "workspace" not in render.GOVUK_IDENTITY_SERVICES
    for brand in ref.BRANDS:
        services = [i.service for i in render.service_images(_config("small", brand))]
        assert "pages" in services and "workspace" not in services
