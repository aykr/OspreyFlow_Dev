# AD4a1 · away report · Admin › Themes, the Conduit's store and its two routes

**Branch** `away/AD4a1`, cut from `origin/main` at `7a256e323` (the merge of CO3m). Built on 29 November 2026 by an
away build session on the server's build account, on the owner's word of 29 November. Nothing was pushed, rebased or
merged. Brief: `drafts/themes-assess:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-29/themes_assess/AD4a1.md`.
Decision record: ADR-152 Amendment 6, on main (`spec/06_DECISIONS.md`, the heading at about :42185).

## What was built

- **The model** (`packages/schemas/appearance.py`, new). `ThemesSettings` holds the four Themes keys, with
  `extra="forbid"`. **Each of the four fields is declared once**, as a shared annotated type (`ServiceName`,
  `Organisation`, `Phase`, `BannerText`), and `AppearanceConfig` (`packages/schemas/deployment.py`) now takes the same
  four types, so `osprey.yaml` and the file cannot drift. The banner's validator moved with them: it is now one
  function, `one_line_banner`. `AppearanceTold` is the public read's answer. **`OspreyConfig`'s JSON schema is the
  same as before**, compared as whole JSON documents before and after (`/tmp` script, printed "schema identical:
  True"), so `OspreyConfig.ts` is unchanged. `ThemesSettings.ts` and `AppearanceTold.ts` are generated
  (`generate_ts.py` gains `APPEARANCE_MODELS`).
- **The shared write** (`services/api/settings_file.py`, new). `write_private` moved here from `map_admin.py`; Maps
  imports it. Its behaviour is unchanged.
- **The store** (`services/api/appearance_admin.py`, new):
  - `appearance.yaml` is mode `600` from the moment it exists, written by a rename;
  - **what is in force**: when the file exists, its Themes keys, whole, with `brand` and `govuk_identity` always
    taken from `osprey.yaml`; a file that does not validate is not served, `osprey.yaml`'s keys are, and the log says
    why without echoing the file;
  - **the lock is `model_admin._Exclusive` itself**, CO3m's cancel-safe class imported rather than copied (a test pins
    `appearance_admin._Exclusive is model_admin._Exclusive`), on `.appearance.lock`. The file is read afresh under it.
    The write runs off the loop.
  - **The wait is bounded at 30 s, as Models' is**: when it runs out, the change is refused (409) in the words "The
    appearance is being changed by someone else, so nothing was changed. Try again shortly." (built to (a), below);
  - there is no cache: each read checks the file's inode, size and modification time.
- **The routes** (`services/api/app.py`), with `app.state.appearance_admin` set up in the lifespan from
  `load_installed(config.osprey_config_path)`:
  - `GET /v1/appearance` takes **no principal**, answers `Cache-Control: no-cache`, and sends no `Last-Modified` and no
    `ETag`;
  - `PUT /v1/appearance` is behind `administer_system`. It reads its own body (no 422 echoes input) and refuses
    `brand` or `govuk_identity` first, in the amendment's words.
- **The volume**:
  - `harness/render.py`: `APPEARANCE_SETTINGS_PATH`, `OSPREY_APPEARANCE_SETTINGS_DIR`, the mount, and the named volume;
  - `harness/cluster.py`: `SHARED_VOLUMES["appearance-settings"]`;
  - **`services/api/Dockerfile` makes `/run/osprey/appearance-settings`**, owned by the Conduit's user, `700`, as for
    maps. The brief does not name this. Without it, a named volume mounts root-owned and the Conduit cannot write.
- **The spec** (rule 11):
  - `spec/08`: Scenario TH, rows TH1 to TH12, directly after AM;
  - `spec/03`: the §3.0a sentence ("no page of this API answers without sign-in except …") gains `GET /v1/appearance`,
    and the route list gains both routes beside Admin › Maps'.

## Red, then green

- **Red on main** (`15ec9161c`, the tests alone):
  - three files fail to import (no module, no route): `test_appearance_routes.py`, `test_appearance_admin.py`,
    `test_appearance_settings_render.py`;
  - `test_principal_free_routes.py` is red, because `get_appearance_route` is named but does not exist;
  - `test_appearance_lock_cannot_hang.py` is red: no module.
