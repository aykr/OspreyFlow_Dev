"""ADR-110 decision 10 and Amendment 3, point 1: a failed or refused scheduled run tells its owner,
as an alert with no typology in the owner's own list, with its words — and never in the case's
queue, the one queue of ADR-146 decision 1 included. Against the throwaway Postgres; the queue
through its own function."""

from __future__ import annotations

from datetime import UTC, datetime

from services.api.alert_queue import monitoring_queue
from services.api.alerts import AlertStore
from services.api.config import PostgresConfig
from services.api.scheduler import schedule_notice

from conduit_common.identity import new_id
from schemas.domain import Principal
from schemas.ingest import StudioRecipeDraft, StudioRecipeStatus
from tests.services.api.no_transactions import NO_TRANSACTIONS

NOW = datetime(2026, 6, 2, 5, tzinfo=UTC)


class _NothingReadable:
    """A graph in which the reader may read nothing: a queued alert citing any node or link is left
    out whole, so only an alert citing none, as the notice, can be listed."""

    async def get_nodes(self, ids: object, reader: object) -> list[object]:
        return []

    async def get_edges(self, ids: object, reader: object) -> list[object]:
        return []


def _recipe() -> StudioRecipeDraft:
    return StudioRecipeDraft(  # type: ignore[call-arg]
        recipe_id=new_id(), version=1, status=StudioRecipeStatus.PUBLISHED, label="Daily export",
        handling={}, owning_unit="unit-1", created_by="a", created_at=NOW, ready_for_profile=True,
        schedule_cron="0 6 * * *", schedule_owner="approver-1", dataset_id="ds-1",
    )  # fmt: skip


async def test_a_notice_reaches_the_owners_inbox_with_its_words_and_no_case_queue() -> None:
    """A schedule keeps no case (ADR-140 Amendment 25, decision 3), so its notice names none: it is
    in its owner's own list alone, and in no case's queue, whichever case is asked."""
    case, owner = new_id(), f"owner-{new_id()}"
    recipe = _recipe()
    notice = schedule_notice(owner, recipe, "The scheduled run of Daily export was refused: x", NOW)
    assert notice.investigation_id is None
    store = await AlertStore.connect(PostgresConfig.from_env().dsn)
    try:
        await store.save(notice)
        reader = Principal(id=owner, clearance="OFFICIAL", org_unit="unit-1")
        (mine,) = await store.list_authorized(reader)
        assert mine.id == notice.id and mine.typology is None
        assert await store.list_case_queue(case, reader) == []
        assert mine.words == "The scheduled run of Daily export was refused: x"
        assert (mine.rule_id, mine.referent_node_ids) == (f"schedule:{recipe.recipe_id}", [])
        # L2.10 (ADR-146 decision 1): the one queue holds no notice, its owner's or anyone's — a
        # notice is no kind (`alerts._KIND_SQL`), in its owner's own list alone. The database is
        # shared, so the queue is asked only whether this notice is in it.
        nothing = _NothingReadable()
        someone_else = reader.model_copy(update={"id": f"other-{new_id()}"})
        for who in (reader, someone_else):
            queued = await monitoring_queue(store, nothing, NO_TRANSACTIONS, case, who)  # type: ignore[arg-type]
            assert notice.id not in {q.alert.id for q in queued}
        assert await store.list_authorized(someone_else) == []
    finally:
        await store.close()
