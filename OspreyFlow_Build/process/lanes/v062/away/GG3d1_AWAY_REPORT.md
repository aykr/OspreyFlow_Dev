# GG3d1 · away report: the inspector on the live graph, read-only

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-inspect2`, branch
`away/GG3d1`, made from `origin/main` (`28979a5de`). Brief: `slices/GG3d1.md` on main. Nothing pushed, rebased or merged but the
owner's two named branches; main not touched; no container started but the test wrapper's. **It merges only after WS4b** (decision 9).

## The base (the owner's exception)

1. `git fetch origin`, then `git merge origin/base-PL8b` (PL8b, `9e8e9b792`): clean.
2. `git merge away/GG3i` (`24d5dc867`): clean, no conflict in any shared list.
3. **One fault where the two met, fixed in its own commit** (`fix(pages): PL8b's panel-frame keyboard spec …`): PL8b's
   `apps/pages/keyboard/panel-frames.spec.ts` imported `assertAllCovered` and `registerCovered` from `@ospreyflow/glass-shared`, which
   no longer exports them (CO3e moved them to `apps/provedActions.ts`). `tsc --noEmit` failed on the merged base. The spec now imports
   them from `apps/provedActions.js`, and PL8b's own config (`apps/pages/keyboard/playwright.config.ts`) names the run's `globalSetup`,
   as the GOV.UK config does. PL8b's ten panel-frame cases then pass (below).

## What was built

1. **The helpers moved to `glass-shared`** (I11): `describeChange.ts`, `intervalText.ts` and `propertyNames.ts` whole, and
   `contactTypes` out of `SharedContacts.tsx` (`packages/glass-shared/src/inspector/contactTypes.ts`). The workspace's three files
   re-export them; `SharedContacts.tsx` calls the shared one.
