# ruff: noqa: E501
"""Playing the Prison Intelligence demo's chapters 9 and 12 through the product's own routes
(`scripts/play_pid_chapters.py`; the owner's rulings R237 and R238), against a fake IdP and a fake
Conduit. Synthetic throughout (rule 9); no secret is real: the one the fake IdP holds is a marker
the tests look for in everything the module says.

**The fakes model what the real things refuse, not only what they grant** (`process/CLAUDE.md` rule
15, its 24 September 2026 worked example). The IdP refuses a token exchange that omits
`subject_token` (RFC 8693 §2.1) or names a user it does not hold. The Conduit refuses what
`services/api/app.py` refuses:
- the hotlist create to a persona without `keep_watches` (the engineer): 403 `right_required`
  (`create_hotlist_route`, line 9149);
- the schedule resume to anyone but the source approver (`resume_recipe_schedule`, line 18936);
- the older sentence deploy to any rule for the case: 409 `use_the_rule_editor`
  (`deploy_rule_sentence`, `_refuse_outside_just_me`; ADR-146 Amendment 6 decision 10);
- the rule editor (ADR-146 Amendments 6 and 9, `app.py` 21559 to 21870): a draft and its *Test* only
  to the case's Author (403 `author_required`); *Make live* only to a holder of `deploy_rules` at
  the Editor level (403 otherwise), never to the person who wrote the draft (409
  `rule_writer_cannot_deploy`, `typology_rules.py:924`), and never before the draft is tested (409
  `rule_untested`);
- a change to a case's domain packs: 409 `packs_from_the_model` (`rename_investigation`, line 5275).

What each mistake would do, and the case that catches it (rule 12):
- a token exchange without `subject_token`, or one that prints the secret: `test_the_exchange_*`;
- the wrong case or dataset taken, where a name is held twice: `test_a_name_held_twice_*`;
- a case whose packs lack NIEM played regardless, or "fixed" by the refused PATCH:
`test_a_case_without_niem_*`;
- chapter 9 out of order, or an alert more or fewer: `test_chapter_nine_*`,
`test_a_rule_deployed_*`;
- a load that failed, was refused, rejected a row, read other than its file's rows, or never ran
going on:
  `test_a_failed_load_*`, `test_a_load_that_rejected_a_row_*`,
  `test_a_load_that_read_other_rows_*`, `test_a_load_that_never_runs_*`;
- a second hotlist for the number, or a start from a queue that is not empty: `test_the_number_*`,
  `test_a_queue_that_is_not_empty_*`;
- a step that closes, approves or disposes an alert: `test_the_module_has_no_route_that_closes_*`;
- chapter 12's three loads out of order, or its counts other than the run-sheet's:
`test_chapter_twelve_*`.
"""

from __future__ import annotations

import ast
import itertools
import json
import urllib.parse
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from scripts import play_pid_chapters as play

from demo_fixtures import pid_chapter12, pid_files, pid_monitoring, pid_plan

SECRET = "s3cr3t-NEVER-PRINT-4f1a"
NUMBER = pid_plan.COORDINATOR_NUMBER_E164  # test_pid_plan (J2): written nowhere else
RAW_NUMBER = pid_plan.COORDINATOR_NUMBER
S1_NUMBER = pid_plan.UNIDENTIFIED_NUMBER_E164  # test_pid_plan (J2): written nowhere else
CASE = "case-1"
CASE_NAME = "Fenwick Moor throw-overs"
DATASET = "dataset-1"
RECIPES = {
    "comms": "recipe-comms",
    "bookings": "recipe-bookings",
    "contacts": "recipe-contacts",
    "cameras": "recipe-cameras",
    "vehicles": "recipe-vehicles",
    "reads": "recipe-reads",
}
FILE_OF = {
    RECIPES["comms"]: pid_files.BATCH_2,
    RECIPES["bookings"]: pid_monitoring.VISIT_BOOKINGS,
    RECIPES["contacts"]: pid_monitoring.PIN_NEW_CONTACTS,
    RECIPES["cameras"]: pid_chapter12.CAMERAS_FILE,
    RECIPES["vehicles"]: pid_chapter12.VEHICLES_FILE,
    RECIPES["reads"]: pid_chapter12.READS_FILE,
}
ROWS = {
    pid_files.BATCH_2: 40,
    pid_monitoring.VISIT_BOOKINGS: 3,
    pid_monitoring.PIN_NEW_CONTACTS: 14,
    pid_chapter12.CAMERAS_FILE: 9,
    pid_chapter12.VEHICLES_FILE: 483,
    pid_chapter12.READS_FILE: 25_307,
}
USERS = {
    "osprey-demo-analyst": "analyst",
    "osprey-demo-engineer": "engineer",
    "osprey-demo-admin": "admin",
}


@dataclass
class Plan:
    """What the fake world does at each moment: set a field to make a load or a route go wrong."""

    domains: list[str] = field(default_factory=lambda: ["niem"])
    fail_run: str | None = None  # a recipe whose run fails
    rows_off: str | None = None  # a recipe whose run reads one row too few
    never_runs: str | None = None  # a recipe whose watch never takes its file
    newest_first: bool = False  # the queue answers in the reverse of the order raised
    rejects_a_row: str | None = None  # a recipe whose run rejects one row, though it reads them all
    extra_alert_on_bookings: bool = False  # as if the rule were already deployed
    queue_not_empty: bool = False
    would_raise: Any = 2  # what *Test* answers (30 days); anything but a number is a bad answer
    test_refused: bool = False  # Test answers 409 could_not_test (the Conduit's own time limit)
    rule_exists: bool = False  # a rule of the committed name is already in the case
    hotlist_exists: bool = False
    polls_before_run: int = 2
    other_cases: list[dict[str, str]] = field(
        default_factory=list
    )  # more cases the persona may list
    other_datasets: list[dict[str, str]] = field(
        default_factory=list
    )  # more datasets the case reads


