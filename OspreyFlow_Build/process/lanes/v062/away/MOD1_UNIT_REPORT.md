# MOD1 unit report: "use it only", Make live, versions and reference lists (catch-up review, 29 November 2026)

A review session, alone, on the owner's word of 29 November 2026. Branch `catchup/model`, worktree `~/away-rv-model`.
- Nothing was pushed or rebased, and main was not touched.
- No protected file was edited: the Makefile, `ci.yml`, `06_DECISIONS.md` and `ADR_RESERVATIONS.md`.
- `osprey.yaml` and `data/` were not staged.
- No container was started or stopped.

Each part's away report ends with a "Catch-up, 29 November 2026" section, which has its commands, counts and findings.

**Level with `origin/main` at `7a256e323`.** The merges, in order:
1. `catchup/studio` (`c0239116b`): the Studio parts' summary, a doc commit only.
2. `away/IS2c2` (`90b01dab9`). It holds the whole stream: IS4f (`1dc518bd6`), IS2b (`4e558e3d7`), IS2c1 (`076d9c2c3`) and
   IS2c2. It also holds the first Studio unit, which IS2b merged in as `away/IS5e1` (`a76a6d79d`: F1, GS0, GS3, GS2, GS1,
   IS2d, IS5b1, IS5b2, CK1 and IS5e1).
3. `origin/main` again, when main moved from `28979a5de` to `7a256e323` during the session.

The stream has one tip: `away/IS2c2` contains every other part, checked with `git merge-base --is-ancestor`. No merge had a
conflict.

## The parts, in order

There are four parts, so no split is needed. **If a split is wanted:** IS4f alone first. It is the base of the chain, needs
nothing from the Studio unit, and touches no page. IS2b to IS2c2 follow, and they need the first Studio unit on main.

| # | Part | What | Verdict |
| --- | --- | --- | --- |
| 1 | IS4f | "Use it only" in the engine and the Conduit (X4); the hold; the release as the held run's principal (O4 (a)). **Security part.** | **Held: R1, open (kind 2).** Two access-test fixes are made. |
| 2 | IS2b | Make live on the GOV.UK Model page (O8 (a)) | Ready, with one open behaviour fault (a composite's view). |
| 3 | IS2c1 | `GET /v1/datasets/{id}/model/versions` and the version history | Ready (C1 fixed). |
| 4 | IS2c2 | Reference lists created without a Make live; rows from the dataset's own files (O9 (a)) | **Held: M1** (its new table needs the owner's word). There are two open behaviour faults. |

## Acceptance commands (the union)

Each is run from `OspreyFlow_Core`:

```
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/MOD1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/ingest/test_use_it_only.py ../OspreyFlow_Build/tests/services/api/test_use_it_only_held_rows_routes.py ../OspreyFlow_Build/tests/services/api/test_model_versions_route.py ../OspreyFlow_Build/tests/services/api/test_reference_list_create_route.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_live_scenario.py
npm exec --workspace apps/pages -- vitest run test/govuk/model-make-live.test.ts test/govuk/model-versions.test.ts test/govuk/model-reference-lists.test.ts
```

The brief's checks for IS4f are also wanted:
- `test_recipe_engine_end_to_end`, `test_reference_match_guard`, `test_typology_rule_routes`, `test_studio_map_routes`,
  `test_studio_publish_routes`, `test_route_rights` and `test_doc_citations_check`;
- `make -C ../OspreyFlow_Build schemas-check`;
- `ruff check .`.

The unit adds `test_place_routes.py` (C1) and the keyboard and scripts-off specs:
`playwright test --config test/govuk/playwright.config.ts keyboard/model-make-live.spec.ts scripts-off/model-make-live.spec.ts`.

**X4's live access case** (`test_a_held_row_shows_nothing_its_reader_may_not_read`) needs Postgres. It now lives in
`tests/ingest/test_use_it_only.py`, so CI's live-service job runs it. It has never been run against a real store.

