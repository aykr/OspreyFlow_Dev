"""The reader's *Needs you* route, L2.7 (`06_DECISIONS.md` ADR-145 decision 11, A2; Amendment 4
decision 11, R7; ADR-090 Amendment 4; ADR-143 Amendment 4's *Open*, the strict reading). The real
app, `get_principal`, the route, `_promotion_recipients`, `_reads_proposal_words` and `needs_you.py`
run; the stores are stood in for, each answering as its real one does (`alerts_for` as
`InMemoryAgeingStore`'s, which `test_promotion_ageing.py` holds to the Postgres one's contract).

What a mistake would do, and the case that catches it (each shown red at its call site,
`process/lanes/admin/L2.7_RED_RECORD.md`):

- an overdue promotion shown to someone who is no longer a recipient (`still` bypassed, the stored
  list trusted): `test_an_overdue_promotion_is_shown_only_to_a_current_recipient`;
- a proposal above the reader's clearance counted or described (the clearance filter removed):
  `test_the_count_leaves_out_proposals_the_reader_cannot_read`;
- a dataset reached by no case of the reader's asked or listed:
  `test_only_the_datasets_the_readers_cases_load_into_are_asked`;
- proposals counted for someone without `accept_types`:
  `test_no_proposal_is_counted_without_accept_types`;
- a promotion served after it stopped waiting, its people read per alert:
  `test_a_promotion_no_longer_waiting_is_not_shown`, `test_the_people_are_read_once_a_read`;
- a dataset a case only reads reached: `test_a_dataset_a_case_only_reads_is_not_reached`;
- an item marked above a reviewer served to them (an unmarked dataset, or one lowered while it
  waits): `test_an_item_marked_above_a_reviewer_on_an_unmarked_dataset_is_not_served_to_them`,
  `test_a_dataset_lowered_while_the_promotion_waits_widens_nothing` (CARRIES row 46);
- a scheduled load's notice (ADR-110 Amendment 19) served to someone other than its owner, or the
  route asking the store for anyone but the reader:
  `test_a_schedule_notice_is_served_to_its_owner_alone`
  (the store's own owner filter, in its SQL, is proven live in `test_schedule_notices_needs_you.py`;
  the stand-in here answers as that query does).
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from ontology.handling import HandlingScheme
from schemas.admin import PersonAccount, PromotionOverdueAlert
from schemas.dataset_model import HomeCase
from schemas.domain import Alert, AlertMode, Principal
from services.api.app import app
from services.api.datasets import Dataset
from services.api.investigations import AccessLevel, Investigation
from services.api.link_types import ModelProposalView
from services.api.promotion_ageing import InMemoryAgeingStore, PendingPromotion

T0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
SCHEME = HandlingScheme(name="t", classification=["OFFICIAL", "SECRET", "TOP SECRET"],
                        handling_codes={}, action_codes={}, sanitisation_codes={})  # fmt: skip
TOKENS: dict[str, Principal] = {}


def _account(pid: str, roles: list[str], *, unit: str = "unit-1", clearance: str = "SECRET",
             enabled: bool = True) -> PersonAccount:  # fmt: skip
    return PersonAccount(id=pid, username=pid, name=pid, enabled=enabled, roles=roles,
                         org_unit=unit, clearance=clearance)  # fmt: skip


def _token(account: PersonAccount) -> None:
    TOKENS[account.id] = Principal(id=account.id, clearance=account.clearance or "OFFICIAL",
                                   org_unit=account.org_unit or "unit-1",
                                   roles=list(account.roles))  # fmt: skip


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return self.resolve(token)

    def resolve(self, token: str) -> Principal:
        return TOKENS[token]


def _dataset(did: str, name: str, marking: str | None = None, unit: str = "unit-1") -> Dataset:
    return Dataset(id=did, name=name, owning_unit=unit, created_at=T0, created_by="seed",
                   highest_marking=marking)  # fmt: skip


class _Datasets:
    """The dataset store's reads the route and `_promotion_recipients` make, as the real one answers
    them: a case's datasets in order, a dataset's home case, and the datasets held by id."""

    def __init__(self) -> None:
        self.held = {
            "ds-a": _dataset("ds-a", "Prison records", "SECRET"),
            "ds-top": _dataset("ds-top", "Border watch", "TOP SECRET"),
            "ds-c": _dataset("ds-c", "Someone else's data", "OFFICIAL", unit="unit-2"),
            "ds-x": _dataset("ds-x", "Intake extract", "OFFICIAL"),
        }
        self.cases = {"case-a": ["ds-a"], "case-top": ["ds-top"], "case-c": ["ds-c"],
                      "case-reads": ["ds-x", "ds-a"]}  # loads into ds-x, only reads ds-a
        self.homes = {"ds-a": HomeCase(dataset_id="ds-a", investigation_id="home-a",
                                    made_at=T0, made_by="seed")}

    async def egress_of(self, ids: Any) -> dict[str, Dataset]:
        return {i: self.held[i] for i in ids if i in self.held}

    async def ids_of_case(self, case_id: str) -> list[str]:
        return list(self.cases.get(case_id, []))

    async def home_case_of(self, dataset_id: str) -> HomeCase | None:
        return self.homes.get(dataset_id)

    async def list_for(self, principal: Principal) -> list[Dataset]:
        """Every dataset of the reader's unit (the real `list_for`), wider than the Studio's reach:
        `test_only_the_datasets_the_readers_cases_load_into_are_asked`'s plant reads it."""
        return [d for d in self.held.values() if d.owning_unit == principal.org_unit]