@dataclass
class World:
    plan: Plan = field(default_factory=Plan)
    log: list[tuple[str, str, str]] = field(default_factory=list)  # (persona, method, path)
    idp_calls: list[dict[str, str]] = field(default_factory=list)
    released: set[str] = field(default_factory=set)
    resumed: list[str] = field(default_factory=list)
    runs: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    waiting: dict[str, int] = field(default_factory=dict)
    alerts: list[dict[str, Any]] = field(default_factory=list)
    hotlists: list[dict[str, Any]] = field(default_factory=list)
    rule_deployed: bool = False
    rule: dict[str, Any] | None = (
        None  # the rule editor's one rule: id, name, writer, tested, status
    )
    now: float = 0.0

    def __post_init__(self) -> None:
        if self.plan.hotlist_exists:
            self.hotlists.append(
                {"id": "h-old", "identifier": RAW_NUMBER, "audience": "only_me"}
            )
        if self.plan.queue_not_empty:
            self.alerts.append(_alert("hotlist", NUMBER, owner=True))
        if self.plan.rule_exists:
            self.rule = {
                "id": "rule-old", "name": pid_monitoring.P1_RULE_NAME, "writer": "admin",
                "tested": True, "status": "active",
            }  # fmt: skip

    # --- the transport the module is given ----------------------------------------------------
    def http(
        self, method: str, url: str, headers: dict[str, str], body: bytes | None, timeout: float
    ) -> tuple[int, bytes]:
        if url.startswith("https://idp.test/"):
            return self._idp(body)
        persona = self._persona(headers)
        path = url.removeprefix("https://api.test")
        self.log.append((persona, method, path))
        status, payload = self._conduit(persona, method, path, json.loads(body) if body else None)
        return status, json.dumps(payload).encode()

    def _idp(self, body: bytes | None) -> tuple[int, bytes]:
        form = {k: v[0] for k, v in urllib.parse.parse_qs((body or b"").decode()).items()}
        self.idp_calls.append(
            {k: ("<secret>" if k == "client_secret" else v) for k, v in form.items()}
        )
        if form.get("client_secret") != SECRET:
            return 401, b'{"error":"unauthorized_client"}'
        if form["grant_type"] == "client_credentials":
            return 200, b'{"access_token":"cc-token"}'
        if form.get("subject_token") != "cc-token":
            # What a real Keycloak does with the request this code once sent (24 September 2026).
            return (
                403,
                b'{"error":"access_denied","error_description":"Client not allowed to exchange"}',
            )
        who = form.get("requested_subject", "")
        if who not in USERS:
            return 400, b'{"error":"invalid_request","error_description":"User not found"}'
        return 200, json.dumps({"access_token": f"tok:{USERS[who]}"}).encode()

    @staticmethod
    def _persona(headers: dict[str, str]) -> str:
        token = headers.get("Authorization", "").removeprefix("Bearer ")
        return token.removeprefix("tok:") if token.startswith("tok:") else "nobody"

    # --- the Conduit's routes and their refusals ----------------------------------------------
    def _conduit(self, who: str, method: str, path: str, body: Any) -> tuple[int, Any]:  # noqa: C901
        route, _, query = path.partition("?")
        if who == "nobody":
            return 401, {"detail": "not signed in"}
        if route == f"/v1/investigations/{CASE}":
            if method == "PATCH":
                return 409, {"detail": {"error": "packs_from_the_model"}}
            return 200, {"id": CASE, "name": CASE_NAME, "domains": self.plan.domains}
        if route == "/v1/investigations":
            return 200, [{"id": CASE, "name": CASE_NAME}, *self.plan.other_cases]
        if route == f"/v1/investigations/{CASE}/datasets":
            return 200, [
                {"id": DATASET, "name": "Prison Intelligence Dataset"},
                *self.plan.other_datasets,
            ]
        if route == f"/v1/investigations/{CASE}/hotlists":
            if who == "engineer":
                return 403, {"detail": {"error": "right_required", "right": "keep_watches"}}
            if method == "POST":
                self.hotlists.append(
                    {
                        "id": f"h-{len(self.hotlists)}",
                        **body,
                        "audience": body.get("audience") or "only_me",
                    }
                )
                return 201, self.hotlists[-1]
            return 200, {"hotlists": self.hotlists}
        if route == f"/v1/investigations/{CASE}/alert-queue":
            rows = [a for a in self.alerts if a["_owner_only"] is False or who == "analyst"]
            return 200, rows[::-1] if self.plan.newest_first else rows
        if route == f"/v1/investigations/{CASE}/rules/sentence" and method == "POST":
            # Since ADR-146 Amendment 6 decision 10: a rule for the case is the rule editor's.
            if body["sentence"].get("scope") != "just_me":
                return 409, {"detail": {"error": "use_the_rule_editor"}}
            return 201, {"id": "rule-just-me", "name": body["name"], "status": "active"}
        if route == "/v1/me":
            return 200, {"id": f"id-{who}"}
        if (
            self.rule is not None
            and route == f"/v1/investigations/{CASE}/rules/{self.rule['id']}/draft"
        ):
            if self.rule["status"] != "draft":
                return 200, None
            return 200, {
                "version": 1,
                "proposed_by": f"id-{self.rule['writer']}",
                "tested_at": "2026-12-10T20:00:00Z" if self.rule["tested"] else None,
                "tested_by": f"id-{self.rule['tested_by']}" if self.rule["tested"] else None,
                # Rule 7: the count is told to the person who tested, and to no one else.
                "would_raise": self.rule.get("would_raise")
                if self.rule.get("tested_by") == who
                else None,
            }
        if route == f"/v1/investigations/{CASE}/rules" and method == "GET":
            return 200, ([] if self.rule is None else [self._rule_view()])
        if route == f"/v1/investigations/{CASE}/rules/drafts" and method == "POST":
            if who != "admin":  # `author_rules` at the case's Author level: the demo admin
                return 403, {"detail": {"error": "author_required"}}
            self.rule = {"id": "rule-1", "name": body["name"], "writer": who, "tested": False,
                         "status": "draft", "body": body}  # fmt: skip
            return 201, self._rule_view()
        if (
            self.rule is not None
            and route == f"/v1/investigations/{CASE}/rules/{self.rule['id']}/test"
        ):
            if who != "admin":
                return 403, {"detail": {"error": "author_required"}}
            if self.plan.test_refused:
                return 409, {"detail": {"error": "could_not_test"}}
            self.rule["tested"] = True
            self.rule["tested_by"] = who
            self.rule["would_raise"] = self.plan.would_raise
            return 200, {"rule_id": self.rule["id"], "version": 1, "days": 30,
                         "would_raise": self.plan.would_raise, "words": "would raise some"}  # fmt: skip
        if (
            self.rule is not None
            and route == f"/v1/investigations/{CASE}/rules/{self.rule['id']}/make-live"
        ):
            if who not in {"analyst", "admin"}:  # `deploy_rules` at the Editor level
                return 403, {"detail": {"error": "right_required", "right": "deploy_rules"}}
            if self.rule["writer"] == who:  # the writer never deploys, whatever they hold
                return 409, {"detail": {"error": "rule_writer_cannot_deploy"}}
            if not self.rule["tested"]:
                return 409, {"detail": {"error": "rule_untested"}}
            self.rule["status"] = "active"
            self.rule_deployed = True
            return 200, self._rule_view()
        if route == f"/v1/investigations/{CASE}/data-feeds":
            return 200, [
                {"recipe_id": r, "label": r, "paused": r not in self.resumed}
                for r in RECIPES.values()
            ]
        for recipe, file in FILE_OF.items():
            base = f"/v1/datasets/{DATASET}/ingest/recipes/{recipe}"
            if route == f"{base}/schedule/resume":
                if who != "engineer":
                    return 403, {"detail": {"error": "studio_role_required"}}
                self.resumed.append(recipe)
                if file in self.released and recipe != self.plan.never_runs:
                    self.waiting[recipe] = self.plan.polls_before_run
                return 200, {"recipe_id": recipe}
            if route == f"{base}/runs":
                if recipe in self.waiting:
                    self.waiting[recipe] -= 1
                    if self.waiting[recipe] <= 0:
                        del self.waiting[recipe]
                        self._load(recipe, file)
                return 200, self.runs.get(recipe, [])
        return 404, {"detail": "no such route"}

    def _rule_view(self) -> dict[str, Any]:
        assert self.rule is not None
        return {k: self.rule[k] for k in ("id", "name", "status")}

    def _load(self, recipe: str, file: str) -> None:
        failed = recipe == self.plan.fail_run
        rows = ROWS[file] - (1 if recipe == self.plan.rows_off else 0)
        self.runs.setdefault(recipe, []).append(
            {
                "run_id": f"run-{recipe}",
                "trigger": "watch",
                "outcome": "failed" if failed else "succeeded",
                "rows_read": rows,
                "rows_rejected": 1 if recipe == self.plan.rejects_a_row else 0,
                "nodes_created": rows,
                "edges_created": rows,
                "run_as": "osprey-demo-engineer",
                "failure": "boom" if failed else None,
            }
        )
        if failed:
            return
        if file == pid_files.BATCH_2 and self.hotlists:
            self.alerts.append(_alert("hotlist", NUMBER, owner=True))
        if file == pid_monitoring.VISIT_BOOKINGS:
            if self.hotlists:
                self.alerts.append(_alert("hotlist", NUMBER, owner=True))
            if self.plan.extra_alert_on_bookings:
                self.alerts.append(_alert("sentence", NUMBER, owner=False))
        if file == pid_monitoring.PIN_NEW_CONTACTS and self.rule_deployed:
            self.alerts.append(_alert("sentence", S1_NUMBER, owner=False))

    # --- what the module is given besides the transport ---------------------------------------
    def release(self, files: tuple[str, ...]) -> None:
        self.log.append(("engineer", "RELEASE", ",".join(files)))
        self.released.update(files)

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def clock(self) -> float:
        return self.now


