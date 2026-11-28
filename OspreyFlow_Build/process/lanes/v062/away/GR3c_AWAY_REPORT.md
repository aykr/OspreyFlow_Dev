# GR3c — away build report (28 November 2026)

Branch `away/GR3c`, cut from `away/GR3b2` (its last commit is the GR3b2 report). Not pushed and not merged. The brief, with
its proposed row, is at `process/lanes/v062/slices/GR3c.md`.

## The owner's question this part is built under

**O1 (`/reports` holds `reports-figures`' route while the function is not done): built to the recommendation, (a).** O1
stops only this part's merge.
- `FUNCTIONS.yaml`'s `reports-figures` row now has `route: ""`, with a comment.
- The page still serves `/reports`, and `routes.yaml` still lists it. HP9 allows an empty route while a function is not
  complete.
- Three tests pinned the row's route, and each now says GR3d writes it back:
  - `test_govuk_alert_monitoring_scenario.py`'s `function_problems`. Its plant is now "the route written back before
    GR3d".
  - `test_govuk_help_scenario.py`: the rows with a route are `/help` alone.
  - `test_tree_parity.py::test_the_real_tree_is_partial`.
- **If the owner rules (b)**, the row keeps `/reports` and those three edits are reverted. That is a small revert.

## What was built (GOV.UK page only, scripts off, by keyboard)

- **The POLE summary** (`views/alertMonitoringWords.ts`, `poleFigure`), drawn when the route sends `pole`:
  - a plain SVG chart of the route's five classes in its order, plus *Other (not in this ontology)*, before the captioned
    table "Records by POLE class";
  - a second table, "Records by type";
  - "Links: N", and "Records before resolution, counted at <24 Oct 2026 09:05 UTC>; not for the period.", using a copy of
    `utcStampOf`;
  - a case with nothing counted says so, and still says the links and the day counted.
- **Customers by KYC status** (`kycFigure`), drawn when the route sends `kyc`: the route's three counts in words, and a
  chart of the bands before "Customers by risk band".
- **The strict reader:** `kyc` and `pole` must be present, as `null` or as a full card. Any missing field is the 502
  page.
- **The CSV download** (`server/alertMonitoring.ts`, `sendCsv`):
  - The link *Download the figures (CSV)* is drawn for a holder of `read_report_feed`, to `/reports?case=…&weeks=…&format=csv`.
  - That request makes one call, `GET …/reports/feed?weeks=…&format=csv`, as the person.
  - The body is sent byte for byte, but only if its first line is the route's CSV header. It goes out as
    `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="case-report-<weeks>-weeks.csv"`.
  - 403 and 404 give the one 404 page; 409 gives the bound's page; anything else gives 502.
- **The Reports places**, in `server/views/reportsNav.ts` and the partial `tree-govuk/reports-nav.njk`:
  - Figures, Trends, Packs, Published and Data feeds, in React's order and words.
  - Figures is always drawn. Each other place is drawn only when its page is in the service's page list for the tree and
    `/v1/me/rights` holds its right.
  - The current place is said and not linked, like the page's own periods.
  - The page list reaches the handler through one line in `server/app.ts` (`app.locals["pagePaths"]`). This is the one
    shared-file edit.
  - `GET /v1/me/rights` is read once per drawn page (and once for a 409 page), never for a 404.
- **Goldens:**
  - two new registered routes, `report-feed` (7 goldens) and `me-rights` (one per reader);
  - two new worlds: `cards` (`main`'s alerts and held rows, plus a case reading `fibo` and `niem`, so both cards are sent)
    and `kyc-only` (`fibo` alone);
  - a new `analyst` reader (the analyst role: the four places' rights, no `read_report_feed`);
  - each world now has a graph of its own (`WorldGraph`: customers as the reader, through the real `kyc.assess`) and the
    `cards` world has its own kept per-type counts (`PoleCounts`, through the real `ExploreService` and `pole_figures`);
  - one SECRET customer and SECRET counts, so I15 holds for the cards too.
- **The golden Conduit** serves several routes at once, and non-JSON answers with their own media type.
- **Tests:**
  - New file `reports-figures-more.test.ts`: 20 cases, AM12 to AM17, with their plants.
  - `alert-monitoring.test.ts`:
    - the heading list gains *POLE summary*;
    - the tab order gains the download link;
    - AM9 now holds the two reads;
    - `reportCalls` counts report-route calls alone;
    - `kyc` and `pole` leave `LEFT_OUT`;
    - the field census samples the `cards` world.
  - The keyboard spec gains the download in AK1's tab order, and **AK3**: Enter on the link downloads the CSV
    (rule 13).
- **Scenario AM** gains AM12 to AM17 after AM11, inside AM and before "What each is read from". AM8 and AM9 are edited in
  place, and so is the left-out paragraph: `kyc` and `pole` come off it, and `drawing` stays with its reason.
  `FUNCTIONS.yaml`'s scenario list gains AM12 to AM17.

## Red, then green (all through `~/osprey-d246/d246_ns.sh`, `REPO=~/away-reports`, from `OspreyFlow_Core`)

| Run | Command | Result |
| --- | --- | --- |
| Red | `npm exec --workspace apps/pages -- vitest run test/govuk/reports-figures-more.test.ts` | **16 of 20 failed** (commit `f7b6ab08b`). The 4 that passed were refusals the page already answered as 404/409, and one plant of the places check |
| Green | the same, plus `alert-monitoring.test.ts` | 170 of 170 |
| Plant: no attachment name | `Content-Disposition` removed from `sendCsv`, then AK3 and the new file | AK3 red (`"reports.csv"`), AM15 ×2 red; restored, then green |
| Keyboard | `npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/alert-monitoring` | 3 of 3 |
| Full pages suite | `npm test --workspace apps/pages` | 1,233 of 1,235 passed. The 2 failures are the known traversal probes (they fail on `origin/main` in this namespace) |
| Checks | lint, typecheck, `no_react_check.mjs`, `ruff check .`, `make -C ../OspreyFlow_Build design-check` | all clean; design check 31 passed, 0 failed |
| Python | the row's whole pytest list, plus `test_govuk_help_scenario.py` | 814 passed |

## The brief's questions

All four are (a); none is the owner's.
- **Q1:** the download is the page's own address with `format=csv`.
- **Q2:** a feed refusal is the one 404.
- **Q3:** rights that cannot be read give Figures alone, with no link. This is stricter than React, which offers every tab
  while its rights are unknown.
- **Q4:** `drawing` stays left out and named.

## Where I went beyond or beside the brief

- **`cards` is a superset world** (main's alerts plus both cards). The field census needs one body holding every field
  the route can send.
- **A non-`fibo` case now shows a POLE summary**, as React's `PoleCard` does whenever `pole` is sent. On `main`, whose
  stand-in counts nothing, it says "No records are counted for you in this case."
- **Brief case 11** ("none of the four rights gets Figures alone") cannot happen on this page. Reading the figures needs
  `read_reports`, which is Published's right. It is tested instead as rights not read (Figures alone), and as places
  following the rights rather than the level (an official Viewer is drawn what an Editor with the same rights is).
- **The places' keyboard case:** no place's page exists yet, so there is no place link to reach. The first part that
  adds one (GR6b, Data feeds) adds that step.
- **Security:** no access rule was added or loosened. The link and the places are presentation; the feed route asks
  `read_report_feed` and the case level, and the page passes nothing of a refusal through.

## What the Mac's verifier should look at first

1. `sendCsv`: the CSV is sent only on a 200 whose first line is the route's header, and a 403 or 404 shows nothing of the
   Conduit's.
2. `app.locals["pagePaths"]` in `server/app.ts`, the one shared-file line.
3. `report_route.py`'s `WorldGraph`, `PoleCounts` and the per-golden `get_graph`/`get_explore` overrides. Each asks for
   the reader. `customers_seen_by` and `POLE_COUNTS` by clearance are the I15 stand-ins.
4. The O1 (a) edits in three tests, to undo under (b).

## Addendum (written later the same evening, while building GR6b): five more tests pin the row's route, and are red on this branch

**This branch is red in `make test`; the report above said it was green.** The row's pytest list is green, and so is
`test_govuk_help_scenario.py`. But O1 (a)'s empty route breaks five other page scenario tests, which are outside that
list. Running all of `tests/glass_trees/` on GR6b found them:
- `test_govuk_admin_people_scenario.py`, `test_govuk_boards_scenario.py`, `test_govuk_cases_scenario.py` and
  `test_govuk_document_scenario.py` each assert that the rows with a route are exactly `["/help", "/reports"]`.
- `test_govuk_pack_trends_scenario.py` asserts that too, and also asserts that `reports-figures` has the route
  `/reports`.
- On this branch only `/help` is routed (checked against this branch's `FUNCTIONS.yaml`), so all five are red.

GR3d writes the route back, and those five are green on `away/GR3d` without change. **So under O1 (a), merge GR3c and
GR3d as one train, or not at all.** Under (b), nothing here is needed.

To close this on GR3c alone, add `/reports`-less pins in those five files. They would only be undone by GR3d, which the
branches cannot carry without a merge. That is why I did not do it here.
