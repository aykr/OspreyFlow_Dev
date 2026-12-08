"""Drawing boards through the real app (ADR-143 decisions 4 to 7; Amendments 2 and 3; L3.3): the
real `get_principal`, which scopes each reader to the case's read set (its source and its analyst
layer), the case's own level checks and rights, and a graph that holds what is written and refuses what the
adapter refuses (`board_fakes.BoardGraph`).

Case K (Alice its Author, Bob an Editor at OFFICIAL, Rita a Viewer) and case B (Carol its Author)
read the same source dataset, whose highest allowed marking is OFFICIAL-SENSITIVE.

What a mistake here would do, and the case that catches it (each shown red in
`process/lanes/case/L3.3_RED_RECORD.md`):

- a drawn item readable outside its case (rule 3):
  `test_a_drawn_item_is_never_readable_outside_its_case`, red with case K's layer in case B's read
  set (`test_the_outside_check_fails_with_case_ks_layer_in_case_bs_read_set`);
- a board route reachable by someone with no level on the case, a member of another case reading
  the same source included, or telling them the case exists (rule 4):
  `test_every_board_route_refuses_a_non_member_as_a_missing_case`;
- a drawn item written into the source, or without its author, board, case, grading and source
  (decision 4): `test_a_drawn_item_is_attributed_graded_and_in_the_layer`, red with the writer
  aiming at the source (`test_the_layer_check_fails_with_the_writer_aimed_at_the_source`);
- an item above the case's ceiling written (Amendment 2 decision 3):
  `test_an_item_above_the_ceiling_is_refused_in_words`, red with the ceiling check bypassed
  (`test_the_ceiling_check_fails_with_the_ceiling_bypassed`);
- a drawing with no case not making its dataset, case and board, or its items going to a layer
  (Amendment 2 decision 5; Amendment 3 decision 1):
  `test_a_drawing_with_no_case_makes_its_dataset_case_and_board`, red with the writer aiming at a
  layer (`test_the_drawn_dataset_check_fails_with_the_writer_aimed_at_a_layer`);
- no watch set, a watch outliving its item, or a watch shown to a reader who may not see its item
  (Amendment 2 decision 8): `test_drawing_sets_a_watch_and_withdrawing_ends_it` and
  `test_a_watch_on_an_item_the_reader_may_not_see_is_withheld_whole`, red with every watch listed
  (`test_the_withheld_check_fails_with_every_watch_listed`);
- matching merging two items in storage (rule 6): `test_same_writes_one_link_and_merges_nothing`,
  red with the writer merging (`test_the_merge_check_fails_with_the_writer_merging`);
- a picture of a drawn item written into the source, or shown to someone not cleared for it
  (ADR-105 Amendment 3): `test_a_pictures_document_and_link_are_in_the_layer_with_its_marking`;
- someone else's item edited or withdrawn, a marking lowered, a link left resting on a withdrawn
  node: `test_only_the_author_edits_or_withdraws_and_never_lowers_a_marking` and
  `test_withdrawing_a_node_takes_its_links_and_keeps_everything_in_the_store`;
- someone drawing on another's board, or without the right: `test_only_the_boards_creator_draws`
  and `test_drawing_needs_the_right_and_reading_needs_investigate`.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from adapters.media_objectstore import reference_for
from adapters.media_objectstore.testing import InMemoryMediaStore
from fastapi.testclient import TestClient
from ontology.handling import load_uk_le_scheme
from ontology.packs import load_deployment_ontology
from schemas.domain import SAME_AS, Node, NodeWrite, Principal
from services.api import boards as boards_module
from services.api.app import app
from services.api.board_store import InMemoryBoardItemStore
from services.api.boards import Boards
from services.api.case_views import InMemoryCaseViewStore
from services.api.dataset_scope import DrawnOnItsBoard, stamping
from services.api.datasets import COMPOSITE, DRAWN, Dataset, InMemoryDatasetStore
from services.api.investigations import (
    AccessLevel,
    InsufficientAccessError,
    Investigation,
    InvestigationNotFoundError,
)
from services.api.target_models import CORE_TYPES_FOR_TESTS, InMemoryTargetModelStore
from services.api.working_set.service import WorkingSetService

from .board_fakes import BoardGraph
from .working_set.fakes import FakeWorkingSetStore
from .working_set.test_visible_link import edge, node

UNIT = "unit-1"
SCHEME = load_uk_le_scheme()
ONTOLOGY = load_deployment_ontology()
PEOPLE = {
    "alice": Principal(
        id="alice", clearance="SECRET", org_unit=UNIT, roles=["analyst"]
    ),
    "bob": Principal(id="bob", clearance="OFFICIAL", org_unit=UNIT, roles=["analyst"]),
    "carol": Principal(
        id="carol", clearance="SECRET", org_unit=UNIT, roles=["analyst"]
    ),
    "rita": Principal(
        id="rita", clearance="SECRET", org_unit=UNIT, roles=["reports_viewer"]
    ),
    # A custom role holding `draw_on_boards` alone, without `investigate` (finding 6).
    "dora": Principal(
        id="dora", clearance="SECRET", org_unit=UNIT, roles=["right:draw_on_boards"]
    ),
}
K, B = "case-k", "case-b"
GRADE = {"source": "B", "intelligence": "2", "handling": "1"}


class _Resolver:
    async def resolve_principal(self, token: str) -> Principal:
        return self.resolve(token)

    def resolve(self, token: str) -> Principal:
        return PEOPLE[token]


class _Cases:
    """Cases and their grants; a level is held only by a grant. `create` makes a home case."""

    def __init__(self) -> None:
        self.made: dict[str, Investigation] = {}
        self.grants: dict[str, dict[str, AccessLevel]] = {}

    def seed(self, case_id: str, grants: dict[str, AccessLevel]) -> None:
        self.made[case_id] = Investigation(
            id=case_id, name=case_id, created_at=datetime(2026, 11, 1, tzinfo=UTC),
            created_by="seed", owning_unit=UNIT,
        )  # fmt: skip
        self.grants[case_id] = dict(grants)

    async def create(
        self, principal: Principal, *, name: str, **_: Any
    ) -> Investigation:
        case_id = f"home-{len(self.made)}"
        self.seed(case_id, {principal.id: AccessLevel.AUTHOR})
        return self.made[case_id]

    async def list_grants(self, case_id: str) -> dict[str, AccessLevel]:
        """As the store: each grantee's level on the case, nothing for a case it does not hold."""
        return dict(self.grants.get(case_id, {}))

    async def get_authorized(
        self, case_id: str, principal: Principal, *, need: AccessLevel
    ) -> Investigation:
        held = self.grants.get(case_id, {}).get(principal.id)
        if held is None:
            raise InvestigationNotFoundError(case_id)
        if held.rank < need.rank:
            raise InsufficientAccessError(case_id)
        return self.made[case_id]

    async def list_for(
        self, principal: Principal
    ) -> list[tuple[Investigation, AccessLevel]]:
        return [
            (self.made[c], g[principal.id])
            for c, g in self.grants.items()
            if principal.id in g
        ]

    async def hidden_tab_ids(self, principal: Principal) -> set[str]:
        return set()

    async def get(self, case_id: str) -> Investigation:
        """As the store's unscoped read (what `LinkTypeService.propose` asks, after the route's own gate): a case it does
        not hold is refused as the store refuses it."""
        if case_id not in self.made:
            raise InvestigationNotFoundError(case_id)
        return self.made[case_id]


class _Audit:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    async def record(self, **kwargs: Any) -> None:
        self.records.append(kwargs)


def _loaded(node_id: str, marking: str = "OFFICIAL", **properties: Any) -> Node:
    return node(node_id, marking).model_copy(
        update={"properties": properties, "datasets": ["src"]}
    )


IMAGE_REF = reference_for(b"\x89PNG loaded", "image/png")


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    datasets = InMemoryDatasetStore()
    datasets.add(
        Dataset(id="src", name="Prison intel", owning_unit=UNIT, created_by="eng",
                created_at=datetime(2026, 11, 1, tzinfo=UTC),
                highest_marking="OFFICIAL-SENSITIVE")
    )  # fmt: skip
    datasets.cases[K] = ["src"]
    datasets.cases[B] = ["src"]
    cases = _Cases()
    cases.seed(K, {"alice": AccessLevel.AUTHOR, "bob": AccessLevel.EDITOR,
                   "rita": AccessLevel.VIEWER, "dora": AccessLevel.EDITOR})  # fmt: skip
    cases.seed(B, {"carol": AccessLevel.AUTHOR})
    image = _loaded("img-1").model_copy(
        update={"type": "Document",
                "properties": {"title": "photo.png", "media_kind": "image",
                               "object_ref": IMAGE_REF}}
    )  # fmt: skip
    graph = BoardGraph(
        ONTOLOGY,
        nodes=[
            _loaded("p-loaded", family_name="Mercer", nino="AB123456C"),
            _loaded("p-secret", "SECRET", family_name="Hidden"),
            image,
        ],
    )
    media = InMemoryMediaStore()
    media.files[IMAGE_REF] = b"\x89PNG loaded"
    held = SimpleNamespace(
        datasets=datasets, cases=cases, graph=graph, views=InMemoryCaseViewStore(),
        items=InMemoryBoardItemStore(), audit=_Audit(), media=media,
        models=InMemoryTargetModelStore(core_types=CORE_TYPES_FOR_TESTS),
    )  # fmt: skip
    state = {
        "principal_resolver": _Resolver(), "investigations": cases, "datasets": datasets,
        # The Conduit's own graph: the stamping wrapper (its last-word refusals, `withdraw_drawn`)
        # over the fake that holds what is written.
        "audit": held.audit, "graph": stamping(graph, registry=datasets),
        "case_views": held.views,
        "board_items": held.items, "media": media, "target_models": held.models,
        "handling_scheme": SCHEME, "ontology": ONTOLOGY,
        "working_set": WorkingSetService(graph, FakeWorkingSetStore(), SCHEME),
        # No proposed link types unless a test gives the case some (`_case_types`).
        "link_types": None,
        # No analytics store (`Boards.analytics`'s None): else an earlier module's lifespan leaves its closed one here, and
        # a marking raised by an edit answers 503 (found by B3 running test_route_rights.py before this file).
        "analytics": None,
    }  # fmt: skip
    for key, value in state.items():
        monkeypatch.setattr(app.state, key, value, raising=False)
    yield held


def _as(who: str) -> TestClient:
    return TestClient(app, headers={"Authorization": f"Bearer {who}"})


def _board(who: str = "alice", case: str = K, **body: Any) -> str:
    answer = _as(who).post(
        f"/v1/investigations/{case}/boards", json={"name": "Wing B", **body}
    )
    assert answer.status_code == 201, answer.text
    return str(answer.json()["id"])


def _item(board: str, who: str = "alice", case: str = K, **over: Any) -> dict[str, Any]:
    body = {
        "type": "Person",
        "label": "Unknown male “Tall”",
        "marking": "OFFICIAL",
        "grading": GRADE,
        "source_note": "Wing officer report, 4 Nov",
        "x": 0.2,
        "y": 0.3,
        "properties": {"family_name": "Tall"},
    }
    body.update(over)
    answer = _as(who).post(f"/v1/investigations/{case}/boards/{board}/items", json=body)
    assert answer.status_code == 201, answer.text
    return dict(answer.json())


def _link(board: str, source: str, target: str, **over: Any) -> Any:
    body = {
        "type": "ASSOCIATE_OF",
        "label": "seen together",
        "marking": "OFFICIAL",
        "grading": GRADE,
        "source_note": "Visits log",
        "source": source,
        "target": target,
    }
    body.update(over)
    return _as("alice").post(f"/v1/investigations/{K}/boards/{board}/links", json=body)


# --- rule 3: a drawn item is never readable outside its case ---------------------------------


def _drawn_in_k(world: SimpleNamespace) -> tuple[str, str, str]:
    """Alice draws a person on a board of K, from a selection holding the loaded Mercer, and links
    the two: the board, the drawn node and the link."""
    board = _board(start="selection", node_ids=["p-loaded"])
    drawn = _item(board)["element_id"]
    linked = _link(board, drawn, "p-loaded")
    assert linked.status_code == 201, linked.text
    return board, drawn, linked.json()["element_id"]


def _carol_sees_it_from_b(drawn: str) -> bool:
    """Carol, in case B (the same source), saves a view naming the drawn id and opens it."""
    saved = _as("carol").post(f"/v1/investigations/{B}/views",
                              json={"name": "probe", "node_ids": [drawn, "p-loaded"]})  # fmt: skip
    assert saved.status_code == 201, saved.text
    opened = _as("carol").get(f"/v1/investigations/{B}/views/{saved.json()['id']}")
    assert opened.status_code == 200, opened.text
    shown = {n["id"] for n in opened.json()["nodes"]}
    drawn_links = [e for e in opened.json()["edges"] if e["provenance"].get("drawn")]
    return drawn in shown or bool(drawn_links)


