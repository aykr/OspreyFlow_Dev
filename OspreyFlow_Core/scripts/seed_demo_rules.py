"""The demo's alert rules (WP-DEMO for RULE-ED; the owner's R113; ADR-146 Amendments 6, 8, 9): one
rule deployed and one draft, on the Prison Intelligence demo case's own dataset, written through the
Conduit's own rule-editor routes in-process, so every check a person meets is met here too.
Synthetic throughout (rule 9).

    python -m scripts.seed_demo_rules --investigation-scope <case id> [--writer <id>]
        [--deployer <id>] [--unit <unit>]

- **The deployed rule** ("Visited three times in a fortnight"): written as a draft by the case's
  Author (`--writer`, by default the demo admin, whom the demo pack's grants make the Author),
  tested by them over the last 30 days, then deployed by a different analyst of the unit at Editor
  who holds Deploy alert rules (`--deployer`, by default the demo analyst): never the writer
  (Amendment 9).
- **The draft** ("Vance passing items"): written by the Author, left a draft. A draft never runs.

Idempotent: a rule of the case already named as one of these is left as it is, so a second run adds
nothing. It runs the Conduit in-process (its own lifespan, from the environment, as `ospreyflow`
runs a seed step), so the API must be stopped first, as for the PID seed. The writer is given the
`rule_author` role for the writing alone, as the seed's brief is written as the Author
(`seed_pid.brief_author`); the deployer is given the `analyst` role, which holds `deploy_rules`.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any

from schemas.domain import Principal

#: The two demo rules: (name, sentence, deploy?), in the PID ontology's own types and dated links.
DEMO_RULES: tuple[tuple[str, dict[str, Any], bool], ...] = (
    (
        "Visited three times in a fortnight",
        {
            "subject": "Person",
            "conditions": [],
            "frequency": {
                "kind": "count",
                "link_type": "VISITED",
                "at_least": 3,
                "within_days": 14,
            },
            "severity": "medium",
            "team": "case",
            "runs": "post_commit",
            "on_hit": "load",
            "scope": "this_case",
        },
        True,
    ),
    (
        "Vance passing items",
        {
            "subject": "Person",
            "conditions": [{"op": "equals", "property": "family_name", "value": "Vance"}],
            "frequency": {
                "kind": "count",
                "link_type": "PASSES_ITEMS_TO",
                "at_least": 2,
                "within_days": 30,
            },
            "severity": "high",
            "team": "case",
            "runs": "post_commit",
            "on_hit": "load",
            "scope": "this_case",
        },
        False,
    ),
)

WRITER = "osprey-demo-admin"
DEPLOYER = "osprey-demo-analyst"
#: The PID seed's unit (`seed_pid.WORKER_UNIT`), whose analysts work the demo case (R90).
UNIT = "verify"


class SeedRulesRefused(Exception):
    """A step the Conduit refused, in its words: nothing after it is attempted."""


@dataclass
class SeededRules:
    deployed: list[str] = field(default_factory=list)
    drafted: list[str] = field(default_factory=list)
    kept: list[str] = field(default_factory=list)


#: (method, path, json) -> (status, body), as the person `as_` names ("writer" or "deployer").
Call = Callable[[str, str, str, Any], tuple[int, Any]]


def seed_demo_rules(case_id: str, call: Call) -> SeededRules:
    """Writes the demo rules into `case_id` through the routes `call` reaches."""
    base = f"/v1/investigations/{case_id}/rules"
    done = SeededRules()
    status, offers = call("writer", "GET", f"{base}/datasets", None)
    if status != 200 or not offers:
        raise SeedRulesRefused(
            f"the case offers no dataset a rule may watch ({status}): {offers!r}"
        )
    dataset_id = offers[0]["id"]  # ADR-146 Amendment 8: the case's own; the demo case reads one
    status, listed = call("writer", "GET", base, None)
    if status != 200:
        raise SeedRulesRefused(f"the case's rules could not be read ({status}): {listed!r}")
    names = {r.get("name") for r in listed}
    for name, sentence, deploy in DEMO_RULES:
        if name in names:
            done.kept.append(name)
            continue
        status, made = call(
            "writer",
            "POST",
            f"{base}/drafts",
            {"name": name, "dataset_id": dataset_id, "sentence": sentence},
        )
        if status != 201:
            raise SeedRulesRefused(f"“{name}” was not saved ({status}): {made!r}")
        if not deploy:
            done.drafted.append(name)
            continue
        status, tested = call("writer", "POST", f"{base}/{made['id']}/test", None)
        if status != 200:
            raise SeedRulesRefused(f"“{name}” was not tested ({status}): {tested!r}")
        status, live = call("deployer", "POST", f"{base}/{made['id']}/make-live", None)
        if status != 200 or live.get("status") != "active":
            raise SeedRulesRefused(f"“{name}” was not deployed ({status}): {live!r}")
        done.deployed.append(name)
    return done


def lines(done: SeededRules) -> list[str]:
    out = [f"Deployed: {name}." for name in done.deployed] + [
        f"Saved as a draft, never run: {name}." for name in done.drafted
    ]
    out += [f"Already there, left as it is: {name}." for name in done.kept]
    return out or ["No rule written."]


def main(
    argv: Sequence[str] | None = None,
) -> int:  # pragma: no cover - the in-process Conduit needs the stack
    parser = argparse.ArgumentParser(
        prog="python -m scripts.seed_demo_rules", description=__doc__.split("\n\n")[0]
    )
    named = parser.add_mutually_exclusive_group(required=True)
    named.add_argument("--investigation-scope", help="the demo case's id")
    named.add_argument(
        "--case-name", help="the demo case's name, as the pack's seed names it (`seed_internal`)"
    )
    parser.add_argument("--writer", default=WRITER, help="the case's Author, who writes the rules")
    parser.add_argument(
        "--deployer",
        default=DEPLOYER,
        help="an analyst of the unit at Editor holding Deploy alert rules",
    )
    parser.add_argument(
        "--unit", default=UNIT, help="the demo case's unit, which both people work in (R90)"
    )
    args = parser.parse_args(argv)
    if args.writer == args.deployer:
        print(
            "The writer never deploys their own rule: name a different deployer.", file=sys.stderr
        )
        return 2

    from fastapi.testclient import TestClient
    from services.api.app import app, get_datasets, get_principal
    from services.api.dataset_scope import scope_to_case

    people = {
        "writer": Principal(
            id=args.writer, clearance="OFFICIAL", org_unit=args.unit, roles=["rule_author"]
        ),
        "deployer": Principal(
            id=args.deployer, clearance="OFFICIAL", org_unit=args.unit, roles=["analyst"]
        ),
    }
    current = {"as": "writer"}
    with TestClient(app) as client:
        datasets = client.app.state.datasets  # type: ignore[attr-defined]
        if args.investigation_scope is None:
            # The case the writer, its Author, holds under the pack's name: one, or the seed stops.
            app.dependency_overrides[get_principal] = lambda: people["writer"]
            listed = client.get("/v1/investigations").json()
            app.dependency_overrides.clear()
            found = [
                c["id"] for c in listed if isinstance(c, dict) and c.get("name") == args.case_name
            ]
            if len(found) != 1:
                said = f"Refused: {len(found)} cases named {args.case_name!r} are the writer's."
                print(said, file=sys.stderr)
                return 1
            args.investigation_scope = found[0]
        # As `get_principal` does for every request (ADR-099): each reads only the case's datasets.
        portal = client.portal
        assert portal is not None  # inside `with`, the client's event loop runs
        for key, who in list(people.items()):
            people[key] = portal.call(scope_to_case, who, args.investigation_scope, datasets)
        app.dependency_overrides[get_principal] = lambda: people[current["as"]]
        app.dependency_overrides[get_datasets] = lambda: datasets

        def call(as_: str, method: str, path: str, json: Any) -> tuple[int, Any]:
            current["as"] = as_
            reply = client.request(method, path, json=json)
            return reply.status_code, (reply.json() if reply.content else None)

        try:
            done = seed_demo_rules(args.investigation_scope, call)
        except SeedRulesRefused as refused:
            print(f"Refused: {refused}", file=sys.stderr)
            return 1
        finally:
            app.dependency_overrides.clear()
    print("\n".join(lines(done)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
