"""The Prison Intelligence seed's dossiers step (FS2; R96, R97; WP-DEMO: "dossiers incl. a dossier of dossiers, versions"), so the
case's Dossiers page is populated on the Preview the day it lands. The prototype's three dossiers, written through the dossier service
as the case's Author, with the plan's own people as their evidence, found by reference as the seed's pictures are:

- "Ryan Vance runs the handset supply on Wing F": Ryan Vance for, Dominic Fairlop against, a gap; four versions;
- "Callum Vance throws the packages himself": Callum Vance for, Dominic Fairlop against, a conclusion, closed as Not supported;
- "A family network on Wing F organises the throw-overs": Callum and Ryan Vance for, and the first dossier cited (a dossier of
  dossiers).

Each invariant and the case that fails without it:
- the three are written, with their evidence, versions, conclusion and citation (`test_the_prototypes_dossiers_are_written`);
- a case that already holds a dossier is left alone: a second seed writes nothing, and an analyst's own is never touched
  (`test_a_case_with_dossiers_is_left_alone`);
- an item no reference finds fails the step by name, and nothing half-written is reported as done
  (`test_an_item_not_found_fails_the_step_by_name`);
- the seed marks no question answered and sets no question at all (rule 5) (`test_the_seed_marks_no_question`);
- with a saved-results service, a "How are these connected?" result between Ryan Vance and Dominic Fairlop is saved as the Author
  and cited in the first dossier, so the page's Analysis cited and Saved results are populated (FS3)
  (`test_a_saved_result_is_saved_and_cited`).

Pure: the in-memory dossier store and the service test's graph. The same step against Postgres is the owner's run of the seed.
"""

from __future__ import annotations

from scripts import seed_pid
from services.api.dossier_service import DossierService
from services.api.dossiers import InMemoryDossiers

from ontology.handling import load_uk_le_scheme
from ontology.yardstick import load_phia_yardstick
from schemas.domain import Principal
from tests.services.api.test_dossier_service import _Graph, _node

AUTHOR = Principal(id="osprey-demo-admin", clearance="OFFICIAL", org_unit="verify")
CASE = "case-pid"
RYAN = _node("n-ryan", "Ryan Vance")
CALLUM = _node("n-callum", "Callum Vance")
DOMINIC = _node("n-dominic", "Dominic Fairlop")
BY_KEY = {"brother": RYAN, "principal": CALLUM, "relay_2": DOMINIC}


def _service(graph: _Graph) -> DossierService:
    async def no_questions(_case: str) -> set[str]:
        return set()

    return DossierService(
        InMemoryDossiers(), graph, load_uk_le_scheme(), load_phia_yardstick().labels(), questions=no_questions
    )


def _finder(missing: str | None = None):  # noqa: ANN202
    async def find(key: str):  # noqa: ANN202
        return None if key == missing else BY_KEY[key]

    return find


async def test_the_prototypes_dossiers_are_written() -> None:
    service = _service(_Graph(RYAN, CALLUM, DOMINIC))
    summary = await seed_pid.seed_dossiers(service, CASE, AUTHOR, find=_finder())
    assert summary.written == 3 and summary.ok and summary.missing == []
    rows = {d.hypothesis: d for d in await service.list_dossiers(CASE, AUTHOR)}
    assert list(rows) == [
        "Ryan Vance runs the handset supply on Wing F",
        "Callum Vance throws the packages himself",
        "A family network on Wing F organises the throw-overs",
    ]
    handset = rows["Ryan Vance runs the handset supply on Wing F"]
    assert (handset.for_count, handset.against_count, handset.versions) == (1, 1, 4)
    callum = rows["Callum Vance throws the packages himself"]
    assert callum.status == "not_supported"
    # FS4: the closed one is published, so Reports > Published holds a dossier on the Preview.
    assert [(p.dossier_id, p.status) for p in await service.published(CASE, AUTHOR)] == [(callum.id, "not_supported")]
    family = await service.read(CASE, rows["A family network on Wing F organises the throw-overs"].id, AUTHOR)
    assert [(e.kind, e.title) for e in family.entries] == [
        ("item", "Callum Vance"), ("item", "Ryan Vance"), ("dossier", "Ryan Vance runs the handset supply on Wing F"),
    ]  # fmt: skip
    lines = seed_pid.dossier_lines(summary, AUTHOR.id)
    assert lines[-1].startswith("check ok")


async def test_a_case_with_dossiers_is_left_alone() -> None:
    service = _service(_Graph(RYAN, CALLUM, DOMINIC))
    own = await service.start(CASE, AUTHOR, "An analyst's own hypothesis")
    summary = await seed_pid.seed_dossiers(service, CASE, AUTHOR, find=_finder())
    assert summary.written == 0 and summary.ok
    assert [d.id for d in await service.list_dossiers(CASE, AUTHOR)] == [own.id]
    assert "left alone" in seed_pid.dossier_lines(summary, AUTHOR.id)[0]


async def test_an_item_not_found_fails_the_step_by_name() -> None:
    service = _service(_Graph(RYAN, CALLUM, DOMINIC))
    summary = await seed_pid.seed_dossiers(service, CASE, AUTHOR, find=_finder(missing="relay_2"))
    assert not summary.ok and summary.missing == ["relay_2"]
    assert await service.list_dossiers(CASE, AUTHOR) == []
    assert seed_pid.dossier_lines(summary, AUTHOR.id)[-1].startswith("check FAILED")


async def test_the_seed_marks_no_question() -> None:
    service = _service(_Graph(RYAN, CALLUM, DOMINIC))
    await seed_pid.seed_dossiers(service, CASE, AUTHOR, find=_finder())
    for row in await service.list_dossiers(CASE, AUTHOR):
        assert row.question_id is None


async def test_a_saved_result_is_saved_and_cited() -> None:
    from schemas.domain import Connections, Path
    from services.api.saved_result_service import SavedResultService
    from services.api.saved_results import InMemorySavedResults

    graph = _Graph(RYAN, CALLUM, DOMINIC)
    asked: list[tuple[str, str]] = []

    async def connections(case: str, req, who):  # noqa: ANN001, ANN202
        asked.append((req.source, req.target))
        return Connections(degree=1, paths=[Path(nodes=[RYAN, DOMINIC], edges=[], length=1)], more=False, searched_to=1)

    results = SavedResultService(InMemorySavedResults(), graph, load_uk_le_scheme(), connections=connections)

    async def no_questions(_case: str) -> set[str]:
        return set()

    service = DossierService(
        InMemoryDossiers(), graph, load_uk_le_scheme(), load_phia_yardstick().labels(), questions=no_questions,
        results=results.readable,
    )  # fmt: skip
    summary = await seed_pid.seed_dossiers(service, CASE, AUTHOR, find=_finder(), results=results)
    assert summary.ok and summary.results == 1
    assert asked == [("n-ryan", "n-dominic")]
    (saved,) = await results.list_results(CASE, AUTHOR)
    assert saved.title == "How are these connected? Ryan Vance to Dominic Fairlop"
    rows = {d.hypothesis: d for d in await service.list_dossiers(CASE, AUTHOR)}
    handset = await service.read(CASE, rows["Ryan Vance runs the handset supply on Wing F"].id, AUTHOR)
    assert [e.kind for e in handset.entries] == ["item", "item", "result"]