def test_a_drawn_item_is_never_readable_outside_its_case(
    world: SimpleNamespace,
) -> None:
    board, drawn, link = _drawn_in_k(world)
    assert not _carol_sees_it_from_b(drawn)
    # Nor its link from the loaded node it rests on: B's view of Mercer and the drawn id shows
    # no link, and B's own board routes do not find K's board.
    assert _as("carol").get(f"/v1/investigations/{B}/boards/{board}").status_code == 404
    assert _as("carol").get(f"/v1/investigations/{B}/boards").json() == []
    assert _as("carol").get(f"/v1/investigations/{B}/drawn-watches").json() == []
    # Alice, in K, sees both.
    opened = _as("alice").get(f"/v1/investigations/{K}/boards/{board}").json()
    assert drawn in opened["drawn"] and link in opened["drawn"]


def test_the_outside_check_fails_with_case_ks_layer_in_case_bs_read_set(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: the plant is the read set's own call site, `DatasetStore.ids_of_case` (what
    `scope_to_case` reads), answering case B with K's layer in it."""
    _, drawn, _ = _drawn_in_k(world)
    real = InMemoryDatasetStore.ids_of_case

    async def leaking(self: InMemoryDatasetStore, investigation_id: str) -> list[str]:
        held = await real(self, investigation_id)
        layer = await self.layer_of_case(K)
        return [*held, layer] if investigation_id == B and layer else held

    monkeypatch.setattr(InMemoryDatasetStore, "ids_of_case", leaking)
    assert _carol_sees_it_from_b(drawn)


BOARD_ROUTES = [
    ("get", "boards", None),
    ("post", "boards", {"name": "x"}),
    ("get", "boards/{board}", None),
    ("post", "boards/{board}/share", None),
    ("delete", "boards/{board}", None),
    ("post", "boards/{board}/items", {"type": "Person", "label": "x", "marking": "OFFICIAL",
                                      "grading": GRADE, "source_note": "n"}),
    ("post", "boards/{board}/links", {"type": "ASSOCIATE_OF", "label": "x", "marking": "OFFICIAL",
                                      "grading": GRADE, "source_note": "n", "source": "a",
                                      "target": "b"}),
    ("put", "boards/{board}/layout", {"positions": {}}),
    ("patch", "board-items/{item}", {"label": "y"}),
    ("post", "board-items/{item}/withdraw", None),
    ("get", "boards/{board}/matches", None),
    ("post", "boards/{board}/matches", {"drawn": "a", "loaded": "b", "same": True}),
    ("post", "boards/{board}/nodes/{node}/picture", {"document_id": "img-1",
                                                     "marking": "OFFICIAL"}),
    ("put", "boards/{board}/nodes/{node}/picture",
     {"params": {"name": "x.png", "marking": "OFFICIAL", "source_note": "n"}, "content": b"png"}),
    ("get", "boards/{board}/pictures", None),
    ("get", "boards/{board}/nodes/{node}/picture", None),
    ("get", "drawn-watches", None),
    # FC5 (R96): a direct link from an analysis, on the person's board.
    ("post", "boards/{board}/analysis-links",
     {"source": "p-loaded", "target": "p-far", "type": "ASSOCIATE_OF", "marking": "OFFICIAL", "grading": GRADE,
      "path": {"nodes": ["p-loaded", "p-far"], "edges": ["e-x"]}}),
    # FC9 (R94 (2)): Add to the board and Attach evidence, from the graph or the map.
    ("post", "boards/{board}/references", {"node_id": "p-loaded"}),
    ("post", "boards/{board}/evidence",
     {"params": {"node": "p-loaded", "name": "x.png", "marking": "OFFICIAL", "shows": "s",
                 "grading_source": "B", "grading_intelligence": "2", "grading_handling": "1"},
      "content": b"png"}),
]  # fmt: skip


@pytest.mark.parametrize(("method", "path", "body"), BOARD_ROUTES)
def test_every_board_route_refuses_a_non_member_as_a_missing_case(
    world: SimpleNamespace, method: str, path: str, body: Any
) -> None:
    """Carol is a member of B, which reads the same source; to K's routes she is a stranger, and
    each answers her exactly as for a case that does not exist (one refusal, ADR-099 decision 5)."""
    board, drawn, _ = _drawn_in_k(world)
    item = next(iter(world.items.items))
    filled = path.format(board=board, item=item, node=drawn)

    def ask(case: str) -> Any:
        kwargs: dict[str, Any] = {}
        if isinstance(body, dict) and "params" in body:
            kwargs = dict(body)  # an upload: its query and its bytes, as the Glass sends them
        elif body is not None:
            kwargs = {"json": body}
        return getattr(_as("carol"), method)(
            f"/v1/investigations/{case}/{filled}", **kwargs
        )

    stranger, missing = ask(K), ask("no-such-case")
    assert stranger.status_code == missing.status_code == 404, (
        stranger.text,
        missing.text,
    )
    assert stranger.json() == missing.json()


# --- decision 4: attributed, graded, sourced, in the layer ------------------------------------


def test_a_drawn_item_is_attributed_graded_and_in_the_layer(
    world: SimpleNamespace,
) -> None:
    board = _board()
    made = _item(board)
    drawn = world.graph.node(made["element_id"])
    layer = await_layer(world)
    assert drawn.datasets == [layer] and "src" not in drawn.datasets
    assertion = drawn.provenance.drawn
    assert assertion is not None
    assert assertion.provenance_class == "analyst_drawn"
    assert (assertion.asserted_by, assertion.board_id, assertion.case_id) == (
        "alice",
        board,
        K,
    )
    assert assertion.item_id == made["item_id"]
    assert (
        assertion.grading.source == "B"
        and assertion.source_note == "Wing officer report, 4 Nov"
    )
    assert drawn.handling.classification == "OFFICIAL"
    assert (
        drawn.provenance.state == "asserted"
    )  # asserted by its author, not inferred (rule 5)
    audit = [r for r in world.audit.records if r["action"] == "draw_item"]
    assert audit and audit[0]["resolved_query"]["item_id"] == made["item_id"]


def test_the_layer_check_fails_with_the_writer_aimed_at_the_source(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: the plant is `Boards.into`, the one place a drawing's dataset is chosen."""
    real = Boards.into

    async def into_the_source(self: Boards, case_id: str) -> Any:
        held = await real(self, case_id)
        return boards_module.Into(
            "src", held.ceiling, held.watched, drawn_dataset=False
        )

    monkeypatch.setattr(Boards, "into", into_the_source)
    made = _item(_board())
    assert world.graph.node(made["element_id"]).datasets == ["src"]


# --- Amendment 2 decision 3: the ceiling ------------------------------------------------------


def _nothing_written(world: SimpleNamespace, before: int) -> None:
    assert len(world.graph.node_writes) + len(world.graph.edge_writes) == before
    assert not [i for i in world.items.items.values()]
    assert not world.items.watches
    # Not even the case's layer: the ceiling is judged before the layer could be made.
    assert not [
        d for d in world.datasets.datasets.values() if d.kind == "analyst_layer"
    ]


def test_an_item_above_the_ceiling_is_refused_in_words(world: SimpleNamespace) -> None:
    board = _board()
    before = len(world.graph.node_writes) + len(world.graph.edge_writes)
    answer = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Person", "label": "x", "marking": "SECRET", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert answer.status_code == 409, answer.text
    assert answer.json()["error"] == "above_the_ceiling"
    assert "OFFICIAL-SENSITIVE" in answer.json()["detail"]
    _nothing_written(world, before)


def test_an_item_above_the_drawers_clearance_is_refused_too(
    world: SimpleNamespace,
) -> None:
    board = _board("bob")
    answer = _as("bob").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Person", "label": "x", "marking": "OFFICIAL-SENSITIVE", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert (
        answer.status_code == 409 and answer.json()["error"] == "above_your_clearance"
    )


def test_the_ceiling_check_fails_with_the_ceiling_bypassed(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: the plant is `Boards.ceiling`, the case's ceiling as every drawing reads it, set to
    the deployment's highest."""

    async def no_ceiling(self: Boards, case_id: str) -> str:
        return "SECRET"

    board = _board()
    drawn = _item(board)
    monkeypatch.setattr(Boards, "ceiling", no_ceiling)
    answer = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Person", "label": "x", "marking": "SECRET", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert answer.status_code == 201
    # The edit, the upload and the choice read the same ceiling: each goes through with it gone.
    assert _edit_to_secret(drawn["item_id"]).status_code == 200
    assert _upload_secret(board, drawn["element_id"]).status_code == 201
    assert _choose_secret(board, drawn["element_id"]).status_code == 201


def _edit_to_secret(item: str) -> Any:
    return _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}",
                              json={"marking": "SECRET"})  # fmt: skip


def _upload_secret(board: str, node_id: str) -> Any:
    return _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{node_id}/picture",
        params={"name": "x.png", "marking": "SECRET", "source_note": "n"}, content=b"png",
    )  # fmt: skip


def _choose_secret(board: str, node_id: str) -> Any:
    return _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/nodes/{node_id}/picture",
        json={"document_id": "img-1", "marking": "SECRET"},
    )


def test_an_edit_an_upload_and_a_choice_above_the_ceiling_are_refused_in_words(
    world: SimpleNamespace,
) -> None:
    board = _board()
    drawn = _item(board)
    files = dict(world.media.files)
    for answer in (
        _edit_to_secret(drawn["item_id"]),
        _upload_secret(board, drawn["element_id"]),
        _choose_secret(board, drawn["element_id"]),
    ):
        assert answer.status_code == 409, answer.text
        assert answer.json()["error"] == "above_the_ceiling"
        assert "OFFICIAL-SENSITIVE" in answer.json()["detail"]
    assert world.graph.node(drawn["element_id"]).handling.classification == "OFFICIAL"
    assert world.media.files == files
    assert not [e for e in world.graph.edges() if e.type == "DEPICTS"]


# --- Amendment 2 decision 5, Amendment 3 decision 1: a drawing with no case --------------------


def _start_drawing() -> dict[str, Any]:
    answer = _as("alice").post(
        "/v1/drawings",
        json={"name": "Night visits", "highest_marking": "OFFICIAL-SENSITIVE"},
    )
    assert answer.status_code == 201, answer.text
    return dict(answer.json())