_STAMP = itertools.count(1)


def _alert(kind: str, number: str, *, owner: bool) -> dict[str, Any]:
    """A queue row as `alert_queue.summary_of` words it: a hotlist alert has no words or typology of
    its own and is said as "A hotlisted identifier appeared: <the node's value_normalised>"; a rule's
    is its sentence's own words, which lead with the number (the golden test's S1)."""
    hotlist = kind == "hotlist"
    words = (
        None
        if hotlist
        else f"{number} (Endpoint): within 2 step(s) of Device 4cb2a1. When an Endpoint is near a Device"
    )
    return {
        "alert": {
            "id": f"a-{kind}-{number}",
            "typology": None if hotlist else "sentence",
            "words": words,
            "status": "open",
            "created_at": f"2026-12-10T12:00:{next(_STAMP):02d}Z",
        },
        "summary": f"A hotlisted identifier appeared: {number}" if hotlist else str(words),
        "kind": kind,
        "severity": "high",
        "_owner_only": owner,
    }


def settings() -> play.Settings:
    return play.Settings(
        token_url="https://idp.test/token", client_id="osprey-conduit", client_secret=SECRET,
        api_url="https://api.test", case_id=CASE, dataset_id=DATASET,
    )  # fmt: skip


def session(world: World) -> play.Session:
    return play.Session(
        world.http,
        settings(),
        sleep=world.sleep,
        clock=world.clock,
        poll_seconds=5,
        timeout_seconds=60,
    )


def plays(world: World) -> play.Chapters:
    return play.Chapters(
        session(world), recipes=RECIPES, file_rows=ROWS, release=world.release, review_date=date(2026, 12, 31),
    )  # fmt: skip


# --- the token exchange ---------------------------------------------------------------------------


def test_the_exchange_sends_the_subject_token_and_the_persona_signs_in_as_that_persona() -> None:
    world = World()
    token = play.exchange_token(world.http, settings(), "osprey-demo-analyst", timeout=5)
    assert token == "tok:analyst"
    first, second = world.idp_calls
    assert first["grant_type"] == "client_credentials"
    assert second["subject_token"] == "cc-token", "RFC 8693 §2.1: the subject token is required"
    assert second["requested_subject"] == "osprey-demo-analyst"


def test_the_exchange_for_a_user_the_idp_does_not_hold_stops_and_the_words_hold_no_secret() -> None:
    with pytest.raises(play.Stop) as stopped:
        play.exchange_token(World().http, settings(), "osprey-demo-nobody", timeout=5)
    assert SECRET not in str(stopped.value) and "cc-token" not in str(stopped.value)
    assert "osprey-demo-nobody" in str(stopped.value)


def test_the_exchange_never_shows_the_secret_in_its_settings_or_its_words() -> None:
    assert SECRET not in repr(settings()) and SECRET not in str(settings())
    wrong = play.Settings(
        token_url="https://idp.test/token", client_id="osprey-conduit", client_secret="wrong-" + SECRET,
        api_url="https://api.test", case_id=CASE, dataset_id=DATASET,
    )  # fmt: skip
    with pytest.raises(play.Stop) as stopped:
        play.exchange_token(World().http, wrong, "osprey-demo-analyst", timeout=5)
    assert SECRET not in str(stopped.value)


