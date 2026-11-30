# GG2f3 · away report: the case past the cap, *Save a smaller view* as a working form and *Try again*

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`, branch
`away/GG2f3`, made from `away/GG2h2`. Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/GG2f3.md`. Nothing pushed,
merged or rebased; main not touched; no container started. **It merges only after WS4b.**

**The gap paper's condition holds.** On the branch it was made from, a saved view's 409 page still ended its options with "None of
these has a page in this service yet." (`savedViewWords.ts`'s `noPageYet`). The live page said the options only in words. So the
part was built; no skipped file was written.

## What was built

1. **`apps/pages/server/viewOverCap.ts`** (new): the form's server half and the ontology read.
   - `POST /cases/views` takes `case`, `kind`, `back`, `name`, the ticked `type` boxes and the two dates as GOV.UK date inputs.
   - First the workspace's two checks: nothing chosen, and a window alone against a cap of items. Also a date that is not a date,
     a window that ends before it starts, and a name outside 1 to 200 characters. Any of these refuses, and **nothing is sent**.
   - Otherwise one `POST …/views`, with the body built by the shared `viewBody`, so the filter is in the route's own names:
     `entity_types`, `valid_from` at the start of the first day, `valid_to` at the end of the last. Then one `GET` of the new view,
     then a 303 to its page.
   - A new view still past the cap, holding nothing, or that cannot be opened is **deleted**. The form says so in the workspace
     dialog's own words: "No view was kept." Where the delete fails, it says the view was saved and could not be removed.
   - A refused save is said in the page's words: no right gives "…needs the right to investigate.", and a refused case gives the one
     404 page. **No `DELETE` is sent for a view never made.**
   - On any refusal the form comes again, with what was typed kept, and the error summary has `tabindex="-1"` and `autofocus`.
2. **`apps/pages/server/views/viewOverCapWords.ts`** (new): the words and the form's plain reading (`dateOf`, `readSmaller`).
3. **The saved view page** (`server/savedView.ts`, `tree-govuk/saved-view.njk`, `views/savedViewWords.ts`):
   - the 409 page reads the ontology's types as the person and draws the form (macro `smallerViewForm`) in place of
     `noPageYet`, which is removed;
   - *Try again* is a link to the same address, so the route counts again;
   - the batch option is said, not offered: "A batch job runs an expansion, not a view: run one from the live graph when you
     expand.";
   - the module answers `["GET", "POST"]`.
4. **The live page** (`tree-govuk/live-graph.njk`, `server/liveGraph.ts`, `modules/graph/live-graph.page.ts`,
   `modules/graph/liveLogic.ts`):
   - on the stream's `view_over_cap` frame the status keeps the figure, and the form is shown in place of the options in words;
   - the form's types are put in by the module from GG2h2's ontology read (`entityTypes`, the ontology's, never the case's);
   - its `kind` comes from the frame, and its default name is "Smaller view of ‹case›";
   - it posts to `/cases/views` like the saved view's form;
   - *Try again* is `LiveHandle.tryAgain()`: one `requestResync(null)` on the delta client. The box goes only when a snapshot makes
     the state live again;
   - scripts off: unchanged. The page cannot know it is past the cap without the stream (question 3 (a)).
5. **The scenario:**
   - GV29 to GV37, after GV28, carried by the `saved-view` row with GG2b's ids;
   - GW109 to GW111, after GW108, in the `working-set` row;
   - the paragraph "**The case past the cap (slice GG2f3).**", and the section naming the new specs;
   - both scenario tests hold them. The saved view's "GET alone" pin and its planted fault become "GET and the form's POST alone",
     planted as a third method, DELETE.
6. **Tests:**
   - `test/govuk/view-over-cap.test.ts` (vitest, GV29 to GV37), against a new fixture, `test/govuk/viewOverCapConduit.ts`. The
     fixture records each call's method, path, bearer and body, and refuses as the routes do. It uses the cases fixture's
     `refusalOfInput`, now exported, so the workspace client's `entityTypes` is a 422 as at the real route.
   - `test/govuk/live-graph-over-cap.spec.ts` (Playwright, GW109 to GW111).
   - GW7 (`live-graph.spec.ts`) now finds "Save a smaller view" in the form, not the status. GV15 pins the two methods.

