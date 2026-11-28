"""The pack routes' goldens (slice GR4b, then the Packs parts): `GET /v1/investigations/{id}/packs/{pack_id}` (`read_pack`),
`PUT …/packs/{pack_id}/order` (`reorder_pack`) and `GET …/packs/{pack_id}/published` (`read_published_pack`), all in
`services/api/app.py`, run in process over synthetic worlds for the GOV.UK pack pages (`apps/pages/test/govuk/
pack-trends-order.test.ts` first).

**What runs for real:** the app, each route, its right (`require_right(record_assessment)` or `read_reports`, asked first),
its case dependency (Viewer for a read, **Editor for the order**: `InvestigationEditorDep`, the 403 for a Viewer and the
same 404 for no level as for no case), `_pack_or_404`, `_readable_draft` and `packs.readable` (each item checked again as the
reader), the route's own set check ("the new order must name each item you can see exactly once", 422 `pack_refused`),
**the pure order `packs.reorder_visible`** (the withheld items' places worked out as the reader), `highest_marking`, the
audit rows (to a recorder), and FastAPI's serialisation of `PackDraft` and `PublishedPack`.

**What stands in, at the narrowest seam:** the pack store is `MemoryPacks`, which keeps each world's pack and items in memory
and answers every read **as the reader it is handed** (`item_visible` with the deployment's handling scheme, the rule the real
store's SQL asks), and orders with the real `packs.reorder_visible`; the case store is `Cases` (each reader's level, else a
case that is not there); the alert store is the shared `Journal` (no alert is held; an item of no alert reads nothing of it);
the graph and the analytics answer nothing (no item here cites a node or an event); names come from `Names`.

**A stand-in that did not ask for the reader** would hand the order route an id the reader was never sent, and the withheld
item would move: `test_page_goldens.py`'s pack cases run the order and read the store's own order after it (rule 4).

**The worlds**, one pack each in the case `case-estuary`, every item synthetic (rule 9):

* `order`: three trends and two notes, stored harbour, a note, ferry, toll, a note; the official editor reads it, moves
  harbour down (past the note, to ferry's place), reads it again, moves toll up, and reads it again;
* `withheld`: two trends with a SECRET note between them; the official editor (who may not see the note) moves the first
  trend down, and the secret editor reads the pack as it was;
* `changed`: the official editor reads, someone else adds a note (`Happen("note-added")`), the editor's order (the pack as
  read) is refused by the route's own set check (422), and the pack is read again;
* `race`: the official editor's order passes the route's set check, and someone else's note lands before the store's own
  locked read (`Happen("note-added-at-the-store")`): the store's refusal, the same 422, then the pack read again;
* `viewer`: a Viewer of the case who holds the right reads the pack, and the order route refuses them for the level (403);
* `published`: a reader of reports alone is refused the working pack for the right and reads the newest published version;
* `missing`: the official editor asks for a pack that is not in the case, and the outsider (no level) for the order pack.

**The Packs page's worlds** (slice GR5a1), each reader's rights asked once in a world of its own (`me`, so the read is answered
whatever the reader has written elsewhere):

* `list`: the case's two packs, read by two readers of different clearance, by a reader of reports alone (refused for the right)
  and by the outsider (no level); `empty`: a case (`case-quiet`) with no pack;
* `create`: the official editor makes "Harbour review", reads it, and reads the list again; a Viewer is refused the make (403);
* `kinds`: a pack of six items, one of each kind and a note only a SECRET reader may see in the middle, stored in an order that
  is not by kind (a note, an alert whose match no person confirmed, the secret note, a trend, an entity, an assessment), read by
  both editors and by a reader of reports alone; the alert, the entity and the assessment rest on nodes the graph stand-in holds,
  each visible by its handling as the reader, and the alert is one the alert store stand-in holds, routed to no team;
* `other-case`: the kinds pack asked under a case the official editor holds no level on.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import pytest
from schemas.domain import Handling, Principal

from .shapes import Ask, Golden, Happen

ROUTE_ID = "pack-routes"
#: Every module on the routes' path that reads the clock: the store's own `updated_at` (this module's `MemoryPacks`).
CLOCK_MODULES: tuple[str, ...] = ("tests.glass_trees.page_goldens.pack_routes",)

CASE = "case-estuary"
#: The case with no pack (GR5a1), and the case the official editor holds no level on.
QUIET_CASE = "case-quiet"
OTHER_CASE = "case-moorland"
PACKS = {
    "order": "pack-order",
    "withheld": "pack-withheld",
    "changed": "pack-changed",
    "race": "pack-race",
    "viewer": "pack-viewer",
    "published": "pack-published",
    "missing": "pack-that-is-not-there",
    "kinds": "pack-kinds",
    "create": "pack-made-1",
}
#: The id the store gives the pack the `create` world makes (the real store's `new_id`, fixed for the goldens).
MADE = PACKS["create"]
#: The kinds pack's note only a SECRET reader may see: never in an OFFICIAL reader's golden.
KINDS_SECRET_NOTE = "item-kinds-secret-note"
#: The note only the SECRET reader may see, in the `withheld` world: never in the OFFICIAL reader's golden.
SECRET_NOTE = "item-withheld-secret-note"


@dataclass(frozen=True)
class Reader:
    principal: Principal
    #: The level held on the case; none is a case the person holds no level on.
    level: str | None


def _reader(id_: str, clearance: str, level: str | None, roles: Sequence[str] = ("analyst",)) -> Reader:
    return Reader(Principal(id=id_, clearance=clearance, org_unit="unit-1", roles=list(roles)), level)


READERS: dict[str, Reader] = {
    "official-editor": _reader("reader-official", "OFFICIAL", "editor"),
    "secret-editor": _reader("reader-secret", "SECRET", "editor"),
    # Holds the right to record assessments and a Viewer's level: may read the working pack, and is refused the order.
    "official-viewer": _reader("viewer", "OFFICIAL", "viewer"),
    # Holds the right to read reports alone: refused the working pack for the right, reads the published version.
    "reports-reader": _reader("reports-reader", "OFFICIAL", "viewer", roles=("reports_viewer",)),
    # Holds the right and no level on the case.
    "outsider": _reader("outsider", "OFFICIAL", None),
}


def _pack_path(world: str, *rest: str) -> str:
    return "/".join([f"/v1/investigations/{CASE}/packs/{PACKS[world]}", *rest]).rstrip("/")


def _read(world: str) -> Ask:
    return Ask(path=_pack_path(world))


def _order(world: str, ids: Sequence[str]) -> Ask:
    return Ask(path=_pack_path(world, "order"), method="PUT", json={"item_ids": list(ids)})


def _list(case: str = CASE) -> Ask:
    return Ask(path=f"/v1/investigations/{case}/packs")


def goldens() -> list[Golden]:
    o = "item-order-"
    return [*_page_goldens(),
        Golden("order", "official-editor", [
            _read("order"),
            # Harbour moved down: it takes ferry's place, and the note between them keeps its own.
            _order("order", [f"{o}ferry", f"{o}note-a", f"{o}harbour", f"{o}toll", f"{o}note-b"]),
            _read("order"),
            # Then toll moved up: it takes harbour's place.
            _order("order", [f"{o}ferry", f"{o}note-a", f"{o}toll", f"{o}harbour", f"{o}note-b"]),
            _read("order"),
        ]),
        Golden("order", "outsider", [_read("order"), _order("order", [f"{o}ferry", f"{o}note-a", f"{o}harbour", f"{o}toll", f"{o}note-b"])]),
        Golden("withheld", "official-editor", [
            _read("withheld"),
            _order("withheld", ["item-withheld-ferry", "item-withheld-harbour"]),
            _read("withheld"),
        ]),
        Golden("withheld", "secret-editor", [_read("withheld")]),
        Golden("changed", "official-editor", [
            _read("changed"),
            Happen("note-added"),
            _order("changed", ["item-changed-ferry", "item-changed-harbour"]),
            _read("changed"),
        ]),
        Golden("race", "official-editor", [
            _read("race"),
            Happen("note-added-at-the-store"),
            _order("race", ["item-race-ferry", "item-race-harbour"]),
            _read("race"),
        ]),
        Golden("viewer", "official-viewer", [_read("viewer"), _order("viewer", ["item-viewer-ferry", "item-viewer-harbour"])]),
        Golden("published", "reports-reader", [_read("published"), Ask(path=_pack_path("published", "published"))]),
        Golden("missing", "official-editor", [_read("missing"), _order("missing", ["item-order-harbour"])]),
    ]  # fmt: skip


def _page_goldens() -> list[Golden]:
    """The Packs page's worlds (GR5a1)."""
    kinds = Ask(path=_pack_path("kinds"))
    return [
        *(Golden("me", reader, [Ask(path="/v1/me/rights")]) for reader in READERS),
        Golden("list", "official-editor", [_list()]),
        Golden("list", "secret-editor", [_list()]),
        Golden("list", "reports-reader", [_list()]),
        Golden("list", "outsider", [_list()]),
        Golden("empty", "official-editor", [_list(QUIET_CASE)]),
        Golden("create", "official-editor", [
            _list(),
            Ask(path=f"/v1/investigations/{CASE}/packs", method="POST", json={"title": "Harbour review"}),
            Ask(path=_pack_path("create")),
            _list(),
        ]),
        Golden("create", "official-viewer", [_list(), Ask(path=f"/v1/investigations/{CASE}/packs", method="POST", json={"title": "Harbour review"})]),
        Golden("kinds", "official-editor", [kinds]),
        Golden("kinds", "secret-editor", [kinds]),
        Golden("kinds", "reports-reader", [kinds]),
        Golden("other-case", "official-editor", [Ask(path=f"/v1/investigations/{OTHER_CASE}/packs/{PACKS['kinds']}")]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the worlds

_ADDED = datetime(2026, 11, 2, 10, 0, tzinfo=UTC)
_CREATED = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)


def _handling(classification: str = "OFFICIAL") -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


def _scheme() -> Any:
    from ontology.handling import load_uk_le_scheme

    return load_uk_le_scheme()


def _trend(item_id: str, title: str, points: Sequence[tuple[str, float]], *, minute: int = 0) -> Any:
    """A trend item as the add route freezes one: its figures counted, its marking the highest it counted."""
    from schemas.analytics import CountedHandling, TrendPoint, TrendResult
    from schemas.trends import TrendDefinitionInput, TrendFigures
    from services.api.packs import StoredPackItem, marking_of

    handlings = [_handling()]
    counted = [CountedHandling(**h.model_dump()) for h in handlings]
    figures = TrendFigures(
        definition=TrendDefinitionInput(title=title, event_types=["MET"], weeks=8),
        result=TrendResult(interval="week", measure="count", total=sum(v for _, v in points), events=len(points),
                           points=[TrendPoint(period_start=datetime.fromisoformat(f"{d}T00:00:00+00:00"), value=v) for d, v in points],
                           classifications=["OFFICIAL"], handlings=counted),
        as_of=datetime(2026, 10, 30, 8, 0, tzinfo=UTC),
        window_start=datetime(2026, 9, 4, tzinfo=UTC),
        marking="OFFICIAL",
    )
    return StoredPackItem(id=item_id, kind="trend", marking=marking_of(handlings, _scheme()), added_by="someone-synthetic",
                          added_at=_ADDED.replace(minute=minute), handlings=handlings, trend_id=f"trend-{item_id}", trend=figures)  # fmt: skip


def _note(item_id: str, text: str, classification: str = "OFFICIAL", *, minute: int = 0) -> Any:
    from services.api.packs import StoredPackItem, marking_of

    handlings = [_handling(classification)]
    return StoredPackItem(id=item_id, kind="note", marking=marking_of(handlings, _scheme()), added_by="someone-synthetic",
                          added_at=_ADDED.replace(minute=minute), handlings=handlings, note=text)  # fmt: skip


_NOW = datetime(2026, 11, 2, 10, 0, tzinfo=UTC)
#: The graph's nodes in the kinds world, each with the clearance it needs.
NODES: dict[str, tuple[str, str, str]] = {
    "n-harbour-master": ("Person", "Robin Quay", "OFFICIAL"),
    "n-ferry-company": ("Organisation", "Estuary Ferries Ltd", "OFFICIAL"),
}
KINDS_ALERT = "alert-kinds-1"


def _entity_item(item_id: str, node_id: str, caption: str, *, minute: int) -> Any:
    from schemas.packs import EntitySnapshot
    from services.api.packs import StoredPackItem, marking_of

    entity_type, name, needs = NODES[node_id]
    handlings = [_handling(needs)]
    return StoredPackItem(id=item_id, kind="entity", marking=marking_of(handlings, _scheme()), added_by="someone-synthetic",
                          added_at=_ADDED.replace(minute=minute), handlings=handlings,
                          entity=EntitySnapshot(node_id=node_id, entity_type=entity_type, name=name, caption=caption))  # fmt: skip


def _assessment_item(item_id: str, *, minute: int) -> Any:
    from schemas.packs import AssessmentSnapshot
    from services.api.packs import StoredPackItem, marking_of

    handlings = [_handling()]
    snapshot = AssessmentSnapshot(judgement_id="judgement-harbour", statement="The harbour master meets the ferry company weekly.",
                                  probability_band="likely", supporting=["n-harbour-master"], contradicting=["n-ferry-company"],
                                  author="someone-synthetic", created_at=_NOW)  # fmt: skip
    return StoredPackItem(id=item_id, kind="assessment", marking=marking_of(handlings, _scheme()), added_by="someone-synthetic",
                          added_at=_ADDED.replace(minute=minute), handlings=handlings, assessment=snapshot)  # fmt: skip


def _alert_item(item_id: str, *, minute: int) -> Any:
    from schemas.domain import Interval
    from schemas.packs import (
        AlertEntitySnapshot,
        AlertLinkSnapshot,
        AlertSnapshot,
        AlertTransactionSnapshot,
    )
    from services.api.packs import StoredPackItem, marking_of

    handlings = [_handling()]
    snapshot = AlertSnapshot(
        alert_id=KINDS_ALERT, kind="typology", severity="high", typology="structuring",
        explanation="Robin Quay received five payments just under the reporting threshold in one week.",
        window=Interval(valid_from=datetime(2026, 10, 5, tzinfo=UTC), valid_to=datetime(2026, 10, 12, tzinfo=UTC)),
        raised_at=datetime(2026, 10, 12, 9, 0, tzinfo=UTC),
        entities=[AlertEntitySnapshot(node_id="n-harbour-master", entity_type="Person", name="Robin Quay")],
        links=[AlertLinkSnapshot(edge_id="e-paid-1", type="PAID", source_name="Estuary Ferries Ltd", target_name="Robin Quay")],
        transactions=[AlertTransactionSnapshot(occurred_at=datetime(2026, 10, 6, 14, 0, tzinfo=UTC), amount=9800.0,
                                               source_name="Estuary Ferries Ltd", target_name="Robin Quay")],
        status="open", match="inferred", node_ids=["n-harbour-master"],
    )  # fmt: skip
    return StoredPackItem(id=item_id, kind="alert", marking=marking_of(handlings, _scheme()), added_by="someone-synthetic",
                          added_at=_ADDED.replace(minute=minute), handlings=handlings, alert=snapshot)  # fmt: skip


def _items_of(world: str) -> list[Any]:
    p = f"item-{world}-"
    harbour = _trend(f"{p}harbour", "Harbour meetings", [("2026-10-05", 3), ("2026-10-19", 5)], minute=1)
    ferry = _trend(f"{p}ferry", "Ferry crossings", [("2026-09-14", 2)], minute=2)
    if world == "order":
        return [harbour, _note(f"{p}note-a", "Seen from the quay.", minute=3), ferry,
                _trend(f"{p}toll", "Toll payments", [("2026-10-12", 4)], minute=4), _note(f"{p}note-b", "Checked twice.", minute=5)]  # fmt: skip
    if world == "withheld":
        return [harbour, _note(SECRET_NOTE, "A note only a SECRET reader may see.", "SECRET", minute=3), ferry]
    if world == "kinds":
        return [
            _note(f"{p}note", "Seen from the quay on the Tuesday.", minute=1),
            _alert_item(f"{p}alert", minute=2),
            _note(KINDS_SECRET_NOTE, "A note only a SECRET reader may see.", "SECRET", minute=3),
            _trend(f"{p}harbour", "Harbour meetings", [("2026-10-05", 3), ("2026-10-19", 5)], minute=4),
            _entity_item(f"{p}entity", "n-ferry-company", "The ferry company the payments came from.", minute=5),
            _assessment_item(f"{p}assessment", minute=6),
        ]
    return [harbour, ferry]


@dataclass
class Pack:
    id: str
    title: str
    items: list[Any]
    updated_at: datetime = _CREATED
    versions: list[Any] = field(default_factory=list)
    created_at: datetime = _CREATED


@dataclass
class Made:
    """Where each pack lives: its case, and when it was made (the list's order)."""

    case: str
    created_at: datetime


class MemoryPacks:
    """`PackStore`'s reads and the order, in memory, each as the reader: an item the reader may not view never leaves it,
    and the order is the real `packs.reorder_visible` over the reader's own items (the real store's `FOR UPDATE` read and
    its pure order). `race` is a world event that lands at the store's own read, once."""

    def __init__(self, packs: dict[str, Pack], cases: dict[str, str] | None = None) -> None:
        self.packs = packs
        self.race: Any = None
        #: Each pack's case (all `CASE`'s unless named).
        self.cases = cases or {}
        self.made = 0

    def _visible(self, items: Sequence[Any], reader: Principal) -> list[Any]:
        from services.api.packs import item_visible

        return [i for i in items if item_visible(i.handlings, reader, _scheme())]

    async def get(self, case_id: str, pack_id: str) -> Any:

        pack = self.packs.get(pack_id)
        if pack is None or self.cases.get(pack_id, CASE) != case_id:
            return None
        return self._report(pack)

    def _report(self, pack: Pack) -> Any:
        from schemas.packs import ReportPack

        return ReportPack(id=pack.id, investigation_id=self.cases.get(pack.id, CASE), title=pack.title, created_by="someone-synthetic",
                          created_at=pack.created_at, updated_at=pack.updated_at, versions=[v.summary() for v in pack.versions])  # fmt: skip

    async def list_for_case(self, case_id: str) -> list[Any]:
        """The case's packs in the order they were made, as the real store's `ORDER BY created_at`."""
        mine = [p for p in self.packs.values() if self.cases.get(p.id, CASE) == case_id]
        return [self._report(p) for p in sorted(mine, key=lambda p: p.created_at)]

    async def create(self, case_id: str, title: str, by: Principal) -> Any:
        from services.api import packs

        now = datetime.now(UTC)
        pack = Pack(packs.new_id(), title, [], updated_at=now, created_at=now)
        self.packs[pack.id] = pack
        self.cases[pack.id] = case_id
        return self._report(pack)

    async def versions(self, pack_id: str) -> list[Any]:
        return [v.summary() for v in self.packs[pack_id].versions]

    async def readable_items(self, pack_id: str, reader: Principal, scheme: Any) -> tuple[list[Any], bool]:
        items = self.packs[pack_id].items
        shown = self._visible(items, reader)
        return list(shown), len(shown) < len(items)

    async def reorder_visible(self, pack_id: str, reader: Principal, scheme: Any, wanted: Sequence[str]) -> None:
        from services.api.packs import reorder_visible

        pack = self.packs[pack_id]
        if self.race is not None:
            pack.items.append(self.race)
            self.race = None
        mine = {i.id for i in self._visible(pack.items, reader)}
        order = reorder_visible([i.id for i in pack.items], mine, wanted)
        by_id = {i.id: i for i in pack.items}
        pack.items = [by_id[i] for i in order]
        pack.updated_at = datetime.now(UTC)

    async def readable_version(self, pack_id: str, reader: Principal, scheme: Any) -> Any:
        pack = self.packs[pack_id]
        live = [v for v in pack.versions if v.withdrawn_at is None]
        if not live:
            return None
        newest = live[-1]
        shown = self._visible(newest.items, reader)
        return newest, shown, len(shown) < len(newest.items)


def _world(world: str) -> MemoryPacks:
    from services.api.packs import PackVersion

    packs: dict[str, Pack] = {}
    if world in ("order", "withheld", "changed", "race", "viewer", "published"):
        pack = Pack(PACKS[world], f"Estuary movements ({world})", _items_of(world))
        if world == "published":
            pack.versions.append(PackVersion(pack_id=pack.id, version=1, published_at=datetime(2026, 11, 3, 15, 0, tzinfo=UTC),
                                             published_by="someone-synthetic", items=list(reversed(pack.items))))  # fmt: skip
        packs[pack.id] = pack
    if world == "missing":
        # The outsider's and the missing pack's world: the order pack is there, and the missing one is not.
        packs[PACKS["order"]] = Pack(PACKS["order"], "Estuary movements (order)", _items_of("order"))
    if world in ("list", "create"):
        packs[PACKS["order"]] = Pack(PACKS["order"], "Estuary movements", _items_of("order"), created_at=datetime(2026, 11, 1, 9, 0, tzinfo=UTC))
        packs[PACKS["kinds"]] = Pack(PACKS["kinds"], "Quayside review", _items_of("kinds"), created_at=datetime(2026, 11, 2, 9, 0, tzinfo=UTC),
                                     updated_at=datetime(2026, 11, 4, 16, 30, tzinfo=UTC))  # fmt: skip
    if world in ("kinds", "other-case"):
        packs[PACKS["kinds"]] = Pack(PACKS["kinds"], "Quayside review", _items_of("kinds"))
    return MemoryPacks(packs)


def happen(name: str, store: MemoryPacks, world: str) -> None:
    """The world events a golden names (`Happen`)."""
    late = _note(f"item-{world}-late-note", "Added by someone else meanwhile.", minute=9)
    if name == "note-added":
        store.packs[PACKS[world]].items.append(late)
    elif name == "note-added-at-the-store":
        store.race = late
    else:
        raise ValueError(f"no such world event: {name}")


class Cases:
    """The case store as the real one answers a level check: the reader's own level, else a case that is not there."""

    def __init__(self, reader: Reader) -> None:
        self.reader = reader

    async def get_authorized(self, investigation_id: str, principal: Principal, *, need: Any) -> Any:
        from services.api.investigations import (
            AccessLevel,
            InsufficientAccessError,
            Investigation,
            InvestigationNotFoundError,
        )

        level = self.reader.level if investigation_id in (CASE, QUIET_CASE) and principal.id == self.reader.principal.id else None
        if level is None:
            raise InvestigationNotFoundError(investigation_id)
        if need.rank > AccessLevel(level).rank:
            raise InsufficientAccessError(investigation_id)
        return Investigation(id=investigation_id, name="A synthetic case", created_at=_CREATED, created_by="someone-synthetic",
                             owning_unit="unit-1")  # fmt: skip

    async def effective_level(self, investigation_id: str, principal: Principal) -> Any:
        from services.api.investigations import AccessLevel

        return AccessLevel(self.reader.level) if self.reader.level and investigation_id in (CASE, QUIET_CASE) else None


class Names:
    """ADR-106's directory: one synthetic person is named; anyone else has no name."""

    async def display_names(self, ids: Any) -> dict[str, str]:
        return {i: "Sam Synthetic" for i in ids if i == "someone-synthetic"}


class Audit:
    def __init__(self) -> None:
        self.actions: list[str] = []

    async def record(self, **kwargs: Any) -> None:
        self.actions.append(kwargs["action"])


class NothingCited:
    """The graph and the analytics. The graph holds `NODES`, each answered only to a reader whose clearance covers it (the scheme's own
    rule, as the real adapter hides a node); no item cites a link the graph is asked for or an event, so those batches are empty."""

    def _node(self, node_id: str, principal: Any) -> Any:
        from schemas.domain import AuditStub, Node, Provenance, SourceRef
        from services.api.packs import item_visible

        if node_id not in NODES:
            return None
        entity_type, name, needs = NODES[node_id]
        handling = _handling(needs)
        if not item_visible([handling], principal, _scheme()):
            return None
        return Node(id=node_id, type=entity_type, properties={"name": name}, handling=handling,
                    provenance=Provenance(state="asserted", first_seen=_NOW, sources=[SourceRef(document_id="d1", locator="p1", excerpt_hash="h")]),
                    audit=AuditStub(created_at=_NOW, created_by="someone-synthetic", revision=1))  # fmt: skip

    async def get_nodes(self, ids: Any, principal: Any, **kwargs: Any) -> list[Any]:
        return [n for n in (self._node(i, principal) for i in ids) if n is not None]

    async def get_edges(self, ids: Any, principal: Any, **kwargs: Any) -> list[Any]:
        return []

    async def get_node(self, node_id: str, principal: Any, **kwargs: Any) -> Any:
        return self._node(node_id, principal)

    async def list_events(self, *args: Any, **kwargs: Any) -> Any:
        from types import SimpleNamespace

        return SimpleNamespace(events=[])


class WorldAlerts:
    """The alert store's journal and the two reads a pack's alert item asks (`cited_by_ids`, `routed_readable`): the kinds world's one
    alert, citing the harbour master alone, with no link or event the evidence check reads, and routed to no team."""

    def __init__(self) -> None:
        from tests.services.api.repoint_journal_fakes import Journal

        self.journal = Journal()

    async def settle_pending(self, graph: Any, *, now: Any = None) -> None:
        return None

    async def cited_by_ids(self, alert_ids: Any) -> dict[str, Any]:
        from schemas.domain import Alert, AlertMode

        alert = Alert(id=KINDS_ALERT, rule_id="typology:structuring", owner_id="raiser", mode=AlertMode.FULL,
                      created_at=datetime(2026, 10, 12, 9, 0, tzinfo=UTC), typology="structuring",
                      referent_node_ids=["n-harbour-master"])  # fmt: skip
        return {KINDS_ALERT: alert} if KINDS_ALERT in alert_ids else {}

    async def routed_readable(self, alert_ids: Any, principal: Any) -> set[str]:
        return set(alert_ids)


# ------------------------------------------------------------------------------------------------ the run

#: Each golden's store as the run left it, by golden name: the pack cases of `test_page_goldens.py` read the order the store
#: holds after a move (the withheld item's place), which no reader's answer may show.
STORES: dict[str, MemoryPacks] = {}
AUDITS: dict[str, Audit] = {}


def _answer(ask: Ask, response: Any) -> dict[str, Any]:
    answer: dict[str, Any] = {"method": ask.method, "path": ask.path, "query": dict(ask.query), "status": response.status_code,
                              "body": response.json()}  # fmt: skip
    if ask.json is not None:
        answer["json"] = ask.json
    return answer


def _giving(value: Any) -> Any:
    def give() -> Any:
        return value

    return give


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """Every golden of `chosen` asked of the app in a world of its own, the asks in order and each world event between them."""
    from fastapi.testclient import TestClient
    from services.api import packs
    from services.api.app import (
        app,
        get_alerts_store,
        get_analytics,
        get_audit,
        get_graph,
        get_handling_scheme,
        get_investigations,
        get_pack_store,
        get_principal,
        get_principal_names,
    )

    scheme = _scheme()
    out: dict[str, Any] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        store, audit, nothing = _world(golden.world), Audit(), NothingCited()
        # The real store's ids are random: each world's makes are numbered from one, so a golden is the same bytes alone or in a run.
        made = iter(f"pack-made-{n}" for n in range(1, 100))
        monkeypatch.setattr(packs, "new_id", lambda made=made: next(made))
        # Each stand-in is handed over by a function of no parameter: FastAPI reads a parameter's default as a query
        # parameter's and copies it for each request, which would give every request a fresh copy of the world.
        app.dependency_overrides.update({
            get_principal: _giving(reader.principal),
            get_investigations: _giving(Cases(reader)),
            get_pack_store: _giving(store),
            get_graph: _giving(nothing),
            get_analytics: _giving(nothing),
            get_handling_scheme: _giving(scheme),
            get_audit: _giving(audit),
            get_principal_names: Names,
            get_alerts_store: WorldAlerts,
        })  # fmt: skip
        client = TestClient(app)
        answers = []
        for ask in golden.asks:
            if isinstance(ask, Happen):
                happen(ask.name, store, golden.world)
                continue
            response = client.request(ask.method, ask.path, params=ask.query, json=ask.json,
                                      headers={"Authorization": "Bearer golden"})  # fmt: skip
            answers.append(_answer(ask, response))
        STORES[golden.name], AUDITS[golden.name] = store, audit
        out[golden.name] = {
            "route": ROUTE_ID,
            "world": golden.world,
            "reader": golden.reader,
            "clearance": reader.principal.clearance,
            "level": reader.level,
            "written_by": f"python -m scripts.page_goldens --write {ROUTE_ID}",
            "answers": answers,
        }
    return out
