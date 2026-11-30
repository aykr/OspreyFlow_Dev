# GG2h3 · away report: a person's own same-as decisions on the live graph, and a form for scripts off on a saved view

Written 30 November 2026 by an away build session on the server, working alone, on the owner's word of 30 November 2026, in
`~/away-graph4`, branch `away/GG2h3`, made from `away/GG2h1r` once GG2h1 was built. Brief: `drafts/graph-rest`,
`…/drafts_2026-11-29/graph_rest/GG2h3.md`. Nothing was pushed, rebased or merged to `main`; no container was started but those the test
wrapper starts. Synthetic data only (a supplier's contacts).

## The branch, in order

| Commit | What |
| --- | --- |
| `64232d9eb` | Merge of `away/GG4i3`, the owner's named exception, as the first commit. **It carries GG4h, GG4i1 and GG4i2 too**: they are in `away/GG4i3`'s history. Its 16 conflicts are resolved as unions (the commit message says how). |
| `5a8c7c761` | Three faults the merge left, found by the suites (below). |
| `d2b456d94`, `bb3ab31db`, `fe685a0e9` | GG2h1's own fixes, made on `away/GG2h1r` and cherry-picked here. They are not merges. |
| `b83d4b072` | **Red first**: scenario GW140 to GW149 and GV42 to GV47, the browser spec, the saved view's Vitest file, the fixture and its world, the real-route test, the keyboard cases, I7a's rows. |
| `63e464d94` | The build. |
| `70a3c0a9b`, `6edb8ff82` | The saved view's existing read cases, the form by keys alone, and GG4i3's plant re-anchored. |

## Case 8 first: no security finding

The brief says to stop if the route writes a link to an end the reader cannot see. **It does not.**

- `_manual_assertion` (`services/api/working_set/service.py`) re-reads each end as the reader, with the principal-scoped `get_node`. An
  end the reader may not see is `NodeNotInWorkingSetError`, the route's 404 `node_not_in_working_set`. That is the same answer as an
  item not in the case.
- This was **run, not read**: `tests/glass_trees/test_govuk_manual_resolution_routes.py` runs the real link and split routes in process,
  over GG4i3's resolution world. The analyst (OFFICIAL) asking to link a SECRET contact gets the 404, and **nothing is written**. The
  cleared reader asking for the same pair is answered 200, with one link written, so the refusal is the reader's clearance and not the
  pair (`test_a_hidden_end_is_refused_and_nothing_is_written`).

## What was built

**On the live graph, scripts on.**

- **Two items selected.** With exactly two selected, a holder of `resolve_entities` at Editor or above is offered *Link as the same* and
  *Mark as not the same* (`menu-item-manual-link`, `menu-item-manual-split`). They appear in the selection's bar and in its menu, by the
  backslash, the ContextMenu key or Shift+F10.
- **A same-as link reached by L.** The backslash, the ContextMenu key or Shift+F10 opens **the link's own menu**, *Confirm as the same*
  and *Mark as not the same*. For a reader who may not resolve, the keys do what they did before and open the item's own menu.
- **Each asks why first**, in one reason box.
  - No reason: "Say why before linking." (or "… before marking them as not the same."), and nothing is sent.
  - Over 1,000 characters: "Say why in 1,000 characters or fewer.", and nothing is sent.
  - Escape: the box closes, nothing is sent, and the focus goes back to the canvas with the link still reached.
- **One call each**: `POST …/resolution/link` or `…/split`, with exactly `{node_a, node_b, reason}` (the reason trimmed), through the
  forwarder with the page's token.
  - *Confirm as the same* is a link of the link's two ends, as the workspace sends it (`linkMenu.ts`). It is never the inferred node's
    confirm.
  - The route's marker on the stream (`reproject`, `manual_resolution`) makes the page ask for its fresh snapshot, through GG4i3's
    `onReproject`.
- **What the page says.**
  - A 403 is "You need the right to resolve entities, at the Editor level, to do this.".
  - Anything else, a hidden end included, is "It could not be done." and nothing more.
  - Nothing is merged in storage (rule 6), and a manual link promotes nothing inferred (rule 5).
- **Files.** The plain half is `modules/graph/liveResolution.ts`; the words and checks shared with the saved view are
  `server/views/resolutionWords.ts`; the DOM half is `modules/graph/liveResolutionUi.ts`. `liveMarks.ts` gains `rights()`, so the page
  reads `GET /v1/me/rights` once for the mark, the picture and the resolution, never twice.

**On a saved view, scripts off** (question 2 (a)).

- To a holder of `resolve_entities` at Editor, the page draws two forms: *Link two items as the same* and *Mark two items as not the
  same*. Each has two choices of the view's own items, by the names its tables show, and a reason.
- To offer them, the page reads `GET /v1/me/rights`, then the case list for the level, once each. It asks only for a view of two items
  or more.
- **The forms post to the saved view page's own path**, `/cases/views` (see "Built to (a)"). The server half (`server/viewResolution.ts`):
  - reads the view again as the person, and refuses an item that is not the view's own with the 404 page, sending nothing;
  - refuses the same item twice, and a reason that is missing or over 1,000 characters, in words, sending nothing;
  - otherwise sends the route as the person and answers 303 back to the view.
- The view then says once what was done (a banner), or why nothing was (an error summary).

**I7a's table.**

- `LINK_MENU_ACTIONS` joins `PAGE_REGISTRIES`.
- Its six offered ids are proved in `keyboard/live-graph.spec.ts` (LR3 to LR8; LK15 asserts them all). The manual link and split are
  LR1 and LR2.
- The other ten are listed with their parts, read from `NOT_OFFERED_LINK_MENU_ACTIONS` in `liveActions.ts`:
  - collapse and a group's expand: GG2g3;
  - explaining the cluster, and the slider: GG4i3;
  - hiding: GG2g1;
  - the note, and the change and history: GG3d2;
  - the events: GG3d1;
  - the two emails ids: `unowned`.
- `menu-item-manual-link` and `-split` leave `NOT_OFFERED_LIVE_ACTIONS`, which gave them to GG2g2.

**The fixture is the real routes'.**

- `apps/pages/test/govuk/manualResolutionWorld.json` holds what the real routes answered for twelve kinds of call. It was written by
  `~/.cache/gg2h1-scripts/write_manual_world.py`.
- `test_govuk_manual_resolution_routes.py` holds it to them: each refusal is equal, each answer has the route's shape, and the order of
  refusals is asserted. The 1,001-character refusal is equal word for word.
- `manualResolutionConduit.ts` sends the world's bodies, in that order.
- That test reuses GG4i3's in-process harness, with a graph that also has `get_node` and the write. It needed one thing GG4i3's did not:
  the request's analyst layer, set as `app.get_principal` sets it.

## Found by the suites after the merge of `away/GG4i3`, and fixed

| Where | What | Fix |
| --- | --- | --- |
| `tree-govuk/cases.njk` | The union of GG3e's *Add a file* link and GG4h's *Ownership* link lost an `{% endif %}`, so every case page answered 500 (64 failures across three files) | Closed |
| `server/cases.ts` | GG3e read the rights before the case's reads were checked whole; GG4h after. GG4h's CS24 holds its order | One read, last, for both links |
| `keyboard/live-graph.spec.ts` | The coverage scan (`apps/registryScan.ts`) strips comments with a pattern that does not know strings. GG2e2's route glob `"**/v1/investigations/*/connection-strength"` holds a slash then a star, and GG4i3's later doc comment holds a star then a slash. The scan swallowed 680 lines of the spec, so 45 ids read as unproved | The glob is now a regular expression. **The scanner's weakness is for the owner** (below) |
| `test_version_isolation_check.py` | GG2h1's own, found here: it pins the pages bundle's drawing libraries | Fixed on `away/GG2h1r`, carried here |
| `test_govuk_resolution_scenario.py` RS19 | A GG4i3 plant anchored on `"menu-item-manual-split": "GG2g2"`, a line GG2h3 removes | Re-anchored on a line of the list that stays; the plant means the same |
| `saved-view.test.ts` GV1, GV4; `view-matrix.test.ts` GV24 | These pin the saved view's reads exactly | Each now holds the forms' rights read, with a comment; GV4 and GV24 count the view's own reads by path |

## Red, then green

The commands were run from `OspreyFlow_Core` with `REPO=/home/ospreyflow_build/away-graph4 nice -n 19 bash ~/osprey-d246/d246_ns.sh …`.

- **Red.** `~/.cache/gg2h1-scripts/gg2h3_red.sh` checks out the tests' commit `b83d4b072` over `apps/pages`, takes out the files the build
  added, runs the part's cases, and puts the build's commit back. `git status` was clean after it.
  - `vitest run test/govuk/view-resolution.test.ts`: 5 failed of 7.
  - `playwright test … live-resolution.spec.ts keyboard/live-graph.spec.ts -g "GW14|LR|LK15"`: 16 failed of 21.
  - What passed before the build were the absences, which hold trivially (GW146, GW147, GW149, and GV47's fixture). Their red is from
    the planted faults below.
- **Green after the build** (`~/.cache/gg2h1-scripts/gg2h3_checks.sh`):
  - typecheck, lint, `no_react_check.mjs` and `version_isolation_check.mjs`: all pass;
  - the browser run: 186 passed, with `live-resolution`, `keyboard/live-graph` (LR1 to LR8, LK14, LK15), `keyboard/saved-view` (GK12,
    the form by keys alone), `saved-view`, `scripts-off/`, `live-pictures`, `live-metrics`, `live-graph` and `live-labels`;
  - the pages' Vitest suite: 1,684 passed of 1,686. The two failures are the asset traversal probes, which are red only inside d246
    (GRAPH2's report).
  - `glass_trees`, with the words, copy, pages-setting and citation checks: 2,826 passed, 2 failed. One was RS19, since fixed (17 passed
    on rerun); the other is the citation check (below). `test_govuk_manual_resolution_routes.py`: 5 passed.
- **The planted faults** (rule 15). Each was put at its real call site and its own case run, and each was red. The runner is
  `~/.cache/gg2h1-scripts/plants2.py`, which puts each file back; the tree was clean after it.

| Fault | Where | Red case |
| --- | --- | --- |
| the reason left out of the body | `liveResolution.ts` `send` | GW140 |
| no reason sent as an empty one | `resolutionWords.ts` `reasonProblem` | GW141 |
| 1,001 characters sent, the route's 422 left to say it | the same | GW142 |
| *Confirm* sent to the node's confirm | `liveResolution.ts` | GW143 |
| Escape sends | `liveResolutionUi.ts` | GW145 |
| offered without the right or the level | the page's `selectionNow` | GW146 |
| a fixture that writes a link to an end the reader may not see | `manualResolutionConduit.ts` | GW147 |
| the world's refusal not the route's | `manualResolutionWorld.json` | `test_each_refusal_in_the_world_is_the_real_route_s` |
| an id in the reason box | `liveResolutionUi.ts` | GW148 |
| a link-menu id with no keyboard case | LR5's `registerCovered` | LK15 |
| the server half sending an item not in the view | `viewResolution.ts` | GV45 |
| the form offering an item not in the view | `viewResolution.ts` `resolveForms` | GV42 |
| the forms offered without the level | `viewResolution.ts` `mayResolveIn` | GV46 |
| a fixture that accepts a Viewer's link | `manualResolutionConduit.ts` | GV47 |

## Still red, and not this part's

**`test_doc_citations_check.py`** flags six citations in other parts' build records. Each names a file at its old path (moved since), or
the assets script by a short path:

- `07_BUILD_PLAN.md:1316`, `GG4i1_AWAY_REPORT.md:57`, `GG4i2_AWAY_REPORT.md:56` and `GG4i3_AWAY_REPORT.md:58` came with the named merge;
- `GG2h2_AWAY_REPORT.md:147` and `GRAPH2_UNIT_REPORT.md:119` came from `catchup/graph2`.

They were left alone. My own GG2h1 report's were fixed.

## Built to (a), for the owner to confirm

- **Q1 (where *Confirm as the same* goes):** (a), to `…/resolution/link`.
- **Q2 (scripts off):** (a), a form on a saved view's page. **One change from the brief's file list:** the brief names
  `server/viewResolution.ts` and an append to `pageList.ts` for "the form's post path".
  - A page is one row of `FUNCTIONS.yaml`: the page list refuses two pages with one id, so a new path needs a row of its own, which the
    brief does not name.
  - So the forms post to the **saved view page's own path**. Its POST is this form's when `kind` is `link` or `split`, and *Save a
    smaller view*'s otherwise (that form's kinds are the cap's: `nodes`, `edges`, `pairs`).
  - `pageList.ts` and the route list are unchanged, and the ids ride on the `saved-view` row, as GG2f3's did.
- **Errors on the scripts-off form** are said by a 303 back, with the words held in the session for that view: post, redirect, get.
  They are not a 422 re-render with each field's own message. Nothing is sent in either case.
- **The menu with two selected** puts the two entries among the selection's actions, so they are in the bar too (§3.1d: the menu is the
  selection's).

## Of the owner's kind

- **`apps/registryScan.ts` strips comments without knowing strings.** A spec whose string holds a slash then a star, with a star then a
  slash anywhere later, hides everything between from the coverage check. A registry's ids then read as unproved (which fails loudly),
  or a planted fault in that stretch is never seen (which fails silently). It is shared with the workspace's coverage test, so I did not
  edit it. A string-aware strip, with a test that plants this shape, would close it.

## Gaps, as a stranger would see them

- **The fold after a write is the fixture's `after` snapshot**, not one computed. The page asks for a fresh sync and draws what comes,
  but no test holds that snapshot to the real `sync` after a manual link. GG4i3's world records snapshots by threshold only.
- **The `spec/08` GV paragraph of GG2d** still says "The page asks nothing beyond GG2b's one read.". It was already untrue since GG3i's
  first-seen read, and is more so now. It is GG2d's sentence, held by its scenario test, so I left it and said so in the new paragraph.
- The success answer's figures are the GG4i3 world's for its own pair, whatever pair the browser sends. The page shows no figure, so
  nothing reads them.
- **Not run:** Firefox (its executable is not installed here) and WebKit (it cannot start on this server); perf timings (they need the
  Mac under a lease, rule 14).

## Files touched (GG2h3's own, beyond the merge's resolution)

- **Page modules**: new `liveResolution.ts` and `liveResolutionUi.ts`; changed `live-graph.page.ts`, `liveActions.ts`, `liveMarks.ts`
  and `liveSelection.ts`.
- **Page service**:
  - new `server/viewResolution.ts` and `server/views/resolutionWords.ts`;
  - changed `server/savedView.ts`, `server/views/liveGraphWords.ts`, `tree-govuk/live-graph.njk`, `tree-govuk/saved-view.njk` and
    `FUNCTIONS.yaml` (both rows' scenario ids).
- **Page tests**:
  - new `test/govuk/live-resolution.spec.ts`, `view-resolution.test.ts`, `manualResolutionConduit.ts` and
    `manualResolutionWorld.json`;
  - changed `liveGraphServer.ts`, `savedViewServer.ts`, `keyboard/live-graph.spec.ts`, `keyboard/saved-view.spec.ts`,
    `keyboard/pageRegistries.ts`, `saved-view.test.ts` and `view-matrix.test.ts`.
- **Build record**:
  - new `tests/glass_trees/test_govuk_manual_resolution_routes.py`;
  - changed `spec/08_ACCEPTANCE_SCENARIOS.md` (both sections' paragraphs and rows, and GW's heading),
    `tests/glass_trees/test_govuk_live_graph_scenario.py`, `test_govuk_saved_view_scenario.py` and `test_govuk_resolution_scenario.py`
    (one plant's anchor).

**Shared lists added to (append-only):** scenario GW140 to GW149 and GV42 to GV47; the `working-set` and `saved-view` rows' ids;
`OFFERED_LIVE_ACTIONS`; `PAGE_REGISTRIES` and `NOT_YET_OFFERED` in `pageRegistries.ts`.

**Not touched:** `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml`, `data/`, `PARITY_EXCEPTIONS.yaml`, and any Conduit file.

## Catch-up, 29 November 2026

Run on 30 November 2026 by the PIC1 review session (`~/away-rv-pics`, branch `catchup/pics`).

- **Level with:** `origin/main` at `06ed4e316` (GRAPH2's slice merge, merged in after a first round level with `dfd946fe4`). Merged in this order: `catchup/graph2`, then
  `away/GG2h3`, then `catchup/ask`, then `away/GG2h1r`. GG2h3 needs `catchup/ask` because it carries `away/GG4i3`, so the reviewed unit
  was merged and not GG4i3 alone. Conflicts were resolved as unions: the GW list in `FUNCTIONS.yaml` (GW13 kept retired, as on main),
  the live page, `liveGraph.ts`, `glassShared.d.ts` and the live test server. For ADR-152, main's text was kept: the owner applied the
  `@sigma/node-image` amendment there.
- **Tests run** (from `OspreyFlow_Core`, through `d246_ns.sh` at nice 19):
  - `npm run typecheck` passed. `npm run build --workspace apps/pages` passed. `eslint apps/pages packages/glass-shared` passed.
  - `npm test --workspace packages/glass-shared`: 618 passed.
  - `npm test --workspace apps/pages`: 1,717 passed, 4 failed. All four are environmental and known. GV3 and GV19 hit the 5 s timeout
    under load. The two asset traversal probes are red only inside d246.
  - `tests/glass_trees`: 2,280 passed, 1 failed, 24 skipped. The failure was `test_fonts_list.py`, which read the `apps/pages/dist/`
    left by this session's own build. With that folder moved aside it passed (75 passed).
  - `npm run test:govuk --workspace apps/pages`: 368 passed, 1 failed (RS13, fixed below; the file then gave 11 passed).
  - `npm run test:csp`: Chromium 47 passed. WebKit 47 failed at launch, because WebKit cannot start on this server.
  - The page keyboard suite (`keyboard/playwright.config.ts`): 81 passed.
- **Fixed:** `6f05469d3`. RS13 (`live-explain.spec.ts`, from GG4i3) said the page body must not contain "try again". The merged live
  page also carries GG2f3's *Save a smaller view* section, which is hidden but still holds a "Try again" choice, so RS13 was red twice.
  It now reads only the text that is shown (`useInnerText`). No product code changed.
- **Fixed, after `06ed4e316`:** `df96f5024`. Main's new `test_page_registry_owners.py` allowed only one spread in `NOT_YET_OFFERED`,
  and it planted on GG4i3's match-strictness row, which GG4i3 now offers. GG2h3's link-menu list is now read and planted like the live
  one: 15 passed. On the tree after that merge, the page vitest gave 1,716 passed and 3 failed (SP17 under load, 26/26 alone; the two
  d246 probes). `glass_trees` was green apart from that gate. The unit's GOV.UK specs gave 108 passed, and the keyboard suite 81 passed.
