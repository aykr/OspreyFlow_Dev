"""`governance.session_hours`: one sign-in covers a day's captures (the owner's ruling R261, 11 December 2026; ADR-152 decision 4 and
ADR-050 Amendment 4, amended). Bounded 8 to 12, default 8 (today's policy); written into the page service's environment
(`OSPREY_PAGES_SESSION_HOURS`) and the realm's SSO lifetimes (`ssoSessionMaxLifespan`, `ssoSessionIdleTimeout`) from the one setting.

Which test fails if it is broken (rule 12), and each is shown red before the code (rule 15):

* outside 8 to 12 is refused in words: `test_the_setting_is_refused_outside_8_to_12`;
* the default leaves every deployment as it is, byte for byte: `test_without_the_setting_nothing_is_written` (and the stored
  reference renders in `test_reference_render.py`, which this setting must not move);
* 12 reaches the pages environment and the realm: `test_12_reaches_the_pages_environment`, `test_12_reaches_the_realm_document`;
* the Keycloak lifetimes are never shorter than the service's: `test_the_realm_lifetimes_match_the_services_limits`;
* an existing realm is brought to it by registration: `test_register_sign_in.py::test_registration_writes_the_session_lifetimes_into_an_existing_realm`.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from harness.pages_service import service_environment
from harness.realm import render_realm, render_realm_json, session_lifetime_rules
from pydantic import ValidationError
from tools import reference_render as ref

from schemas.deployment import OspreyConfig


def _config(hours: int | None = None) -> OspreyConfig:
    raw: dict[str, Any] = ref.raw_config("small")
    if hours is not None:
        raw["governance"] = {**raw.get("governance", {}), "session_hours": hours}
    return OspreyConfig.model_validate(raw)


@pytest.mark.parametrize("hours", [7, 13, 0, -1, 24])
def test_the_setting_is_refused_outside_8_to_12(hours: int) -> None:
    with pytest.raises(ValidationError) as refused:
        _config(hours)
    assert "session_hours" in str(refused.value)
    assert "8 to 12" in str(refused.value)


@pytest.mark.parametrize("value", [8.5, "twelve", True])
def test_the_setting_is_a_whole_number(value: object) -> None:
    with pytest.raises(ValidationError):
        OspreyConfig.model_validate({**ref.raw_config("small"), "governance": {"session_hours": value}})


def test_the_default_is_unset_and_means_8() -> None:
    """Unset, not a stored 8: a stored default would be dumped into the cluster's rendered `osprey.yaml` and move its bytes."""
    assert _config().governance.session_hours is None
    assert session_lifetime_rules(_config()) == session_lifetime_rules(_config(8)) == {}


def test_without_the_setting_nothing_is_written() -> None:
    env = service_environment(_config(), with_sign_in=True)
    assert "OSPREY_PAGES_SESSION_HOURS" not in env
    realm = render_realm(_config())
    assert not [key for key in realm if key.startswith(("ssoSession", "clientSession", "offlineSession"))]
    assert session_lifetime_rules(_config()) == {}


def test_8_set_explicitly_is_the_same_as_absent_byte_for_byte() -> None:
    assert service_environment(_config(8), with_sign_in=True) == service_environment(_config(), with_sign_in=True)
    assert render_realm_json(_config(8)) == render_realm_json(_config())


def test_12_reaches_the_pages_environment() -> None:
    assert service_environment(_config(12), with_sign_in=True)["OSPREY_PAGES_SESSION_HOURS"] == "12"
    others = {k: v for k, v in service_environment(_config(12), with_sign_in=True).items() if k != "OSPREY_PAGES_SESSION_HOURS"}
    assert others == service_environment(_config(), with_sign_in=True)


def test_12_reaches_the_realm_document() -> None:
    realm = json.loads(render_realm_json(_config(12)))
    assert realm["ssoSessionMaxLifespan"] == 12 * 3600
    assert realm["ssoSessionIdleTimeout"] == 12 * 3600


def test_the_realm_lifetimes_match_the_services_limits() -> None:
    """The service's absolute limit and its idle limit are `hours` each, so Keycloak's session must live at least as long."""
    for hours in (9, 10, 11, 12):
        rules = session_lifetime_rules(_config(hours))
        assert rules["ssoSessionMaxLifespan"] >= hours * 3600
        assert rules["ssoSessionIdleTimeout"] >= hours * 3600
