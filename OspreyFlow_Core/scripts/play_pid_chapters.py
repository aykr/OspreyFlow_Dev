"""Plays the Prison Intelligence demo's chapter 9 and chapter 12 steps through the product's own
routes, each as the persona the run-sheet names (`DEMO_GUIDE.md` §8c and §8d; the owner's rulings
R237 and R238). Synthetic throughout (rule 9).

    python -m scripts.play_pid_chapters --api-url <internal url> --case <id> --dataset <id> \\
        [--chapter 9] [--chapter 12] [--timeout 1800]

Run in a one-shot container of the Conduit's own image inside the deployment's network, as the
seed's
mid-demo steps are (`seed_internal._mid_demo`): the checkout's `scripts/`, `packages/` and
`services/`
are mounted read-only, so this module needs no image rebuild. The data folder is mounted too, for
the
release of the files and the count of each file's rows.

**How it signs in as a persona with no secret in anyone's hands.** The Conduit's own confidential
client holds the identity provider's impersonation grant (ADR-043; `harness/realm.py`), which is
how a
folder watch runs as its owner. This module makes the same two requests the Conduit makes
(`principal_auth`'s `resolve_for_owner_detailed`: the client's own token, then an RFC 8693 exchange
with `subject_token`, for `requested_subject` the persona's username). The client's id, secret and
token address are read from the container's own environment (`OIDC_TOKEN_EXCHANGE_*`, which the
Conduit's own settings read); they are never taken from a file, never typed and never printed: a
refusal says what the identity provider said and nothing of the request. Each write is then an HTTP
request to the **running** Conduit, so the Conduit audits it as it audits a person's, by the
persona's id (`audit.record(principal=…)`), and the loads run in the Conduit's own scheduler. The
Conduit is never stopped here.

**What it does and does not do.** Chapter 9: the analyst hotlists the coordinator's number (*Only
me*); the engineer releases chapter 9's three files and resumes *Seized media*'s watch (H1), then
*Visit bookings*' (H2); then the rule, through the rule editor (ADR-146 Amendments 6 and 9): the
case's Author drafts `P1_SENTENCE` and runs *Test*, and an analyst who did not write it makes it
live, at once; and only then the engineer resumes *PIN phone first contacts*' watch (S1). The older
sentence route is never used: it refuses a rule for the case (409 `use_the_rule_editor`).
`--resume-from-rule` plays chapter 9 from that step, and only when the state is exactly the one a
stop at the rule leaves; `--continue-from-draft` does so from a saved draft of the rule (a stop at
*Test* or at *Deploy the rule* leaves one), reading the draft's test before testing again. The
Glass's words for the steps are **Save as a draft**, **Test over the last 30 days** and **Deploy the
rule** (`ruleDraftWords.ts:71`, `ruleEditorWords.ts:176`, `:180`).

Chapter 12: the engineer releases its three files and
resumes *Cameras*, *Vehicles and their keepers* and *Number-plate reads*, each after the one before
has run. It closes, proposes, approves and claims no alert (chapters 10 and 11 are not played), and
it never writes a store: every change is a route the product offers a person.

**Each step is checked before the next, and the first difference stops the run** (`Stop`). A load
must appear as a watch's run, succeeded, with none rejected, having read exactly the rows its file
holds; the alert queue, read as the analyst, must then hold exactly `EXPECTED_ALERTS`' first one,
two, three, in order; chapter 12's counts must be the run-sheet's. The hotlist cannot be undone and
a
rule raises a finding once, so a queue that already holds an alert, or a number already hotlisted,
is not played over: the first stops the run, the second is kept and not added again.

**What it cannot do:** set a case's domain packs. A case's packs come from its dataset's domain
model
(ADR-126 Amendment 2) and the case route refuses a change (409 `packs_from_the_model`), so a case
without NIEM stops the run, naming the Studio's Model tab.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from functools import partial
from pathlib import Path
from typing import Any

from demo_fixtures import pid_chapter12, pid_files, pid_monitoring, pid_plan

#: The persona, and the username the identity provider signs it in as (`harness.realm`'s demo
#: accounts).
PERSONAS: Mapping[str, str] = {
    "analyst": "osprey-demo-analyst",
    "engineer": "osprey-demo-engineer",
    "admin": "osprey-demo-admin",
}

#: Chapter 12's counts as the run-sheet gives them (`DEMO_GUIDE.md` §8d: nine cameras, 483 vehicles,
#: 25,307 reads): the files must hold these, and each load must read them.
RUN_SHEET_ROWS: Mapping[str, int] = {
    pid_chapter12.CAMERAS_FILE: 9,
    pid_chapter12.VEHICLES_FILE: 483,
    pid_chapter12.READS_FILE: 25_307,
}

COORDINATOR_NUMBER = pid_plan.COORDINATOR_NUMBER  # not written here: test_pid_plan (J2)
#: The rule editor's two people (ADR-146 Amendment 9): the case's Author writes and tests; another
#: holder of `deploy_rules` at the Editor level makes it live, never the writer (409
#: `rule_writer_cannot_deploy`). The demo analyst is that other person; no account or role is added.
RULE_WRITER = "admin"
RULE_DEPLOYER = "analyst"
#: The packs the demo's case must hold (the run-sheet's: `domains: ["niem"]`).
REQUIRED_PACK = "niem"
#: Chapter 9's files, in the order the seed lists them (`seed_pid.CHAPTER_9_FILES`).
CHAPTER_9_FILES = (
    pid_files.BATCH_2,
    pid_monitoring.VISIT_BOOKINGS,
    pid_monitoring.PIN_NEW_CONTACTS,
)

#: One transport for both the identity provider and the Conduit: (method, url, headers, body,
#: timeout)
#: to (status, body). The real one is `urlopen`; a test gives its own.
Http = Callable[[str, str, dict[str, str], bytes | None, float], tuple[int, bytes]]


class Stop(Exception):
    """A step or a check came out other than the run-sheet says: the run goes no further. The words
    say what was expected and what was found, and never a token, a secret or a request."""


def urlopen_http(
    method: str, url: str, headers: dict[str, str], body: bytes | None, timeout: float
) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310 - the deployment's own addresses
            return int(response.status), bytes(response.read())
    except urllib.error.HTTPError as error:
        return int(error.code), bytes(error.read())
    except (urllib.error.URLError, OSError) as error:
        raise Stop(
            f"{method} {urllib.parse.urlsplit(url).path}: "
            f"could not be reached ({type(error).__name__})"
        ) from error


@dataclass(frozen=True)
class Settings:
    """What the run is told. The secret is never shown: not by `repr`, `str` or a refusal."""

    token_url: str
    client_id: str
    client_secret: str = field(repr=False)
    api_url: str
    case_id: str
    dataset_id: str

    @classmethod
    def from_environment(
        cls, environ: Mapping[str, str], *, api_url: str, case_id: str, dataset_id: str
    ) -> Settings:
        names = (
            "OIDC_TOKEN_EXCHANGE_URL",
            "OIDC_TOKEN_EXCHANGE_CLIENT_ID",
            "OIDC_TOKEN_EXCHANGE_CLIENT_SECRET",
        )
        missing = [n for n in names if not environ.get(n)]
        if missing:
            raise Stop(
                f"this container's environment does not set {', '.join(missing)}: "
                "token exchange is not configured here"
            )
        return cls(
            token_url=environ[names[0]],
            client_id=environ[names[1]],
            client_secret=environ[names[2]],
            api_url=api_url.rstrip("/"), case_id=case_id, dataset_id=dataset_id,
        )  # fmt: skip


def _said(body: bytes) -> str:
    """What a service said it refused for, in its own words, and no more of its answer."""
    try:
        data = json.loads(body or b"{}")
    except ValueError:
        return "an answer that is not JSON"
    if isinstance(data, dict):
        detail = data.get("detail")
        if isinstance(detail, dict):
            data = detail
        code = data.get("error") or data.get("message") or ""
        words = data.get("error_description") or ""
        return f"{code}: {words}" if code and words else str(code or words or "no reason given")
    return "no reason given"


def exchange_token(http: Http, settings: Settings, username: str, *, timeout: float) -> str:
    """A bearer token for `username`, as the Conduit makes one for a watch's owner: the client's own
    token, which identifies the acting party, then RFC 8693 §2.1's exchange with it as
    `subject_token`
    (a real Keycloak refuses an exchange without one: `process/CLAUDE.md` rule 15's second worked
    example). A refusal names the user and what the identity provider said."""
    headers = {"Content-Type": "application/x-www-form-urlencoded"}

    def form(**fields: str) -> bytes:
        return urllib.parse.urlencode(
            {"client_id": settings.client_id, "client_secret": settings.client_secret, **fields}
        ).encode()

    status, body = http(
        "POST", settings.token_url, headers, form(grant_type="client_credentials"), timeout
    )
    if status != 200:
        raise Stop(
            f"the identity provider refused this client's own sign-in: {status} {_said(body)}"
        )
    own = json.loads(body)["access_token"]
    status, body = http(
        "POST", settings.token_url, headers,
        form(
            grant_type="urn:ietf:params:oauth:grant-type:token-exchange", subject_token=own,
            subject_token_type="urn:ietf:params:oauth:token-type:access_token",
            requested_subject=username,
            requested_token_type="urn:ietf:params:oauth:token-type:access_token",
        ),
        timeout,
    )  # fmt: skip
    if status != 200:
        raise Stop(
            f"the identity provider refused to sign in as {username}: {status} {_said(body)}"
        )
    return str(json.loads(body)["access_token"])


class Session:
    """The Conduit's routes, called as a persona. A token is fetched fresh for each persona after a
    minute, never kept longer (a token that outlived a revoked grant would hide it)."""

    TOKEN_LIFE = 60.0

    def __init__(
        self,
        http: Http,
        settings: Settings,
        *,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        poll_seconds: float = 10.0,
        timeout_seconds: float = 1800.0,
        request_timeout: float = 60.0,
    ) -> None:
        self.http = http
        self.settings = settings
        self.sleep = sleep
        self.clock = clock
        self.poll_seconds = poll_seconds
        self.timeout_seconds = timeout_seconds
        self.request_timeout = request_timeout
        self._tokens: dict[str, tuple[float, str]] = {}

    def token(self, persona: str) -> str:
        held = self._tokens.get(persona)
        if held is not None and self.clock() - held[0] < self.TOKEN_LIFE:
            return held[1]
        token = exchange_token(
            self.http, self.settings, PERSONAS[persona], timeout=self.request_timeout
        )
        self._tokens[persona] = (self.clock(), token)
        return token

    def call(
        self,
        persona: str,
        method: str,
        path: str,
        body: Any = None,
        *,
        ok: Sequence[int] = (200, 201, 202, 204),
    ) -> Any:
        headers = {"Authorization": f"Bearer {self.token(persona)}", "Accept": "application/json"}
        data = None if body is None else json.dumps(body).encode()
        if data is not None:
            headers["Content-Type"] = "application/json"
        status, answer = self.http(
            method, self.settings.api_url + path, headers, data, self.request_timeout
        )
        if status not in ok:
            raise Stop(
                f"{persona}: {method} {path.partition('?')[0]} was refused: "
                f"{status} {_said(answer)}"
            )
        return json.loads(answer) if answer else None


@dataclass(frozen=True)
class QueueRow:
    kind: str
    number: str
    text: str
    status: str = "open"


_NUMBER = re.compile(r"\+?\d[\d ]{8,}\d")


def _number_of(*texts: str) -> str:
    """The telephone number a row names, as digits in international form (a national and an
    international writing of one number are one)."""
    for text in texts:
        found = _NUMBER.search(text)
        if found:
            digits = re.sub(r"\D", "", found.group())
            return "44" + digits[1:] if digits.startswith("0") else digits
    return ""


#: The demo case's name, as the seed gives it (`seed_internal`'s `prison-intelligence` entry).
CASE_NAME = "Fenwick Moor throw-overs"


def find_case(session: Session, name: str) -> tuple[str, str]:
    """The case of that name and the one dataset it reads, as its Author lists them. Two cases of a
    name, or two datasets, stop the run: a hotlist and a rule cannot be taken back, so it never
    guesses."""
    cases = [
        c
        for c in session.call("admin", "GET", "/v1/investigations")
        if c["name"].casefold() == name.casefold()
    ]
    if not cases:
        raise Stop(f"the Author's case list holds no case named {name!r}")
    if len(cases) > 1:
        raise Stop(f"{len(cases)} cases are named {name!r}: name one by --case and --dataset")
    case_id = str(cases[0]["id"])
    datasets = session.call("admin", "GET", f"/v1/investigations/{case_id}/datasets")
    if len(datasets) != 1:
        raise Stop(
            f"the case reads {len(datasets)} datasets, not one: name its dataset by --dataset"
        )
    return case_id, str(datasets[0]["id"])


def read_queue(session: Session, persona: str, case_id: str) -> list[QueueRow]:
    """The case's whole alert queue as `persona` may read it, in the order raised."""
    rows = session.call(persona, "GET", f"/v1/investigations/{case_id}/alert-queue?status=all")
    found = []
    # In the order raised: the route answers by its own order, and the golden test sorts by
    # `created_at` too. A hotlist alert has no words or typology of its own (they are null), so it
    # is read from its summary, "A hotlisted identifier appeared: <the number>"
    # (`alert_queue.summary_of`).
    for row in sorted(rows, key=lambda r: r["alert"].get("created_at") or ""):
        alert = row["alert"]
        summary = row.get("summary") or ""
        kind = "sentence" if alert.get("typology") == "sentence" else str(row.get("kind", ""))
        found.append(
            QueueRow(
                kind,
                _number_of(alert.get("words") or "", summary),
                summary,
                str(alert.get("status", "open")),
            )
        )
    return found


