# Slice GR3c · GR3 · The rest of the Figures on `/reports`: the POLE summary, customers by KYC status and the CSV download; and the Reports places named once for every reports page

**Status: a draft, not ruled.** Written 28 November 2026 by an away drafting session (D295, D297), branch
`drafts/reports-alerts`, read from main at `fa7861f67`. No row in `slices.tsv`. The gap paper's GR3c
(`GOVUK_GAP.md` §3.3, `reports-figures`; stream R-a), with the Reports places' navigation added: every R part's page
needs it, and it is cheapest built once, here.

- **Build id:** GR3. **Dial:** balanced. **Rounds limit:** 2.
- **After:** GR3b2 (the report route's goldens, which this part's cases extend).

## What

GOV.UK page only, scripts off, by keyboard. On GR3a's page (`/reports?case=…&weeks=…`, `server/alertMonitoring.ts`):

1. **The POLE summary** and **customers by KYC status**, each a captioned table and a plain SVG chart before it (the
   owner's chart rule of 24 November 2026, `spec/02_GLASS_FRONTEND.md` 2.0f), drawn only when the route sends them
   (`kyc` and `pole` are `None` when the case has no such card: `packages/schemas/domain.py:1611-1615`).
2. **"Download the figures (CSV)"**, a link to `/reports?case=…&weeks=…&format=csv`: the page reads
   `GET /v1/investigations/{id}/reports/feed?weeks=…&format=csv` as the person and sends its body with
   `Content-Disposition: attachment; filename="case-report-<weeks>-weeks.csv"` (React's name, `ReportsView.tsx:176`).
   The link is drawn only when `GET /v1/me/rights` holds `read_report_feed` (React's `canDownloadFeed`,
   `apps/workspace/src/rights/visibility.ts:73-75`); the route decides either way.
3. **The Reports places**, a GOV.UK sub-navigation drawn by `tree-govuk/reports-nav.njk` from
   `server/views/reportsNav.ts`: Figures (`/reports`), Trends (`/reports/trends`), Packs (`/packs`), Published
   (`/reports/published`), Data feeds (`/reports/data-feeds`), each with the case, in React's order and words
   (`apps/workspace/src/reports/ReportsPlace.tsx:43-67`). A place is drawn only when **its page is in the service's
   page list for this tree** (so later parts add no line here) **and** `/v1/me/rights` holds its right (Trends
   `run_analysis`, Packs `record_assessment`, Published `read_reports`, Data feeds `read_data_feeds`: `visibility.ts`
   :79-81, :93-95, :103-105, :99-101). Figures is always drawn. This is presentation only ("Not a gate — every route
   still checks its own right", `services/api/app.py`, `my_rights_route`, :20726-20730).

## What exists today (read at `fa7861f67`; re-read)

- The figures route fills `held`, `kyc` and `pole` (`services/api/reports.py:479`) and never `drawing`, which stays
  `None` "until drawing boards and promotions are built" (`domain.py:1616-1618`). Spec/08 AM names `kyc`, `pole` and
  `drawing` as left out (the paragraph "Fields of the report the page leaves out", after AM11).
- `KycFigures` (`domain.py:1540-1547`: `customers`, `verified`, `unverified`, `by_band`), `PoleFigures` (:1566-1578:
  `classes` always the five in a fixed order, `other`, `links`, `counted_at`).
- The customers' bound: 409 `limit_exceeded` with `what: "customers"` (`reports.py:315-317`), which the page already
  reads (`views/alertMonitoringWords.ts`, `Limit.what`).
- The feed route (`app.py`, path at :15137, `read_report_feed`): `read_report_feed` right, Viewer; `format=csv` builds
  the CSV with `csv.writer` (`section,label,typology,week_start,value`) and answers `text/csv` with no
  `Content-Disposition` (:15183-15187); it audits `read_report_feed` and writes a `report_feed` ledger row.
- React's words: "Download the figures (CSV)" (`ReportsView.tsx:209`), "POLE summary" (:68), "Customers by KYC status"
  (:257).

## Questions (answered (a))

1. **The download's address.** (a) **The page's own path with `format=csv`**, so it needs no new FUNCTIONS row (one
   id is one page in a tree: `server/pages.ts:133-135`) and the person's bearer stays on the server. (b) A link to the
   forwarder's `/v1/…/reports/feed`: not proposed, the route sends no `Content-Disposition`, so the browser would show
   the text.
2. **A feed refusal** (403 without `read_report_feed`, a 404 case). (a) **The page's one 404** (AM6's words), no CSV
   and nothing of the Conduit's.
3. **The nav when `/v1/me/rights` cannot be read.** (a) **Figures alone, and nothing said**: the nav is a convenience,
   and the figures read decides the page.
4. **Drawing.** (a) **Still left out and still named**, since the route never sends it.

## Round 1's steps

1. Spec/08 AM's rows first (below), then the goldens: `report_route` gains a world with `kyc` and `pole` set and one
   past the customers' bound; a new registered route `report_feed` (CSV and refusals) in `scripts/page_goldens.py`;
   a registered route `me_rights` for three readers (none of the four rights, all four, `read_report_feed` alone).
2. The page: POLE and KYC sections, the CSV branch, the nav partial and its module.
3. The census: `kyc` and `pole` leave the left-out list in AM's paragraph and in the page test's list.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/reports-figures-more.test.ts` (new, red on main) and
`OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py` (AM12 onward, red until written).

| # | Case | Expected | The planted fault |
| --- | --- | --- | --- |
| 1 | A case with the POLE card | the five classes in the route's order, `other` and links, each a table row and a bar; "counted at" from `counted_at` | the classes sorted by count |
| 2 | A case with the KYC card | customers, verified, unverified and each band, table and chart | `unverified` worked out as `customers - verified` |
| 3 | `kyc: null`, `pole: null` | no section and no heading for either | an empty card drawn |
| 4 | Past the customers' bound (409, `what: "customers"`) | AM4's page of words for customers, nothing drawn | the 409 read as the alerts' |
| 5 | A body missing a field `KycFigures` or `PoleFigures` requires | AM7's 502, never a zero | each required field removed in turn |
| 6 | The census | every field of the two types drawn or named; `drawing` still named | `pole` left in the left-out list |
| 7 | CSV, a holder of `read_report_feed` | one `GET …/reports/feed?weeks=12&format=csv` as the person; the body byte for byte; `Content-Type: text/csv`, the attachment name | the CSV rebuilt by the page from the figures |
| 8 | **Access control (rule 4), the feed read:** a reader without `read_report_feed` following the link by hand | the 404 page, no CSV, the Conduit's words nowhere | the 403 body passed through |
| 9 | **Access control, the feed read:** two readers of different clearance | each gets the CSV the route wrote for them (two goldens) | one golden served to both |
| 10 | The link | drawn for a holder only; absent otherwise | the link drawn for every reader |
| 11 | **Access control, the rights read:** the nav for a reader with none of the four rights | Figures alone | a place drawn from the case's level |
| 12 | The nav for a reader with all four, before any other reports page exists | Figures alone (no page yet), and each place appears once its page module is registered (a test page registered in the fixture) | a fixed list of five links |
| 13 | One render | one reports read, one rights read; the CSV branch one feed read and no reports read | a read per place |
| 14 | Keyboard | the download link and each place reachable and working (`test/govuk/keyboard/alert-monitoring.spec.ts`, one case per new action: rule 13) | a link out of the tab order |
| 15 | Scripts off | the download completes by the link | — |

## Checks

`npm test --workspace apps/pages`, lint, typecheck, `no_react_check.mjs`; the scenario file;
`test_page_goldens.py`, `test_route_pins.py`, `test_page_lists_merge.py`, `test_functions_yaml.py`,
`test_tree_parity.py`, `test_no_react_check.py`, `test_pages_foundation.py`, `test_design_gates_reach.py`;
`test_ui_words_check.py`, `test_copy_says_no_client.py`, `test_doc_citations_check.py`;
`tests/harness/test_pages_setting.py`; `ruff check .`; `make -C OspreyFlow_Build design-check`.

## Where its scenario goes

**Scenario AM's new rows, AM12 onward, after AM11** (`spec/08_ACCEPTANCE_SCENARIOS.md:841`), inside AM and before its
paragraph "What each is read from", so no section boundary is touched. GR3d's rows follow these in AM.

## Out of scope

The rule filter, the from-alert note and the newest alerts (GR3d); the other four places' pages (GR4d1, GR5a1, GR6a1,
GR6b); any Conduit change; `apps/workspace`. **The row's route**: see INDEX question O1 (this part empties
`reports-figures`' route under O1 (a), and GR3d writes it back).

## Proposed slices.tsv row

```tsv
GR3c	GR3	The rest of the Figures on /reports: the POLE summary and customers by KYC status as tables and plain SVG charts, the CSV download through the page as the person (read_report_feed), and the Reports places' navigation drawn by the page list and /v1/me/rights (gap paper R-a; draft drafts_2026-11-28/reports_alerts)	GR3b2	2	lane/slice-GR3c	full	OspreyFlow_Core/apps/pages/test/govuk/reports-figures-more.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/reports-figures-more.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_monitoring_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR3c uv run --frozen ruff check . && make -C ../OspreyFlow_Build design-check
```
