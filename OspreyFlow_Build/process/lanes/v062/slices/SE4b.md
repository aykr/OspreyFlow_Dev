# Slice SE4b · SE4 · Every export route asks `export_override` for an override (the owner's "SE-EO")

- **Build id:** SE4 (security; slice id SE4b, the owner's "SE-EO").
- **Kind:** a security part in the Conduit. The owner's ruling of 28 November 2026, about 18:45 UTC (RULINGS.md, R-O4 (a)). It is never accepted narrower: a security rule.
- **After:** nothing. GR6a2 merges after it and offers the override's fields only to a holder of the right.
- **Status of this brief:** written by the conductor from the reports-alerts drafting session's finding (`drafts/reports-alerts`, INDEX.md, O4), checked on main on 28 November. Re-read every line before you rely on it.

## The finding

- `packages/schemas/rights.py:30` declares `EXPORT_OVERRIDE = "export_override"  # C6, Editor: a consult-originator item, justified`.
- **No service reads it.** A search of `OspreyFlow_Core/services/` finds no use of it outside generated types and the role catalogue.
- The two export routes require only `Right.EXPORT` (`services/api/app.py:8994` and `:20452`).
- The pack export (`services/api/packs.py`, about lines 297 to 308) and the case export (`services/api/export.py`, its override, about lines 125 to 131) accept an override (a justification and an originator reference) from any holder of `export`.
- Help and the role catalogue say the right gates the override (`packages/glass-shared/src/help/roles.ts:51`: "Export an item that asks its originator first, with a reason.").

## What

1. **Every export route that takes an override asks for `export_override` for it.** Find every route by reading, not only the two lines above, and list each in your report with file and line.
   - A holder of `export` without `export_override` who sends a justification or an originator reference is refused. The refusal is in words, and nothing is exported. Name the refusal code and say it in the response's own words.
   - A holder of both may override, exactly as today: the ledger row and the withheld-item manifest are unchanged.
   - An export with no override attempt is unchanged for a holder of `export` alone.
2. **Red first (rules 4 and 15), with the planted fault at the real call site:** for each route, a test where an `export` holder without `export_override` sends a justification and an originator reference.
   - It is red on main (the override is accepted) and green after the fix.
   - Also plant the check removed from one route and show that route's test red.
3. **The rights shown to the Glass:** if `RightsResponse` or the Admin role catalogue already carry the right, change nothing there. If a client needs to know whether a principal holds it, say so in your report; do not add it.
4. **Not in scope:**
   - the page service and GR6a2's form;
   - the role catalogue's wording;
   - any decision record. If the code shows the right was meant for every exporter, stop and ask: that is the owner's ADR-112 point.

Binding: process/CLAUDE.md rules 3, 4, 12 and 15; British English.

## Acceptance test

`OspreyFlow_Build/tests/services/api/test_export_override_right.py` (new, red on main).

## Checks

- The export, pack and ledger tests that need no live store (ports pinned to 9).
- `test_route_rights.py`.
- Ruff.

The live export tests run in the merge's live step. **Before your final report, run by hand the cheap checks the conductor will run again before the merge.**