- **Green**: `/tmp/ad4t.sh -rfE <the brief's checks, plus test_drift_gate, test_atomic_writes, test_reference_render
  and CO3m's test_model_admin_lock_cannot_hang>`, which runs `~/osprey-d246/d246_ns.sh .venv/bin/python -m pytest -c
  ../OspreyFlow_Build/pytest.ini` from the worktree's `OspreyFlow_Core` with `REPO` set to it. Result: **566 passed,
  3 failed**. The three are `test_route_rights.py`'s stack cases:
  - `test_each_right_is_refused_without_it_and_needs_the_case_level_too`;
  - `test_a_person_from_the_organisation_with_no_role_reads_nothing_on_any_route`;
  - `test_each_guide_answers_only_whom_its_place_opens_signed_in_for_real`.

  Each fails on `Connect call failed … 59992` (Postgres) or `httpx.ConnectError`. The wrapper closes the store ports
  by design, so they cannot run here (see "Not checked").
- **ruff** `check .` on `OspreyFlow_Core` is clean. **mypy** is clean on `packages/schemas/appearance.py`,
  `deployment.py`, `services/api/appearance_admin.py`, `settings_file.py`, `map_admin.py`, `harness/render.py`,
  `cluster.py`, and separately on `services/api/app.py`.
- **Planted faults at the real call site**: each written into the product file, the named case run, the file restored
  from git (`/tmp/ad4plant/plant.py`). **All 13 went red:**

| Row | The plant | Red case |
| --- | --- | --- |
| TH1 | `require_right` removed from the `PUT` | `test_only_a_holder_of_administer_system_changes_the_appearance` |
| TH2 | the `PUT` declared without a principal, like the `GET` | `test_a_change_with_no_sign_in_is_refused_and_writes_nothing[no-bearer]` |
| TH3 | the whole file merged into the answer | `test_the_public_appearance_read_carries_only_the_presentational_settings` |
| TH4 | a `Last-Modified` header | `test_the_public_appearance_read_names_no_person_and_no_time` |
| TH6 | `brand` dropped silently, the rest written | `test_the_brand_cannot_be_changed_through_the_themes_route[brand-ospreyflow]` |
| TH7 | `AppearanceConfig.banner_text` not given the shared type | `test_a_value_outside_its_limits_…[banner_text-…]` |
| TH8 | a key-by-key overlay | `test_the_appearance_file_replaces_osprey_yamls_themes_keys_whole` |
| TH9 | mode `0o644` | `test_the_appearance_file_is_written_atomically_and_600` |
| TH9 | a write straight into the file | the same |
| TH10 | the lock removed | `test_two_changes_at_once_are_both_applied_one_after_the_other` |
| TH11 | an unreadable file not caught (500) | `test_a_file_that_does_not_validate_is_not_served` |
| TH12 | the volume also mounted on `workspace` | `test_the_appearance_file_has_a_volume_of_its_own_on_the_conduit_alone[small-ospreyflow]` |
| TH12 | the volume left out of `SHARED_VOLUMES` | `test_every_conduit_replica_shares_the_appearance_folder[cluster-ospreyflow]` |

  **Kept as permanent tests**, so their red is on record in the suite (rule 15):
  - TH5's plant, a second route with no principal on a copy of the app's routes;
  - **the cancel race's plant: the lock as it was before CO3m's fix.** `test_the_check_is_red_with_the_lock_as_it_was_before_co3m`
    runs the same child process with that class at `appearance_admin._Exclusive` and requires it to fail by "left
    blocked in flock", or by a watchdog `Timeout` on macOS. It passes, so the check is red for the right reason. The
    fixed lock's case, `test_a_cancelled_wait_for_the_appearance_lock_never_stops_the_loop`, passes: the wait is
    cancelled at `flock` while a holder on the same loop keeps the lock, exactly as CO3m's test drives it.

## Files touched

New:
- `OspreyFlow_Core/packages/schemas/appearance.py`
- `OspreyFlow_Core/packages/schemas/generated/{ThemesSettings,AppearanceTold}.ts`
- `OspreyFlow_Core/services/api/appearance_admin.py`
- `OspreyFlow_Core/services/api/settings_file.py`
- `OspreyFlow_Build/tests/services/api/test_appearance_{routes,admin,lock_cannot_hang}.py`
- `OspreyFlow_Build/tests/services/api/test_principal_free_routes.py`
- `OspreyFlow_Build/tests/harness/test_appearance_settings_render.py`

