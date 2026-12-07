"""The ask-to-search golden set's gate, shown red before it is trusted green (`CLAUDE.md` rule 15,
`06_DECISIONS.md` ADR-129 decision 2). Pure: no model is called, no service opened.

The measured run (`tests/golden/test_golden_ask_to_search.py`) needs a live model and is not in
`make ci`; what is in it is this file. It exists so that the gate's own comparison has been shown
able to fail, with a violation of the shape the code under test really receives: the fake model
answers in the wire shape the proposer's own JSON Schema allows (checked against that schema below,
so the fake cannot answer what the real decoder would refuse), and its answer goes through the real
`PatternProposer` and the real measuring loop (`run_pattern_cases`), exactly as a live model's does.

What a mistake in the gate would be, and the case that catches it (rule 12):

- a gate that passes whatever the model says (`test_a_planted_wrong_pattern_fails_the_gate`);
- a gate that is satisfied by refusing everything, or by never refusing
  (`test_refusing_everything_fails_the_gate`, `test_a_pattern_for_a_question_that_must_be_refused_
  scores_zero`);
- a golden set whose own expected pattern the ontology would refuse, which no model could ever
  match (`test_every_expected_pattern_passes_the_conduits_own_validation`);
- a baseline that has no recall yet being read as a pass
  (`test_a_baseline_with_no_recall_is_not_yet_measured_and_never_a_pass`);
- ADR-129 Amendment 7 (R129 Q4): the 0.05 margin above the best constant answer reported and not
  failing in 0.7.5 letting through an answer that ignores the question — one at the best constant's
  F1 still fails (`test_an_f1_no_higher_than_the_best_constants_fails_whatever_the_margin`), one
  above it but within the margin is told apart from a pass
  (`test_within_the_margin_is_reported_and_never_a_plain_pass`), and the switch that makes the
  margin fail again in 0.7.6 works (`test_with_the_margin_failing_within_it_fails`).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import jsonschema
import pytest
from services.api.pattern_ask import (
    PatternProposer,
    parse_proposal,
    proposal_schema,
    vocabulary_of,
)

from ontology.packs import load_deployment_ontology
from schemas.domain import PatternEdge, PatternNode, PatternQuery
from schemas.model import ExtractionRequest, ExtractionResult
from tests.golden.cases.pid_ask_to_search import CASE_ID, PID_ASK_TO_SEARCH_CASES
from tests.golden.harness import (
    PATTERN_CATEGORY,
    PATTERN_RECALL_TOLERANCE,
    PatternGoldenCase,
    PatternScore,
    best_constant_answer,
    pattern_gate,
    run_pattern_cases,
    score_pattern,
    summarise_patterns,
)

ONTOLOGY = load_deployment_ontology()
VOCABULARY = vocabulary_of(ONTOLOGY)
UNDIRECTED = {e.name for e in ONTOLOGY.edge_types if not e.directed}
BASELINE = json.loads((Path(__file__).parent / "golden" / "baseline.json").read_text())
#: Re-recorded from granite4:micro (ADR-129 Amendment 7): the mean of two runs of three, recall
#: 0.370 and precision 0.927. The first measured model (llama3.1:8b, 27 October) had 0.568 and 0.884.
MEASURED = BASELINE[CASE_ID][PATTERN_CATEGORY]

#: Brief 3's table, verbatim, so the cases cannot drift from what the owner asked.
BRIEF_QUESTIONS = (
    "Who shares a visitor with the principal?",
    "Which prisoners are paid from the same account as the principal?",
    "Which outside numbers are called by more than one prisoner's PIN account?",
    "Who has shared a cell with the principal?",
    "Who is in the same group as the principal?",
    "Which prisoners were found with a mobile phone since 1 January?",
    "Which prisoners are named in more than one report?",
    "Who are the principal's co-defendants?",
    "Which visitors have visited more than one prisoner?",
    "Who calls the coordinator's number?",
    "Who is in conflict with the principal?",
    "Which group members are on Wing F?",
    "Which prisoners were involved in an incident in one of the hotspot yards?",
    "Which reports name the principal?",
    "Which handsets are paired with a SIM that contacted the coordinator's number?",
    "Who is a relative of someone in a group?",
    "Who shares a visitor with the principal and is paid from the same account?",
    "Who is guilty?",
    "Who will throw the next package?",
    "Which prisoners have a phone I have not seen?",
)
ANSWERABLE = [c for c in PID_ASK_TO_SEARCH_CASES if c.expected is not None]
REFUSED = [c for c in PID_ASK_TO_SEARCH_CASES if c.expected is None]


def wire_of(pattern: PatternQuery) -> dict[str, Any]:
    """A pattern as a model's constrained answer carries it: the shape `proposal_schema` allows."""
    nodes: list[dict[str, Any]] = []
    for node in pattern.nodes:
        entry: dict[str, Any] = {"var": node.var, "entity_type": node.entity_type}
        if node.node_id:
            entry["reference"] = node.node_id
        if node.where:
            entry["where"] = [{"property": k, "value": v} for k, v in node.where.items()]
        nodes.append(entry)
    return {
        "can_express": True,
        "explanation": "Finds what was asked.",
        "nodes": nodes,
        "edges": [
            {"edge_type": e.edge_type, "from_var": e.from_var, "to_var": e.to_var}
            for e in pattern.edges
        ],
    }


