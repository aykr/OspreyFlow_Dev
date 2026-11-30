# GG2f1b away report: Add to the case's graph on a GOV.UK search hit (29 November 2026, away build on the owner's word)

Branch `away/GG2f1b`, made from `away/GG4e2` at `6d747d4e7`, which holds base-GG3a (the search page) and the graph spine with GG2f1a's
`capSentence` (through `away/GG3i`). No other merge was made. Nothing was pushed, rebased or merged into `main`. Tests ran through
`REPO=/home/ospreyflow_build/away-extras2 bash ~/osprey-d246/d246_ns.sh` (`nice -n 19`) from `OspreyFlow_Core`. Synthetic data only.

Not edited: `Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml`, `data/`, and **no Conduit code** (the
route's docstring is left as it is). **No diff for the owner.** No container was started or stopped.

**It merges only after WS4b:** its 303 and its scripts-on case land on GG2e1's live page, which draws with Sigma.

**State: built and green.** GG2f1's questions 2 and 3 are the owner's standing (a) (D274), stated as rulings in the brief.

## What was built

- **On each hit of the search page**, for a reader at Editor or above on the case: a plain `POST` form, *Add to the case's graph*
  (its accessible name "Add ‹the hit's name› to the case's graph"), in the hit's row header, with `_csrf` and the hit's own node (the
  record the row is named by, `node_ids[0]`) in hidden fields, posting to the search's own address. The level is read once after a search
  that has hits (`GET /v1/investigations`, the case list, as GR1a reads it); a level that cannot be read offers no form.
- **Its server half** (`server/graphSeed.ts`, dispatched from the search page module, which now answers `GET` and `POST`): one
  `POST …/working-set/add-by-ids` whose body is built here as **exactly** `{"node_ids": [<node>], "link_ids": []}`; `303` to
  `/cases/graph?case=…`. `not_shown` above 0: `303` back to the search, "It could not be added." said once (a session flash, as GG4d's
  boards). The route's 403: "You need the Editor level on this case to change its graph." (or, for the right, "You need the right to
  investigate to change the case's graph."). Its 404: the page of a path nothing serves. The cap's 409: a page of its own,
  `capSentence`'s "Too many for the canvas: … against a limit of …", "Nothing has been added.", *Save a smaller view…* (the case
  page's saved views) and *Cancel* (back to the search); no expansion choice. Another 409: "It could not be added just now. Try again."
  A post with any other field, or an empty or dotted node: the 404 page, and nothing asked.
- **`spec/03` §3.2** names "a page's *Add to the case's graph*" beside Ask & Chat's (rule 11; words only).
- **The search fixture** (`searchConduit.ts`) answers the case list and the add-by-ids route as the real routes do: 405, 401,
  `require_right` (403), the case's gate (404), the Editor level (403), the body (a plain model: an unknown key dropped; `node_ids` not
  a list, 422), then each id read for the reader, those they may not see counted in `not_shown`, never named.

## Red, then green

| What | Red | Green |
| --- | --- | --- |
| `test_govuk_live_graph_scenario.py` (GW126 to GW136), `test_govuk_search_scenario.py` (SP18) | `b64fc54cd`: `27 failed, 59 passed` (the two files together) | `86 passed` |
| `test/govuk/graph-seed.test.ts` (new) | `1ab100656`: `9 failed, 2 passed` (no form, no POST) | `11 passed` |
| `search.test.ts` SP18; `live-graph-expand.spec.ts` SD1; `keyboard/search.spec.ts` GS1 | with the above | `38 passed`; `18 passed`; the search walks `4 passed` |

| Brief # | Test | The plant that shows it red |
| --- | --- | --- |
| 1 | GW126 | `_csrf` in the add's body; the add sent twice (GW136) |
| 2 | GW127, SD1 | the server's answer holds nothing of the delta; on the live page the node arrives once from the stream frame, no write made |
| 3 | GW128 | the words checked for "hidden", "not found", an id or a count |
| 4 | GW129 | a form planted on a Viewer's page is found (GW136); the route's 403 said |
| 5 | GW130 | the 404 page byte for byte; one call; a post with no token refused by the page service, no call |
| 6 | GW131 | no second search made |
| 7 | GW132 | the expansion's choices absent; the two links exact |
| 8 | GW133 | another 409 not read as the cap |
| 9 | GW134 | no node id outside the hidden fields |
| 10 | GW135 | the fixture: 401, 403 (right and level), 404, 422, an unknown key dropped |
| 11 | GS1 | the button reached by Tab after its row's search controls, Enter adds and opens `/cases/graph` |

