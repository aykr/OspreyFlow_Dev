# GG4i3 away report: match strictness and its explanation on the case's live graph page (29 November 2026, away build session)

Branch `away/GG4i3`, made from `away/GG4i2` at `a029f4d1f` (the log base). I made no merge. Nothing was pushed, and `main` is untouched.
Every test ran through `REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is
synthetic: a supplier's contacts (Dana Whitlock, Dana Whitlok, D. Whitlock, a SECRET record of the same name, Dara Whitley), Northgate
Supplies, an order and a delivery note.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml`, `data/` and **`apps/pages/PARITY_EXCEPTIONS.yaml`**, the owner's file (see "Scripts off"). No Conduit file changed.
`FUNCTIONS.yaml` is unchanged: GG4i1's scenario test holds the `query-builder` row's scenarios as they are.

**Its merge waits for WS4b** (decision 9; the owner's word of 29 November 2026): the explanation opens from an item selected on the
Sigma canvas. Scenario RS says so, and its scenario test fails if it stops saying so.

## What was built

**Match strictness, by form, scripts on or off** (`/cases/graph?case=<id>`, GOV.UK tree only; Q1 to Q5 (a)).
- The server draws a *Match strictness* section after the canvas region: the setting in words from one `GET .../resolution/threshold`
  per render ("Match strictness is Balanced."), what a group shown as one is (inferred, never merged in storage), and, for an Editor or
  Author, three radio buttons (Strict, Balanced, Broad, each with one sentence), the setting checked, and "This changes how the case's
  graph is shown to everyone who reads it." as the fieldset's description, before the choice.
- A setting that is none of the three is "Custom (0.90)", none checked; nothing changes until one is chosen (Q2 (a)).
- The level comes from the reader's case list (`GET /v1/investigations`), as the query builder reads it. A Viewer sees the setting and
  "You need the Editor level on this case to change match strictness.", with no form. A Viewer's post made by hand reaches the route,
  is its 403, and is said in those words; nothing changes.
- `POST /cases/graph?case=<id>` (`strictness=strict|balanced|broad`, anti-forgery token): the page's server half reads the setting, then
  sends one `PUT .../resolution/threshold` with the stop's number, as the person, and answers `303` back. The banner is said once, in the
  person's session alone, in the route's own figures (Q3 (a)): "Match strictness is now Balanced. 1 group was shown as one, 0 were split,
  3 items were affected. Nothing was merged in storage; the matches are a model's and stay inferred until a person confirms them."
- The stop already set sends nothing and says so. No stop chosen is a 422 in the GOV.UK error summary. A stop the page does not offer,
  or a field it does not make, is the 404 page with nothing sent.
- What fails is said, never a default (rule 2). A threshold read that fails or cannot be read leaves the page drawn, and the section
  says "Match strictness could not be read just now." with no form. A change that fails says nothing was changed (502). A 401 says to
  sign in again; a case gone is the 404 page. Words: `server/views/matchStrictnessWords.ts`; page: `server/liveGraph.ts` (now GET and
  POST); template: `tree-govuk/live-graph.njk`.

**Why a group is shown as one, scripts on** (Q6 to Q8 (a)).
- The reader's own groups arrive on their stream's snapshot (`resolution.cluster_id`, ADR-124 Amendment 19).
- When the selected item is in a group, the selected item's panel says "Shown as one with Dana Whitlok and D. Whitlock." and offers
  *Why are these shown as one?*. The item's menu offers it too, as its last entry.
- It sends one `GET .../resolution/explain/{cluster}` through the `/v1` forwarder, with the page's token. The group's id comes from the
  store, never the address or the markup, and is never shown.
- The panel is one table: each pair by its two labels, the link ("the same as" / "not the same as"), the basis ("Asserted by a person",
  or "A model's score: 0.97, model supplier-match-v3, inferred"), whether it meets the current setting ("Holds at every setting: a
  person's assertion" for a person's pair), and the comparison vector as its own table, one row a comparison with its weight (B10).
- A pair whose end the store does not hold is left out whole (the shared `visiblePairs`).
- A group gone since (`cluster_not_found`) says "These are no longer shown as one. The graph has changed since." in the notice region,
  and the panel closes. Other refusals are said in words.
- The heading takes the focus on opening; Escape and *Close* give it back to the canvas.
- Answers are held for the page alone, never in browser storage.
- Module: `modules/graph/liveExplain.ts` (calls, reading, rows, words) and `liveExplainUi.ts` (DOM), wired in `live-graph.page.ts`.

**Every reader re-projected** (brief case 5). The PUT publishes a marker that every open stream is sent with no figure and no group id
(the real `project_live`, recorded). On it, another reader's page asks its stream for a fresh snapshot (`requestResync(null)`), which
carries that reader's own groups. It says "The case's matches have changed, so the graph has been brought up to date." and, in the
section, that match strictness was changed and a reload shows the new setting. `liveLogic.ts` gains `onReproject` and `resync()`.

**The move (I11).** `apps/workspace/src/resolution/explainView.ts` and its test moved with `git mv` to
`packages/glass-shared/src/resolution/`. In `explainView.ts` only the import lines changed. The test's `makeNode` is written in the
file, as GG2d's moved matrix test does. Two cases were added, RS9 and RS10. The index exports it, and `ClusterExplainOverlay.tsx`
imports it from the package.

**Keyboard (rule 13).** `RESOLUTION_LIVE_ACTIONS` (`match-strictness-by-keyboard`, `menu-item-explain-cluster`,
`overlay-dismiss-cluster-explain`) is now among `OFFERED_LIVE_ACTIONS`. Each id has one case in `keyboard/live-graph.spec.ts` (RS16a
to RS16c), and LK14's `assertAllCovered` covers them. The two explanation ids were listed there as GG2g2's; the brief gives them to
this part.

**Not built:** manual same-as and split (Q9 (a): GG3d2's); the resolution run; any Conduit change.

## The fixture is the real routes'

`apps/pages/test/govuk/resolutionWorld.json` holds the world and six readers: analyst, cleared (SECRET), viewer, no-right, unshared and
elsewhere. `tests/glass_trees/test_govuk_resolution_scenario.py` runs these through the real app in process:
- the threshold's GET and PUT, the explanation and `GET /v1/me/rights`, with each route's right, the Viewer or Editor gate, the
  body's model and the exception handlers;
- the real `WorkingSetService` over the in-memory store: `set_resolution_threshold`, `explain_cluster`, `sync` (the snapshot each
  reader is sent) and `project_live` (the marker each open stream is sent), and through them `compute_clusters`, `diff_clusters` and
  `narrow_to_visible`.

The world's answers and refusals were written by those runs (`/home/ospreyflow_build/.cache/gg4i3/write_world.py`) and are held equal to
them. `resolutionConduit.ts` sends them and refuses in the routes' order. `match-strictness.test.ts` RS18 holds it to every recorded
refusal, asked exactly as asked of the real routes.

**The order found:**
- the right (403 `right_required`, `investigate`) comes before the case's gate, for all three routes;
- the gate (one 404 `investigation_not_found`) and the Editor level (403, a Viewer's, body or no body) come before the body's 422;
- a group gone since, another reader's, and one never made are each one 404 `cluster_not_found`;
- a wrong method is 405.

**What the stand-in graph cannot prove:** ArcadeDB's own filtering. That is the graph port's conformance suite's, and
`test_explain_cluster_access_control.py`'s over the real adapter.

**What it does prove:**
- the SECRET record is in the working set, in the cleared reader's group and explanation, and in no answer to the analyst;
- the two readers' figures for the same change differ (analyst 3 items affected, cleared 4);
- every open stream's marker carries no figure;
- B9: Strict leaves the pair apart, and Balanced shows it as one, with storage unchanged.

## Built to (a), for the owner to confirm

Every question was built to (a): Q1 to Q9. Beyond the brief:
1. **The reader's level is read from the case list**, as the query builder reads it.
2. **The stop already set sends nothing**, and says so.
3. **Another reader's page asks its stream for a fresh snapshot on the marker**, so their groups follow the change without a reload. This
   is one full snapshot per open page per change. The React workspace does not do this: its groups stay stale until its next read.
4. **The explanation is offered in the selected item's panel and in the item's menu.**
5. **A person's pair "holds at every setting"**, shown in place of yes or no.
6. **Comparisons are named by their keys**, with the underscores made spaces ("Given name").
7. **The section sits after the canvas region.** It was first placed before the region, which is the more natural place. There, with
   scripts on, the live Matrix covers it (finding 1 below).

## Scripts off: the owner's word

The strictness form needs no parity line: it works with scripts off (RS17, RS3). The explanation does need one.

- **The proposed word is `GG4i3_PARITY_EXCEPTIONS.diff`**, beside this report. It applies after GG2e1's line and GG4i2's sentence.
- **The scripts-off case runs anyway.** The section says why a group is shown as one "can be read on the live graph, which needs scripts
  switched on", and no control of the explanation is reached.
- Note for the owner's commit: `test_the_parity_line_is_left_to_the_owner` goes red once a line naming the explanation, match
  strictness or "shown as one" is in the file, and must change with it.

## Red, then green

**Red** (commit `fff0270cf`, the tests and the scenario alone):
- `pytest .../test_govuk_resolution_scenario.py`: **8 failed, 9 passed**. The 9 are the real-route and world checks. Two rows' proof
  names were then aligned with their cases' titles before the red commit.
- `vitest run test/govuk/match-strictness.test.ts`: the file could not load (no words, no module).
- Playwright, the part's cases: **17 failed, 3 passed** (RS8, RS13, RS14). Those three passed because Playwright restarts its worker
  after a failure, and the restarted worker picked up build files I was already writing. **Re-run cleanly on `fff0270cf` itself**
  (`git switch --detach`): **RS8, RS13 and RS14 all failed.**

**Green** (commit `7794b49e4`):

| Check | Result |
| --- | --- |
| `vitest run test/govuk/match-strictness.test.ts test/govuk/live-graph.test.ts` | **28 passed** (14 of them RS cases) |
| shared `vitest run src/resolution/` | **8 passed** (6 moved, 2 new) |
| workspace `vitest run src/resolution/` | **9 passed** (ThresholdControl, unchanged) |
| `pytest test_govuk_resolution_scenario.py`, `test_govuk_live_graph_scenario.py`, `test_govuk_metrics_scenario.py` | all passed |
| Playwright `live-explain.spec.ts`, `scripts-off/match-strictness.spec.ts`, `keyboard/live-graph.spec.ts -g RS` | **24 passed** (LK14 fails only under the filter) |
| Playwright `keyboard/live-graph.spec.ts` whole (LK14's coverage included), `live-graph.spec.ts`, `scripts-off/live-graph.spec.ts`, `live-metrics.spec.ts`, `scripts-off/live-metrics.spec.ts` | **85 passed** |

**Browsers.** Chromium only. Firefox is not installed in this account's Playwright cache, and WebKit cannot launch here.

**Planted at the real call site (rule 15).** For each plant the anchor was asserted present once, and the file was restored afterwards
(`/home/ospreyflow_build/.cache/gg4i3/plants.py`; `git status` was clean after the run). Every plant went red:

| # | Fault | File | Red |
| --- | --- | --- | --- |
| 1 | the banner's figures counted by the page from the answer's delta | `server/liveGraph.ts` | RS4, RS20 |
| 2 | the stop drawn from the page's own default when the read fails | `server/liveGraph.ts` | RS7 |
| 3 | 0.9 shown as Balanced (the nearest stop) | `matchStrictnessWords.ts` | RS2 |
| 4 | the form offered on any level, not the Editor level | `matchStrictnessWords.ts` | RS3 (vitest and scripts off) |
| 5 | the post outside the token's check | `server/csrf.ts` | RS6 |
| 6 | the vector joined into one string | `liveExplain.ts` | RS9, RS21 |
| 7 | a pair with an end the store does not hold drawn | `liveExplain.ts` | RS10 (browser); the Vitest RS9 stayed green, since its answer holds no such pair |
| 8 | a blank score shown as 0, a person's pair said as a model's | `liveExplain.ts` | RS11 (both) |
| 9 | a model's match said as confirmed | `liveExplain.ts` | RS12 (both) |
| 10 | the 404 said as an error to retry | `liveExplain.ts` | RS13 (both) |
| 11 | an answer kept in `localStorage` by group and reused | `liveExplain.ts` | RS14 |
| 12 | the group's id as the panel's heading | `liveExplainUi.ts` | RS15 |
| 13 | the panel's close not reachable by Escape | `liveExplainUi.ts` | RS16c |
| 14 | the explanation offered nowhere in the item's menu | `live-graph.page.ts` | RS16b |
| 15 | another reader's page not resynced on the marker | `live-graph.page.ts` | RS5 |
| 16 | the explanation's scripts-off place drawn empty | `live-graph.njk` | RS17 (both) |
| 17 | the strictness radios out of the tab order | `live-graph.njk` | RS16a |

The scenario test's own plants: `test_rs19_each_check_is_red_for_its_planted_fault` has 13 input plants, each check shown clean first.
`test_rs19_the_world_check_is_red_for_a_planted_fault` adds 5 world plants:
- a hidden pair sent to the analyst;
- the actor's figures on another reader's marker (the brief's case 5 plant, which the page itself cannot receive);
- a Viewer's change answered 200;
- the right and the gate's order swapped;
- a stale group answered.

## The row's checks

`checks.sh`, once, at `7794b49e4`:
- `npm test --workspace apps/pages`: exit 1, **5 failed, 1,482 passed (1,487)**. None is this part's:
  - the two traversal probes (known);
  - **CS61**, which passed alone afterwards (23 of 23);
  - **GV3** and **GV19**, 5 s timeouts on the saved view page. They failed alone too, at a load average of 9 to 11, and **failed the
    same way on the base commit `a029f4d1f`**. They are known under load, not this part's.
- `lint`: exit 0. `typecheck`: exit 0. `no_react_check`: exit 0.
- The GOV.UK Python gates: exit 0, **910 passed**. `ruff`: exit 0.
- `tests/glass_trees` whole: **11 failed, 2,069 passed, 24 skipped**. The 11 are the known baseline: the `test_glass_shared_*`
  dependency and old-path checks, the boards scenario's BD8 citation, and the Sigma window. None names a file of this part. This part's
  scenario test passed within it.

## Files touched

- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario RS (21 rows, B9 and B10 last), before Scenario S. MT2's citation was
  re-pointed to the moved `explainView.ts`.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_resolution_scenario.py` (new). `test_govuk_live_graph_scenario.py`: the module check
  reads `methods: ["GET", "POST"]`, with a comment.
- `OspreyFlow_Build/process/lanes/v062/away/GG4i3_PARITY_EXCEPTIONS.diff` (new, for the owner), and this report.
- `OspreyFlow_Core/apps/pages/server/liveGraph.ts`, `server/views/matchStrictnessWords.ts` (new), `server/views/liveGraphWords.ts` (three
  words), `tree-govuk/live-graph.njk`.
- `OspreyFlow_Core/apps/pages/modules/graph/liveExplain.ts`, `liveExplainUi.ts` (new); `live-graph.page.ts`, `liveLogic.ts`,
  `liveActions.ts`.
- `OspreyFlow_Core/apps/pages/test/govuk/`:
  - new: `match-strictness.test.ts`, `live-explain.spec.ts`, `scripts-off/match-strictness.spec.ts`, `resolutionConduit.ts`,
    `resolutionWorld.json`;
  - changed: `keyboard/live-graph.spec.ts` (RS16a to RS16c), `liveGraphServer.ts` (the `resolution` and `levelsByReader` options, the
    routes in front of the cases fixture, and the snapshot on a resync), `live-graph.test.ts`.
- `OspreyFlow_Core/packages/glass-shared/src/resolution/explainView.ts` and `.test.ts` (moved), `index.ts`;
  `apps/workspace/src/canvas/ClusterExplainOverlay.tsx` (the import).

**Existing checks this part made untrue, changed with a comment:**
- GW1's call list now has the threshold read: the cases fixture does not model it, so the section says it could not be read.
- GW14's methods are `["GET", "POST"]`.
- The GW scenario test's "GET alone" check.

## Shared lists added to

- `liveGraphServer.ts`'s front router: the resolution routes.
- `glass-shared/src/index.ts`: `resolution/explainView`.
- `OFFERED_LIVE_ACTIONS`: `RESOLUTION_LIVE_ACTIONS`.
- No `pageList.ts` or `routes.yaml` change.

## Review as a stranger: gaps, findings, and what could not be checked

1. **Finding (GG2e2's, not changed): the live Matrix covers the top of the page with scripts on.** Its shared `matrix-view` class is
   `position: absolute; inset: 0` (`packages/design/primitives.css:925`). With scripts on, the top of the live graph page (its heading
   and lede included) is under the Matrix and cannot be clicked. My section, first placed there, could only be reached by keyboard. I
   moved the section below the region, and I did not change the shared stylesheet. This is for the orchestrator.
2. **The React overlay's fallback names an item by its id** (`ClusterExplainOverlay.tsx`, `labelFor` returns `nodeId`). It is
   unreachable behind `visiblePairs`, but it is an id in a fallback (rule 7). Reported, not changed.
3. **Firefox and WebKit were not run.** Chromium only.
4. **The stand-in graph is not ArcadeDB.** The cluster arithmetic, the projection and the narrowing are the real ones.
5. **401 is fixture-only.** The real calls override `get_principal`.
6. **The Viewer's 403 body** ("editor needed") is the stand-in store's message, as in GG4i2. The page reads only "not
   `right_required`".
7. **The RS10 Vitest gap** (plant 7). The browser case and the shared `explainView.test.ts` hold it.
8. **The resync on every marker** costs one full snapshot per open page per change. It was not measured at scale.
9. **`graphify`** is not on this account's PATH, so `graphify update .` was not run.

## The owner's kind

- **The parity word for the explanation**, in `GG4i3_PARITY_EXCEPTIONS.diff`.
- **The merge waits for WS4b.**
- Finding 1 (the Matrix's overlay) needs a decision on the shared stylesheet, which is not this part's.

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `08d1c7547` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** the old path of `resolution/explainView.ts` joined the citation allowlist. `spec/08` RS20 and RS21 lose the private tree's prefix.
