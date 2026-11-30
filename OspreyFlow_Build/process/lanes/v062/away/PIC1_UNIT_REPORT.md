# PIC1 · unit report: GG2h1 and GG2h3

Reviewed 30 November 2026 by an away review session on the server, working alone, on the owner's word of 30 November 2026, in
`~/away-rv-pics` on branch `catchup/pics`. Nothing was pushed, rebased or merged to main. No container was started except those the test
wrapper starts. Synthetic data only.

**Level with:** `origin/main` at `06ed4e316` ("merge: slice GRAPH2"). The branch was made from `dfd946fe4`. Main then moved to
`06ed4e316`, and it was merged in as `31e751287`. A last `git fetch` before this report found nothing newer.

**Base and merge order:**

1. `catchup/graph2` (`407ecbca2`, GRAPH2, the reviewed unit that holds GG2h2).
2. `away/GG2h3` (`613db31cd`), the tip. It already holds `catchup/graph2` and `away/GG4i3`.
3. `catchup/ask` (`1a52d9b7e`, ASK2). **GG2h3 needs it.** GG2h3 was built with `away/GG4i3` merged in, and `catchup/ask` is the reviewed
   unit that holds GG4i3. It was merged after GG2h3 rather than before, because GG2h3's own merge had already settled the
   graph2-against-GG4i3 conflicts. The tree is the same either way.
4. `away/GG2h1r` (`bb7f8cf54`). **It was not an ancestor of GG2h3**: its last three commits came after GG2h3 was cut. It merged cleanly.

`git merge-base --is-ancestor` confirms that every tip is in.

## The parts, in order

