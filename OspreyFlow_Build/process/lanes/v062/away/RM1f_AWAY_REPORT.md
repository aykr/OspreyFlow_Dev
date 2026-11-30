# RM1f — the alert queue's filters; the queue's row closes: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. This session resumed after a
restart at RM2a2. Branch `away/RM1f`, cut from `away/RM2a1`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM1f.md`, its questions (a).

## What was built

On `/alert-queue?case=…`, a GET form sits above the table, with React's words and values in React's order (`AlertQueue.tsx`):

| Field | Values (React's words) | Parameter sent |
| --- | --- | --- |
| "Whose alerts" | "All, suppressed included", "Mine", "My teams'", "Unassigned" | `show` |
| "Older than, in days" | a whole number from 1 to 3,650 | `older_than_days` |
| "Show which alerts" | "Open, claimed and closing", "Closed", "All" | `status` |
| "Kind of alert" | "Every kind", "Rules", "Hotlists", "Watched patterns", "Raised by an analyst", "Drawn items" | `kind` |
| "Severity" | "Any", "High", "Medium", "Low" | `severity` |

Then a "Filter" button.

- **Each value goes to the route as its own parameter.** A default is never sent ("All, suppressed included", "Open, claimed and
  closing", "Every kind", "Any", an empty day count), so the unfiltered queue's read is the same request as before. **The page filters
  nothing itself**, and the AQ check still forbids any filtering call in the page's sources.
- **The address and the form keep the chosen values.**
- **An unknown value, or a day count out of range in the address,** is the default: the field shows it so, and nothing is sent (Q1 (a)).
- **A day count typed out of range in the form** (the form carries `from=form`) is the error summary "Older than, in days, is a whole
  number from 1 to 3,650", before any call.
- **A filtered queue with nothing in it** is React's "No alerts here."; the unfiltered queue keeps its own sentence.
- **The table's caption follows "Show which alerts":** "Closed alerts in…" and "All alerts in…".

**The row** (Q2 (a)): `alerts-rules-watches` is narrowed to the queue:
- name "Alerts: the alert queue and its filters";
- `where` set to `apps/workspace/src/alerts/AlertQueue.tsx` and `apps/pages/server/alertQueue.ts`;
- routed at `/alert-queue`;
- its comment rewritten.

The four B scenarios were each re-read (`spec/08_ACCEPTANCE_SCENARIOS.md:595-603`):
- **B13** (an alert fires naming what it matched) and **B14** (the alert at its address) belong to the alert's page. B13 moves to
  `alert-detail`; B14 was already there.
- **B12** (an endpoint added to a hotlist) and **B20** (a pattern saved as a monitor) belong to the watches. Their row,
  `alert-watches`, exists only on `away/RM3a`/`away/RM3b`, which are not this branch's ancestors. So they stay on the queue's row, and
  its comment says they leave at merge (finding 1).

**Goldens:**
- a world "filters" (case `case-filters`) with one alert of each thing a filter tells apart: one held by the reader, a shared one,
  a suppressed one, old and new ones, a closed one, and a closed one only the SECRET reader may see;
- two readers, `filter-official` and `filter-secret`, with every filter alone and all five together;
- the case list's goldens for both readers.

**The queue stand-in now models `show` and `older_than_days` as the real query applies them.** It used to refuse both with
`NotImplementedError`. The old test of that refusal is replaced by `filter_problems`, which holds each filtered golden to what its
filter means over the world's own alerts. It is shown red by a stand-in that drops the filters.

**Scenario:** AQ12 to AQ20, directly after AQ11. The paragraph "What is left of `alerts-rules-watches`" is rewritten in place to say
where each part went.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/alert-queue-filters.test.ts`): **8 failed, 1 passed**. AQ14
  passed from the start, because before this part nothing was ever sent.
- Green:
  - `alert-queue-filters.test.ts` **9/9**;
  - `alert-queue.test.ts` **17/17**, with AQ8, AQ9, AQ10 and AQ11 reshaped (finding 2);
  - `alert.test.ts` green;
  - keyboard `alert-queue.spec.ts` and `alert.spec.ts` **15/15** (QK1–QK7, AK1–AK8);
  - the AQ check, the AL check, `test_tree_parity.py` and `test_page_goldens.py` green, the new plants red.
- The fuller run:
  - pages suite **1,436 of 1,439**. Two failures are the pre-existing traversal probes. The third is `case-views.test.ts` CS61, which
    times out under the run's load and passes alone (as in RM4b2's run; untouched by this part).
  - lint, typecheck, no-React and ruff clean;
  - pytest (all of `tests/glass_trees` and the brief's list) **2,526 passed, 24 skipped**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → AQ12 (each of eight values alone: the read's query, the rows, the field kept); 2 → AQ13; 3 → AQ14; 4 → AQ15; 5 → AQ16 (4000, 0, a word, a fraction); 6 → AQ17; 7 → AQ18; 8 → AQ19, the AQ check's row checks and the parity pin; 9 → AQ20, QK5 (Whose by keyboard, Enter on Filter), QK6 (a day count typed out of range, no read) and QK7 (scripts off, the plain GET form). |
