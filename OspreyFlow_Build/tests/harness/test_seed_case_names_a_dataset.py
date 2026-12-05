"""SEED1: the case `harness.apply --seed` makes names its one dataset.

Since ADR-099 Amendment 12 the Conduit refuses a case that does not read exactly one dataset.
`create_investigation` sent none, so the seed stage failed with `{"error":"dataset_refused"}`
(exit-tests #5, 1 December 2026). Since R86 (Amendment 17) a case names an existing dataset and
never makes one (`new_dataset_name` is refused), so the seed makes its dataset first
(`POST /v1/datasets`) and names it.

**The name** is `Seed case: ` and the seeds' own names, in the order of their ids, for example
`Seed case: Fixture Corp, HMP fixture`. It cannot be a seed's name alone: each seed script then
registers its own dataset under that name, which would be renamed `HMP fixture (2)`.

**A second seed into the same unit reuses that dataset by its id.** The Conduit refuses a new name
the unit already has (case and spacing aside). A made-up unique name would not be stable, and would
leave one more empty dataset at every run.

**A fixture that models refusals** (`CLAUDE.md` rule 15). The loopback server below applies the
real route's rule (`services/api/app.py`, `create_investigation`) and keeps its datasets in the
real `InMemoryDatasetStore`, so a taken name and another unit's dataset are refused by the
product's own code, in the one body the real Conduit answers with: 422 `dataset_refused`.

This file proves the POST that makes the case. It does not run the seed scripts.
"""

from __future__ import annotations

import asyncio
import json
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

import pytest
from harness.apply import ApplyFailed, create_investigation
import harness.realm as realm
from harness.realm import CONDUIT_CLIENT_ID, VERIFY_SUBJECT
from services.api.datasets import (
    MAX_DATASET_NAME,
    DatasetRefusedError,
    InMemoryDatasetStore,
    name_key,
)

from demo_fixtures.datasets import SEED_DATASETS
from schemas.domain import Principal
from schemas.rights import Right, rights_for

REALM = "osprey"
SECRET = "synthetic-secret"
OWN_TOKEN = "own-token-1"
EXCHANGED_TOKEN = "exchanged-token-1"
PACKS = {"fibo", "niem", "stix"}
NAME = "Seed case: Fixture Corp, HMP fixture"
#: Who the exchanged token is: the realm's verify subject, whose unit is `verify`.
CALLER = Principal(id=VERIFY_SUBJECT, clearance="OFFICIAL", org_unit="verify", roles=["analyst"])
OTHER_UNIT = Principal(id="someone", clearance="OFFICIAL", org_unit="unit-1", roles=["analyst"])


@dataclass
class _Conduit:
    """What the loopback server holds and saw."""

    url: str = ""
    store: InMemoryDatasetStore = field(default_factory=InMemoryDatasetStore)
    #: Every body posted to `/v1/investigations`, refused or not.
    posted: list[dict[str, Any]] = field(default_factory=list)
    #: Every name posted to `/v1/datasets`, refused or not.
    made: list[str] = field(default_factory=list)
    #: The case made by each accepted post: its body and the dataset it reads.
    cases: list[tuple[dict[str, Any], str]] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)
    #: The caller does not hold `create_case`: the case route's `require_right` answers 403.
    may_create_cases: bool = True
    #: The caller's roles: the realm's verify subject's, read for `POST /v1/datasets`'s right through the real `rights_for`.
    roles: list[str] = field(default_factory=lambda: list(realm.SUBJECT_ROLES))
    #: The organisation's declared units: a fresh install's, as its installer declares them (R89).
    declared: set[str] = field(default_factory=lambda: set(realm.STARTING_UNITS))

    def unit_datasets(self, who: Principal = CALLER) -> list[tuple[str, str]]:
        return [(d.id, d.name) for d in asyncio.run(self.store.list_for(who))]

    def hold(self, name: str, who: Principal = CALLER) -> str:
        return asyncio.run(self.store.create(who, name)).id


