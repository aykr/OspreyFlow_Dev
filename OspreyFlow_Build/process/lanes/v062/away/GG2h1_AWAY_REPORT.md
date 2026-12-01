# GG2h1 · away report: an item's own picture and the *Icons* menu on the live graph

Written 30 November 2026 by an away build session on the server, working alone, on the owner's word of 30 November 2026, in
`~/away-graph4`, branch `away/GG2h1r`. Brief: `drafts/graph-rest`, `…/drafts_2026-11-29/graph_rest/GG2h1.md`. Nothing was pushed, rebased
or merged to `main`; no container was started but those the test wrapper starts. Synthetic data only (depots, suppliers, orders).

**This replaces the stop report on `away/GG2h1`**: the owner ruled that `@sigma/node-image` is allowed for the pages graph module, by
name, at the 4.0.x the workspace uses.

## The branch, in order

| Commit | What |
| --- | --- |
| `cca8cf014` | Merge of `catchup/graph2` (the reviewed unit holding GG2h2), the owner's named exception. One conflict, `apps/pages/FUNCTIONS.yaml`'s `working-set` scenario list: `catchup/graph2`'s list taken, with **GW13 left out**, as `main` retired it (GRAPH1b). |
| `9058754c9` | The owner's amendment to ADR-152 decision 9, `GG2h1_records/GG2h1_ADR152_DECISION9_NODE_IMAGE.diff` from `away/GG2h1` (sha256 begins `5cdbcf3bdecf893e`), applied as it is, as its own commit, by the owner's instruction. He applies it on `main` by his own hand. Its text still says "proposed for GG2h1, not applied": left word for word so that it is the same diff he applies. |
| `77a0b15e1` | The shared halves, the page's plain halves and the picture fixture. |
| `19ed97c08` | **Red first**: scenario GW126 to GW139, the browser spec, the keyboard cases, the scenario test. |
| `abb646a70` | The build. |
| `f2096a115`, `98e9c7650` | Fixes found by the wider checks and by review (below). |

## What was built

