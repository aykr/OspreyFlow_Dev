# RM3a — Watches as a GOV.UK page: watched patterns and their schedules: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning (the session that resumed
RM2a2 after a restart). Branch `away/RM3a`, cut from `away/RM2a1` as the instructions say. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM3a.md`, both questions (a).

## What was built

`/watches?case=<id>` on the GOV.UK tree (`server/watches.ts`, `server/views/watchesWords.ts`, `tree-govuk/watches.njk`). It has a new row
`alert-watches` in `FUNCTIONS.yaml`, with its route empty until RM3b, and one line each in the route list and the page list.

1. **"Watched patterns"**: `GET …/monitors` (`keep_watches`, the place, a Viewer's level; the reader's own watches alone) as a
   captioned table. Each watch is named by its pattern as `GET …/patterns` (the reader's own) names it, or "A pattern you can no longer
   read" (Q2 (a)). When it runs is in React's words ("Daily at 06:00, and as data loads", "Weekly, and as data loads", "Only as data
   loads"), then its state, and why a stopped one stopped. No id appears as text.
2. **"Watch a saved pattern"**: the reader's saved patterns as radios. "Watch it" sends exactly `{"pattern_id"}` to `POST …/monitors`,
   then a 303 says "Watched. It runs as data loads, and every day at 06:00."
3. **Each watch's own schedule** beside it: every day, every week on a day, or never, at an hour. `PUT …/monitors/{id}/schedule` gets
   exactly those blanks: `{"every","hour"}` for daily, with `"weekday"` for weekly, and `{"every":"never"}` for never. A weekly one with
   no day is said in an error summary before anything is sent.
4. Each write's refusal is the page's own sentence, matched on the route's code: another's watch, another's pattern, a drawn case, the
   level. Any refusal of the watches read is the unknown path's page. No watch is ended (Q1 (a): no route ends one).
5. **RM2a1's inventory now links each watch's name to `/watches`** (it lights itself once the page is served). RUK1 (rule 13) walks the
   two new links.

Goldens: `page_goldens/watches_routes.py` (route id `watches-routes`):
- **Run for real:** all four routes, their rights, the place, the case's Viewer and Editor checks, the drawn refusal, the pattern's
  ownership proved first, and FastAPI's validation of the schedule.
- **Stood in:** the pattern and monitor stores, each modelling the real `WHERE owner_id`.
- **Worlds:** the owner's flow, another reader, and bodies the page never sends (a weekly schedule with no day; a daily one with a day),
  each refused by the route itself.

Scenario WH (WH1 to WH11) directly after "Cross-cutting assertions", before Scenario C. Its own check is
`tests/glass_trees/test_govuk_watches_scenario.py`, made on the RU check's pattern.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/watches.test.ts`, before the page): **9 failed, 2 passed**.
  The two were WH7 and WH9: `/watches` was itself the unknown path's page, and the service's own token check refuses any POST without
  one. Both are meaningful once the page exists.
- Scenario test, red with the section written and its keyboard and scripts-off specs not yet: the citation and the specs' existence
  checks failed. Its placement check has its own red (the section moved after Scenario C).