class _Cases:
    """`list_for` as the real store answers it: the cases the principal holds a level on."""

    def __init__(self) -> None:
        self.levels: dict[str, dict[str, AccessLevel]] = {
            "eng-1": {"case-a": AccessLevel.EDITOR, "case-top": AccessLevel.EDITOR},
            "rev-1": {"case-a": AccessLevel.AUTHOR},
            "gone-1": {"case-a": AccessLevel.AUTHOR},
            "ana-1": {"case-a": AccessLevel.EDITOR},
            "other-eng": {"case-c": AccessLevel.EDITOR},
            "reader-eng": {"case-reads": AccessLevel.EDITOR},
        }
        self.grants = {"home-a": {"rev-1": AccessLevel.AUTHOR, "gone-1": AccessLevel.AUTHOR}}

    async def list_for(self, principal: Principal) -> list[tuple[Investigation, AccessLevel]]:
        return [
            (Investigation(id=cid, name=cid, created_at=T0, created_by="seed",
                           owning_unit=principal.org_unit), level)
            for cid, level in self.levels.get(principal.id, {}).items()
        ]  # fmt: skip

    async def list_grants(self, case_id: str) -> dict[str, AccessLevel]:
        return dict(self.grants.get(case_id, {}))


class _People:
    def __init__(self, people: list[PersonAccount]) -> None:
        self.people = people
        self.reads = 0

    async def list_people(self) -> list[PersonAccount]:
        self.reads += 1
        return list(self.people)


def _proposal(pid: str, status: str, in_model: str | None = None) -> ModelProposalView:
    return ModelProposalView(id=pid, name=f"WORDS_OF_{pid}", label=f"Label of {pid}",
                             from_types=["Person"], to_types=["Vehicle"], directed=True,
                             proposed_by="ana-1", proposed_at=T0, reason=f"Reason of {pid}",
                             status=status, in_model=in_model)  # type: ignore[arg-type]  # fmt: skip


class _LinkTypes:
    """The service's count as the real one answers it, over each dataset's proposals."""

    def __init__(self) -> None:
        self.of: dict[str, list[ModelProposalView]] = {
            "ds-a": [_proposal("p1", "pending"), _proposal("p2", "pending"),
                     _proposal("p3", "rejected"), _proposal("p4", "accepted", "live"),
                     _proposal("p5", "accepted")],
            "ds-top": [_proposal("t1", "pending"), _proposal("t2", "pending")],
            "ds-c": [_proposal("c1", "pending")],
            "ds-x": [],
        }  # fmt: skip
        self.asked: list[tuple[str, bool]] = []

    async def open_proposal_count(self, dataset_id: str) -> int:
        """As the real service counts them (`LinkTypeService.open_proposal_count`, held to the Model
        tab's rule in `test_analyst_link_types.py`): pending, or accepted and in neither model; a
        number, never a proposal."""
        self.asked.append((dataset_id, True))
        return sum(
            1 for v in self.of.get(dataset_id, [])
            if v.status == "pending" or (v.status == "accepted" and v.in_model is None)
        )  # fmt: skip


PROMOTION = PendingPromotion(items_marking=None, promotion_id="pr-1", load_id="load-7", dataset_id="ds-a",
                             dataset_name="Prison records", dataset_unit="unit-1",
                             proposed_by="ana-1", proposed_at=T0,
                             dataset_marking="SECRET")  # fmt: skip