def test_the_settings_are_read_from_the_environment_and_a_missing_one_is_named_without_a_value() -> (
    None
):
    env = {
        "OIDC_TOKEN_EXCHANGE_URL": "https://idp.test/token", "OIDC_TOKEN_EXCHANGE_CLIENT_ID": "osprey-conduit",
        "OIDC_TOKEN_EXCHANGE_CLIENT_SECRET": SECRET,
    }  # fmt: skip
    got = play.Settings.from_environment(
        env, api_url="https://api.test", case_id=CASE, dataset_id=DATASET
    )
    assert got.client_secret == SECRET
    with pytest.raises(play.Stop) as stopped:
        play.Settings.from_environment(
            {**env, "OIDC_TOKEN_EXCHANGE_CLIENT_SECRET": ""},
            api_url="x",
            case_id=CASE,
            dataset_id=DATASET,
        )
    assert "OIDC_TOKEN_EXCHANGE_CLIENT_SECRET" in str(stopped.value) and SECRET not in str(
        stopped.value
    )


# --- finding the case ----------------------------------------------------------------------------


def test_the_case_and_its_dataset_are_found_by_the_name_the_seed_gives_the_case() -> None:
    world = World()
    assert play.find_case(session(world), CASE_NAME) == (CASE, DATASET)
    assert all(persona == "admin" for persona, _, _ in world.log), "listed as the case's Author"


def test_a_name_held_twice_or_a_case_with_two_datasets_stops_rather_than_guesses() -> None:
    twice = World(Plan(other_cases=[{"id": "case-2", "name": CASE_NAME.upper()}]))
    with pytest.raises(play.Stop) as stopped:
        play.find_case(session(twice), CASE_NAME)
    assert "2 cases" in str(stopped.value)
    two = World(Plan(other_datasets=[{"id": "dataset-2", "name": "Another"}]))
    with pytest.raises(play.Stop) as stopped:
        play.find_case(session(two), CASE_NAME)
    assert "2 datasets" in str(stopped.value)
    none = World()
    with pytest.raises(play.Stop) as stopped:
        play.find_case(session(none), "No such case")
    assert "no case named" in str(stopped.value)


# --- before chapter 9 -----------------------------------------------------------------------------


def test_a_case_without_niem_stops_and_is_never_patched() -> None:
    world = World(Plan(domains=["pole"]))
    with pytest.raises(play.Stop) as stopped:
        plays(world).check_the_case()
    assert "niem" in str(stopped.value) and "Model tab" in str(stopped.value)
    assert not [e for e in world.log if e[1] == "PATCH"], (
        "the route refuses it (409): the Studio's Model tab sets the packs"
    )


def test_a_case_with_niem_passes_and_is_read_as_its_author() -> None:
    world = World()
    plays(world).check_the_case()
    assert world.log == [("admin", "GET", f"/v1/investigations/{CASE}")]


def test_a_queue_that_is_not_empty_stops_before_anything_is_changed() -> None:
    world = World(Plan(queue_not_empty=True))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert "already" in str(stopped.value)
    assert not [e for e in world.log if e[1] in {"POST", "RELEASE"}]


# --- chapter 9 ------------------------------------------------------------------------------------


def test_chapter_nine_plays_in_the_run_sheets_order_as_each_persona_and_raises_exactly_the_three_alerts() -> (
    None
):
    world = World()
    plays(world).play_chapter_nine()
    steps = [
        (
            p,
            m,
            r.split("/v1/")[-1]
            .replace(f"investigations/{CASE}/", "")
            .replace(f"datasets/{DATASET}/ingest/recipes/", ""),
        )
        for p, m, r in world.log
        if m in {"POST", "RELEASE"}
    ]
    assert steps == [
        ("analyst", "POST", "hotlists"),
        (
            "engineer",
            "RELEASE",
            f"{pid_files.BATCH_2},{pid_monitoring.VISIT_BOOKINGS},{pid_monitoring.PIN_NEW_CONTACTS}",
        ),
        ("engineer", "POST", "recipe-comms/schedule/resume"),
        ("engineer", "POST", "recipe-bookings/schedule/resume"),
        ("admin", "POST", "rules/drafts"),
        ("admin", "POST", "rules/rule-1/test"),
        ("analyst", "POST", "rules/rule-1/make-live"),
        ("engineer", "POST", "recipe-contacts/schedule/resume"),
    ]
    queue = play.read_queue(session(world), "analyst", CASE)
    assert [(q.kind, q.number) for q in queue] == [
        (e.kind, e.number.removeprefix("+")) for e in pid_monitoring.EXPECTED_ALERTS
    ]


def test_chapter_nine_reads_the_queue_in_the_order_the_alerts_were_raised_whatever_order_it_answers_in() -> (
    None
):
    world = World(Plan(newest_first=True))
    plays(world).play_chapter_nine()
    queue = play.read_queue(session(world), "analyst", CASE)
    assert [(q.kind, q.number) for q in queue] == [
        (e.kind, e.number.removeprefix("+")) for e in pid_monitoring.EXPECTED_ALERTS
    ]


def test_chapter_nine_drafts_the_committed_sentence_by_name_in_the_cases_dataset() -> None:
    world = World()
    seen: list[Any] = []
    original = world.http

    def spy(
        method: str, url: str, headers: dict[str, str], body: bytes | None, timeout: float
    ) -> tuple[int, bytes]:
        if url.endswith("/rules/drafts"):
            seen.append(json.loads(body or b"{}"))
        return original(method, url, headers, body, timeout)

    chapters = play.Chapters(play.Session(spy, settings(), sleep=world.sleep, clock=world.clock, poll_seconds=5, timeout_seconds=60),
                             recipes=RECIPES, file_rows=ROWS, release=world.release, review_date=date(2026, 12, 31))  # fmt: skip
    chapters.play_chapter_nine()
    assert seen == [
        {
            "name": pid_monitoring.P1_RULE_NAME,
            "sentence": dict(pid_monitoring.P1_SENTENCE),
            "dataset_id": DATASET,
        }
    ]


def test_a_rule_deployed_before_the_bookings_would_raise_one_more_and_the_run_stops_there() -> None:
    world = World(Plan(extra_alert_on_bookings=True))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert "bookings" in str(stopped.value).lower() or pid_monitoring.VISIT_BOOKINGS in str(
        stopped.value
    )
    assert not world.rule_deployed, "the rule is deployed only after the bookings' alert is checked"
    assert "recipe-contacts" not in world.resumed


def test_a_failed_load_stops_the_run_and_nothing_after_it_is_done() -> None:
    world = World(Plan(fail_run=RECIPES["bookings"]))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert "failed" in str(stopped.value) and "boom" in str(stopped.value)
    assert not world.rule_deployed and "recipe-contacts" not in world.resumed


