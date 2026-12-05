"""R90's two ways a case gets a new Author, at the route on the real Postgres store (ADR-052
Amendment 13; the owner's answer of 5 December 2026 12:20 to the access lane's Q1; rules 3, 4 and
12; ruling R16): the case's Author's *Hand over* from Case settings
(`PUT /v1/investigations/{id}/author/{account}`), and Admin › Cases' *Change Author*, behind
`administer_system` (`PUT /v1/admin/cases/{case}/authors/{account}`).

Each invariant and the case that fails without it:
- the Author hands the case over to another Analyst of its unit, who becomes its one Author; the
  one handing over keeps working it as an Editor; one history entry and one audit row
  (`test_the_author_hands_the_case_over`);
- only someone who can be an Author is named: an enabled person of the case's unit holding
  `work_cases`; a Reports viewer, another unit's Analyst, a disabled person, a service account
  and an account the directory doesn't hold are each refused in words, with nothing changed
  (`test_hand_over_names_only_an_analyst_of_the_unit_who_can_sign_in`);
- only the Author hands over: an Editor and a Reports viewer of the unit are refused 403, another
  unit's Analyst gets the missing case's answer, and nothing changes
  (`test_only_the_author_hands_over`);
- a dataset's home case is never handed over (`test_a_home_case_is_kept`);
- an administrator of the case's unit changes its Author whether it has one or not; one holding
  `manage_people` alone is refused; another unit's administrator gets the missing case's answer;
  the administrator still reads nothing of the case (`test_admin_change_author`);
- on Entra ID, a person whose unit was read from a token over a day ago is not placed in the case's
  unit, so is not named, by Hand over or Change Author; read within the day, they are
  (`test_a_unit_read_over_a_day_ago_does_not_name_an_author`; ADR-148 Amendment 8, note 13).

THE FOLDERS THIS TEST WALKS (the conductor's scan-map row): none.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import asyncpg
import httpx
import pytest
from services.api.app import (
    app,
    get_audit,
    get_datasets,
    get_investigations,
    get_principal,
    get_principal_names,
)
from services.api.audit import AuditWriter
from services.api.config import PostgresConfig
from services.api.datasets import InMemoryDatasetStore
from services.api.investigations import AccessLevel, InvestigationStore

from conduit_common.identity import new_id
from schemas.admin import PersonAccount
from schemas.domain import Principal

pytestmark = pytest.mark.store

UNIT = "Intelligence unit, North"
FAR = "Intelligence unit, South"


def _p(pid: str, roles: list[str], unit: str = UNIT) -> Principal:
    return Principal(id=pid, clearance="OFFICIAL", org_unit=unit, roles=roles)


PRIYA = _p("priya", ["analyst"])  # the Author
ALEX = _p("alex", ["analyst"])
DEE = _p("dee", ["data_engineer"])
RAE = _p("rae", ["reports_viewer"])
FAY = _p("fay", ["analyst"], FAR)
ADMIN = _p("root", ["osprey-admin"])
FAR_ADMIN = _p("root-far", ["osprey-admin"], FAR)
PEOPLE_MANAGER = _p("pm", ["right:manage_people"])


def _account(p: Principal, *, enabled: bool = True, system: bool = False) -> PersonAccount:
    return PersonAccount(id=p.id, username=p.id, name=f"Name {p.id}", enabled=enabled,
                         roles=list(p.roles), org_unit=p.org_unit, clearance=p.clearance,
                         system_account=system)  # fmt: skip


class _Directory:
    def __init__(self) -> None:
        gone = _p("gone", ["analyst"])
        robot = _p("robot", ["analyst"])
        self.people = [
            *(_account(p) for p in (PRIYA, ALEX, DEE, RAE, FAY, ADMIN)),
            _account(gone, enabled=False),
            _account(robot, system=True),
        ]

    async def list_people(self) -> list[PersonAccount]:
        return list(self.people)


class _Roles:
    async def current_rights(self, ids: Any = None) -> dict[str, Any]:
        return {}


class _Names:
    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: f"Name {i}" for i in ids}

    async def people(self, ids: Any) -> set[str] | None:
        return set(ids)


@pytest.fixture
async def world() -> AsyncIterator[SimpleNamespace]:
    base = PostgresConfig.from_env().dsn
    schema = f"case_author_{new_id().lower()}"
    admin = await asyncpg.connect(base)
    await admin.execute(f'CREATE SCHEMA "{schema}"')
    dsn = f"{base}{'&' if '?' in base else '?'}search_path={schema}"
    cases = await InvestigationStore.connect(dsn)
    audit = await AuditWriter.connect(dsn)
    saved = {k: getattr(app.state, k, None) for k in ("identity_admin", "custom_roles")}
    app.state.identity_admin = _Directory()
    app.state.custom_roles = _Roles()
    case = await cases.create(PRIYA, name="Fenwick Moor throw-overs")
    w = SimpleNamespace(cases=cases, audit=audit, admin=admin, schema=schema, case=case.id,
                        datasets=InMemoryDatasetStore())  # fmt: skip
    try:
        yield w
    finally:
        for key, value in saved.items():
            setattr(app.state, key, value)
        await cases.close()
        await audit.close()
        await admin.execute(f'DROP SCHEMA "{schema}" CASCADE')
        await admin.close()


async def call(w: SimpleNamespace, who: Principal, method: str, path: str) -> httpx.Response:
    app.dependency_overrides[get_principal] = lambda: who
    app.dependency_overrides[get_audit] = lambda: w.audit
    app.dependency_overrides[get_investigations] = lambda: w.cases
    app.dependency_overrides[get_datasets] = lambda: w.datasets
    app.dependency_overrides[get_principal_names] = _Names
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://t"
        ) as client:
            return await client.request(method, path)
    finally:
        app.dependency_overrides.clear()


def hand(case: str, to: str) -> str:
    return f"/v1/investigations/{case}/author/{to}"


def change(case: str, to: str) -> str:
    return f"/v1/admin/cases/{case}/authors/{to}"


async def audited(w: SimpleNamespace, action: str) -> list[dict[str, Any]]:
    rows = await w.admin.fetch(
        f'SELECT resolved_query FROM "{w.schema}".audit_log WHERE action = $1 ORDER BY id', action
    )
    return [json.loads(r["resolved_query"]) for r in rows]


async def test_the_author_hands_the_case_over(world: SimpleNamespace) -> None:
    answer = await call(world, PRIYA, "PUT", hand(world.case, "alex"))
    assert answer.status_code == 200, answer.text
    assert answer.json() == {"author": "alex", "before": ["priya"]}
    assert await world.cases.authors(world.case) == ["alex"]
    assert await world.cases.effective_level(world.case, ALEX) is AccessLevel.AUTHOR
    assert await world.cases.effective_level(world.case, PRIYA) is AccessLevel.EDITOR
    history = await world.cases.access_history(world.case)
    assert (history[-1].action, history[-1].subject, history[-1].changed_by) == (
        "hand_over", "alex", "priya",
    )  # fmt: skip
    assert await audited(world, "hand_over_case") == [{"account": "alex", "before": ["priya"]}]
    # Read by whoever opens the case, a Reports viewer too.
    read = await call(world, RAE, "GET", f"/v1/investigations/{world.case}/access")
    assert read.status_code == 200 and read.json()["authors"] == ["alex"]


async def test_hand_over_names_only_an_analyst_of_the_unit_who_can_sign_in(
    world: SimpleNamespace,
) -> None:
    for who in ("rae", "fay", "gone", "robot", "nobody-known", "root"):
        answer = await call(world, PRIYA, "PUT", hand(world.case, who))
        assert answer.status_code == 409, (who, answer.text)
        assert answer.json()["detail"]["error"] == "cannot_be_the_author", who
        assert f"an Analyst in {UNIT} who can sign in" in answer.json()["detail"]["message"]
    assert await world.cases.authors(world.case) == ["priya"]
    assert await audited(world, "hand_over_case") == []
    # A Data engineer works cases too, so may be the Author.
    assert (await call(world, PRIYA, "PUT", hand(world.case, "dee"))).status_code == 200


async def test_only_the_author_hands_over(world: SimpleNamespace) -> None:
    for who in (ALEX, RAE):
        answer = await call(world, who, "PUT", hand(world.case, "dee"))
        assert answer.status_code == 403, (who.id, answer.text)
    here = await call(world, FAY, "PUT", hand(world.case, "dee"))
    gone = await call(world, FAY, "PUT", hand("no-such-case", "dee"))
    assert (here.status_code, here.content) == (gone.status_code, gone.content) == (
        404, b'{"error":"investigation_not_found"}',
    )  # fmt: skip
    assert await world.cases.authors(world.case) == ["priya"]


async def test_a_home_case_is_kept(world: SimpleNamespace) -> None:
    world.datasets.home_cases = {"ds-1": world.case}

    async def home_of(case_id: str) -> str | None:
        return "ds-1" if case_id == world.case else None

    world.datasets.dataset_of_home_case = home_of
    for who, path in ((PRIYA, hand(world.case, "alex")), (ADMIN, change(world.case, "alex"))):
        answer = await call(world, who, "PUT", path)
        assert answer.status_code == 409, answer.text
        assert answer.json()["detail"]["error"] == "home_case_kept"
    assert await world.cases.authors(world.case) == ["priya"]


async def test_admin_change_author(world: SimpleNamespace) -> None:
    changed = await call(world, ADMIN, "PUT", change(world.case, "alex"))
    assert changed.status_code == 204, changed.text
    assert await world.cases.authors(world.case) == ["alex"]
    history = await world.cases.access_history(world.case)
    assert (history[-1].action, history[-1].subject, history[-1].changed_by) == (
        "change_author", "alex", "root",
    )  # fmt: skip
    assert await audited(world, "name_an_author") == [{"account": "alex", "before": ["priya"]}]
    # The same refusals as a hand over.
    refused = await call(world, ADMIN, "PUT", change(world.case, "rae"))
    assert refused.status_code == 409
    assert refused.json()["detail"]["error"] == "cannot_be_the_author"
    # `manage_people` alone is not the right (the owner's answer of 5 December).
    alone = await call(world, PEOPLE_MANAGER, "PUT", change(world.case, "dee"))
    assert alone.status_code == 403
    assert alone.json()["detail"] == {"error": "right_required", "right": "administer_system"}
    far = await call(world, FAR_ADMIN, "PUT", change(world.case, "dee"))
    nothing = await call(world, FAR_ADMIN, "PUT", change("no-such-case", "dee"))
    assert (far.status_code, far.content) == (nothing.status_code, nothing.content)
    assert far.status_code == 404
    assert await world.cases.authors(world.case) == ["alex"]
    # The administrator reads nothing of the case.
    opened = await call(world, ADMIN, "GET", f"/v1/investigations/{world.case}")
    assert opened.status_code == 404


async def test_a_refusal_names_only_the_account_given(world: SimpleNamespace) -> None:
    """Review S2: the refusal says the account id as given, never a directory name, so another
    unit's person and an account no directory holds get the same words (rule 3)."""
    for who, path_of in ((PRIYA, lambda to: hand(world.case, to)),
                         (ADMIN, lambda to: change(world.case, to))):  # fmt: skip
        theirs = await call(world, who, "PUT", path_of("fay"))
        nobody = await call(world, who, "PUT", path_of("nobody-known"))
        assert theirs.status_code == nobody.status_code == 409
        assert "Name fay" not in theirs.text
        said = theirs.json()["detail"]["message"].replace("fay", "<account>")
        assert said == nobody.json()["detail"]["message"].replace("nobody-known", "<account>")