class _Waiting:
    """The seam L3.4 fills (`WaitingPromotions`): the promotions waiting now."""

    recorded = True

    def __init__(self, waiting: list[PendingPromotion]) -> None:
        self.waiting = waiting

    async def waiting_for_review(self, reader: Principal) -> list[PendingPromotion]:
        return list(self.waiting)

    async def all_waiting(self) -> list[PendingPromotion]:
        return list(self.waiting)


class _Notices:
    """`AlertStore.list_schedule_notices` as its query answers (`test_schedule_notices_needs_you.py`
    holds the real one to it, red by plants in the SQL): the asking principal's own open
    `schedule:` alerts with no typology since `since`, newest first, at most `limit`, and their
    total; by owner alone, with no dataset reach (the orchestrator's ruling). It refuses what the
    query refuses: another's, a closed one, a typed one and one older than `since` are neither
    listed nor counted."""

    def __init__(self) -> None:
        self.held: list[Alert] = []
        self.asked: list[str] = []

    async def list_schedule_notices(
        self, principal: Principal, *, since: datetime, limit: int
    ) -> tuple[list[Alert], int]:
        self.asked.append(principal.id)
        mine = sorted(
            (a for a in self.held if a.owner_id == principal.id and a.rule_id.startswith("schedule:")
             and a.typology is None and a.status == "open" and a.created_at >= since),
            key=lambda a: a.created_at, reverse=True,
        )  # fmt: skip
        return mine[:limit], len(mine)


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    TOKENS.clear()
    people = [
        _account("rev-1", ["data_engineer"]),
        _account("gone-1", ["data_engineer"]),
        _account("adm-1", ["osprey-admin"]),
        _account("eng-1", ["data_engineer"]),
        _account("ana-1", ["analyst"]),
        _account("other-eng", ["data_engineer"], unit="unit-2"),
        _account("reader-eng", ["data_engineer"]),
    ]
    for person in people:
        _token(person)
    ageing = InMemoryAgeingStore()
    waiting = _Waiting([PROMOTION])
    state = {"principal_resolver": _Resolver(), "promotion_ageing": ageing,
             "waiting_promotions": waiting,
             "investigations": _Cases(), "datasets": _Datasets(), "link_types": _LinkTypes(),
             "identity_admin": _People(people), "custom_roles": None,
             "handling_scheme": SCHEME, "graph": object(), "analytics": object(),
             "alerts_store": _Notices()}  # fmt: skip
    for name, value in state.items():
        monkeypatch.setattr(app.state, name, value, raising=False)
    yield SimpleNamespace(client=TestClient(app), ageing=ageing, people=people, waiting=waiting,
                          **state)  # fmt: skip


def _read(world: SimpleNamespace, who: str) -> dict[str, Any]:
    answer = world.client.get("/v1/me/needs-you", headers={"Authorization": f"Bearer {who}"})
    assert answer.status_code == 200, answer.text
    return answer.json()  # type: ignore[no-any-return]


async def _raise(world: SimpleNamespace, recipients: list[str]) -> None:
    alert = PromotionOverdueAlert(promotion_id="pr-1", load_id="load-7", dataset_id="ds-a",
                                  raised_at=T0 + timedelta(days=3), recipients=recipients,
                                  words="Promotion load-7 into Prison records has waited 3 days "
                                        "for review.")  # fmt: skip
    assert await world.ageing.raise_once(alert, PROMOTION)


def test_an_overdue_promotion_is_shown_only_to_a_current_recipient(world: SimpleNamespace) -> None:
    """Raised to an Author holding `review_promotions`, another since disabled, and the unit's
    administrator. At the read, each recipient who is still one sees it, and the one disabled since
    does not: the route asks `_promotion_recipients` again rather than trusting the stored list.
    No one else sees it, and nobody is told who else was alerted. Red with `still` bypassed
    (the route passing every stored recipient)."""
    import asyncio

    asyncio.run(_raise(world, ["adm-1", "gone-1", "rev-1"]))
    world.people[1] = _account("gone-1", ["data_engineer"], enabled=False)
    for who in ("rev-1", "adm-1"):
        [notice] = _read(world, who)["promotions_overdue"]
        assert notice["promotion_id"] == "pr-1" and notice["load_id"] == "load-7"
        assert "recipients" not in notice and "gone-1" not in str(notice)
    for who in ("gone-1", "ana-1", "eng-1"):
        assert _read(world, who)["promotions_overdue"] == [], who


