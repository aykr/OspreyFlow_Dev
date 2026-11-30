# ADM2: unit report (away review, 29 November 2026)

An away review session on the server, working alone, on the owner's word of 29 November 2026. It did not build these parts.
Branch `catchup/admin2`, made from origin/main at `7a256e323`. Nothing was pushed, rebased or merged into main.

**Base, merged in this order:** `catchup/admin` (`673720426`), `away/AD3w` (`f701b4ceb`), `away/AD3k2` (`26e82d1c5`), then
`away/AD3g` (`6ad3d50f9`, which has a report). Every part below was confirmed in with `git merge-base --is-ancestor`. ADM2
and ADM3 share this branch; ADM3's report is `ADM3_UNIT_REPORT.md`.

## The parts, in order

Nine parts, so no split is needed. Each part's report has a section "Catch-up, 29 November 2026".

| Part | Tip | What it is |
| --- | --- | --- |
| AD3p1 | `fc653db90` | Models: an engine's key, set and removed (O-A7 (a)) |
| AD3p2 | `9078e1894` | Models: an engine added and edited; the check |
| AD3q | `bd1206545` | Models: removal, the test, limits and defaults |
| AD3r | `0b09b7141` | Maps: the providers, read only |
| AD3s | `1bbf5f397` | Maps: a provider's key and edit |
| AD3t | `7a97e3ec4` | Maps: offline basemap: schedule, prefetch, verify |
| AD3u | `74c0bbd2b` | Grading scheme |
| AD3v | `3ba98d211` | Audit |
| AD3w | `f701b4ceb` | Demo packs |

## Acceptance commands (the union, all through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, `REPO` set)

| Command | Result on the merged branch |
| --- | --- |
| `npm test --workspace apps/pages` | 86 of 90 files passed. The four failures are not these parts': the two traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`), which are known in the namespace, and two 5 s timeouts under the full load (AQ1 in `alert-queue.test.ts`, CS61 in `case-views.test.ts`). Both of those files pass alone, 40 of 40 |
| `npm test --workspace packages/glass-shared` | 7 of 7 files |
| `npm run typecheck` | green |
| `npm run build --workspace apps/pages` | green |
| `.venv/bin/python -m pytest ../OspreyFlow_Build/tests/glass_trees` | 2081 passed, 24 skipped |
| `npx --workspace apps/pages playwright test --config test/govuk/playwright.config.ts keyboard/admin- scripts-off/admin-` | 4 failed, then 95 passed after the fix below |

The Default tree's Playwright suite (`keyboard/playwright.config.ts`) was not run. None of these parts touches it.

## Fixed

- **DP6 and GD6 (AD3w, AD3u): the tab orders were wrong once both lines were merged.** `keyboard/` and `scripts-off/`
  `admin-demo-packs.spec.ts` and `admin-grading.spec.ts` expected a side navigation without Datasets and Connections. ADM3
  added those two sections for the same right. 4 failed on the merged branch, 95 passed after `2a09d70ee`. No page code
  changed.
- **The merges:**
  - `away/AD3k2`'s conflicts (seven files) were taken from AD3g's own resolution of the same two lines, at `7fa2ecf14`;
  - `away/AD3g`'s two conflicts were resolved as follows: `glassShared.d.ts` keeps both sides, and the `admin` row in
    `FUNCTIONS.yaml` is AD3g's (the DI rows, route `/admin`).

## For the backlog

- `npx tsc -p apps/pages --noEmit` reports 479 errors (it needs `.js` extensions under node16 resolution, for example
  `glass-shared/src/index.ts:384`, from GG2a). It is not the repository's gate: `npm run typecheck` is, and it covers
  `apps/pages`. The pages tsconfig should either pass or be removed.
- AQ1 and CS61 time out at 5 s under the full suite at nice 19. Both pass alone. They need a longer timeout or less
  load.
- AD3t: the basemap's build has no page control. The page says the command instead (see For the owner).
- AD3v: dates are `type="date"` fields rather than GOV.UK's three-field pattern.
- AD3p1: the Node process's memory and a real Valkey were not checked. The key sits in `req.body` until the request
  ends.
- AD3o carried: the engines' history is cut at 200 rows with nothing said (rule 2).
- In every part, the real Conduit was not run. Each fixture's refusals are read from `app.py` and `model_admin.py`.

## Access

- **AD3p2 / AD3o carried:** an engine address held from before the Conduit's `_no_key_shown` rule could carry a key. It is
  shown on the engine's page and drawn back as the edit field's `value`.
- **AD3r / AD3s (O-A8, ruled):** map keys are held in plain text in `map-keys.yaml` until the release after 0.7.0
  (backlog row 55). Nothing here changes it.

## For the owner

No diff is left for the owner. No change touched a Makefile, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`.

- **AD3t, the basemap's build from Admin without scripts.**
  - (a) The command as text (built).
  - (b) A page-service reader that answers "started" and follows the stream on the server.
  - (c) A Conduit part that starts the build as a job, with a page that polls it.
  - Without (b) or (c), a GOV.UK-only deployment cannot build a basemap from Admin.
- **AD3s, the second route for a map key.**
  - (a) `credential: env:VARIABLE` in `osprey.yaml`, as built.
  - (b) A new `ospreyflow map key` verb.
- **AD3p1, a refusal page reloaded.**
  - The browser offers to send the same key to the same address again. Every success is a 303.
  - (a) Accept it as within the key rules.
  - (b) Ask for a 303 on refusals too.
- **AD3p1–AD3w, the "Built to (a)" lists.** Each part's report lists the choices made to (a) for the owner to confirm.
  These are O-A7 (a), the narrower-than-React redraws, AD3v's 404 for every refusal, and AD3q's separate defaults page.

## What the unit waits for

- The orchestrator's merge of `catchup/admin2` (ADM2 and ADM3 together: the branch cannot be split without reverting the
  DP6/GD6 fix).
- The owner's answers above. None of them holds a part.