def test_a_drawing_with_no_case_makes_its_dataset_case_and_board(
    world: SimpleNamespace,
) -> None:
    made = _start_drawing()
    dataset = world.datasets.datasets[made["dataset_id"]]
    assert dataset.kind == DRAWN and dataset.name == "Night visits"
    home = made["investigation_id"]
    assert world.cases.grants[home] == {"alice": AccessLevel.AUTHOR}
    assert made["board"]["case_id"] == home
    item = _item(made["board"]["id"], case=home)
    drawn = world.graph.node(item["element_id"])
    # Written to the drawn dataset and to no layer: the home case's own layer (made with it, for
    # what is marked by hand) holds nothing drawn.
    assert drawn.datasets == [made["dataset_id"]]
    assert await_layer(world, home) not in drawn.datasets
    # Its ceiling is the drawn dataset's own.
    refused = _as("alice").post(
        f"/v1/investigations/{home}/boards/{made['board']['id']}/items",
        json={"type": "Person", "label": "x", "marking": "SECRET", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert refused.status_code == 409 and refused.json()["error"] == "above_the_ceiling"


def test_the_drawn_dataset_check_fails_with_the_writer_aimed_at_a_layer(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def always_a_layer(self: Boards, case_id: str) -> Any:
        layer = (await boards_module.analyst_writes_into())[0]
        return boards_module.Into(layer, "SECRET", None, drawn_dataset=False)

    made = _start_drawing()
    monkeypatch.setattr(Boards, "into", always_a_layer)
    item = _item(made["board"]["id"], case=made["investigation_id"])
    assert world.graph.node(item["element_id"]).datasets != [made["dataset_id"]]


# --- Amendment 2 decision 8: watches ----------------------------------------------------------


def _watches(who: str) -> list[dict[str, Any]]:
    answer = _as(who).get(f"/v1/investigations/{K}/drawn-watches")
    assert answer.status_code == 200, answer.text
    return list(answer.json())


def test_drawing_sets_a_watch_and_withdrawing_ends_it(world: SimpleNamespace) -> None:
    board = _board()
    made = _item(board)
    (watch,) = _watches("alice")
    assert (watch["item_id"], watch["owner"], watch["kind"]) == (
        made["item_id"],
        "alice",
        "drawn_watch",
    )
    assert watch["dataset_id"] == "src"  # on the case's dataset
    withdrawn = _as("alice").post(
        f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw"
    )
    assert withdrawn.status_code == 200 and withdrawn.json()["watches_ended"] == 1
    assert _watches("alice") == []


def test_a_watch_on_an_item_the_reader_may_not_see_is_withheld_whole(
    world: SimpleNamespace,
) -> None:
    board = _board()
    _item(board, marking="OFFICIAL")
    sensitive = _item(board, marking="OFFICIAL-SENSITIVE")
    assert len(_watches("alice")) == 2
    bobs = _watches("bob")
    assert len(bobs) == 1 and sensitive["item_id"] not in str(bobs)


def test_the_withheld_check_fails_with_every_watch_listed(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def every_watch(self: Boards, case_id: str, principal: Principal) -> Any:
        return await self.items.active_watches(case_id)

    monkeypatch.setattr(Boards, "watches", every_watch)
    board = _board()
    _item(board, marking="OFFICIAL")
    _item(board, marking="OFFICIAL-SENSITIVE")
    assert len(_watches("bob")) == 2


# --- decision 6, rule 6: matching ---------------------------------------------------------------


def _drawn_mercer(world: SimpleNamespace) -> tuple[str, str]:
    board = _board(start="selection", node_ids=["p-loaded"])
    made = _item(board, label="Mercer", properties={"family_name": "Mercer"})
    return board, made["element_id"]


def test_same_as_links_any_two_items_on_the_board_submitted_and_merging_nothing(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """FC8 part 2 (R94; the conductor's answers, 15:27 and 22:21): *Same as…* moved to the board from the graph. Any two items on
    the board, drawn or placed there, are linked as the same by one `SAME_AS` in the layer, submitted data *Added* by its drawer
    (rule 6: neither item changes). Red: the board had no such route."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    monkeypatch.setattr(app.state, "submissions", InMemorySubmissionStore(), raising=False)
    board, drawn = _drawn_mercer(world)
    other = _item(board, label="Tall again", properties={"family_name": "Tall"})["element_id"]
    before = world.graph.node("p-loaded")
    for a, b in ((drawn, "p-loaded"), (drawn, other)):
        made = _as("alice").post(f"/v1/investigations/{K}/boards/{board}/same-as", json={"a": a, "b": b})
        assert made.status_code == 201, made.text
    same = sorted((e.source, e.target) for e in world.graph.edges() if e.type == SAME_AS)
    assert same == sorted([(drawn, "p-loaded"), (drawn, other)])
    assert all(e.properties["score"] == 1.0 for e in world.graph.edges() if e.type == SAME_AS)
    assert world.graph.node("p-loaded") == before
    held = [s for s in app.state.submissions.items.values() if s.case_id == K and s.added_by == "alice"]
    assert len(held) == 4 and all(s.state == "added" for s in held)  # the two drawn items and the two links


def test_same_as_refuses_what_is_not_on_the_board_one_item_twice_and_whom_drawing_refuses(world: SimpleNamespace) -> None:
    """*Same as…* refuses as drawing does: an item not on this board (as a missing one, rule 3), the same item twice, another
    member on a shared board (the board's creator alone), and a reader without the right to submit data."""
    board, drawn = _drawn_mercer(world)
    url = f"/v1/investigations/{K}/boards/{board}/same-as"
    # An item that would pass every other check, drawn on another of her boards: off this one, so a missing one.
    elsewhere = _item(_board(), label="Elsewhere", properties={"family_name": "Else"})["element_id"]
    off_board = _as("alice").post(url, json={"a": drawn, "b": elsewhere})
    assert off_board.status_code == 404, off_board.text
    twice = _as("alice").post(url, json={"a": drawn, "b": drawn})
    assert twice.status_code == 422, twice.text
    _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share")
    other = _as("bob").post(url, json={"a": drawn, "b": "p-loaded"})
    assert other.status_code == 403 and other.json()["error"] == "not_the_boards_creator", other.text
    viewer = _as("rita").post(url, json={"a": drawn, "b": "p-loaded"})
    assert (viewer.status_code, viewer.json()["detail"]) == (403, {"error": "right_required", "right": "submit_data"})
    assert not [e for e in world.graph.edges() if e.type == SAME_AS]


def test_same_writes_one_link_and_merges_nothing(world: SimpleNamespace) -> None:
    board, drawn = _drawn_mercer(world)
    before = world.graph.node("p-loaded")
    suggested = (
        _as("alice").get(f"/v1/investigations/{K}/boards/{board}/matches").json()
    )
    (pair,) = suggested["suggestions"]
    assert (pair["drawn"], pair["loaded"]["id"], pair["state"]) == (
        drawn,
        "p-loaded",
        "inferred",
    )
    # A suggestion acts on nothing by itself (rule 5).
    assert not [e for e in world.graph.edges() if e.type == SAME_AS]
    decided = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/matches",
        json={"drawn": drawn, "loaded": "p-loaded", "same": True},
    )
    assert decided.status_code == 201, decided.text
    (same,) = [e for e in world.graph.edges() if e.type == SAME_AS]
    assert (same.source, same.target, same.properties["score"]) == (
        drawn,
        "p-loaded",
        1.0,
    )
    assert same.datasets == [await_layer(world)]
    # Two nodes still, the loaded one exactly as it was.
    assert world.graph.node("p-loaded") == before
    assert world.graph.node(drawn).id == drawn
    # Decided: no longer suggested.
    again = _as("alice").get(f"/v1/investigations/{K}/boards/{board}/matches").json()
    assert again["suggestions"] == []


def await_layer(world: SimpleNamespace, case: str = K) -> str:
    (layer,) = [d.id for d in world.datasets.datasets.values() if d.kind == "analyst_layer"
                and d.layer_of == case]  # fmt: skip
    return layer


def test_the_merge_check_fails_with_the_writer_merging(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 15: the plant is `match_writes`, the one place a decision's writes are made: it
    writes the drawn node under the loaded node's id, a merge in storage."""
    real = boards_module.match_writes

    def merging(drawn: Node, loaded: Node, **kwargs: Any) -> Any:
        _nodes, edges = real(drawn, loaded, **kwargs)
        merged = NodeWrite(
            id=loaded.id, type=drawn.type, properties=drawn.properties,
            provenance=drawn.provenance, handling=drawn.handling, created_by="alice",
            created_at=datetime.now(UTC), datasets=drawn.datasets,
        )  # fmt: skip
        return [merged], edges

    monkeypatch.setattr(boards_module, "match_writes", merging)
    board, drawn = _drawn_mercer(world)
    before = world.graph.node("p-loaded")
    _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/matches",
        json={"drawn": drawn, "loaded": "p-loaded", "same": True},
    )
    assert world.graph.node("p-loaded") != before


# --- decision 7: pictures ---------------------------------------------------------------------


def test_a_pictures_document_and_link_are_in_the_layer_with_its_marking(
    world: SimpleNamespace,
) -> None:
    board = _board()
    _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share")
    drawn = _item(board)["element_id"]
    uploaded = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
        params={
            "name": "tall.png",
            "marking": "OFFICIAL-SENSITIVE",
            "source_note": "Gate camera",
        },
        content=b"\x89PNG drawn",
    )
    assert uploaded.status_code == 201, uploaded.text
    layer = await_layer(world)
    (depicts,) = [e for e in world.graph.edges() if e.type == "DEPICTS"]
    document = world.graph.node(depicts.source)
    assert depicts.datasets == [layer] and document.datasets == [layer]
    assert depicts.handling.classification == "OFFICIAL-SENSITIVE"
    pictures = (
        _as("alice").get(f"/v1/investigations/{K}/boards/{board}/pictures").json()
    )
    assert pictures == {"pictures": {drawn: document.id}}
    file = _as("alice").get(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture"
    )
    assert file.status_code == 200 and file.content == b"\x89PNG drawn"
    # Bob, at OFFICIAL, sees the drawn item and no picture.
    assert _as("bob").get(f"/v1/investigations/{K}/boards/{board}/pictures").json() == {
        "pictures": {}
    }
    hidden = _as("bob").get(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture"
    )
    assert hidden.status_code == 404


def test_a_picture_the_case_holds_is_linked_in_the_layer_and_stays_in_its_dataset(
    world: SimpleNamespace,
) -> None:
    board = _board()
    drawn = _item(board)["element_id"]
    chosen = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
        json={"document_id": "img-1", "marking": "OFFICIAL"},
    )
    assert chosen.status_code == 201, chosen.text
    (depicts,) = [e for e in world.graph.edges() if e.type == "DEPICTS"]
    assert depicts.datasets == [await_layer(world)]
    assert world.graph.node("img-1").datasets == ["src"]


# --- decision 5: the author's own, withdrawal ---------------------------------------------------


def test_only_the_author_edits_or_withdraws_and_never_lowers_a_marking(
    world: SimpleNamespace,
) -> None:
    board = _board()
    made = _item(board, marking="OFFICIAL-SENSITIVE")
    _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share")
    item = made["item_id"]
    # Bob is an Editor of K, at OFFICIAL: the item is not one he may see, so it is not found.
    assert _as("bob").patch(f"/v1/investigations/{K}/board-items/{item}",
                            json={"label": "y"}).status_code == 404  # fmt: skip
    mine = _item(_board("bob"), "bob")
    refused = _as("alice").post(
        f"/v1/investigations/{K}/board-items/{mine['item_id']}/withdraw"
    )
    assert refused.status_code == 403 and refused.json()["error"] == "not_your_item"
    lowered = _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}",
                                 json={"marking": "OFFICIAL"})  # fmt: skip
    assert (
        lowered.status_code == 409
        and lowered.json()["error"] == "marking_never_lowered"
    )
    edited = _as("alice").patch(
        f"/v1/investigations/{K}/board-items/{item}",
        json={"label": "Tall man", "grading": {**GRADE, "source": "A"}},
    )
    assert edited.status_code == 200, edited.text
    drawn = world.graph.node(made["element_id"]).provenance.drawn
    assert (
        drawn is not None and drawn.label == "Tall man" and drawn.grading.source == "A"
    )


def test_withdrawing_a_node_takes_its_links_and_keeps_everything_in_the_store(
    world: SimpleNamespace,
) -> None:
    board, drawn, link = _drawn_in_k(world)
    (item,) = [i.item_id for i in world.items.items.values() if i.element_id == drawn]
    answer = _as("alice").post(f"/v1/investigations/{K}/board-items/{item}/withdraw")
    assert answer.status_code == 200, answer.text
    assert answer.json()["nodes"] == [drawn] and answer.json()["links"] == [link]
    opened = _as("alice").get(f"/v1/investigations/{K}/boards/{board}").json()
    assert drawn not in opened["drawn"] and link not in opened["drawn"]
    # Kept, reverted, never deleted; the loaded end untouched.
    assert world.graph.node(drawn).audit.reverted
    assert world.graph.node(drawn).audit.withdrawn_by_load == f"board-withdrawal:{item}"
    assert not world.graph.node("p-loaded").audit.reverted


def test_deleting_a_board_leaves_what_was_drawn(world: SimpleNamespace) -> None:
    board = _board()
    drawn = _item(board)["element_id"]
    assert (
        _as("alice").delete(f"/v1/investigations/{K}/boards/{board}").status_code == 204
    )
    assert not world.graph.node(drawn).audit.reverted
    assert len(_watches("alice")) == 1


# --- who draws ------------------------------------------------------------------------------


def test_only_the_boards_creator_draws(world: SimpleNamespace) -> None:
    board = _board()
    _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share")
    opened = _as("bob").get(f"/v1/investigations/{K}/boards/{board}")
    assert opened.status_code == 200 and opened.json()["may_draw"] is False
    answer = _as("bob").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Person", "label": "x", "marking": "OFFICIAL", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert (
        answer.status_code == 403 and answer.json()["error"] == "not_the_boards_creator"
    )


def test_a_private_board_is_invisible_to_another_member(world: SimpleNamespace) -> None:
    board = _board()
    assert _as("bob").get(f"/v1/investigations/{K}/boards").json() == []
    assert _as("bob").get(f"/v1/investigations/{K}/boards/{board}").status_code == 404
    # And a board is not a view: the views list does not show it.
    assert _as("alice").get(f"/v1/investigations/{K}/views").json() == []


def test_drawing_needs_the_right_and_a_reports_viewer_only_reads(
    world: SimpleNamespace,
) -> None:
    """R100 (ADR-112 Amendment 10): a Reports viewer, a Viewer of the case by R90, neither reads its
    boards, even one shared with the case, nor draws: each is refused for the right."""
    board = _board()
    _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share")
    answer = _as("rita").post(f"/v1/investigations/{K}/boards", json={"name": "x"})
    assert answer.status_code == 403
    for read in (f"/v1/investigations/{K}/boards", f"/v1/investigations/{K}/boards/{board}"):
        refused = _as("rita").get(read)
        assert (refused.status_code, refused.json()["detail"]) == (
            403, {"error": "right_required", "right": "investigate"}
        )  # fmt: skip


def test_a_type_outside_the_model_and_a_link_off_the_board_are_refused(
    world: SimpleNamespace,
) -> None:
    board = _board()
    answer = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Alert", "label": "x", "marking": "OFFICIAL", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert answer.status_code == 422 and answer.json()["error"] == "not_in_the_model"
    drawn = _item(board)["element_id"]
    off = _link(board, drawn, "p-loaded")  # Mercer is not on this blank board
    assert off.status_code == 422 and off.json()["error"] == "ends_not_on_the_board"


def test_moving_keeps_the_boards_layout_for_items_on_it(world: SimpleNamespace) -> None:
    board = _board(start="selection", node_ids=["p-loaded", "p-secret"])
    drawn = _item(board)["element_id"]
    moved = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/layout",
        json={"positions": {drawn: {"x": 0.7, "y": 0.1}, "p-loaded": {"x": 0.5, "y": 0.5},
                            "not-on-it": {"x": 0, "y": 0}}},
    )  # fmt: skip
    assert moved.status_code == 204, moved.text
    layout = _as("alice").get(f"/v1/investigations/{K}/boards/{board}").json()["layout"]
    assert layout[drawn] == {"x": 0.7, "y": 0.1} and "not-on-it" not in layout


