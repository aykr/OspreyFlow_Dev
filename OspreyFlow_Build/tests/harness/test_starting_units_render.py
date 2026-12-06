"""A fresh install declares its starting units (R89, ADR-145 Amendment 21; the conductor's ruling of 5 December 2026, 20:43): the
units the installer's own accounts are given, so its verify and demo accounts and its first administrator open their unit's data
from the first start. The render puts them in the Conduit's own environment as `OSPREY_INITIAL_UNITS`, a JSON list (a unit's name
may hold a comma): the installer's fact, not a line of the operator's env file. Every installer renders the Conduit from the same
service: compose's, and the cluster's and the cloud platform's containers translated from it.

Each invariant and the case that fails without it:
- a fresh render's Conduit names exactly the units the installer's accounts hold, the arrivals' "unassigned" never
  (`test_a_fresh_render_declares_the_installers_units`);
- the cluster's and the cloud platform's Conduit carry the same setting
  (`test_the_cluster_render_carries_them`, `test_the_cloud_platform_render_carries_them`);
- each value is one the Conduit reads: a JSON list of unit names
  (`test_the_rendered_setting_is_what_the_conduit_reads`);
- the Conduit opens its units store with the setting from its environment, at its start
  (`test_the_conduit_opens_its_units_with_the_setting`).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import ast
import json
from pathlib import Path
from typing import Any

import harness.first_admin as first_admin
import harness.realm as realm
import services.api.app as conduit
import yaml
from harness.render import render
from ontology.handling import load_uk_le_scheme
from services.api.org_units import STARTING_UNITS_SETTING, starting_units_from
from tools.cp_policy_check import FIXTURES

from schemas.deployment import OspreyConfig
from tests.harness.test_cloud_platform_render import _containers as _cloud_containers
from tests.harness.test_cloud_platform_render import _values as _cloud_values
from tests.harness.test_cluster_render import _containers as _cluster_containers
from tests.harness.test_cluster_render import cluster_config, values_for


def _accounts_units() -> set[str]:
    """Every unit an account the installer makes is given: the verify subject, the demo analyst and engineer, the first
    administrator."""
    units: set[str] = set()
    for name in dir(realm):
        value = getattr(realm, name)
        if name.endswith("_ATTRIBUTES") and isinstance(value, dict) and isinstance(value.get("org_unit"), list):
            units.update(value["org_unit"])
    admin = first_admin.first_administrator("admin", code="x", scheme=load_uk_le_scheme())
    units.update(admin["attributes"]["org_unit"])
    return units


def _compose_conduit_environment() -> dict[str, str]:
    compose = yaml.safe_load(render(OspreyConfig(), allow_unpinned=True).artefacts["compose.yaml"])
    return dict(compose["services"]["api"]["environment"])


def _conduit_container_value(containers: list[dict[str, Any]]) -> str:
    """The setting in the chart's Conduit container (`api`), the one container that carries it."""
    found = [
        entry["value"]
        for container in containers
        for entry in container.get("env") or []
        if isinstance(entry, dict) and entry.get("name") == STARTING_UNITS_SETTING
    ]
    assert len(found) == 1, found
    return str(found[0])


def test_a_fresh_render_declares_the_installers_units() -> None:
    named = json.loads(_compose_conduit_environment()[STARTING_UNITS_SETTING])
    assert sorted(named) == sorted(_accounts_units()) == sorted(realm.STARTING_UNITS)
    assert "verify" in named and "administration" in named
    # A person arriving through the organisation's provider is meant to open nothing until an administrator gives them a unit.
    assert realm.ORGANISATION_ARRIVAL_ATTRIBUTES["org_unit"] not in named
    # The Conduit refuses that unit in the setting too, by the same name (N1).
    from services.api.org_units import ARRIVALS_UNIT

    assert realm.ORGANISATION_ARRIVAL_ATTRIBUTES["org_unit"] == ARRIVALS_UNIT


def test_the_cluster_render_carries_them() -> None:
    containers = _cluster_containers(values_for(cluster_config()))
    assert json.loads(_conduit_container_value(containers)) == list(realm.STARTING_UNITS)


def test_the_cloud_platform_render_carries_them() -> None:
    raw = yaml.safe_load((FIXTURES / "development.yaml").read_text(encoding="utf-8"))
    containers = _cloud_containers(_cloud_values(OspreyConfig.model_validate(raw)))
    assert json.loads(_conduit_container_value(containers)) == list(realm.STARTING_UNITS)


def test_the_rendered_setting_is_what_the_conduit_reads() -> None:
    assert starting_units_from(_compose_conduit_environment()) == realm.STARTING_UNITS


def test_the_conduit_opens_its_units_with_the_setting() -> None:
    """The one call that opens the deployment's units store passes `starting_units_from(os.environ)`."""
    tree = ast.parse(Path(conduit.__file__).read_text(encoding="utf-8"))
    opened = [
        node for node in ast.walk(tree)
        if isinstance(node, ast.Call) and ast.unparse(node.func).endswith("OrgUnitStore.connect")
    ]  # fmt: skip
    assert len(opened) == 1, [ast.unparse(n) for n in opened]
    given = {k.arg: ast.unparse(k.value) for k in opened[0].keywords}
    assert given.get("starting_units") == "org_units_module.starting_units_from(os.environ)", given
