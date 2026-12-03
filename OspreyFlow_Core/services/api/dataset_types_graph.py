"""The graph store holds every dataset's live types (ADR-140 Amendment 24, draft, decision 6;
backlog B1; the owner's ruling R8 of 1 December 2026: a type added on screen works end to end, the
load included).

The graph adapter checks every write against the one schema applied to it, and the link-type
service applies the deployment's ontology again at each refresh (`LinkTypeService.refresh`). This
wrapper sits in front of the graph so that every schema applied through it carries each dataset's
live types as well (`dataset_ontology.with_extensions`, dataset by dataset; a name already held is
left as it is). It learns the types at start (`TargetModelStore.all_live`), at *Make live*, and at
each run's start, so a worker started before a *Make live* takes the new type at its next run.
Types are only ever added: a retired type's vertices stay readable.

Everything else is the wrapped graph's own (`__getattr__`). Nothing here is access control: a write
through it is filtered exactly as the wrapped graph filters it.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from schemas.dataset_model import ModelExtension
from schemas.domain import OntologySchema

from .dataset_ontology import with_extensions
from .target_models import TargetModelRefused


class DatasetTypeClash(TargetModelRefused):
    """A *Make live* whose type has the name of another dataset's live type of another kind or
    class, refused before anything is applied; the words name the type, not the other dataset."""


def _shape(extension: ModelExtension) -> tuple[str, str | None, str | None, str | None]:
    return (extension.kind, extension.pole_class, extension.from_type, extension.to_type)


class DatasetTypesGraph:
    def __init__(self, inner: Any) -> None:
        self._inner = inner
        self._base: OntologySchema | None = None
        self._by_dataset: dict[str, tuple[ModelExtension, ...]] = {}

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    def _composed(self, base: OntologySchema) -> OntologySchema:
        if not self._by_dataset:
            return base  # no dataset's types known: the schema as given, untouched
        composed = base
        for dataset in sorted(self._by_dataset):
            composed = with_extensions(composed, self._by_dataset[dataset])
        return composed

    async def apply_schema(self, schema: OntologySchema) -> Any:
        self._base = schema
        return await self._inner.apply_schema(self._composed(schema))

    async def learn(self, dataset_id: str, extensions: Sequence[ModelExtension]) -> None:
        """Takes `dataset_id`'s live types; applies the schema again only when they changed and a
        schema has been applied already (at start, the first apply carries them)."""
        kept = tuple(extensions)
        if self._by_dataset.get(dataset_id) == kept:
            return
        self._by_dataset[dataset_id] = kept
        if self._base is not None:
            await self._inner.apply_schema(self._composed(self._base))

    def refuse_a_clash(self, dataset_id: str, extensions: Sequence[ModelExtension]) -> None:
        """Refuses a type of `dataset_id` that another dataset already holds under the same name as
        another kind of type, another class, or a link with other ends: the store would hold one
        type for both, so one dataset's loads would be written as the other's."""
        held: dict[str, tuple[str, str | None, str | None, str | None]] = {}
        for other, theirs in self._by_dataset.items():
            if other != dataset_id:
                for e in theirs:
                    if e.kind != "property":
                        held.setdefault(e.name, _shape(e))
        for e in extensions:
            if e.kind != "property" and e.name in held and held[e.name] != _shape(e):
                raise DatasetTypeClash(
                    f"{e.name} is already a type of another dataset, of another kind or class: "
                    "give this one another name"
                )
