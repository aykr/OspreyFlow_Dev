"""The Conduit's appearance file in the rendered deployment (`06_DECISIONS.md` ADR-152 Amendment 6
point 3; Scenario TH, row TH12; slice AD4a1): a named volume of its own, `appearance-settings`,
mounted on the Conduit alone at `/run/osprey/appearance-settings` and named to it in
`OSPREY_APPEARANCE_SETTINGS_DIR`; on a cluster, a folder of the shared volume that every Conduit
replica mounts, so a change made through one is read by all; and the Conduit's image makes the
folder, owned by its user, `700`, so the named volume takes it on first mount.

Each shape is rendered as `tools.reference_render` renders it (the compose shapes `small` and
`local-lite`, the Helm shapes `cluster` and `cloud-platform`), under both brands."""

from __future__ import annotations

import pytest
import yaml
from harness.cluster import SHARED_VOLUMES
from harness.render import APPEARANCE_SETTINGS_PATH

from tools.layout import REPO
from tools.reference_render import pinned_inputs, render_shape

MOUNT = "appearance-settings:/run/osprey/appearance-settings"
BRANDS = ["ospreyflow", "govuk"]


def _shape(shape: str, brand: str) -> dict[str, bytes]:
    with pinned_inputs():
        return render_shape(shape, brand)


def test_the_folder_is_the_one_amendment_6_names() -> None:
    assert APPEARANCE_SETTINGS_PATH == "/run/osprey/appearance-settings"


@pytest.mark.parametrize("brand", BRANDS)
@pytest.mark.parametrize("shape", ["small", "local-lite"])
def test_the_appearance_file_has_a_volume_of_its_own_on_the_conduit_alone(
    shape: str, brand: str
) -> None:
    compose = yaml.safe_load(_shape(shape, brand)["compose.yaml"])
    services = compose["services"]
    api = services["api"]
    assert MOUNT in api["volumes"]
    assert api["environment"]["OSPREY_APPEARANCE_SETTINGS_DIR"] == "/run/osprey/appearance-settings"
    assert compose["volumes"]["appearance-settings"] == {"driver": "local"}
    others = [
        name
        for name, service in services.items()
        if name != "api"
        and any(str(v).split(":")[0] == "appearance-settings" for v in service.get("volumes", []))
    ]
    assert others == [], f"the appearance volume is mounted on {others}, not the Conduit alone"
    # Never inside the maps' volume, nor the models'.
    assert not any(
        str(v).endswith("/run/osprey/map-settings/appearance") for v in api["volumes"]
    )


@pytest.mark.parametrize("brand", BRANDS)
@pytest.mark.parametrize("shape", ["cluster", "cloud-platform"])
def test_every_conduit_replica_shares_the_appearance_folder(shape: str, brand: str) -> None:
    assert SHARED_VOLUMES["appearance-settings"] == "appearance-settings"
    values = yaml.safe_load(_shape(shape, brand)["values.yaml"])
    holders = _workloads_mounting(values, "/run/osprey/appearance-settings")
    assert holders == ["api"], holders


def _workloads_mounting(values: dict[str, object], mount_path: str) -> list[str]:
    """The chart's workloads and jobs (each a `name` with its `shared` folders) that mount
    `mount_path`."""
    found = []
    for section in ("workloads", "jobs"):
        for workload in values.get(section) or []:  # type: ignore[attr-defined]
            shared = workload.get("shared") or []
            if any(m.get("mountPath") == mount_path for m in shared):
                assert [m["subPath"] for m in shared if m.get("mountPath") == mount_path] == [
                    "appearance-settings"
                ], workload["name"]
                found.append(workload["name"])
    return found


def test_the_conduits_image_makes_the_folder_its_own() -> None:
    dockerfile = (REPO / "OspreyFlow_Core" / "services" / "api" / "Dockerfile").read_text()
    assert (
        "RUN mkdir -p /run/osprey/appearance-settings && chown osprey:osprey "
        "/run/osprey/appearance-settings \\\n    && chmod 700 /run/osprey/appearance-settings"
    ) in dockerfile

