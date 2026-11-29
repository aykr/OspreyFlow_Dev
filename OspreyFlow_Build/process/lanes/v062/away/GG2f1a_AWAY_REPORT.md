# GG2f1a away report: expanding the case's live graph on the GOV.UK page (29 November 2026, D246 away build)

Branch `away/GG2f1a` in `~/away-spine2`, cut from `origin/main` at `077daa809`, with `away/GG2e2` merged in first (the spine built so far:
GG2b, GG2d, GG2e1, GG2e2; the owner's exception). Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from
`slices/GG2f1.md` (the owner's split of 29 November, option (a) of `away/GG2f1`'s report: the expansion half only), `RULINGS.md`,
`CLAUDE.md`.

Not edited: `OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`,
`PARITY_EXCEPTIONS.yaml`, any Conduit file. No diff for the owner. **No owner's question stops it.** It merges after WS4b (decision 9)
and in one train with GG2f2 (question 11 (a): the refusal's *Run as a batch job* is GG2f2's form).

## Questions (none is the owner's kind)

1. **Where the reader's level is read** (question 8 (a), "read from the case list's level"). The module reads `GET /v1/investigations`
   through the `/v1` forwarder once on load and takes its case's `level`, rather than the server half adding a third read to the page.
   This leaves GG2e1's rows (its exact two reads per render, GW1's data block) unchanged, as the brief asks. Until the level is read, no
   write is offered; a level that cannot be read is no write offered.
2. **Where the link types come from** (the menu's "each type"). The brief does not say. The module reads `GET /v1/ontology` once through
   the forwarder, as the React workspace does (`App.tsx` :1342), and offers a node's types by the shared `edgeTypesOfferedFor`. If it
   cannot be read, the menu says so in one line and Enter still expands by every type.
3. **Save a smaller view…** links to the case page's saved views (`/cases?case=…#saved-views`, GR1d's form under that heading). The
   brief says the save form is "titled 'This expansion is too large'": that title would change GR1d's page, so the refusal itself is
   titled "This expansion is too large" and the case page is unchanged. A follow-up could carry the title onto the case page.