**Access control (rule 4), the write:** GW129 (a Viewer, and no right), GW130 (the case's three refusals and no token).

## Files touched

- New: `server/graphSeed.ts`, `tree-govuk/graph-seed.njk`, `test/govuk/graph-seed.test.ts`.
- Edited: `server/search.ts` (the level read, the form's address, the POST), `server/views/searchWords.ts` (a row's `node`, the view's
  `add`), `tree-govuk/search.njk` (the form in each row header, the flash); `test/govuk/searchConduit.ts`, `searchServer.ts`,
  `search.test.ts` (SP18; SP's readers set the add forms aside and filter the level read from their call lists, since
  `graph-seed.test.ts` holds both; SP8's content-type check is the search's alone; SP16's methods), `keyboard/search.spec.ts` (GS1),
  `live-graph-expand.spec.ts` (SD1); `spec/03_CONDUIT_MIDDLEWARE.md` (one sentence); the two scenario tests.

**Shared lists added to:** `spec/08` (GW126 to GW136 after GW125; SP18 after SP17); `FUNCTIONS.yaml` (the `working-set` and `search`
rows' ids). No new page path, so `pageList.ts` and `routes.yaml` are unchanged: the post is the search page's own.

## Built to (a), for the owner to confirm

1. **The post is the search page's own** (`POST /cases/search?…`), not a page of its own: a new page would need a row of its own (one id
   is one page), and the brief's "the post's path" in `pageList.ts` would have been that. The handler is still its own file.
2. **The hit's node is the record its row is named by** (`node_ids[0]`): "the hit's id alone". A result standing for several records
   adds the one it is named by.
3. **A level that cannot be read offers no form**, and the results are drawn whole; nothing is said of it.
4. **The flash** is GG4d's pattern (the session, said once), keyed by the search's own address.

## Found in the base (not this part's)

- **The search scenario against the spine:** `test_govuk_search_scenario.py` read the canvas's default label from the workspace's
  `labelChoices.ts`, which GG2d moved to `glass-shared/src/canvas/defaultLabel.ts`; SP1's and SP11's citations had gone stale with it.
  Both now read and cite the shared file (`namedLabel`'s chain).
- **GG2f1a's expand spec against GG3i:** GW27 and GW36 counted every POST, and GG3i's playback makes one first-seen read (a POST) at load,
  so both failed on the merged spine. The spec's write lists now leave that read out.
- GG4g's (the spine's citations) still stands.

## The fuller run

| Run | Result |
| --- | --- |
| `apps/pages` vitest, the whole suite | `1552 passed`, 7 failed: the two traversal probes (the sandbox's, as on `main`); CS61, GV3, GV19 and SP17's census at the 5 s limit under load; SP9's closed-address case ("expected 401 to be 502": the free port was taken again before the read, the machine's race) |
| Every GOV.UK walk, `live-graph-expand.spec.ts` and `board-drag.spec.ts` | `188 passed`, 2 failed (GW27 and GW36, the base's, then fixed: `18 passed`) |
| `npm run typecheck` | clean |

## What I could not check

- A real Conduit, Valkey and stream: the scripts-on case (SD1) is the stream frame the route publishes, sent by the live fixture; that the
  route publishes exactly that frame is the route's (`publish_delta`), read from its code, not run.
- Firefox and WebKit: Chromium only.

## Catch-up, 29 November 2026

Done on 30 November 2026 by EXT1's away review, on branch `catchup/extras`, **level with `origin/main` at `d0027a2a4`** (merge of slice
GRAPH1b), with `catchup/map` (`ebc8ffd7a`) and every EXT1 tip merged in: `away/GG4g` `5be313b6e`, `away/GG4g2` `7def3477c`,
`away/GG4e2` `6d747d4e7`, `away/GG2f1b` `723525cca`, `away/PL8c` `34fc19a34`, `away/GG5f` `7717b4332`. Every test ran through
`~/osprey-d246/d246_ns.sh` at nice 19, with no container and no lease, after `npm ci` from the merged lockfile. The unit's report is
`EXT1_UNIT_REPORT.md`.

- `npm run typecheck` and `eslint apps/pages packages/glass-shared`: clean.
- `npm test --workspace apps/pages`: 1,725 of 1,729. The 4 reds are not any part's: the two traversal probes (`foundation.test.ts`,
  `assetsTraversal.test.ts`, red on a bare main in the namespace) and the 5 s timeouts under load in CS61 and GV19 (each green before).
- The parts' GOV.UK browser specs (`keyboard/explore`, `scripts-off/explore`, `keyboard/cases`, `keyboard/live-graph`, `keyboard/board-module`,
  `keyboard/boards`, `scripts-off/boards`, `keyboard/live-frame`, `keyboard/search`, `live-graph-expand`, `case-map-graph`, `case-map`,
  `keyboard/case-map`, `site-plans`): 156 passed. The Default keyboard runner (`panel-frames.spec.ts`): 81 passed. `test/csp`
  `map-module.spec.ts` and `map-module-empty-glyphs.spec.ts`, Chromium: 6 passed.
- `OspreyFlow_Build/tests/glass_trees` (`-n 4 --dist loadgroup`): 2,168 passed, 24 skipped, 0 failed. The Sigma window gate is green
  now that WS4b is on main.
- Fixed for this part: `spec/08` SP1 and SP11 and the search scenario's label checks keep main's wording (`namedLabel`, as `defaultLabel.ts` is now). The live working-set row takes GW126 to GW136 and keeps GW13 retired.
