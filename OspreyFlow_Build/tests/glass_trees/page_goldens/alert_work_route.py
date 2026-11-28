"""Working an alert's goldens (slice RM1d1): a page's whole flow, a read, a write and the read again, run through the real routes in one
store, so the read after a write is what the write left (`alert_queue_route.answer` keeps one store for a golden's asks, and the golden
Conduit answers a request asked more than once in the order it was asked).

**Why one module for several routes.** A write's after-state lives in the store the write wrote to: computed apart, the address's and the
explanation's goldens could never show an alert claimed. So each flow is one golden, of one worker of its own (`claimer`, `assigner`,
`lead`, `member`), whose requests no other golden asks.

**What runs for real:** the claim, release, assign, assignees and alert-teams routes (`services/api/app.py`), each with its right
(`triage_alerts`), its place and its level (Editor: a Viewer's write is 403); `alert_queue.claim`, `release` and `assign` with every
refusal (409 `alert_moved_on`; 422 `assignment_refused` in its four sentences); the lead's tools (`_leads_today` over the team store);
the case's Editors and Authors by name. The stand-ins are the queue route's; the store's write is `QueueStore.set_queue_triage`, which
writes only an alert in the reader's queue scope and in an expected state.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import alert_queue_route as queue
from .shapes import Ask, Golden

ROUTE_ID = "alert-work-route"
CLOCK_MODULES: tuple[str, ...] = queue.CLOCK_MODULES

TEAM_ALERT = "alert-wing-team"


def _case(alert_id: str) -> str:
    return next(a.investigation_id for a in queue.everything() if a.id == alert_id)


def view(alert_id: str, *extra: str) -> list[Ask]:
    """What the page reads to draw an alert: its address, its explanation in its case, and any form's own read."""
    case = _case(alert_id)
    reads = {"assignees": f"/v1/investigations/{case}/alert-assignees", "teams": f"/v1/investigations/{case}/alert-teams"}
    return [Ask(path=f"/v1/alerts/{alert_id}"), Ask(path=f"/v1/investigations/{case}/alert-queue/{alert_id}"),
            *[Ask(path=reads[e]) for e in extra]]  # fmt: skip


def act(alert_id: str, action: str, body: dict[str, str] | None = None) -> list[Ask]:
    """A write as the page sends it: the address read first, as the person (the case it names is the one written to), then the write."""
    return [Ask(path=f"/v1/alerts/{alert_id}"),
            Ask(path=f"/v1/investigations/{_case(alert_id)}/alert-queue/{alert_id}/{action}", method="POST", json=body)]  # fmt: skip


def goldens() -> list[Golden]:
    w1, w3, w2, d1 = "alert-wing-1", "alert-wing-3", "alert-wing-2", "alert-words-1"
    return [
        # Claim, then release, an open alert; claim one someone else has claimed (409); give a team-shared alert to another (422).
        Golden("work", "claimer", [
            *view(w1, "assignees"), *act(w1, "claim"), *view(w1, "assignees"), *act(w1, "release"), *view(w1, "assignees"),
            *act(w3, "claim"), *view(w3, "assignees"), *act(w2, "assign", {"assignee": "analyst-lead"}), *view(w2),
        ]),
        # Give a case alert to a member of the case: someone who is not one (422), then Sam (an Editor of the words case).
        Golden("work", "assigner", [
            *view(d1, "assignees"), *act(d1, "assign", {"assignee": "analyst-official"}), *view(d1, "assignees"),
            *act(d1, "assign", {"assignee": "sam"}), *view(d1, "assignees"),
        ]),
        # The team's lead gives one of the team's alerts to a member of the team: someone who is not one (422), then the member.
        Golden("work", "lead", [
            *view(TEAM_ALERT, "teams"), *act(TEAM_ALERT, "assign", {"assignee": "analyst-official"}), *view(TEAM_ALERT, "teams"),
            *act(TEAM_ALERT, "assign", {"assignee": "analyst-member"}), *view(TEAM_ALERT, "teams"),
        ]),
        # A member who is not the lead: no lead's form, and a give posted by hand is refused (422).
        Golden("work", "member", [*view(TEAM_ALERT), *act(TEAM_ALERT, "assign", {"assignee": "analyst-lead"}), *view(TEAM_ALERT)]),
        # A Viewer of the case who holds `triage_alerts`: the write is refused for the level (403).
        Golden("work", "official-analyst", [*act(w1, "claim")]),
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