# --- the layout write the pages' Arrange sends (0.7.5 FE3; the FE3 review's M1) -----------------


def _held_layout(world: SimpleNamespace, board: str) -> dict[str, Any]:
    held = next(v for v in world.views.views.values() if v.id == board)
    return {k: v.model_dump() for k, v in held.layout.items()}


def test_a_members_move_on_another_persons_shared_board_is_refused_and_changes_nothing(
    world: SimpleNamespace,
) -> None:
    """Only the board's creator moves its items (`own_board`): Bob, a member who may open Alice's
    shared board, is refused, and the layout is as it was."""
    board = _board(start="selection", node_ids=["p-loaded"])
    assert _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share").status_code == 200
    placed = _as("alice").put(f"/v1/investigations/{K}/boards/{board}/layout",
                               json={"positions": {"p-loaded": {"x": 0.2, "y": 0.3}}})  # fmt: skip
    assert placed.status_code == 204
    before = _held_layout(world, board)
    answer = _as("bob").put(f"/v1/investigations/{K}/boards/{board}/layout",
                            json={"positions": {"p-loaded": {"x": 0.9, "y": 0.9}}})  # fmt: skip
    assert answer.status_code == 403 and answer.json()["error"] == "not_the_boards_creator"
    assert _held_layout(world, board) == before == {"p-loaded": {"x": 0.2, "y": 0.3}}


def test_a_place_for_an_item_the_mover_cannot_see_is_not_kept_and_the_answer_says_nothing(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A board's creator whose clearance no longer reaches an item on it (here, `p-secret`) sends a
    place for it, as a whole-board Arrange would: it is not kept, and the answer is the same 204 as
    for a move of what they can see alone (rules 3 and 4: nothing tells them it is there)."""
    board = _board(start="selection", node_ids=["p-loaded", "p-secret"])
    lowered = PEOPLE["alice"].model_copy(update={"clearance": "OFFICIAL"})
    monkeypatch.setitem(PEOPLE, "alice", lowered)
    one = {"positions": {"p-loaded": {"x": 0.4, "y": 0.4}}}
    seen_only = _as("alice").put(f"/v1/investigations/{K}/boards/{board}/layout", json=one)
    both = _as("alice").put(f"/v1/investigations/{K}/boards/{board}/layout",
                            json={"positions": {"p-loaded": {"x": 0.5, "y": 0.5},
                                                "p-secret": {"x": 0.6, "y": 0.6}}})  # fmt: skip
    assert both.status_code == seen_only.status_code == 204
    assert both.content == seen_only.content == b""
    held = _held_layout(world, board)
    assert held == {"p-loaded": {"x": 0.5, "y": 0.5}} and "p-secret" not in held


# --- the lane review's round 1 ------------------------------------------------------------------


def _drawn_link(world: SimpleNamespace) -> tuple[str, str, str]:
    board = _board(start="selection", node_ids=["p-loaded"])
    drawn = _item(board)["element_id"]
    made = _link(board, drawn, "p-loaded").json()
    return board, made["item_id"], made["element_id"]



# --- FC9 (R94 (2)): Add to the board, from a right-click on the graph or the map ---------------


def _place(board: str, who: str = "alice", **body: Any) -> Any:
    return _as(who).post(f"/v1/investigations/{K}/boards/{board}/references", json=body)


def _placed(board: str, who: str = "alice") -> list[str]:
    return [n["id"] for n in _as(who).get(f"/v1/investigations/{K}/boards/{board}").json()["nodes"]]


def test_an_item_on_the_graph_is_added_to_the_board_as_a_reference(world: SimpleNamespace) -> None:
    """R94 (2): *Add to the board* places an existing item on one of the person's own boards as a live reference: the item is
    untouched (rule 6), the board shows it, and placing it again adds nothing. Red: the board had no such route."""
    board = _board()
    writes = len(world.graph.node_writes) + len(world.graph.edge_writes)
    placed = _place(board, node_id="p-loaded")
    assert placed.status_code == 200, placed.text
    assert placed.json() == {"added": ["p-loaded"]}
    assert "p-loaded" in _placed(board)
    again = _place(board, node_id="p-loaded")
    assert (again.status_code, again.json()) == (200, {"added": []})
    assert _placed(board).count("p-loaded") == 1
    assert len(world.graph.node_writes) + len(world.graph.edge_writes) == writes
    (audited,) = [r for r in world.audit.records if r["action"] == "place_on_board"]
    assert audited["resolved_query"] == {"board_id": board, "node_ids": ["p-loaded"]}


def test_a_link_on_the_graph_is_added_to_the_board_by_its_two_ends(world: SimpleNamespace) -> None:
    """A relationship right-clicked: both its ends placed, so the board draws the link between them."""
    _, _, link = _drawn_link(world)
    (drawn_end,) = [e.source for e in world.graph.edge_writes if e.id == link]
    board = _board(name="Second board")
    placed = _place(board, edge_id=link)
    assert placed.status_code == 200, placed.text
    assert sorted(placed.json()["added"]) == sorted([drawn_end, "p-loaded"])
    opened = _as("alice").get(f"/v1/investigations/{K}/boards/{board}").json()
    assert link in [e["id"] for e in opened["edges"]]


def test_what_the_reader_cannot_see_is_placed_as_a_missing_one(world: SimpleNamespace) -> None:
    """Rule 3: an item above the reader, a link they may not see, and one that does not exist answer alike, byte for byte, and
    nothing is placed or audited. Red with the route reading unscoped."""
    _, _, link = _drawn_link(world)
    hidden_on = _board(start="selection", node_ids=["p-loaded"])
    secret_link = _link(hidden_on, _item(hidden_on)["element_id"], "p-loaded", marking="OFFICIAL-SENSITIVE")
    board = _board("bob")
    answers = [
        _place(board, "bob", node_id="p-secret"),
        _place(board, "bob", node_id="no-such-item"),
        _place(board, "bob", edge_id=secret_link.json().get("element_id", "x")),
        _place(board, "bob", edge_id="no-such-link"),
    ]
    assert secret_link.status_code == 201, secret_link.text
    assert [a.status_code for a in answers] == [404, 404, 404, 404]
    assert len({a.content for a in answers}) == 1, [a.content for a in answers]
    assert _placed(board, "bob") == []
    assert not [r for r in world.audit.records if r["action"] == "place_on_board"]
    assert link  # the visible link exists; only the hidden one is refused


def test_only_the_boards_creator_places_and_only_one_thing_at_a_time(world: SimpleNamespace) -> None:
    """Another person's board is the board's own refusal, as for drawing; a Viewer is refused by the board's rights; the body
    names exactly one item or one link."""
    board = _board()
    assert _place(board, "bob", node_id="p-loaded").status_code == 404
    assert _place(board, "rita", node_id="p-loaded").status_code == 403
    for body in ({}, {"node_id": "p-loaded", "edge_id": "e"}, {"node_id": "p-loaded", "extra": 1}):
        refused = _place(board, **body)
        assert refused.status_code == 422, (body, refused.text)
    assert _placed(board) == []


# --- FC9 (R94 (2); C-0525 as revised): Attach evidence to an item on the graph or the map --------


def _evidence(board: str, who: str = "alice", content: bytes = b"photo", **over: Any) -> Any:
    params = {"node": "p-loaded", "name": "Cell door.png", "marking": "OFFICIAL", "shows": "The cell door forced",
              "grading_source": "B", "grading_intelligence": "2", "grading_handling": "1", **over}
    return _as(who).post(f"/v1/investigations/{K}/boards/{board}/evidence", params=params, content=content)


def _no_evidence_written(world: SimpleNamespace, store: Any, writes: int, media: int) -> None:
    assert len(world.graph.node_writes) + len(world.graph.edge_writes) == writes
    assert len(world.media.files) == media
    assert [s for s in store.items.values() if s.case_id == K] == []
    assert not [r for r in world.audit.records if r["action"] == "attach_evidence"]


def test_evidence_attached_to_an_item_is_a_drawn_document_mentioning_it_both_submitted(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R94 (2) and C-0525 (revised to `MENTIONED_IN`): *Attach evidence* on an existing item draws the file as a Document into the
    case's layer, at the drawer's marking, and links the item to it by `MENTIONED_IN`; both are board items, so both are submitted
    data *Added* by the drawer; the item is placed on the board as a reference, and is itself untouched (rule 6). Red: no route."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    board = _board()
    before = world.graph.node("p-loaded")
    made = _evidence(board)
    assert made.status_code == 201, made.text
    body = made.json()
    (document,) = [n for n in world.graph.node_writes if n.id == body["document_id"]]
    assert document.type == "Document" and document.handling.classification == "OFFICIAL"
    assert (document.properties["title"], document.properties["media_kind"]) == ("Cell door.png", "image")
    assert document.provenance.drawn is not None and document.provenance.drawn.source_note == "The cell door forced"
    assert world.media.files[document.properties["object_ref"]] == b"photo"
    (link,) = [e for e in world.graph.edge_writes if e.id == body["edge_id"]]
    assert (link.type, link.source, link.target) == ("MENTIONED_IN", "p-loaded", body["document_id"])
    assert link.handling.classification == "OFFICIAL" and link.provenance.drawn is not None
    added = sorted((s.item_id, s.kind, s.state, s.added_by) for s in store.items.values() if s.case_id == K)
    assert added == sorted([(body["document_item_id"], "element", "added", "alice"), (body["link_item_id"], "element", "added", "alice")])
    assert "p-loaded" in _placed(board)
    assert world.graph.node("p-loaded") == before
    (audited,) = [r for r in world.audit.records if r["action"] == "attach_evidence"]
    assert audited["resolved_query"]["node_id"] == "p-loaded" and audited["resolved_query"]["classification"] == "OFFICIAL"


@pytest.mark.parametrize(
    ("over", "content", "status", "error"),
    [
        ({"name": "notes.pdf"}, b"%PDF", 415, None),
        ({"grading_source": "Z"}, b"photo", 422, "grading_scheme"),
        ({"shows": "   "}, b"photo", 422, "no_shows"),
        ({"marking": "SECRET"}, b"photo", 409, "above_the_ceiling"),
    ],
)
def test_evidence_refused_writes_nothing(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, over: dict[str, str], content: bytes, status: int, error: str | None
) -> None:
    """Each refusal for its own reason, before the file is kept or anything is written or audited, in the order spec 03's evidence
    row gives: a file the case's uploads do not take, a grade outside the deployment's scheme, nothing said of what it shows, a
    marking above the case's ceiling (rule 3: the Document takes the drawer's marking, checked as any drawn item is)."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    board = _board()
    writes, media = len(world.graph.node_writes) + len(world.graph.edge_writes), len(world.media.files)
    refused = _evidence(board, content=content, **over)
    assert refused.status_code == status, refused.text
    if error is not None:
        assert refused.json()["error"] == error, refused.text
    _no_evidence_written(world, store, writes, media)


