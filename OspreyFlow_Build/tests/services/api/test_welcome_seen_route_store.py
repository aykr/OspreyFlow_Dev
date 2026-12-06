"""Whether a person has seen the Welcome page, on the real Postgres store, at the route and in the store (0.7.5 group 4, task FC16;
the owner's ruling R100: "a Welcome page for a first sign-in, by role, reopened from Help"; rules 3, 4 and 12).

`GET /v1/me/welcome` answers the signed-in person's own flag, and `POST /v1/me/welcome/seen` sets it, for that person alone. The page
service asks after a sign-in and sends a person who has not seen it to the Welcome page, then marks it seen.

Each invariant and the case that fails without it:
- a person who has not seen it is told so, and marking it seen is kept, read back by a new store
  (`test_a_person_who_has_not_seen_it_is_told_so_and_marking_it_is_kept`);
- marking it again keeps the first time, so "when" is the first sign-in's (`test_marking_it_again_keeps_the_first_time`);
- the flag is the person's own: marking it for one person tells another nothing, and a body naming someone else marks no one but
  the caller (rule 3: `test_the_flag_is_the_callers_own_and_a_body_naming_another_marks_only_the_caller`);
- every signed-in person reaches both routes, whatever their roles, a role with no rights included
  (`test_every_signed_in_person_reaches_their_own_flag`).

Run where a Postgres is given: the Conduit's store-backed job.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import app, get_principal, get_welcome
from services.api.config import PostgresConfig
from services.api.welcome import WelcomeStore

from conduit_common.identity import new_id
from schemas.domain import Principal

pytestmark = pytest.mark.store

ANALYST = Principal(id="analyst-1", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])
ENGINEER = Principal(
    id="engineer-1", clearance="OFFICIAL", org_unit="unit-1", roles=["data_engineer"]
)
READ = "/v1/me/welcome"
MARK = "/v1/me/welcome/seen"


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    """A schema of its own, holding the welcome store."""
    base = PostgresConfig.from_env().dsn
    schema = f"welcome_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    store = await WelcomeStore.connect(dsn)
    try:
        yield SimpleNamespace(dsn=dsn, store=store, admin=admin, schema=schema)
    finally:
        await store.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def call(
    w: SimpleNamespace, principal: Principal, method: str, path: str, body: Any = None
) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: principal
    app.dependency_overrides[get_welcome] = lambda: w.store
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, path, json=body)
    finally:
        app.dependency_overrides.clear()


async def test_a_person_who_has_not_seen_it_is_told_so_and_marking_it_is_kept(
    world: SimpleNamespace,
) -> None:
    before = await call(world, ANALYST, "GET", READ)
    assert before.status_code == 200, before.text
    assert before.json() == {"seen": False, "seen_at": None}
    marked = await call(world, ANALYST, "POST", MARK)
    assert marked.status_code == 200, marked.text
    assert marked.json()["seen"] is True and marked.json()["seen_at"] is not None
    again = await WelcomeStore.connect(world.dsn)
    try:
        assert (await again.seen_at(ANALYST.id)) is not None, "kept in the store, read by a new one"
    finally:
        await again.close()
    after = await call(world, ANALYST, "GET", READ)
    assert after.json() == marked.json()


async def test_marking_it_again_keeps_the_first_time(world: SimpleNamespace) -> None:
    first = (await call(world, ANALYST, "POST", MARK)).json()
    second = (await call(world, ANALYST, "POST", MARK)).json()
    assert second == first
    rows = await world.admin.fetch(f'SELECT person_id FROM "{world.schema}".welcome_seen')
    assert [r["person_id"] for r in rows] == [ANALYST.id]


async def test_the_flag_is_the_callers_own_and_a_body_naming_another_marks_only_the_caller(
    world: SimpleNamespace,
) -> None:
    await call(world, ANALYST, "POST", MARK, body={"person_id": ENGINEER.id, "id": ENGINEER.id})
    assert (await call(world, ENGINEER, "GET", READ)).json() == {"seen": False, "seen_at": None}
    assert (await call(world, ANALYST, "GET", READ)).json()["seen"] is True
    rows = await world.admin.fetch(f'SELECT person_id FROM "{world.schema}".welcome_seen')
    assert [r["person_id"] for r in rows] == [ANALYST.id]


async def test_the_persons_own_me_says_whether_they_have_seen_it(world: SimpleNamespace) -> None:
    """`GET /v1/me` carries the flag (`welcome_seen`), so the home page sends a first sign-in to the Welcome page with no read
    of its own; the person's own, never another's."""
    assert (await call(world, ANALYST, "GET", "/v1/me")).json()["welcome_seen"] is False
    await call(world, ANALYST, "POST", MARK)
    assert (await call(world, ANALYST, "GET", "/v1/me")).json()["welcome_seen"] is True
    assert (await call(world, ENGINEER, "GET", "/v1/me")).json()["welcome_seen"] is False


@pytest.mark.parametrize(
    "roles",
    [
        ["analyst"],
        ["data_engineer"],
        ["reports_viewer"],
        ["osprey-admin"],
        ["rule_author"],
        ["role:nothing"],
    ],
)
async def test_every_signed_in_person_reaches_their_own_flag(
    world: SimpleNamespace, roles: list[str]
) -> None:
    person = Principal(id=f"p-{roles[0]}", clearance="OFFICIAL", org_unit="unit-1", roles=roles)
    assert (await call(world, person, "GET", READ)).status_code == 200
    assert (await call(world, person, "POST", MARK)).status_code == 200
