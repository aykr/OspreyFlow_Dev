# INS1 unit report: Inspect, Themes and AD3b (catch-up review, 30 November 2026)

Branch `catchup/inspect`, made from `origin/main` at `d0027a2a4` (the merge of GRAPH1b, the graph spine). An away review session on
the server, working alone, on the owner's word of 30 November 2026, under his rule of 29 November: only something that stops the
release installing, starting or upgrading, or a part doing its job, holds a part. Nothing pushed, rebased or merged to main; no
container started but the test wrapper's.

## The parts, in order

Seven parts, so no split. Merge as one unit, in this order (each is already merged on this branch in this order):

| # | Part | Tip | Group | What it is |
| --- | --- | --- | --- | --- |
| 1 | GG3d1 | `682f8b24e` | Inspect | The inspector on the live graph, read-only |
| 2 | GG3d2 | `7e2301afa` | Inspect | The inspector's changes, by form (notes, a link's change) |
| 3 | GG3d3 | `f6997c940` | Inspect | A node's neighbourhood risk as a page |
| 4 | AD4a1 | `58dc038d4` | Themes | Admin › Themes: the Conduit's store and its two routes |
| 5 | AD4a2 | `90c3a3df1` | Themes | Themes, the Conduit's second half: logo, audit, CLI, backup and restore |
| 6 | AD4b | `5974bf4cf` | Themes | Admin › Themes on the GOV.UK tree |
| 7 | AD3b | `eb2d307d2` | single | The page goldens for Admin › People (three routes) |

**AE3 is not in this unit** (see "For the owner", 1). GG2h1, IS2b1, AD4c and AD4e were stopped or skipped and are not part of it.

### The bases merged first

- `catchup/admin2` (`9e6ab43f0`, ADM2 and ADM3): AD4b is built on AD3w and AD3b on AD3e3, both in it.
- `catchup/graph2` (`407ecbca2`, GRAPH2): GG3d1 is built on GG3i, which is in it.
- **Not merged:** `catchup/docs` (AE3's AE2) and `catchup/rules` (AD3b's GR3b1). AD3b's tip carries `away/GR3b1` itself (9
  commits, no conflict with main); see "For the owner", 2. AE3 itself was tried and taken out again (For the owner, 1).

## Acceptance commands (the union; from `OspreyFlow_Core`, through `REPO=… bash ~/osprey-d246/d246_ns.sh`, nice 19)

```
npx tsc --noEmit
npx tsc -p apps/pages/tsconfig.build.json --noEmit
npx vitest run --root apps/pages        # includes inspector, inspector-write, risk, admin-themes, admin-people goldens, registryCoverage
npx playwright test --config apps/pages/test/govuk/playwright.config.ts live-inspector.spec.ts live-inspector-write.spec.ts keyboard/inspector.spec.ts keyboard/live-graph.spec.ts
npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/admin-themes.spec.ts keyboard/admin-index.spec.ts keyboard/admin-maps.spec.ts keyboard/admin-system.spec.ts
PYTHONPATH=../OspreyFlow_Build:packages uv run pytest ../OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup
PYTHONPATH=../OspreyFlow_Build:packages uv run pytest \
  ../OspreyFlow_Build/tests/services/api/test_appearance_{admin,audit,commands,lock_cannot_hang,logo,routes}.py \
  ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py \
  ../OspreyFlow_Build/tests/cli/test_compose_lockout.py ../OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py \
  ../OspreyFlow_Build/tests/harness/test_appearance_settings_{backup,render}.py ../OspreyFlow_Build/tests/harness/test_backup_fresh_deployment.py \
  ../OspreyFlow_Build/tests/harness/test_cloud_platform_data_safety.py ../OspreyFlow_Build/tests/harness/test_reference_render.py
PYTHONPATH=../OspreyFlow_Build:packages uv run python -m tools.reference_render --check
PYTHONPATH=../OspreyFlow_Build:packages uv run python -m scripts.page_goldens --check
```

## Results on this branch

Level with `origin/main` `d0027a2a4`; branch tip after the fixes `bbfb7916c` (the reports follow it).