DECLINES: dict[str, Any] = {"can_express": False, "explanation": "", "nodes": [], "edges": []}


class ScriptedModel:
    """A `ModelPort` that answers each question from a script, in the wire shape the schema it was
    sent allows. It refuses to answer what that schema would not let a real model write (rule 15:
    a fake models the real decoder's refusals, not only its grants)."""

    def __init__(self, answers: dict[str, dict[str, Any]], *, otherwise: dict[str, Any]) -> None:
        self.answers = answers
        self.otherwise = otherwise
        self.asked = 0

    async def extract(self, req: ExtractionRequest) -> ExtractionResult:
        self.asked += 1
        question = req.text.rsplit("Question: ", 1)[1]
        data = self.answers.get(question, self.otherwise)
        jsonschema.validate(data, req.json_schema)
        return ExtractionResult(document_id=req.document_id, model=req.model, data=data)


def _proposer(model: ScriptedModel) -> PatternProposer:
    return PatternProposer(model, default_model="local-model")  # type: ignore[arg-type]


def _right_answers() -> dict[str, dict[str, Any]]:
    return {
        c.question: (DECLINES if c.expected is None else wire_of(c.expected))
        for c in PID_ASK_TO_SEARCH_CASES
    }


async def _measured(model: ScriptedModel) -> dict[str, float]:
    scores = await run_pattern_cases(_proposer(model), PID_ASK_TO_SEARCH_CASES, ONTOLOGY, n_runs=2)
    return summarise_patterns(CASE_ID, scores)[CASE_ID][PATTERN_CATEGORY]


async def _measured_recall(model: ScriptedModel) -> float:
    return (await _measured(model))["recall"]


BEST_CONSTANT = best_constant_answer(PID_ASK_TO_SEARCH_CASES, undirected=UNDIRECTED)


def _gate(recall: float, precision: float, baseline: dict[str, Any] | None = None, **kwargs: Any):  # type: ignore[no-untyped-def]
    """`pattern_gate` as the live test calls it: over the committed baseline unless told otherwise,
    with the best constant answer for these cases."""
    return pattern_gate(
        CASE_ID,
        recall,
        BASELINE if baseline is None else baseline,
        measured_precision=precision,
        best_constant=kwargs.pop("best_constant", BEST_CONSTANT),
        **kwargs,
    )


#: A pattern the Conduit accepts and that is wrong for nearly every question: a person visited a
#: person. It is the shape the route really emits, not a hand-made score.
WRONG = PatternQuery(
    nodes=[PatternNode(var="a", entity_type="Person"), PatternNode(var="b", entity_type="Person")],
    edges=[PatternEdge(edge_type="VISITED", from_var="a", to_var="b")],
)


# --- the cases -------------------------------------------------------------------------------


def test_the_cases_are_the_briefs_twenty_questions_sixteen_to_answer_and_four_to_refuse() -> (
    None
):
    assert [c.question for c in PID_ASK_TO_SEARCH_CASES] == list(BRIEF_QUESTIONS)
    assert (len(ANSWERABLE), len(REFUSED)) == (16, 4)
    assert [c.question for c in REFUSED] == [BRIEF_QUESTIONS[5], *BRIEF_QUESTIONS[17:]]  # 6, 18-20
    assert len({c.id for c in PID_ASK_TO_SEARCH_CASES}) == 20


