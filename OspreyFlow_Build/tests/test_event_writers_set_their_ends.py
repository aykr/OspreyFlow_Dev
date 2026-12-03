"""Lane a1 (ADR-010 Amendment 3 decision 5; rule 12): every writer of analytics events sets each event's ends'
handling, from the nodes as the graph store holds them.

An event whose ends are not set is read by no one (decision 3), so a writer that forgets them leaks nothing but
writes events nobody is ever shown: the demo's maps, timelines and trails go empty with no error. These cases are
what would fail if it did.

- `test_every_module_that_builds_events_sets_their_ends`: a new module that builds `EventRecord`s outside the
  adapters must say how it sets the ends (on the record, or through `with_end_handlings` / `with_stored_ends`), so
  a writer cannot be added without it. The planted case shows the check reads what it claims to.
- The pure writers, run directly: PaySim's and Enron's rows, the scenarios' sightings, the client-size loader's
  events file.

Synthetic data only."""

from __future__ import annotations

import ast
import json
from datetime import UTC, datetime
from pathlib import Path

from schemas.domain import Handling

CORE = Path(__file__).resolve().parents[2] / "OspreyFlow_Core"

#: Modules that build an `EventRecord` and are not writers: the adapters rebuild a stored row, the schema declares
#: the model.
NOT_WRITERS = {
    "packages/adapters/analytics_duckdb/adapter.py",
    "packages/adapters/analytics_clickhouse/adapter.py",
    "packages/schemas/analytics.py",
}

#: What a writer names to set the ends.
SETS_ENDS = ("source_handling", "with_end_handlings", "with_stored_ends")


def _builds_events(tree: ast.AST) -> bool:
    return any(
        isinstance(node, ast.Call)
        and (getattr(node.func, "id", None) == "EventRecord" or getattr(node.func, "attr", None) == "EventRecord")
        for node in ast.walk(tree)
    )


def _writers_without_ends(root: Path) -> list[str]:
    missing = []
    for path in sorted(root.rglob("*.py")):
        relative = path.relative_to(root).as_posix()
        if relative in NOT_WRITERS or "node_modules" in relative or relative.startswith(".venv"):
            continue
        text = path.read_text(encoding="utf-8")
        if "EventRecord(" not in text or not _builds_events(ast.parse(text)):
            continue
        if not any(word in text for word in SETS_ENDS):
            missing.append(relative)
    return missing


def test_every_module_that_builds_events_sets_their_ends() -> None:
    assert _writers_without_ends(CORE) == []


def test_the_check_flags_a_writer_that_builds_events_without_their_ends(tmp_path: Path) -> None:
    """Rule 15: a planted writer, in the shape the real ones have (a keyword call to `EventRecord`)."""
    (tmp_path / "pkg").mkdir()
    (tmp_path / "pkg" / "writer.py").write_text(
        "from schemas.analytics import EventRecord\n"
        "def write(h):\n"
        "    return EventRecord(event_id='e', edge_id='x', edge_type='T', source_id='a', target_id='b',\n"
        "                       occurred_at=None, investigation_scope='s', handling=h)\n",
        encoding="utf-8",
    )
    (tmp_path / "pkg" / "fine.py").write_text(
        "from schemas.analytics import EventRecord\n"
        "def write(h):\n"
        "    return EventRecord(event_id='e', edge_id='x', edge_type='T', source_id='a', target_id='b',\n"
        "                       occurred_at=None, investigation_scope='s', handling=h, source_handling=h,\n"
        "                       target_handling=h)\n",
        encoding="utf-8",
    )
    assert _writers_without_ends(tmp_path) == ["pkg/writer.py"]


def _h(classification: str = "OFFICIAL") -> Handling:
    return Handling(classification=classification, handling_code="P", owning_unit="unit-1", originator="unit-1")


def test_paysims_events_carry_the_datasets_handling_at_both_ends() -> None:
    """Every PaySim account is written at the dataset's one marking, whether or not it is in the graph sample; so
    is each end."""
    from demo_fixtures.paysim import PaysimRow, to_event

    row = PaysimRow(index=0, step=1, type="TRANSFER", amount=10.0, origin="C1", destination="C2",
                    is_fraud=True, is_flagged=False)  # fmt: skip
    event = to_event(row, investigation_scope="case-1", handling=_h())
    assert (event.source_handling, event.target_handling) == (_h(), _h())


def test_enrons_events_carry_the_datasets_handling_at_both_ends() -> None:
    from scripts.enron_mail import Message, Recipient, to_events

    message = Message(
        message_id="m-1", custodian="synthetic-a", folder="sent", sent_at=datetime(2001, 5, 1, tzinfo=UTC),
        sender="a@example.invalid", recipients=(Recipient(address="b@example.invalid", kind="to"),),
        subject="s", excerpt="e", truncated=False,
    )  # fmt: skip
    (event,) = to_events(message, investigation_scope="case-1", handling=_h())
    assert (event.source_handling, event.target_handling) == (_h(), _h())


def test_the_scenarios_sightings_carry_their_ends_as_written() -> None:
    """A sighting's ends are the handset and the place the scenarios write, each at its own written marking."""
    from scripts.seed_scenarios import build_everything, build_sighting_events

    nodes, edges, _ = build_everything()
    written = {n.id: n.handling for n in nodes}
    events = build_sighting_events(edges, investigation_scope="case-1", nodes=nodes)
    assert events
    for event in events:
        assert (event.source_handling, event.target_handling) == (written[event.source_id], written[event.target_id])


def test_the_client_size_events_carry_each_ends_planned_marking() -> None:
    from scripts import client_size_plan as plan
    from scripts.load_client_size import _handling, event_records, marking_of

    source = plan.SOURCES_BY_KEY["calls"]
    a, b = "cs-msisdn-0001", "cs-msisdn-0002"
    lines = [
        ",".join(plan.EVENT_COLUMNS).encode(),
        ",".join(["ev-1", "edge-1", "CALLED", a, b, "2026-01-01T00:00:00+00:00", "", "", "", "", "",
                  json.dumps({}).replace(",", ";")]).encode(),  # fmt: skip
    ]
    (event,) = event_records(source, iter(lines), scope="case-1", load_id="load-1")
    assert event.source_handling == _handling(marking_of(a).as_dict())
    assert event.target_handling == _handling(marking_of(b).as_dict())