def _same(rows: Sequence[QueueRow], expected: Sequence[pid_monitoring.ExpectedAlert]) -> bool:
    return [(r.kind, r.number) for r in rows] == [
        (e.kind, e.number.removeprefix("+")) for e in expected
    ]


class Chapters:
    """The two chapters, step by step, each checked, with what to report afterwards."""

    def __init__(
        self,
        session: Session,
        *,
        recipes: Mapping[str, str],
        file_rows: Mapping[str, int],
        release: Callable[[tuple[str, ...]], None],
        review_date: date,
        file_is_waiting: Callable[[str], bool] | None = None,
    ) -> None:
        self.file_is_waiting = file_is_waiting
        self.would_raise: int | None = None
        self.session = session
        self.recipes = recipes
        self.file_rows = file_rows
        self.release = release
        self.review_date = review_date
        self.steps: list[tuple[str, float]] = []
        self.counts: list[tuple[str, dict[str, int]]] = []

    # --- the pieces
    # ---------------------------------------------------------------------------------
    def _timed(self, label: str, work: Callable[[], Any]) -> Any:
        started = self.session.clock()
        done = work()
        self.steps.append((label, self.session.clock() - started))
        return done

    def _case(self) -> str:
        return self.session.settings.case_id

    def _snapshot(self, when: str) -> None:
        s = self.session
        queue = read_queue(s, "analyst", self._case())
        listed = s.call("analyst", "GET", f"/v1/investigations/{self._case()}/hotlists")["hotlists"]
        runs = sum(len(s.call("engineer", "GET", self._runs(r))) for r in self.recipes.values())
        self.counts.append((when, {"alerts": len(queue), "hotlists": len(listed), "runs": runs}))

    def _runs(self, recipe: str) -> str:
        return f"/v1/datasets/{self.session.settings.dataset_id}/ingest/recipes/{recipe}/runs"

    def check_the_case(self) -> None:
        """The case holds the NIEM pack, which the dataset's domain model gives it. Never set here:
        the route refuses a change of packs (409 `packs_from_the_model`)."""
        case = self.session.call("admin", "GET", f"/v1/investigations/{self._case()}")
        packs = list(case.get("domains") or [])
        if REQUIRED_PACK not in packs:
            raise Stop(
                f"the case's domain packs are {packs}, not {REQUIRED_PACK}: they come from its "
                "dataset's domain model, so set them on the Ingest Studio's Model tab "
                "(the case route refuses a change); nothing was played"
            )  # fmt: skip

    def _expect_alerts(self, after: str, expected: Sequence[pid_monitoring.ExpectedAlert]) -> None:
        rows = read_queue(self.session, "analyst", self._case())
        if not _same(rows, expected):
            raise Stop(
                f"after {after} the alert queue should hold "
                f"{[(e.kind, e.number) for e in expected]} "
                f"and holds {[(r.kind, '+' + r.number) for r in rows]}"
            )  # fmt: skip

    def _load(self, label: str, key: str, file: str) -> None:
        """Resumes one watch and waits for the run it makes: a watch's, succeeded, none rejected,
        reading exactly the file's rows."""
        s = self.session
        recipe = self.recipes[key]
        known = {run["run_id"] for run in s.call("engineer", "GET", self._runs(recipe))}
        s.call(
            "engineer",
            "POST",
            f"/v1/datasets/{s.settings.dataset_id}/ingest/recipes/{recipe}/schedule/resume",
        )
        started = s.clock()
        while True:
            fresh = [
                r
                for r in s.call("engineer", "GET", self._runs(recipe))
                if r["run_id"] not in known and r.get("trigger") == "watch"
            ]
            if fresh and fresh[0].get("outcome") != "running":
                break
            if s.clock() - started >= s.timeout_seconds:
                raise Stop(
                    f"{file}: no finished run appeared within {s.timeout_seconds:g} s "
                    f"of resuming {label}'s watch"
                )
            s.sleep(s.poll_seconds)
        run = fresh[0]
        if run["outcome"] != "succeeded":
            raise Stop(
                f"{file}: the run {run['outcome']}: {run.get('failure') or 'no reason given'}"
            )
        if run.get("rows_rejected"):
            raise Stop(f"{file}: the run rejected {run['rows_rejected']} row(s)")
        if run.get("rows_read") != self.file_rows[file]:
            raise Stop(
                f"{file}: the run read {run.get('rows_read'):,} rows, "
                f"but the file holds {self.file_rows[file]:,}"
            )

    # --- chapter 9
    # ----------------------------------------------------------------------------------
    def play_chapter_nine(self) -> None:
        s = self.session
        self.check_the_case()
        self._snapshot("before chapter 9")
        before = self.counts[-1][1]
        if before["alerts"]:
            raise Stop(
                f"the alert queue already holds {before['alerts']} alert(s): chapter 9 is played "
                "on a case with none, and nothing was changed"
            )
        hotlist = f"/v1/investigations/{self._case()}/hotlists"

        def hotlist_the_number() -> None:
            held = s.call("analyst", "GET", hotlist)["hotlists"]
            if any(_number_of(h["identifier"]) == _number_of(COORDINATOR_NUMBER) for h in held):
                # An entry cannot be removed: the first is kept and the number is never added again.
                return
            s.call(
                "analyst",
                "POST",
                hotlist,
                {
                    "identifier": COORDINATOR_NUMBER,
                    "review_date": self.review_date.isoformat(),
                    "audience": "only_me",
                },
            )

        self._timed("1 the analyst hotlists the coordinator's number (only me)", hotlist_the_number)
        entries = [
            h
            for h in s.call("analyst", "GET", hotlist)["hotlists"]
            if _number_of(h["identifier"]) == _number_of(COORDINATOR_NUMBER)
        ]
        if len(entries) != 1 or entries[0].get("audience") != "only_me":
            raise Stop(
                f"the coordinator's number should be hotlisted once, for the analyst alone, "
                f"and is {entries}"
            )
        self._timed(
            "2a the engineer releases chapter 9's three files",
            lambda: self.release(CHAPTER_9_FILES),
        )
        self._timed(
            "2b Seized media's watch resumed and its load run (H1)",
            lambda: self._load("Seized media", "comms", pid_files.BATCH_2),
        )
        self._expect_alerts("Seized media (H1)", pid_monitoring.EXPECTED_ALERTS[:1])
        self._timed(
            "3 Visit bookings' watch resumed and its load run (H2)",
            lambda: self._load("Visit bookings", "bookings", pid_monitoring.VISIT_BOOKINGS),
        )
        self._expect_alerts("the visit bookings (H2)", pid_monitoring.EXPECTED_ALERTS[:2])
        self._deploy_the_rule()
        self._play_the_pin_contacts()
        self._expect_alerts("PIN phone first contacts (S1)", pid_monitoring.EXPECTED_ALERTS)
        self._snapshot("after chapter 9")

    def _play_the_pin_contacts(self) -> None:
        self._timed(
            "6 PIN phone first contacts' watch resumed and its load run (S1)",
            lambda: self._load(
                "PIN phone first contacts", "contacts", pid_monitoring.PIN_NEW_CONTACTS
            ),
        )

    def _deploy_the_rule(self) -> None:
        """The rule through the rule editor's own routes, in the Glass's words: the Author **Saves
        as a draft** and runs **Test over the last 30 days**, and an analyst who did not write it
        presses **Deploy the rule**. Only after the bookings: deployed before them, the rule would
        flag the coordinator's number too. A draft and *Test* change no alert; deploying cannot be
        undone, so it is reached only when *Test* has answered a number, and the rule must then
        read as active before the PIN watch is resumed."""
        s = self.session
        rule = {
            "name": pid_monitoring.P1_RULE_NAME,
            "sentence": dict(pid_monitoring.P1_SENTENCE),
            "dataset_id": s.settings.dataset_id,
        }
        draft = self._timed(
            "4a the case's Author saves the rule as a draft",
            lambda: s.call(RULE_WRITER, "POST", f"{self._rules()}/drafts", rule),
        )
        rule_id = str(draft.get("id") or "")
        if not rule_id:
            raise Stop("the rule editor saved a draft but named no rule id: nothing was deployed")
        self._test_and_deploy(rule_id)

    def _rules(self) -> str:
        return f"/v1/investigations/{self._case()}/rules"

    def _test_and_deploy(self, rule_id: str, *, earlier: str | None = None) -> None:
        """Test, then the analyst's Deploy the rule, then the read-back. `earlier` words a draft's
        stored Test (from an earlier day): it is never reported as this run's answer, and is only
        named if Test is refused now, when nothing is deployed."""
        s = self.session
        rules = self._rules()
        try:
            answer = self._timed(
                "4b the case's Author tests the rule over the last 30 days",
                lambda: s.call(RULE_WRITER, "POST", f"{rules}/{rule_id}/test"),
            )
        except Stop as refused:
            if earlier is None:
                raise
            raise Stop(f"{refused}; {earlier}; the rule was not deployed") from refused
        would = answer.get("would_raise")
        if isinstance(would, bool) or not isinstance(would, int):
            raise Stop(
                f"Test answered would_raise {would!r}, not a number: the rule is a saved "
                "draft and was not deployed"
            )
        tested = would
        self.would_raise = tested
        self._timed(
            "4c an analyst who did not write it deploys the rule",
            lambda: s.call(RULE_DEPLOYER, "POST", f"{rules}/{rule_id}/make-live"),
        )
        listed = [r for r in s.call(RULE_WRITER, "GET", rules) if str(r.get("id")) == rule_id]
        if len(listed) != 1 or listed[0].get("status") != "active":
            raise Stop(
                f"after Deploy the rule it should read as active and reads as {listed}: "
                "the PIN watch was not resumed"
            )

    def _check_the_state_before_the_rule(self) -> None:
        """The state a stop at the rule leaves, apart from the rule itself: the hotlist, H1 and H2
        open, the PIN watch paused with its file waiting and never run. Nothing is written."""
        s = self.session
        self._snapshot("before the resume")
        hotlist = s.call("analyst", "GET", f"/v1/investigations/{self._case()}/hotlists")
        entries = [
            h
            for h in hotlist["hotlists"]
            if _number_of(h["identifier"]) == _number_of(COORDINATOR_NUMBER)
        ]
        if len(entries) != 1:
            raise Stop(
                f"the coordinator's number should be hotlisted once and is hotlisted "
                f"{len(entries)} time(s): nothing was changed"
            )
        if entries[0].get("audience") != "only_me":
            raise Stop(
                "the coordinator's hotlist entry should be for the analyst alone (only me) and is "
                f"for {entries[0].get('audience')!r}: nothing was changed"
            )
        rows = read_queue(s, "analyst", self._case())
        first_two = pid_monitoring.EXPECTED_ALERTS[:2]
        if not _same(rows, first_two):
            raise Stop(
                f"the alert queue should hold {[(e.kind, e.number) for e in first_two]} "
                f"and holds {[(r.kind, '+' + r.number) for r in rows]}: nothing was changed"
            )
        closed = [r.number for r in rows if r.status != "open"]
        if closed:
            raise Stop(f"the alerts for {closed} should be open and are not: nothing was changed")
        feeds = s.call("engineer", "GET", f"/v1/investigations/{self._case()}/data-feeds")
        feed = [f for f in feeds if f.get("recipe_id") == self.recipes["contacts"]]
        if len(feed) != 1 or not feed[0].get("paused"):
            raise Stop(
                "PIN phone first contacts' watch should be paused and its feed is "
                f"{feed}: nothing was changed"
            )
        if self.file_is_waiting is None or not self.file_is_waiting(
            pid_monitoring.PIN_NEW_CONTACTS
        ):
            raise Stop(
                f"{pid_monitoring.PIN_NEW_CONTACTS} should be waiting in the listed folder and "
                "cannot be seen there: nothing was changed"
            )
        ran = [
            r
            for r in s.call("engineer", "GET", self._runs(self.recipes["contacts"]))
            if r.get("trigger") == "watch"
        ]
        if ran:
            raise Stop(
                f"PIN phone first contacts' watch has already run {len(ran)} time(s): nothing was "
                "changed"
            )

    def _finish_chapter_nine(self) -> None:
        self._play_the_pin_contacts()
        self._expect_alerts("PIN phone first contacts (S1)", pid_monitoring.EXPECTED_ALERTS)

    def resume_chapter_nine_from_rule(self) -> None:
        """Chapter 9 from the rule on, after a stop there: only when the state is exactly the one a
        stop at the rule leaves (no rule yet), and never a step before it again. Everything is
        checked before anything is written."""
        s = self.session
        self._check_the_state_before_the_rule()
        named = [
            r
            for r in s.call(RULE_WRITER, "GET", f"/v1/investigations/{self._case()}/rules")
            if str(r.get("name", "")).casefold() == pid_monitoring.P1_RULE_NAME.casefold()
        ]
        if named:
            raise Stop(
                f"the case already holds a rule named {pid_monitoring.P1_RULE_NAME!r} "
                f"({named[0].get('status')}): nothing was changed"
            )
        self._deploy_the_rule()
        self._finish_chapter_nine()
        self._snapshot("after the resume")

    def continue_chapter_nine_from_draft(self) -> None:
        """Chapter 9 from a saved draft on, after a stop at *Test* or at *Deploy the rule*: the
        case holds the rule as a draft the admin wrote (not live, not retired), and nothing else
        differs from the state a stop at the rule leaves. The draft's stored test is read, then Test
        is run again (today's answer and time are the ones reported); a draft is never saved again
        or retired here."""
        s = self.session
        self._check_the_state_before_the_rule()
        named = [
            r
            for r in s.call(RULE_WRITER, "GET", self._rules())
            if str(r.get("name", "")).casefold() == pid_monitoring.P1_RULE_NAME.casefold()
        ]
        if len(named) != 1 or named[0].get("status") != "draft":
            raise Stop(
                f"the case should hold exactly one rule named {pid_monitoring.P1_RULE_NAME!r}, as "
                f"a saved draft, and holds {[(r.get('status')) for r in named]}: nothing was "
                "changed"
            )
        rule_id = str(named[0]["id"])
        draft = s.call(RULE_WRITER, "GET", f"{self._rules()}/{rule_id}/draft")
        me = s.call(RULE_WRITER, "GET", "/v1/me").get("id")
        if not draft or draft.get("proposed_by") != me:
            raise Stop(
                "the saved draft was not written by the case's Author (the admin) or cannot be "
                "read as a draft: nothing was changed"
            )
        count = draft.get("would_raise") if draft.get("tested_at") else None
        earlier = None
        if draft.get("tested_at"):
            readable = isinstance(count, int) and not isinstance(count, bool)
            said = str(count) if readable else "a count it may not read"
            earlier = f"the draft's Test of {draft['tested_at']} said {said}"
        self._test_and_deploy(rule_id, earlier=earlier)
        self._finish_chapter_nine()
        self._snapshot("after the continue")

    # --- chapter 12
    # ---------------------------------------------------------------------------------
    def play_chapter_twelve(self) -> None:
        # Before anything is released or resumed: the files must hold the run-sheet's counts.
        for file, expected in RUN_SHEET_ROWS.items():
            if self.file_rows[file] != expected:
                raise Stop(
                    f"{file} holds {self.file_rows[file]:,} rows, but the run-sheet says "
                    f"{expected:,}: nothing was released or resumed"
                )
        self._snapshot("before chapter 12")
        self._timed(
            "12a the engineer releases chapter 12's three files",
            lambda: self.release(pid_chapter12.CHAPTER_12_FILES),
        )
        for key, file, label in (
            ("cameras", pid_chapter12.CAMERAS_FILE, "Cameras"),
            ("vehicles", pid_chapter12.VEHICLES_FILE, "Vehicles and their keepers"),
            ("reads", pid_chapter12.READS_FILE, "Number-plate reads"),
        ):
            self._timed(
                f"12 {label}' watch resumed and its load run",
                partial(self._load, label, key, file),
            )
        self._snapshot("after chapter 12")

    # --- what to say afterwards
    # ---------------------------------------------------------------------
    def report(self) -> list[str]:
        lines = [
            f"{when}: " + ", ".join(f"{k} {v}" for k, v in counts.items())
            for when, counts in self.counts
        ]
        lines += [f"step {label} took {seconds:.1f} s" for label, seconds in self.steps]
        if self.would_raise is not None:
            lines.append(
                f"Test said the rule would raise {self.would_raise} alert(s) over the last 30 days"
            )
        return lines


