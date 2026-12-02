"""The Welcome's settings reach the page service (0.7.5 foundation, slice H4; ADR-115 decision 8).

`welcome.about`, `welcome.account_help` and `welcome.service_status` in `osprey.yaml` are written into the page service's environment
by `harness.pages_service.frame_environment`, which the compose file and the chart both carry: `OSPREY_PAGES_WELCOME_ABOUT` only when
the About section is turned off (the service's default is on), and the two addresses only when they are set.

Which test fails if it is broken (rule 12): each case below, red before the variables were written.
"""

from __future__ import annotations

from harness.pages_service import frame_environment
from tools import reference_render as ref

from schemas.deployment import OspreyConfig


def _config(welcome: dict[str, object] | None) -> OspreyConfig:
    raw = ref.raw_config("small")
    if welcome is not None:
        raw["welcome"] = welcome
    return OspreyConfig.model_validate(raw)


def test_the_welcome_left_as_it_is_writes_nothing() -> None:
    env = frame_environment(_config(None))
    assert not {"OSPREY_PAGES_WELCOME_ABOUT", "OSPREY_PAGES_ACCOUNT_HELP", "OSPREY_PAGES_SERVICE_STATUS"} & set(env)


def test_about_turned_off_is_written_as_0() -> None:
    assert frame_environment(_config({"about": False}))["OSPREY_PAGES_WELCOME_ABOUT"] == "0"


def test_the_help_and_status_addresses_are_written_as_given() -> None:
    env = frame_environment(_config({"account_help": "https://help.example.test/accounts", "service_status": "https://status.example.test/"}))
    assert env["OSPREY_PAGES_ACCOUNT_HELP"] == "https://help.example.test/accounts"
    assert env["OSPREY_PAGES_SERVICE_STATUS"] == "https://status.example.test/"
