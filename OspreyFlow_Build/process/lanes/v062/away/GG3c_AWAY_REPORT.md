# GG3c away report: a case's timeline as a GOV.UK page, read-only (29 November 2026, away build on the owner's word)

Branch `away/GG3c`, cut from `origin/main` at `077daa809` (GG3b merged). Nothing was pushed or merged, and `main` is untouched. Every
test ran through `REPO=/home/ospreyflow_build/away-inspect bash ~/osprey-d246/d246_ns.sh` (which runs at `nice -n 19`) from
`OspreyFlow_Core`. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`,
`OspreyFlow_Core/osprey.yaml` and `OspreyFlow_Core/data/`. No decision record changed, so **there is no diff for the owner**.

**State: built and green.** Every case of the brief's table has a test. The scenario was written first and was red first. Each check was
shown red by a planted fault at the real call site. **No question of the owner's kind arose.**

## What the owner's word covered

Every question GG3c marks (a) was built as (a):
- **Q1, scope:** the whole case's events, read-only, as two views:
  - the count over time;
  - the weekday and hour grid.
  Each view is a plain SVG chart followed by a table of the same figures. There is no brush, playback, overlay or selection.
- **Q2, the start:** after GG3b, before GG2b and PL8b. This is an early start against the plan's "GG3 needs GG2 and PL8", as the
  brief's index flags.
- **Q3, the address:** `/cases/timeline?case=…&view=time|week`. GR1a's case page links to it.
- **Q4, the bucket:**
  - It asks by the day first.
  - If every event is on one day, it asks again by the hour.
  - If there are more than 400 periods, it asks again by 7 days, then 30, then 365.
  - So a render makes at most four reads. The page says which period it counted in, and nothing is cut.
- **Q5:** only periods that hold events are listed, and the page says so.
- **Q6:** the weekday and hour table has seven rows, Monday first, 24 hour columns, a total and a share. The grid uses a fixed
  five-step class scale. Times are in UTC.
- **Q7:** `eventsElsewhere.ts` moved to `packages/glass-shared` whole, gained `eventsElsewhereParts`, and the sentence was rewritten over
  it. The page links each case it names.
- **Q8:** the page is not mounted in a panel frame. That waits for PL8b.
- **Q9:** the brush, playback, overlay and dimming are left to a later part. The function row stays "planned".

## Commits, in order

| Commit | What |
| --- | --- |
| `c75249856` | **Red first:** Scenario TL written in `spec/08`, plus its census test and the fixture Conduit. |
| `a1c83f763` | **Red first:** the page test. It failed because there was no page. |
| `285210c85` | `eventsElsewhere.ts` and its test moved whole to `packages/glass-shared/src/analytics/` (I11), and were re-imported by `Timeline.tsx` and `TrendsTab.tsx`. |
| `8c9b40594` | `eventsElsewhereParts`, red first in a new test file. The sentence was rewritten over it; the sentence's own test file is unchanged. |
| `609d743f4` | The page and its wiring:<br>• `server/timeline.ts`, `server/views/timelineWords.ts` and `tree-govuk/timeline.njk`;<br>• chart classes in `packages/design/primitives.css`;<br>• `pageList.ts` and `routes.yaml` (one line each, added last);<br>• the `timeline-playback` row's scenario ids;<br>• the case page's link. |
| `d55efa704` | The keyboard and scripts-off walks, the case page's link by Enter (rule 13), and the scenario test green. |
| `ed052878f` | The build's declaration of `eventsElsewhereParts` in `server/types/glassShared.d.ts`, held to the package's own type both ways. |
| `2bd9bfc28` | Fixes from the fuller run and the review (below). |

## Red, then green

**The scenario test**, `OspreyFlow_Build/tests/glass_trees/test_govuk_timeline_scenario.py`:
- Red at `c75249856`: `37 failed, 2 passed`. There was no page test, module, row or route.
- Green: `39 passed`. That includes 28 planted faults and the placement check, which is shown red by moving the section.

**The page test**, `OspreyFlow_Core/apps/pages/test/govuk/timeline.test.ts`:
- Red at `a1c83f763`: `Test Files 1 failed`. It could not import `server/views/timelineWords.js`.
- Green: `Tests 23 passed (23)`.

**The shared parts**, `packages/glass-shared/src/analytics/eventsElsewhereParts.test.ts`:
- Red: `3 failed` (`eventsElsewhereParts is not a function`), with the moved `eventsElsewhere.test.ts` still `3 passed`.
- Green: `6 passed`.

**Planted fault in the rewritten sentence:** the joiner `" and "` was replaced by `", "`. The unchanged `eventsElsewhere.test.ts` went
red ("names every holder, and an untitled one as such": `1 failed`), and the file was restored.

**The build's declaration:** `after: string` was changed to `after: number` in `glassShared.d.ts`. `npx tsc --noEmit` went red at
`timeline.test.ts(62,…)` ("Type 'true' is not assignable to type 'never'"), and the file was restored.

**Keyboard and scripts off**, `test/govuk/keyboard/timeline.spec.ts` and `scripts-off/timeline.spec.ts`: TK1 to TK4 and TO1 to TO2
pass. `keyboard/cases.spec.ts` now also walks to the new link and presses Enter on it.

### The table of cases, and the test that holds each

| Brief # | Test | The plant that shows it red |
| --- | --- | --- |
| 1 | TL1 | `inherited` or `node_ids` in the filter, or another interval (TL16) |
| 2 | TL2 | the daily answer drawn as one row and one bar (TL16) |
| 3 | TL3 | the first 400 days drawn (TL16) |
| 4 | TL4 | a bar given another row's height; a bar moved; a cell's step changed (TL16) |
| 5 | TL5 | Sunday's row swapped to first (TL16) |
| 6 | TL6 | a bar sized by `style="height: …"`; a script; `innerHTML`; an unnamed chart; no "table follows" (TL16) |
| 7 | TL7 | a holder dropped; a holder named without its link (TL16) |
| 8 | TL8 | an empty chart and table (TL16) |
| 9 | TL9 | the refusal in its own words; the 403 passed through (TL16) |
| 10 | TL10 | each required field removed in turn, for all four models (built from the page's own `REQUIRED`, which the scenario test holds to the models) |
| 11 | TL16 | the fixture: 401 (none or unknown), 405, 403 before the body, the 422 `interval_seconds` refusal before the case's gate, 404 for each gate, only non-empty periods, and `inherited` discarded |
| 12 | TL11 | a failed read with no alert, or with a table (TL16) |
| 13 | TL12 | an id printed; a Conduit code printed; an id in a link that is not a case link (TL16) |
| 14 | TL6, TK1–TK4, TO1–TO2 | a link taken out of the tab order (TL16) |

## The fuller run (end of the part)

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1259 passed`, 2 failed. The 2 fail on `main` too (below). |
| `packages/glass-shared` vitest | `483 passed` |
| `apps/workspace` vitest, `src/timeline src/reports src/analytics` (the re-import) | `163 passed` |
| `OspreyFlow_Build/tests/glass_trees`, the whole folder (`-n 4 --dist loadgroup`) | `1800 passed, 24 skipped`, 1 failed (fixed, then `36 passed`; below) |
| `tests/harness/test_pages_setting.py` and `tests/glass_trees/test_tree_parity.py` | `569 passed` |
| The GOV.UK keyboard and scripts-off walks, the whole folder | `55 passed` |
| `npx tsc --noEmit` at the root, and `apps/pages`' `tsconfig.build.json` | clean; `npm run build` in `apps/pages` succeeds |