# --- running it ----------------------------------------------------------------------------------


def _csv_rows(path: Path) -> int:
    """The data rows of a file, by the CSV reader (a quoted newline is not a row)."""
    import csv

    with path.open(newline="", encoding="utf-8") as handle:
        return sum(1 for _ in csv.reader(handle)) - 1


def main(
    argv: Sequence[str] | None = None,
    *,
    http: Http = urlopen_http,
    environ: Mapping[str, str] = os.environ,
) -> int:
    parser = argparse.ArgumentParser(prog="play_pid_chapters", description=__doc__.split("\n\n")[0])
    parser.add_argument("--api-url", required=True)
    parser.add_argument("--case", help="the case id; default: found by --case-name")
    parser.add_argument("--dataset", help="the dataset id; default: the one the case reads")
    parser.add_argument("--case-name", default=CASE_NAME)
    parser.add_argument(
        "--chapter",
        action="append",
        type=int,
        choices=(9, 12),
        help="repeat to play both; default both",
    )
    parser.add_argument(
        "--resume-from-rule",
        action="store_true",
        help="play chapter 9 from the rule on, only if the state is exactly the one a stop at the "
        "rule leaves; replays nothing before it",
    )
    parser.add_argument(
        "--continue-from-draft",
        action="store_true",
        help="play chapter 9 from a saved draft of the rule on (after a stop at Test or at Deploy "
        "the rule): the draft is read first, never saved again or retired",
    )
    parser.add_argument(
        "--timeout", type=float, default=1800.0, help="seconds to wait for each load"
    )
    parser.add_argument(
        "--data-root", type=Path, default=None, help="default: the seed's own ingest root"
    )
    args = parser.parse_args(list(sys.argv[1:] if argv is None else argv))
    if args.resume_from_rule and (args.chapter or [9]) != [9]:
        parser.error("--resume-from-rule resumes chapter 9 only: leave out --chapter 12")
    if args.continue_from_draft and (args.resume_from_rule or (args.chapter or [9]) != [9]):
        parser.error(
            "--continue-from-draft continues chapter 9 only, and not with --resume-from-rule "
            "or --chapter 12"
        )
    try:
        settings = Settings.from_environment(
            environ, api_url=args.api_url, case_id=args.case or "", dataset_id=args.dataset or ""
        )
        if not (args.case and args.dataset):
            found = find_case(Session(http, settings), args.case_name)
            settings = replace(
                settings, case_id=args.case or found[0], dataset_id=args.dataset or found[1]
            )
        from scripts import seed_pid  # the seed's own release, with its own guard
        from services.api.ingest_sources import ingest_root

        root = args.data_root or ingest_root()
        files = (*CHAPTER_9_FILES, *pid_chapter12.CHAPTER_12_FILES)
        file_rows = {
            f: _csv_rows(seed_pid.incoming_folder(root) / f)
            if (seed_pid.incoming_folder(root) / f).is_file()
            else _csv_rows(seed_pid.listed_folder(root) / f)
            for f in files
        }

        def release(names: tuple[str, ...]) -> None:
            seed_pid.require_resolution_off()
            print(seed_pid.release_files(root, names))

        recipes = {
            "comms": seed_pid.comms_recipe_id(),
            "bookings": seed_pid.recipe_id_of(pid_monitoring.BOOKINGS_RECIPE),
            "contacts": seed_pid.recipe_id_of(pid_monitoring.NEW_CONTACTS_RECIPE),
            **dict(
                zip(("cameras", "vehicles", "reads"), seed_pid.chapter_12_recipe_ids(), strict=True)
            ),
        }
        chapters = Chapters(
            Session(http, settings, timeout_seconds=args.timeout),
            recipes=recipes,
            file_rows=file_rows,
            release=release, review_date=date.today() + timedelta(days=365),
            file_is_waiting=lambda f: (seed_pid.listed_folder(root) / f).is_file(),
        )  # fmt: skip
        wanted = args.chapter or [9, 12]
        try:
            if args.continue_from_draft:
                chapters.continue_chapter_nine_from_draft()
            elif args.resume_from_rule:
                chapters.resume_chapter_nine_from_rule()
            elif 9 in wanted:
                chapters.play_chapter_nine()
            if 12 in wanted:
                chapters.play_chapter_twelve()
        finally:
            for line in chapters.report():
                print(line)
    except Stop as stopped:
        print(f"STOPPED: {stopped}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