| A test proves the real call site | Every queue read is the real `read_alert_queue` run in process. The stand-in's new filters are held to their meaning by `filter_problems`, which is red when the stand-in drops them. The route's own pass (`alert_queue._as_filtered`) takes *Mine* and *Unassigned* again, so the plant's red is on *My teams'* and the suppressed rows, which only the query filters. |
| Every read has an access-control case | AQ17: two readers of different clearance under `status=closed`, each their own golden. AQ18: *Mine* with nothing held. AQ5's refusals are unchanged. |
| A refused read is the 404 page byte for byte | Unchanged (AQ5). The filters add no refusal: the route's 422 is never reached, because the page sends no value the route refuses. |
| A hidden item and a missing item answer alike | AQ17: the restricted closed alert is absent from the OFFICIAL page, with no count, the same as an alert that never existed. |
| Citations moved | `app.py` `read_alert_queue` :15236 → **:15281**. `spec/08` B12–B20 :563-571 → **:595-603**; AQ11 :1038 → **:1281**; the "What is left" paragraph :1040 → **:1292** (after AQ20). `AlertQueue.tsx:187-238` holds (the first filter at :187, "No alerts here." at :238). |
| New folder-walking test | None. The AQ check's scan row is proposed (`scan_rows/RM1f.tsv`). |
| Fixed port | None. |
| Scenario placement | AQ12–AQ20 directly after AQ11, inside AQ. |

**Findings and fixes**
1. **B12 and B20 cannot reach the watches row on this branch.** That row is RM3a's, on its own branch. They stay on the queue's row
   until merge, and the AQ check holds that state: B12 and B20 kept, B13 and B14 moved. **At merge**, the owner (or the merge) takes B12
   and B20 off `alerts-rules-watches` and onto `alert-watches`, and drops the AQ check's "kept" loop.
2. **Earlier parts' cases changed shape**, as the brief foresaw ("this part edits the same files after RM1c"):
   - AQ8 now allows the GET filter form alongside the sign-out, and a new plant posts it (red);
   - AQ9's and QK1's tab orders include the form's six stops;
   - QK3's first stop inside the main landmark is now "Whose alerts";
   - AQ10 now requires the route.
3. The AQ check's citations first held "int | None", whose pipe split the table row. They now cite "Query(ge=1, le=3650)".
4. `alert-queue.test.ts` listed its golden readers by hand. The two new readers are added, or its golden Conduit refuses the new files.

## Gaps in a test (listed, not built)

- "My teams'" is exercised for an alert shared with the reader's unit, not for one routed to a team they are in (the wing world has one,
  but the filters world does not).
- "Kind of alert" is exercised for Hotlists and Rules only; "Severity" for High only.
- QK5 to QK7 take one value each by keyboard or by form, not all five.

## What was not done

The counts route (out of scope).

## Questions

None of the owner's kind. Finding 1 is a merge note, not a question.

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

**Its own checks, after this part's fixes:** `alert-queue.test.ts` and `alert-queue-filters.test.ts`, and the queue goldens' filter checks.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none.
- The rows draw the Conduit's `summary`, which names the alert's own referents by the names the route gives them, read as
  the reader. They also draw the kind, the state and the time.
- The case's name comes from `GET /v1/investigations`.
- The page draws no end itself, and reads none of cross-filter, histogram or first-seen. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:**
  - `scripts.page_goldens --check` was red: `me-route` drifted. This part added the readers `filter-official` and
    `filter-secret` to the queue's stand-in, and `me-route` builds a world for every such reader, so two goldens were never
    written.
  - Written with `python -m scripts.page_goldens --write me-route`, and the check now passes for every route.
  - No pytest case checks `me-route`'s drift, which is why the folder run stayed green: kind 3.
- **Kind 1, open:**
  - A day count typed out of range is blanked, not kept beside its error (`alertQueue.ts:96`).
  - The template's comment, "The only form is the layout's sign-out", is now wrong.
- **Kind 2: none.**
  - Every filter is sent to the route as its own parameter, and none is applied by the page.
  - The queue stand-in matches `AlertStore.list_queue` for `show` and `older_than_days`.
- **Kind 3:**
  - The cross-reader cases build a new app for each reader, so the brief's planted cache fault could never fire.
  - The team check in `filter_problems` is weaker than the query, and no world alert is routed to a team.
  - QK5 moves by `.focus()`.
- **Kind 4:** **RUL-Q1:** in the merged `FUNCTIONS.yaml`, `alerts-rules-watches` is routed (counted complete) and still
  carries B12 and B20, which the queue page does not prove. The options:
  - (a) move B12 and B20 to `alert-watches` now;
  - (b) un-route the queue's row.

  I recommend (a).