def test_a_recipient_cleared_below_the_marking_since_is_shown_nothing(
    world: SimpleNamespace,
) -> None:
    """The same read, the recipient's clearance lowered below the dataset's marking since: the
    alert names the dataset, so it is not served (Amendment 4 decision 11). Red with `still`
    bypassed."""
    import asyncio

    asyncio.run(_raise(world, ["rev-1"]))
    world.people[0] = _account("rev-1", ["data_engineer"], clearance="OFFICIAL")
    assert _read(world, "rev-1")["promotions_overdue"] == []


def test_the_count_leaves_out_proposals_the_reader_cannot_read(world: SimpleNamespace) -> None:
    """eng-1 (SECRET, `accept_types`) reaches ds-a (SECRET) and ds-top (TOP SECRET). ds-a's count
    is its pending proposals and the accepted one lost from the model (3), never the declined one
    or the one in the live model. ds-top's two are above eng-1's clearance, so they are neither
    counted nor said at all: the dataset is not asked of. Red with the clearance filter removed
    (`_reads_proposal_words` answering True)."""
    body = _read(world, "eng-1")
    by = {p["dataset_id"]: p for p in body["proposals"]}
    assert by["ds-a"] == {"dataset_id": "ds-a", "dataset_name": "Prison records", "to_decide": 3}
    # The independent review's ruling (ADR-143 Amendment 4 (b), strict): above the reader's clearance,
    # a dataset's proposals are not asked of at all, and nothing of them is said, not even that one
    # is open.
    assert "ds-top" not in by and "Border watch" not in str(body)
    assert all(d != "ds-top" for d, _ in world.link_types.asked)


def test_only_the_datasets_of_the_readers_unit_are_asked(world: SimpleNamespace) -> None:
    """ds-c is another unit's (other-eng's): eng-1's read neither asks for its proposals nor names
    it, and other-eng's names ds-c alone. Red with the reach widened to every dataset held."""
    body = _read(world, "eng-1")
    assert "ds-c" not in str(body) and "Someone else" not in str(body)
    assert all(d != "ds-c" for d, _ in world.link_types.asked)
    world.link_types.asked.clear()
    other = _read(world, "other-eng")
    assert [p["dataset_id"] for p in other["proposals"]] == ["ds-c"]
    assert {d for d, _ in world.link_types.asked} == {"ds-c"}


def test_no_proposal_is_counted_without_accept_types(world: SimpleNamespace) -> None:
    """ana-1 reaches ds-a through case-a but holds no `accept_types`: no proposal is counted or
    asked for. Red with the right check removed."""
    assert _read(world, "ana-1") == {"promotions_overdue": [], "proposals": [],
                                     "schedule_notices": [], "schedule_notices_total": 0}
    assert world.link_types.asked == []