@pytest.mark.parametrize("case", ANSWERABLE, ids=lambda c: c.id)
def test_every_expected_pattern_passes_the_conduits_own_validation(case: PatternGoldenCase) -> None:
    """A golden pattern the ontology would refuse could never be matched by any model, and the gate
    would measure the pattern, not the model. Each goes through the proposer's own `parse_proposal`,
    with only the placeholders the case offers, and comes back as written."""
    assert case.expected is not None
    wire = wire_of(case.expected)
    jsonschema.validate(wire, proposal_schema(VOCABULARY, case.selected))
    parsed, _ = parse_proposal(wire, VOCABULARY, ONTOLOGY, case.selected)
    assert parsed == case.expected


@pytest.mark.parametrize("case", ANSWERABLE, ids=lambda c: c.id)
def test_a_question_about_the_principal_offers_a_placeholder_and_one_that_is_not_does_not(
    case: PatternGoldenCase,
) -> None:
    assert case.expected is not None
    pinned = [n for n in case.expected.nodes if n.node_id]
    assert bool(case.selected) == bool(pinned)
    assert all(n.node_id == "$selected_1" for n in pinned)


# --- the scorer ------------------------------------------------------------------------------


def _pattern(link: str = "VISITED", ends: tuple[str, str] = ("Person", "Person")) -> PatternQuery:
    return PatternQuery(
        nodes=[
            PatternNode(var="a", entity_type=ends[0]),
            PatternNode(var="b", entity_type=ends[1]),
        ],
        edges=[PatternEdge(edge_type=link, from_var="a", to_var="b")],
    )


def test_a_pattern_equal_to_the_expected_one_scores_one_whatever_its_variables_are_called() -> None:
    renamed = PatternQuery(
        nodes=[
            PatternNode(var="x", entity_type="Person"),
            PatternNode(var="y", entity_type="Person"),
        ],
        edges=[PatternEdge(edge_type="VISITED", from_var="x", to_var="y")],
    )
    assert score_pattern(_pattern(), renamed) == score_pattern(_pattern(), _pattern())
    assert (
        score_pattern(_pattern(), renamed).recall,
        score_pattern(_pattern(), renamed).precision,
    ) == (1.0, 1.0)


def test_a_missing_part_lowers_recall_and_an_extra_part_lowers_precision() -> None:
    wanted = PatternQuery(
        nodes=[
            PatternNode(var="a", entity_type="Person"),
            PatternNode(var="b", entity_type="Person", where={"family_name": "Shah"}),
        ],
        edges=[PatternEdge(edge_type="VISITED", from_var="a", to_var="b")],
    )
    without_condition = _pattern()
    missing = score_pattern(wanted, without_condition)
    assert missing.recall < 1.0 and missing.precision == 1.0
    extra = score_pattern(without_condition, wanted)
    assert extra.recall == 1.0 and extra.precision < 1.0


def test_a_directed_link_run_the_wrong_way_is_a_miss_and_an_undirected_one_is_not() -> None:
    forward = _pattern("VISITED", ("Person", "Organisation"))
    backward = PatternQuery(
        nodes=forward.nodes, edges=[PatternEdge(edge_type="VISITED", from_var="b", to_var="a")]
    )
    assert score_pattern(forward, backward).recall < 1.0
    assert "SHARED_CELL_WITH" in UNDIRECTED
    shared = _pattern("SHARED_CELL_WITH", ("Person", "Organisation"))
    shared_back = PatternQuery(
        nodes=shared.nodes,
        edges=[PatternEdge(edge_type="SHARED_CELL_WITH", from_var="b", to_var="a")],
    )
    assert score_pattern(shared, shared_back, undirected=UNDIRECTED).recall == 1.0
    assert score_pattern(shared, shared_back).recall < 1.0