- First green run: a 500. The template used `words.none`, and `none` is a reserved word in Nunjucks; it was renamed.
- The watches goldens' checks: each is red at its call site (every owner's watches; every owner's patterns; another's schedule set).
- Green:
  - `watches.test.ts` and `rules.test.ts` **24/24**;
  - keyboard and scripts off (`keyboard/watches.spec.ts`, `scripts-off/watches.spec.ts`, and the rules specs) **all passed**;
  - the fuller run: pages suite **1,438 of 1,441** (the two pre-existing traversal probes, and `case-views.test.ts` CS61 under the whole
    suite's load); lint, typecheck, the build's own typecheck, no-React and ruff clean; pytest **1,030 passed** (the WH and RU scenario
    checks, the goldens, the pins and the four neighbouring scenario files whose row counts moved to 55); `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → WH1; 2 → WH2 (its plant: only the id sent); 3 → WH3 (its plant: no day for daily); 4 → WH4; 5 → WH5; 6 → WH6; 7 → WH7; 8 → WH8; 9 → WH9; 10 → WH10; 11 → WH11 with WHK1 and WHO1. |
| A test proves the real call site | The rights, place, levels, drawn refusal, ownership check and validation are the app's own. The stores' owner filters are planted at the stand-ins the routes reach. |
| Every read and write has an access-control case | Monitors: WH5, WH7. Patterns: WH6. Create: WH6 (another's pattern), WH8 (drawn). Schedule: WH4 (another's). |
| A refused read is the 404 page byte for byte | WH7: no right, no level, a case not there, each the unknown path's page. |
| A hidden item and a missing item answer alike | Another's watch or pattern is the route's missing one (404); the page says it in one sentence each. |
| Citations moved | `app.py`: monitors list :9092 → **:9127**; patterns :7342 → **:7374**; create :9052 → **:9087**; schedule :9105 → **:9140**. `domain.py:1084-1090` `MonitorScheduleInput` is unchanged. `MonitorPanel.tsx:113-120` are the schedule words at **:116-120**. Scenario WH sits after "Cross-cutting assertions" (now **:723**) and before Scenario C (now **:749** before the insert). |
| New folder-walking test | `test_govuk_watches_scenario.py` reads named files only. Its scan-map row is proposed: `process/lanes/v062/scan_rows/RM3a.tsv`. |
| Fixed port | None. |
| Scenario placement | WH directly after the cross-cutting assertions, checked and shown red. |

**Findings:**
1. **Case 7's "the place not offered" cannot be shown with `keep_watches`.** Every role holding `keep_watches` (the analyst's) also holds
   `triage_alerts`, which opens the place. The refusals the test proves are the right's (a Rule author; a data engineer), the level's and
   a case not there.
2. **React's words for a weekly watch** ("Weekly, and as data loads") name neither its day nor its hour. They are kept as React has
   them; a fuller sentence would be a small improvement for the owner to choose.

## Gaps in a test (listed, not built)

- The "never" schedule's body (`{"every":"never"}`) has no golden. Only daily and weekly are recorded.
- The monitors read's own reach (`reach_clause`, a reader scoped to datasets) is not modelled by the monitor stand-in; only the owner
  filter is.
- The Editor level for *Watch it* (`InvestigationEditorDep`) has no reader below Editor holding `keep_watches` in this world.

## What was not done

Hotlists (RM3b). Nothing in `apps/workspace`. No Default-tree page.

## Questions

None of the owner's kind.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It did not build this part, and read it as a stranger would, against its brief.
It made no push, no rebase and no change to main.

**Level with origin/main at `28979a5de`.** The session merged main, then `catchup/reports`, then the six tips (`away/RM2b4`,
`away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2`, `away/GR6a2`). Every one of the sixteen parts is in the branch. Main
moved during the session to `7a256e323` (CO3m: model administration, ten files, none of this unit's); that was not merged, so
every test below ran on one tree. The merge conflicts and how each was resolved are in `RUL_UNIT_REPORT.md`.

**Tests.** All of them ran on the unit's final tree, through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's
`OspreyFlow_Core` with `REPO=~/away-rv-rules`:

| Run | Result |
| --- | --- |
| The page service's whole suite (`npx vitest run --root apps/pages`) | 1,662/1,665. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal`, and `case-views` CS61. |
| Every `keyboard/` and `scripts-off/` spec (`npm run test:keyboard:govuk`) | 130/130 |
| `pytest` on all of `tests/glass_trees` and `tests/harness/test_pages_setting.py` | 2,708 passed, 24 skipped. Before the fixes, one red: RM2a2's old path. |
| `npm run typecheck`, `npx eslint apps/pages` | both exit 0 |
| The six checks (citations, UI words, design, colour drift, route coverage, test-file coverage) | each exit 0 |
| `scripts.page_goldens --check` | every route as it answers now, after RM1f's `me-route` fix |

The unit's commands, its shared files and every question are in `RUL_UNIT_REPORT.md`.

**Its own checks, after this part's fixes:** `watches.test.ts` 11/11 after the fix, and the watches goldens' checks.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:** `?problem=` and `?done=` looked up any key an object has of its own (`watches.ts:85-86`). Red first
  in WH1.
- **Kind 1, open:**
  - **Watching a pattern already watched gives a 500.** The store has `UNIQUE (pattern_id, owner_id)`
    (`monitors.py:35`), `create_monitor_route` does not catch the error (`app.py:9131`), and the page offers every saved
    pattern. WH2 even offers one that is already watched.
  - The stand-in (`Monitors.create`) appends the duplicate, a fake that accepts what the real store refuses (rule 15).
  - See **RUL-Q11**.
  - Any 403 with a string `detail` is read as "Only an Editor of this case may watch a pattern here" (`watches.ts:173`),
    a Viewer's refused hotlist included.
- **Kind 3:**
  - The stand-ins apply no `reach_clause`.
  - They return rows in the order added, where the real stores sort newest first.
  - There is no golden for a "never" schedule.
  - `test_govuk_watches_scenario.py`'s docstring is the rules check's, copied.
- **Kind 4:** **RUL-Q11:** the options:
  - (a) the Conduit answers 409 for a pattern already watched, and the stand-in refuses it;
  - (b) the page leaves watched patterns out.

  I recommend (a), with (b) beside it.