def test_a_load_that_read_other_rows_than_its_file_holds_stops() -> None:
    world = World(Plan(rows_off=RECIPES["comms"]))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert (
        "rows" in str(stopped.value) and "39" in str(stopped.value) and "40" in str(stopped.value)
    )
    assert "recipe-bookings" not in world.resumed


def test_a_load_that_rejected_a_row_stops_though_it_read_them_all() -> None:
    world = World(Plan(rejects_a_row=RECIPES["bookings"]))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert "rejected 1 row" in str(stopped.value)
    assert not world.rule_deployed and "recipe-contacts" not in world.resumed


def test_a_load_that_never_runs_stops_at_the_timeout_and_says_which() -> None:
    world = World(Plan(never_runs=RECIPES["comms"]))
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert pid_files.BATCH_2 in str(stopped.value) and "60" in str(stopped.value)
    assert world.now >= 60


def test_the_number_is_not_hotlisted_a_second_time() -> None:
    world = World(Plan(hotlist_exists=True))
    plays(world).play_chapter_nine()
    assert not [
        e for e in world.log if e == ("analyst", "POST", f"/v1/investigations/{CASE}/hotlists")
    ]


def test_the_hotlist_is_only_mine_and_listed_once_afterwards() -> None:
    world = World()
    plays(world).play_chapter_nine()
    (entry,) = world.hotlists
    assert entry["identifier"] == RAW_NUMBER and entry["audience"] == "only_me"
    assert entry["review_date"] == "2026-12-31"


def test_the_module_has_no_route_that_closes_proposes_or_approves_an_alert() -> None:
    source = (Path(play.__file__)).read_text(encoding="utf-8")
    strings = {
        n.value
        for n in ast.walk(ast.parse(source))
        if isinstance(n, ast.Constant) and isinstance(n.value, str)
    }
    routes = [
        s for s in strings if s.startswith("/")
    ]  # a route or a piece of one (f-strings split them); not a docstring that mentions one
    assert len(routes) >= 4, "the scan reads the module's own routes"
    for forbidden in ("dispose", "approve", "close", "decide", "claim", "retire"):
        assert not [r for r in routes if forbidden in r], forbidden
    world = World()
    plays(world).play_chapter_nine()
    assert not [
        e for e in world.log if any(w in e[2] for w in ("dispose", "approve", "close", "decide"))
    ]


def test_a_persona_without_the_right_is_refused_by_the_fake_as_the_real_route_refuses() -> None:
    """The fake's own refusals, held here so a fake that grants everything cannot hide a wrong persona."""
    world = World()
    s = session(world)
    for persona, method, path, status in [
        ("engineer", "POST", f"/v1/investigations/{CASE}/hotlists", 403),
        (
            "analyst",
            "POST",
            f"/v1/datasets/{DATASET}/ingest/recipes/recipe-comms/schedule/resume",
            403,
        ),
        ("analyst", "POST", f"/v1/investigations/{CASE}/rules/drafts", 403),
        ("admin", "PATCH", f"/v1/investigations/{CASE}", 409),
        # The older sentence route refuses a rule for the case, whoever asks (Amendment 6).
        ("admin", "POST", f"/v1/investigations/{CASE}/rules/sentence", 409),
    ]:
        with pytest.raises(play.Stop) as stopped:
            s.call(persona, method, path, {"name": "x", "sentence": {"scope": "this_case"}})
        assert str(status) in str(stopped.value)


def test_the_command_without_the_exchange_settings_stops_naming_them_and_prints_no_secret(
    capsys: pytest.CaptureFixture[str],
) -> None:
    world = World()
    status = play.main(
        ["--api-url", "https://api.test", "--case", CASE, "--dataset", DATASET],
        http=world.http,
        environ={"OIDC_TOKEN_EXCHANGE_CLIENT_SECRET": SECRET},
    )
    shown = capsys.readouterr()
    assert status == 1
    assert "OIDC_TOKEN_EXCHANGE_URL" in shown.err and "OIDC_TOKEN_EXCHANGE_CLIENT_ID" in shown.err
    assert SECRET not in shown.err and SECRET not in shown.out
    assert world.log == [] and world.idp_calls == [], "nothing was asked of anyone"


# --- chapter 12 -----------------------------------------------------------------------------------


def test_chapter_twelve_loads_the_cameras_then_the_vehicles_then_the_reads_each_after_the_one_before() -> (
    None
):
    world = World()
    plays(world).play_chapter_twelve()
    posts = [e for e in world.log if e[1] in {"POST", "RELEASE"}]
    assert posts == [
        ("engineer", "RELEASE", ",".join(pid_chapter12.CHAPTER_12_FILES)),
        (
            "engineer",
            "POST",
            f"/v1/datasets/{DATASET}/ingest/recipes/recipe-cameras/schedule/resume",
        ),
        (
            "engineer",
            "POST",
            f"/v1/datasets/{DATASET}/ingest/recipes/recipe-vehicles/schedule/resume",
        ),
        ("engineer", "POST", f"/v1/datasets/{DATASET}/ingest/recipes/recipe-reads/schedule/resume"),
    ]
    runs = [e[2].split("/")[6] for e in world.log if e[2].endswith("/runs")]
    first_vehicle_poll = runs.index("recipe-vehicles")
    assert runs[:first_vehicle_poll].count("recipe-cameras") >= 1, (
        "the vehicles are resumed only once the cameras have run"
    )


def test_chapter_twelve_holds_the_run_sheets_counts_and_stops_at_other_counts() -> None:
    assert (
        ROWS[pid_chapter12.CAMERAS_FILE],
        ROWS[pid_chapter12.VEHICLES_FILE],
        ROWS[pid_chapter12.READS_FILE],
    ) == (9, 483, 25_307)
    assert play.RUN_SHEET_ROWS == {
        pid_chapter12.CAMERAS_FILE: 9,
        pid_chapter12.VEHICLES_FILE: 483,
        pid_chapter12.READS_FILE: 25_307,
    }
    off_sheet = {**ROWS, pid_chapter12.READS_FILE: 25_306}
    world = World()
    chapters = play.Chapters(
        session(world),
        recipes=RECIPES,
        file_rows=off_sheet,
        release=world.release,
        review_date=date(2026, 12, 31),
    )
    with pytest.raises(play.Stop) as stopped:
        chapters.play_chapter_twelve()
    assert "25,307" in str(stopped.value) and "25,306" in str(stopped.value)
    assert world.resumed == [], "refused before anything is released or resumed"