def test_evidence_on_an_item_the_reader_cannot_see_is_a_missing_one(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rule 3: an item above the reader and one that does not exist answer alike, byte for byte, with nothing kept."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    board = _board("bob")
    writes, media = len(world.graph.node_writes) + len(world.graph.edge_writes), len(world.media.files)
    hidden, missing = _evidence(board, "bob", node="p-secret"), _evidence(board, "bob", node="no-such-item")
    assert (hidden.status_code, hidden.content) == (missing.status_code, missing.content) == (404, missing.content)
    _no_evidence_written(world, store, writes, media)
    assert _placed(board, "bob") == []


# --- FC5 (R96; C-0853): a direct link submitted from an analysis, the analysis as its source --------


def _path_world(world: SimpleNamespace) -> dict[str, Any]:
    """A path found by *How are these two connected?*: Mercer to Far through a middle step marked OFFICIAL-SENSITIVE, which Bob
    (OFFICIAL) may not see; Alice may. Two loaded links, each OFFICIAL."""
    mid = _loaded("p-mid", "OFFICIAL-SENSITIVE", family_name="Middle")
    far = _loaded("p-far", family_name="Far")
    for n in (mid, far):
        world.graph._graph_nodes[n.id] = n
    for edge_id, a, b in (("e-1", "p-loaded", "p-mid"), ("e-2", "p-mid", "p-far")):
        world.graph._graph_edges.append(
            edge(edge_id, a, b).model_copy(update={"type": "ASSOCIATE_OF", "datasets": ["src"]})
        )
    return {"nodes": ["p-loaded", "p-mid", "p-far"], "edges": ["e-1", "e-2"]}


def _analysis_link(board: str, path: dict[str, Any], who: str = "alice", **over: Any) -> Any:
    body = {"source": "p-loaded", "target": "p-far", "type": "ASSOCIATE_OF", "marking": "OFFICIAL-SENSITIVE", "grading": GRADE,
            "path": path, **over}
    return _as(who).post(f"/v1/investigations/{K}/boards/{board}/analysis-links", json=body)


def test_a_direct_link_from_an_analysis_is_drawn_on_the_board_with_the_analysis_as_its_source(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R96 and C-0853: the link a person believes from a path found goes on their board between its two ends, placed there; its
    handling is the strictest of the ends and every step of the path; its source is the analysis, said in words in its drawn note;
    the path's ids are in the audit; it is submitted data, Added. Red: no such route."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    path = _path_world(world)
    board = _board()
    made = _analysis_link(board, path)
    assert made.status_code == 201, made.text
    (written,) = [e for e in world.graph.edge_writes if e.source == "p-loaded" and e.target == "p-far"]
    assert written.type.startswith("ASSOCIATE_OF")
    assert written.handling.classification == "OFFICIAL-SENSITIVE"
    note = written.provenance.drawn.source_note
    assert note.startswith('From the analysis "How are these two connected?"'), note
    assert "Mercer → Middle → Far" in note
    assert {"p-loaded", "p-far"} <= set(_placed(board))
    (row,) = [x for x in store.items.values() if x.case_id == K]
    assert (row.kind, row.state, row.added_by) == ("element", "added", "alice")
    # The row rests on the link and its two ends (B3's `_register`): the link's own handling is the strictest of them.
    held = [h.classification for h in store.handlings[row.item_id]]
    assert held[0] == "OFFICIAL-SENSITIVE" and set(held) <= {"OFFICIAL", "OFFICIAL-SENSITIVE"}
    (audited,) = [r for r in world.audit.records if r["action"] == "analysis_link"]
    assert audited["resolved_query"]["path"] == path


def test_the_marking_the_analyst_chooses_is_at_least_the_paths_and_may_be_raised(world: SimpleNamespace) -> None:
    """C-0853 Q3: the computed marking is a floor; below it is refused in words and nothing is written; above it is kept."""
    path = _path_world(world)
    board = _board()
    before = len(world.graph.edge_writes)
    low = _analysis_link(board, path, marking="OFFICIAL")
    assert (low.status_code, low.json().get("error")) == (422, "below_the_path"), low.text
    assert "OFFICIAL-SENSITIVE" in low.json()["detail"]
    assert len(world.graph.edge_writes) == before


@pytest.mark.parametrize(
    ("over", "error"),
    [
        ({"path": {"nodes": ["p-loaded", "p-mid", "p-far"], "edges": ["e-2", "e-1"]}}, "not_a_path"),
        ({"type": "MEMBER_OF"}, "wrong_ends"),
        ({"type": "NO_SUCH_KIND"}, "not_in_the_model"),
    ],
)
def test_a_path_that_does_not_join_the_two_or_a_kind_the_model_does_not_offer_writes_nothing(
    world: SimpleNamespace, over: dict[str, Any], error: str
) -> None:
    """The server never trusts the path the page sends: each edge is read as the submitter and must join its two steps, in order;
    the kind is one the case offers between the ends' types. Each refused in its own words, with nothing written."""
    path = _path_world(world)
    board = _board()
    before = len(world.graph.edge_writes)
    given = dict(over)
    refused = _analysis_link(board, given.pop("path", path), **given)
    assert refused.status_code == 422, refused.text
    assert refused.json()["error"] == error
    assert len(world.graph.edge_writes) == before


def test_a_step_the_submitter_cannot_see_is_the_boards_one_404(world: SimpleNamespace) -> None:
    """Rule 3 (C-0853 Q2): a path through a step the submitter may not see answers byte for byte as a path through one that does
    not exist, and nothing is written or placed."""
    path = _path_world(world)
    board = _board("bob")
    before = len(world.graph.edge_writes)
    hidden = _analysis_link(board, path, who="bob", marking="OFFICIAL")
    made_up = _analysis_link(board, {"nodes": ["p-loaded", "p-nobody", "p-far"], "edges": ["e-1", "e-2"]}, who="bob", marking="OFFICIAL")
    assert (hidden.status_code, hidden.content) == (made_up.status_code, made_up.content) == (404, made_up.content)
    # A link of the path the submitter may not see, between two items they may: the same 404.
    world.graph._graph_edges.append(
        edge("e-hidden", "p-loaded", "p-far", "OFFICIAL-SENSITIVE").model_copy(update={"type": "ASSOCIATE_OF", "datasets": ["src"]})
    )
    hidden_link = _analysis_link(board, {"nodes": ["p-loaded", "p-far"], "edges": ["e-hidden"]}, who="bob", marking="OFFICIAL")
    made_up_link = _analysis_link(board, {"nodes": ["p-loaded", "p-far"], "edges": ["e-nobody"]}, who="bob", marking="OFFICIAL")
    assert (hidden_link.status_code, hidden_link.content) == (made_up_link.status_code, made_up_link.content) == (404, made_up_link.content)
    assert len(world.graph.edge_writes) == before
    assert _placed(board, "bob") == []


def test_a_reader_cleared_for_the_ends_but_not_a_middle_step_sees_no_link_no_words_and_no_count_change(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The conductor's probe (C-0853): Bob is cleared for both ends but not the middle step. On Alice's shared board, with the ends
    already placed, what Bob is sent is the same before and after the link: no link, none of its source's words, and no count,
    degree or length that changed (rule 3). Nor is it listed in his submitted data."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    path = _path_world(world)
    board = _board(start="selection", node_ids=["p-loaded", "p-far"])
    assert _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share").status_code == 200
    seen_before = _as("bob").get(f"/v1/investigations/{K}/boards/{board}")
    assert seen_before.status_code == 200, seen_before.text
    made = _analysis_link(board, path)
    assert made.status_code == 201, made.text
    seen_after = _as("bob").get(f"/v1/investigations/{K}/boards/{board}")
    assert seen_after.json() == seen_before.json()
    assert "How are these two connected" not in seen_after.text and "Middle" not in seen_after.text
    assert _as("bob").get(f"/v1/investigations/{K}/submissions").json() == []
    shown = _as("alice").get(f"/v1/investigations/{K}/boards/{board}").json()
    assert [e for e in shown["edges"] if e["source"] == "p-loaded" and e["target"] == "p-far"]



@pytest.mark.parametrize("link_type", ["ASSOCIATE_OF", SAME_AS])
def test_an_analysis_link_whose_write_fails_leaves_its_ends_unplaced(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, link_type: str
) -> None:
    """Review3's S3: the ends are placed only once the link is written, so a write that fails leaves the board as it was, with no
    reference the person did not ask for. Both branches of `analysis_link` (the drawn link and `SAME_AS`) place them after `_write`."""
    from services.api.boards import Boards

    path = _path_world(world)
    board = _board()

    async def refused(self: Boards, nodes: Any, edges: Any) -> Any:
        raise RuntimeError("the graph store refused the write")

    monkeypatch.setattr(Boards, "_write", refused)
    with pytest.raises(RuntimeError, match="the graph store refused the write"):
        _analysis_link(board, path, type=link_type)
    assert "p-loaded" not in _placed(board) and "p-far" not in _placed(board)

def test_same_as_from_an_analysis_is_written_as_the_boards_same_as_with_the_analysis_as_its_source(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """C-0853 Q4: *Same as* from a path is one confirmed SAME_AS in the layer, neither item changed (rule 6), registered as the
    board's "same as" is, at the path's marking or above, with the analysis as its source."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    path = _path_world(world)
    board = _board()
    before = (world.graph.node("p-loaded"), world.graph.node("p-far"))
    made = _analysis_link(board, path, type="SAME_AS")
    assert made.status_code == 201, made.text
    (same,) = [e for e in world.graph.edge_writes if e.type == SAME_AS]
    assert {same.source, same.target} == {"p-loaded", "p-far"} and same.properties["score"] == 1.0
    assert same.handling.classification == "OFFICIAL-SENSITIVE"
    assert any("How are these two connected?" in s.locator for s in same.provenance.sources)
    assert (world.graph.node("p-loaded"), world.graph.node("p-far")) == before
    (row,) = [x for x in store.items.values() if x.case_id == K]
    assert row.state == "added"

def test_a_drawn_links_marking_is_kept_and_no_second_link_is_left(
    world: SimpleNamespace,
) -> None:
    """Review finding 3: a link written again at another marking is another audience, so the store
    would make a second link and leave the first live. The edit is refused in words; a label or
    grading edit lands on the same link."""
    _, item, link = _drawn_link(world)
    raised = _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}",
                                json={"marking": "OFFICIAL-SENSITIVE"})  # fmt: skip
    assert raised.status_code == 409 and raised.json()["error"] == "link_marking_kept"
    relabelled = _as("alice").patch(f"/v1/investigations/{K}/board-items/{item}",
                                    json={"label": "seen at the gate"})  # fmt: skip
    assert relabelled.status_code == 200, relabelled.text
    live = [
        e
        for e in world.graph.edges()
        if e.type == "ASSOCIATE_OF" and not e.audit.reverted
    ]
    assert [e.id for e in live] == [link]
    assert live[0].provenance.drawn is not None
    assert live[0].provenance.drawn.label == "seen at the gate"


def test_the_fake_makes_a_second_link_for_another_audience_as_the_store_does(
    world: SimpleNamespace,
) -> None:
    """Rule 15: the stand-in refuses what ArcadeDB refuses. A write of a taken link id at a new
    marking is a second link under a new id, the first left live: what the refusal above prevents."""
    _, _, link = _drawn_link(world)
    (held,) = [e for e in world.graph.edges() if e.id == link]
    import asyncio

    from schemas.domain import EdgeWrite
    from services.api.dataset_scope import case_datasets  # noqa: F401 (a request is not needed)

    async def rewrite() -> list[str]:
        tx = await world.graph.begin_transaction()
        ids = await world.graph.upsert_edges(
            [EdgeWrite(id=held.id, type=held.type, source=held.source, target=held.target,
                       provenance=held.provenance,
                       handling=held.handling.model_copy(update={"classification": "OFFICIAL-SENSITIVE"}),
                       created_by="alice", created_at=datetime.now(UTC), datasets=held.datasets)],
            tx,
        )  # fmt: skip
        await world.graph.commit_transaction(tx)
        return ids

    (written,) = asyncio.run(rewrite())
    assert written != link
    assert {e.id for e in world.graph.edges() if e.type == "ASSOCIATE_OF"} == {
        link,
        written,
    }


def test_an_edit_with_no_marking_of_the_scheme_or_no_source_is_refused_in_words(
    world: SimpleNamespace,
) -> None:
    board = _board()
    item = _item(board)["item_id"]
    for body, code in (
        ({"marking": "TOP-SECRET"}, "not_a_marking"),
        ({"source_note": ""}, "no_source"),
    ):
        answer = _as("alice").patch(
            f"/v1/investigations/{K}/board-items/{item}", json=body
        )
        assert answer.status_code == 422 and answer.json()["error"] == code, answer.text


def test_a_match_above_the_ceiling_is_refused(world: SimpleNamespace) -> None:
    """Review finding 5: a decision's link is marked as both ends together, within the ceiling."""
    board = _board(start="selection", node_ids=["p-secret"])
    drawn = _item(board)["element_id"]
    answer = _as("alice").post(f"/v1/investigations/{K}/boards/{board}/matches",
                               json={"drawn": drawn, "loaded": "p-secret", "same": True})  # fmt: skip
    assert answer.status_code == 409 and answer.json()["error"] == "above_the_ceiling"
    assert not [e for e in world.graph.edges() if e.type == SAME_AS]


def test_a_decision_reaches_only_this_boards_drawn_items(
    world: SimpleNamespace,
) -> None:
    mine = _board(start="selection", node_ids=["p-loaded"])
    other = _board()
    drawn_elsewhere = _item(
        other, label="Mercer", properties={"family_name": "Mercer"}
    )["element_id"]
    answer = _as("alice").post(f"/v1/investigations/{K}/boards/{mine}/matches",
                               json={"drawn": drawn_elsewhere, "loaded": "p-loaded", "same": True})  # fmt: skip
    assert answer.status_code == 404


def test_a_picture_for_a_type_with_none_is_refused_before_the_file_is_kept(
    world: SimpleNamespace,
) -> None:
    board = _board()
    event = _item(board, type="Event", properties={})["element_id"]
    before = dict(world.media.files)
    answer = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{event}/picture",
        params={"name": "x.png", "marking": "OFFICIAL", "source_note": "n"}, content=b"png",
    )  # fmt: skip
    assert (
        answer.status_code == 422
        and answer.json()["error"] == "no_picture_for_this_type"
    )
    assert world.media.files == before
    assert not [r for r in world.audit.records if r["action"] == "set_drawn_picture"]


def test_a_second_picture_supersedes_the_first_and_both_are_audited_first(
    world: SimpleNamespace,
) -> None:
    board = _board()
    drawn = _item(board)["element_id"]
    for data in (b"first", b"second"):
        answer = _as("alice").put(
            f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
            params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
            content=data,
        )  # fmt: skip
        assert answer.status_code == 201, answer.text
    live = [
        e
        for e in world.graph.edges()
        if e.type == "DEPICTS" and e.audit.superseded_by is None
    ]
    assert len(live) == 1
    file = _as("alice").get(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture"
    )
    assert file.content == b"second"
    document = world.graph.node(live[0].source)
    assert document.provenance.sources[0].locator == "Gate camera"
    assert (
        len([r for r in world.audit.records if r["action"] == "set_drawn_picture"]) == 2
    )


def test_a_drawn_nodes_picture_is_refused_on_the_canvas_route(
    world: SimpleNamespace,
) -> None:
    """Review finding 2: ADR-105's own path would stamp the Document and its link into the source;
    for a drawn node it refuses, before any file is kept."""
    import asyncio

    from schemas.domain import Handling
    from services.api.entity_pictures import EntityPictureService

    drawn_id = _item(_board())["element_id"]
    drawn = world.graph.node(drawn_id)
    service = EntityPictureService(
        app.state.working_set, app.state.graph, world.media, ONTOLOGY, scheme=SCHEME
    )

    async def entity() -> Node:
        return drawn

    before = dict(world.media.files)
    with pytest.raises(DrawnOnItsBoard):
        asyncio.run(
            service._attach(
                K,
                entity,
                PEOPLE["alice"],
                name="tall.png",
                data=b"png",
                handling=Handling(
                    classification="OFFICIAL",
                    handling_code="P",
                    originator=UNIT,
                    owning_unit=UNIT,
                ),
                legal_basis=None,
            )  # fmt: skip
        )
    assert world.media.files == before
    assert not [e for e in world.graph.edges() if e.type == "DEPICTS"]


def test_a_drawn_link_is_not_changed_from_the_canvas(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review finding 8 (C15): ADR-113's link change refuses a drawn link, so only its author
    changes it, on its board."""
    import asyncio

    from services.api.link_changes import LinkChangeRequest, LinkChangeService

    _, _, link = _drawn_link(world)
    (edge,) = [e for e in world.graph.edges() if e.id == link]

    async def in_full(self: object, *args: object, **kwargs: object) -> object:
        return edge

    monkeypatch.setattr(LinkChangeService, "_in_full", in_full)
    for store in (
        "judgements_store",
        "alerts_store",
    ):  # the retract route's own, unused here
        monkeypatch.setattr(app.state, store, object(), raising=False)
    service = LinkChangeService.__new__(LinkChangeService)
    with pytest.raises(DrawnOnItsBoard):
        asyncio.run(
            service.change(K, link, PEOPLE["alice"], LinkChangeRequest(reason="wrong"))
        )
    retracted = _as("alice").post(f"/v1/investigations/{K}/nodes/{edge.source}/retract")
    assert (
        retracted.status_code == 409
        and retracted.json()["error"] == "drawn_on_its_board"
    )


def test_withdrawing_with_a_promoted_link_resting_on_it_is_refused(
    world: SimpleNamespace,
) -> None:
    board, item_link, link = _drawn_link(world)
    (node_item,) = [i.item_id for i in world.items.items.values() if i.kind == "node"]
    # As L3.4's promotion would leave it: the link's datasets gain the source.
    world.graph._graph_edges = [
        e.model_copy(update={"datasets": [*e.datasets, "src"]}) if e.id == link else e
        for e in world.graph._graph_edges
    ]
    answer = _as("alice").post(
        f"/v1/investigations/{K}/board-items/{node_item}/withdraw"
    )
    assert answer.status_code == 409 and answer.json()["error"] == "promoted"
    assert not [e for e in world.graph.edges() if e.audit.reverted]


def test_a_drawing_is_withdrawn_in_a_case_reading_a_composite(
    world: SimpleNamespace,
) -> None:
    """Review finding 4: a withdrawal is a write into the layer, which a case reading a composite
    may make (ADR-099 Amendment 15 item 2): through the graph's own `withdraw_drawn`, not a load's
    withdrawal, which a composite case refuses."""
    world.datasets.add(
        Dataset(id="comp", name="Both", owning_unit=UNIT, created_by="eng", kind=COMPOSITE,
                members=["src"], created_at=datetime(2026, 11, 1, tzinfo=UTC))
    )  # fmt: skip
    world.datasets.cases[K] = ["comp"]
    board = _board()
    made = _item(board)
    answer = _as("alice").post(
        f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw"
    )
    assert answer.status_code == 200, answer.text
    assert world.graph.node(made["element_id"]).audit.reverted


def test_a_withdrawal_records_the_person_withdrawing(world: SimpleNamespace) -> None:
    """SE9 (the owner's ruling (b)), rule 12 at the real call site: `Boards.withdraw` hands the
    graph the withdrawing principal's id (only an item's author may withdraw it, so that is the
    author; two authors on two boards each get their own name). The plant: a withdrawal that drops
    `by` records no one, and this fails."""
    for who in ("alice", "bob"):
        board = _board(who)
        made = _item(board, who)
        answer = _as(who).post(f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw")
        assert answer.status_code == 200, answer.text
    assert [(kind, by) for kind, by, _at in world.graph.deleted_by] == [
        ("withdraw", "alice"), ("withdraw", "bob")
    ]


# --- review round 2 -----------------------------------------------------------------------------


def _edge(world: SimpleNamespace, edge_id: str) -> Any:
    (held,) = [e for e in world.graph.edges() if e.id == edge_id]
    return held


def _bobs_node_with_alices_hidden_link(world: SimpleNamespace) -> tuple[str, str, str]:
    """Bob (OFFICIAL) draws a person on his own board; Alice puts it on hers by a selection and
    links her own item to it at OFFICIAL-SENSITIVE, a link Bob may not see. Bob's item, his node,
    Alice's link."""
    bobs_board = _board("bob")
    bobs = _item(bobs_board, "bob")
    alices_board = _board(start="selection", node_ids=[bobs["element_id"]])
    mine = _item(alices_board)["element_id"]
    hidden = _link(alices_board, mine, bobs["element_id"], marking="OFFICIAL-SENSITIVE")
    assert hidden.status_code == 201, hidden.text
    return bobs["item_id"], bobs["element_id"], hidden.json()["element_id"]


def test_a_withdrawal_tells_nothing_of_a_link_the_withdrawer_may_not_see(
    world: SimpleNamespace,
) -> None:
    """Rule 3: Alice's hidden link goes with Bob's node, and is in the audit, but Bob's answer
    neither names it nor counts it, not even among the watches ended."""
    item, node_id, hidden = _bobs_node_with_alices_hidden_link(world)
    answer = _as("bob").post(f"/v1/investigations/{K}/board-items/{item}/withdraw")
    assert answer.status_code == 200, answer.text
    assert answer.json() == {"nodes": [node_id], "links": [], "pictures": [], "watches_ended": 1}
    assert hidden not in answer.text
    assert _edge(world, hidden).audit.reverted
    (row,) = [r for r in world.audit.records if r["action"] == "withdraw_drawn_item"]
    assert row["resolved_query"]["links"] == [hidden]


def test_a_withdrawal_names_its_picture_apart_from_its_links(world: SimpleNamespace) -> None:
    board = _board()
    made = _item(board)
    picture = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{made['element_id']}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=b"png",
    )  # fmt: skip
    assert picture.status_code == 201, picture.text
    answer = _as("alice").post(f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw")
    assert answer.json()["links"] == []
    assert answer.json()["pictures"] == [picture.json()["element_id"]]
    assert _edge(world, picture.json()["element_id"]).audit.reverted
    shown = _as("alice").get(f"/v1/investigations/{K}/boards/{board}/pictures").json()
    assert shown == {"pictures": {}}


def test_every_picture_and_withdrawal_is_audited_before_anything_is_written(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ADR-127 Amendment 27's order on each path: the audit row is there when the graph is first
    written (a row without a write records an attempt; never the reverse)."""
    seen: list[tuple[str, int]] = []
    real_depict = Boards._depict

    async def depict(self: Boards, *args: Any, **kwargs: Any) -> Any:
        seen.append(("depict", len(world.audit.records)))
        return await real_depict(self, *args, **kwargs)

    monkeypatch.setattr(Boards, "_depict", depict)
    board = _board()
    made = _item(board)
    before = len(world.audit.records)
    up = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{made['element_id']}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=b"png",
    )  # fmt: skip
    assert up.status_code == 201, up.text
    chosen = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/nodes/{made['element_id']}/picture",
        json={"document_id": "img-1", "marking": "OFFICIAL"},
    )
    assert chosen.status_code == 201, chosen.text
    assert seen == [("depict", before + 1), ("depict", before + 2)]
    choice = world.audit.records[before + 1]
    assert choice["action"] == "choose_drawn_picture"
    assert choice["resolved_query"]["classification"] == "OFFICIAL"
    real_withdraw = type(world.graph).withdraw_elements
    at_withdrawal: list[int] = []

    async def withdraw_elements(self: Any, *args: Any, **kwargs: Any) -> Any:
        at_withdrawal.append(len(world.audit.records))
        return await real_withdraw(self, *args, **kwargs)

    monkeypatch.setattr(type(world.graph), "withdraw_elements", withdraw_elements)
    _as("alice").post(f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw")
    assert at_withdrawal == [before + 3]


def _canvas_pictures(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, *ids: str) -> None:
    """ADR-105's own routes, wired as the Conduit wires them, with `ids` in K's working set."""
    from services.api.app import get_valkey
    from services.api.entity_pictures import EntityPictureService

    store = app.state.working_set._store
    for element in ids:
        store._n(K)[element] = world.graph.node(element)
    monkeypatch.setattr(app.state, "entity_pictures", EntityPictureService(
        app.state.working_set, app.state.graph, world.media, ONTOLOGY, scheme=SCHEME,
    ), raising=False)  # fmt: skip

    class _Valkey:
        async def publish(self, *args: Any, **kwargs: Any) -> int:
            return 0

    app.dependency_overrides[get_valkey] = lambda: _Valkey()


def test_a_drawn_nodes_picture_is_neither_set_nor_removed_through_adr_105s_routes(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Spec 03: on the canvas a drawn node's picture is refused, 409 `drawn_on_its_board`, on the
    real `PUT` and `DELETE …/nodes/{node}/picture`; nothing is kept or superseded."""
    from services.api.app import get_valkey

    board = _board()
    drawn = _item(board)["element_id"]
    given = _as("alice").put(
        f"/v1/investigations/{K}/boards/{board}/nodes/{drawn}/picture",
        params={"name": "tall.png", "marking": "OFFICIAL", "source_note": "Gate camera"},
        content=b"png",
    )  # fmt: skip
    assert given.status_code == 201
    _canvas_pictures(world, monkeypatch, drawn)
    try:
        files = dict(world.media.files)
        put = _as("alice").put(
            f"/v1/investigations/{K}/nodes/{drawn}/picture",
            params={"name": "x.png", "classification": "OFFICIAL", "legal_basis": "n"},
            content=b"png",
        )  # fmt: skip
        removed = _as("alice").delete(f"/v1/investigations/{K}/nodes/{drawn}/picture")
    finally:
        app.dependency_overrides.pop(get_valkey, None)
    for answer in (put, removed):
        assert answer.status_code == 409, answer.text
        assert answer.json()["error"] == "drawn_on_its_board"
    assert world.media.files == files
    live = [e for e in world.graph.edges() if e.type == "DEPICTS" and e.audit.superseded_by is None]
    assert [e.id for e in live] == [given.json()["element_id"]]


def test_a_reader_below_an_items_marking_sees_nothing_of_it_on_the_board(
    world: SimpleNamespace,
) -> None:
    """Rule 3 within the case: Bob (OFFICIAL) opens Alice's shared board and lists the boards; the
    OFFICIAL-SENSITIVE item and its suggestion are in none of it, not even counted as missing (the
    orchestrator's ruling: `missing` is what was lost, never what was never allowed)."""
    board = _board(start="selection", node_ids=["p-loaded"])
    _item(board)
    hidden = _item(board, label="Mercer", marking="OFFICIAL-SENSITIVE",
                   properties={"family_name": "Mercer"})["element_id"]  # fmt: skip
    assert _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share").status_code == 200
    alices = _as("alice").get(f"/v1/investigations/{K}/boards/{board}/matches").json()
    assert hidden in str(alices)  # the suggestion is there for one who may see it
    opened = _as("bob").get(f"/v1/investigations/{K}/boards/{board}")
    assert opened.status_code == 200 and hidden not in opened.text
    assert opened.json()["missing"] == 0
    (listed,) = _as("bob").get(f"/v1/investigations/{K}/boards").json()
    assert listed["drawn"] == 1
    matches = _as("bob").get(f"/v1/investigations/{K}/boards/{board}/matches")
    assert hidden not in matches.text and matches.json()["suggestions"] == []


def test_a_board_from_a_view_keeps_only_what_its_maker_may_see_of_a_view_they_may_open(
    world: SimpleNamespace,
) -> None:
    saved = _as("alice").post(f"/v1/investigations/{K}/views",
                              json={"name": "both", "node_ids": ["p-loaded", "p-secret"]})  # fmt: skip
    assert saved.status_code == 201, saved.text
    view = saved.json()["id"]
    # Alice's private view is not Bob's to start from: answered as no view at all.
    refused = _as("bob").post(f"/v1/investigations/{K}/boards",
                              json={"name": "x", "start": "view", "view_id": view})  # fmt: skip
    missing = _as("bob").post(f"/v1/investigations/{K}/boards",
                              json={"name": "x", "start": "view", "view_id": "no-such-view"})  # fmt: skip
    assert refused.status_code == missing.status_code == 404
    assert refused.json() == missing.json()
    assert _as("alice").post(f"/v1/investigations/{K}/views/{view}/share").status_code == 200
    board = _board("bob", start="view", view_id=view)
    opened = _as("bob").get(f"/v1/investigations/{K}/boards/{board}").json()
    assert [n["id"] for n in opened["nodes"]] == ["p-loaded"]
    assert "p-secret" not in str(opened)
    held = next(v for v in world.views.views.values() if v.id == board)
    assert held.node_ids == ["p-loaded"]


def test_a_picture_is_given_only_to_a_node_on_the_board_it_is_given_through(
    world: SimpleNamespace,
) -> None:
    """A node drawn on board X is no subject of board Y's picture routes, unless Y holds it."""
    drawn = _item(_board())["element_id"]
    elsewhere = _board()
    for answer in (
        _as("alice").post(
            f"/v1/investigations/{K}/boards/{elsewhere}/nodes/{drawn}/picture",
            json={"document_id": "img-1", "marking": "OFFICIAL"},
        ),
        _as("alice").put(
            f"/v1/investigations/{K}/boards/{elsewhere}/nodes/{drawn}/picture",
            params={"name": "x.png", "marking": "OFFICIAL", "source_note": "n"}, content=b"png",
        ),  # fmt: skip
    ):
        assert answer.status_code == 404, answer.text
    assert not [e for e in world.graph.edges() if e.type == "DEPICTS"]
    holding = _board(start="selection", node_ids=[drawn])
    held = _as("alice").post(
        f"/v1/investigations/{K}/boards/{holding}/nodes/{drawn}/picture",
        json={"document_id": "img-1", "marking": "OFFICIAL"},
    )
    assert held.status_code == 201, held.text


# --- the orchestrator's independent review ------------------------------------------------------


def test_missing_counts_what_was_lost_and_never_what_was_never_allowed(
    world: SimpleNamespace,
) -> None:
    """Rule 3, the orchestrator's ruling: Bob opens Alice's shared board, which holds an item and a
    link he may not see; `missing` is 0. Alice's own board, whose reference was withdrawn since
    she placed it, says 1."""
    board = _board(start="selection", node_ids=["p-loaded"])
    mine = _item(board)["element_id"]
    hidden = _item(board, label="Hidden", marking="OFFICIAL-SENSITIVE",
                   properties={"family_name": "Hidden"})["element_id"]  # fmt: skip
    assert _link(board, mine, "p-loaded", marking="OFFICIAL-SENSITIVE").status_code == 201
    assert _as("alice").post(f"/v1/investigations/{K}/boards/{board}/share").status_code == 200
    assert _as("bob").get(f"/v1/investigations/{K}/boards/{board}").json()["missing"] == 0
    placed = _board(start="selection", node_ids=[mine, hidden])
    (item,) = [i.item_id for i in world.items.items.values() if i.element_id == mine]
    assert _as("alice").post(f"/v1/investigations/{K}/board-items/{item}/withdraw").status_code == 200
    assert _as("alice").get(f"/v1/investigations/{K}/boards/{placed}").json()["missing"] == 1


def test_the_ceiling_of_a_case_reading_a_composite_is_its_members(
    world: SimpleNamespace,
) -> None:
    """Finding 2: a composite sets no highest marking of its own; its members' strictest is the
    case's ceiling, never the deployment's highest."""
    world.datasets.add(
        Dataset(id="comp", name="Both", owning_unit=UNIT, created_by="eng", kind=COMPOSITE,
                members=["src"], created_at=datetime(2026, 11, 1, tzinfo=UTC))
    )  # fmt: skip
    world.datasets.cases[K] = ["comp"]
    board = _board()
    answer = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/items",
        json={"type": "Person", "label": "x", "marking": "SECRET", "grading": GRADE,
              "source_note": "n", "properties": {"family_name": "x"}},
    )  # fmt: skip
    assert answer.status_code == 409, answer.text
    assert answer.json()["error"] == "above_the_ceiling"
    assert "OFFICIAL-SENSITIVE" in answer.json()["detail"]


def test_a_match_goes_with_its_withdrawn_drawn_node(world: SimpleNamespace) -> None:
    """Finding 3: *Same* is registered on the board, so withdrawing the drawn node withdraws it."""
    board = _board(start="selection", node_ids=["p-loaded"])
    made = _item(board, label="Mercer", properties={"family_name": "Mercer"})
    decided = _as("alice").post(
        f"/v1/investigations/{K}/boards/{board}/matches",
        json={"drawn": made["element_id"], "loaded": "p-loaded", "same": True},
    )
    assert decided.status_code == 201, decided.text
    edge = decided.json()["edge_id"]
    answer = _as("alice").post(f"/v1/investigations/{K}/board-items/{made['item_id']}/withdraw")
    assert edge in answer.json()["links"]
    assert _edge(world, edge).audit.reverted
    assert not world.graph.node("p-loaded").audit.reverted


def test_an_unseen_promoted_link_stays_and_tells_the_withdrawer_nothing(
    world: SimpleNamespace,
) -> None:
    """The orchestrator's ruling (a), for L3.4: Alice's link to Bob's node, promoted and hidden
    from Bob, stays when Bob withdraws his node; his answer is the one he gets with no such link."""
    from dataclasses import replace

    item, node_id, hidden = _bobs_node_with_alices_hidden_link(world)
    (link_item,) = [i for i in world.items.items.values() if i.element_id == hidden]
    world.items.items[link_item.item_id] = replace(link_item, promoted_at=datetime.now(UTC))
    answer = _as("bob").post(f"/v1/investigations/{K}/board-items/{item}/withdraw")
    assert answer.status_code == 200, answer.text
    assert answer.json() == {"nodes": [node_id], "links": [], "pictures": [], "watches_ended": 1}
    assert not _edge(world, hidden).audit.reverted
    assert world.items.items[link_item.item_id].withdrawn_at is None


def test_drawing_needs_investigate_too(world: SimpleNamespace) -> None:
    """Finding 6: a role with `draw_on_boards` alone would make a board it could not open."""
    answer = _as("dora").post(f"/v1/investigations/{K}/boards", json={"name": "x"})
    assert answer.status_code == 403, answer.text
    assert not world.views.views


def test_a_boards_start_and_its_items_boards_are_as_the_reader_may_know_them(
    world: SimpleNamespace,
) -> None:
    """Finding 7: a board started from what Bob may not see reads as blank to him; and the id of
    Alice's private board is in nothing Bob reads of the item she drew on it."""
    secret = _board(start="selection", node_ids=["p-secret"])
    assert _as("alice").post(f"/v1/investigations/{K}/boards/{secret}/share").status_code == 200
    (listed,) = [b for b in _as("bob").get(f"/v1/investigations/{K}/boards").json()
                 if b["id"] == secret]  # fmt: skip
    assert listed["start"] == "blank"
    private = _board()
    drawn = _item(private)["element_id"]
    bobs = _board("bob", start="selection", node_ids=[drawn])
    opened = _as("bob").get(f"/v1/investigations/{K}/boards/{bobs}")
    assert drawn in [n["id"] for n in opened.json()["nodes"]]
    assert private not in opened.text
    alices = _as("alice").get(f"/v1/investigations/{K}/boards/{private}").json()
    (node_seen,) = [n for n in alices["nodes"] if n["id"] == drawn]
    assert node_seen["provenance"]["drawn"]["board_id"] == private


def test_a_private_boards_id_is_on_no_other_members_canvas(world: SimpleNamespace) -> None:
    """Rule 3, the orchestrator's ruling on the review: through the canvas's own read (the
    working set's `sync`, what the socket sends on connect), and its `visible_node`, the board
    of Alice's drawn node is empty for Bob and kept for Alice, who made it."""
    import asyncio

    private = _board()
    drawn = world.graph.node(_item(private)["element_id"])
    service = app.state.working_set

    async def canvas(who: str) -> tuple[list[Any], Any]:
        await service.add_written(K, [drawn], [], PEOPLE["alice"])
        sent = await service.sync(K, PEOPLE[who], last_acknowledged_seq=None)
        nodes = [n for d in sent for n in getattr(d, "nodes", []) if n.id == drawn.id]
        return nodes, await service.visible_node(K, drawn.id, PEOPLE[who])

    bobs, bobs_one = asyncio.run(canvas("bob"))
    assert bobs and all(n.provenance.drawn.board_id == "" for n in bobs)
    assert bobs_one is not None and bobs_one.provenance.drawn.board_id == ""
    assert private not in str([n.model_dump() for n in bobs])
    alices, _ = asyncio.run(canvas("alice"))
    assert alices and all(n.provenance.drawn.board_id == private for n in alices)


# --- a proposal's own storage label is never a board's (rule 3, rule 7; found at L3.5) ----------


def test_a_board_neither_lists_nor_draws_under_a_proposals_storage_label(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A link type proposed in another case declares its own hidden storage type (`NAME__<id>`,
    ADR-090 Amendment 2) in the ontology every board reads. Listed, it would tell this case of
    that proposal and send its label to the Glass; and since `link` accepts what the list holds, a
    link could be drawn under it. Red with `link_types` listing hidden types."""
    base = ONTOLOGY.edge_type("ASSOCIATE_OF")
    assert base is not None
    label = "BRIBED__01PROPOSALOFANOTHERCASE"
    stored = base.model_copy(update={"name": label, "hidden": True, "analyst_defined": True})
    ontology = ONTOLOGY.model_copy(update={"edge_types": [*ONTOLOGY.edge_types, stored]})
    monkeypatch.setattr(app.state, "ontology", ontology, raising=False)
    board = _board()
    opened = _as("alice").get(f"/v1/investigations/{K}/boards/{board}")
    assert opened.status_code == 200, opened.text
    assert label not in opened.json()["link_types"]
    assert not [t for t in opened.json()["link_types"] if "__" in t]


def test_a_link_is_never_drawn_under_a_proposals_storage_label(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`link` draws only a type its board lists (`link_types`), so a hidden storage label is
    refused at the route and nothing is written. Red with hidden types listed."""
    base = ONTOLOGY.edge_type("ASSOCIATE_OF")
    assert base is not None
    label = "BRIBED__01PROPOSALOFANOTHERCASE"
    stored = base.model_copy(update={"name": label, "hidden": True, "analyst_defined": True})
    ontology = ONTOLOGY.model_copy(update={"edge_types": [*ONTOLOGY.edge_types, stored]})
    monkeypatch.setattr(app.state, "ontology", ontology, raising=False)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    before = len(world.graph.edge_writes)
    answer = _link(board, one, two, type=label)
    assert answer.status_code == 422 and answer.json()["error"] == "not_in_the_model"
    assert len(world.graph.edge_writes) == before
# --- a case's own proposed link types (decision 9; the orchestrator's carried item, L3.4) -------

PROPOSED, STORED = "WATCHED_OVER", "WATCHED_OVER__proposal_k1"


class _CaseTypes:
    """`LinkTypeService.case_types` as case-b's L3.5 answers it: a proposal is offered in its own
    case alone (ADR-143 Amendment 4 decision 1), under its storage label; another case reading the
    same dataset is offered none of it."""

    def __init__(self, ontology: Any) -> None:
        from services.api.link_types import CaseType

        self.offered = {
            K: {PROPOSED: CaseType(definition=ontology.edge_type(STORED).model_copy(
                update={"name": PROPOSED, "hidden": False}), storage_name=STORED,
                proposal_id="proposal-k1")},
        }  # fmt: skip

    async def case_types(self, investigation_id: str, principal: Principal) -> dict[str, Any]:
        return dict(self.offered.get(investigation_id, {}))


def _with_a_proposal(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Any:
    """K's proposal composed into the shared ontology as the service does it: a hidden storage
    label the store accepts writes under, never offered (ADR-090 Amendment 1)."""
    from schemas.domain import EdgeTypeDef

    ontology = ONTOLOGY.model_copy(deep=True)
    ontology.edge_types.append(
        EdgeTypeDef(name=STORED, from_types=["Person"], to_types=["Person"], directed=False,
                    analyst_defined=True, hidden=True)
    )  # fmt: skip
    monkeypatch.setattr(app.state, "ontology", ontology)
    world.graph.ontology = ontology
    types = _CaseTypes(ontology)
    monkeypatch.setattr(app.state, "link_types", types, raising=False)
    return types


def _board_link_types(who: str, case: str, board: str) -> list[str]:
    opened = _as(who).get(f"/v1/investigations/{case}/boards/{board}")
    assert opened.status_code == 200, opened.text
    return list(opened.json()["link_types"])


def test_a_cases_own_proposed_link_type_is_offered_on_its_boards_and_no_other_cases(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    _with_a_proposal(world, monkeypatch)
    board = _board(start="selection", node_ids=["p-loaded"])
    drawn = _item(board)["element_id"]
    assert PROPOSED in _board_link_types("alice", K, board)
    assert STORED not in _board_link_types("alice", K, board)
    linked = _link(board, drawn, "p-loaded", type=PROPOSED)
    assert linked.status_code == 201, linked.text
    assert world.graph.edge_writes[-1].type == STORED
    # Carol's board in B, reading the same source: not offered, and refused if named.
    b_board = _board("carol", B, start="selection", node_ids=["p-loaded"])
    b_drawn = _item(b_board, "carol", B)["element_id"]
    assert PROPOSED not in _board_link_types("carol", B, b_board)
    refused = _as("carol").post(
        f"/v1/investigations/{B}/boards/{b_board}/links",
        json={"type": PROPOSED, "label": "x", "marking": "OFFICIAL", "grading": GRADE,
              "source_note": "n", "source": b_drawn, "target": "p-loaded"},
    )  # fmt: skip
    assert refused.status_code == 422 and refused.json()["error"] == "not_in_the_model"
    # Its storage label is never a type a board offers or accepts by name.
    assert _link(board, drawn, "p-loaded", type=STORED).status_code == 422


def test_the_own_case_check_fails_with_every_cases_proposals_offered(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    types = _with_a_proposal(world, monkeypatch)
    # The plant: the boards asking for the case's types without the case, as the leak would.
    real = types.case_types

    async def any_case(investigation_id: str, principal: Principal) -> dict[str, Any]:
        return await real(K, principal)

    monkeypatch.setattr(types, "case_types", any_case)
    b_board = _board("carol", B)
    assert PROPOSED in _board_link_types("carol", B, b_board)


def test_the_hidden_label_check_fails_with_hidden_types_listed(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    _with_a_proposal(world, monkeypatch)

    def every_type(self: Boards) -> list[str]:
        return sorted(e.name for e in self.ontology.edge_types if not e.system)

    monkeypatch.setattr(Boards, "link_types", every_type)
    b_board = _board("carol", B)
    assert STORED in _board_link_types("carol", B, b_board)


# --- CARRIES (L3.9's finding, taken in L3.6): a link type a drawn link cannot satisfy ----------


def test_a_link_type_whose_model_requires_a_property_is_not_offered_nor_drawn(
    world: SimpleNamespace,
) -> None:
    """A drawn link carries no properties (`DrawnLinkInput`), so a type requiring one (`ROLE_IN`'s
    `role`) is refused by the adapter's `upsert_edges` whenever it is drawn. The board offers only
    what can be drawn, and the link route refuses the rest in words, before any write."""
    board = _board()
    offered = _board_link_types("alice", K, board)
    assert "ROLE_IN" not in offered
    assert "ASSOCIATE_OF" in offered  # the control: a type with no required property is offered
    person = _item(board)["element_id"]
    incident = _item(board, type="Incident", label="Night fight", properties={})["element_id"]
    drawn = _link(board, person, incident, type="ROLE_IN")
    assert drawn.status_code == 422, drawn.text
    assert drawn.json()["error"] == "not_in_the_model"


# --- FC8 part 2: a type proposal's submission, read through LinkTypeService as the reader --------


def test_a_type_proposal_row_is_read_as_the_reader_and_verified_like_any_submission(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A new link type drawn on a board is submitted data (R94; the conductor's 15:27 answer 1), kept as a `type_proposal` row
    (B3's `kind` column) resting on nothing (`handlings=[]`). Its second line is `LinkTypeService.case_types` as the reader: the
    case's own proposal is offered to its readers, so the row is listed with its kind and a content token, and verified with
    it like any submitted item. Red: a `type_proposal` row was never shown."""
    import asyncio

    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    _with_a_proposal(world, monkeypatch)
    asyncio.run(store.add("proposal-k1", case_id=K, dataset_id="src", by="bob", handlings=[], kind="type_proposal"))
    listed = _as("alice").get(f"/v1/investigations/{K}/submissions")
    assert listed.status_code == 200, listed.text
    rows = [(s["item_id"], s["kind"], s["state"]) for s in listed.json()]
    assert rows == [("proposal-k1", "type_proposal", "added")]
    content = listed.json()[0]["content"]
    assert content
    verified = _as("alice").post(
        f"/v1/investigations/{K}/submissions/proposal-k1/verify", json={"comment": "A real kind of link.", "content": content}
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["state"] == "verified"


def test_a_type_proposal_whose_case_the_readers_case_is_not_offered_is_a_missing_one(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule 3, the conductor's test (22:40): a `type_proposal` row held in case B whose proposal `LinkTypeService` offers in case
    K alone passes the store's filter (it rests on nothing) but not its second line, so B's reader is told of it exactly as of an
    item that does not exist: not listed, and verifying it is the same 404."""
    import asyncio

    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    _with_a_proposal(world, monkeypatch)
    asyncio.run(store.add("proposal-k1", case_id=B, dataset_id="src", by="bob", handlings=[], kind="type_proposal"))
    assert _as("carol").get(f"/v1/investigations/{B}/submissions").json() == []
    body = {"comment": "x", "content": "x"}
    hidden = _as("carol").post(f"/v1/investigations/{B}/submissions/proposal-k1/verify", json=body)
    missing = _as("carol").post(f"/v1/investigations/{B}/submissions/no-such-item/verify", json=body)
    assert (hidden.status_code, hidden.content) == (missing.status_code, missing.content) == (404, missing.content)
    assert store.items["proposal-k1"].state == "added"


def _a_link_type_service(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> Any:
    """The real `LinkTypeService` over the test store, as `test_promotions.py` builds it: it refuses a proposal as the real one
    does (its name, its ends, its reason, a type already offered), so the board's new-type case meets the real refusals (rule 15)."""
    import asyncio

    from services.api.app import app
    from services.api.link_types import LinkTypeService

    from .test_link_type_service import Graph, MemoryStore, WorkingSet

    service = LinkTypeService(
        MemoryStore(), app.state.ontology, Graph(), WorkingSet(), world.cases,  # type: ignore[arg-type]
        models=world.models,
    )  # fmt: skip
    asyncio.run(service.refresh())
    monkeypatch.setattr(app.state, "link_types", service, raising=False)
    return service


def test_a_new_link_type_drawn_on_a_board_is_submitted_and_the_link_drawn_with_it(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """FC8 part 2 (R94; the conductor's 15:27 answer 1): the board's link names a new type with a reason. The case's proposal is
    made through `LinkTypeService`, kept as submitted data (`kind="type_proposal"`, resting on nothing), and the link is drawn
    under it; another reader of the case is shown the proposal's row. Red: the link route took no new type."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    _a_link_type_service(world, monkeypatch)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    made = _link(board, one, two, type="MET_AT_NIGHT", new_type={"name": "MET_AT_NIGHT", "reason": "No type says they met at night."})
    assert made.status_code == 201, made.text
    proposals = [s for s in store.items.values() if s.kind == "type_proposal"]
    assert [(s.case_id, s.added_by, s.state) for s in proposals] == [(K, "alice", "added")]
    assert store.handlings[proposals[0].item_id] == []
    (drawn,) = [e for e in world.graph.edge_writes if e.source == one and e.target == two]
    assert drawn.type.startswith("MET_AT_NIGHT")
    listed = _as("bob").get(f"/v1/investigations/{K}/submissions").json()
    assert ("type_proposal", proposals[0].item_id) in [(s["kind"], s["item_id"]) for s in listed]
    # Review2's S3: the link's audit names the proposal it was drawn under, so History can tie the two rows.
    (proposed,) = [r for r in world.audit.records if r["action"] == "link_type_propose"]
    (drew,) = [r for r in world.audit.records if r["action"] == "draw_link"]
    assert proposed["resolved_query"]["proposal_id"] == proposals[0].item_id
    assert drew["resolved_query"]["proposal_id"] == proposals[0].item_id


def test_a_new_link_type_the_service_refuses_writes_nothing(world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """A name the proposal refuses, no reason, or a type that is not the new type named: the refusal in words, and no proposal,
    no submission and no link written."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    _a_link_type_service(world, monkeypatch)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    before = len(world.graph.edge_writes)
    # Each refused for its own reason, never one shared fallthrough: the service's words for a name and a reason, the model's
    # for a type that is not the new one.
    for over, why in (
        ({"type": "met at night", "new_type": {"name": "met at night", "reason": "Why."}}, "capital letters"),
        ({"type": "MET_AT_NIGHT", "new_type": {"name": "MET_AT_NIGHT", "reason": ""}}, "Say why no type fits"),
        ({"type": "ASSOCIATE_OF", "new_type": {"name": "MET_AT_NIGHT", "reason": "Why."}}, "a link naming a new type takes that type"),
    ):
        refused = _link(board, one, two, **over)
        assert refused.status_code == 422, (over, refused.text)
        assert why in refused.text, (over, refused.text)
    assert [s for s in store.items.values() if s.kind == "type_proposal"] == []
    assert len(world.graph.edge_writes) == before


def _no_new_type_left(world: SimpleNamespace, service: Any, store: Any, edges_before: int) -> None:
    """Nothing of a new type whose link was not drawn: no proposal kept or offered, no submission row, no audit row, no link."""
    assert service._store.rows == {}
    offered = _as("alice").get(f"/v1/investigations/{K}/link-types").json()["types"]
    assert "MET_AT_NIGHT" not in [t["definition"]["name"] for t in offered]
    assert [s for s in store.items.values() if s.kind == "type_proposal"] == []
    assert [r["action"] for r in world.audit.records if r["action"] in ("link_type_propose", "draw_link")] == []
    assert len(world.graph.edge_writes) == edges_before


@pytest.mark.parametrize(
    ("over", "status", "error"),
    [
        ({"marking": "SECRET"}, 409, "above_the_ceiling"),
        ({"source_document": "no-such-document"}, 422, "no_such_document"),
    ],
)
def test_a_new_link_type_whose_link_is_refused_leaves_nothing(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, over: dict[str, Any], status: int, error: str
) -> None:
    """Review2's M1: the link's own checks (its marking against the case's ceiling, its source document) come before the
    proposal, its submission row and its audit, so a refused link leaves none of them. Red: the proposal was made first."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    service = _a_link_type_service(world, monkeypatch)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    before = len(world.graph.edge_writes)
    refused = _link(board, one, two, type="MET_AT_NIGHT", new_type={"name": "MET_AT_NIGHT", "reason": "Met at night."}, **over)
    assert refused.status_code == status, refused.text
    assert refused.json()["error"] == error
    _no_new_type_left(world, service, store, before)


def test_a_new_link_type_whose_end_is_withdrawn_in_between_leaves_no_row(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """C-0503 (the conductor, 05:04): the race the checks cannot close. An end is withdrawn after the route's checks and the
    proposal's row are written, so `link` refuses it; the proposal and its submission row are both taken back, and nothing is
    audited or drawn. Red: the row stayed, resting on a proposal that was gone."""
    import dataclasses
    from datetime import UTC, datetime

    from services.api.app import app
    from services.api.boards import Boards
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    service = _a_link_type_service(world, monkeypatch)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    before = len(world.graph.edge_writes)
    real_link = Boards.link

    async def withdrawn_in_between(self: Boards, held: Any, given: Any, principal: Any) -> Any:
        (end,) = [i for i in world.items.items.values() if i.element_id == two]
        world.items.items[end.item_id] = dataclasses.replace(end, withdrawn_at=datetime.now(UTC))
        return await real_link(self, held, given, principal)

    monkeypatch.setattr(Boards, "link", withdrawn_in_between)
    refused = _link(board, one, two, type="MET_AT_NIGHT", new_type={"name": "MET_AT_NIGHT", "reason": "Met at night."})
    assert refused.status_code == 422, refused.text
    assert refused.json()["error"] == "ends_not_on_the_board"
    _no_new_type_left(world, service, store, before)


def test_a_new_link_types_proposal_is_taken_back_when_its_submission_cannot_be_kept(
    world: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review2's M1: the stores are not one transaction, so a submission row that cannot be written takes the proposal back
    with it, and nothing is drawn or audited. Red: the proposal stayed, offered in the case, with no row."""
    from services.api.app import app
    from services.api.submissions import InMemorySubmissionStore

    store = InMemorySubmissionStore()
    kept = store.add

    async def down(item_id: str, **given: Any) -> Any:
        # The items' own rows (B3's `_register`, as `_item` draws them) are kept; the proposal's row alone fails.
        if given.get("kind") == "type_proposal":
            raise RuntimeError("the submission store is down")
        return await kept(item_id, **given)

    monkeypatch.setattr(store, "add", down)
    monkeypatch.setattr(app.state, "submissions", store, raising=False)
    service = _a_link_type_service(world, monkeypatch)
    board = _board()
    one, two = _item(board)["element_id"], _item(board, label="Second")["element_id"]
    before = len(world.graph.edge_writes)
    with pytest.raises(RuntimeError, match="the submission store is down"):
        _link(board, one, two, type="MET_AT_NIGHT", new_type={"name": "MET_AT_NIGHT", "reason": "Met at night."})
    _no_new_type_left(world, service, store, before)
