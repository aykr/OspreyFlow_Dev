"""ADR-052 stage 1: a case has a name, per-account grants and a unit-wide level, and every read of
a case names the level it needs. Real Postgres, like the other stores' own tests (`test_alerts.py`);
a fresh schema per test so none of them sees another's cases."""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import asyncpg
import pytest
from services.api.config import PostgresConfig
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    InvestigationNotFoundError,
    InvestigationStore,
)

from schemas.domain import Principal
from tests.services.api.export_ledger_fakes import RefusingLedger

AUTHOR = Principal(id="alice", clearance="OFFICIAL", org_unit="unit-1")
COLLEAGUE = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1")
OUTSIDER = Principal(id="carol", clearance="OFFICIAL", org_unit="unit-2")


@pytest.fixture
async def schema() -> AsyncIterator[str]:
    name = "acc_" + uuid.uuid4().hex[:10]
    conn = await asyncpg.connect(dsn=PostgresConfig.from_env().dsn)
    await conn.execute(f'CREATE SCHEMA "{name}"')
    await conn.close()
    yield name
    conn = await asyncpg.connect(dsn=PostgresConfig.from_env().dsn)
    await conn.execute(f'DROP SCHEMA "{name}" CASCADE')
    await conn.close()


@pytest.fixture
async def store(schema: str) -> AsyncIterator[InvestigationStore]:
    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    opened = await InvestigationStore.connect(dsn)
    yield opened
    await opened.close()


