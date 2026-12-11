"""`python -m tools.model_allow_check` — every model's publisher and origin are seated in the US, the UK, the EU or
EEA, or Switzerland, and its licence is Apache-2.0 or MIT (`06_DECISIONS.md` ADR-154; the owner's landing M step 3;
the conductor's C-0433).

**What it reads.** The model catalogue (`OspreyFlow_Core/packages/schemas/model_catalogue.yaml`, through its own
strict reader) and every `weight` row of the licence register (`spec/LICENCE_REGISTER.yaml`), Stanza's and the
other recognisers' weights among them, catalogued or not. A retired name (ADR-095 Amendment 4) is not a model and is
not read.

**What it refuses, naming each:**
- a licence that is not `Apache-2.0` or `MIT`, as the SPDX identifier;
- a publisher or origin seated off the list;
- a party with no country and nothing written to read for it;
- a party with a country but nothing of where it was read;
- a weight row with no publisher or origin;
- a catalogued model with no register row, or whose parties or licence differ from its row's.

**What it does not refuse, and a release does** (`--release`): a party whose seat is not read yet (`country: null`,
with `must_read`), and a row whose licence is unconfirmed. These are said as unconfirmed, as the register gate
says an unconfirmed licence (`tools/licence_register.py`'s `release_refusal`). Unread is never a pass: it is said,
and a release waits for it.

Shown red by `tests/test_model_allow_check.py` (rule 15), each refusal planted in the files' own shapes.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

from tools.layout import BUILD, CORE

CATALOGUE = CORE / "packages" / "schemas" / "model_catalogue.yaml"
REGISTER = BUILD / "spec" / "LICENCE_REGISTER.yaml"

#: The European Union's 27 members (ADR-154 decision 1).
EU = frozenset(
    [
        "AT",
        "BE",
        "BG",
        "HR",
        "CY",
        "CZ",
        "DK",
        "EE",
        "FI",
        "FR",
        "DE",
        "GR",
        "HU",
        "IE",
        "IT",
        "LV",
        "LT",
        "LU",
        "MT",
        "NL",
        "PL",
        "PT",
        "RO",
        "SK",
        "SI",
        "ES",
        "SE",
    ]
)
#: The European Economic Area beyond the EU, and Switzerland: "European", as the conductor read the owner (C-0433).
EEA_AND_SWITZERLAND = frozenset({"IS", "LI", "NO", "CH"})
ALLOWED_COUNTRIES = frozenset({"US", "GB"}) | EU | EEA_AND_SWITZERLAND
ALLOWED_LICENCES = ("Apache-2.0", "MIT")
ROLES = ("publisher", "origin")
WHY = "(ADR-154)"


@dataclass
class Result:
    refused: list[str] = field(default_factory=list)
    unconfirmed: list[str] = field(default_factory=list)


def _party_said(
    label: str, role: str, party: object, result: Result, *, register: bool
) -> None:
    if not isinstance(party, Mapping) or not str(party.get("name") or "").strip():
        result.refused.append(f"{label}: no {role} {WHY}")
        return
    name, country = party["name"], party.get("country")
    if country is None:
        must_read = (
            str(party.get("must_read") or "").strip()
            if register
            else "its register row's"
        )
        if must_read:
            result.unconfirmed.append(
                f"{label}: the {role} {name}'s seat is not read yet — read: {must_read}"
            )
        else:
            result.refused.append(
                f"{label}: the {role} {name} has no country and nothing to read for it {WHY}"
            )
        return
    if not isinstance(country, str):
        # YAML reads an unquoted NO (Norway) as false: said, never taken for a country.
        result.refused.append(
            f"{label}: the {role} {name}'s country {country!r} is not a country code {WHY}"
        )
    elif country not in ALLOWED_COUNTRIES:
        result.refused.append(
            f"{label}: the {role} {name} is seated in {country}, which is not on the allow list {WHY}"
        )
    elif register and not str(party.get("read") or "").strip():
        result.refused.append(
            f"{label}: the {role} {name} says nothing of where its seat was read {WHY}"
        )


def _licence_said(label: str, licence: object, status: object, result: Result) -> None:
    if status == "unconfirmed":
        # Unconfirmed whatever licence the row writes (the clearing review's S5): a release waits for
        # it. A licence it does write is still held to the list.
        result.unconfirmed.append(f"{label}: its licence is not read yet")
        if not licence:
            return
    if licence not in ALLOWED_LICENCES:
        result.refused.append(
            f"{label}: the licence {licence!r} is not {' or '.join(ALLOWED_LICENCES)} {WHY}"
        )


def _weight_rows(register: Path) -> list[dict[str, Any]]:
    document = yaml.safe_load(register.read_text(encoding="utf-8")) or {}
    rows = document.get("rows") if isinstance(document, Mapping) else None
    return [
        r
        for r in (rows or [])
        if isinstance(r, dict) and r.get("kind") == "weight" and _in_release(r)
    ]


def _party_key(party: object) -> tuple[object, object]:
    return (
        (party.get("name"), party.get("country"))
        if isinstance(party, Mapping)
        else (None, None)
    )


def _check_rows(rows: Sequence[Mapping[str, Any]], models: Sequence[Any]) -> Result:
    """The whole check over the register's weight rows and the catalogue's models."""
    result = Result()
    for row in rows:
        label = f"{row.get('id', '?')} {row.get('name', '?')}"
        _licence_said(label, row.get("licence"), row.get("status"), result)
        for role in ROLES:
            _party_said(label, role, row.get(role), result, register=True)
    by_name = {row.get("name"): row for row in rows}
    for model in models:
        label = f"the catalogue's {model.name}"
        held = by_name.get(model.name)
        if held is None:
            result.refused.append(
                f"{label}: the licence register has no row for it {WHY}"
            )
            continue
        if model.licence != held.get("licence"):
            result.refused.append(
                f"{label}: its licence {model.licence!r} is not its register row's "
                f"{held.get('licence')!r} {WHY}"
            )
        for role in ROLES:
            mine = getattr(model, role)
            if (mine.name, mine.country) != _party_key(held.get(role)):
                result.refused.append(
                    f"{label}: its {role} ({mine.name}, {mine.country}) is not its register row's "
                    f"{_party_key(held.get(role))} {WHY}"
                )
    return result


def _in_release(row: Mapping[str, Any]) -> bool:
    """A row the register keeps but marks `not_in_release: "<version>"` (W8b, the owner's R273) ships in no release of that
    version, so its seats and licence are not read for it: it stays in the register, named, until it comes back."""
    return not row.get("not_in_release")


def _weights(rows: Sequence[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    return [
        r for r in rows if isinstance(r, Mapping) and r.get("kind") == "weight" and _in_release(r)
    ]


def _models(catalogue: Path) -> Sequence[Any]:
    """The catalogue's models, through its own strict reader. Core's `packages` is put on the path, as
    `tools/schemas_check.py` does, so a caller with the Build folder alone on it (CI's licence job, which
    reaches this through `release_refusal`) reads it too."""
    packages = str(CORE / "packages")
    if packages not in sys.path:
        sys.path.insert(0, packages)
    from schemas.model_catalogue import read_catalogue

    return read_catalogue(catalogue).models


def check(catalogue: Path = CATALOGUE, register: Path = REGISTER) -> Result:
    return _check_rows(_weight_rows(register), _models(catalogue))


def release_lines(
    rows: Sequence[Mapping[str, Any]], catalogue: Path = CATALOGUE
) -> list[str]:
    """Everything that holds a release (ADR-154 decision 5; review2's M1): every refused line and every
    unconfirmed one of the whole check, over the register's rows as given. `tools/licence_register.py`'s
    `release_refusal` names each, so both release paths wait for any allow-list problem, not only an unread
    seat, and whether or not CI's own allow-list job ran."""
    result = _check_rows(_weights(rows), _models(catalogue))
    # Its own words, never the register's `unconfirmed:`, so the register's own lines stay countable.
    return [f"refused — {line}" for line in result.refused] + [
        f"not read yet — {line}" for line in result.unconfirmed
    ]


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m tools.model_allow_check", description=__doc__.split("\n")[0]
    )
    parser.add_argument("--catalogue", type=Path, default=CATALOGUE)
    parser.add_argument("--register", type=Path, default=REGISTER)
    parser.add_argument(
        "--release",
        action="store_true",
        help="refuse an unread seat or licence too, as a release does",
    )
    args = parser.parse_args(argv)
    result = check(args.catalogue, args.register)
    for line in result.refused:
        print(f"refused: {line}")
    for line in result.unconfirmed:
        print(f"unconfirmed: {line}")
    if result.refused or (args.release and result.unconfirmed):
        print(
            f"model-allow-check: {len(result.refused)} refused, {len(result.unconfirmed)} unconfirmed"
            + (
                " (a release waits for every unconfirmed one)"
                if args.release and result.unconfirmed
                else ""
            )
        )
        return 1
    print(
        "model-allow-check: every model's publisher and origin on the allow list, its licence Apache-2.0 or MIT"
        + (
            f"; {len(result.unconfirmed)} unconfirmed, which a release refuses"
            if result.unconfirmed
            else ""
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
