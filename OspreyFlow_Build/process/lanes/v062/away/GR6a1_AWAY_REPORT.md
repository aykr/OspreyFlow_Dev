# GR6a1 away report: published packs as a GOV.UK page (the list, and one read as a reader)

Away build session, night of 28 to 29 November 2026, branch `away/GR6a1`, cut from `away/GR5b`. Brief:
`drafts/reports-alerts:…/reports_alerts/GR6a1.md`; every question built as (a). GOV.UK page only; nothing pushed or merged into main;
tests only through `~/osprey-d246/d246_ns.sh` at nice 19. **GR6a2 (the export) was not built**, as the owner's word said: it waits for
the export security part (INDEX O4).

## What was built

- **The page** `apps/pages/server/published.ts` (`reports-published`, `/reports/published`, GET only, GOV.UK tree; Q1 (a)),
  `tree-govuk/published.njk`, `server/views/publishedWords.ts`:
  - `?case=…`: React's heading "Published packs", each pack's newest live version as a link in React's words "{title} · Version {n},
    {date}", in the order sent; empty: "No pack has been published in this case yet."
  - `?case=…&pack=…`: the newest version the route sends (Q2 (a)): its title, "Version N, published on D by NAME." ("someone" where
    the route sends no name, never the id), "Marking of this version: X", the shared withheld sentence once, then each item in the
    order sent by its kind, read by the Packs page's one reader (`packItemWords.ts`). Read-only: no form, no button in the main
    landmark; a `POST` is a path nothing serves.
  - Any refusal is the unknown path's page; a 401 the Studio's words; a failure or an unreadable body "could not be read" (502). The
    Reports places' navigation is drawn above.
- **The row** `reports-published` (scenario PB1 to PB12, route empty until GR6a2, slice GR6a1); `/reports/published` in `routes.yaml`
  and the page in `pageList.ts`, each on its own line at the end.
- **Scenario PB** in spec/08, directly after Scenario PK; `tests/glass_trees/test_govuk_published_scenario.py` (new, 28 cases, 19
  plants).
- **Goldens** (`pack-routes`): `published-list`, `published-empty`, `published-read`, and a new reader `no-right` (a Viewer of the case
  whose role holds neither right); the store stand-in lists each pack's newest live version.
- **Tests**: `test/govuk/published.test.ts` (PB1 to PB12, a census over `PublishedPack` and `PublishedPackSummary`, a strict case per
  required field); `keyboard/published.spec.ts` (PBK1, PBK2), `scripts-off/published.spec.ts` (PBO1).

## Changes outside the page, each forced by a pin

- `FUNCTIONS.yaml` has 52 rows: the count pins (the same six Python files and `foundation.test.ts` as in GR5a1) say 52.
- With `/reports/published` served, the Reports places draw "Published" for any holder of `read_reports`: the Packs page's PK15 and
  PKK1 stops, the alert monitoring page's AM8 stops and AK1 tab order, and GR3c's AM17 places now include it; AM4's "the way out is a
  link to each shorter period, and no other" now filters period links (`/reports?…`) so the new place link is not read as a period.
- Every pack test gives the new golden reader a bearer (the golden Conduit refuses to start without one for each reader its files name).

## Red, then green

Red (`506984da0`): `Tests 9 failed | 3 passed (12)` (PB5, PB6 and PB10 green before the page: a path nothing serves already answers 404
and draws no form; their plants are in PB12).

Final runs (`11ecc57ca`, then the pin fixes in `803a90dc4`):

```
pytest tests/glass_trees + the four named gate files   2384 passed, 24 skipped
npm test --workspace apps/pages                        1323 passed, 3 failed: the two traversal probes (the server's own: GR4b report)
                                                       and admin-people AP4, which passed 18 of 18 alone (load; not this part's)
npm run lint / npm run typecheck                       clean / clean
node scripts/no_react_check.mjs                        PASS (315 resolved packages, 294 source files, 111 modules reached, 0 bundle files)
ruff check . (Core)                                    All checks passed!
make design-check                                      pass 31, fail 0
playwright keyboard/ scripts-off/ (whole GOV.UK set)   70 passed
```

## Questions and findings

1. **The version's items are drawn by a copy of the Packs page's item markup** in `published.njk` (without the working pack's
   actions), not a shared Nunjucks include: the views are one (`packItemWords.ts`), the markup twice. A shared partial is a small
   follow-up if the owner wants it.
2. **Every new Reports place moves other pages' pinned stops.** Each page that pins its whole tab order (alert monitoring, Packs)
   changed when Published was served, as GR3c's design intends (the page list decides the places). GR6b's Data feeds and GR4d's
   Trends will move them again; a pin that reads the places from the page list would stop that churn.
3. No owner's-kind question. GR6a2 is not started (O4).

## Not done

- GR6a2, GR4d1, GR4d2: not built, as instructed.
- No scan-map row for `test_govuk_published_scenario.py` (the conductor's; it reads named files only). `graphify update .` not run.
