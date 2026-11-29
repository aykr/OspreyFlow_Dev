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


def queue_of(alert_id: str) -> Ask:
    """What the page reads after a close, to open the next open alert in the person's queue (ADR-146 decision 6)."""
    return Ask(path=f"/v1/investigations/{_case(alert_id)}/alert-queue")


def goldens() -> list[Golden]:
    w1, w3, w2, d1 = "alert-wing-1", "alert-wing-3", "alert-wing-2", "alert-words-1"
    k1, kc = "alert-desk-1", "alert-desk-closed"
    h1 = "alert-harbour-1"
    d2, d4, d7, d12, d13, d14 = "alert-words-2", "alert-words-4", "alert-words-7", "alert-words-12", "alert-words-13", "alert-words-14"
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
        # RM1d2. Close a medium alert as a true match, then the next open alert of the queue; propose the close of a high one the case
        # shares; approve one's own proposal by hand (403 `own_change`); withdraw it; close a high alert its owner alone reads, at once;
        # close a dataset alert as someone who is not an Author of its home case (403).
        Golden("close", "closer", [
            *view(d2, "assignees"), *act(d2, "disposition", {"disposition": "true_positive", "reason": "Matched the bank's own record"}),
            queue_of(d2),
            *view(d12, "assignees"), *act(d12, "disposition", {"disposition": "false_positive", "reason": "A different person of the same name"}),
            queue_of(d12),
            *view(d12, "assignees"), *act(d12, "approve-close"), *view(d12, "assignees"),
            *act(d12, "send-back", {"reason": "I asked the wrong question"}), *view(d12, "assignees"),
            *view(d13), *act(d13, "disposition", {"disposition": "false_positive", "reason": "Not the number we hold"}), queue_of(d13),
            *view(d4, "assignees"), *act(d4, "disposition", {"disposition": "no_further_action", "reason": "Nothing more to do"}),
            *view(d4, "assignees"),
        ]),
        # RM1e. The desk team's lead suppresses one of its alerts: yesterday and 91 days ahead (the route's 422s), then a fortnight ahead;
        # a closed one of the team's (409). A member who is not the lead: no form, and one posted by hand refused (422).
        Golden("suppress", "suppressor", [
            *view(k1, "teams"), *act(k1, "suppress", {"until": "2026-11-22", "reason": "Waiting for the bank"}), *view(k1, "teams"),
            *act(k1, "suppress", {"until": "2027-02-22", "reason": "Waiting for the bank"}), *view(k1, "teams"),
            *act(k1, "suppress", {"until": "2026-12-07", "reason": "Waiting for the bank"}), *view(k1, "teams"),
            *view(kc, "teams"), *act(kc, "suppress", {"until": "2026-12-07", "reason": "Waiting for the bank"}), *view(kc, "teams"),
        ]),
        Golden("suppress", "desk-member", [
            *view(k1), *act(k1, "suppress", {"until": "2026-12-07", "reason": "Not mine to quiet"}), *view(k1),
        ]),
        # A second member decides two proposed closes: approves one, and sends the other back with a reason.
        Golden("close", "approver", [
            *view(d7, "assignees"), *act(d7, "approve-close"), queue_of(d7), *view(d12, "assignees"),
            *view(d14, "assignees"), *act(d14, "send-back", {"reason": "Look at the second account first"}), *view(d14, "assignees"),
        ]),
        # Catch-up, 29 November 2026: the harbour case's one alert closed, so the queue read after it holds no open alert (AL33).
        Golden("close", "harbour-closer", [
            *view(h1, "assignees"), *act(h1, "disposition", {"disposition": "true_positive", "reason": "Matched the bank's own record"}),
            queue_of(h1),
        ]),
    ]


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    return queue.answer(chosen, monkeypatch, ROUTE_ID)
