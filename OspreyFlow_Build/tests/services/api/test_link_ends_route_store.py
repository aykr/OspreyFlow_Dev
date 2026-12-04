"""`GET /v1/investigations/{id}/links/{edge_id}/ends` at the route, with one store: the real
Valkey working-set store (security batch S5; ruling R16 of 2 December 2026: a new Conduit read
path gets its access-control test at the route with one store container). Every case of
`test_link_ends_route.py`, whose `FakeWorkingSetStore` this replaces with
`ValkeyWorkingSetStore`, so which link and ends the route reads, and what it is given for a link
or end that is not there, is Valkey's answer, not a fake's.

Run where a Valkey is given (`VALKEY_PORT`): the Conduit's store-backed job, once `ci.yml` lists
it (the security batch's diff for the owner). Each case writes under a case id of its own and
clears it after.

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

# ruff: noqa: F401, F811 - the offline cases are collected here by import; `world` is theirs
import os
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from services.api.working_set.store import ValkeyWorkingSetStore
from valkey.asyncio import Valkey

from conduit_common.identity import new_id
from tests.services.api.test_link_ends_route import (
    seed,
    test_a_hidden_link_answers_byte_for_byte_as_one_never_in_the_case,
    test_a_link_or_end_in_data_the_case_does_not_read_answers_as_one_never_there,
    test_a_link_the_reader_may_not_see_is_answered_alike_whatever_the_other_parts,
    test_a_link_the_reader_may_see_answers_its_ends_types_and_nothing_else,
    test_a_reader_cleared_for_a_secret_link_and_ends_is_answered,
    test_a_reader_who_may_not_open_the_case_is_answered_as_a_case_that_does_not_exist,
    test_without_investigate_the_right_is_refused_before_the_case_is_looked_for,
)

pytestmark = pytest.mark.store


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    """The real store, one Valkey client, a case id of its own per world, each cleared after."""
    port = int(os.environ.get("VALKEY_PORT", "6379"))
    client = Valkey(host=os.environ.get("VALKEY_HOST", "localhost"), port=port, db=0)
    try:
        await client.ping()
    except Exception as error:
        await client.aclose()
        pytest.fail(
            f"no Valkey at VALKEY_PORT {port}: these cases need one; "
            f"{type(error).__name__}: {error}",
            pytrace=False,
        )
    store = ValkeyWorkingSetStore(client)
    made: list[str] = []

    async def fresh(**seeded: Any) -> tuple[ValkeyWorkingSetStore, str]:
        case = f"test-link-ends-{new_id().lower()}"
        made.append(case)
        await seed(store, case, **seeded)
        return store, case

    yield SimpleNamespace(fresh=fresh)
    for case in made:
        await store.clear(case)
    await client.aclose()