def _handler(seen: _Conduit) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _reply(self, status: int, payload: Any) -> None:
            body = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _refuse(self, status: int, why: str) -> None:
            seen.refused.append(why)
            self._reply(status, {"error": why})

        def _signed_in(self) -> bool:
            if self.headers.get("Authorization") == f"Bearer {EXCHANGED_TOKEN}":
                return True
            self._refuse(401, "not signed in")
            return False

        def do_GET(self) -> None:  # noqa: N802
            if self.path != "/v1/datasets":
                self._refuse(404, "no such route")
            elif self._signed_in():
                listed = asyncio.run(seen.store.list_for(CALLER))
                self._reply(200, [d.model_dump(mode="json") for d in listed])

        def do_POST(self) -> None:  # noqa: N802
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b""
            if self.path == f"/realms/{REALM}/protocol/openid-connect/token":
                self._token(urllib.parse.parse_qs(raw.decode()))
            elif self.path == "/v1/investigations":
                if self._signed_in():
                    self._investigations(raw)
            elif self.path == "/v1/datasets":
                if self._signed_in():
                    self._datasets(raw)
            else:
                self._refuse(404, "no such route")

        def _token(self, form: dict[str, list[str]]) -> None:
            def one(key: str) -> str | None:
                return form.get(key, [None])[0]

            if one("client_id") != CONDUIT_CLIENT_ID or one("client_secret") != SECRET:
                self._refuse(401, "invalid_client")
            elif one("grant_type") == "client_credentials":
                self._reply(200, {"access_token": OWN_TOKEN})
            elif one("grant_type") == "urn:ietf:params:oauth:grant-type:token-exchange":
                # RFC 8693 §2.1: `subject_token` is REQUIRED. Keycloak answers access_denied.
                if one("subject_token") != OWN_TOKEN or not one("subject_token_type"):
                    self._refuse(403, "access_denied")
                elif one("requested_subject") != VERIFY_SUBJECT:
                    self._refuse(403, "access_denied")
                else:
                    self._reply(200, {"access_token": EXCHANGED_TOKEN})
            else:
                self._refuse(400, "unsupported_grant_type")

        def _refuse_as_fastapi(self, status: int, detail: dict[str, str]) -> None:
            seen.refused.append(detail["error"])
            self._reply(status, {"detail": detail})

        def _datasets(self, raw: bytes) -> None:
            """`POST /v1/datasets` as the real route answers (`create_dataset_route`), in its order: `edit_pipelines` (C2, R101:
            403 `right_required`), then the caller's unit on the declared list (R89: 422 `unit_not_on_the_list`), then the
            store's own refusals of a name too long, blank or taken (422 `dataset_refused`)."""
            name = str(json.loads(raw or b"{}").get("name", ""))
            seen.made.append(name)
            if Right.EDIT_PIPELINES not in rights_for(seen.roles):
                self._refuse_as_fastapi(403, {"error": "right_required", "right": Right.EDIT_PIPELINES.value})
                return
            if CALLER.org_unit not in seen.declared:
                self._refuse_as_fastapi(422, {
                    "error": "unit_not_on_the_list",
                    "message": "your unit is not one of the organisation's units, so nothing can be made in it: ask an administrator",
                })  # fmt: skip
                return
            if len(name) > MAX_DATASET_NAME:
                self._refuse(422, "a dataset name that is too long")
                return
            try:
                made = seen.hold(name)
            except (DatasetRefusedError, ValueError):
                self._refuse(422, "dataset_refused")
                return
            self._reply(201, {"id": made, "name": name})

        def _investigations(self, raw: bytes) -> None:
            body: dict[str, Any] = {}
            if raw:
                if "application/json" not in (self.headers.get("Content-Type") or ""):
                    self._refuse(422, "a body that is not declared JSON")
                    return
                body = json.loads(raw)
            seen.posted.append(body)
            if not seen.may_create_cases:
                self._refuse(403, "forbidden")
                return
            domains = body.get("domains")
            if domains is not None and not set(domains) <= PACKS:
                self._refuse(422, "an unknown pack")
                return
            # R86: a dataset is never made with a case; exactly one of the unit's is named.
            named = list(dict.fromkeys(body.get("dataset_ids") or []))
            if "new_dataset_name" in body or len(named) != 1:
                self._refuse(422, "dataset_refused")
                return
            if not set(named) <= {i for i, _ in seen.unit_datasets()}:
                self._refuse(422, "dataset_refused")
                return
            seen.cases.append((body, named[0]))
            self._reply(201, {"id": f"case-{len(seen.cases)}"})

    return Handler


