"""A dataset's own ontology (ADR-140 Amendment 24, draft, decisions 1 to 3; backlog B1, the owner's
rulings R8 and R9 of 1 December 2026).

For a dataset, the deployment's ontology as its live model's packs filter it
(`rule_editor.ontology_in`), with the live model's extensions in force added:

- an **entity type** with a class becomes an `EntityTypeDef` drawn as its class says (ADR-140
  Amendment 22 item 3: the display is chosen automatically, from the core type of that class); its
  identifiers become the ontology's `identifiers`, each an indexed string property unless a
  property extension declares it; each property extension on it a `PropertyDef`. One saved with no
  class (before classes existed) is left out: nothing could draw or load it;
- a **link type** with both ends becomes a directed `direct` `EdgeTypeDef` between them, when both
  ends are entity types of the composed ontology. One with its name alone (as accepting a proposal
  adds one, ADR-143 decision 9) is left out: no pipeline is offered it.

A draft's extensions are never in it, and no other dataset's are (ADR-140 Amendment 22 item 4).
Nothing here is access control: the route that serves it asks for the dataset's own gate.
"""

from __future__ import annotations

from collections.abc import Sequence

from schemas.dataset_model import ModelExtension
from schemas.domain import (
    EdgeTypeDef,
    EntityTypeDef,
    OntologySchema,
    PoleClass,
    PropertyDef,
    PropertyType,
)

from .link_types import public_ontology
from .rule_editor import ontology_in
from .target_models import TargetModelStore

#: Each class's display, as the core type that stands for it has it
#: (`packages/ontology/default.yaml`: Person, Vehicle, Location, Event, Organisation). An object
#: takes no icon: the shape alone.
CLASS_DISPLAY: dict[str, tuple[str, str, str | None]] = {
    "person": ("indigo", "circle", "person"),
    "object": ("jade", "triangle", None),
    "location": ("ochre", "pin", "pin"),
    "event": ("moss", "diamond", "calendar"),
    "organisation": ("azure", "square", "building"),
}


def _properties(extensions: Sequence[ModelExtension], on: str) -> list[PropertyDef]:
    return [
        PropertyDef(name=e.name, type=e.value_type or PropertyType.STRING, indexed=e.indexed)
        for e in extensions
        if e.kind == "property" and e.on_type == on
    ]


def _entity(extension: ModelExtension, extensions: Sequence[ModelExtension]) -> EntityTypeDef:
    channel, shape, icon = CLASS_DISPLAY[str(extension.pole_class)]
    declared = _properties(extensions, extension.name)
    named = {p.name for p in declared}
    identifiers = [
        PropertyDef(name=i, type=PropertyType.STRING, indexed=True)
        for i in extension.identifiers
        if i not in named
    ]
    return EntityTypeDef(
        name=extension.name,
        pole_class=PoleClass(str(extension.pole_class)),
        channel=channel,
        shape=shape,
        icon=icon,
        identifiers=list(extension.identifiers),
        properties=[*identifiers, *declared],
    )


def with_extensions(
    ontology: OntologySchema, extensions: Sequence[ModelExtension]
) -> OntologySchema:
    """`ontology` with each extension in force that can be drawn and loaded added; a name the
    ontology already has is left as it is (the store refuses a core name; a pack's stands)."""
    in_force = [e for e in extensions if e.retired_in is None]
    held = {t.name for t in ontology.entity_types} | {t.name for t in ontology.edge_types}
    entities = [
        _entity(e, in_force)
        for e in in_force
        if e.kind == "entity_type" and e.pole_class is not None and e.name not in held
    ]
    known = {t.name for t in ontology.entity_types} | {t.name for t in entities}
    links = [
        EdgeTypeDef.model_validate(
            {
                "name": e.name,
                "from": [e.from_type],
                "to": [e.to_type],
                "directed": True,
                "basis": "direct",
                "properties": _properties(in_force, e.name),
            }
        )
        for e in in_force
        if e.kind == "link_type"
        and e.from_type in known
        and e.to_type in known
        and e.name not in held
    ]
    return ontology.model_copy(
        update={
            "entity_types": [*ontology.entity_types, *entities],
            "edge_types": [*ontology.edge_types, *links],
        }
    )


async def checked_ontology_of(
    dataset_id: str | None, ontology: OntologySchema, models: TargetModelStore | None
) -> OntologySchema:
    """The ontology a pipeline of `dataset_id` is checked and run against (ADR-140 Amendment 24,
    draft, decision 5): the deployment's whole ontology, as every check read it before, with the
    dataset's live types added. Not narrowed to the dataset's packs, so nothing that passed before
    is refused now; another dataset's types and a draft's are not in it. No dataset, no model store
    or no live model: the deployment's, unchanged."""
    if dataset_id is None or models is None:
        return ontology
    live = await models.live(dataset_id)
    return ontology if live is None else with_extensions(ontology, live.extensions)


async def dataset_ontology_of(
    dataset_id: str, ontology: OntologySchema, models: TargetModelStore
) -> OntologySchema:
    """The ontology a pipeline of `dataset_id` is offered and checked against. A dataset with no
    live model yet reads the whole ontology, as `ontology_in` gives it for no packs known."""
    live = await models.live(dataset_id)
    if live is None:
        return public_ontology(ontology)
    return with_extensions(ontology_in(ontology, set(live.packs)), live.extensions)