**What I ran, with the results** (each part's section has the detail):
- **pytest**, over the unit's files and all of `glass_trees`: 2012 passed.
  - Every failure and error is a store connection, except C1, which is fixed.
  - After the fixes, the acceptance files pass but for X4's live case (store connection) and R1's strict xfail.
- **Pages, `npm test`:** 1452 passed, with 1 expected fail (IS2b's open ML6 view).
  - Three failures are main's or this machine's. They fail the same way on a clean `origin/main` checkout:
    `case-views` CS61, and the `assetsTraversal` and `foundation` traversal probes.
- **Keyboard and scripts-off:** 8 passed.
- **On the merged tree (`7a256e323`):** the acceptance pytest files plus `test_place_routes`, 152 passed, with R1's strict
  xfail and X4's live case failing on the store connection. The four Model page vitest files: 50 passed, with 1 expected fail.
- **The five Makefile checks, `schemas_check` and `ruff`:** green.

## Files shared with other streams

- **`services/api/app.py`:** IS4f (the release route), IS2c1 (the versions route), IS2c2 (the lists routes and the import).
- **The engine and Conduit modules:** `services/ingest/engine.py`, `recipe_rules.py`, `services/api/studio_publish.py`,
  `rule_holds.py`, `recipe_runs.py` (`run_as_of_load`), `recipe_run.py`, `pipeline_run.py`, `studio_verify.py` and
  `load_records.py` (IS4f).
- **`packages/schemas`:** `ingest.py` (IS4f), `dataset_model.py` and `list_connector.py` (IS2c1 and IS2c2), and the
  regenerated `generated/*.ts`.
- **`packages/glass-shared/src/shell/placesByRole.json`:** regenerated here (C1).
- **The specs:**
  - `spec/03_CONDUIT_MIDDLEWARE.md` and `spec/09_INGEST_STUDIO.md` (all four parts), and `spec/01_DOMAIN_MODEL.md`;
  - `spec/08_ACCEPTANCE_SCENARIOS.md`: Scenario ML, directly after MP.
- **Test lists:** `tests/glass_trees/test_route_pins.py` (`SCENARIO_TESTS`) and `tests/services/api/test_route_rights.py`
  (`ROUTE_RIGHTS`).
- **The pages service:**
  - GS1's `server/model.ts`, `views/modelWords.ts`, `tree-govuk/studio/model.njk`, `test/govuk/model-step.test.ts` and
    `studioModelWalk.ts`;
  - `server/app.ts`;
  - `test/support/fakeConduit.ts`, which IS2b and IS2c2 both edit, though the INDEX says no part edits it.
- **Not touched:** `pageList.ts`, `routes.yaml`, `FUNCTIONS.yaml`, `studioWords.ts`, `help.test.ts`, `RUN_RECORD.md`,
  `primitives.css` and `build.mjs`'s page words.

## Fixed in this review (each shown red first)

| # | Part | Kind | Fix | Commit |
| --- | --- | --- | --- | --- |
| 1 | IS4f | 2 | A held row is shown to be held at its own row's higher marking. No case could tell that marking from the pipeline's default. | `779c5fd1d` |
| 2 | IS4f | 2 | X4's live access case moved into `tests/ingest`, which the live-service job runs. Its file was wired into no CI job, and `test-file-coverage-check` was red. | `7bd7ef654` |
| 3 | IS2c1, IS2c2 | 1 | `placesByRole.json` regenerated for the three new routes (`test_place_routes` was red). | `d855745e4` |
| 4 | IS2c2 | 2 | A list id of `.` or `..` is refused before the import is posted. `new URL` had collapsed it to `/v1/datasets/{id}/import`. | `de42a48f0` |

## Every open finding

1. **IS4f, kind 2, holds the part.** A release's outcome tells a less-cleared releaser that an item exists which they may not
   see (R1).
   - Shown red by `test_a_release_tells_its_releaser_nothing_of_an_item_only_the_run_may_see` (a strict xfail).
   - When the owner rules, the expected-failure marker comes off with the fix.
2. **IS2b, kind 1.** A composite's Make live view draws the form before any POST; brief ML6 says "no form". It is kept as
   `it.fails` in `model-make-live.test.ts`. The page needs a read of the dataset's kind first. Nothing can be made live by
   it: the Conduit refuses.
3. **IS2c2, kind 1.** A list the live model names, with no rows, that was not created through IS2c2, never appears and
   cannot be given rows. The model holds list ids only.
4. **IS2c2, kind 1.** *Give it rows* names a file by name, and the first match wins. A shared ingest-root file of the same
   name shadows the dataset's own file. This is tied to M2.
5. **Backlog (kind 3), listed in each part's section:**
   - **IS4f:** the live SQL is unrun; held rows are written after the commit; a staged pipeline's held rows cannot be
     released; a row with two misses gives one reason; an item made in the same row is not found.
   - **IS2b:** ML8's plant differs from the brief; the walk uses `.focus()`, and the tab order is not pinned.
   - **IS2c1:** the "no live model, no versions" claim is untested.
   - **IS2c2:** there is no composite case on create; the Lookup is tested only by a direct call; releases carry created
     lists' rows without their record (plausible); the "establishments" fixture words are reused; `v1()` passes dot segments
     for every caller.

**Event ends and analytics:** no part draws, counts or groups by an event's end, or reads `POST /v1/analytics/cross-filter`,
histogram or first-seen. None is held for the analytics store's known leak.

## Questions for the owner

**R1. IS4f (security, rule 3): what a release may tell a releaser cleared below the run that held the row.** Under O4 (a)
the re-run acts as the held run's principal. Today an OFFICIAL releaser of a SECRET run's row can tell, from whether the
hold closes, that a SECRET item with that value now exists.
- **(a) Recommended:** the re-run uses an item only when the run's principal finds it *and* the releaser may see it.
  Otherwise the row stays held, in a miss's words. A release then never finds what the run could not see, and never tells
  the releaser of what they may not.
- (b) A release of these rows is refused in words, before anything runs, unless the releaser is cleared at least as far as
  the run's principal: classification, handling codes and unit.
- (c) Accept the disclosure as part of O4 (a), and record it as an exception to rule 3.

**R2. IS4f: confirm three readings the builder made of O4 (a).**
- A release whose run's identity cannot be resolved now is refused, never run as the releaser.
- The case's rules judge a release failing closed.
- Rule holds and use-it-only holds are released in separate requests.

The options:
- **(a) Recommended:** confirm all three as built.
- (b) Name the one to change.

**M1. IS2c2: the new Conduit table `dataset_own_lists`** (D225 item 6). RULINGS.md records the owner's word for
`dataset_loads` only.
- **(a) Recommended:** give the word for one new table, created if absent, with nothing altered or dropped.
- (b) Hold IS2c2 until it is redesigned without a table.

**M2. IS2c2, under O9 (a): which files are "the dataset's own"?** The source-file listing also offers the ingest root's and
`uploaded/`'s own files, which ADR-099 Amendment 3 offers to every case.
- **(a) Recommended:** a list's rows come only from the dataset's own folders, `<root>/<ds>/` and `uploaded/<ds>/`. The page
  offers only those, and the Conduit's import refuses any other file for a dataset's own list. This also closes open
  finding 4.
- (b) As built: any file the dataset's listing offers. The page then tells same-named files apart.

**M3. IS2c2: `GET /v1/datasets/{id}/reference-lists`.** It is not in the brief. It gives a holder of `edit_target_model`
the dataset's list names, key columns and versions, behind the dataset's own gate, and is audited.
- **(a) Recommended:** keep it as the lists view's read, as `spec/03` now records it.
- (b) Remove it, and draw the lists from the model read alone.

## What the unit waits for before it can merge

1. **The first Studio unit on main** (STU1: F1 to IS5e1). IS2b merged `away/IS5e1` in, so IS2b to IS2c2 cannot merge before
   it. IS4f does not need it.
2. **R1 answered, and IS4f fixed to it, red first.** Until then IS4f is held, and the chain built on it is held with it.
3. **M1 answered (a).** Until then IS2c2 is held.
4. **ADR-140 Amendment 23** is on main (`spec/06:41420`), so nothing waits for it.
5. **CI's live-service job green on X4's live case** and on the live parts of `test_target_models_store` and
   `test_list_connector_store`, none of which could run here.