@pytest.fixture
def conduit() -> Iterator[_Conduit]:
    seen = _Conduit()
    server = ThreadingHTTPServer(("127.0.0.1", 0), _handler(seen))
    seen.url = f"http://127.0.0.1:{server.server_address[1]}"
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield seen
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def _create(seen: _Conduit, datasets: list[str] | None) -> str:
    return create_investigation(seen.url, REALM, SECRET, seen.url, datasets=datasets)


def _post(seen: _Conduit, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    request = urllib.request.Request(
        seen.url + "/v1/investigations",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {EXCHANGED_TOKEN}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return int(response.status), json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read())


def test_the_stand_in_refuses_what_the_conduit_refuses(conduit: _Conduit) -> None:
    held = conduit.hold(NAME)
    theirs = conduit.hold("Theirs", OTHER_UNIT)
    second = conduit.hold("A second")
    refused: list[dict[str, Any]] = [
        {},
        {"domains": ["fibo"]},
        {"dataset_ids": []},
        {"new_dataset_name": "   "},
        {"dataset_ids": [held], "new_dataset_name": "Another"},
        {"dataset_ids": [held, second]},
        {"dataset_ids": [theirs]},
        {"dataset_ids": ["no-such-dataset"]},
        {"new_dataset_name": "  seed CASE:   fixture corp, hmp fixture "},
        {"new_dataset_name": "Theirs"},
    ]

    for body in refused:
        assert _post(conduit, body) == (422, {"error": "dataset_refused"}), body

    assert conduit.cases == []
    assert _post(conduit, {"dataset_ids": [held]})[0] == 201


def test_the_seeded_case_names_a_new_dataset_and_keeps_its_domains(conduit: _Conduit) -> None:
    assert _create(conduit, ["hmp", "fixture-corp"]) == "case-1"

    [(dataset_id, name)] = conduit.unit_datasets()
    assert (conduit.made, name) == ([NAME], NAME)
    assert conduit.posted == [{"dataset_ids": [dataset_id], "domains": ["fibo", "niem"]}]
    assert conduit.refused == []


def test_a_seed_of_no_packs_still_sends_an_empty_list(conduit: _Conduit) -> None:
    _create(conduit, ["fixture-corp", "scenarios"])

    assert conduit.made == ["Seed case: Fixture Corp, Acceptance scenarios"]
    assert conduit.posted == [{"dataset_ids": [conduit.unit_datasets()[0][0]], "domains": []}]


def test_a_call_that_names_no_seeds_names_a_dataset_and_chooses_no_packs(
    conduit: _Conduit,
) -> None:
    """The Conduit refuses a case with no dataset whoever asks; the packs stay unchosen."""
    assert _create(conduit, None) == "case-1"

    assert conduit.made == ["Seed case"]
    assert conduit.posted == [{"dataset_ids": [conduit.unit_datasets()[0][0]]}]


def test_the_name_does_not_depend_on_how_the_seeds_were_typed(conduit: _Conduit) -> None:
    _create(conduit, ["hmp", "fixture-corp", "hmp"])

    assert conduit.made[0] == NAME


@pytest.mark.parametrize(
    "seeds",
    [["hmp"], ["fixture-corp"], ["scenarios"], ["hmp", "fixture-corp", "scenarios"]],
)
def test_the_name_leaves_every_seeds_own_name_free(conduit: _Conduit, seeds: list[str]) -> None:
    _create(conduit, seeds)

    sent = conduit.made[0]
    assert name_key(sent) not in {name_key(seed.name) for seed in SEED_DATASETS}
    assert len(sent) <= MAX_DATASET_NAME
    for seed in SEED_DATASETS:
        if seed.id in seeds:
            assert seed.name in sent


def test_a_second_seed_reuses_the_dataset_by_its_id(conduit: _Conduit) -> None:
    first = _create(conduit, ["hmp", "fixture-corp"])
    second = _create(conduit, ["fixture-corp", "hmp"])

    assert (first, second) == ("case-1", "case-2")
    [(dataset_id, name)] = conduit.unit_datasets()
    assert name == NAME
    assert [reads for _, reads in conduit.cases] == [dataset_id, dataset_id]
    assert conduit.cases[1][0] == {"dataset_ids": [dataset_id], "domains": ["fibo", "niem"]}
    assert conduit.refused == ["dataset_refused"], "the new name, once, and nothing else"


def test_the_held_name_is_matched_case_and_spacing_aside(conduit: _Conduit) -> None:
    held = conduit.hold("seed case:  FIXTURE corp, hmp FIXTURE")
    conduit.hold("Seed case: HMP fixture")

    _create(conduit, ["hmp", "fixture-corp"])

    assert [reads for _, reads in conduit.cases] == [held]


def test_another_units_dataset_of_that_name_is_not_in_the_way(conduit: _Conduit) -> None:
    theirs = conduit.hold(NAME, OTHER_UNIT)

    _create(conduit, ["hmp", "fixture-corp"])

    assert conduit.refused == []
    assert conduit.cases[0][1] != theirs


def test_a_held_name_the_unit_cannot_choose_is_reported_in_the_conduits_words(
    conduit: _Conduit,
) -> None:
    """A drawn dataset holds its name and is never listed (ADR-143 Amendment 2 decision 5)."""
    asyncio.run(
        conduit.store.create_drawn(CALLER, NAME, highest_marking="OFFICIAL", home_case="home-1")
    )

    with pytest.raises(ApplyFailed, match="dataset_refused") as refused:
        _create(conduit, ["hmp", "fixture-corp"])

    assert refused.value.stage == "seed"
    assert "could not create an investigation" in refused.value.detail
    assert conduit.cases == [] and conduit.posted == []
    assert len(conduit.made) == 1, "nothing to reuse, so no second try"


def test_a_composite_of_that_name_is_not_taken_for_the_seeds_own(conduit: _Conduit) -> None:
    """The harness only ever makes a source dataset of that name; anything else is somebody's."""
    members = [conduit.hold("One"), conduit.hold("Two")]
    asyncio.run(conduit.store.create_composite(CALLER, NAME, members))

    with pytest.raises(ApplyFailed, match="dataset_refused"):
        _create(conduit, ["hmp", "fixture-corp"])

    assert conduit.cases == []


def test_another_refusal_is_not_read_as_a_held_name(conduit: _Conduit) -> None:
    conduit.hold("Seed case: HMP fixture")
    conduit.roles = ["analyst"]

    with pytest.raises(ApplyFailed, match="right_required"):
        _create(conduit, ["hmp"])

    assert len(conduit.made) == 1 and conduit.posted == [], "no second try"


def _post_dataset(seen: _Conduit, name: str) -> tuple[int, dict[str, Any]]:
    request = urllib.request.Request(
        seen.url + "/v1/datasets",
        data=json.dumps({"name": name}).encode(),
        headers={"Authorization": f"Bearer {EXCHANGED_TOKEN}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return int(response.status), json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read())


def test_the_stand_in_makes_a_dataset_as_the_real_route_does(conduit: _Conduit) -> None:
    """`POST /v1/datasets` (`services/api/app.py`, `create_dataset_route`): `edit_pipelines` first (C2, R101: a 403 naming the
    right), then the caller's unit on the declared list (R89: 422 `unit_not_on_the_list`), then the store's own refusals."""
    conduit.roles = ["analyst"]
    assert _post_dataset(conduit, "Made") == (403, {"detail": {"error": "right_required", "right": "edit_pipelines"}})
    conduit.roles = list(realm.SUBJECT_ROLES)
    conduit.declared = set()
    status, body = _post_dataset(conduit, "Made")
    assert (status, body["detail"]["error"]) == (422, "unit_not_on_the_list")
    assert conduit.unit_datasets() == []
    conduit.declared = {"verify"}
    assert _post_dataset(conduit, "Made")[0] == 201


def test_a_fresh_install_seeds_its_case(conduit: _Conduit) -> None:
    """The seed as a fresh install runs it: the realm's verify subject with its own roles, in its unit, which the installer
    declares (`harness.realm.STARTING_UNITS`). Not declared, the seed is refused in the Conduit's words."""
    assert conduit.roles == list(realm.SUBJECT_ROLES)
    assert conduit.declared == set(realm.STARTING_UNITS)
    assert _create(conduit, ["hmp", "fixture-corp"]) == "case-1"
    conduit.declared = set()
    with pytest.raises(ApplyFailed, match="unit_not_on_the_list"):
        _create(conduit, ["scenarios"])