def test_chapter_twelve_stops_when_its_cameras_fail_and_the_vehicles_are_not_resumed() -> None:
    world = World(Plan(fail_run=RECIPES["cameras"]))
    with pytest.raises(play.Stop):
        plays(world).play_chapter_twelve()
    assert world.resumed == [RECIPES["cameras"]]


# --- the report -----------------------------------------------------------------------------------


def test_the_run_records_counts_before_and_after_and_a_time_for_each_step_and_never_the_secret() -> (
    None
):
    world = World()
    chapters = plays(world)
    chapters.play_chapter_nine()
    lines = chapters.report()
    text = "\n".join(lines)
    assert SECRET not in text and "cc-token" not in text and "tok:" not in text
    assert "before" in text and "after" in text
    assert text.count("took") >= 6, "a time for each of chapter 9's six steps"
    assert "alerts 0" in text and "alerts 3" in text


# --- the rule editor: drafted and tested by the Author, made live by someone else (ADR-146 Am 6, 9) ----


def _after_the_bookings() -> World:
    """`sweep` as the 10 December run left it: the number hotlisted, the three files released, H1 and
    H2 raised, no rule, and the PIN watch still paused."""
    world = World()
    chapters = plays(world)
    chapters.check_the_case()
    chapters._timed("hotlist", lambda: None)
    s = chapters.session
    s.call(
        "analyst",
        "POST",
        f"/v1/investigations/{CASE}/hotlists",
        {"identifier": RAW_NUMBER, "audience": "only_me"},
    )
    world.release(play.CHAPTER_9_FILES)
    chapters._load("Seized media", "comms", pid_files.BATCH_2)
    chapters._load("Visit bookings", "bookings", pid_monitoring.VISIT_BOOKINGS)
    world.log.clear()
    return world


def _the_rule_writes(world: World) -> list[tuple[str, str]]:
    return [(p, r.split("/rules/")[-1]) for p, m, r in world.log if m == "POST" and "/rules" in r]


def test_the_older_sentence_route_is_never_called() -> None:
    world = World()
    plays(world).play_chapter_nine()
    assert not [e for e in world.log if e[2].endswith("/rules/sentence")]
    source = Path(play.__file__).read_text(encoding="utf-8")
    assert "rules/sentence" not in "".join(
        n.value
        for n in ast.walk(ast.parse(source))
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and n.value.startswith("/")
    )


def test_the_rule_is_drafted_and_tested_by_the_author_and_made_live_by_the_analyst_who_did_not_write_it() -> (
    None
):
    world = World()
    chapters = plays(world)
    chapters.play_chapter_nine()
    assert _the_rule_writes(world) == [
        ("admin", "drafts"), ("admin", "rule-1/test"), ("analyst", "rule-1/make-live"),
    ]  # fmt: skip
    assert (
        world.rule is not None
        and world.rule["writer"] == "admin"
        and world.rule["status"] == "active"
    )
    assert chapters.would_raise == 2


def test_the_fake_refuses_the_writer_deploying_an_untested_draft_and_a_persona_without_the_right() -> (
    None
):
    """Rule 15: what the real route refuses, the fake refuses too."""
    world = World()
    s = session(world)
    drafts = f"/v1/investigations/{CASE}/rules/drafts"
    s.call("admin", "POST", drafts, {"name": "x"})
    live = f"/v1/investigations/{CASE}/rules/rule-1/make-live"
    with pytest.raises(play.Stop) as untested:
        s.call("analyst", "POST", live)
    assert "rule_untested" in str(untested.value)
    s.call("admin", "POST", f"/v1/investigations/{CASE}/rules/rule-1/test")
    with pytest.raises(play.Stop) as writer:
        s.call(
            "admin", "POST", live
        )  # the admin holds the analyst role too: only the writer rule stops them
    assert "rule_writer_cannot_deploy" in str(writer.value)
    with pytest.raises(play.Stop) as refused:
        s.call("engineer", "POST", live)  # not an Editor of the case, whatever else they hold
    assert "403" in str(refused.value)
    s.call("analyst", "POST", live)
    assert world.rule is not None and world.rule["status"] == "active"