**Two failures predate this part:**
- `test/server/assetsTraversal.test.ts` ("the probe is red against a route that filters by type and hash…");
- `test/server/foundation.test.ts` ("the traversal probe is red against a route that joins the decoded path").

They fail the same way on a clean, detached checkout of `origin/main` at `077daa809`, run in the same sandbox
(`/home/ospreyflow_build/gg3c-mainprobe`). They are the sandbox's, not this part's. That checkout was also flaky elsewhere (DR11 and a
graph-module build).

## The review, as the line's verifier would read it, and what it fixed

Three things were found and fixed:
1. **The moved file's import line was in the workspace's form.** `eventsElsewhere.ts` imported `../../../../packages/schemas/generated`.
   That path resolves from both places, but `test_glass_shared_clients.py` refuses it as a workspace path. It is now
   `../../../schemas/generated`, the package's own form. This is the only line of the move that changed, as earlier moves allow
   ("bytes unchanged but for the import lines").
2. **The case page's stops are pinned in four places.** `case-views.test.ts` (`STOPS`) had not been updated and went red. It now names
   the new link, as `cases.test.ts`, `casesServer.ts` and `keyboard/cases.spec.ts` already did.
3. **This part's test file slowed another part's test.** It started one service world per body (TL10) and per field (the census). Under
   the sandbox's load, that pushed `case-views.test.ts` CS61 past vitest's 5 s limit in the whole-suite run. CS61 passes alone, and
   passes in the whole suite with `timeline.test.ts` excluded. TL10 and the census now reuse one world each and change the fixture's
   canned answer between reads. The whole suite passes again but for the two failures above.

