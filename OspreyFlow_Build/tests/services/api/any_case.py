"""A case store that holds every case asked for, at Author, in the asker's own unit.

For route tests whose subject is not access to the case (ADR-099 moved search, suggestions, the
query builder, paths and the node actions under `/v1/investigations/{id}/`; their level checks are
`test_investigation_levels.py`'s table, and the case-level refusals are tested there)."""

from __future__ import annotations

from datetime import UTC, datetime

from services.api.investigations import AccessLevel, Investigation

from schemas.domain import Principal


class AnyCase:
    async def get_authorized(
        self, investigation_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        return Investigation(
            id=investigation_id,
            name="A case",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
            created_by=principal.id,
            owning_unit=principal.org_unit,
        )


#: The dataset a Load data route test reaches, when its subject is not that reach.
DATASET = "ds-1"


def reaching(principal: Principal, dataset_id: str = DATASET) -> Principal:
    """`principal` as `get_principal` gives it on a Load data route of a dataset they reach (ADR-140 Amendment 25,
    `scope_to_dataset`: a dataset of their unit, or their case's first): reading that dataset alone, which the dataset's
    gate (`require_studio_dataset`) lets through. For a route test whose subject is not that reach; who the gate reaches,
    and that everyone else is answered as for a missing dataset, are `test_dataset_studio_routes.py`'s."""
    return principal.model_copy(update={"datasets": [dataset_id]})


def unreached(principal: Principal) -> Principal:
    """`principal` as `get_principal` gives it on a dataset's route it does not reach (another unit's, a case's layer, a
    missing one): reading no dataset (`outside_any_case`), which the dataset's gate answers 404 `not_found`."""
    return principal.model_copy(update={"datasets": []})