async def test_the_creator_is_the_first_author_and_the_case_has_its_name(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Fixture vs Enron")

    assert case.name == "Fixture vs Enron"
    assert await store.effective_level(case.id, AUTHOR) is AccessLevel.AUTHOR
    assert (await store.get_authorized(case.id, AUTHOR, need=AccessLevel.AUTHOR)).id == case.id


async def test_a_new_case_is_invisible_to_anyone_of_the_unit_with_no_case_role(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Private")

    with pytest.raises(InvestigationNotFoundError):
        await store.get_authorized(case.id, COLLEAGUE, need=AccessLevel.VIEWER)
    assert await store.effective_level(case.id, COLLEAGUE) is None


async def test_a_blank_name_is_refused(store: InvestigationStore) -> None:
    with pytest.raises(ValueError, match="name"):
        await store.create(AUTHOR, name="   ")


# --- R90 (ADR-052 Amendment 13): a level comes from the person's unit and role ----------------

ANALYST = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
ENGINEER = Principal(id="dee", clearance="OFFICIAL", org_unit="unit-1", roles=["data_engineer"])
READER = Principal(id="rae", clearance="OFFICIAL", org_unit="unit-1", roles=["reports_viewer"])
FAR_ANALYST = Principal(id="fay", clearance="OFFICIAL", org_unit="unit-2", roles=["analyst"])
FAR_READER = Principal(id="fred", clearance="OFFICIAL", org_unit="unit-2", roles=["reports_viewer"])


async def test_every_analyst_and_data_engineer_of_the_unit_works_every_case_at_editor(
    store: InvestigationStore,
) -> None:
    """No sharing to set up: a case's unit's Analysts and Data engineers work it, at Editor, from
    the moment it is made; the Author level stays the Author's."""
    case = await store.create(AUTHOR, name="Fenwick Moor throw-overs")

    for person in (ANALYST, ENGINEER):
        assert await store.effective_level(case.id, person) is AccessLevel.EDITOR
        await store.get_authorized(case.id, person, need=AccessLevel.EDITOR)
        with pytest.raises(InsufficientAccessError):
            await store.get_authorized(case.id, person, need=AccessLevel.AUTHOR)


async def test_every_reports_viewer_of_the_unit_reads_every_case_and_changes_nothing(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Read only")

    assert await store.effective_level(case.id, READER) is AccessLevel.VIEWER
    await store.get_authorized(case.id, READER, need=AccessLevel.VIEWER)
    with pytest.raises(InsufficientAccessError):
        await store.get_authorized(case.id, READER, need=AccessLevel.EDITOR)


async def test_another_units_people_find_the_same_nothing_as_a_case_that_never_existed(
    store: InvestigationStore,
) -> None:
    """Rule 3: whatever their role, another unit's people get the not-found a missing case gets,
    and their list holds none of it."""
    case = await store.create(AUTHOR, name="Unit one only")
    for person in (FAR_ANALYST, FAR_READER):
        for need in AccessLevel:
            with pytest.raises(InvestigationNotFoundError) as there:
                await store.get_authorized(case.id, person, need=need)
            with pytest.raises(InvestigationNotFoundError) as missing:
                await store.get_authorized("no-such-case", person, need=need)
            assert type(there.value) is type(missing.value)
        assert await store.effective_level(case.id, person) is None
        assert await store.list_for(person) == []


async def test_a_grant_never_widens_the_unit_check(store: InvestigationStore) -> None:
    """ADR-041's rule survives: a grant to an account in another unit opens nothing, and gets the
    same not-found as a case that does not exist."""
    case = await store.create(AUTHOR, name="Unit one only")
    await store.set_grant(case.id, "carol", AccessLevel.AUTHOR, by=AUTHOR)

    with pytest.raises(InvestigationNotFoundError):
        await store.get_authorized(case.id, OUTSIDER, need=AccessLevel.VIEWER)


async def test_a_role_with_no_case_right_opens_no_case(store: InvestigationStore) -> None:
    """A rule author, an administrator, or a person with no role, of the case's own unit, reach no
    case: neither works or reads cases (R90; the administrator sees Admin › Cases only)."""
    case = await store.create(AUTHOR, name="Unit one")
    for roles in (["rule_author"], ["osprey-admin"], []):
        person = Principal(id="pat", clearance="OFFICIAL", org_unit="unit-1", roles=roles)
        assert await store.effective_level(case.id, person) is None, roles
        with pytest.raises(InvestigationNotFoundError):
            await store.get_authorized(case.id, person, need=AccessLevel.VIEWER)


async def test_a_right_given_singly_or_by_a_custom_role_confers_its_level(
    store: InvestigationStore,
) -> None:
    """`right:<name>` is how a single grant and a custom role's current rights reach the principal
    (`custom_roles.with_custom_rights`), so a level follows the right, not the role's name."""
    case = await store.create(AUTHOR, name="Unit one")
    worker = Principal(id="w", clearance="OFFICIAL", org_unit="unit-1", roles=["right:work_cases"])
    reader = Principal(id="r", clearance="OFFICIAL", org_unit="unit-1", roles=["right:read_cases"])
    assert await store.effective_level(case.id, worker) is AccessLevel.EDITOR
    assert await store.effective_level(case.id, reader) is AccessLevel.VIEWER


async def test_no_person_or_team_grant_and_no_unit_wide_level_opens_a_case_any_more(
    store: InvestigationStore, schema: str
) -> None:
    """R90 removes sharing one person (or one team) at a time. Rows left from before (an Editor or
    Viewer grant to a person or a team, a unit-wide level) open nothing for someone whose role
    opens nothing, and add nothing to someone whose role does."""
    case = await store.create(AUTHOR, name="Shared the old way")
    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    conn = await asyncpg.connect(dsn=dsn)
    try:
        await conn.execute(
            "INSERT INTO investigation_grants (investigation_id, account_id, level) VALUES "
            "($1, 'pat', 'editor'), ($1, 'team:leads', 'editor'), ($1, 'rae', 'author')",
            case.id,
        )
        await conn.execute("UPDATE investigations SET unit_level = 'editor' WHERE id = $1", case.id)
    finally:
        await conn.close()
    pat = Principal(id="pat", clearance="OFFICIAL", org_unit="unit-1", roles=["rule_author"])
    lead = Principal(id="lee", clearance="OFFICIAL", org_unit="unit-1", roles=["role:leads"])
    nobody = Principal(id="nia", clearance="OFFICIAL", org_unit="unit-1")
    for person in (pat, lead, nobody):
        assert await store.effective_level(case.id, person) is None, person.id
    assert await store.effective_level(case.id, READER) is AccessLevel.AUTHOR
    assert await store.effective_level(case.id, ANALYST) is AccessLevel.EDITOR


async def test_the_list_holds_every_live_case_of_the_unit_for_whoever_works_or_reads_cases(
    store: InvestigationStore,
) -> None:
    mine = await store.create(AUTHOR, name="Mine")
    theirs = await store.create(ANALYST, name="Bob's")
    gone = await store.create(AUTHOR, name="Removed")
    await store.remove(gone.id, by=AUTHOR)
    await store.create(FAR_ANALYST, name="Unit two's")

    assert {c.name: lvl for c, lvl in await store.list_for(ANALYST)} == {
        "Mine": AccessLevel.EDITOR, "Bob's": AccessLevel.AUTHOR,
    }  # fmt: skip
    assert {c.name: lvl for c, lvl in await store.list_for(READER)} == {
        "Mine": AccessLevel.VIEWER, "Bob's": AccessLevel.VIEWER,
    }  # fmt: skip
    # The creator here holds no role, so only their Author grant opens anything.
    assert {c.name: lvl for c, lvl in await store.list_for(AUTHOR)} == {"Mine": AccessLevel.AUTHOR}
    assert mine.id != theirs.id


async def test_a_dashboard_identity_reads_only_the_cases_chosen_for_it_whatever_its_role(
    store: InvestigationStore, schema: str
) -> None:
    """Dashboard identities hold the Reports viewer role (`identity_admin.create_dashboard`) but
    read only the cases an administrator chose for them (ADR-052 Amendment 14, the owner's answer
    to Q2): a principal whose routes are limited takes no level from its role, and a Viewer grant
    left from before (b) opens nothing."""
    chosen = await store.create(AUTHOR, name="Pulled")
    other = await store.create(AUTHOR, name="Not pulled")
    dashboard = Principal(id="dash-1", clearance="OFFICIAL", org_unit="unit-1",
                          roles=["reports_viewer"], routes=["GET /v1/investigations"])  # fmt: skip
    await store.set_grant(other.id, dashboard.id, AccessLevel.VIEWER, by=AUTHOR)
    await store.choose_dashboard_cases(dashboard.id, [chosen.id], ["unit-1"], by=AUTHOR)

    assert await store.effective_level(chosen.id, dashboard) is AccessLevel.VIEWER
    assert await store.effective_level(other.id, dashboard) is None
    assert [c.name for c, _ in await store.list_for(dashboard)] == ["Pulled"]
    await store.choose_dashboard_cases(dashboard.id, [], ["unit-1"], by=AUTHOR)
    with pytest.raises(InvestigationNotFoundError):
        await store.get_authorized(chosen.id, dashboard, need=AccessLevel.VIEWER)


async def test_an_account_removed_everywhere_holds_no_level_in_any_case(
    store: InvestigationStore,
) -> None:
    """A dashboard identity removed from Admin › Dashboards (ADR-148 Amendment 10): every case
    chosen for it and every grant it holds go, each grant recorded as a revoke; another
    dashboard's choice stays."""
    first = await store.create(AUTHOR, name="First")
    second = await store.create(AUTHOR, name="Second")
    routes = ["GET /v1/investigations"]
    dash = Principal(id="bob", clearance="OFFICIAL", org_unit="unit-1", routes=routes)
    other = Principal(id="erin", clearance="OFFICIAL", org_unit="unit-1", routes=routes)
    await store.choose_dashboard_cases(dash.id, [first.id, second.id], ["unit-1"], by=AUTHOR)
    await store.choose_dashboard_cases(other.id, [second.id], ["unit-1"], by=AUTHOR)
    await store.set_grant(first.id, dash.id, AccessLevel.VIEWER, by=AUTHOR)

    assert await store.revoke_everywhere("bob", by=AUTHOR) == [first.id]
    for case in (first, second):
        with pytest.raises(InvestigationNotFoundError):
            await store.get_authorized(case.id, dash, need=AccessLevel.VIEWER)
    assert await store.effective_level(second.id, other) is AccessLevel.VIEWER
    assert [h.action for h in await store.access_history(first.id)][-1] == "revoke"
    assert await store.revoke_everywhere("bob", by=AUTHOR) == []


async def test_handing_over_leaves_one_author_and_says_so_in_the_history(
    store: InvestigationStore,
) -> None:
    """R90's Hand over (and Admin › Cases' Change Author): the named person becomes the case's one
    Author and every other Author grant ends, a person's or a team's; the one who handed over keeps
    working it through their role. One history entry, who to whom."""
    case = await store.create(ANALYST, name="Wing F phones")
    await store.set_grant(case.id, "team:leads", AccessLevel.AUTHOR, by=ANALYST)

    await store.set_author(case.id, "dee", by=ANALYST, action="hand_over")

    assert await store.authors(case.id) == ["dee"]
    assert await store.effective_level(case.id, ENGINEER) is AccessLevel.AUTHOR
    assert await store.effective_level(case.id, ANALYST) is AccessLevel.EDITOR
    assert [(h.action, h.subject, h.level, h.changed_by) for h in await store.access_history(
        case.id
    )][-1] == ("hand_over", "dee", "author", "bob")
    with pytest.raises(InvestigationNotFoundError):
        await store.set_author("no-such-case", "dee", by=ANALYST, action="hand_over")


async def test_a_case_that_does_not_exist_is_not_found_at_every_level(
    store: InvestigationStore,
) -> None:
    for need in AccessLevel:
        with pytest.raises(InvestigationNotFoundError):
            await store.get_authorized("no-such-case", AUTHOR, need=need)


async def test_cases_from_before_this_change_keep_their_creator_as_author_and_the_unit_as_viewers(
    schema: str,
) -> None:
    """ADR-052 §5. The old table has no name and no grants; connecting migrates it once."""
    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    conn = await asyncpg.connect(dsn=dsn)
    await conn.execute(
        "CREATE TABLE investigations (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL, "
        "created_by TEXT NOT NULL, owning_unit TEXT NOT NULL, branched_from TEXT "
        "REFERENCES investigations (id))"
    )
    await conn.execute(
        "INSERT INTO investigations VALUES ('old-case', now(), 'alice', 'unit-1', NULL)"
    )
    await conn.close()

    store = await InvestigationStore.connect(dsn)
    try:
        assert await store.effective_level("old-case", AUTHOR) is AccessLevel.AUTHOR
        # R90: the unit-wide Viewer the migration wrote opens nothing now; a role does.
        assert await store.effective_level("old-case", COLLEAGUE) is None
        assert await store.effective_level("old-case", ANALYST) is AccessLevel.EDITOR
        assert await store.effective_level("old-case", OUTSIDER) is None
        # Migrated once: an Author grant removed is not put back by a restart.
        await store.remove_grant("old-case", "alice", by=AUTHOR)
    finally:
        await store.close()
    again = await InvestigationStore.connect(dsn)
    try:
        assert await again.effective_level("old-case", AUTHOR) is None
    finally:
        await again.close()


async def test_every_change_of_access_is_recorded_with_who_what_to_whom(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Audited")
    await store.set_grant(case.id, "dash-1", AccessLevel.VIEWER, by=AUTHOR)
    await store.remove_grant(case.id, "dash-1", by=AUTHOR)
    await store.set_author(case.id, "bob", by=AUTHOR, action="hand_over")

    history = await store.access_history(case.id)

    assert [(h.action, h.subject, h.level) for h in history] == [
        ("create", "alice", "author"),
        ("grant", "dash-1", "viewer"),
        ("revoke", "dash-1", None),
        ("hand_over", "bob", "author"),
    ]
    assert all(h.changed_by == "alice" for h in history)


# --- stage 2: listing, renaming, reading who holds what ----------------------------------------


async def test_an_author_can_rename_a_case_and_the_rename_is_recorded(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Old")

    await store.rename(case.id, "  New name ", by=AUTHOR)

    assert (await store.get(case.id)).name == "New name"
    assert [(h.action, h.subject) for h in await store.access_history(case.id)][-1] == (
        "rename",
        "New name",
    )
    with pytest.raises(ValueError, match="name"):
        await store.rename(case.id, " ", by=AUTHOR)


async def test_the_grants_can_be_read_back(store: InvestigationStore) -> None:
    case = await store.create(AUTHOR, name="Read back")
    await store.set_grant(case.id, "dash-1", AccessLevel.VIEWER, by=AUTHOR)

    assert await store.list_grants(case.id) == {
        "alice": AccessLevel.AUTHOR, "dash-1": AccessLevel.VIEWER,
    }  # fmt: skip
    assert await store.authors(case.id) == ["alice"]


async def test_the_administrator_lookup_finds_a_case_in_the_unit_without_any_level(
    store: InvestigationStore,
) -> None:
    """The safety net for a case whose Authors have left (ADR-052 §4). It confirms the case exists
    in the account's own unit and returns nothing of its contents; another unit gets nothing."""
    case = await store.create(AUTHOR, name="Stranded")
    admin = Principal(id="root", clearance="OFFICIAL", org_unit="unit-1")

    found = await store.get_for_access_admin(case.id, admin)

    assert found.id == case.id
    assert await store.effective_level(case.id, admin) is None  # still cannot read it
    with pytest.raises(InvestigationNotFoundError):
        await store.get_for_access_admin(case.id, OUTSIDER)


# --- removing a case (ADR-052 Amendment 7): a soft remove, never a hard delete ---


async def test_a_removed_case_is_the_same_not_found_as_one_that_never_existed(
    store: InvestigationStore,
) -> None:
    """The existence-leak rule (ADR-041): every read of a removed case, at every level, by anyone
    holding any grant, is `InvestigationNotFoundError`, not a 403 and not a special message."""
    case = await store.create(AUTHOR, name="To go")

    await store.remove(case.id, by=AUTHOR)

    for who in (AUTHOR, ANALYST, READER):
        with pytest.raises(InvestigationNotFoundError):
            await store.get_authorized(case.id, who, need=AccessLevel.VIEWER)
        assert await store.effective_level(case.id, who) is None
    with pytest.raises(InvestigationNotFoundError):
        await store.get(case.id)
    with pytest.raises(InvestigationNotFoundError):
        await store.get_for_access_admin(case.id, AUTHOR)


async def test_a_removed_case_leaves_the_list_and_the_others_stay(
    store: InvestigationStore,
) -> None:
    kept = await store.create(AUTHOR, name="Kept")
    gone = await store.create(AUTHOR, name="Gone")

    await store.remove(gone.id, by=AUTHOR)

    assert [case.id for case, _ in await store.list_for(AUTHOR)] == [kept.id]


async def test_removing_keeps_the_record_and_says_who_and_when_in_the_history(
    store: InvestigationStore, schema: str
) -> None:
    """Catches a hard delete: the row and its grants must still be there, and the removal must be
    in the history with the account that did it."""
    case = await store.create(AUTHOR, name="Recorded")

    await store.remove(case.id, by=AUTHOR)

    conn = await asyncpg.connect(dsn=PostgresConfig.from_env().dsn)
    try:
        row = await conn.fetchrow(
            f'SELECT removed_by, removed_at FROM "{schema}".investigations WHERE id = $1', case.id
        )
        grants = await conn.fetchval(
            f'SELECT count(*) FROM "{schema}".investigation_grants WHERE investigation_id = $1',
            case.id,
        )
        history = await conn.fetch(
            f'SELECT action, changed_by FROM "{schema}".investigation_access_history '
            "WHERE investigation_id = $1 ORDER BY id",
            case.id,
        )
    finally:
        await conn.close()
    assert row is not None and row["removed_by"] == "alice" and row["removed_at"] is not None
    assert grants == 1
    assert [(h["action"], h["changed_by"]) for h in history][-1] == ("remove", "alice")


async def test_removing_a_case_twice_is_not_found_the_second_time(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Once")
    await store.remove(case.id, by=AUTHOR)
    with pytest.raises(InvestigationNotFoundError):
        await store.remove(case.id, by=AUTHOR)


# --- ADR-144 Amendment 1: a database from before L3.2 keeps its origin and window columns --------
# The store no longer writes or reads them; the upgrade's migration reads them once.


async def test_a_database_from_before_l3_2_keeps_working_with_its_old_columns(
    schema: str,
) -> None:
    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    first = await InvestigationStore.connect(dsn)
    source = await first.create(AUTHOR, name="Source")
    await first.close()
    conn = await asyncpg.connect(dsn=dsn)
    await conn.execute(
        "ALTER TABLE investigations ADD COLUMN branched_from TEXT REFERENCES investigations (id)"
    )
    await conn.execute("ALTER TABLE investigations ADD COLUMN branch_valid_from TIMESTAMPTZ")
    await conn.execute("ALTER TABLE investigations ADD COLUMN branch_valid_to TIMESTAMPTZ")
    await conn.close()

    reopened = await InvestigationStore.connect(dsn)
    try:
        made = await reopened.create(AUTHOR, name="After the upgrade")
        assert (await reopened.get(source.id)).name == "Source"
        assert (await reopened.get(made.id)).name == "After the upgrade"
        assert {c.id for c, _ in await reopened.list_for(AUTHOR)} == {source.id, made.id}
    finally:
        await reopened.close()


# --- ADR-084: which case tabs an account has closed -----------------------------------------------
# The route tests (`test_branch_tabs_routes.py`) use a stand-in store, so they cannot show that the
# database keeps one row per account and case, or that one account's rows are invisible to another.
# These do, against real Postgres.


async def test_a_new_case_has_an_open_tab(store: InvestigationStore) -> None:
    await store.create(AUTHOR, name="Fixture Corp")

    assert await store.hidden_tab_ids(AUTHOR) == set()


async def test_hiding_a_tab_is_remembered_and_reopening_it_forgets_it(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Fixture Corp")

    await store.set_tab_hidden(AUTHOR, case.id, True)
    assert await store.hidden_tab_ids(AUTHOR) == {case.id}

    await store.set_tab_hidden(AUTHOR, case.id, False)
    assert await store.hidden_tab_ids(AUTHOR) == set()


async def test_hiding_a_tab_twice_is_one_row_not_an_error(store: InvestigationStore) -> None:
    case = await store.create(AUTHOR, name="Fixture Corp")

    await store.set_tab_hidden(AUTHOR, case.id, True)
    await store.set_tab_hidden(AUTHOR, case.id, True)

    assert await store.hidden_tab_ids(AUTHOR) == {case.id}


async def test_one_accounts_closed_tabs_are_not_another_accounts(
    store: InvestigationStore,
) -> None:
    """The database, not the route, keeps the flags apart: the account is in the `WHERE`."""
    case = await store.create(AUTHOR, name="Fixture Corp")

    await store.set_tab_hidden(AUTHOR, case.id, True)

    assert await store.hidden_tab_ids(COLLEAGUE) == set()
    await store.set_tab_hidden(COLLEAGUE, case.id, False)  # Bob reopening his own (absent) flag...
    assert await store.hidden_tab_ids(AUTHOR) == {case.id}  # ...never touches Alice's.


async def test_a_flag_cannot_be_written_for_a_case_that_does_not_exist(
    store: InvestigationStore,
) -> None:
    """The row references the case, so the database refuses a flag on an id with no case."""
    with pytest.raises(asyncpg.ForeignKeyViolationError):
        await store.set_tab_hidden(AUTHOR, "no-such-case", True)


# --- ADR-126 unit D1: a case's domain packs ---------------------------------------------------


async def _raw_domains(store: InvestigationStore, case_id: str) -> list[str] | None:
    """The column as stored, not as the model reads it: NULL must stay distinguishable from {}."""
    async with store._pool.acquire() as conn:
        value = await conn.fetchval("SELECT domains FROM investigations WHERE id = $1", case_id)
    return None if value is None else list(value)


async def test_the_packs_are_stored_and_read_back_through_every_read(
    store: InvestigationStore,
) -> None:
    """The plant is a column list without `domains`: each read below builds its own."""
    case = await store.create(AUTHOR, name="Mixed", domains=["niem", "fibo", "niem"])

    assert case.domains == ["fibo", "niem"], "sorted, without repeats"
    assert await _raw_domains(store, case.id) == ["fibo", "niem"]
    assert (await store.get(case.id)).domains == ["fibo", "niem"]
    authorised = await store.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
    assert authorised.domains == ["fibo", "niem"]
    listed = [c for c, _ in await store.list_for(AUTHOR)]
    assert [(c.id, c.domains) for c in listed] == [(case.id, ["fibo", "niem"])]
    found = await store.effective_level(case.id, AUTHOR)
    assert found is AccessLevel.AUTHOR


async def test_null_reads_as_empty_and_an_empty_choice_is_not_null(
    store: InvestigationStore,
) -> None:
    never = await store.create(AUTHOR, name="Never chosen")
    pole = await store.create(AUTHOR, name="POLE chosen", domains=[])

    assert never.domains == [] and pole.domains == []
    assert await _raw_domains(store, never.id) is None
    assert await _raw_domains(store, pole.id) == []
    read = await store.get_authorized(never.id, AUTHOR, need=AccessLevel.VIEWER)
    assert read.domains == []


async def test_an_unknown_pack_is_refused_on_the_way_in(store: InvestigationStore) -> None:
    case = await store.create(AUTHOR, name="Fine", domains=["fibo"])

    with pytest.raises(ValueError, match="domains"):
        await store.create(AUTHOR, name="Bad", domains=["fibo", "gone"])
    with pytest.raises(ValueError, match="domains"):
        await store.set_domains(case.id, ["gone"], by=AUTHOR)
    with pytest.raises(ValueError, match="domains"):
        await store.set_domains_if_unset(case.id, ["gone"], by=AUTHOR)

    assert [c.name for c, _ in await store.list_for(AUTHOR)] == ["Fine"], "no case was left behind"
    assert await _raw_domains(store, case.id) == ["fibo"]


async def test_a_stored_pack_the_model_does_not_know_is_dropped_with_a_warning(
    store: InvestigationStore, caplog: pytest.LogCaptureFixture
) -> None:
    """Written by hand, or left by a removed pack. It must never fail the read: every case-scoped
    route reads the case through `get_authorized`. The plant is strict validation on read."""
    case = await store.create(AUTHOR, name="Odd", domains=["fibo"])
    async with store._pool.acquire() as conn:
        await conn.execute(
            "UPDATE investigations SET domains = ARRAY['fibo','gone'] WHERE id = $1", case.id
        )

    with caplog.at_level(logging.WARNING, logger="services.api.investigations"):
        authorised = await store.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
        raw = await store.get(case.id)
        listed = [c for c, _ in await store.list_for(AUTHOR)]

    assert authorised.domains == ["fibo"]
    assert raw.domains == ["fibo"]
    assert [c.domains for c in listed] == [["fibo"]]
    warned = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert warned, "a dropped value is logged, not silent"
    assert all("gone" in r.getMessage() and case.id in r.getMessage() for r in warned)


async def test_set_domains_changes_the_packs_and_is_in_the_access_history(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Case", domains=["fibo"])

    await store.set_domains(case.id, ["stix", "niem"], by=AUTHOR)
    await store.set_domains(case.id, [], by=AUTHOR)

    assert await _raw_domains(store, case.id) == []
    history = await store.access_history(case.id)
    assert [(h.action, h.subject, h.changed_by) for h in history if h.action == "domains"] == [
        ("domains", "niem,stix", "alice"),
        ("domains", "pole", "alice"),
    ]


async def test_set_domains_on_a_case_that_does_not_exist_is_not_found(
    store: InvestigationStore,
) -> None:
    with pytest.raises(InvestigationNotFoundError):
        await store.set_domains("no-such-case", ["fibo"], by=AUTHOR)


async def test_set_domains_if_unset_sets_only_while_null_and_never_overwrites(
    store: InvestigationStore,
) -> None:
    unset = await store.create(AUTHOR, name="Unset")
    chosen = await store.create(AUTHOR, name="Chosen", domains=["stix"])
    pole = await store.create(AUTHOR, name="POLE", domains=[])

    assert await store.set_domains_if_unset(unset.id, ["fibo"], by=AUTHOR) is True
    assert await store.set_domains_if_unset(unset.id, ["niem"], by=AUTHOR) is False
    assert await store.set_domains_if_unset(chosen.id, ["fibo"], by=AUTHOR) is False
    assert await store.set_domains_if_unset(pole.id, ["fibo"], by=AUTHOR) is False

    assert await _raw_domains(store, unset.id) == ["fibo"]
    assert await _raw_domains(store, chosen.id) == ["stix"]
    assert await _raw_domains(store, pole.id) == [], "a choice of POLE is a choice"
    only_one = [h for h in await store.access_history(unset.id) if h.action == "domains"]
    assert [(h.subject, h.changed_by) for h in only_one] == [("fibo", "alice")]
    assert [h for h in await store.access_history(chosen.id) if h.action == "domains"] == []


async def test_two_seeds_racing_set_the_packs_once(store: InvestigationStore) -> None:
    """The `UPDATE ... WHERE domains IS NULL` is one statement, so exactly one caller wins."""
    case = await store.create(AUTHOR, name="Raced")

    results = await asyncio.gather(
        *(store.set_domains_if_unset(case.id, [pack], by=AUTHOR) for pack in ("fibo", "niem"))
    )

    assert sorted(results) == [False, True]
    assert len([h for h in await store.access_history(case.id) if h.action == "domains"]) == 1


async def test_the_column_is_added_to_a_database_from_before_the_change(
    schema: str,
) -> None:
    """`_DOMAIN_SQL` runs every start, so an older database gains the column, and a start with the
    column already there is not an error."""
    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    first = await InvestigationStore.connect(dsn)
    case = await first.create(AUTHOR, name="Older")
    async with first._pool.acquire() as conn:
        await conn.execute("ALTER TABLE investigations DROP COLUMN domains")
    await first.close()

    second = await InvestigationStore.connect(dsn)
    third = await InvestigationStore.connect(dsn)
    try:
        read = await second.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
        assert read.domains == []
        assert await _raw_domains(second, case.id) is None
    finally:
        await second.close()
        await third.close()


async def test_a_case_says_whether_anyone_chose_so_a_branch_can_inherit_the_stored_value(
    store: InvestigationStore,
) -> None:
    """ADR-126 decision 2. The read-side list is `[]` for NULL and for `{}`; `domains_chosen` is
    what tells them apart, through every read, and a case created from `domains_to_inherit()`
    stores exactly what its parent did. The plant is inheriting the read-side list."""
    never = await store.create(AUTHOR, name="Never")
    pole = await store.create(AUTHOR, name="POLE", domains=[])
    mixed = await store.create(AUTHOR, name="Mixed", domains=["niem"])

    for case, chosen in ((never, False), (pole, True), (mixed, True)):
        authorised = await store.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
        listed = {c.id: c for c, _ in await store.list_for(AUTHOR)}[case.id]
        assert case.domains_chosen is chosen
        assert (await store.get(case.id)).domains_chosen is chosen
        assert authorised.domains_chosen is chosen
        assert listed.domains_chosen is chosen

    stored: dict[str, list[str] | None] = {}
    for parent in (never, pole, mixed):
        read = await store.get_authorized(parent.id, AUTHOR, need=AccessLevel.VIEWER)
        branch = await store.create(
            AUTHOR,
            name=f"Opened from {parent.name}'s alert",
            domains=read.domains_to_inherit(),
        )
        stored[parent.name] = await _raw_domains(store, branch.id)
    assert stored == {"Never": None, "POLE": [], "Mixed": ["niem"]}


async def test_change_applies_the_name_and_the_packs_together_and_records_both(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Old", domains=["fibo"])

    await store.change(case.id, name=" New ", domains=["niem"], by=AUTHOR)

    read = await store.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
    assert (read.name, read.domains) == ("New", ["niem"])
    actions = [(h.action, h.subject) for h in await store.access_history(case.id)]
    assert ("rename", "New") in actions and ("domains", "niem") in actions


async def test_change_of_a_removed_case_writes_and_records_nothing(
    store: InvestigationStore,
) -> None:
    """The case is removed before the change lands: neither field is written, nothing recorded."""
    case = await store.create(AUTHOR, name="Old", domains=["fibo"])
    await store.remove(case.id, by=AUTHOR)
    before = await store.access_history(case.id)

    with pytest.raises(InvestigationNotFoundError):
        await store.change(case.id, name="New", domains=["niem"], by=AUTHOR)

    assert await store.access_history(case.id) == before
    async with store._pool.acquire() as conn:
        row = await conn.fetchrow("SELECT name, domains FROM investigations WHERE id = $1", case.id)
    assert (row["name"], list(row["domains"])) == ("Old", ["fibo"])


async def test_change_refuses_a_blank_name_or_an_unknown_pack_before_writing(
    store: InvestigationStore,
) -> None:
    case = await store.create(AUTHOR, name="Old", domains=["fibo"])

    with pytest.raises(ValueError, match="name"):
        await store.change(case.id, name="  ", domains=["niem"], by=AUTHOR)
    with pytest.raises(ValueError, match="domains"):
        await store.change(case.id, name="New", domains=["gone"], by=AUTHOR)

    read = await store.get_authorized(case.id, AUTHOR, need=AccessLevel.VIEWER)
    assert (read.name, read.domains) == ("Old", ["fibo"])


async def test_admin_states_names_open_and_removed_cases_and_nothing_else(
    store: InvestigationStore,
) -> None:
    """Admin › Datasets' linked cases (ADR-143 Amendment 2 decision 2): a case's name and whether
    it is removed, read without a level, for open and removed cases alike; a case that never
    existed is left out, never invented."""
    kept = await store.create(AUTHOR, name="Op Kestrel")
    gone = await store.create(AUTHOR, name="Op Heron")
    await store.remove(gone.id, by=AUTHOR)
    states = await store.admin_states([kept.id, gone.id, "never-made"])
    assert states == {kept.id: ("Op Kestrel", False), gone.id: ("Op Heron", True)}
    assert await store.admin_states([]) == {}


async def test_replace_authors_is_one_transaction_with_its_audit(store: InvestigationStore) -> None:
    """*Change owner…* (ADR-145 Amendment 4 decision 6): the new Authors in, every other Author's
    grant out, recorded, and the audit written on the same connection; an audit that fails rolls
    every grant back."""
    case = await store.create(AUTHOR, name="Home of a dataset")
    await store.set_grant(case.id, "bob", AccessLevel.VIEWER, by=AUTHOR)
    seen: list[list[str]] = []

    async def audit(conn: object, before: list[str]) -> None:
        seen.append(before)

    assert await store.replace_authors(case.id, ["dave", "erin"], by=AUTHOR, audit=audit) == [
        "alice"
    ]
    assert await store.list_grants(case.id) == {
        "bob": AccessLevel.VIEWER, "dave": AccessLevel.AUTHOR, "erin": AccessLevel.AUTHOR,
    }  # fmt: skip
    assert seen == [["alice"]]

    async def broken(conn: object, before: list[str]) -> None:
        raise RuntimeError("the audit stream is down")

    with pytest.raises(RuntimeError):
        await store.replace_authors(case.id, ["frank"], by=AUTHOR, audit=broken)
    assert await store.list_grants(case.id) == {
        "bob": AccessLevel.VIEWER, "dave": AccessLevel.AUTHOR, "erin": AccessLevel.AUTHOR,
    }  # fmt: skip


async def test_replace_authors_writes_the_real_audit_entry_in_its_transaction(
    store: InvestigationStore, schema: str
) -> None:
    """With the real `AuditWriter` writing on the store's connection: the entry is there when the
    change commits, and gone with it when a later write in the same transaction fails."""
    from services.api.audit import AuditWriter

    dsn = f"{PostgresConfig.from_env().dsn}?search_path={schema}"
    audit = await AuditWriter.connect(dsn)
    case = await store.create(AUTHOR, name="Home of a dataset")

    def recorder(fail: bool) -> Any:
        async def record(conn: Any, before: list[str]) -> None:
            await audit.record(
                principal=AUTHOR, action="change_dataset_owners", investigation_id=case.id,
                resolved_query={"before": before}, result_cardinality=1, conn=conn,
            )  # fmt: skip
            if fail:
                await conn.execute("SELECT 1/0")

        return record

    try:
        await store.replace_authors(case.id, ["dave"], by=AUTHOR, audit=recorder(False))
        with pytest.raises(asyncpg.PostgresError):
            await store.replace_authors(case.id, ["erin"], by=AUTHOR, audit=recorder(True))
        conn = await asyncpg.connect(dsn=dsn)
        try:
            rows = await conn.fetch(
                "SELECT resolved_query FROM audit_log WHERE investigation_id = $1", case.id
            )
        finally:
            await conn.close()
        assert len(rows) == 1
        assert await store.list_grants(case.id) == {"dave": AccessLevel.AUTHOR}
    finally:
        await audit.close()


# --- ADR-148 Amendment 10: a dashboard identity's cases, through the real get_principal ----------


class _NoDatasets:
    """A deployment whose cases load no dataset: every read of the dataset store answers none."""

    def __getattr__(self, name: str) -> Any:
        async def none(*_: Any, **__: Any) -> list[Any]:
            return []

        return none


async def test_a_dashboard_reads_the_case_it_was_granted_and_no_other(
    store: InvestigationStore,
) -> None:
    """Through the real `get_principal` (the route gate, the case's own level check against the real
    store), only the resolver stood in for: a dashboard identity chosen to pull case A lists A
    alone, pulls A's feed, and is refused B's as a case that does not exist (rule 4; the lane review
    of 009a889). The feed's figures are stood in for: what is asked here is who reaches them."""
    import httpx
    from services.api import app as app_module
    from services.api.app import (
        app,
        get_alerts_store,
        get_analytics,
        get_audit,
        get_compute,
        get_explore,
        get_export_ledger,
        get_graph,
        get_held_rows,
        get_ontology,
        get_target_models,
    )

    from principal_auth import DASHBOARD_ROUTES

    dashboard = Principal(id="dddddddd-eeee-4fff-8000-111111111111", clearance="OFFICIAL",
                          org_unit="unit-1", roles=["reports_viewer"],
                          routes=sorted(DASHBOARD_ROUTES))  # fmt: skip

    class _Resolver:
        async def resolve_principal(self, _token: str) -> Principal:
            return dashboard

    # Two writers, two stand-ins: the export ledger takes one entry, and `AuditWriter.record` takes
    # its fields by name. One class for both answered 500 once it took the ledger's shape alone.
    class _Audit:
        async def record(
            self,
            *,
            principal: Principal,
            action: str,
            resolved_query: dict[str, Any],
            result_cardinality: int,
            investigation_id: str | None = None,
            justification: str | None = None,
            conn: Any = None,
        ) -> None:
            return None

    from schemas.domain import ReportFigures

    # `_case_report`'s own shape: the figures, and whether they were lowered for this reader. Held
    # to its return annotation by `test_case_report_stand_ins.py`.
    async def _figures(*_: Any, **__: Any) -> tuple[ReportFigures, bool]:
        now = datetime.now(UTC)
        figures = ReportFigures(period_weeks=12, as_of=now.date(), generated_at=now, alerts_total=0)
        return figures, False

    a = await store.create(AUTHOR, name="A")
    b = await store.create(AUTHOR, name="B")
    # ADR-052 Amendment 14: an administrator chose case A for the dashboard (Admin › Dashboards).
    await store.choose_dashboard_cases(dashboard.id, [a.id], ["unit-1"], by=AUTHOR)

    saved = {
        k: getattr(app.state, k, None)
        for k in (
            "principal_resolver", "investigations", "datasets", "people_store", "custom_roles"
        )
    }
    app.state.principal_resolver, app.state.investigations = _Resolver(), store
    app.state.datasets, app.state.people_store, app.state.custom_roles = _NoDatasets(), None, None
    for dependency in (get_alerts_store, get_analytics, get_compute, get_explore, get_graph,
                       get_held_rows, get_ontology, get_target_models):  # fmt: skip
        app.dependency_overrides[dependency] = lambda: _NoDatasets()
    app.dependency_overrides[get_audit] = lambda: _Audit()
    app.dependency_overrides[get_export_ledger] = lambda: RefusingLedger()
    original = (app_module._case_report, app_module.reports_module.feed_rows)
    app_module._case_report = _figures  # no `ignore`: a type checker run here sees the shape
    app_module.reports_module.feed_rows = lambda _figures: []  # type: ignore[assignment]
    try:
        transport = httpx.ASGITransport(app=app)
        bearer = {"Authorization": "Bearer x"}
        async with httpx.AsyncClient(transport=transport, base_url="http://t", headers=bearer) as c:
            listed = await c.get("/v1/investigations")
            assert listed.status_code == 200, listed.text
            assert [case["id"] for case in listed.json()] == [a.id]
            feed = await c.get(f"/v1/investigations/{a.id}/reports/feed")
            assert feed.status_code == 200, feed.text
            refused = await c.get(f"/v1/investigations/{b.id}/reports/feed")
            absent = await c.get("/v1/investigations/no-such-case/reports/feed")
            assert refused.status_code == absent.status_code == 404
            assert refused.json() == absent.json()
            # The gate's own refusal beside the case's: a route it is not admitted to.
            assert (await c.get(f"/v1/investigations/{a.id}")).status_code == 403
    finally:
        app_module._case_report, app_module.reports_module.feed_rows = original  # type: ignore[assignment]
        app.dependency_overrides.clear()
        for key, value in saved.items():
            setattr(app.state, key, value)
