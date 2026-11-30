# GG3d2 · away report: the inspector's changes, by form

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-inspect2`, branch
`away/GG3d2`, made from `away/GG3d1` (its report committed at `682f8b24e`). Brief: `slices/GG3d2.md` on main. Nothing pushed,
rebased or merged; main not touched; no container started but the test wrapper's. **It merges only after WS4b** (decision 9), after
GG3d1.

## What was built

1. **A link's notes as server forms** (question 2 (a)), on the live page's own path:
   - *Add a note*: one `POST …/links/{link}/notes` with `{body}` alone;
   - on the reader's own notes alone (`mine`), *Change* (`&change-note=<id>`, then one `PUT`) and *Remove*
     (`&remove-note=<id>`: "Remove this note? It cannot be put back.", then one `DELETE`);
   - each is posted with the anti-forgery token and built by the server half (`liveGraphPost` in `server/liveGraph.ts`), so the
     token never reaches the Conduit;
   - a `303` back to `&link=<id>`, where the inspector says once "The note was added." (or changed, or removed), held in the session
     and never in the address;
   - beside the box: "Anyone who can see this link can read this note. Do not write anything marked higher than the link."
     (question 8 (a)).
2. **Who is offered the forms** (question 3 (a)): an Editor or Author of the case (`GET /v1/investigations`' `level`) holding
   `edit_graph` (`GET /v1/me/rights`), read beside the link's own reads. A failed read offers nothing.
3. **Refusals** (question 6 (a)):
   - a note's `invalid_note` is the route's own sentence above the box, with the text kept (a 422);
   - `note_not_yours` is "Only the person who wrote a note can change or remove it." (a 403), with the text kept;
   - a write's 403 for the level or the right, a link or a note not there, a malformed post: the 404 page, and nothing is sent.
4. **The module draws the same note forms** (with the page's token) when it shows a link, and Ctrl+Enter in a note's box sends its
   form, whichever drew it.
5. **The link's change, the module's** (`modules/graph/liveLinkChange.ts`; question 2 (a)):
   - *Change this link* in the link's details, offered to a writer, for a link not drawn on a board and not a same-as link;
   - the form opens at the type, whose choices are `typesFor` over the case's link types (`GET …/link-types`); a new type redraws
     the fields (question 5 (a)):
     - the type's properties;
     - the records behind it;
     - the validity period;
     - what stands behind it, where there is a choice;
     - the marking (`GET /v1/handling-scheme`);
     - a required reason;
   - **the request is the shared `toChangeInput`'s**: the reason and only what changed (an untouched period left out, a cleared one
     `null`);
   - a lower marking is offered to the Author alone, and asks a confirmation first, with its own button, "Lower the marking and save",
     which sends `confirm_lower: true` (question 4 (a));
   - one `POST …/change` through the forwarder with `X-CSRF-Token`; the new link is selected once its replace delta is in the store
     (before or after the change's own answer), and the panel says "The link was changed. Its notes moved with it.";
   - Escape closes the form and changes nothing; Ctrl+Enter saves.
6. **Shared** (I11): `linkChangeForm.ts` and `linkHandling.ts` moved whole from the workspace to
   `packages/glass-shared/src/inspector/`, re-exported by the workspace's two files. `linkChangeApi.ts` gains the two 409 kinds
   `drawn_on_its_board` and `composite_read_only`, and `linkChangeRefusalOf`, the pure half its client now calls. The new
   `inspectorWrite.ts` holds every sentence of a write and the two refusal readers. The React inspector's `LinkChange.tsx` says the
   two new kinds' sentences (question 6 (a)).
7. **The fixture** (`inspectorConduit.ts`) gains the writes and the change form's two reads, refusing each code where and in the order
   the service checks it, and sending the replace delta on the stream before it answers, as `publish_delta` does.

## Red, then green

All commands from `OspreyFlow_Core` through `REPO=~/away-inspect2 bash ~/osprey-d246/d246_ns.sh nice -n 19 …`.

- **Red first, this time before any product code** (commit `60af2b051`, the tests alone):
  - `npx vitest run test/govuk/inspector-write.test.ts`: **12 failed** of 14. The forms were not there, the post answered 404, and
    `initialDraft` and the words were not exported;
  - the two specs could not load ("does not provide an export named 'OFFERED_LINK_CHANGE_ACTIONS'").
  - IN30 and the malformed-post case passed on GG3d1 already: GG3d1's page answered every post with a 404 and drew no form. They
    are guards, shown red below by the plants Q14 and Q15.
- **Planted faults** (`~/.cache/gg3d1-scripts/plants2.py`: each alone at its real call site, the named case run, the file restored
  by `git checkout`; `git status` clean after). **All seventeen red:**

| # | Fault (the brief's table) | Red |
| --- | --- | --- |
| Q1 | the form's fields, `_csrf` among them, passed through as the body | IN17 |
| Q2 | the 422 shown raw | IN18 |
| Q3 | the `PUT` sent to another's note id | IN19 |
| Q4 | *Change* and *Remove* offered where `mine` is false | IN20 |
| Q5 | a remove with no confirmation | IN21 |
| Q6 | the old link kept as the selection | IN22 |
| Q7 | the request sent without a reason | IN23 |
| Q8 | `interval` always sent as `null` | IN24 |
| Q9 | `confirm_lower: true` always sent | IN25 |
| Q10 | the lower marking sent at once | IN26 |
| Q11 | the lower markings offered to every Editor | IN27 |
| Q12 | `drawn_on_its_board` said as "could not be changed" | IN28 |
| Q13 | the form offered for a same-as link | IN29 |
| Q14 | the write's 403 for the right said in words | IN30 |
| Q15 | the post outside the anti-forgery check (`SAFE_METHODS` with POST) | IN31 |
| Q16 | a fixture that accepts a lower marking without `confirm_lower` | IN32 |
| Q17 | a basis radio taken out of the tab order | IK10 |

- **Green**:
  - `inspector-write.test.ts` with `inspector.test.ts` and `keyboard/registryCoverage.test.ts`: 47 passed;
  - `live-inspector-write.spec.ts`, `keyboard/inspector.spec.ts` and `live-inspector.spec.ts`: 23 passed. One run had an
    `ECONNRESET` in IK5, which passed three times running alone;
  - `test_govuk_inspector_scenario.py`: 20 passed;
  - the workspace's `src/inspector` vitest: 177 passed;
  - both `tsc` runs: clean.
- **The whole GOV.UK vitest folder**: 591 passed, 4 failed.
  - GW14 failed because it pinned the live page's methods to `["GET"]`. It now pins GET and POST, as does
    `test_govuk_live_graph_scenario.py`'s module check, each with its reason.
  - The other three are the base's own, named in GG3d1's report: CS61, GV3 and GV19, under the folder's load.
- **The live page's whole browser set** (`live-graph live-inspector keyboard/live-graph.spec.ts keyboard/inspector.spec.ts scripts-off`):
  160 passed, 9 failed.
  - Seven are the base's (GW27, GW36, GW68, GW74, GW78, GW80, GW88).
  - **IK6 and IK7 failed under that run's load and pass alone** (twice, `-g "IK6|IK7"`). Their posts reload the page, which the
    longer run slows. **That is a fault of the cases' timing, not fixed.**
- `test_glass_shared_link_clients.py`: one failure, `test_no_tracked_file_names_an_old_path`, on GG2f2's
  `server/batchExpansion.ts`. It fails the same way on the base.

## Files touched

- New:
  - `packages/glass-shared/src/inspector/inspectorWrite.ts`;
  - `apps/pages/modules/graph/liveLinkChange.ts`;
  - `apps/pages/test/govuk/`: `inspector-write.test.ts`, `inspectorServer.ts`, `live-inspector-write.spec.ts`.
- Moved whole, with the workspace's files now re-exports: `packages/glass-shared/src/inspector/linkChangeForm.ts` and
  `linkHandling.ts` (from `apps/workspace/src/inspector/`).
- In place:
  - `packages/glass-shared/src/inspector/`: `inspectorView.ts` (the notes' forms, a note's id, an item's links, *Change this link*)
    and `linkChangeApi.ts` (the two kinds, `linkChangeRefusalOf`); `packages/glass-shared/src/index.ts`;
  - `apps/pages/`: `server/liveGraph.ts` (GET and POST), `server/types/glassShared.d.ts`, `server/views/inspectorWords.ts`,
    `tree-govuk/inspector.njk`, `tree-govuk/live-graph.njk`, `modules/graph/liveInspector.ts`, `modules/graph/live-graph.page.ts`,
    `FUNCTIONS.yaml`;
  - `apps/pages/test/govuk/`: `inspectorConduit.ts`, `inspectorWorld.ts`, `liveGraphServer.ts`, `keyboard/inspector.spec.ts`,
    `keyboard/pageRegistries.ts`;
  - `apps/workspace/src/inspector/LinkChange.tsx` (the two sentences);
  - `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` and `tests/glass_trees/test_govuk_inspector_scenario.py`.

## Shared lists added to

- `spec/08`, scenario IN: rows IN17 to IN33 after IN16, and the writes' paragraph.
- `FUNCTIONS.yaml`, the `inspector` row: IN17 to IN33 in its scenario, its route still empty.
- I7a's table:
  - `LINK_NOTES_ACTIONS` and `LINK_CHANGE_ACTIONS` added to `PAGE_REGISTRIES`;
  - their not-offered ids;
  - `INSPECTOR_ACTIONS`' `opening-change-this-link-opens-the-form` and `lower-a-links-handling-with-a-confirmation-by-keyboard` now
    offered, and `a-menu-hand-over-opens-its-part` moved from GG3d2 to GG2f1.
- `server/types/glassShared.d.ts`: the notes' declarations.
- The live page's `methods`: `["GET", "POST"]`.

## Built to (a), for the owner to confirm

- Every question of the brief, (a):
  - notes and the change, not *Define a new type…*;
  - notes as server forms, the change the module's;
  - offered from the rights and the level;
  - the lowering in two steps;
  - the type's own fields and only what changed;
  - one sentence per refusal, with the React inspector's two new;
  - a confirmation before a remove;
  - the sentence beside the box.
- **The request on a type change carries `properties`.** The brief's case 6 says "`reason` and `type` only", but the shared
  `toChangeInput` (the React form's own arithmetic, moved here unchanged) sends the new type's properties whenever the type changes,
  since the old type's no longer apply: `{reason, type, properties: {}}` for a type with none. The tests say so, and the arithmetic
  was not changed to suit the brief's wording.
- **A note's change is a page of its own** (`&change-note=<id>`), so `escape-cancels-an-edit-and-returns-focus` has no edit to cancel
  in place. It is listed `unowned`.
- `opened-by-the-link-menu-lands-on-the-type` and `a-menu-hand-over-opens-its-part` are listed for GG2f1 (the live page's link menu).
  `define-a-new-type-by-keyboard-and-it-is-chosen` is listed `unowned`, for IS2b1, which is not yet a row of `slices.tsv`.
- After a refused change of a note that is not the reader's, the page draws the change form again with the text kept (the route
  decided; the form posts again to the same refusal).

## Review as a stranger: gaps, and what was not checked

- **The change's answer and its delta race** in two orders. The fixture sends the delta first (as `publish_delta` does), and the module
  also selects the new link if the delta comes after the answer. Only the first order is in a case.
- **A refused note post draws the whole live page again**, reading the case, its views and the link's three reads once more. It is
  correct, but it is more reads than GG4c's single form page makes on a refusal.
- **The note forms on a page drawn by the module post and reload the page** (they are server forms), which drops the live canvas's
  state: the camera, the selection, an open label picker. That is the design (question 2 (a)); a reader writing many notes may find it
  heavy.
- `readWriting` reads `GET /v1/investigations` (every case the reader holds) to learn one case's level, as GG2f1a's expansion already
  does. The page now makes that read twice at load (the expansion's and the inspector's), and the server makes it once per
  `&link=` render.
- **Not checked:**
  - Firefox and WebKit;
  - the whole suites;
  - the React inspector's two new sentences in a rendered React test (only `tsc` and the workspace's inspector vitest, 177 passed);
  - a real Conduit (only the fixture, which models the routes' order and refusals as read from `services/api/`).
- **Nothing of the owner's kind.** No key or secret. No decision record. No widening: every write is offered only where the route
  would take it, and the route decides all the same.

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
- **Fixed for this part:** nothing; it merged with no conflict.
