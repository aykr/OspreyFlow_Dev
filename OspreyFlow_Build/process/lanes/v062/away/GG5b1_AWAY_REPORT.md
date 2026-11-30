# GG5b1 — away report (29 November 2026)

**The map's way through the page service: ranged tiles through the forwarder, the label glyphs served by the page service,
and the MapLibre 6.19 module with its same-origin worker.** Built on `away/GG5b1`, cut from `origin/main` at `ab261230e`
(GG2a and WS4a merged; ADR-152 Amendment 2 item 6, the Noto Sans diff, already applied as `02e73f179`). An away session on the
server's build account, alone; every test run through `~/osprey-d246/d246_ns.sh` at nice 19 (a wrapper,
`~/osprey-d246/gg5/t.sh`, sets `REPO` to this worktree). No container was started; the dev stack was not touched.

**Resumed after a restart.** The first session ran out mid-way through the part's full checks. Everything was committed
by then except a one-line docstring change in `test_fonts_list.py` (committed on resume as `9a4959f56`) and this report.
The full-check script (`~/osprey-d246/gg5/b1-full.sh`) had stopped after its fourth step on a fault of its own: `set -u`
and an unbound `$3` in its `step` helper. That was fixed, and the whole run was repeated from the start on resume
(`b1-full2.log`). Before resuming, I confirmed that no other agent was in this worktree (`pgrep`; each process's working
folder) and that no container was running for it.