The rest of the checklist:
- **An acceptance point with no test:** none. See the table above. The brief's "census of `Histogram`, `HistogramBucket` and
  `CaseEvents`" also covers `CaseEventHolder`, because the page reads it.
- **A stand-in instead of the real call site:**
  - The page calls the real `eventsElsewhereParts` from the package.
  - The build's hand-kept declaration is held to the package's own type both ways by a type-level check, which was shown red.
  - `sharedPackageEntries` is shown to bundle `timeline.ts`.
  - The fixture Conduit models the routes' refusals in their order (rule 15, the second worked example). FastAPI solves the route-level
    `require_right` before validating the body, and validates the body before the handler's case gate. So the fixture answers 403
    before 422, and 422 before 404.
- **A read with no access-control case:** none. The histogram read is refused for no level, another unit, a missing case and no right;
  the holders' refusal is covered too (TL9). The holders list never names a case the reader holds no level on (`c-hidden-holder`
  is absent from TL7's exact list).
- **A refused read that is not the 404 page byte for byte:** none. `refusalProblems` compares with the nonce removed (TL9), and a
  plant shows it red (TL16).
- **Citations whose lines moved.** The brief's lines have moved on `main` at `077daa809`:

  | Cited | The brief said | Now |
  | --- | --- | --- |
  | `histogram_route` | `app.py:9974` | `app.py:10072` |
  | `_case_event_filter` | `:9953` | `:10050` |
  | the 404 handler | `:3343` | `:3397` |
  | `case_event_holders_route` | `:19528` | `:19639` |
  | the DuckDB fixed-interval histogram | `adapter.py:421` | `:417` |
  | the weekday-hour histogram | `:440` | `:440` (unchanged) |
  | `chartOf` | `:384` | `:385` |

  The scenario cites words, not lines, and the scenario test checks each quoted phrase is in its file.
- **A new folder-walking test with no `scan_map.tsv` row:** no row is proposed. The new Python test reads named files only, as its
  docstring says ("THE FOLDERS THIS TEST WALKS: none"). The one walk this part adds is `sharedPackageEntries(server/)`, inside a vitest
  case. The line's scan map lists pure Python tests only, and `cases.test.ts` already makes the same call.
- **A fixed port:** none. Every server, fixture and front listens on port 0.
- **The scenario's place in `spec/08`:** Scenario TL sits after DR and before S. `test_the_scenario_sits_after_the_reader_s_and_before_the_studio_s`
  holds that, and a plant that moves the section to the top shows it red.

## Choices made within the brief, each for the owner to overrule

1. **`FUNCTIONS.yaml`'s `timeline-playback` row keeps an empty route.** The brief's "Files touched" says "its route and scenario", but
   question 9 (a) keeps the row "planned". GG3b's precedent leaves an incomplete function's route empty, because
   `scripts/tree_parity.py` reads a route as the function being covered. So only the scenario ids were added; the scenario test checks
   that no row carries `/cases/timeline` as its route.
2. **The grid's table writes 0 for an hour the route sent no count for.** The route sends only cells that hold events; Q6 (a) asks for a
   7 × 24 table, so every hour needs a cell. The total and the shares are the route's own counts. The count over time fills no period
   (Q5).
3. **The view links name their view.** "Over time" is `&view=time`; a bare `?case=` also gives the count over time, and the case page
   links there.
4. **Files beyond the brief's list:**
   - `packages/design/primitives.css`: the chart classes, using the data ramp tokens only;
   - `server/types/glassShared.d.ts`: the build's declaration;
   - the cases tests' pinned stops: `cases.test.ts`, `casesServer.ts`, `case-views.test.ts` and `keyboard/cases.spec.ts`.
5. **The React workspace was not run in full for I11.** Only its timeline, reports and analytics tests ran (`163 passed`). The brief's
   checks ask for "the React workspace's suite for the moved sentence"; I11's whole-suite and performance comparison was not run.

## Not done

- Nothing of the brush, playback, overlay or dimming (Q9, later).
- No panel frame (Q8, PL8b).
- No list of a case's events (no route; a Conduit amendment).
- `apps/workspace` was changed only by the two re-import lines.

## Questions

None of the owner's kind. Q2's early start is the owner's own (a), and the brief's index flags it.