| # | Part | Tip | What it is | Needs |
| --- | --- | --- | --- | --- |
| 1 | GG2h1 | `bb7f8cf54` (`away/GG2h1r`) | An item's own picture (*Set picture…*, the panel's Picture part, one form upload through the forwarder), drawn inside its node with `@sigma/node-image`, and the *Icons* menu (a type's icon, kept in this browser) | GRAPH2 (GG2h2) |
| 2 | GG2h3 | `613db31cd` (`away/GG2h3`) | A person's own same-as decisions on the live graph (*Confirm as the same*, split), and the scripts-off form on a saved view | GG2h1, GRAPH2, ASK2 (GG4i3) |

There are two parts, so no split is needed.

## Acceptance commands (the union)

All are run from `OspreyFlow_Core`, with `REPO=<worktree> nice -n 19 bash ~/osprey-d246/d246_ns.sh …`:

- `npm run typecheck`, `npm run build --workspace apps/pages`, and `npx eslint apps/pages packages/glass-shared`.
- `npm test --workspace packages/glass-shared`.
- `npm test --workspace apps/pages`. This covers vitest, including `live-pictures.test.ts`, `view-resolution.test.ts` and
  `board-picture.test.ts`.
- `npm run test:govuk --workspace apps/pages`. This is the whole GOV.UK browser suite, including `live-pictures.spec.ts`,
  `live-resolution.spec.ts`, `live-explain.spec.ts` and `keyboard/live-graph.spec.ts`. Then `npm run test:csp`, and
  `npx playwright test --config keyboard/playwright.config.ts` from `apps/pages`.
- `.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees`. This includes
  `test_govuk_manual_resolution_routes.py`, `test_same_drawing_versions.py` and `test_version_isolation_check.py`.
  Run it with no `apps/pages/dist/` left over from a build (see below).

## Results on the merged tree

The first runs below were on the tree level with `dfd946fe4`. After `06ed4e316` was merged in, these were run again: typecheck, the
page-service vitest, all of `glass_trees`, the GOV.UK specs of this unit (`live-explain`, `live-pictures`, `live-resolution` and
`keyboard/live-graph`), and the page keyboard suite. The results were:

- typecheck passed;
- vitest 1,716 passed and 3 failed: SP17 timed out under load and gave 26 of 26 alone, and the other two are the two d246 probes;
- `glass_trees` 2,287 passed and 7 failed, all in `test_page_registry_owners.py` (fix 2 below; then 15 passed);
- the four GOV.UK specs 108 passed;
- the page keyboard suite 81 passed.

The first runs:

- **Typecheck, build and lint:** passed.
- **glass-shared vitest:** 618 passed.
- **Page-service vitest:** 1,717 passed, 4 failed. All four are environmental, known, and not from this unit:
  - GV3 and GV19 hit the 5 s timeout under load. GRAPH1, GRAPH2 and GG2h1 each recorded the same, and each passed alone.
  - The two asset traversal probes are red only inside d246.
- **glass_trees:** 2,280 passed, 1 failed, 24 skipped. The failure was `test_fonts_list.py`. It read the `apps/pages/dist/fonts.json`
  that this session's own `npm run build` had just written, which is gitignored. With `dist/` moved aside, the file gave 75 passed.
  The doc-citation failures that GG2h1 and GG2h3 reported are green here.
- **The GOV.UK browser suite (`test:govuk`):** 368 passed, 1 failed. The failure was RS13, which is fixed below. After the fix,
  `live-explain.spec.ts` gave 11 passed.
- **`test:csp`:** Chromium 47 passed. WebKit 47 failed at `browserType.launch`, because WebKit cannot start on this server.
- **Page keyboard suite (`keyboard/playwright.config.ts`):** 81 passed.
- **Not run:** Firefox (it is not installed here) and `test:perf`. Perf timings need the Mac under a lease (rule 14).

## Fixed

1. **`6f05469d3` RS13, a bad merge between ASK2 and GRAPH2.** RS13 is GG4i3's case in `live-explain.spec.ts`. It said the whole page body
   must not contain "try again". GG2f3's *Save a smaller view* section sits on the live page. It is hidden, but it holds a "Try again"
   choice, and Playwright's `toContainText` reads hidden text. So RS13 was red on the merged tree, twice. It now reads only the text that
   is shown (`useInnerText: true`), which is what the case means. Only the test changed.
2. **`df96f5024` main's new registry owners gate against GG2h3.** On main, GRAPH2 added
   `tests/glass_trees/test_page_registry_owners.py`. It allows only one spread in `pageRegistries.ts`'s `NOT_YET_OFFERED`, and it anchors
   its live plant on `"match-strictness-by-keyboard": "GG4i3"`.
   - GG2h3 adds a second spread, `NOT_OFFERED_LINK_MENU_ACTIONS`.
   - With GG4i3 merged, the live page offers match strictness, so the anchor row is gone.

   Seven cases were red. The gate now reads the link-menu list from `liveActions.ts` the same way it reads the live list. It plants
   on rows that are still waiting (`menu-item-view-messages`, and `hide-link-from-the-menu` for the new list). It is shown red for
   the new list: an owner that is not a row of `slices.tsv`, and an owner it cannot parse. 15 passed. Only the gate test changed.
3. **Merge resolutions,** each committed as the merge commit:
   - The GW list in `FUNCTIONS.yaml` is a union, with GW13 kept retired as on main.
   - Against `06ed4e316`, `spec/08` keeps GG2h1's later wording of GG2h2's paragraph ("drew no icon until GG2h1"), and
     `FUNCTIONS.yaml` keeps the longer GW list, which reaches GW149.
   - `06_DECISIONS.md` keeps main's ADR-152 amendment, which the owner applied, over GG2h3's "proposed, not applied" copy. The file is
     identical to `origin/main`'s.
   - In the live page, `liveGraph.ts`, `glassShared.d.ts` and `liveGraphServer.ts`, GG2h1, GG2h2, GG2h3 and GG3h sit beside GA1e's
     answer selection. One combined case is the page data, which keeps GG3h's `window`. Another is the view, which keeps `caseId` and
     `overCap` together with GA1e's spoken banner.

## For the backlog

- RS13's old assertion read the whole page's text, hidden parts included. Other "the page never says X" assertions on the live page
  may have the same reach. A sweep for `locator("body")).not.toContainText` would find them.
- `test_fonts_list.py` scans `apps/pages/dist/` when it exists. After a local build, the gate is red over a gitignored artefact. Either
  ignore `dist/` or say so in the acceptance commands.
- **From GG2h1's report:**
  - No test holds the picture fixture to the real `set_entity_picture_route`.
  - A removal's frame is a `remove` in the fixture, but a `replace_edge` from the real route, so only the first shape is exercised.
  - A drawn picture does not fade with a dimmed node, although `spec/02` §3.1e says it does.
  - The legend names a value icon for a node drawn with its own picture.
  - `liveLabels.ts` keeps its own `ICON_CHOICES_KEY`.
  - The cost of the `@sigma/node-image` layer on a large case is not measured.
- **From GG2h3's report:**
  - The fold after a write is the fixture's `after` snapshot. No test holds it to the real `sync`.
  - GG2d's `spec/08` GV sentence ("asks nothing beyond GG2b's one read") is out of date.
  - The success answer's figures are the fixture's own, whatever pair is sent.
- From GG2h3's report: `apps/registryScan.ts` strips comments without knowing strings, so a `/*` inside a string can hide stretches
  from the coverage check.
- Firefox and WebKit were not run for either part.

## Access

- Nothing found. GG2h3 checked its case 8, and its run proves it: an end the reader may not see is refused with a 404, and nothing is
  written (`test_govuk_manual_resolution_routes.py::test_a_hidden_end_is_refused_and_nothing_is_written`, green here). For GG2h1, the
  route decides who may set a picture, and the panel offers it on the same right and level. That widens no one's reach.

## For the owner

1. **GG2h1 Q2, where the Picture part sits.** GG3d1's inspector is not on main, so the part sits in the live page's own item panel.
   Options:
   - (a) Accept it as built. It moves into GG3d1's Picture slot when GG3d1 lands.
   - (b) Hold GG2h1 until GG3d1 is in.
   This does not hold the part.
2. **GG2h1, what the canvas draws by default.** Only the reader's own icon choice and an item's own picture are drawn inside a node. The
   ontology's default icon is not. Options:
   - (a) Accept it.
   - (b) Draw every type's ontology icon. That changes every live page's drawing, and it would be a slice of its own.
3. **`spec/02` §3.1e says "the twenty built-in drawings", but `GLYPH_NAMES` holds 25.** Options:
   - (a) Correct the figure in `spec/02` (rule 11).
   - (b) Cut the list to twenty.
4. **The GG2h3 choices built to (a):**
   - *Confirm as the same* goes to `…/resolution/link`.
   - The scripts-off form posts to the saved view's own path, and its errors come back by a 303 with the words held in the session.
   - The menu with two selected puts both entries in the bar.

   Options: accept, or name the change.
5. **`apps/registryScan.ts`** is shared with the workspace's coverage test, so changing it is his to decide. Options:
   - (a) Make it string-aware, with a planted test.
   - (b) Leave it.

## What the unit waits for

- **ASK2 (`catchup/ask`) merged first.** It is in this branch, but it is not on `origin/main` yet. GRAPH1 and GRAPH2 are already on
  main (GRAPH2 as `06ed4e316`).
- The owner's accept line. None of the items under "For the owner" holds a part.
- Nothing else. WS4b and the owner's `@sigma/node-image` amendment are on `origin/main`, and the version and window guards are green
  here.
