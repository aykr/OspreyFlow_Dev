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