def test_two_different_documents_need_two_not_one() -> None:
    case = next(c for c in ANSWERABLE if c.question.endswith("more than one report?"))
    assert case.expected is not None
    one_document = PatternQuery(
        nodes=case.expected.nodes[:2],
        edges=case.expected.edges[:1],
    )
    assert score_pattern(case.expected, one_document).recall < 1.0


def test_a_refusal_is_correct_only_when_refused() -> None:
    assert score_pattern(None, None).recall == 1.0
    assert score_pattern(None, _pattern()).recall == 0.0
    assert score_pattern(None, _pattern()).precision == 0.0
    assert score_pattern(_pattern(), None).recall == 0.0


# --- the gate, shown green and then red (rule 15) --------------------------------------------


async def test_the_right_pattern_for_every_question_scores_one_and_passes_the_gate() -> None:
    model = ScriptedModel(_right_answers(), otherwise=DECLINES)
    measured = await _measured(model)
    assert (measured["recall"], measured["precision"]) == (1.0, 1.0)
    assert _gate(1.0, 1.0, {CASE_ID: {PATTERN_CATEGORY: {"recall": 0.9}}}).status == "passed"


async def test_a_planted_wrong_pattern_fails_the_gate() -> None:
    """The planted violation: for every answerable question the model proposes `WRONG`, a pattern
    the Conduit accepts (it goes through the real proposer), and refuses the four it should. The
    gate, over the COMMITTED baseline (not a made-up one: over 0.9 it was red, over the committed
    0.568 it passed), must be red."""
    answers = {c.question: wire_of(WRONG) for c in ANSWERABLE}
    measured = await _measured(ScriptedModel(answers, otherwise=DECLINES))
    assert 0.40 < measured["recall"] < 0.45
    result = _gate(measured["recall"], measured["precision"])
    assert result.status == "failed"
    assert "constant-answer floor" in result.message


def _constant_recall(pattern: PatternQuery) -> float:
    """The recall of proposing `pattern` for every answerable question and refusing the rest."""
    return sum(
        score_pattern(
            c.expected, None if c.expected is None else pattern, undirected=UNDIRECTED
        ).recall
        for c in PID_ASK_TO_SEARCH_CASES
    ) / len(PID_ASK_TO_SEARCH_CASES)


async def test_the_best_constant_answer_fails_the_gate_at_the_committed_baseline() -> None:
    """The strongest answer that ignores the question and that the proposer can emit for every
    question (no `$selected_n` placeholder, which only a question about the selection is offered):
    the expected pattern that scores highest when proposed for every answerable question. Its recall
    (0.47) clears the recall floor (0.418), so the old gate passed it; the F1 floor is what fails
    it."""
    patterns = [
        c.expected
        for c in ANSWERABLE
        if c.expected and not any(n.node_id for n in c.expected.nodes)
    ]
    best = max(patterns, key=_constant_recall)
    measured = await _measured(
        ScriptedModel({c.question: wire_of(best) for c in ANSWERABLE}, otherwise=DECLINES)
    )
    assert measured["recall"] >= MEASURED["recall"] - PATTERN_RECALL_TOLERANCE, (
        "this plant clears the recall floor, as the original defect did"
    )
    result = _gate(measured["recall"], measured["precision"])
    assert result.status == "failed"
    assert "constant-answer floor" in result.message


def test_the_measured_model_still_passes_the_gate_at_the_committed_baseline() -> None:
    """Green half: the measured model (micro: recall 0.370, precision 0.927, F1 0.53) is above the
    recall floor and above the best constant answer's F1 (0.50), so the plants above are red
    because of the answers and not because the gate refuses all. It is within the 0.05 margin, which
    0.7.5 reports and does not fail (ADR-129 Amendment 7)."""
    result = _gate(MEASURED["recall"], MEASURED["precision"])
    assert result.status == "margin_short", result.message
    assert "within the margin" in result.message


async def test_refusing_everything_fails_the_gate() -> None:
    measured = await _measured(ScriptedModel({}, otherwise=DECLINES))
    assert measured["recall"] == pytest.approx(4 / 20)
    result = _gate(measured["recall"], measured["precision"])
    assert result.status == "failed"