4. **The links among the view past the cap** is "the same refusal" (case 12) with its own first line ("Showing the links among the view
   was refused.") and *Save a smaller view…* and *Cancel* only: *Expand by one relationship instead* and *Run as a batch job* are an
   expansion's, and a batch job takes an `ExpandRequest`, not a links-among.
5. **The nine keyboard ids.** `liveActions.ts` (GG2e2) had given `overlay-dismiss-large-expansion` and
   `large-expansion-add-all-by-keyboard` to GG2f2 and `overlay-dismiss-action-error` to GG2g1; the brief's list gives all nine to this
   part, so all nine are offered and proved here. `MATRIX_ACTIONS`' `expand-from-a-row-by-keyboard` (GG2e2 said "GG2f1's") is not in the
   brief's list and is not built.
6. **The other copies of the cap sentence.** The brief names `linksAmong.ts`'s copy and the React `figure`. The live page's own cap-frame
   sentence (`modules/graph/liveLogic.ts`'s `tooLarge`, GG2e1) was a third copy and now calls `capSentence` too (the same words). Copies
   in other features are left as they are: `savedViewWords.ts` (GG2b, which says `pairs` as "pairs"), `addFromListApi.ts`,
   `exploreApi.ts`, `alerts/api.ts`, `ownership/api.ts`, `emailDocuments.ts`, `App.tsx` :1265. Re-pointing them is a backlog item, not this
   slice's.
7. **The justification** (question 9 (a)): not asked; the React canvas does not send one either (`GlassCanvas.tsx`'s expand body has
   none). **`clusters`** (question 10 (a)): not read.
8. **A reader without the right to investigate** is told "You need the Editor level on this case to change its graph." when the route's
   403 arrives: the page cannot tell the two 403s apart without reading the route's body, and the brief gives one sentence for a 403.

## What was built

- **The cap's one sentence** (`packages/glass-shared/src/canvas/capSentence.ts`, I11): `capSentence({cap_kind, cap, would_be})`, "Too many
  for the canvas: ‹n› nodes against a limit of ‹cap›.", anything but `nodes` said "links". `linksAmong.ts`'s copy (which printed
  `cap_kind` raw, "edges") now calls it, as do `ViewOverCapDialog.tsx`'s `figure` (re-pointed, behaviour unchanged) and the live page's
  `tooLarge`. The workspace's `linksAmong.test.ts` expectation moves from "edges" to "links" (the fix the brief asks for).
- **The expansion on the live page** (`modules/graph/liveExpand.ts`, the calls, the reading of each answer, the menu's entries and the
  words; `modules/graph/liveExpandUi.ts`, the DOM): every call through the page service's `/v1` forwarder with the page's
  `X-CSRF-Token` and no credential.
  - **Enter** on the focused item: one `POST …/expand/preview`; past the cap (`would_breach`) the refusal at once and nothing sent; above
    500 or uncounted (`gateExpansion`, imported) the large expansion's prompt ("This would add ‹n› nodes, more than 500.", each type
    instead, *Add all ‹n›*, *Cancel*); else one `POST …/expand` with `{node_ids: [id], depth: 1}`. What it adds is drawn from the
    stream's frame; the answer's delta is read only for whether anything was new (`describeEmptyExpansion`) and `links_among`
    (`expansionLinksNotice`), never applied.
  - **The menu** by `\`: headed "‹type›: ‹name›", each offered type "Expand by ‹label› (‹link_count›)", "(count unavailable)" where its
    preview failed, the types with none folded into "‹n› types with no links", which opens in place. Arrows, Home, End, Enter, Escape.
  - **Show links among the view**: one `POST …/links-among` with `{node_ids: null}`; `linksAmongNotice` said.
  - **The cap's refusal**, an `alertdialog` titled "This expansion is too large", the focus moved into it and held: "Expanding ‹name› was
    refused.", the shared sentence, "Nothing has been added.", *Expand by one relationship instead* (each type with what it would add;
    not for an expansion by one type), *Save a smaller view…*, *Run as a batch job* (a plain form to GG2f2's
    `/cases/graph/batch?case=…` with `_csrf` and the refused request in hidden fields), *Cancel*. A 409 that is not the cap's is "Expand
    failed (409). Try again."; a 403 "You need the Editor level on this case to change its graph."; Escape gives the focus back to the
    canvas; an item taken out by another reader's delta closes it.
  - **A Viewer** sees the menu's counts (each entry `aria-disabled`), no *Show links among the view*, and Enter says the 403's sentence.
  - The canvas carries `data-level`, `data-camera` and `data-layout` (each item's place, never its id) for the tests.
- **The nine keyboard ids** moved from `NOT_OFFERED_LIVE_ACTIONS` to `OFFERED_LIVE_ACTIONS`, each proved by keys alone in
  `keyboard/live-graph.spec.ts` (LX1 to LX9, with LX10 for the refusal's focus), `assertAllCovered` (LK14) holding them.
- **The fixture** (`test/govuk/expandConduit.ts`, answered by `liveGraphServer.ts`'s front server so the real forwarder carries every
  call): refuses in the routes' order (405, 401, 403 `right_required`, one 404 for another case or no level, 403 below the route's level:
  preview Viewer, expand and links-among Editor, 422 for a body without `node_ids` or a bad depth), drops an unknown key as the plain
  models do, records every body, answers the cap with the exact `LimitExceeded` body, sends a write's delta on every stream before it
  answers, and sends nothing for a refused call.
- **Scenario GW**: GW27 to GW41 after GW26, a paragraph for this slice, the browser spec named in the section; the `working-set` row
  carries GW1 to GW41; `test_govuk_live_graph_scenario.py` holds them (EXPAND_IDS, two new plants).

## Commits

| Commit | What |
| --- | --- |
| `868391317` | `away/GG2e2` merged in (the owner's exception). |
| `7eb28ce1b` | `capSentence`, red first (`GG2f1a_records/red-1-capSentence.txt`), then green; `linksAmong.ts` and `figure` re-pointed. |
| `433048a1e` | **Written first and red**: the fixture, `live-graph-expand.spec.ts` GW27 to GW41, LX1 to LX10 (`red-2-live-graph-expand.txt`). |
| `99fbdc332` | The expansion built; green (`green-2`, `green-3`). |
| `6e4aef35e` | spec/08's rows and paragraph, the scenario test (red first: `red-3-scenario.txt`), the row's ids. |
| `b6c13802c`, `d492297a6` | Planted faults; two not caught at first, fixed (below); GW41's right case; the save link's anchor. |
| this commit | This report and its records. |

## The red runs and the green runs

- **Red**: `vitest run src/canvas/capSentence.test.ts` failed to import (`capSentence` did not exist). `playwright test …
  live-graph-expand.spec.ts`: 16 of 16 failed (no `data-level`: the module offered nothing). `pytest
  test_govuk_live_graph_scenario.py`: 16 failed (the ids GW27 to GW41 and the paragraph absent).
- **Green**: `GG2f1a_records/checks.txt`, the fuller run through `d246_ns.sh` (`spine2-full.sh`):

| Command | Result |
| --- | --- |
| `npm test --workspace apps/pages` | first run 1,285 of 1,291; rerun with `TMPDIR=/tmp/plain` (as GG2e2 ran it) 1,287 of 1,291 (`pages-suite-plain.txt`). **One was mine** (below, fixed); three were 5-second timeouts of 4,213-row cases under load (CS61, GV3, GV19), and `foundation.test.ts`'s traversal probes fail only under the namespace's temporary folder. All five files green alone afterwards (92 of 92). |
| `npm test --workspace packages/glass-shared` | 496 of 496 |
| `npm test --workspace apps/workspace` | the suite green; its budget file's 50,000-node Matrix first frame 7.2 s against 2.5 s, a timing on this server at nice 19, not judged here (the Mac's) |
| `npm run lint`, `npm run typecheck`, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| `playwright … live-graph-expand.spec.ts live-graph.spec.ts keyboard/live-graph.spec.ts scripts-off/live-graph.spec.ts saved-view.spec.ts` | 58 of 58, Chromium |
| `npm run test:csp -- live-graph.spec.ts --project chromium` | 1 of 1 |
| the brief's pytest list (`test_govuk_search_scenario.py` is not on this tree), with the live graph's scenario, route pins and page lists | 974 passed |

**Found by the fuller run and fixed:** GG2e2's GW15 (`live-graph-actions.test.ts`) held `OFFERED_LIVE_ACTIONS` to 13 ids, none of them a write. Its
invariant is GG2e2's read-only set; `liveActions.ts` now names `READ_ONLY_LIVE_ACTIONS` (GG2e2's thirteen) and `EXPANSION_LIVE_ACTIONS`
(this slice's nine), `OFFERED_LIVE_ACTIONS` the two together, and GW15 checks the read-only set, so it would still fail if a write crept
into GG2e2's thirteen.

## The planted faults (rule 15): `GG2f1a_records/plants.txt`, the runner `plants.py`

Each plant alone, at the real call site, the case that should catch it run, the file put back. All red but two on the first pass, and
both of those were the test's fault, fixed and re-planted red:
- **GW34** (a 409 not the cap's read as the cap's): the first plant removed the `error` check, but a non-cap body carries no figures, so
  the reader still refused it: a plant that a different check catches (rule 15's own trap). Re-planted as the real fault, every 409 read
  as the cap: red.
- **GW38** (an item's id in the prompt): the case's ids were single letters ("a"), which no `not.toContain` can find. The case now uses ids
  no word could hold (`item-7f3a-…`) and asserts the name is said: red with the id planted.

The rest: GW27 the expansion without its preview; GW28 the threshold copied as 5,000; GW29 an uncounted preview as 0; GW30 expanding past
`would_breach`; GW31 the cap read as a failure; GW32 one relationship instead for one type; GW33 `cap_kind` printed; GW35 the links-among
refusal said as "no links"; GW36 the actions offered without the level; GW37 the refusal left over a removed item; GW40 the empty types
listed; GW41 a fixture that accepts a Viewer's expand; GW39 LX6's proof removed (`assertAllCovered` red); LX8 an expansion that moves the
settled items.

## Review against the brief (as the line's verifier would)

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Cases 4 to 14, 16, 17 each a GW row with its case; 1 to 3 and 15 are GG2f1b's (the search page's form). Case 8's own plant ("the delta kept from the earlier response applied again") cannot be shown red: the store adds by id, so applying a delta twice changes no count. The module never applies an answer's delta at all (GW27 checks one draw). | noted |
| A stand-in, not the real call site | Every call goes through the real page service and forwarder; only the Conduit is a fixture. The plants are in the shipped module and the shared package. | — |
| A read with no access-control case | The preview (Viewer): another case 404 (GW41), no right 403 (GW41's second case), the Viewer's counts (GW36). The level and ontology reads are the Conduit's to authorise; the level read failing offers nothing. | added GW41's second case |
| A refused read not the 404 page byte for byte | No new page or server read: the page's own refusals are GG2e1's, unchanged. | — |
| Citations moved | Re-read here: `app.py` seed :5742, add-by-ids :5775, `SeedRequest` :5719, `AddByIdsRequest` :5724, expand :5811, links-among :5845, preview :5883 (the brief: :5655, :5688, :5725, :5759, :5797); `MAX_NODES` `models.py:32`, `LimitExceeded` :51; the registry's ids at :93 to :95, :76, :155, :157, :165, :183, :125 (the brief: :112 to :114, :95, :174, :176, :184, :202, :144); `spec/02` :992 and :997 to :1008 unchanged. spec/08's rows cite words, not lines. | noted |
| A new folder-walking test | None: every new test reads named files. No `scan_map.tsv` row needed. | — |
| A fixed port | None: the fixture servers listen on port 0. | — |
| spec/08 placement | GW27 to GW41 directly after GW26, inside Scenario GW's section. | — |
| Both browsers | Chromium only: WebKit cannot launch on this server (as GG2e2 found). The Mac's run should add WebKit. | noted |

## What was not done

- *Add to the case's graph* on a search hit, scripts on and off, and its `add-by-ids` call (cases 1, 2, 3 and 15; questions 2 and 3):
  **GG2f1b**, when GG3a's search page has merged. `spec/03` §3.2's words for add-by-ids (question 2) go with it.
- The perf budget is not judged here (the Mac's).
- `test_route_rights.py`: no route changed, not run here (it is the Conduit's).

## The proposed `slices.tsv` rows (the owner's split; for the conductor to cut)

GG2f1's row is replaced by these two (tab-separated in the file; the columns as the row has them):

```
GG2f1a	GG2	Expanding the case's live graph on the GOV.UK page: the preview and the 500 gate, Enter and the menu's one type, Show links among, the cap's refusal in spec/02's words (the cap sentence moved to glass-shared's capSentence, linksAmong.ts's copy replaced), the Viewer offered counts only, its nine keyboard ids; merges after WS4b and together with GG2f2 (the owner's split of GG2f1, 29 November 2026; built away on away/GG2f1a)	GG2e2,GG2c,CO3,GR1d,WS4b	2	lane/slice-GG2f1a	full	OspreyFlow_Core/apps/pages/test/govuk/live-graph-expand.spec.ts,OspreyFlow_Core/packages/glass-shared/src/canvas/capSentence.test.ts	cd OspreyFlow_Core && npm exec --workspace packages/glass-shared -- vitest run src/canvas/capSentence.test.ts && npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/live-graph-expand.spec.ts test/govuk/keyboard/live-graph.spec.ts	<GG2f1's tenth column unchanged, less test_govuk_search_scenario.py, which is not on main until GG3a>
GG2f1b	GG2	Add to the case's graph on a GOV.UK search hit, scripts on and off: one add-by-ids with the hit's id alone, 303 to the live page, not_shown said "It could not be added."; spec/03 §3.2's words for add-by-ids (the owner's split of GG2f1, 29 November 2026)	GG2f1a,GG3a,WS4b	2	lane/slice-GG2f1b	full	OspreyFlow_Core/apps/pages/test/govuk/graph-seed.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/graph-seed.test.ts	<GG2f1's tenth column unchanged>
```

## What the Mac's verifier should look at first

1. `liveExpandUi.ts`'s focus handling in the two dialogs (held by Tab, given back on Escape) against a screen reader.
2. The fixture's refusal order (`expandConduit.ts`) against `app.py`'s dependencies, in particular the right before the case's gate.
3. WebKit for `live-graph-expand.spec.ts` and `keyboard/live-graph.spec.ts`.
4. Question 1 (the level read in the module) and question 3 (the refusal's title, not the case page's).

## Catch-up, 29 November 2026

GRAPH1 review (away review session, branch `catchup/graph`), with GG2b to GG2g4 as one unit; the unit report is `GRAPH1_UNIT_REPORT.md`.

**Level with:** origin/main `7a256e323`.

**Tests run** (the unit's whole run, through `d246_ns.sh` at nice 19):
- Run 2, on this review's fixes (`GRAPH1_records/full.sh`, record `GRAPH1_records/run2-summary.txt`): page service vitest 1,366 of 1,369
  (the 3 were 5-second timeouts under load; those files alone: 51 of 51); glass-shared 525 of 525; workspace 3,962 of 3,962, and its
  budget file 2 of 3 (`MatrixView.budget.test.tsx`, a load red: below); lint, typecheck, `no_react_check`, `version_isolation_check`:
  pass; the GOV.UK Playwright config 210 of 210; `test:keyboard` 21 and 132, all passed; the CSP live-graph spec 1 of 1 (Chromium);
  the whole of `OspreyFlow_Build/tests/glass_trees` with the words, client-name and pages-setting tests: 2,460 passed, 24 skipped,
  **6 failed**: the five glass-shared guards of Q-GRAPH1-4 and `test_the_real_trees_hold_the_window` (red until WS4b); ruff: pass;
  `make licence-check`: 94 packages, all allowed.
- Run 1, on the merge alone (`run1-summary.txt`): the same, but 28 glass-trees failures: 22 fixed by `848030827` (its message says 23; it is 17, 3 and 2), and the 6 of run 2 left.
- After main's next merge (`7a256e323`): `test_explore_routes.py`, `test_model_admin_lock_cannot_hang.py`, `test_investigation_levels.py`, `test_functions_yaml.py` and
  `test_govuk_live_graph_scenario.py` 341 passed; ruff: pass; the workspace's budget files 3 of 3 (`MatrixView.budget.test.tsx`
  green at a load of about 6); the workspace's keyboard suite (`OSPREY_PORTS_SLOT=1`, inside the namespace) 1,507 passed, 5 skipped,
  10 failed, all in `case-brief.spec.ts`, `refresh-sign-in.spec.ts` and `ingest-studio.spec.ts`, which no GRAPH1 file reaches, at a
  load of 18 to 21; those three specs alone afterwards: 74 of 74.
- By hand: `GRAPH1_records/checks-by-hand.md` (each fix red then green; the anti-forgery plant; the parity line applied and taken out).

**Findings, by kind.**

1. *Behaviour.*
   - **Open:** a 403 for a missing right is said as a level problem, and a refused preview offers *Add all of them*. Every 403 becomes
     "You need the Editor level…" (`liveExpand.ts`, `written()`: `if (answer.status === 403) return { kind: "editor" }`), though the
     body has already been read and the right's refusal carries `detail.error: "right_required"` (this report's Q8 says the two cannot be
     told apart; they can). A 403 or 404 on the preview is "count unavailable" (`liveExpand.ts`, `preview()`), so the gate asks and offers
     *Add all of them*, a write the Conduit is certain to refuse. GW41b pins the level sentence. Smallest fix: map `right_required` to its
     own sentence, and send a preview's 403/404 to the error path. Red first: GW41b expecting the right's sentence and no *Add all*. Left
     open because the right's sentence is new on-screen words.
   - **Open (nit):** `liveActions.ts` still assigns four pathfinder ids to "GG2f1", which no longer exists after the split, and
     `expand-from-a-row-by-keyboard` has no owner.
2. *Security and access.* None found. Expand, links-among and preview each carry `require_right(INVESTIGATE)` and the Editor gate in
   `app.py`, which the fixture models; a Viewer is stopped on the page and by the Conduit, and GW36 fails if a post goes out anyway (so
   hiding the button alone would not pass). No truncation near the working set (rule 2). Gap below (links-among).
3. *Test gaps (backlog).*
   - links-among has no access case of its own: no Viewer's or no-right links-among, and the fixture's Editor gate for it was never planted.
   - Rule 13: the refusal's three choices are `CANVAS_CAP_ACTIONS` (`actionRegistry.ts`), but no `apps/pages` spec walks that registry;
     *Expand by one relationship instead* is never pressed (GW31 checks only that it is visible).
   - GW41's fixture checks (404, 422, an unknown key dropped) have no plant; the red-first run failed 16 of 16 for one shared reason (the
     missing `data-level`), not each for its own.
   - Chromium only. The workspace budget was not judged (the report's 7.2 s against 2.5 s is the load red the conductor ruled on, 29
     November about 17:15, `RULINGS.md`).
4. *Owner's questions.* Q3 (the refusal's title "This expansion is too large", not GR1d's case page) and question 11 (GG2f1a and GG2f2 in
   one train) stand as the report says; the unit merges as one train, so question 11 is met by the unit.

**Event ends, cross-filter, histogram, first-seen:** none; the module reads only node and link ids from an answer. Not held.

**Once WS4b is on main:** no GG2f1a code changes. Its workspace edits (`ViewOverCapDialog.tsx`, `linksAmong.test.ts`) merge with WS4b's
port without a textual conflict (`git merge-tree`).