**State: built; no stop; no question of the owner's kind.** One environment gap: **WebKit cannot be launched on this server**
(Playwright's WebKit needs `libgtk-4.so.1`, `libgraphene-1.0.so.0` and `libx264.so`, which the host lacks and which this account
cannot install), so `map-module.spec.ts` was run in Chromium only. The brief asks for Chromium and WebKit; the WebKit half is
owed to a machine that has them (the owner's, where GG5a ran WebKit 27.2).

## What was built

| Item | What | Where |
| --- | --- | --- |
| 3 (a) | The forwarder sends a `GET`'s `Range` as given (a malformed one too), adds none, and copies back `Content-Range` with a `206` or `416`, and `Accept-Ranges` and `Content-Length` with a `206`. No other method's `Range` goes on. The body is never read for it. | `apps/pages/server/forward.ts` (`COPIED_BACK_RANGED`, `headersFor`, `relay`) |
| 4 (a) | `GET`/`HEAD /assets/pages/glyphs/{fontstack}/{range}.pbf` from the folder `OSPREY_PAGES_GLYPHS_DIR` names. The fontstack is decoded once and must exactly equal a `fonts.json` `map-glyphs` family. The range must match `\d+-\d+`. Both checks run before the disk is touched. The file path is built from the list's name and the range, never from the request's words, and a link out of the folder is refused. Every refusal is the asset route's own 404, byte for byte (`assetNotFound`, now exported). Like the stylesheet, it is served with no session. | `apps/pages/server/glyphs.ts`; `server/config.ts` (`glyphsDir`, refused in words unless absolute); `server/app.ts` (mounted ahead of the assets); `server/start.ts`; `apps/pages/scripts/build.mjs` copies `fonts.json` into `dist/` (the image carries no `packages/`) |
| 4 (a), the mount | In every shape the service runs in, the renderer mounts the tiles folder's `fonts/` read-only at `/srv/glyphs` (`pages_service.GLYPHS_CONTAINER_PATH`), and `service_environment` writes `OSPREY_PAGES_GLYPHS_DIR`. Those shapes are compose's small and the cluster's chart; the cluster translates the mount to a read-only `tiles/fonts` sub-path. Local-lite and the cloud platform refuse the service being on, as before. The CA mount, where there is one, now comes after it. | `harness/pages_service.py`, `harness/render.py` |
| 4b | `fonts.json` gains Noto Sans Regular: role `map-glyphs`, source `openmaptiles/fonts`, weight 400, OFL-1.1. The amendment was already applied on main. | `packages/design/fonts.json` |
| 4b, the list's test | `test_fonts_list.py` now reads map styles in `style.ts`'s shape (`"text-font": [...]`, `glyphs: "..."`). It refuses an unlisted fontstack, a `glyphs` template on another origin, and a `map-glyphs` family as an `@font-face`. It holds the entry to weight 400, its source and OFL, and checks that `fetch_basemap_glyphs.py` installs only listed fonts. The `map-glyphs` role is left out of the "names only `tokens.css`'s faces" check, as item 6 says. | `OspreyFlow_Build/tests/glass_trees/test_fonts_list.py` |
| 4b, consequences of the entry | The licence register now reconciles map glyphs through the fetch script alone (row F4). Without that, the new entry was a second, unpinned "Noto Sans Regular" and 9 licence tests failed. The workspace's `fonts.test.ts` leaves the `map-glyphs` role out of its `tokens.css` check, as the amendment names it should. | `OspreyFlow_Build/tools/licence_register.py`; `apps/workspace/src/design/fonts.test.ts` (a test file only; see "Deviations") |
| 5, 6 (a) | `DRAWING_MODULES` now holds `map: ["maplibre-gl"]`; `ALLOWED_DRAWING` stays empty. The new `DRAWING_WORKERS` makes `buildDrawingModule("map")` write MapLibre's own `dist/maplibre-gl-worker.mjs`, unchanged and resolved from the module's own copy, as `maplibre-gl-worker-<HASH>.js` under the manifest key `modules/map/worker.js`. `mountMap(container, style, { workerUrl })` calls `setWorkerUrl` once and adds the `pmtiles` protocol once. It refuses a worker or style address on another origin in words, and sets `data-map-state` to `loading`, then `ready` at the first `idle` after `load`, or `error`. It names no address of its own and has no attribution control. | `apps/pages/modules/map/index.ts`, `apps/pages/scripts/assets.mjs`, `assets.d.mts` |
| 7 (a) | The policy is unchanged; `headers.ts` is not touched. | — |
| Spec (rule 11) | The page service's half goes into `spec/02` §3.5. Scenario MP, rows MP1 to MP19, goes into `spec/08` after Scenario TS and before Scenario CS. | `OspreyFlow_Build/spec/02_GLASS_FRONTEND.md`, `08_ACCEPTANCE_SCENARIOS.md` |

`maplibre-gl` stays at 6.19.0 in `apps/pages/package.json`, and I20 passes (see the checks below).

### The acceptance tests (the brief's four, and where each of its 14 cases is proved)

| Brief case | Test | Scenario row |
| --- | --- | --- |
| 1 ranged GET → 206, Content-Range, exact bytes | `test/server/forward-range.test.ts` MP1; in the browser, `test/csp/map-module.spec.ts` MP15 | MP1, MP15 |
| 2 Content-Length, Accept-Ranges as the Conduit sent them | `forward-range.test.ts` MP2 | MP2 |
| 3 416 and its Content-Range passed through | `forward-range.test.ts` MP3 (asserts that the Conduit was asked) | MP3 |
| 4 no Range → 200 whole | `forward-range.test.ts` MP4 | MP4 |
| (also) malformed Range passed as given; the Conduit's 404s; GET alone; no session | `forward-range.test.ts` MP5 to MP8 | MP5 to MP8 |
| 5 listed font's range from the mount | `test/server/glyphs.test.ts` MP9 | MP9 |
| 6 unlisted, `..`, bad range → 404 before any file | `glyphs.test.ts` MP10 (24 refused paths; a file waits at every traversal target and under an installed but unlisted font); MP11 (a link out) | MP10, MP11 |
| (also) the route's list is `fonts.json`'s; the setting's rule | `glyphs.test.ts` MP12 to MP14 | MP12, MP13 |
| 7 module ready, basemap drawn, label drawn | `map-module.spec.ts` MP15: pixels of water, land cover and the label's colour; `queryRenderedFeatures` on the label layer | MP15 |
| 8 worker same-origin, `.js`, `worker-src 'self'` | `map-module.spec.ts` MP16 and MP19; `bundleRules.test.ts` (the worker is MapLibre's file byte for byte) | MP16, MP19 |
| 9 no `securitypolicyviolation` | `map-module.spec.ts` MP17 (document and worker records, and the console) | MP17 |
| 10 nothing from another origin | `map-module.spec.ts` MP18 and the verdict in MP15 | MP18 |
| 11 maplibre-gl only in the map bundle; none in a page bundle or `glass-shared`; no React | `test/server/bundleRules.test.ts`, its new describe "the map module's bundle alone may carry MapLibre" (4 cases); `glass-shared` is held by `version_isolation_check.mjs` (I13) and React by `no_react_check.mjs` (I1), both run | MP19 |
| 12 I20 | existing `test_same_drawing_versions.py::test_a_difference_with_an_empty_window_fails` (a `maplibre-gl` 6.5 pin in `apps/pages`); run | MP19 |
| 13 font list | `test_fonts_list.py`: `test_map_styles_name_only_the_listed_glyphs_and_serve_them_themselves`, `test_the_map_glyph_rules_are_red_for_each_planted_fault` (5), `test_a_map_glyph_face_in_a_pages_stylesheet_is_red`, `test_the_map_glyph_entry_is_red_for_each_planted_fault` (4), `test_the_fetch_script_installing_an_unlisted_font_is_red` | MP12 |
| 14 mount in every shape, read-only, nowhere writable | `tests/harness/test_pages_setting.py`: `test_on_mounts_the_glyph_folder_read_only_and_nothing_writable` (small and cluster, both brands) and `test_the_glyph_check_is_red_for_the_mount_written_read_write_or_taken_out` (8) | MP14 |

The fixture Conduit models the real route's refusals (rule 15's second example): `test/support/rangedConduit.ts` follows
Starlette 1.9.0's `FileResponse`, read from the installed package. It gives a 416 with `Content-Range: bytes */<size>` and an
empty body, a 400 in Starlette's own words for a malformed range, a 404 for an unknown provider and the "basemap not built"
404, a 401 for no bearer or an unknown one, and a 400 for more than one range (multipart is not modelled, and it says so).

## Red, then green

**Red on main, before the code** (each output is logged in `~/osprey-d246/gg5/`):

- `forward-range.test.ts`: 4 failed, 4 passed. MP1 failed with `expected undefined to be 'bytes=0-126'` (no `Range` reached
  the Conduit), MP2 with `expected 200 to be 206`, and MP3 and MP5 with no `Range` upstream either. MP4 and MP6 to MP8 hold
  today's behaviour and passed.
- `glyphs.test.ts`: 3 failed, 3 passed. MP9 failed with `expected 404 to be 200`, MP12 with
  `expected [] to deeply equal [ 'Noto Sans Regular' ]`, and MP14 with `expected undefined to be '/srv/glyphs'`. MP10, MP11
  and MP13 are refusals that today's asset route already gives.
- `test_pages_setting.py -k glyph`: 13 failed (no `OSPREY_PAGES_GLYPHS_DIR` and no mount, in each shape and brand).
- `map-module.spec.ts`, with `DRAWING_MODULES` as main has it: the first case failed in `beforeAll`
  (`map is not a drawing module`), and the rest did not run.
- `test_fonts_list.py`'s map rules, with the scanner's new rules taken out and the cases unchanged: 6 failed.
- `bundleRules.test.ts`'s old `DRAWING_MODULES` equality failed once `map` was added, so it was updated to name both modules.

**Green:** see "The part's full checks" below.

**Planted faults (rule 15), each in the shape the code writes, each named red** (`~/osprey-d246/gg5/b1-plants.log`):

| Plant | Red |
| --- | --- |
| The forwarder's own length: `Content-Length` not copied back, so the answer is re-chunked | MP2 |
| The forwarder answering 416 itself | MP3 (and MP2's end-of-file case) |
| `Range: bytes=0-` added when none was sent | MP4 |
| No `Range` carried, in the browser | MP15, MP16: "an archive read that was not ranged: 200 bytes=0-16383", state `error`, nothing drawn |
| The glyph route reading nginx's `/usr/share/nginx/fonts` in place of the setting's folder | MP9 |
| The path joined from the request's own words before the check | MP10 |
| A link out of the folder followed | MP11 |
| The glyph mount written read-write, and taken out, in `compose_services`' stanza (small and cluster, both brands) | `test_the_glyph_check_is_red_…` (8 cases) |
| An unlisted fontstack in `style.ts`'s `text-font` (alone, and beside the listed one); a `glyphs` template on another origin; a protocol-relative one; Noto Sans Regular as an `@font-face` (workspace, pages); the entry at 400 and 700, from `@fontsource/noto-sans`, under Apache-2.0; a second `map-glyphs` face; the fetch script installing "Open Sans Bold" | each its own case, exactly one violation named |
| Case 7: readiness on an event that never fires (`styleimagemissing` for `idle`) | MP15, MP16: `the map's state is "loading", not ready` |
| Case 8: the module's same-origin guard taken out, the page giving the other origin's worker | MP19 failed. In the run's own record, MapLibre wrapped the other origin's worker in a `blob:`, and the policy refused it: `worker-src refused blob`, `Creating a worker from 'blob:…' violates … "worker-src 'self'"`, state `error`. So `worker-src 'self'` holds even without the module's guard. |
| Case 9: `container.setAttribute("style", …)` in the module | MP15 to MP17: `style-src-attr refused inline in the document` |
| Case 10: `sigmaMaplibreLayer.ts`'s default `https://demotiles.maplibre.org/style.json` copied into the module | MP15 to MP17: `connect-src refused https://demotiles.maplibre.org/style.json`, and nothing drawn. MP18 alone stayed green, because the policy stopped the request before it left the browser. The verdict names it. |
| Case 11: a page module importing `modules/map/index.ts`; the map module importing `sigma` | `bundleRules.test.ts` (both refused in words) |
| Case 12 | the existing I20 plant (`maplibre-gl` 6.5 in `apps/pages`), run |

## The part's full checks

Run on resume, through `d246_ns.sh` at nice 19 (`~/osprey-d246/gg5/b1-full2.log`):

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 60 files, 1256 tests passed |
| `npm run lint`, `npm run typecheck` | exit 0 |
| `no_react_check.mjs` (I1) | PASS (320 packages, 295 source files, 112 modules) |
| `version_isolation_check.mjs` (I13) | PASS: `apps/pages maplibre-gl@6.19.0 sigma@4.0.6`; `packages/glass-shared (no drawing library)` |
| `same_drawing_versions_check.mjs` (I20) | PASS |
| `map-module.spec.ts`, Chromium | 5 passed |
| workspace `fonts.test.ts` | 2 passed |
| pytest: fonts list, route pins, page lists, FUNCTIONS.yaml, I1, foundation, design gates, I13, I20, UI words, no client, pages setting, render, map settings render, cloud render, licence check, no GDS Transport in the Default build, theme rules | **1 failed**, 1559 passed. Fixed, see below. |
| `ruff check .` (Core) | **3 errors**, fixed, see below |

**Two faults that the full run found, both this part's own, both fixed in `ffffeeaf4`:**

1. `test_version_isolation_check.py::test_the_real_tree_bundles_the_budget_pages_sigma_at_its_exact_pin` asserted the
   exact line `apps/pages sigma@4.0.6`. With the map module that line is now `apps/pages maplibre-gl@6.19.0 sigma@4.0.6`,
   which is right, since the map module is meant to carry MapLibre. The assertion now names both, and it also holds the
   `maplibre-gl` pin at `6.19.0`. It is green again: `test_version_isolation_check.py` and `test_pages_setting.py` pass,
   616 tests.
2. `harness/pages_service.py` had three comment lines over ruff's 100-character limit. They are wrapped, and
   `ruff check .` passes.

`ruff check ../OspreyFlow_Build` is not a gate. It reports 22,617 errors, all in files this part did not touch
(`marketing_site/`, `process/lanes/admin/…`), so it is left out.

## My review, as the line's verifier would read it

- **An acceptance point with no test:** none of the 14 is without one. Case 11's `glass-shared` half and case 12 rest on
  existing gates (`version_isolation_check.mjs`, `test_same_drawing_versions.py`). This part ran them and added nothing to
  them.
- **A test that proves a stand-in and not the real call site:** the forwarder and the glyph route are exercised through
  `main()` and `createApp()`, the real service. The browser spec uses `createApp`, the real `buildDrawingModule("map")` output
  and the real glyph route. The stand-ins are the Conduit (modelled on Starlette's code, refusals included), the identity
  provider and the glyph bytes, all synthetic. **Gap, not fixed:** the forwarder has never been run against a real Conduit's
  `FileResponse` in this part; the fixture is read from Starlette 1.9.0's source, not measured against it. That is owed to a
  live stack, which this session may not use.
- **A read with no access-control case:** the ranged read is the forwarder's. No session means 401 and no connection to the
  Conduit (MP8); the Conduit authorises the rest, as for every `/v1` path. **The glyph route is served with no session,** on
  purpose: it serves the same font bytes to everyone, as `/assets/pages/*` serves the stylesheet, and the workspace's nginx
  serves the same files at `/fonts/` with no session too. The brief does not say either way, and I judged this not to be the
  owner's kind (no case data, no permission widened). MP9 states it; say if it should be behind the session.
- **A refused read that is not the 404 page byte for byte:** every glyph refusal is compared, bytes, type and cache header,
  with the asset route's own 404 (MP10, MP11, MP13). There is no page in this part, so the page 404 does not arise.
- **Citations that have moved** (re-read at `ab261230e`):
  - `services/api/app.py`: the local-source route is now :9648-9685 (brief: :9561-9598). The tiles route is now :9575-9646
    (brief: :9488-9558). "basemap not built" is now :9678-9683 (brief: :9591-9596).
  - `apps/pages/scripts/assets.mjs`: `ALLOWED_DRAWING` was :38 on main (brief: :31) and is :40 after this part. The scoped-package rule
    was :184 on main (brief: :182).
  - `spec/02`: the local-source text is in **§3.5 Geospatial analysis**, not §3.4 as the brief says (§3.4 is Temporal
    analysis). The page service's half went into §3.5, beside the text it completes.
  - `spec/06`: decision 9's map condition is now at :41104-41105.
  - The rest hold as the brief gives them: `forward.ts` :89, :97-101, :107-112, :345-357 and :383-386 (before this part's
    lines were added), `headers.ts` :40, `style.ts` :106 and :164, `fetch_basemap_glyphs.py` :32 and :70-84, `render.py`
    :1151-1161, `pages_service.py` :58, :86 and :114, and `spec/08` TS at :849.
- **A new folder-walking test with no scan_map.tsv row:** no new test walks a folder. The glyph, forward-range, bundle and
  browser tests touch only their own temporary folders. `test_fonts_list.py` keeps its walk. It now also reads one named
  file, `OspreyFlow_Core/scripts/fetch_basemap_glyphs.py`, so a change to that file should run it. **The row is proposed
  below, not written:** the line's guard refuses any command that names `scripts/slice_line/`, even to copy it.
- **A fixed port:** none. Every server listens on port 0. `/srv/glyphs` is a container path, not a port.
- **The scenario's place in spec/08:** Scenario MP sits after TS (:849) and before CS, as the brief says. GG5b2's rows follow
  it.
- **Faults found in review and fixed:**
  1. The browser spec first read `req.url` after Express had rewritten it under the glyph mount, so a glyph read was
     recorded as `/Noto%20Sans%20Regular/0-255.pbf`. The server now records the path before the app sees it.
  2. A doc comment in the fixture Conduit held `*/` and closed itself early.
  3. A check on the worker's text for `import`/`export` was too strict (MapLibre's worker has a dynamic `import(` and an
     `export{… as default}`), so it was taken out. Whether the worker asks anything of another origin is the browser run's to
     say (MP17, MP18), not a reading of its text.

## Deviations from the brief, each with its reason

1. **The proof page is not GG5a's `test/csp/page/map-page.ts`.** Step 4 says the fixture page in `test/csp/page/` uses the
   module. That page is bundled by GG5a's own esbuild call and served by GG5a's `mapServer.ts`, which has no forwarder and no
   glyph route. Changing it would have changed GG5a's 671-line spec. Instead the new `test/csp/mapModuleServer.ts` serves a test
   page from **the real service** (`createApp`, added with `extraRoutes`, never registered as a page). The page loads the module
   `buildDrawingModule("map")` really writes, through the real forwarder and the real glyph route. GG5a's page and spec are
   unchanged. If the owner wanted GG5a's page itself moved onto the module, that remains to do.
2. **`apps/workspace/src/design/fonts.test.ts` is touched** (a one-line filter), although `apps/workspace` is out of scope.
   Adding the `fonts.json` entry, which step 5 orders now that the amendment is applied, makes that test fail. Its loop asserts
   that `tokens.css` names every listed family, and item 6 of the amendment says this check "leaves the `map-glyphs` role out"
   and names `fonts.test.ts` among its tests. No workspace product code changed.
3. **`OspreyFlow_Build/tools/licence_register.py` is touched:** with the entry, the register saw two "Noto Sans Regular"s, one
   unpinned, and 9 licence tests failed. Map glyphs are now read from the fetch script alone, which pins the release and its
   SHA-256 (F4).
4. **WebKit was not run** (see the top).

## Gaps in a test (listed, not built)

- WebKit: `map-module.spec.ts` was run in Chromium only.
- A worker's violations are recorded only once the worker is running (`worker.evaluate`), not from its first line. GG5a's spec
  covers that case with a recorder ahead of MapLibre's bytes; this spec serves the build's worker unchanged.
- No run against a real Conduit and a real `FileResponse` (no stack in this session).
- `data-map-state="error"` is set on any map error before the first idle. A deployment whose glyph folder is empty would
  report `error` while drawing unlabelled. That is GG5b2's page's concern (the workspace leaves the label layer out instead;
  `style.ts`'s `glyphsServed`), and it is noted for GG5b2.
- The module ships no MapLibre stylesheet (`maplibre-gl.css`). The canvas draws without it, but GG5b2's page will need its own
  rules for controls, if it has any.

## What was not done

- GG5b2 onwards, each with its own report. All five are stopped: GG5b2 needs GG2b and GG2d, and neither is on
  `origin/main` or on this branch. GG5c, GG5d, GG5e1 and GG5e2 each need GG5b2, directly or through another part.
- GG5a's `ci-wiring.patch` is still not applied. `map-module.spec.ts` runs under the same `test:csp` script that patch
  wires, so it needs no CI change of its own.

## Questions

None of the owner's kind. One note for the owner's reading, not a stop: the glyph route answers with no session (see the
review).

## For the owner: the proposed scan_map.tsv change (not applied; the line's guard keeps the file to the owner's hand)

In the row for `tests/glass_trees/test_fonts_list.py`:
- append `,OspreyFlow_Core/scripts/fetch_basemap_glyphs.py` to its prefixes;
- append to its note: `; and (GG5b1) reads the one named file scripts/fetch_basemap_glyphs.py, for the fonts it installs
  against the list's map-glyphs entry`.

No change to `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md` or `ADR_RESERVATIONS.md` is needed
for this part.

## Round 1 on the Mac (29 November 2026): the WebKit half, now paid

`away/GG5b1` was merged into `lane/slice-GG5b1`. Main was already in the branch. One conflict, in `spec/08`: both sides kept,
Scenario MP straight after TS and then main's new Scenario AC, so MP is still after TS and before CS. The `fonts.json` entry
stands on ADR-152 Amendment 2 item 6, which is on main.

**First WebKit run:** Chromium passed 5 of 5; WebKit failed 5 of 5. Both causes were in the test run, and no product code
changed.

1. **A redirect loop at sign-in.** The service's session cookie is `Secure`. Playwright's WebKit keeps no `Secure` cookie from
   `http://127.0.0.1` (probed: it held no cookie after the sign-in answer, where Chromium held it). The test server
   (`mapModuleServer.ts`, `keepCookiesOverLoopback`) now takes `Secure` off on its own loopback, so the browser still holds and
   sends the cookie itself. The service's cookie attributes stay proved by `test/server/session.test.ts`.
2. **MP16 and MP17 expected exactly one worker.** WebKit started 3. MapLibre's `util/worker_pool.ts` starts one worker, except
   on Safari's engine, where it starts half the cores, from one to three. The two cases now hold: exactly one in Chromium and one
   to three in WebKit; every one the build's own file on the page's origin; every request for it a 200 as `text/javascript`; and
   every worker's violation record read. The module sets no worker count.

**Then 10 of 10 passed, Chromium and WebKit.** Planted in WebKit alone, each red for its own reason, and the file restored from
the saved bytes:

| Plant | Red in WebKit |
| --- | --- |
| No `Range` carried by the forwarder | MP15, MP16: state `error` |
| Readiness on `styleimagemissing` in place of `idle` | MP15, MP16: state `loading` |
| The module's worker origin guard taken out | MP19 |
| A `style` attribute set by the module | MP15 to MP17: `style-src-attr refused inline` |
| A request to `demotiles.maplibre.org` from the module | MP15 to MP17: `connect-src refused` |

**For the 0.7.1 backlog** (none stops 0.7.0 installing or the part doing its job):

- The forwarder's ranged read has not been run against a real Conduit's `FileResponse`.
- A worker's violations are recorded only from when it is running, not from its first line.
- ~~The module reports `data-map-state="error"` where the glyph folder is empty (GG5b2's page to handle).~~ **Wrong: never
  measured, and round 2 measured the opposite** (below). This row is withdrawn.
- The proposed `scan_map.tsv` change above (`test_fonts_list.py` also reads `scripts/fetch_basemap_glyphs.py`).
- GG5a's `ci-wiring.patch` is still not applied, so CI does not run `map-module.spec.ts`.
- Whether the glyph route should need a session (it needs none, as the stylesheet needs none).

## Round 2 on the Mac (29 November 2026): the verifier's two findings

**Finding 1: no test ran the glyph route as the image runs it.** Confirmed. `test/server/buildLayout.test.ts`, which runs the
real `build.mjs`, gains three cases (MP20):

- the built route's list is `["Noto Sans Regular"]`, and the built `createApp`, given a glyph folder, serves the range's bytes;
- built by the real `build.mjs` with its `fonts.json` copy taken out, a service given a glyph folder refuses to start in words
  (one given no folder starts);
- a list naming no `map-glyphs` font, or no list at all, is refused in words.

The last two were red before the fix (`c4bb8af0`: "promise resolved … instead of rejecting"; "expected [Function] to throw").
The fix (`ec16aef1`) is the verifier's own suggestion: `mapGlyphFontstacks` throws and no longer returns an empty list.

| Plant, after the fix | MP20 |
| --- | --- |
| `build.mjs`'s `fonts.json` copy deleted | red: "no font list (fonts.json) was found beside the service" |
| The built path wrong (`../../fonts.json`) | red, the same words |

(With the copy deleted before the fix, it was red as `expected [] to deeply equal [ 'Noto Sans Regular' ]`.)

**Finding 2: "an empty folder is fine" was unproven.** Measured on the real module and service, in Chromium and WebKit, with the
glyph folder empty and a label layer on the basemap's own vector source, as `style.ts` has its place labels. **The suspected
failure does not happen on MapLibre 6.19.0, and the old comment was still wrong.** Every glyph is a 404; MapLibre raises no
`error` event, warns "Unable to load glyph range … Rendering codepoint … locally instead", and draws the letters in a font on
the browser's machine (`src/render/glyph_manager.ts`, `_downloadAndCacheRangePromise`). The map reaches `ready` with the
basemap and both label layers drawn. So the comment's "no label is drawn" was false. My round 1 note that the module would
report `error` was false too. No probe is needed for the map to draw, and the module's behaviour is unchanged. The new case is
MP21, `test/csp/map-module-empty-glyphs.spec.ts`. The comment in `render.py`, the module's header and `spec/02` §3.5 now say
what was measured.

| Plant | MP21, in both browsers |
| --- | --- |
| MapLibre's local fallback taken out of the `dist/maplibre-gl.mjs` the build bundles (restored, same SHA-256) | red: `water: 0 pixels`, `label: 0 pixels` (the tile fails while the state still says `ready`) |
| The glyph route never answering a range that is not there | red: state `loading` |
| A `style` attribute set by the module | red: `style-src-attr refused inline` |
| The "empty" folder holding the range | red: status 200 where 404 is expected |

**For GG5b2, and the owner's reading (not a stop):** with no glyphs installed, labels show in the browser's local font, not
Noto Sans. Nothing is fetched from another origin. GG5b2's page may leave the labels as they are.

**For the 0.7.1 backlog:** CI does not run `map-module-empty-glyphs.spec.ts` either (GG5a's `ci-wiring.patch`, the row above).

**The first check run at the end of this round was red for two causes that are not this part's.**

1. **The page tests (174 failed, 41 errors):** `listen`/`connect EADDRNOTAVAIL` on `127.0.0.1`, and 5-second timeouts. My own
   background run of the checks overlapped the line's run of the same checks, while other lanes' tests were also running.
   Run alone straight after: 67 files, 1381 tests passed, with no `EADDRNOTAVAIL`. That the overlap and the load caused it is an
   inference: the ports were not counted while it was red.
2. **`test_upgrade_stamp.py` (4 failed), in the line's scan run:** the run crossed midnight UTC. The test sets `TODAY` once, when
   the file is loaded (line 57), and the commands under test read the date when they run. Run alone after midnight: 24 passed.

**For the 0.7.1 backlog:** `test_upgrade_stamp.py` fails any run that crosses midnight UTC.

## Catch-up, 29 November 2026

Level with `origin/main` at `7a256e323` (merge of slice CO3m), on branch `catchup/map`, with the tip `away/GG5e2` (`30ac24ddf`) and the
finished GRAPH1 review `catchup/graph` (`4f9e3c677`, the graph spine this tip carries) merged in. Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, with no container and no lease. The unit's report is `MAP1_UNIT_REPORT.md`.

- `npm test --workspace apps/pages`: 1,429 of 1,434. The 5 reds are not this part's: the two traversal probes (`foundation.test.ts`,
  `assetsTraversal.test.ts`), which fail the same way on a bare main in the namespace, and the 5 s timeouts under load in GV3, GV19
  and CS61. GV3 and GV19 passed with a 30 s timeout (28 of 28, `site-plans.test.ts` alongside).
- `npm test --workspace packages/glass-shared`: 525 passed. `test:govuk` (the case map, the saved view, both keyboard specs, the
  site plans): 42 passed. `test:csp map-module.spec.ts`: passed (Chromium). Typecheck and lint: clean.
- `OspreyFlow_Build/tests/glass_trees` with `test_sites_routes.py` and `test_pages_setting.py`: 2,521 passed, 24 skipped, 6 failed. The 6 are GRAPH1's own, carried in with the spine: the five glass-shared manifest guards that wait on Q-GRAPH1-4, and `test_no_sigma_page_merges_in_the_window.py`, which waits on WS4b. None is this part's.
- Fixed in this part: nothing. Its acceptance (`forward-range.test.ts`, `glyphs.test.ts`, `map-module.spec.ts`, `test_fonts_list.py`) is green.
