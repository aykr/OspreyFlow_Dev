# GR3d — away build report (28 November 2026)

Branch `away/GR3d`, cut from `away/GR3c`. Not pushed and not merged. The brief, with its proposed row, is at
`process/lanes/v062/slices/GR3d.md`.

## Read this first: GR3d's merge waits for RM1c

The brief's row says **After: GR3c, RM1c**. RM1c (an alert's own page at `/alerts?alert=<id>`) is not built and is not on
main, and its own merge waits on the owner's question O5. That is an ordering dependency, not one of the owner's
questions, so GR3d is built in full.
- Until RM1c is in the service, these links lead to a path nothing serves: each newest alert, and *← Back to the alert*.
- The keyboard cases AK5 and AK6 prove each link is reached and followed (the address changes to `/alerts?alert=…`).
  That is this page's part.
- **GR3d also closes `reports-figures`** (its route written back, its name narrowed). Merged before RM1c, the tree would
  call the Figures complete while two of its links go nowhere. So: merge after RM1c.

Under the owner's O1, this part is built to (a), as GR3c was: it writes back the route that GR3c emptied. Under O1 (b),
GR3c's three test edits are not made, and this part changes only the name.

## What was built (GOV.UK page only, scripts off, by keyboard)

- **The rule filter:** a GET form (`/reports`) with hidden `case`, `weeks` and `from`, a `govuk-select` "Rule" and a
  button "Show".
  - The options are "Every rule" plus the reader's own groups, built from the rows the route sent: raised, open and team,
    typologies by name, then hotlists, then the rest (React's `groupsOf`).
  - Under a rule, the open alerts, raised each week, raised by rule, the headline and the team view show that group alone.
  - Closed by outcome and time to close say " (every rule)".
  - Hotlist matches are drawn only for every rule or for the hotlists.
  - A group the reader's figures do not hold is every rule.
  - The period links keep `rule` and `from`. The download link does not, because the feed is every rule.
  - The route is asked with `weeks` alone.
- **Opened from an alert:** `from=<plain name>` (checked with `plainName.identifier`) draws a `govuk-inset-text` saying
  "Opened from an alert", with *← Back to the alert* linking to `/alerts?alert=<id>`, the id URL-encoded.
- **The newest alerts:** each drawn page reads `GET /v1/investigations/{id}/alert-queue` once, with no query, as React's
  `fetchNewestAlerts` does.
  - Rows pass the queue page's own strict reader (`alertQueueWords.queueRows`) and are then read for the id (a plain
    name), status, kind, typology and summary.
  - The page shows the five newest still in the queue, newest first (ties keep the route's order), of the chosen group.
    Each is "<rule>: <summary>" as a link to `/alerts?alert=<id>`, with its age counted from the figures' own
    `generated_at`.
  - Then, always, "See every alert in the queue" links to `/alert-queue?case=…`.
  - A 403 from the queue draws nothing of it; any other failure says "The newest alerts could not be read just now."; the
    figures always stand.
- **The row:** `reports-figures` gets `route: "/reports"`, a name narrowed to the Figures, and scenario ids AM1 to AM22.
  GR3c's three O1 edits are reverted to their closed form (`/help` and `/reports`; `reports-figures` and `help`). The
  Help scenario's pinned name for the row is updated too.
- **Goldens:**
  - A new registered route `alert-queue` (`alert_queue_route.py`). The queue's read is stood in for as the reader
    (`report_route.seen_by`), at the same seam as the report route's. There is one golden per drawn page's world and
    reader.
  - A new reader, `data-engineer`: the role holds the queue's read and the figures' read, and is refused the rows with the
    route's own 403 `queue_rows_not_offered`.
  - Alerts carry synthetic summaries.
  - `past-the-bound` is re-weighted to 1 alert the OFFICIAL reader may see and 10,004 only the SECRET reader may see.
    `would_be` is still 10,005, and the bound is still counted from what each reader sees. The OFFICIAL reader's drawn page
    now reads the queue, and its golden would otherwise have held about 10,000 rows.
- **Tests:**
  - New file `reports-figures-filter.test.ts`: 13 cases, AM18 to AM22, with their plants.
  - Keyboard **AK4** (the filter: type in the select, Tab, Enter), **AK5** (Enter on a newest alert) and **AK6** (Enter
    on the way back). AK1's tab order gains the select, *Show*, the newest link and the queue link.
  - Knock-on edits in GR3c's and GR3a's files:
    - the heading list gains *Newest*;
    - AM8's stops and its forms check: one GET form, no POST, no textarea;
    - AM9 and AM17 count three reads;
    - `generated_at` leaves `LEFT_OUT`, since the ages are counted from it, which the census showed;
    - AM4's words for one alert.
- **Scenario AM:** AM18 to AM22 go after AM17. AM8, AM9, the left-out paragraph and the owner's paragraph are edited in
  place: the filter and the newest alerts are now drawn, and the paragraph says how this page differs from React (below).

## Red, then green (all through `~/osprey-d246/d246_ns.sh`, `REPO=~/away-reports`, from `OspreyFlow_Core`)

| Run | Command | Result |
| --- | --- | --- |
| Red | `npm exec --workspace apps/pages -- vitest run test/govuk/reports-figures-filter.test.ts` | **11 of 13 failed**. The 2 that passed were absence checks |
| Green | the three page test files | 183 of 183 |
| Plant: Show out of the tab order | `tabindex="-1"` on the button, then the keyboard spec | AK1 and AK4 red; restored, then 6 of 6 |
| Keyboard and scripts off | `npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/ scripts-off/` | 49 passed |
| Full pages suite | `npm test --workspace apps/pages` | 1,246 of 1,248 passed on the rerun. The 2 failures are the known traversal probes. The first run also had `secretFiles.test.ts` red once ("the Dockerfile included"); it passed alone and on the rerun, and it scans its own temporary folder |
| Checks | lint, typecheck, `no_react_check.mjs`, `ruff check .`, `design-check` | all clean (design 0) |
| Python | GR3c's list, plus `test_govuk_alert_queue_scenario.py` and `test_govuk_help_scenario.py` | 854 passed |

## The brief's questions

Both are (a); neither is the owner's.
- **Q1:** five newest, then the link to the whole queue.
- **Q2:** every reader the rows are sent to gets each alert's link. React gives a button only where Rules and Monitoring
  is offered. RM1c's page must answer a reader it is not offered to as a missing alert. RM1c's verifier should check that,
  since this part relies on it.

## Where I went beyond or beside the brief

- **The ages are counted from `generated_at`, not the server's clock.** It is the route's own moment, so the page adds no
  time of its own and the tests do not drift day to day.
- **The `alert-queue` golden route may collide with RM1b.** RM1b (the queue page on the queue route's goldens, branch
  `away/RM1b`, not merged) may register a route of the same id. The conductor should reconcile them: one module, both
  parts' worlds.
- **For GR6b and later parts:** `EXPECTED_FUNCTIONS = 50` in `test_govuk_help_scenario.py` and `len(real_rows()) == 50`
  in `test_tree_parity.py` pin the row count, so every part that adds a FUNCTIONS row edits both.

## What the Mac's verifier should look at first

1. `newestRowsOf` and `newestFor`. The strict reader comes first; a 403 is said as nothing; any other non-200, or a body
   that is not the rows, is "could not be read".
2. The filter decides nothing about access: the route is asked as before, and `groupsOf` reads only rows sent. AM19
   proves an OFFICIAL reader is never offered the SECRET-only group.
3. The links to `/alerts?alert=…`, and **the merge order after RM1c**.