Edited:
- `packages/schemas/deployment.py`, `generate_ts.py` and `generated/index.ts`
- `services/api/app.py`, `map_admin.py` and `Dockerfile`
- `harness/render.py` and `cluster.py`
- `tests/services/api/test_route_rights.py`
- `spec/03`, `spec/08`
- the 20 files of `tests/fixtures/reference_render/` (re-recorded)

**Not touched:** the Makefile, `ci.yml`, `06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`.

**The reference renders, line by line** (`tools.reference_render --write`). Only additions, besides each
`MANIFEST.json`'s digests:
- 4× `OSPREY_APPEARANCE_SETTINGS_DIR: /run/osprey/appearance-settings` and 4× the compose mount
  `appearance-settings:/run/osprey/appearance-settings` (local-lite and small, both brands);
- 4× the named volume `appearance-settings: {driver: local}`;
- 6× the env entry and 6× the shared mount `{subPath: appearance-settings, mountPath: …, readOnly: false}`
  (cluster, cloud-platform and cloud-platform-poc, both brands).

## Shared lists added to

- `test_route_rights.py`'s `ROUTE_RIGHTS`: `get_appearance_route: None` and `put_appearance_route: administer_system`.
- Its `REFERENCE_CATALOGUES`: `get_appearance_route`.
- `generate_ts.ALL_MODELS`: `APPEARANCE_MODELS`.
- `cluster.SHARED_VOLUMES`: `appearance-settings`.
- The compose volumes, and `spec/03`'s route list.

## Built to (a), for the owner to confirm

1. The brief's questions 1 to 4, each as its (a):
   - the whole set, replacing the file;
   - a file that does not validate falls back to `osprey.yaml` with a log line;
   - a shared module for the write;
   - no cache in the Conduit.
2. **The lock's wait is bounded at 30 s, and the 409 is in words.** The brief names `_Exclusive` but not a limit.
   CO3m's fixed pattern for a person's change is the 30 s limit, so this follows it. Maps keeps no limit.
3. **`govuk_identity` is always in the answer, `true` or `false`.** `/deployment.json` leaves it out while it is
   false. A fixed key list is clearer for the page service.
4. **The refusal words for a value outside its limits.** These are this part's, never echoing the value:
   - "the phase must be alpha, beta, live or none";
   - "service_name must be at least 1 character";
   - "<field> must be text";
   - "<key> is not a Themes setting.";
   - "The appearance must be sent as the whole set of Themes settings.";
   - the banner keeps `osprey.yaml`'s own words.
5. **TH5's definition of "answers with no principal"**: an HTTP route whose dependency tree holds no
   `auth.bearer_scheme`, which covers both a person's and a service identity's sign-in. The one WebSocket route
   (`stream`) resolves its principal in its own body, and is named as that.

## Of the owner's kind

- **AD4a1 writes no audit row: the audit is AD4a2's**, as the brief says. AD4a2 is built on top of this branch, so
  merging the two together leaves no unaudited write on main (the brief's [conductor] note).

## The stranger's review: gaps, and what could not be checked

- **Not checked here:** the three stack cases of `test_route_rights.py` (above). Among them,
  `test_a_person_from_the_organisation_with_no_role_reads_nothing_on_any_route` would reach `GET /v1/appearance`.
  It is in `REFERENCE_CATALOGUES`, so it should pass, but that was not run.
- **Not checked:** a real `docker compose up` of the new volume, and the image's folder (only the Dockerfile's text is
  tested). The cancel race was run on Linux only; its macOS shape (a frozen loop) is covered by the watchdog, not
  observed.
- **The liveness test's docstring** still says the `/healthz` route is "the single exception"; `test_principal_free_routes.py`
  now holds the true set. The docstring was left as it is (not this part's file).
- **Gaps found and fixed in review:**
  - the CORS layer's `Vary: Origin` is allowed by the header test only with that exact value;
  - the TH3 plant first used a name `app.py` does not import, so it would have gone red by `NameError`, the wrong
    reason (rule 15). It was corrected before it was run.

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
- **Fixed for this part:** the ten `reference_render/*/MANIFEST.json` conflicts. The renders were regenerated with `tools.reference_render --write` (`--check`: 0 differences), not chosen by hand.
