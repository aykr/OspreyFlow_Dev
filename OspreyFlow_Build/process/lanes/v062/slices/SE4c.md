# Slice SE4c · SE4 · The Admin dataset routes check the administrator's unit

- **Build id:** SE4 (security; slice id SE4c).
- **Kind:** a security part in the Conduit, an exception under ADR-152 decision 11 by the owner's ruling. The owner's ruling of 28 November 2026, about 18:45 UTC (RULINGS.md, A-O-A4: (a) for the pages, and a Conduit part to merge before the release). It is never accepted narrower: a security rule.
- **After:** nothing. AD3h, AD3i and AD3j build and merge as React behaves meanwhile.
- **Status of this brief:** written by the conductor from the admin-frame drafting session's finding (`drafts/admin-frame`, INDEX.md, O-A4), checked on main on 28 November. Re-read every line before you rely on it.

## The finding

Four Admin dataset routes check only `administer_system`, not the dataset's owning unit:
- `PUT /v1/admin/datasets/{dataset_id}/egress` (`services/api/app.py:21467`);
- `PUT …/promotion-policy` (`:21491`);
- `PUT …/owners` (`:21640`);
- `GET …/cases` (`:21727`).

Their neighbours, the dry run and the delete, check the owning unit (about `app.py:21813-21814` and `:11942-11944`). So **an administrator of one unit may change, or read the cases of, another unit's dataset.**

## What

1. **Each of the four routes checks the administrator's unit as its neighbours do.**
   - Use the same helper the dry run and the delete use; do not write a new rule.
   - A dataset of another unit is "no such dataset", in the same words and status as a dataset that does not exist (rule 3: its existence is not told).
   - Nothing is changed and nothing is read.
2. **Red first (rules 3, 4 and 15), at the real call site:** for each route, a test where an administrator of unit A acts on unit B's dataset.
   - It is red on main (the change is made, or the cases are listed) and green after.
   - Show that the refusal cannot be told apart from a missing dataset: same status, same body.
   - Plant the check removed from one route and show its test red.
3. **List every other `/v1/admin/datasets/…` route** and say whether it checks the unit, with file and line. Fix none beyond the four. Any other one without the check is a question for the conductor.
4. **Not in scope:** the page service, AD3h to AD3j, the React Admin screens, any decision record.

Binding: process/CLAUDE.md rules 3, 4, 12 and 15; British English.

## Acceptance test

`OspreyFlow_Build/tests/services/api/test_admin_dataset_routes_check_unit.py` (new, red on main).

## Checks

- The Admin dataset store and route tests that need no live store (ports pinned to 9).
- `test_route_rights.py`.
- Ruff.

The live store tests run in the merge's live step. **Before your final report, run by hand the cheap checks the conductor will run again before the merge.**
