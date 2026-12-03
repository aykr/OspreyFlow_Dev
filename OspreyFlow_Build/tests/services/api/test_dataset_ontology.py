"""A dataset's own ontology (`services/api/dataset_ontology.py`; ADR-140 Amendment 24, draft, decisions
1 to 3; backlog B1, the owner's rulings R8 and R9 of 1 December 2026): the deployment's ontology as the
dataset's live model's packs filter it, with the live model's extensions in force added. Pure, but for
the model store's read.

What a mistake here would do, and the case that catches it:

- a dataset's own type missing, so its pipeline editor cannot offer it and its dry run refuses it:
  `test_the_dataset_ontology_holds_its_live_extensions_and_not_its_draft`;
- a draft's type offered before it is made live: the same test;
- one dataset's type offered in another's editor: `test_another_datasets_extensions_are_not_in_the_ontology`;
- a link type with no ends, or an entity type with no class, offered though nothing could load it:
  `test_a_link_type_without_ends_and_a_type_without_a_class_are_left_out`;
- a retired type still offered: `test_a_retired_extension_is_not_in_the_ontology`.
"""

from __future__ import annotations

import pytest

from ontology.loader import load_default_ontology
from schemas.dataset_model import MatchingRule, ModelExtension, TargetModelDraftInput
from schemas.domain import Principal
from services.api.dataset_ontology import dataset_ontology_of, with_extensions
from services.api.target_models import CORE_TYPES_FOR_TESTS, InMemoryTargetModelStore

ENGINEER = Principal(id="d.engineer", clearance="OFFICIAL", org_unit="unit-1")
ONTOLOGY = load_default_ontology()

BERTH = ModelExtension(
    name="Berth",
    kind="entity_type",
    added_in=1,
    pole_class="location",
    identifiers=["berth_code"],
    matching=MatchingRule(match_on="berth_code"),
)
BERTH_DEPTH = ModelExtension(
    name="depth", kind="property", on_type="Berth", added_in=1, value_type="float", indexed=False
)
BERTHED_AT = ModelExtension(
    name="BERTHED_AT", kind="link_type", added_in=1, from_type="Vehicle", to_type="Berth"
)


async def _live(store: InMemoryTargetModelStore, dataset: str, *extensions: ModelExtension) -> None:
    await store.open_draft(dataset, ENGINEER)
    await store.save_draft(dataset, TargetModelDraftInput(extensions=list(extensions)), ENGINEER)
    await store.make_live(dataset, 1, ENGINEER)


def _store() -> InMemoryTargetModelStore:
    return InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS)


async def test_the_dataset_ontology_holds_its_live_extensions_and_not_its_draft() -> None:
    store = _store()
    await _live(store, "ds-harbour", BERTH, BERTH_DEPTH, BERTHED_AT)
    await store.open_draft("ds-harbour", ENGINEER)
    quay = ModelExtension(name="Quay", kind="entity_type", added_in=2, pole_class="location")
    await store.save_draft(
        "ds-harbour",
        TargetModelDraftInput(extensions=[BERTH, BERTH_DEPTH, BERTHED_AT, quay]),
        ENGINEER,
    )
    composed = await dataset_ontology_of("ds-harbour", ONTOLOGY, store)
    berth = composed.entity_type("Berth")
    assert berth is not None
    assert (berth.pole_class, berth.channel, berth.shape, berth.identifiers) == (
        "location",
        "ochre",
        "pin",
        ["berth_code"],
    )
    assert {(p.name, p.type, p.indexed) for p in berth.properties} == {
        ("berth_code", "string", True),
        ("depth", "float", False),
    }
    link = composed.edge_type("BERTHED_AT")
    assert link is not None
    assert (link.from_types, link.to_types, link.directed, link.basis) == (
        ["Vehicle"],
        ["Berth"],
        True,
        "direct",
    )
    assert composed.entity_type("Quay") is None  # the draft's alone
    # The core is all there.
    assert composed.entity_type("Person") is not None


async def test_another_datasets_extensions_are_not_in_the_ontology() -> None:
    store = _store()
    await _live(store, "ds-harbour", BERTH, BERTHED_AT)
    await _live(store, "ds-other")
    other = await dataset_ontology_of("ds-other", ONTOLOGY, store)
    assert other.entity_type("Berth") is None
    assert other.edge_type("BERTHED_AT") is None


async def test_a_link_type_without_ends_and_a_type_without_a_class_are_left_out() -> None:
    bare_link = ModelExtension(name="NAMED_ONLY", kind="link_type", added_in=1)
    no_class = ModelExtension(name="Wing", kind="entity_type", added_in=1)
    composed = with_extensions(ONTOLOGY, [bare_link, no_class])
    assert composed.edge_type("NAMED_ONLY") is None
    assert composed.entity_type("Wing") is None


async def test_a_retired_extension_is_not_in_the_ontology() -> None:
    retired = BERTH.model_copy(update={"retired_in": 2})
    composed = with_extensions(ONTOLOGY, [retired])
    assert composed.entity_type("Berth") is None


async def test_a_dataset_with_no_model_yet_reads_the_whole_ontology() -> None:
    composed = await dataset_ontology_of("ds-new", ONTOLOGY, _store())
    assert {t.name for t in composed.entity_types} == {t.name for t in ONTOLOGY.entity_types}


@pytest.mark.parametrize("name", ["Berth", "BERTHED_AT"])
async def test_the_composition_is_red_without_its_extensions(
    name: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15, red: with the extensions left out, the dataset's own types are not offered."""
    from services.api import dataset_ontology

    monkeypatch.setattr(dataset_ontology, "with_extensions", lambda ontology, _extensions: ontology)
    store = _store()
    await _live(store, "ds-harbour", BERTH, BERTHED_AT)
    composed = await dataset_ontology.dataset_ontology_of("ds-harbour", ONTOLOGY, store)
    assert composed.entity_type(name) is None and composed.edge_type(name) is None