@pytest.mark.parametrize(("hours_ago", "named"), [(25, False), (23, True)], ids=["stale", "fresh"])
async def test_a_unit_read_over_a_day_ago_does_not_name_an_author(
    world: SimpleNamespace, hours_ago: int, named: bool
) -> None:
    from datetime import UTC, datetime, timedelta

    read = datetime.now(UTC) - timedelta(hours=hours_ago)
    for who, path_of in ((PRIYA, lambda to: hand(world.case, to)),
                         (ADMIN, lambda to: change(world.case, to))):  # fmt: skip
        newcomer = _p(f"ana-{who.id}", ["analyst"])
        app.state.identity_admin.people.append(
            _account(newcomer).model_copy(update={"access_read_at": read})
        )
        answer = await call(world, who, "PUT", path_of(newcomer.id))
        if named:
            assert answer.status_code in (200, 204), (who.id, answer.text)
            assert await world.cases.authors(world.case) == [newcomer.id]
            await world.cases.set_author(world.case, PRIYA.id, by=ADMIN, action="change_author")
        else:
            assert answer.status_code == 409, (who.id, answer.text)
            assert answer.json()["detail"]["error"] == "cannot_be_the_author"
            assert await world.cases.authors(world.case) == ["priya"]


async def test_who_may_be_the_author_is_listed_to_the_author_and_the_administrator(
    world: SimpleNamespace,
) -> None:
    """The access pages review M1: Hand over and Change Author choose from the people who may be
    the case's Author, by account id, served to whoever may make the change (the Author holding
    `work_cases`; an administrator of the case's unit). A sign-in name is never what is sent."""
    expected = [{"id": "alex", "name": "Name alex"}, {"id": "dee", "name": "Name dee"}]
    mine = await call(world, PRIYA, "GET", f"/v1/investigations/{world.case}/author-candidates")
    assert (mine.status_code, mine.json()) == (200, expected), mine.text
    admin = await call(world, ADMIN, "GET", f"/v1/admin/cases/{world.case}/author-candidates")
    assert (admin.status_code, admin.json()) == (200, expected), admin.text
    # An Editor and a Reports viewer are refused; another unit's people and administrator get
    # the missing case's answer.
    for who in (ALEX, RAE):
        refused = await call(world, who, "GET", f"/v1/investigations/{world.case}/author-candidates")
        assert refused.status_code == 403, who.id
    here = await call(world, FAY, "GET", f"/v1/investigations/{world.case}/author-candidates")
    gone = await call(world, FAY, "GET", "/v1/investigations/no-such-case/author-candidates")
    assert (here.status_code, here.content) == (gone.status_code, gone.content)
    far = await call(world, FAR_ADMIN, "GET", f"/v1/admin/cases/{world.case}/author-candidates")
    nothing = await call(world, FAR_ADMIN, "GET", "/v1/admin/cases/no-such-case/author-candidates")
    assert (far.status_code, far.content) == (nothing.status_code, nothing.content)
    assert far.status_code == 404