2. **One pure view model**, `packages/glass-shared/src/inspector/inspectorView.ts`:
   - `INSPECTOR_WORDS`, every word the panel says;
   - a strict reader per route (`linkHistoryOf`, `linkEventsOf`, `linkNotesOf`, `sharedContactsOf`): every required field or nothing;
   - `inspectorAnswerOf(status, json, parse)`: ok, `not-found` (the one `link_not_found`), `refused` (403), unreadable;
   - `linkInspection` and `nodeInspection`, the parts of a link and of an item, each with its words, facts, items and actions;
   - `inspectionText`, every word in reading order (the parity check's measure).
   It never draws `changed_by`, a note's `author` or `author_name`, an event's graph or load ids, or a count the route did not send.
3. **The server half** (`server/liveGraph.ts`, through `server/views/inspectorWords.ts`, which is bundled with the package):
   - the live page reads `&link=<id>` (with `&events=<offset>`), or `&node=<id>` (with `&contacts=<link type>` and `&limit=1..50`);
   - for a link, its history, its events at that offset (50) and its notes; for an item, the one shared-contacts ask in the address;
   - each as the person, once a render, nothing kept;
   - a 403 from any read is the 404 page; a malformed ask (both, repeated, a bad offset or limit) is the 404 page and nothing is
     asked;
   - the details it cannot read are said in words.
4. **PL8b's frame on the live page**, the side column holding the `inspector` panel alone (question 2 (a)), the old page as the
   frame's main part. `modules/panel-frame.ts` is loaded with the graph module. **This overlaps PL8c's draft** (PL8c is not built
   anywhere): PL8c's other three slots, `frame-scroll` and the ten panel actions on this page are not done here.
5. **`tree-govuk/inspector.njk`**, the server's drawing of the view: each part a native `details`, open; an action a link to the same
   page.
6. **The module**, `modules/graph/liveInspector.ts`, attached by `live-graph.page.ts`:
   - it draws the same view into the same box with `textContent`, each action a button;
   - the selection is the focused item, or the link L reached;
   - a link's three reads go out when it is selected; a contacts ask only when pressed, with *Show more* asking 10 more, up to 50;
   - **the latest selection wins**: a new selection aborts the old reads, and an answer for a selection no longer shown is dropped;
   - a store change that leaves the panel's words alone redraws nothing, and when one does redraw, focus is found again on the
     same control;
   - until the reader selects something, the server's drawing for the address stays.
7. **One stylesheet rule** in `packages/design/panelFrame.css`: `.panel-frames__canvas .matrix-view` is static. The workspace's
   `.matrix-view` fills its positioned ancestor, which in the frame was the whole work area: the live Matrix lay over the side column
   and over the page's own controls. That was the cause of GW75 and GW94 failing on this branch.
8. **The keyboard**: `OFFERED_INSPECTOR_ACTIONS` (`a-part-opens-and-folds-by-keyboard`) and `OFFERED_LINK_EVENTS_ACTIONS`
   (`events-list-newest-first-and-show-more-by-keyboard`), each proved; the shared-contacts ask proved by keys too (IK3), though its id
   stays listed for GG2f1, whose half adds the pair. Every other id of the two registries is listed with its part.
9. **Scenario IN** (`spec/08`, IN1 to IN16, between GW and TL), and `tests/glass_trees/test_govuk_inspector_scenario.py` (the rows and
   the cases both ways, the citations, the prose, the `inspector` row and the census of eight models), each check shown red.

## Red, then green

All commands from `OspreyFlow_Core` through `REPO=~/away-inspect2 bash ~/osprey-d246/d246_ns.sh nice -n 19 …`.

- **Red on the base**: the new tests and fixtures copied onto a scratch worktree of the base merge (`140115dd0`, at
  `~/.cache/gg3d1-base`): `inspector.test.ts` fails to load ("Cannot find module '../../modules/graph/liveInspector.js'"), so do
  both specs, and the scenario test errors on every case. **Honestly said: on this part the view model was drafted before its tests
  were written**, so the base run is the red that matters less; the planted faults below are the real proof.
- **Planted faults** (`~/.cache/gg3d1-scripts/plants.py`: each alone at its real call site, the named test run, the file restored by
  `git checkout`; `git status` clean after):

| # | Fault (the brief's table) | Red |
| --- | --- | --- |
| P1 | a property named by `isInternalReference` shown | IN1 |
| P2 | `changed_by` printed | IN2, IN12 |
| P3 | `truncated` ignored | IN3 (both halves) |
| P4 | the server asks `limit=200` | IN4 (server) |
| P5 | *Read* built from `event_id` without `email:` | IN4 and IN5 (both halves) |
| P6 | `author_name` drawn | IN6, IN12 |
| P7 | the contacts drawn with no total | IN7 (both halves) |
| P8 | the guard removed (the generation check and the abort) | IN8 |
| P8b | the generation check alone removed, the abort kept | **not red**, see the gaps |
| P9 | a 404 read as an empty history | IN9 (both halves) |
| P10 | the server caching answers by path across readers | IN10 |
| P11 | a read's 403 drawn in words, not the 404 page | IN11 (server) |
| P12 | the server drawing details it cannot have read | IN12 |
| P13 | a word changed in the module's drawing only | IN13 |
| P14 | `reason` no longer required by the reader | IN14 |
| P15 | a fixture that lists events for any link | IN15 |
| P16 | an offered id's `registerCovered` removed | IK4 (`assertAllCovered`) |

- **Green**:
  - `npx vitest run test/govuk/inspector.test.ts`: 21 passed;
  - `npx playwright test --config test/govuk/playwright.config.ts live-inspector.spec.ts keyboard/inspector.spec.ts`: 11 passed;
  - `test_govuk_inspector_scenario.py`: 19 passed (13 of them the planted checks);
  - `npx vitest run test/govuk/keyboard/registryCoverage.test.ts`: 12 passed;
  - PL8b's `keyboard/panel-frames.spec.ts` (its own config): 58 passed;
  - the workspace's `src/inspector` and `src/playback` vitest: passed;
  - `npx tsc --noEmit` and `npx tsc -p apps/pages/tsconfig.build.json --noEmit`: clean;
  - the design checks (`test_design_check.py`, `test_colour_drift_check.py`, the theme, design and panel-frame tests): passed;
  - **the live page's whole browser set after the fixes**:
    - the run was `npx playwright test --config test/govuk/playwright.config.ts live-graph live-labels live-lit live-playback
      live-inspector keyboard/live-graph.spec.ts keyboard/inspector.spec.ts scripts-off`;
    - 174 passed and 7 failed: exactly the base's seven, which fail there too (below);
    - before the Matrix fix, GW75 and GW94 failed as well, and on this branch alone.

## Failures that are the base's, not this part's

Each was run on the scratch worktree of the base merge (`140115dd0`, the two named branches merged, nothing of GG3d1) and fails
there the same way:

- `OspreyFlow_Build/tests/glass_trees`: **28 failed** on the base and on this branch alike. They are the alert queue's, boards' and
  pack trends' scenario tests ("FUNCTIONS.yaml has 53 rows, not 50": rows GG2f2 added), BD8 (`ViewOverCapDialog.tsx` no longer
  holds "against a limit of", since GG2f1a's `capSentence`), and `test_no_sigma_page_merges_in_the_window.py` (the live and saved
  view pages mount Sigma before WS4b, which is why these parts merge after it). This branch adds 19 passing tests and no failure.
