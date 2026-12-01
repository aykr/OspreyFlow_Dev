"""There is no `pages` setting (the owner's ruling F1 of 1 December 2026, slice P1 of 0.7.5): "The
server-rendered pages are the front end of the whole site, on every install, a laptop included.
Remove the `pages.enabled` setting. There is no switch."

So a `pages:` section in `osprey.yaml` is an unknown key, refused in words as any other unknown key
is (`OspreyConfig` forbids extra keys), by the settings validation and by the loader the renderers
read the file with. The strict boolean loader the setting brought (`load_osprey_yaml`: YAML 1.1's
`yes` and `on` are not read as `true`) stays, for `appearance.govuk_identity`.

Which test fails if the invariant is broken (rule 12):

* the section taken in again -> `test_a_pages_section_is_refused_as_unknown_in_words` and
  `test_render_load_config_refuses_a_pages_section`, shown red against a schema that still has the
  field (`test_the_check_is_red_for_a_schema_that_still_takes_pages`)
* the setting read anywhere again -> `test_nothing_reads_a_pages_setting`
* YAML 1.1's `yes` read as true -> `test_the_deployment_loader_refuses_yes_and_on_in_words`, with
  the fault on record in `test_the_plain_loader_reads_yes_as_true_and_the_validator_cannot_tell`
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from pydantic import BaseModel, ConfigDict, ValidationError

from schemas.deployment import OspreyConfig, load_osprey_yaml

CORE = Path(__file__).resolve().parents[3] / "OspreyFlow_Core"

#: What pydantic says of a key a model forbids, beside the key's own name.
UNKNOWN = "Extra inputs are not permitted"


def _refused_as_unknown(model: type[BaseModel], raw: dict[str, Any]) -> bool:
    """Whether `raw` is refused, naming the `pages` key and calling it unknown."""
    try:
        model.model_validate(raw)
    except ValidationError as refused:
        return any(
            error["loc"][:1] == ("pages",) and error["msg"] == UNKNOWN
            for error in refused.errors()
        ) and "pages" in str(refused)
    return False


@pytest.mark.parametrize(
    "raw",
    [
        {"pages": {"enabled": True}},
        {"pages": {"enabled": False}},
        {"pages": {}},
        {"profile": "small", "network": {"public_origin": "https://osprey.example.org"},
         "pages": {"enabled": True}},
    ],
)  # fmt: skip
def test_a_pages_section_is_refused_as_unknown_in_words(raw: dict[str, Any]) -> None:
    assert "pages" not in OspreyConfig.model_fields
    assert _refused_as_unknown(OspreyConfig, raw)


def test_the_check_is_red_for_a_schema_that_still_takes_pages() -> None:
    """Rule 15: the check above, run on a schema with the field back, reports nothing refused."""

    class Section(BaseModel):
        model_config = ConfigDict(extra="forbid")
        enabled: bool = False

    class StillTakesIt(BaseModel):
        model_config = ConfigDict(extra="forbid")
        pages: Section = Section()

    assert not _refused_as_unknown(StillTakesIt, {"pages": {"enabled": True}})


def test_render_load_config_refuses_a_pages_section(tmp_path: Path) -> None:
    """The renderer's own loader, on the file as a person writes it."""
    from harness.render import load_config

    path = tmp_path / "osprey.yaml"
    path.write_text("profile: local-lite\npages:\n  enabled: true\n", encoding="utf-8")
    with pytest.raises(ValidationError, match=rf"pages\n\s+{UNKNOWN}"):
        load_config(path)


def test_nothing_reads_a_pages_setting() -> None:
    """No module of the harness, the command or the schemas reads `config.pages` or a
    `pages.enabled`, nor asks whether the page service is enabled."""
    found = []
    for folder in ("harness", "cli", "packages/schemas"):
        for path in sorted((CORE / folder).rglob("*.py")):
            text = path.read_text(encoding="utf-8")
            for needle in ("config.pages", ".pages.enabled", "PagesConfig", "pages_service.enabled"):
                if needle in text:
                    found.append(f"{path.relative_to(CORE)}: {needle}")
    assert found == []


# What PyYAML's own bool resolver reads as a boolean besides true and false.
SPELLINGS_YAML_1_1 = ["yes", "Yes", "YES", "on", "On", "ON", "no", "No", "NO", "off", "Off", "OFF"]


def _file(value: str) -> str:
    """An `osprey.yaml` as a person writes it: the value unquoted, as YAML 1.1 reads it."""
    return f"appearance:\n  brand: govuk\n  govuk_identity: {value}\n"


@pytest.mark.parametrize("value", SPELLINGS_YAML_1_1)
def test_the_plain_loader_reads_yes_as_true_and_the_validator_cannot_tell(value: str) -> None:
    """The fault, on record: `yaml.safe_load` follows YAML 1.1, so an unquoted `yes` arrives as the
    Python bool and no validator behind it can refuse it. The fix is in the loader."""
    loaded = yaml.safe_load(_file(value))
    assert isinstance(loaded["appearance"]["govuk_identity"], bool)
    OspreyConfig.model_validate(loaded)


@pytest.mark.parametrize("value", SPELLINGS_YAML_1_1)
def test_the_deployment_loader_refuses_yes_and_on_in_words(value: str) -> None:
    with pytest.raises(ValidationError, match=r"appearance\.govuk_identity must be true or false"):
        OspreyConfig.model_validate(load_osprey_yaml(_file(value)))


@pytest.mark.parametrize(
    ("value", "expected"),
    [("true", True), ("True", True), ("TRUE", True), ("false", False), ("False", False)],
)
def test_the_deployment_loader_still_reads_true_and_false(value: str, expected: bool) -> None:
    config = OspreyConfig.model_validate(load_osprey_yaml(_file(value)))
    assert config.appearance.govuk_identity is expected
