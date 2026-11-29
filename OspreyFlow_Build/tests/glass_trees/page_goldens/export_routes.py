"""The pack export's goldens (slice GR6a2): `POST /v1/investigations/{id}/packs/{pack_id}/export` (`export_pack_route`) and the published
version it exports (`GET …/packs/{pack_id}/published`), in `services/api/app.py`, run in process for the GOV.UK Published page's Export PDF
(`apps/pages/server/published.ts`; `apps/pages/test/govuk/published-export.test.ts`).

**What runs for real:** the app and the route, its right (`export`, asked first), **SE4b's `refuse_override_without_the_right`** (an
override sent without `export_override` refused, before the gate, the ledger and the audit), its case dependency (Editor: the 403 for a
Viewer), `packs.readable_version` and **the whole of `packs.export_pack`**: each item checked again as the exporter, what they may not see
withheld and said as a yes or no, the consult-originator check (`OverrideRequiredError`, the 422 naming the items), the highest marking,
the mark and **the ledger entry**, and the audit row; the 403 `export_refused` when nothing is within the exporter's handling.

**What stands in, at the narrowest seam:** the pack store, the cases, the graph, the alerts, the names and the audit are `pack_routes`'
stand-ins (each answering as the reader it is handed); the export ledger is `Ledger`, which keeps each entry recorded, so a check reads
whether an export wrote it; the deployment's manifest policy is ADR-045's default, `disclose`.

**The worlds**, every item synthetic (rule 9), in the case `case-estuary`, each pack published once on 20 November 2026:

* `export`: two OFFICIAL notes with a SECRET one between them: exported by an OFFICIAL editor (the SECRET note withheld, said as a yes)
  and by a SECRET one; refused for the level to a Viewer, and for the right to a reader of reports alone;
* `consult`: a note whose handling asks its originator first (`S2`): exported with nothing (the 422 naming it), with a justification and an
  originator reference by a holder of `export_override`, and by a holder of `export` alone, with nothing (the 422) and with an override (the
  403 naming `export_override`: SE4b, the owner's R-O4 (a));
* `secret-only`: a pack of a SECRET note alone, exported by an OFFICIAL editor (403 `export_refused`).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import pytest

from . import pack_routes as packs_world
from .shapes import Ask, Golden

ROUTE_ID = "export-routes"
CLOCK_MODULES: tuple[str, ...] = ("services.api.app", "tests.glass_trees.page_goldens.pack_routes", "services.api.packs")

CASE = packs_world.CASE
PACKS = {"export": "pack-export", "consult": "pack-consult", "secret-only": "pack-secret-only"}
OVERRIDE = {"justification": "The originator agreed by telephone on 19 November.", "originator_reference": "ORIG-2026-114"}

_EXPORTER = ("analyst",)
_EXPORT_ALONE = ("right:export", "right:read_reports")
READERS: dict[str, packs_world.Reader] = {
    "export-official": packs_world._reader("export-reader-official", "OFFICIAL", "editor", _EXPORTER),
    "export-secret": packs_world._reader("export-reader-secret", "SECRET", "editor", _EXPORTER),
    "export-consult": packs_world._reader("export-reader-consult", "OFFICIAL", "editor", _EXPORTER),
    "export-overrider": packs_world._reader("export-reader-overrider", "OFFICIAL", "editor", _EXPORTER),
    # The keyboard's walk: the 422 met first, then the override, one after the other in one file.
    "export-overrider-2": packs_world._reader("export-reader-overrider-2", "OFFICIAL", "editor", _EXPORTER),
    "export-no-override": packs_world._reader("export-reader-no-override", "OFFICIAL", "editor", _EXPORT_ALONE),
    "export-no-override-2": packs_world._reader("export-reader-no-override-2", "OFFICIAL", "editor", _EXPORT_ALONE),
    "export-refused": packs_world._reader("export-reader-refused", "OFFICIAL", "editor", _EXPORTER),
    "export-viewer": packs_world._reader("export-reader-viewer", "OFFICIAL", "viewer", _EXPORTER),
    "export-no-right": packs_world._reader("export-reader-no-right", "OFFICIAL", "editor", ("reports_viewer",)),
}
RIGHTS = Ask(path="/v1/me/rights")


def _published(world: str) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/packs/{PACKS[world]}/published")


def _export(world: str, body: dict[str, Any] | None = None) -> Ask:
    return Ask(path=f"/v1/investigations/{CASE}/packs/{PACKS[world]}/export", method="POST", json=body or {})


def goldens() -> list[Golden]:
    return [
        *(Golden("me", reader, [RIGHTS]) for reader in READERS),
        Golden("export", "export-official", [_published("export"), _export("export")]),
        Golden("export", "export-secret", [_published("export"), _export("export")]),
        Golden("export", "export-viewer", [_published("export"), _export("export")]),
        Golden("export", "export-no-right", [_published("export"), _export("export")]),
        Golden("consult", "export-consult", [_published("consult"), _export("consult")]),
        Golden("consult", "export-overrider", [_published("consult"), _export("consult", OVERRIDE)]),
        Golden("consult", "export-overrider-2", [_published("consult"), _export("consult"), _export("consult", OVERRIDE)]),
        Golden("consult", "export-no-override", [_published("consult"), _export("consult")]),
        Golden("consult", "export-no-override-2", [_published("consult"), _export("consult", OVERRIDE)]),
        Golden("secret-only", "export-refused", [_published("secret-only"), _export("secret-only")]),
    ]  # fmt: skip


# ------------------------------------------------------------------------------------------------ the world


def _consulted(item_id: str, text: str) -> Any:
    """A note whose handling's sanitisation code asks its originator first (the UK LE scheme's `S2`)."""
    from services.api.packs import StoredPackItem, marking_of

    handlings = [packs_world._handling().model_copy(update={"sanitisation_code": "S2"})]
    return StoredPackItem(id=item_id, kind="note", marking=marking_of(handlings, packs_world._scheme()), added_by="someone-synthetic",
                          added_at=packs_world._ADDED, handlings=handlings, note=text)  # fmt: skip


def _world(world: str) -> Any:
    note = packs_world._note
    if world not in PACKS:
        return packs_world.MemoryPacks({})
    if world == "export":
        items = [note("item-export-quay", "Seen at the quay on the Tuesday.", minute=1),
                 note("item-export-secret", "A note only a SECRET reader may see.", "SECRET", minute=2),
                 note("item-export-toll", "Paid at the toll on the Wednesday.", minute=3)]  # fmt: skip
        title = "Estuary movements"
    elif world == "consult":
        items = [_consulted("item-consult-source", "A source asks to be consulted before this leaves the service.")]
        title = "A source's report"
    else:
        items = [note("item-secret-only", "A note only a SECRET reader may see.", "SECRET", minute=1)]
        title = "A SECRET review"
    pack = packs_world.Pack(PACKS[world], title, list(items))
    pack.versions = [packs_world._version(pack.id, 1, items, day=20)]
    return packs_world.MemoryPacks({pack.id: pack})


class Ledger:
    """The export ledger: each entry the gate records, kept, so a check reads whether an export wrote one."""

    def __init__(self) -> None:
        self.entries: list[Any] = []

    async def record(self, entry: Any) -> None:
        self.entries.append(entry)


#: Each golden's ledger as the run left it, by golden name: `test_page_goldens.py` reads that a refused override recorded nothing.
LEDGERS: dict[str, Ledger] = {}


# ------------------------------------------------------------------------------------------------ the run


def run(chosen: Sequence[Golden], monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from types import SimpleNamespace

    from fastapi.testclient import TestClient
    from services.api import packs
    from services.api.app import (
        app,
        get_alerts_store,
        get_analytics,
        get_audit,
        get_config,
        get_export_ledger,
        get_graph,
        get_handling_scheme,
        get_investigations,
        get_pack_store,
        get_principal,
        get_principal_names,
    )
    from services.api.export import export_manifest_policy_from_value

    scheme = packs_world._scheme()
    out: dict[str, Any] = {}
    for golden in chosen:
        reader = READERS[golden.reader]
        ledger = Ledger()
        made = iter(f"export-{golden.reader}-{n}" for n in range(1, 100))
        monkeypatch.setattr(packs, "new_id", lambda made=made: next(made))
        give = packs_world._giving
        app.dependency_overrides.update({
            get_principal: give(reader.principal),
            get_investigations: give(packs_world.Cases(reader)),
            get_pack_store: give(_world(golden.world)),
            get_graph: give(packs_world.NothingCited()),
            get_analytics: give(packs_world.NothingCited()),
            get_handling_scheme: give(scheme),
            get_audit: give(packs_world.Audit()),
            get_principal_names: packs_world.Names,
            get_alerts_store: packs_world.WorldAlerts,
            get_export_ledger: give(ledger),
            get_config: give(SimpleNamespace(export_manifest_policy=export_manifest_policy_from_value(None))),
        })  # fmt: skip
        client = TestClient(app)
        answers = [packs_world._answer(ask, client.request(ask.method, ask.path, params=ask.query, json=ask.json,
                                                           headers={"Authorization": "Bearer golden"}))
                   for ask in golden.asks]  # fmt: skip
        LEDGERS[golden.name] = ledger
        out[golden.name] = {
            "route": ROUTE_ID,
            "world": golden.world,
            "reader": golden.reader,
            "clearance": reader.principal.clearance,
            "level": reader.level,
            "written_by": f"python -m scripts.page_goldens --write {ROUTE_ID}",
            "answers": answers,
        }
    return out
