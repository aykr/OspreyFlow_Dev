"""The app's lifespan leaves no closed `dataset_types` on the shared app (review3's and B3's finding
of 7 December 2026; the conductor's 09:19 word). ADR-140 Amendment 24's `DatasetTypesGraph` is set
on `app.state` at start-up (`4b9a5c6ad`) and its ArcadeDB client closed at shutdown, but it was
never taken off the state, as every other closed store is. A later test in the same session, on an
app with no lifespan, that reaches *Make live* or reads dataset types then met a dead client, or
not, by the order the files ran in.

What a mistake here would do, and the case that catches it (rule 12), in this file's own order:

- the lifespan's shutdown leaving the closed graph on the state:
  `test_the_lifespan_takes_its_dataset_types_off_the_app_at_shutdown`;
- a later test, with no lifespan, reading dataset types and meeting what was left:
  `test_a_later_app_with_no_lifespan_reads_no_dataset_types`, which runs after the first.

Store-backed: the real lifespan against the shared test stores, as `test_promotion_sweep_live.py`
runs it.
"""

from __future__ import annotations

import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from services.api.app import app, get_dataset_types
from starlette.requests import Request

pytestmark = pytest.mark.store

@pytest.fixture
def api_env(jwks_url: str) -> Iterator[None]:
    """The lifespan's own settings, as `test_promotion_sweep_live.py` gives them, put back after."""
    keys = ("OIDC_JWKS_URL", "OIDC_ALGORITHMS", "ARCADEDB_DATABASE")
    previous = {k: os.environ.get(k) for k in keys}
    os.environ.update(
        {"OIDC_JWKS_URL": jwks_url, "OIDC_ALGORITHMS": "RS256", "ARCADEDB_DATABASE": "ospreyflow"}
    )
    try:
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def _request() -> Request:
    return Request({"type": "http", "app": app, "headers": [], "method": "GET", "path": "/"})


def test_the_lifespan_takes_its_dataset_types_off_the_app_at_shutdown(api_env: None) -> None:
    with TestClient(app):
        assert app.state.dataset_types is not None
    assert getattr(app.state, "dataset_types", None) is None


def test_a_later_app_with_no_lifespan_reads_no_dataset_types() -> None:
    """Runs after the case above in this file: an app with no lifespan, as a route rig's, reads
    none, never the graph a lifespan before it closed."""
    assert get_dataset_types(_request()) is None