**An item's own picture (ADR-105).**
- *Set picture…* in the item's menu (GG2f1a's menu, after the suppression mark). It is offered only on an item a picture may depict
  (`DEPICTS`'s `to` in `GET /v1/ontology`), to a reader holding `edit_graph` at Editor or above, and never on an item drawn on a board.
- It hands over to a **Picture part in the page's item panel** (see "Built to (a)"): what the item has now, its thumbnail if any, a file
  input, the marking (`GET /v1/handling-scheme`, in its order, read only for a reader who may set one), the legal basis (required), *Set
  picture*, and *Remove picture* where the item has one.
- *Set picture* sends **one multipart form** through the page service's forwarder: `_csrf` first, then `classification`, `legal_basis`,
  then the file. The forwarder's existing translation (`server/formUpload.ts`) makes it the route's raw `PUT` with exactly `name`,
  `classification` and `legal_basis` in the query. **No new upload code in the page service.**
- The page checks no type or size. It says each refusal in the route's own `detail` (415 for an SVG, the 422 ceiling, the 413), and a
  403 as "You need the Editor level on this case to change its pictures.". A missing legal basis or file is said on the form, and
  nothing is sent.
- *Remove picture* sends one `DELETE` with the page's token.

**Drawn inside the node.**
- Each item's picture is read with the shared `canvas/entityPictures.ts` (`loadEntityPictures`): the batch `POST …/pictures`, then each
  `GET …/nodes/{id}/picture`. Its thumbnail step is bound in (`bindEntityThumbnail`) from the page's own `liveThumbnail.ts`.
- It is read for every item new to the canvas, and for every item whose `DEPICTS` links change on the stream (`depictionsOf`,
  `picturesToRead`). Reads go one batch at a time, in chunks of 1,000.
- The batch read answers only what the reader may see, so **a picture marked above them is never drawn, and nothing says one exists**.
- `mountGraph` takes `images: true` (the live page alone). That adds `@sigma/node-image`'s layer over Sigma's own circle and fill, and a
  node with a picture is drawn at size 9 instead of 2. Without the option, the budget page and the saved view draw exactly as before;
  `budgetPageModule.test.ts` holds both.

**The *Icons* menu (ADR-079).**
- *Icons* sits beside *Labels*. Its panel says "Kept in this browser only: never sent, and not part of the case.".
- It has one picker for each type on the canvas: the type's default, *No icon*, each built-in drawing (all of `GLYPH_NAMES`), and *Your
  own picture* once there is one. Each type also has a file control ("Or a picture of your own for each <type> (png, jpeg, webp or gif,
  up to 5 MB)").
- An SVG, an empty file or one over 5 MB is refused in the workspace's words. A picture is cut to its middle square as a 64-unit PNG
  data address, read with `FileReader` (a `blob:` address is not admitted by the page's `img-src`).
- The choice is kept under the workspace's key and form (`ospreyflow.node-icons`). With storage refused it lasts for the page, and the
  panel says so.
- **The item's own picture comes before the type's choice.** The legend's value icons now give way to any type with a valid choice.

**Moved to `glass-shared` (I11).**
- `canvas/iconChoice.ts`, with its test: the choice's form (`validIconChoice`, `parseIconChoices`, `withIconChoice`), `resolveNodeIcon`,
  `valueIconShownFor`, `checkPictureFile`, `squareCrop`, `PICTURE_ACCEPT` and `MAX_PICTURE_BYTES`.
- The workspace's `canvas/iconChoices.ts` and `canvas/iconImage.ts` are re-pointed to it. Each keeps its store, its listeners and its
  browser thumbnail; behaviour is unchanged (the workspace's `src/canvas` and `src/inspector` give 698 passed).
- `canvas/entityPictures.ts`'s `PictureApi` takes an optional `csrfToken`, sent as `X-CSRF-Token`. With an empty bearer it sends no
  `Authorization` header (the forwarder adds the person's). The workspace passes a bearer and no token, so what it sends is unchanged.

**The allowance.**
- `apps/pages/package.json` gains `@sigma/node-image` 4.0.2, the version the workspace's lock already resolves, and
  `package-lock.json` gains the one line for it under `apps/pages`.
- `apps/pages/scripts/assets.mjs` gains `DRAWING_MODULES.graph = ["sigma", "@sigma/node-image"]`.
- **The bundle rule now matches a scoped package by its whole name** (`packageOf`: `@sigma/node-image`, not `@sigma`). The old rule
  read the first segment alone, so allowing the package by name would have needed allowing all of `@sigma/*`, which the amendment
  forbids. `@sigma/node-border` is still refused in the graph module's bundle (`bundleRules.test.ts`).

**Keyboard (rule 13).** `PICTURE_LIVE_ACTIONS` (`menu-item-set-picture`, `icons-menu-by-keyboard`, `icon-picture-from-file`) leaves
`NOT_OFFERED_LIVE_ACTIONS` and joins `OFFERED_LIVE_ACTIONS`. I7a's table reads that list as it is. Each id has its case in
`keyboard/live-graph.spec.ts`: LI1 to LI3. They are named LI because LX1 to LX10 were already the expansion's.

## Red, then green

The commands were run from `OspreyFlow_Core` with `REPO=/home/ospreyflow_build/away-graph4 nice -n 19 bash ~/osprey-d246/d246_ns.sh …`.

- **Red at `19ed97c08`**, before the build: `npm exec --workspace apps/pages -- playwright test --config
  test/govuk/playwright.config.ts test/govuk/live-pictures.spec.ts` gave 13 failed of 13. GW126 to GW137 failed on the page's missing
  picture read (`data-pictures-read`), GW138 on the ids not offered.
- **Green after the build:**
  - `live-pictures.spec.ts`: 13 passed, Chromium.
  - `keyboard/live-graph.spec.ts`: 61 passed, LI1 to LI3 and LK14 among them.
  - `live-pictures.test.ts` (vitest): 8 passed.
  - `glass-shared`: 570 passed.
  - The scenario test, `test_govuk_live_graph_scenario.py`: green, with its new plants.
  - The other live graph specs (`live-labels`, `live-graph`, `live-graph-suppression`, `live-graph-expand`): 44 passed.
  - `npm run typecheck`, `npm run lint`, `no_react_check.mjs` and `version_isolation_check.mjs`: all pass.
- **The planted faults** (rule 15). Each was put at its real call site and its own case run, and each was red. The runner is
  `~/.cache/gg2h1-scripts/plants.py`, which puts each file back; `git status` was clean after it.

| Fault | Where | Red case |
| --- | --- | --- |
| `_csrf` copied into the query | `server/formUpload.ts`, the translation | GW126 |
| no legal basis: sent, the 422 shown raw | the page's *Set picture* handler | GW127 |
| the page checking the extension itself, in its own words | the same handler | GW128 |
| a fixture that reads the body before the ceiling | `picturesConduit.ts` | GW129 (`answeredAt` 0) |
| *Set picture…* offered without the Editor level | the page's `canPicture` | GW131 |
| a picture above the reader answered by the batch read | `picturesConduit.ts` `seen` | GW132 |
| the icon choice sent | the page's `iconChanged` (a request carrying it) | GW134 |
| an SVG accepted by the one file check both callers use | `glass-shared` `checkPictureFile` | GW135 |
| the type's choice before the item's own picture | `liveIcons.ts` `nodeImageOf` | GW136 |
| the item's id in the panel | the page's Picture part | GW137 |
| an id with no keyboard case | `registerCovered` removed from LI3 | LK14 |
| a fixture that accepts a Viewer's `PUT` | `picturesConduit.ts` | GW139 |
| the allowance by scope, not by name | `assets.mjs` `packageOf` | `bundleRules.test.ts`, node-border refused |

- **Two of my own first plants proved nothing, and were redone.**
  - Removing the SVG check from the Icons handler alone stayed green: `thumbnailOf` checks again. That plant was moved to the one check
    both callers use.
  - The first ceiling plant left a parenthesis open, so its red was a syntax error. It was rewritten whole, and is red for the reason it
    names.

## Found by the wider checks, and fixed

| Check | What it found | Fix |
| --- | --- | --- |
| `budgetPageModule.test.ts` | Sigma's rendering pieces reach for WebGL as they load | The test stands in for `sigma/rendering` and `@sigma/node-image`, and gains a case for `images: true` |
| `bundleRules.test.ts` "refuses by name" | It allowed `@sigma`, a first segment | It now allows by package name |
| `live-graph.test.ts` GW5 | The page module named a credential ("bearer") | The picture API is built in `livePictures.ts` (`pictureApiFor`) |
| `test_pages_foundation.py` | The colour literal `#999999` in the page module | The fill is now the `--text-secondary` token's value |
| `test_doc_citations_check.py` | The GG2h2 paragraph of `spec/08` I edited cited the assets script by the short path `scripts/…`, which names no file from the repository's root | The citation is now `apps/pages/scripts/assets.mjs` |

## Found later, from GG2h3's branch, and fixed here

- **`tests/glass_trees/test_version_isolation_check.py`** pins what the real tree's bundles hold. It was red on this branch: the pages
  line now carries `@sigma/node-image@4.0.2`, and I had not run the whole `glass_trees` folder before the report. GG2h3's merge checks
  ran it and found the failure. The case now holds the new line, the workspace's own 4.0.2 beside it (I20: one version in both front
  ends), and the pin in `apps/pages/package.json`. With the new case: 61 passed.
- **The whole `glass_trees` folder** was then run on this branch: `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q
  ../OspreyFlow_Build/tests/glass_trees`. Result: 2,092 passed, 24 skipped, none failed.

## What is still red, and is not this part's

- **`test_doc_citations_check.py`**: `GG2h2_AWAY_REPORT.md:147` and `GRAPH2_UNIT_REPORT.md:119` cite the assets script by the same short path. Both come
  from `catchup/graph2`, and both are build-record files of other parts, so they were left alone.
- **The pages' vitest suite, 1,587 passed of 1,594.**
  - The two asset traversal probes are red only inside d246, as GRAPH2's report says.
  - GV3, GV19 and BD26 timed out under load; each passed when run alone.
  - The other two were this part's, and are fixed above.
- **Firefox cannot be checked here**: its executable is not installed (`ms-playwright/firefox-1555`). WebKit cannot start on this
  server (CSP spec: Chromium passed, WebKit failed at launch, as before). The brief asks for both browsers; **only Chromium was run**.
- **LK14 is red when `-g` runs a subset** of the keyboard file, by its design. The whole file is green.

## Built to (a), for the owner to confirm

- **Q1 (which upload path):** (a), the forwarder's form translation. No `upload.ts`, `staging.ts`, `conduit.ts` or `headers.ts` change.
- **Q2 (where the Picture part sits): not (a) as written.** GG3d1's inspector is **not on this branch**: it is not on `origin/main`, and
  not in `catchup/graph2`. It is on `away/GG3d1`, which I was not named to merge.
  - So the part sits in the live page's **own item panel** (`#live-graph-panel`, the spine's Item, Type and Drawn list), as a section of
    it. That is closer to (a) than (b)'s "a panel of its own".
  - It widens no one's reach: the route decides, and the part is offered on the same right and level.
  - When GG3d1 lands, the section moves into its Picture slot. The ids and words stay, and `NOT_OFFERED_LIVE_ACTIONS` no longer gives
    the three ids to GG3d1.
- **What the canvas draws by default.** Only the reader's own choice and an item's own picture are drawn inside a node. The ontology's
  default icon and the value icons are not drawn on the canvas, and stay in the legend and the live region as GG2h2 left them. Drawing
  every type's ontology icon would change every live page's drawing, and the brief's cases ask only for the reader's choice. The
  `spec/08` paragraph of GG2h2 now says the canvas "drew no icon until GG2h1", and the new paragraph says what is drawn.
- **"The twenty built-in drawings"** (`spec/02` §3.1e): `GLYPH_NAMES` holds 25, and the picker offers all of them, as the workspace's
  does. The spec's figure looks out of date (rule 11). I did not edit `spec/02`, so this is for the owner to decide.

## Of the owner's kind

- **ADR-152 decision 9's amendment** is applied on this branch, as instructed, and is his to apply on `main`.
- **The bundle rule's meaning changed**: an allowance is now a package's whole name. Every existing allowance is unscoped (`sigma`,
  `maplibre-gl`), so nothing else changes.

## Gaps, as a stranger would see them

- The fixture models the four routes from `app.py`'s order, not from a run of the real app. Unlike GG4i3's resolution world, no test
  holds the fixture to the real `set_entity_picture_route`. The orders are read from `app.py`'s source.
- The **removal's stream frame is a `remove` of the `DEPICTS` link** in the fixture. The real route publishes a `replace_edge`. The page
  reads again on any change to an item's `DEPICTS` links, and after its own `DELETE`, so both shapes are covered. Only the first is
  exercised.
- **A drawn picture does not fade** with a node drawn quiet (what is lit, playback). `spec/02` §3.1e says the icon "fades with a dimmed
  or filtered-out node". That is not built.
- The legend still names a value icon for an item drawn with its own picture. It names value icons the canvas never draws anyway
  (GG2h2), so this part made it no worse.
- `liveLabels.ts` keeps its own `ICON_CHOICES_KEY` and `ownIconTypes`, held by GG2h2's tests. The page now reads the shared store.
- **Not measured**: the cost of `@sigma/node-image`'s layer on a large live case, and perf spec timings, which need the Mac under a lease
  (rule 14).

## Files touched

- **Shared**: `packages/glass-shared/src/canvas/iconChoice.ts` and its test (new); `canvas/entityPictures.ts`; `index.ts`.
- **Workspace**: `apps/workspace/src/canvas/iconChoices.ts` and `iconImage.ts` (re-pointed).
- **Page modules**:
  - new: `apps/pages/modules/graph/livePictures.ts`, `liveIcons.ts`, `liveThumbnail.ts`;
  - changed: `live-graph.page.ts`, `index.ts`, `liveActions.ts`.
- **Page service**: `apps/pages/tree-govuk/live-graph.njk`; `server/views/liveGraphWords.ts`; `apps/pages/scripts/assets.mjs`; `package.json`;
  the root `package-lock.json`; `FUNCTIONS.yaml`.
- **Page tests**:
  - new: `test/govuk/picturesConduit.ts`, `live-pictures.spec.ts`, `live-pictures.test.ts`;
  - changed: `liveGraphServer.ts`, `expandConduit.ts` (`moreEdgeTypes`), `keyboard/live-graph.spec.ts`,
    `test/server/bundleRules.test.ts`, `budgetPageModule.test.ts`.
- **Build record**: `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` (scenario GW, its heading, the GG2h2 paragraph and the new one);
  `spec/06_DECISIONS.md` (the owner's diff alone); `tests/glass_trees/test_govuk_live_graph_scenario.py`.

**Shared lists added to (append-only):** scenario GW126 to GW139; the `working-set` row's scenario ids; `OFFERED_LIVE_ACTIONS` (the
three ids, out of `NOT_OFFERED_LIVE_ACTIONS`, which I7a's table reads).

**Not touched:** `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`,
`PARITY_EXCEPTIONS.yaml`, `server/upload.ts`, `staging.ts`, `conduit.ts`, `headers.ts`, and any Conduit file.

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