- The live page's specs: GW27, GW36, GW68, GW74, GW78, GW80 and GW88 fail on the base too.
- `saved-view.test.ts` GV3 and `view-matrix.test.ts` GV19 time out under the whole folder and pass alone: GG3i's report names them.
  `case-views.test.ts` CS61 failed once under the whole folder and passes alone, on this branch and on the base.

## Files touched

- New:
  - `packages/glass-shared/src/inspector/`: `inspectorView.ts`, `contactTypes.ts`, and the moved `describeChange.ts`,
    `intervalText.ts`, `propertyNames.ts`;
  - `apps/pages/`: `modules/graph/liveInspector.ts`, `server/views/inspectorWords.ts`, `tree-govuk/inspector.njk`;
  - `apps/pages/test/govuk/`: `inspector.test.ts`, `inspectorConduit.ts`, `inspectorWorld.ts`, `live-inspector.spec.ts`,
    `keyboard/inspector.spec.ts`;
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_inspector_scenario.py`.
- In place:
  - `apps/pages/`: `server/liveGraph.ts`, `server/types/glassShared.d.ts`, `tree-govuk/live-graph.njk`,
    `modules/graph/live-graph.page.ts`, `test/govuk/liveGraphServer.ts`, `test/govuk/keyboard/pageRegistries.ts`, `FUNCTIONS.yaml`;
  - PL8b's `apps/pages/keyboard/panel-frames.spec.ts` and `apps/pages/keyboard/playwright.config.ts` (the base fix);
  - `packages/design/panelFrame.css` (one rule), `packages/glass-shared/src/index.ts`;
  - `apps/workspace/src/inspector/`: `describeChange.ts`, `intervalText.ts`, `propertyNames.ts` (now re-exports) and
    `SharedContacts.tsx`;
  - `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` (scenario IN).

## Shared lists added to

- `spec/08`: scenario IN, a new section after GW.
- `FUNCTIONS.yaml`: the `inspector` row: slice `GG3d1`, scenario `B11, IN1 … IN16`, route still empty.
- I7a's table (`pageRegistries.ts`): `INSPECTOR_ACTIONS` and `LINK_EVENTS_ACTIONS` in `PAGE_REGISTRIES`, and their not-offered ids,
  read from `liveInspector.ts`'s two lists.
- `server/types/glassShared.d.ts`: the inspector's declarations, appended.
- `liveGraphServer.ts`: the inspector fixture in front of the cases fixture, and `inspectorCalls`.

## Built to (a), for the owner to confirm

- Every question of the brief, (a):
  - reads only;
  - the frame's `inspector` panel on the live page;
  - one view model drawn by both callers;
  - the server draws the id reads and says the rest;
  - shared contacts one type at a time, when pressed;
  - fifty events a page;
  - no author on a change or a note;
  - risk, strength, judgements and the picture left out, and said so;
  - the keyboard ids as listed.
- **Where the brief left the detail open:**
  - *Show more* asks 10 more each press, up to the route's 50;
  - the server, which cannot read a link's source node, takes the events' noun from the page itself (`eventsNounOfPage`: emails
    where the events carry a subject). The module asks `eventsNoun` of the store, as the React inspector does. They agree on the data
    the routes send today, but could differ for a link of messages whose events carry a subject;
  - the frame is mounted with the `inspector` panel only, ahead of PL8c, which is not built;
  - `ask-who-shares-contacts-and-add-a-pair-by-keyboard` stays listed for GG2f1, though its first half is offered and proved here;
  - the not-offered ids are listed for GG3d2, GG2f1, GG4f1 (the picture), GG4h (risk) and GG4i1 (strength), each a row of
    `slices.tsv`.

## Review as a stranger: gaps, and what was not checked

- **P8b is not red.** A new selection aborts the old reads, so no case can make an answer land after the abort. The generation check
  behind it is defence in depth, which nothing proves alone.
- **The noun can differ between the server and the module** for unusual data (above). IN13's parity case uses emails, where they
  agree.
- **With scripts on, focusing the canvas selects its first item and replaces the server's drawing** for an `&link=` address. The
  module does not select that link itself.
- **The old one-line panel above the Matrix** (Item, Type, Drawn on a board) still stands beside the inspector and says some of the
  same things.
- Firefox and WebKit were not run, and neither were the whole suites. The pages' keyboard runner's CI job is not wired (PL8b's
  `ci-wiring.patch`, the owner's).
- Nothing of the owner's kind: no key, no secret, no decision record, no widening of who sees or changes anything (the panel reads
  as the person, and the Conduit decides every read).

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 by an away review session on the server, in unit INS1 (`INS1_UNIT_REPORT.md`), branch
`catchup/inspect`. **Level with `origin/main` at `d0027a2a4`** (the merge of GRAPH1b), with `catchup/admin2` (`9e6ab43f0`) and
`catchup/graph2` (`407ecbca2`) merged first, then GG3d1, GG3d2, GG3d3, AD4a1, AD4a2, AD4b and AD3b in that order.

**Tests run** (from `OspreyFlow_Core`, through `d246_ns.sh` at nice 19):
- `npx tsc --noEmit`: clean (after the fixes below).
- `npx vitest run --root apps/pages`: 1958 passed, 7 failed. Five are load timeouts that pass alone with `--testTimeout 60000`
  (GV3, GV19, CS61, SP17, BD26: 94 passed). Two are the known traversal probes, red in the namespace on every branch.
- `pytest OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup`: 2412 passed, 24 skipped.
- Playwright (GOV.UK config): `live-inspector`, `live-inspector-write`, `keyboard/inspector`, `keyboard/admin-themes`,
  `keyboard/admin-index`, `keyboard/admin-maps`, `keyboard/admin-system`, `keyboard/live-graph`: 92 passed.
- The Themes Conduit, CLI and harness tests (`test_appearance_*`, `test_compose_lockout`, `test_status_says_the_appearance_file_overrides`,
  `test_appearance_settings_{backup,render}`, `test_backup_fresh_deployment`, `test_cloud_platform_data_safety`, `test_reference_render`,
  `test_principal_free_routes`, `test_route_rights`): 483 passed, 3 failed. The three are `test_route_rights.py`'s stack cases,
  which refuse a connection with no stack running (none may be started here).
- `python -m tools.reference_render --check`: 0 differences. `python -m scripts.page_goldens --check`: every route "as the route answers now".
- **Fixed for this part:** the merge's one conflict, `apps/pages/keyboard/panel-frames.spec.ts`. Main already carries this part's own base fix (the import from `provedActions`), so main's line was kept and the duplicate dropped. The duplicate `globalSetup` this left in `keyboard/playwright.config.ts` was removed (`018bc29ad`).