- `npx tsc --noEmit`: clean.
- `npx vitest run --root apps/pages`: **1958 passed, 7 failed.** Five are load timeouts that pass alone with `--testTimeout 60000`
  (GV3, GV19, CS61, SP17 and BD26: 94 passed); GG3d1's report records GV3, GV19 and CS61 as the base's. Two are the traversal probes
  (`foundation.test.ts`, `assetsTraversal.test.ts`), red in the namespace on every branch since AD3c.
- `pytest OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup`: **2412 passed, 24 skipped.**
- Playwright, GOV.UK config (`live-inspector`, `live-inspector-write`, `keyboard/{inspector,admin-themes,admin-index,admin-maps,admin-system,live-graph}`):
  **92 passed.**
- The Themes Conduit, CLI and harness tests: **483 passed, 3 failed.** The three are `test_route_rights.py`'s stack cases, which
  refuse a connection with no stack running (AD4a2's report names them as not run).
- `tools.reference_render --check`: 0 differences. `scripts.page_goldens --check`: all four routes "as the route answers now".

## Fixed

All are merge faults, where two lines each green alone met. No part's own behaviour was changed.

1. **The admin2 merge** (`4c7b9b5e0`): eight conflicts. Kept: main's 53 `FUNCTIONS.yaml` rows together with admin2's `/admin` route
   (admin people, alert queue and tree parity counts); admin2's F1 `PLACES` (the paths moved onto page modules); admin2's shared audit
   imports together with main's withdrawn words in `Audit.tsx`; both sides of `glassShared.d.ts` and `studioWorld.ts`; and main's
   `_replace_in_section` in the help check.
2. **The graph2 merge**: the `inspector`/working-set row's GW ids are the union, without GW13, which GRAPH1b retired on main.
3. **GG3d1**: `panel-frames.spec.ts` kept main's import, which already carries the part's own base fix.
4. **AD4a1, AD4a2**: 14 reference-render manifests regenerated with `tools.reference_render --write` (0 differences after).
5. **AD4b**: `FUNCTIONS.yaml`'s TH ids; `admin-index.spec.ts`'s tab order (Themes after System, in main's longer list); and
   `server/conduit.ts`, where main's model-deadline path (`waiting`) took only a string. The logo's bytes now go there as a Buffer;
   before this, the merge did not type-check.
6. **`018bc29ad`**: a comment opener in `glassShared.d.ts` lost by the keep-both resolution (tsc failed); the duplicate `globalSetup`
   in `keyboard/playwright.config.ts`; the duplicate `tree` option in `studioWorld.ts`.
7. **`bbfb7916c`**:
   - **The Studio's Pipelines tab went to the workspace, not the page** (PP13 and SF6 red). Main's Pipelines page was linked through
     `PLACES.path`; admin2's F1 moved that link onto each page module. The Pipelines module now names `place: {area: "studio", id: "pipelines"}`,
     and `places.test.ts` (P1, P2, P3 and P7) says Pipelines is a page in both trees.
   - **The two admin-row checks contradicted each other.** Dashboards (AD3g, which closed the row) wants DI after DP with route `/admin`;
     Themes (built before that) wanted TH after DP with no route. TH now follows DI, the Themes check says so, and its plant is the
     unrouted row.
   - **DI10** (page sections equal to the React place's): Themes is let through by id as the GOV.UK tree's own section (T-5 (a)), and
     asserted present.
   - **MO15**: main raised the form reader from 16 to 32 kB, so the test's 20,000-character key now reached the page's own check (422,
     nothing sent) instead of the reader (413). The key is now 40,000 characters, and MO15's spec/08 row cites "and refuse past 32 kB".
   - **The fonts gate** (main's) read the Maps words' `glyphs: "Place-name fonts"` (admin2's) as a map style's glyphs template. The
     word key is now `glyphsRow`; the gate is unchanged.
   - **`placesByRole.json`** regenerated with its own generator: `right:administer_system` gains the `glass` place (AD4a's appearance
     routes).

## For the backlog

- The parts' own gaps, as their reports list them:
  - GG3d1: P8b not shown red; the events' noun can differ between server and module on unusual data; the old one-line panel above
    the Matrix duplicates the inspector.
  - GG3d2: the change's answer and its delta racing in the second order has no case; a refused note redraws the whole live page;
    `GET /v1/investigations` is read twice at load.
  - GG3d3: the risk link's name on a server-drawn `&node=` panel; the new column's link in the Matrix's ARIA grid.
  - AD4b: the rights read twice per render; the logo served under the page service's policy until AD4c.
  - AD4a2: `create_site` reads its upload with no limit; no real Postgres audit, no real backup and restore against containers.
- Firefox and WebKit were not run for any part, and neither was a real Conduit or identity provider.
- `test_route_rights.py`'s three stack cases need a stack; not run here.
- `conduit.ts`'s deadline path with bytes is typed but no case calls it (no call today sends both a deadline and a file).
- DI10's Themes exception is by id, so a later GOV.UK-only section must name itself there too.
- Five page tests (GV3, GV19, CS61, SP17, BD26) time out at 5 s under the full suite on this machine and pass at 60 s.
- The traversal probes stay red in the test namespace (a dot-named path the wrapper handles differently), as on every branch.

## Access

- AD3b (recorded, not changed): `GET /v1/admin/people` sends an administrator of another unit every person in the realm, and the
  roles route counts holders realm-wide. The golden for `other-unit-administrator` holds `unit-1`'s people.
- AD4a (by the regenerated `placesByRole.json`): a holder of `administer_system` alone now reaches the `glass` place through the
  appearance routes. Confirm that is meant.
- AD4b: `upload: true` on the Admin page changes how the anti-forgery check treats every Admin section; the part's guard keeps
  every other section as it was (its own report flags this for review).

## For the owner

1. **AE3 is left out of this unit.** It is built on AE2 (and AE1), which are the DOC1 line's (`catchup/docs`, 257 commits ahead of
   main, not on main). Merging AE3 here conflicts in 20 files, the resolutions `catchup/docs` already made against its own base.
   Options:
   - (a) review AE3 on its own once `catchup/docs` is on main (recommended);
   - (b) merge `catchup/docs` into this unit first (16 conflicts with main), then AE3;
   - (c) merge AE3 with its AE1 and AE2 here, resolving them again.

   Its `AE3_PARITY_LINE.diff` waits for him either way.
2. **AD3b carries `away/GR3b1`** (9 commits of the rules line, `catchup/rules` not on main), without conflict. Options:
   - (a) accept it in this unit; `catchup/rules` brings GR3b1's catch-up fixes when it merges;
   - (b) hold AD3b until `catchup/rules` is on main.

   GR3b1's `GR3b1_MAKEFILE.diff` is untouched.
3. **This branch holds `catchup/admin2` and `catchup/graph2` whole**, and the fixes above assume them. Options:
   - (a) merge those two units first, then this one;
   - (b) merge this branch, which brings them with it.
4. **The parts' "Built to (a), for the owner to confirm" lists stand as written**, notably GG3d2's type-change request carrying
   `properties` where the brief said "`reason` and `type` only", and GG3d3's rule words for a `decay` other than one half.
5. **Diffs left for him:** `AE3_PARITY_LINE.diff` (with AE3), `GR3b1_MAKEFILE.diff`, and PL8b's `ci-wiring.patch` (the pages'
   keyboard runner's CI job). Nothing here edits `Makefile`, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`.

## What the unit waits for

- `catchup/admin2` (ADM2, ADM3) and `catchup/graph2` (GRAPH2) on main, or merged with this branch (For the owner, 3).
- The owner's answers to For the owner, 1 and 2. Neither holds the seven parts.
- WS4b (decision 9, for GG3d1 to GG3d3, which draw with Sigma): already on main (`away/WS4b` `004dc7bd6` is an ancestor of `origin/main`).
- Nothing in this unit is held for a defect: every red found was a merge fault and is fixed.
