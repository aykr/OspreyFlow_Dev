# GR5b away report: a pack published, a version withdrawn, the history; `reports-packs` closes

Away build session, night of 28 to 29 November 2026, branch `away/GR5b`, cut from `away/GR5a3`. Brief:
`drafts/reports-alerts:…/reports_alerts/GR5b.md`; every question built as (a). GOV.UK page only; nothing pushed or merged into main;
tests only through `~/osprey-d246/d246_ns.sh` at nice 19.

## What was built

- **"Publish"** on the working pack (`apps/pages/server/packs.ts`, `tree-govuk/packs.njk`): a link to the question ("Publish '…' as
  version N? A published version is frozen: refreshing an item later changes only the working pack.", N the versions plus one), then
  `POST …/publish` with no body and `303` with "Published as version N." The 409 is "This pack holds items you cannot see, so you
  cannot publish it. Someone who can see every item must publish it." (a yes or no, Q1 (a)); the route's "an empty pack has nothing to
  publish" is matched and said "An empty pack has nothing to publish."
- **"Versions"**: a table (number, published on, published by, withdrawn) from `ReportPack.versions` as sent; who by name as the route
  sends it and **"someone" otherwise, never the id** (Q2 (a), differing from React on purpose). Each live version has a form "Why
  version N is withdrawn" and "Withdraw version N" (1 to 500 characters, checked first, the error summary otherwise), sending exactly
  `{"reason"}`; a second withdrawal's 404 says "That version is already withdrawn."
- **"Show history"**: `history=1`, the page again with `GET …/history` read after the pack: "Earlier snapshots", each drawn as an item
  with the day it was replaced, the shared withheld sentence when the route says some are withheld.
- **The row closes**: `reports-packs` has `route: "/packs"`, PK1 to PK62, slice `GR5a1, GR5a2, GR5a3, GR5b`; `test_tree_parity.py`'s
  routed rows now include it; the PK census draws `ReportPack.versions` (taken out of "Left out").
- **Goldens** (`pack-routes`): `publish`, `publish-withheld`, `publish-empty`, `versions`, `history`, `publish-viewer`; the store
  stand-in publishes (max + 1), withdraws once, and reads earlier snapshots as the reader. The name directory stand-in now names the
  official editor too (and a generator-consumed-twice bug in it was fixed before any golden was committed with it).
- **Tests**: `test/govuk/packs-publish.test.ts` (PK47 to PK62); keyboard PKK11 to PKK13; scripts-off PKO4.

## Red, then green

Red (`95dc7fd87`): `Tests 15 failed | 1 passed (16)` (PK57, no token, green as a guard).

Final run on `fc7ce242e`:

```
pytest tests/glass_trees + the four named gate files   2356 passed, 24 skipped
npm test --workspace apps/pages                        1312 passed, 2 failed (the two traversal probes, the server's own: GR4b report)
npm run lint / npm run typecheck                       clean / clean
node scripts/no_react_check.mjs                        PASS (315 resolved packages, 289 source files, 111 modules reached, 0 bundle files)
ruff check . (Core)                                    All checks passed!
make design-check                                      pass 31, fail 0
playwright keyboard/ scripts-off/ (whole GOV.UK set)   67 passed
```

## Questions and findings

1. None of the owner's kind. The tree is still `partial`: closing `reports-packs` is one more row with its route.
2. The history's earlier snapshots are drawn shorter than the working pack's items (heading, replaced day, marking, words, a trend's
   sentence, no chart): enough to say what was replaced; a fuller drawing is a small later change if wanted.

## Not done

- No scan-map row (the conductor's). `graphify update .` not run.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November 2026).

**Owner's questions:** none for this part. GR5a1's and GR5a2's catch-ups each hold one, carried on this branch.

**Level with main at `ac0fb1d5e`.** I merged `away/GR5a3`, which holds main, the R-b chain to GR5a3, and their
catch-ups. The merge was clean: no conflicts.

**Tests and checks.** All run through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO=~/away-cu-reports`.

| Run | Result |
| --- | --- |
| vitest `packs-publish`, `packs-items`, `packs-add`, `packs` and `pack-trends` | 82/82, then 16/16 for `packs-publish` after the fixes |
| `pytest tests/glass_trees/` (whole folder), `test_pages_setting.py`, the citation test and the two word tests | 2,406 passed, 24 skipped |
| Playwright `keyboard/` and `scripts-off/` | 71/71 |
| `npm run lint`, `npm run typecheck` | both exit 0 |
| `scripts.page_goldens --check` | every route as it answers now |
| citation-check | every cited path exists |
| ui-words-check | exit 0 |
| design-check | exit 0 |
| route-coverage-check | no new drift |
| test-file-coverage-check | no new drift |

**Findings and fixes.** Both are in one commit, red first at the real call sites.

1. **PK55 left out one of the brief's refusals and checked only words.** Brief case 9 names three refusals: a pack of
   another case, no level, and no `record_assessment`. PK55 tested the last two, by their words.
   - **Fixed:** all three now give the unknown path's page, byte for byte except for the token and the nonce.
   - **Red first:** `packs.ts`'s `notFound` rendered under another title made it fail.
2. **Nothing showed that an earlier snapshot carries no control.** This was GR5a3's brief case 12, which its catch-up
   carried here.
   - **Fixed:** PK54 now holds that no `pack-snapshot` section holds a form, a remove link or an action.
   - **Red first:** a remove link planted in `packs.njk`'s snapshot made it fail.

**Reviewed and found right:**
- PK47 to PK62 sit inside PK.
- PK58 says "someone", never the id.
- PK59 shows the row closes with `/packs`.
- No scan row is needed.

**Still open.** When this chain meets RM1c and GR6b, the FUNCTIONS count pins take the sum (see GR5a1's catch-up),
and the routed rows add `/packs`.

### The unit review (REP1), 30 November 2026

- **Level with `origin/main` at `d0027a2a4`**, in `catchup/reports-rv`, with all 16 parts of the unit (tips `away/GR6b`,
  `away/RM1e` and `away/GR6a1`) merged together for the first time.
- **Tests**, through `~/osprey-d246/d246_ns.sh` at nice 19: all of `tests/glass_trees` 2,230 passed, 24 skipped; the page service's vitest 1,729 of 1,734 (the 5 are not this unit's: CS61, GV3 and GV19 time out under load in files the unit does not touch and pass alone, 125/125 with the unit's own reports files; the two traversal probes, `foundation.test.ts` and `assetsTraversal.test.ts`, are red on main too); Playwright `keyboard/` and `scripts-off/` 187/187; `test_pages_setting.py` 555 passed; lint, typecheck and `scripts.page_goldens --check` exit 0; design, UI words, route coverage, citation and test-file coverage checks exit 0.
- **Fixed here:** nothing of this part's own; the unit's merge fixes are in `REP1_UNIT_REPORT.md`.