def test_a_deployer_who_is_the_writer_is_refused_and_the_run_stops_before_the_pin_load(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The plant: the module made to deploy as the admin (the writer) must stop, not go on."""
    world = World()
    chapters = plays(world)
    monkeypatch.setattr(play, "RULE_DEPLOYER", "admin")
    with pytest.raises(play.Stop) as stopped:
        chapters.play_chapter_nine()
    assert "rule_writer_cannot_deploy" in str(stopped.value)
    assert "recipe-contacts" not in world.resumed


def test_a_test_that_does_not_answer_a_number_stops_before_make_live() -> None:
    for bad in (None, "2", True, "many"):
        world = World(Plan(would_raise=bad))
        with pytest.raises(play.Stop) as stopped:
            plays(world).play_chapter_nine()
        assert "would_raise" in str(stopped.value) or "Test" in str(stopped.value)
        assert not world.rule_deployed
        assert not [e for e in world.log if e[2].endswith("make-live")], bad
        assert "recipe-contacts" not in world.resumed


def test_a_test_that_would_raise_nothing_is_recorded_and_the_run_goes_on() -> None:
    world = World(Plan(would_raise=0))
    chapters = plays(world)
    chapters.play_chapter_nine()
    assert chapters.would_raise == 0
    assert any("would raise 0" in line for line in chapters.report())


def test_the_report_says_what_test_found_and_each_rule_step_took_its_time() -> None:
    world = World()
    chapters = plays(world)
    chapters.play_chapter_nine()
    lines = chapters.report()
    assert any("Test said the rule would raise 2 alert(s)" in line for line in lines)
    for step in (
        "saves the rule as a draft",
        "tests the rule over the last 30 days",
        "deploys the rule",
    ):
        assert any(step in line and "took" in line for line in lines), step


def test_a_rule_that_does_not_read_as_active_after_make_live_stops_before_the_pin_load(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = World()
    original = World._rule_view

    def stays_a_draft(self: World) -> dict[str, Any]:
        view = original(self)
        return {**view, "status": "draft"} if self.rule_deployed else view

    monkeypatch.setattr(World, "_rule_view", stays_a_draft)
    with pytest.raises(play.Stop) as stopped:
        plays(world).play_chapter_nine()
    assert "active" in str(stopped.value)
    assert "recipe-contacts" not in world.resumed


# --- resuming from the rule -----------------------------------------------------------------------


def _resumes(world: World) -> play.Chapters:
    return play.Chapters(
        session(world), recipes=RECIPES, file_rows=ROWS, release=world.release, review_date=date(2026, 12, 31),
        file_is_waiting=lambda f: f in world.released,
    )  # fmt: skip


def test_the_resume_starts_at_the_rule_and_replays_nothing_before_it() -> None:
    world = _after_the_bookings()
    chapters = _resumes(world)
    chapters.resume_chapter_nine_from_rule()
    posts = [(p, m, r.split("/v1/")[-1]) for p, m, r in world.log if m in {"POST", "RELEASE"}]
    assert posts == [
        ("admin", "POST", f"investigations/{CASE}/rules/drafts"),
        ("admin", "POST", f"investigations/{CASE}/rules/rule-1/test"),
        ("analyst", "POST", f"investigations/{CASE}/rules/rule-1/make-live"),
        ("engineer", "POST", f"datasets/{DATASET}/ingest/recipes/recipe-contacts/schedule/resume"),
    ]
    queue = play.read_queue(session(world), "analyst", CASE)
    assert [(q.kind, q.number) for q in queue] == [
        (e.kind, e.number.removeprefix("+")) for e in pid_monitoring.EXPECTED_ALERTS
    ]
    assert not [
        e for e in world.log if e[1] == "RELEASE" or e[2].endswith("/hotlists") and e[1] == "POST"
    ]


@pytest.mark.parametrize(
    "spoil, words",
    [
        ("no_hotlist", "hotlist"),
        ("hotlist_twice", "hotlist"),
        ("hotlist_team", "only me"),
        ("one_alert", "queue"),
        ("three_alerts", "queue"),
        ("an_alert_closed", "open"),
        ("rule_exists", "rule"),
        ("contacts_not_paused", "paused"),
        ("file_not_waiting", "waiting"),
        ("contacts_run_exists", "run"),
    ],
)
def test_the_resume_refuses_any_state_but_the_one_it_expects_in_words_and_writes_nothing(
    spoil: str, words: str
) -> None:
    world = _after_the_bookings()
    waiting = lambda f: f in world.released  # noqa: E731
    if spoil == "no_hotlist":
        world.hotlists.clear()
    elif spoil == "hotlist_twice":
        world.hotlists.append(dict(world.hotlists[0], id="h-2"))
    elif spoil == "hotlist_team":
        world.hotlists[0]["audience"] = "team"
    elif spoil == "one_alert":
        world.alerts.pop()
    elif spoil == "three_alerts":
        world.alerts.append(_alert("sentence", S1_NUMBER, owner=False))
    elif spoil == "an_alert_closed":
        world.alerts[0]["alert"]["status"] = "closed"
    elif spoil == "rule_exists":
        world.rule = {
            "id": "rule-old",
            "name": pid_monitoring.P1_RULE_NAME,
            "writer": "admin",
            "tested": True,
            "status": "active",
        }
    elif spoil == "contacts_not_paused":
        world.resumed.append(RECIPES["contacts"])
    elif spoil == "file_not_waiting":
        waiting = lambda f: f != pid_monitoring.PIN_NEW_CONTACTS  # noqa: E731
    elif spoil == "contacts_run_exists":
        world.runs[RECIPES["contacts"]] = [
            {
                "run_id": "r",
                "trigger": "watch",
                "outcome": "succeeded",
                "rows_read": 14,
                "rows_rejected": 0,
            }
        ]
    chapters = play.Chapters(
        session(world), recipes=RECIPES, file_rows=ROWS, release=world.release, review_date=date(2026, 12, 31), file_is_waiting=waiting,
    )  # fmt: skip
    with pytest.raises(play.Stop) as stopped:
        chapters.resume_chapter_nine_from_rule()
    assert words in str(stopped.value).lower(), str(stopped.value)
    assert not [e for e in world.log if e[1] in {"POST", "RELEASE"}], (
        "nothing is written when the state is not the one expected"
    )


def test_a_resume_with_no_way_to_see_the_waiting_file_refuses_rather_than_assumes_it() -> None:
    world = _after_the_bookings()
    chapters = plays(world)  # no `file_is_waiting`
    with pytest.raises(play.Stop) as stopped:
        chapters.resume_chapter_nine_from_rule()
    assert "waiting" in str(stopped.value).lower()
    assert not [e for e in world.log if e[1] in {"POST", "RELEASE"}]


def test_the_resume_stops_before_make_live_when_test_answers_no_number() -> None:
    world = _after_the_bookings()
    world.plan.would_raise = None
    with pytest.raises(play.Stop):
        _resumes(world).resume_chapter_nine_from_rule()
    assert not world.rule_deployed
    assert RECIPES["contacts"] not in world.resumed


def test_the_command_takes_resume_from_rule_for_chapter_nine_alone(
    capsys: pytest.CaptureFixture[str],
) -> None:
    with pytest.raises(SystemExit):
        play.main(
            ["--api-url", "https://api.test", "--resume-from-rule", "--chapter", "12"],
            http=World().http,
            environ={},
        )
    assert "resume" in capsys.readouterr().err.lower()


# --- continuing from a saved draft (a stop at Test or at Deploy the rule leaves one) ---------------


def _with_a_draft(
    world: World,
    *,
    writer: str = "admin",
    tested: bool = False,
    tested_by: str = "admin",
    count: int = 3,
    status: str = "draft",
) -> None:
    world.rule = {
        "id": "rule-1", "name": pid_monitoring.P1_RULE_NAME, "writer": writer, "tested": tested,
        "tested_by": tested_by, "would_raise": count if tested else None, "status": status,
    }  # fmt: skip


def _the_posts(world: World) -> list[tuple[str, str]]:
    return [
        (
            p,
            r.split("/v1/")[-1]
            .replace(f"investigations/{CASE}/", "")
            .replace(f"datasets/{DATASET}/ingest/recipes/", ""),
        )
        for p, m, r in world.log
        if m in {"POST", "RELEASE"}
    ]


def _continues(world: World, *, waiting: Any = None) -> play.Chapters:
    return play.Chapters(
        session(world), recipes=RECIPES, file_rows=ROWS, release=world.release, review_date=date(2026, 12, 31),
        file_is_waiting=waiting or (lambda f: f in world.released),
    )  # fmt: skip


def test_continuing_from_an_untested_draft_tests_it_then_deploys_and_never_drafts_again() -> None:
    world = _after_the_bookings()
    _with_a_draft(world)
    chapters = _continues(world)
    chapters.continue_chapter_nine_from_draft()
    assert _the_posts(world) == [
        ("admin", "rules/rule-1/test"),
        ("analyst", "rules/rule-1/make-live"),
        ("engineer", "recipe-contacts/schedule/resume"),
    ]
    assert chapters.would_raise == 2
    assert [(q.kind, q.number) for q in play.read_queue(session(world), "analyst", CASE)] == [
        (e.kind, e.number.removeprefix("+")) for e in pid_monitoring.EXPECTED_ALERTS
    ]


def test_continuing_from_a_tested_draft_tests_it_again_and_reports_its_own_answer() -> None:
    """An earlier day's count is not today's Test: it is run again, and the report says the new answer."""
    world = _after_the_bookings()
    _with_a_draft(world, tested=True, count=3)
    chapters = _continues(world)
    chapters.continue_chapter_nine_from_draft()
    assert _the_posts(world) == [
        ("admin", "rules/rule-1/test"),
        ("analyst", "rules/rule-1/make-live"),
        ("engineer", "recipe-contacts/schedule/resume"),
    ]
    assert chapters.would_raise == 2, "Test's own answer today, not the stored 3"
    assert any(e[1] == "GET" and e[2].endswith("/rules/rule-1/draft") for e in world.log)
    lines = chapters.report()
    assert any("Test said the rule would raise 2 alert(s)" in line for line in lines)
    assert any("4b the case's Author tests the rule" in line and " s" in line for line in lines), (
        "Test's own time is reported"
    )


def test_continuing_when_test_is_refused_stops_without_deploying_and_names_the_earlier_test() -> None:
    world = _after_the_bookings()
    _with_a_draft(world, tested=True, count=3)
    world.plan.test_refused = True
    chapters = _continues(world)
    with pytest.raises(play.Stop) as stopped:
        chapters.continue_chapter_nine_from_draft()
    said = str(stopped.value)
    assert "could_not_test" in said
    assert "the draft's Test of 2026-12-10T20:00:00Z said 3" in said
    assert not world.rule_deployed and world.rule["status"] == "draft"
    assert chapters.would_raise is None, "an earlier count is never reported as Test's answer"


def test_continuing_from_a_draft_tested_by_someone_else_tests_it_again_for_a_count_it_may_read() -> (
    None
):
    world = _after_the_bookings()
    _with_a_draft(world, tested=True, tested_by="analyst", count=9)
    chapters = _continues(world)
    chapters.continue_chapter_nine_from_draft()
    assert _the_posts(world)[0] == ("admin", "rules/rule-1/test")
    assert chapters.would_raise == 2


@pytest.mark.parametrize(
    "spoil, words",
    [
        ("no_rule", "draft"),
        ("rule_live", "draft"),
        ("rule_retired", "draft"),
        ("draft_by_the_analyst", "written"),
        ("no_hotlist", "hotlist"),
        ("one_alert", "queue"),
        ("an_alert_closed", "open"),
        ("contacts_not_paused", "paused"),
        ("file_not_waiting", "waiting"),
        ("contacts_run_exists", "run"),
    ],
)
def test_continuing_refuses_any_state_but_a_saved_draft_in_words_and_writes_nothing(
    spoil: str, words: str
) -> None:
    world = _after_the_bookings()
    waiting = lambda f: f in world.released  # noqa: E731
    if spoil == "no_rule":
        world.rule = None
    elif spoil == "rule_live":
        _with_a_draft(world, tested=True, status="active")
    elif spoil == "rule_retired":
        _with_a_draft(world, tested=True, status="retired")
    elif spoil == "draft_by_the_analyst":
        _with_a_draft(world, writer="analyst")
    else:
        _with_a_draft(world)
    if spoil == "no_hotlist":
        world.hotlists.clear()
    elif spoil == "one_alert":
        world.alerts.pop()
    elif spoil == "an_alert_closed":
        world.alerts[0]["alert"]["status"] = "closed"
    elif spoil == "contacts_not_paused":
        world.resumed.append(RECIPES["contacts"])
    elif spoil == "file_not_waiting":
        waiting = lambda f: f != pid_monitoring.PIN_NEW_CONTACTS  # noqa: E731
    elif spoil == "contacts_run_exists":
        world.runs[RECIPES["contacts"]] = [
            {
                "run_id": "r",
                "trigger": "watch",
                "outcome": "succeeded",
                "rows_read": 14,
                "rows_rejected": 0,
            }
        ]
    with pytest.raises(play.Stop) as stopped:
        _continues(world, waiting=waiting).continue_chapter_nine_from_draft()
    assert words in str(stopped.value).lower(), str(stopped.value)
    assert not _the_posts(world), "nothing is written when the state is not the one expected"


def test_a_continue_whose_deploy_is_refused_stops_and_leaves_the_draft_where_it_is(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = _after_the_bookings()
    _with_a_draft(world, tested=True)
    monkeypatch.setattr(play, "RULE_DEPLOYER", "admin")  # the writer: refused 409 by the route
    with pytest.raises(play.Stop) as stopped:
        _continues(world).continue_chapter_nine_from_draft()
    assert "rule_writer_cannot_deploy" in str(stopped.value)
    assert world.rule is not None and world.rule["status"] == "draft"
    assert not [e for e in world.log if "retire" in e[2]], "a draft is never retired by this module"
    assert RECIPES["contacts"] not in world.resumed


def test_continuing_does_not_deploy_when_test_answers_no_number() -> None:
    world = _after_the_bookings()
    _with_a_draft(world)
    world.plan.would_raise = None
    with pytest.raises(play.Stop):
        _continues(world).continue_chapter_nine_from_draft()
    assert world.rule is not None and world.rule["status"] == "draft"
    assert not world.rule_deployed


def test_continuing_with_no_way_to_see_the_waiting_file_refuses() -> None:
    world = _after_the_bookings()
    _with_a_draft(world)
    with pytest.raises(play.Stop) as stopped:
        plays(world).continue_chapter_nine_from_draft()
    assert "waiting" in str(stopped.value).lower()
    assert not _the_posts(world)


def test_the_command_takes_continue_from_draft_alone_and_for_chapter_nine(
    capsys: pytest.CaptureFixture[str],
) -> None:
    for extra in (["--resume-from-rule"], ["--chapter", "12"]):
        with pytest.raises(SystemExit):
            play.main(
                ["--api-url", "https://api.test", "--continue-from-draft", *extra],
                http=World().http,
                environ={},
            )
        assert "continue" in capsys.readouterr().err.lower()
