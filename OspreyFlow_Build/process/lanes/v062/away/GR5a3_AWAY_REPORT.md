# GR5a3 away report: a working pack's items moved, refreshed and removed

Away build session, night of 28 to 29 November 2026, branch `away/GR5a3`, cut from `away/GR5a2`. Brief:
`drafts/reports-alerts:…/reports_alerts/GR5a3.md`; every question built as (a). GOV.UK page only; nothing pushed or merged into main;
tests only through `~/osprey-d246/d246_ns.sh` at nice 19.

## What was built

- **Beside each item** on the Packs page's working pack (`apps/pages/server/packs.ts`, `tree-govuk/packs.njk`), React's three
  controls, each naming its item in words (a trend's title, an entity's name, an assessment's statement, a note's or an alert's words,
  cut at 80 characters; never an id):
  - **"Move 'X' up" / "Move 'X' down"**: the order seen travels in the form; the page reads the pack again as the person and sends
    nothing if it changed ("This pack's order was changed while you had it open. Here it is now."), else swaps the item with its
    visible neighbour of **any kind** and `PUT`s every item it was sent, then `303` to `#pack-item-N`. Either 422 says the same
    sentence. The move is **GR4b's own code**: `movedOrder` in `server/views/packTrendsWords.ts` now calls a shared `swapped`, which
    the Packs page calls too (no second copy; the pack-trends tests stayed green).
  - **"Refresh 'X'"**, on a trend or an alert alone: `POST …/items/{id}/refresh`, `303` with "Refreshed: the earlier snapshot is kept in
    the pack's history." (no question first, Q1 (a)).
  - **"Remove 'X'"**: a link to `/packs?case=…&pack=…&remove=<id>`, the question "Remove 'X' from this pack? A published version keeps
    it.", "Remove" or "Cancel"; then `DELETE …/items/{id}` and `303`.
  - A 404 on a refresh or a removal (an item gone, or another pack's) is "That item is no longer in this pack." with the pack as it is
    now (Q2 (a)); a 403 "Only an editor of this case can change a pack."
- **Goldens** (`pack-routes`): `items`, `items-withheld`, `items-changed`, `refresh`, `remove`, `gone`, `items-viewer`; the store
  stand-in gained `replace_item` (the old snapshot kept as an earlier one) and `remove_item`; a `204` is held as a body of `null`.
- **Tests**: `test/govuk/packs-items.test.ts` (PK33 to PK46); keyboard PKK8 to PKK10 (a case per action), scripts-off PKO3. The PK13
  census treats `PackItem.id` as sent, not drawn (hidden fields and the removal's address), as GR4b's TS8 does.
- **Scenario PK33 to PK46**; the row carries PK1 to PK46, slice `GR5a1, GR5a2, GR5a3`.

## Red, then green

Red (`… red: no move, refresh or remove`, the test before the actions): `Tests 13 failed | 1 passed (14)` (PK42, no token, green as
a guard).

Final run on `4c5895fdf` (then one test-only type fix, re-checked: typecheck clean, packs-items 14 passed):

```
pytest tests/glass_trees + the four named gate files   2356 passed, 24 skipped
npm test --workspace apps/pages                        1296 passed, 2 failed (the two traversal probes, the server's own: GR4b report)
npm run lint                                           clean
npm run typecheck                                      one error in packs-items.test.ts (a form list's type), fixed: clean
node scripts/no_react_check.mjs                        PASS (315 resolved packages, 288 source files, 111 modules reached, 0 bundle files)
ruff check . (Core)                                    All checks passed!
make design-check                                      pass 31, fail 0
playwright keyboard/ scripts-off/ (whole GOV.UK set)   63 passed
```

## Questions and findings

1. **The brief's citation for the store's second refusal** (`services/api/packs.py:699`, "the draft changed while it was being
   reordered") is `set_order`, which no route calls (GR4b report, finding 2); the order route's store refusal is the pure
   `reorder_visible`'s, and PK35 holds both 422s to one sentence.
2. **Moved items land by number** (`#pack-item-N`): the heading ids are positional, so the fragment points at the moved item's new
   place, as on trends shown together.
3. No owner's-kind question.

## Not done

- No scan-map row (the conductor's). `graphify update .` not run.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none for this part. GR5a1's and GR5a2's catch-ups each hold one, carried on this branch.

**Level with main at `ac0fb1d5e`.** I merged `away/GR5a2`, which holds main, the R-b chain to GR5a2, and their
catch-ups. The merge was clean: no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `packs-items`, `packs-add`, `packs`, `pack-trends-order` and `pack-trends` | 83/83 |
| `pytest tests/glass_trees/` (whole folder), `test_pages_setting.py`, the citation test and the two word tests | 2,406 passed, 24 skipped |
| Playwright `keyboard/` and `scripts-off/` | 67/67 |
| `npm run lint`, `npm run typecheck` | both exit 0 |
| `scripts.page_goldens --check` | every route as it answers now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Review against the brief.**
- **Cases 1 to 11 and 13 to 15** are PK33 to PK46.
- **Case 12 ("a published pack: none of the three drawn")** has no case of its own. It holds by the page's structure: this
  page reads and draws only the working pack, and GR5b draws the published versions.
  - A reader who may not read the working pack gets the unknown path's page.
  - Since GR5a2's catch-up, PK29 holds that page to the unknown path's page byte for byte, so it carries no control of any
    kind.
  - GR5b must give its published-version view a case showing it draws none of the three.
- **PK40's refused writes** are drawn on the pack page in one sentence, as PK40 says: not the unknown path's page, and
  correctly so.
- PK33 to PK46 sit inside PK, after PK32.
- No scan row is needed.

**Findings.** None needing a change.

**Still open.** Case 12, for GR5b, as above.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