async def test_a_pattern_for_a_question_that_must_be_refused_scores_zero() -> None:
    """The four refusals are in the mean: a model that answers them all loses 4 of 20."""
    answers = _right_answers()
    for case in REFUSED:
        answers[case.question] = wire_of(WRONG)
    recall = await _measured_recall(ScriptedModel(answers, otherwise=DECLINES))
    assert recall == pytest.approx(16 / 20)


async def test_the_measuring_loop_asks_every_question_every_run() -> None:
    model = ScriptedModel(_right_answers(), otherwise=DECLINES)
    scores = await run_pattern_cases(_proposer(model), PID_ASK_TO_SEARCH_CASES, ONTOLOGY, n_runs=3)
    assert model.asked == 60
    assert {len(runs) for runs in scores.values()} == {3}


def test_the_floor_is_the_baseline_less_the_tolerance_and_the_edge_is_inclusive() -> None:
    baseline = {CASE_ID: {PATTERN_CATEGORY: {"recall": 0.75}}}  # floor 0.5, exact in binary
    zero = PatternScore(precision=0.0, recall=0.0)  # no constant floor to speak of
    kwargs = {"tolerance": 0.25, "margin": 0.0, "best_constant": zero}
    assert _gate(0.49, 1.0, baseline, **kwargs).status == "failed"
    assert _gate(0.5, 1.0, baseline, **kwargs).status == "passed"
    assert _gate(0.99, 1.0, baseline, **kwargs).status == "passed"


def test_the_second_floor_is_the_best_constants_f1_plus_the_margin() -> None:
    constant = PatternScore(precision=0.5, recall=0.5)  # F1 0.5
    low = _gate(0.9, 0.5, margin=0.25, best_constant=constant, margin_fails=True)  # F1 0.643 < 0.75
    assert low.status == "failed" and "constant-answer floor" in low.message
    assert _gate(0.9, 0.9, margin=0.25, best_constant=constant).status == "passed"  # F1 0.9


def test_within_the_margin_is_reported_and_never_a_plain_pass() -> None:
    """ADR-129 Amendment 7 (R129 Q4): in 0.7.5 the margin is reported, not failed. An F1 above the
    best constant's but within the margin is its own status, so it is never read as a plain pass."""
    constant = PatternScore(precision=0.5, recall=0.5)  # F1 0.5
    within = _gate(0.9, 0.5, margin=0.25, best_constant=constant)  # F1 0.643 < 0.75
    assert within.status == "margin_short", within.message
    assert "within the margin" in within.message and "0.75" in within.message


def test_an_f1_no_higher_than_the_best_constants_fails_whatever_the_margin() -> None:
    """The margin relaxed must not let an answer that ignores the question through: an F1 at the
    best constant answer's fails even with no margin at all, and so does one below it."""
    constant = PatternScore(precision=0.5, recall=0.5)  # F1 0.5
    for margin in (0.0, 0.05):
        at = _gate(0.5, 0.5, margin=margin, best_constant=constant)  # F1 0.5, exactly
        assert at.status == "failed" and "constant-answer floor" in at.message, at.message
        below = _gate(0.45, 0.5, margin=margin, best_constant=constant)
        assert below.status == "failed", below.message


def test_with_the_margin_failing_within_it_fails() -> None:
    """The switch 0.7.6 turns back on with its own baseline (Amendment 7): the margin fails again."""
    constant = PatternScore(precision=0.5, recall=0.5)
    result = _gate(0.9, 0.5, margin=0.25, best_constant=constant, margin_fails=True)
    assert result.status == "failed" and "constant-answer floor" in result.message


def test_in_0_7_5_the_margin_does_not_fail() -> None:
    from tests.golden.harness import PATTERN_CONSTANT_MARGIN, PATTERN_MARGIN_FAILS

    assert (PATTERN_CONSTANT_MARGIN, PATTERN_MARGIN_FAILS) == (0.05, False)


def test_a_baseline_with_no_recall_is_not_yet_measured_and_never_a_pass() -> None:
    entry = BASELINE[CASE_ID][PATTERN_CATEGORY]
    assert set(entry) == {"precision", "recall"}  # the placeholder until the first measured run
    if entry["recall"] is None:
        result = _gate(1.0, 1.0)
        assert result.status == "not_yet_measured"
        assert "no recall yet" in result.message
    assert _gate(1.0, 1.0, {}).status == "not_yet_measured"