def _clock_at(monkeypatch: pytest.MonkeyPatch, at: datetime) -> None:
    """The Conduit's clock at `at`: the route reads `datetime.now(UTC)` in `app.py`, so its age is
    the test's and never today's (rule 15: a test that passes or fails by the calendar proves
    nothing)."""
    import services.api.app as app_module

    class _Frozen(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> datetime:  # type: ignore[override]
            return at if tz is None else at.astimezone(tz)

    monkeypatch.setattr(app_module, "datetime", _Frozen)


# Ages whose figure holds the stored alert's "3" (13, 23), so a substring check of the old words
# would be wrong on them, and one that does not (4).
@pytest.mark.parametrize("age", [4, 13, 23])
def test_a_promotion_no_longer_waiting_is_not_shown(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, age: int
) -> None:
    """Approved, rejected or withdrawn since its alert, a promotion leaves the seam's waiting list,
    and *Needs you* no longer serves it: the alert's store keeps it, the read asks the seam. Its
    words are said as they stand now, not as they stood when raised (3 days): the whole sentence,
    at the clock's age, never a fragment of it. Red with the waiting list not asked, and with the
    stored words served."""
    import asyncio

    _clock_at(monkeypatch, T0 + timedelta(days=age, hours=1))
    asyncio.run(_raise(world, ["rev-1"]))
    [notice] = _read(world, "rev-1")["promotions_overdue"]
    said = f"Promotion load-7 into Prison records has waited {age} days for review."
    assert notice["words"] == said
    world.waiting.waiting = []
    assert _read(world, "rev-1")["promotions_overdue"] == []


def test_an_item_marked_above_a_reviewer_on_an_unmarked_dataset_is_not_served_to_them(
    world: SimpleNamespace,
) -> None:
    """CARRIES row 46: an item marked SECRET in a promotion into an unmarked dataset. An OFFICIAL
    Author holding `review_promotions` may not see the item in the Studio's list, so the alert is not
    served to them; a SECRET one is. Red with the items' marking left out of `may_review`."""
    import asyncio
    from dataclasses import replace

    plain = _dataset("ds-a", "Prison records", None)
    world.datasets.held["ds-a"] = plain
    item = replace(PROMOTION, dataset_marking=None, items_marking="SECRET")
    world.waiting.waiting = [item]
    world.people.append(_account("low-1", ["data_engineer"], clearance="OFFICIAL"))
    _token(world.people[-1])
    world.investigations.grants["home-a"]["low-1"] = AccessLevel.AUTHOR
    alert = PromotionOverdueAlert(promotion_id="pr-1", load_id="load-7", dataset_id="ds-a",
                                  raised_at=T0 + timedelta(days=3), recipients=["low-1", "rev-1"],
                                  words="w")  # fmt: skip
    assert asyncio.run(world.ageing.raise_once(alert, item))
    assert _read(world, "low-1")["promotions_overdue"] == []
    assert [n["promotion_id"] for n in _read(world, "rev-1")["promotions_overdue"]] == ["pr-1"]


def test_a_dataset_lowered_while_the_promotion_waits_widens_nothing(world: SimpleNamespace) -> None:
    """Raised while the dataset was SECRET, its items SECRET; the dataset's highest marking is then
    lowered to OFFICIAL. An OFFICIAL reviewer is still not served it: the items' marking is the
    promotion's, kept. Red with the items' marking left out of `may_review`."""
    import asyncio
    from dataclasses import replace

    item = replace(PROMOTION, items_marking="SECRET")
    world.waiting.waiting = [item]
    world.people.append(_account("low-1", ["data_engineer"], clearance="OFFICIAL"))
    _token(world.people[-1])
    world.investigations.grants["home-a"]["low-1"] = AccessLevel.AUTHOR
    alert = PromotionOverdueAlert(promotion_id="pr-1", load_id="load-7", dataset_id="ds-a",
                                  raised_at=T0 + timedelta(days=3), recipients=["low-1", "rev-1"],
                                  words="w")  # fmt: skip
    assert asyncio.run(world.ageing.raise_once(alert, item))
    world.datasets.held["ds-a"] = _dataset("ds-a", "Prison records", "OFFICIAL")
    assert _read(world, "low-1")["promotions_overdue"] == []
    # The positive control: the SECRET reviewer is still served it, so the read refused one person.
    assert [n["promotion_id"] for n in _read(world, "rev-1")["promotions_overdue"]] == ["pr-1"]


def test_the_people_are_read_once_a_read(world: SimpleNamespace) -> None:
    """The recipients of every stored alert are asked from one read of the people (the top bar
    reads every minute)."""
    import asyncio
    from dataclasses import replace

    asyncio.run(_raise(world, ["rev-1"]))
    second = replace(PROMOTION, promotion_id="pr-2", load_id="load-8")
    world.waiting.waiting = [PROMOTION, second]
    alert = PromotionOverdueAlert(promotion_id="pr-2", load_id="load-8", dataset_id="ds-a",
                                  raised_at=T0 + timedelta(days=3), recipients=["rev-1"],
                                  words="Promotion load-8 into Prison records has waited 3 days.")  # fmt: skip
    assert asyncio.run(world.ageing.raise_once(alert, second))
    world.identity_admin.reads = 0
    assert len(_read(world, "rev-1")["promotions_overdue"]) == 2
    assert world.identity_admin.reads == 1


def test_every_dataset_of_the_readers_unit_is_asked_with_no_case_loading_into_it(
    world: SimpleNamespace,
) -> None:
    """reader-eng's case loads into ds-x and only reads ds-a: Load data opens on every dataset of the
    unit, never through a case (R90, R102; ADR-140 Amendment 25 draft, decision 1), so ds-a's
    proposals are asked and counted for them, as Load data's own reach (`scope_to_dataset`). Red
    with the reach kept to the first dataset of their cases."""
    body = _read(world, "reader-eng")
    by = {p["dataset_id"]: p for p in body["proposals"]}
    assert by["ds-a"]["to_decide"] == 3
    assert "ds-a" in {d for d, _ in world.link_types.asked}
    assert "ds-c" not in str(body)


def test_a_schedule_notice_is_served_to_its_owner_alone(world: SimpleNamespace) -> None:
    """ADR-110 Amendment 19: the route asks the store for the reader's own notices, as the reader,
    and serves them with their total; someone else, an administrator among them, is served none."""
    now = datetime.now(UTC)
    world.alerts_store.held.append(
        Alert(id="nt-1", rule_id="schedule:SYN-recipe-1", owner_id="eng-1", mode=AlertMode.FULL,
              referent_node_ids=[], investigation_id="case-a", created_at=now - timedelta(hours=1),
              words="The scheduled run of Daily export due 2 June 2026 at 06:00 was refused: its owner "
                    "may no longer run it.")
    )  # fmt: skip
    mine = _read(world, "eng-1")
    (served,) = mine["schedule_notices"]
    assert datetime.fromisoformat(served.pop("raised_at")) == world.alerts_store.held[0].created_at
    assert served == {"notice_id": "nt-1", "recipe_id": "SYN-recipe-1",
                      "words": "The scheduled run of Daily export due 2 June 2026 at 06:00 was "
                               "refused: its owner may no longer run it."}
    assert mine["schedule_notices_total"] == 1  # fmt: skip
    for other in ("rev-1", "adm-1"):
        theirs = _read(world, other)
        assert theirs["schedule_notices"] == [] and theirs["schedule_notices_total"] == 0
    assert world.alerts_store.asked == ["eng-1", "rev-1", "adm-1"]


def _notices(world: SimpleNamespace, owner: str, ages: list[timedelta]) -> list[Alert]:
    now = datetime.now(UTC)
    made = [
        Alert(id=f"nt-{owner}-{i}", rule_id=f"schedule:SYN-recipe-{i}", owner_id=owner,
              mode=AlertMode.FULL, referent_node_ids=[], investigation_id="case-a",
              created_at=now - age,
              words=f"The scheduled run of Daily export due {i} November 2026 at 06:00 failed. Its "
                    "pipeline's Runs, in the Ingest Studio, say why.")
        for i, age in enumerate(ages)
    ]  # fmt: skip
    world.alerts_store.held.extend(made)
    return made


def test_twenty_newest_notices_are_listed_and_the_true_total_said(world: SimpleNamespace) -> None:
    """Rule 2: past twenty, the twenty newest are listed and the total says how many there are, so
    the Glass says the rest rather than cutting them (ADR-110 Amendment 19 point 4)."""
    made = _notices(world, "eng-1", [timedelta(minutes=m) for m in range(23)])
    mine = _read(world, "eng-1")
    assert [n["notice_id"] for n in mine["schedule_notices"]] == [n.id for n in made[:20]]
    assert mine["schedule_notices_total"] == 23


def test_a_notice_older_than_seven_days_is_neither_listed_nor_counted(world: SimpleNamespace) -> None:
    """Amendment 19 point 4: the window is seven days, asked of the store as `since`."""
    fresh, _ = _notices(world, "eng-1", [timedelta(days=6, hours=23), timedelta(days=8)])
    mine = _read(world, "eng-1")
    assert [n["notice_id"] for n in mine["schedule_notices"]] == [fresh.id]
    assert mine["schedule_notices_total"] == 1


def test_a_notice_from_before_the_amendment_is_served_fixed_words_not_its_error(
    world: SimpleNamespace,
) -> None:
    """Rule 7, the merger's review: a notice written before ADR-110 Amendment 19 holds its error's
    own text (`"<run> failed: <error>"`), here an `ArcadeDBError`'s whole reply naming a host, a type
    and a row's key. It is served, as every notice of the window is, but in the fixed fallback words,
    never its own."""
    from services.api.schedule_notices import FALLBACK_WORDS

    now = datetime.now(UTC)
    world.alerts_store.held.append(
        Alert(id="nt-old", rule_id="schedule:SYN-recipe-1", owner_id="eng-1", mode=AlertMode.FULL,
              referent_node_ids=[], investigation_id="case-a", created_at=now - timedelta(days=1),
              words='The scheduled run of Daily export due 9 November 2026 at 06:00 failed: ArcadeDB '
                    'error 500: {"detail":"Duplicated key [ROW-7731] on Person[source_key] at '
                    'arcadedb.internal:2480"}')
    )  # fmt: skip
    (served,) = _read(world, "eng-1")["schedule_notices"]
    assert served["words"] == FALLBACK_WORDS
    for leaked in ("ArcadeDB", "ROW-7731", "source_key", "arcadedb.internal"):
        assert leaked not in served["words"]