## Red, then green

All commands run from `OspreyFlow_Core` through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Red** (`~/.cache/gg2f3_red.sh`: the new tests against `away/GG2h2`'s own seven product files, which were then put back):
  - vitest: **8 failed**, GV29 to GV36. GV37 passed: it tests the fixture alone;
  - Playwright: **3 failed**, GW109 to GW111.
- **Green:**
  - `vitest run test/govuk/view-over-cap.test.ts test/govuk/saved-view.test.ts test/govuk/view-matrix.test.ts …`: all GG2f3's and
    the saved view's cases pass. `saved-view.test.ts` alone gave 16 passed: its GV3, a 4,213-row page, ran past its 5 s limit once
    under a combined run and passed alone;
  - Playwright `live-graph-over-cap.spec.ts live-graph.spec.ts live-labels.spec.ts`, which also matched the keyboard folder's
    `live-graph.spec.ts`: **73 passed**;
  - scripts off, and `saved-view.spec.ts` with the keyboard folder's: 20 passed;
  - `test_govuk_saved_view_scenario.py` and `test_govuk_live_graph_scenario.py`: 79 passed;
  - `tsc --noEmit`: clean.
- **One pages test failed and is not this part's:** `test/server/foundation.test.ts`'s "the traversal probe is red against a route
  that joins the decoded path". It runs a naive Express route made in the test and reads no file of this part. It was not
  investigated further.

**Planted faults, each at its real call site** (`~/.cache/gg2f3_plants.py`; P1 by hand, after its search text failed to match;
every file restored and `git status` clean):

| # | Fault | Red |
| --- | --- | --- |
| P1 | "None of these has a page…" left on the 409 page | GV29 |
| P2 | the body not built by `viewBody`, so the filter goes in the workspace client's names | GV30 (the fixture's 422, then the page's 502) |
| P3 | a window alone sent against a cap of items | GV31 |
| P4 | nothing chosen, sent | GV32 |
| P5 | a view still past the cap kept | GV33 |
| P6 | a view holding nothing kept | GV34 |
| P7 | a `DELETE` sent after a refused save | GV35 (rule 4) |
| P8 | the types taken from the case's own contents | GV36 (rule 3) |
| P9 | *Try again* resyncing from the last sequence | GW110 |

## Files touched

- New: `server/viewOverCap.ts`, `server/views/viewOverCapWords.ts`, `test/govuk/viewOverCapConduit.ts`,
  `test/govuk/view-over-cap.test.ts` and `test/govuk/live-graph-over-cap.spec.ts`.
- In place: `server/savedView.ts`, `server/views/savedViewWords.ts`, `server/liveGraph.ts`, `server/types/glassShared.d.ts`
  (`viewBody` and `ViewToSave`), `modules/graph/live-graph.page.ts`, `modules/graph/liveLogic.ts`, both templates,
  `test/govuk/casesConduit.ts` (one `export`), `test/govuk/saved-view.test.ts` (GV15), `test/govuk/live-graph.spec.ts` (GW7),
  `FUNCTIONS.yaml` (the two rows' scenarios), `spec/08` (GV and GW), and both scenario tests.

## Shared lists added to

GV's and GW's ids, and the `saved-view` and `working-set` rows' scenario lists. **No new FUNCTIONS row and no new page module.**

## Built to (a), for the owner to confirm

- Question 1 (a): the batch option is said, not offered.
- Question 2 (a): GR1d's sentence is left alone. Backlog: the ontology read used here would let GR1d's form offer types too.
- Question 3 (a): scripts off, the live page keeps GG2e1's sentence.
- **The form's POST is on the saved view page's own path** (`/cases/views`, now GET and POST), not a new page module at a new
  path as the brief's file list suggests. A new module needs a new FUNCTIONS row, and every new row edits the row count in six
  places (GG2f2's report). The handler is still its own file, `viewOverCap.ts`. The saved view scenario test's pin moved with it.

## Review as a stranger: gaps and what was not checked

- **On the saved view, the form is proved by vitest, not by a keyboard spec.** Its controls are native: checkboxes, text inputs
  and a submit button. The live form is proved by keys alone (GW111).
- **On the live page, the success path is not proved.** The live fixture's views route models no opening of a view (its 500), so
  GW111 proves the save as the person, then the delete and the focus. The successful open, the 303 and the new view's page are
  proved on the saved view (GV30).
- On the saved view page the default name is "Smaller view of this case": that page does not read the case's name, and an extra
  read was not added for it.
- If the ontology answers after the stream's over-cap frame, the live form keeps "The types … could not be read" until it is
  shown again.
- **Brief case 8, "a read made with the page service's own credential", has no plant.** GV35 asserts every recorded bearer is the
  person's, but the page service has no credential of its own to plant.
- Only Chromium was run. The full pages suite and the whole pytest list were not run.
- Nothing of the owner's kind.

## Catch-up, 29 November 2026

Reviewed in unit GRAPH2 (`catchup/graph2`), level with `origin/main` at `7a256e323` (nothing to merge from it), with the reviewed
spine `catchup/graph` (`4f9e3c677`) and every GRAPH2 tip merged in: `away/GG3i` (which carries GG2f3 and GG3h), `away/SE9l`,
`away/I7a` and `away/GG2h2`. Every command was run from `OspreyFlow_Core` through `d246_ns.sh` at nice 19.

- The whole page-service vitest run gave 7 failed and 1446 passed. Five of the seven were 5-second timeouts under load
  (AQ1, CS61, GV3, GV19 and AC9). Run with the machine quiet they pass: GV3 took 3.4 s and GV19 3.7 s. The other two are the asset
  traversal probes, which fail only in the d246 namespace: its TMPDIR is under `~/.cache`, and `sendFile` refuses a dot-folder, so
  the deliberately leaky route cannot leak there. This unit does not touch either file.
- Browser specs (Chromium): `live-labels`, `live-graph-over-cap`, `live-lit`, `live-playback`, `live-graph`,
  `keyboard/live-graph`, `keyboard/help` and `scripts-off/live-graph`: 97 passed.
- The whole of `tests/glass_trees`, with the SE9l files: 1985 passed, 6 failed. All six are the spine's known reds, listed in GRAPH1's
  report: the five glass-shared guards wait on Q-GRAPH1-4, and the Sigma window stays red until WS4b.
- `npm run typecheck` and `npm run build --workspace apps/pages` pass. glass-shared's own tests: 536 passed. The workspace's
  playback, crossfilter, canvas, timeline, analytics and reports tests, with the keyboard registry test: 766 passed.
- Fixed: two merge conflicts, each resolved by keeping both sides. In `live-graph.page.ts`, the spine's group refresh and GG3i's
  lit and playback refresh. In `glassShared.d.ts`, GG2f3's `viewBody` and GG3c's `eventsElsewhereParts`. In spec/08 the GG2h2
  conflict kept the merged side, whose paragraph already holds all of GG2h2's.
- After the first pass, two more fixes were made on the merged tree. In `7afe98ea5`, the GOV.UK tree's Matrix no longer covers the
  live page and takes every pointer event; it now uses the `.matrix-view--in-flow` modifier. In `5e5c5f77e`, seven spine browser
  cases ("nothing is written") now leave out the first-seen read that GG3h and GG3i make on the first draw. After both, the whole of
  `test:govuk` gives 254 passed. `test:csp` passes on Chromium; WebKit cannot launch here. `test:perf` was not measurable here
  (no lease, nice 19). See `GRAPH2_UNIT_REPORT.md`.
