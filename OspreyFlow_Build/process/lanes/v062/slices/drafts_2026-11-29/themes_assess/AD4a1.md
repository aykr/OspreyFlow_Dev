# Slice AD4a1 · AD4 · Admin › Themes, the Conduit's store: `appearance.yaml` in a volume of its own, `GET /v1/appearance` before sign-in and `PUT /v1/appearance` behind `administer_system` (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`, the merge of SE4c), on the owner's answers of
29 November to the AD4 decision draft (`slices/drafts_2026-11-25/AD4_DECISION_DRAFT.md`), every question (a). No row in
`slices.tsv`. **Re-read every citation before cutting:** lines move. **Size M.** The gap paper's AD4a1
(`drafts/gap-2026-11-28:…/GOVUK_GAP.md` §4, stream T in §7).

- **Build id:** AD4. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AD4-0, **the owner's**: `AD4_0_ADR152_AMENDMENT.diff` (ADR-152 Amendment 6, decision 14 and X8) applied, its
  reservation row on main. **This part changes the Conduit** (new routes under X8): every route gets its access-control
  test first (rule 4), each shown red with a planted fault at the real call site (rule 15).
- **A Conduit part, not a page.** No `apps/pages` and no `apps/workspace` file changes here.

## What

1. **The model.** `packages/schemas/appearance.py` (new): `ThemesSettings`, the Themes keys only (`service_name`,
   `organisation`, `phase`, `banner_text`), `extra="forbid"`, each field with the same type, limit and validator as
   `AppearanceConfig` (`packages/schemas/deployment.py:1709`; `service_name` :1722, `organisation` :1727, `phase` :1732,
   `banner_text` :1736, one line of at most 200 characters, `_one_line` :1769-1775). **One set of validators, shared**:
   `AppearanceConfig` takes the four fields from `ThemesSettings` (by inheritance or a shared annotated type), so that
   `osprey.yaml` and the file are held to the same limits and cannot drift. AD4a2 adds the logo's fields and AD4e the
   wider list's to the same model.
2. **The store.** `services/api/appearance_admin.py` (new), on `services/api/map_admin.py`'s pattern:
   - `APPEARANCE_FILE = "appearance.yaml"`, `DEFAULT_SETTINGS_DIR = "/run/osprey/appearance-settings"`, the folder from
     `OSPREY_APPEARANCE_SETTINGS_DIR` (as `MapSettingsFile.from_env`, `map_admin.py:139-140`);
   - written by a private atomic write (a temporary file `600` from the moment it exists, then `os.replace`), as
     `_write_private` does (`map_admin.py:120-131`); **not imported from `map_admin`**: it moves to a small shared module
     (`services/api/settings_file.py`) that both import, behaviour unchanged for Maps, with `test_map_admin.py` run in the
     checks;
   - one change at a time under `_Exclusive` (`services/api/model_admin.py:811`, `fcntl.flock` :827) on
     `.appearance.lock` beside the file, as `map_admin.py:570` does; the file **read afresh under the lock** before each
     change;
   - **what is in force** (`AppearanceAdmin.in_force()`): when the file exists, the file's Themes keys, whole; a key the
     file leaves out takes the model's default, never `osprey.yaml`'s; when it does not, `osprey.yaml`'s
     `appearance:` Themes keys. **`brand` and `govuk_identity` always from `osprey.yaml`** (`OSPREY_CONFIG_PATH`,
     `services/api/config.py:289`, mounted read-only at `/app/osprey.yaml`, `harness/render.py:1215`);
   - a file that does not validate (restored or edited by hand) is not served: `osprey.yaml`'s Themes keys are, and the
     log says why in words, as `MapAdmin._fresh` does for maps (`map_admin.py:580-594`).
3. **`GET /v1/appearance`**, **no sign-in**: no `PrincipalDep`, no right. It answers `AppearanceTold`, a model whose
   fields are the fixed list: `brand`, `govuk_identity` (Amendment 6 point 7, **[for approval]** in the diff),
   `service_name`, `organisation`, `phase`, `banner_text` (left out when unset, as `told()` leaves it, :1777-1786).
   Nothing else: never the file's path, whether the file exists, who changed it or when. `Cache-Control: no-cache` (the
   page service caches it itself, AD4c). The logo's address and digest join in AD4a2, the wider list in AD4e, each with
   the key-list test changed in the same part.
4. **`PUT /v1/appearance`**, behind `administer_system` (`packages/schemas/rights.py:98`), in the `app.py` form of the Maps
   routes (`dependencies=[Depends(require_right(Right.ADMINISTER_SYSTEM))]`, as `_MANAGE_GEOSPATIAL`,
   `services/api/app.py:9905`, `require_right` :2761). The body is the whole Themes set (`ThemesSettings`), never a part:
   the file is replaced whole. It answers the new `AppearanceTold`.
   - **A body naming `brand` or `govuk_identity` is refused in words** (422 `appearance_refused`, the field named, the
     sentence "The brand and the GOV.UK identity are set when the deployment is set up, not here."), and nothing is
     written. Any other unknown key is refused by `extra="forbid"` in the same shape.
   - **Audit:** AD4a2 writes the general audit row; AD4a1 writes none yet and says so in the route's docstring (the case
     table below has no audit case). **[conductor]** If the conductor wants no unaudited write on main even between two
     merges, AD4a1 and AD4a2 merge as one unit (the owner's chain rule, `RULINGS.md`, 29 November, about 07:35, item 1).
5. **The volume.** `harness/render.py`: `APPEARANCE_SETTINGS_PATH = "/run/osprey/appearance-settings"` beside
   `MAP_SETTINGS_PATH` (:263); `api_environment["OSPREY_APPEARANCE_SETTINGS_DIR"]` beside :1176; the compose mount beside
   :1251; the named volume beside :1410; `harness/cluster.py`'s `SHARED_VOLUMES` gains `"appearance-settings":
   "appearance-settings"` beside :107 (every Conduit replica shares it). Backup and restore are AD4a2's.
6. **The routes' words in the spec** (rule 11): `spec/03_CONDUIT_MIDDLEWARE.md`'s route list gains the two routes beside
   *Admin › Maps*' (:1432-1438), and **its sentence at :82** ("no page of this API answers without sign-in except
   `/healthz`") gains `GET /v1/appearance` (and AD4a2's logo), citing ADR-152 X8 and Amendment 6.

## What exists today (read at `cb78fbec1`)

- **Nothing of it in the Conduit:** no "appearance" in `services/api/` (a grep finds none). The appearance is read only by
  the harness: `render_glass_settings` (`harness/site.py:519`, `"appearance": config.appearance.told()` at :548) into
  `glass.json`, written at `harness/render.py:2205`, mounted as `/deployment.json` at :1160.
- **Every route but one takes a principal.** `liveness_route` (`app.py:9380`) says it is "the single exception"
  (:9385-9392); `spec/03:82` says the same of the API's pages. **No test pins that set.** `tests/services/api/
  test_route_rights.py` maps each route to its right (`ROUTE_RIGHTS` :29, `None` for a signed-in-only route, e.g.
  `liveness_route` :247; the check `test_every_route_names_the_right_the_table_gives_it` :585-587) but does not tell
  "signed in, no right" from "no sign-in at all". `test_liveness_route.py:31-33` proves only liveness answers with no
  principal override.
- **The pattern:** `services/api/map_admin.py` (header :1-23; `SETTINGS_FILE` :76; `DEFAULT_SETTINGS_DIR` :78; `_write_private`
  :120-131; `_Exclusive` imported :67, held :570; what is in force, `config()` :601-605). Its access test:
  `tests/services/api/test_map_admin_routes.py:149` (`test_every_maps_route_refuses_a_principal_without_manage_geospatial`,
  403 `right_required` and nothing written, :156-160). **No race test exists for maps**; the nearest is
  `tests/services/api/test_model_admin_routes.py:625-643` (two administrators, two replicas, or the command line).
- `ADMINISTER_SYSTEM` (`rights.py:98`), in `ADMIN` (:129-131) and `ADMINISTRATION_RIGHTS` (:179-180).

## Questions (the proposal first; none is the owner's kind beyond AD4-0)

1. **The `PUT`'s body.** (a) **The whole Themes set, replacing the file whole** (Amendment 6 point 3: "no key-by-key
   overlay"); a key left out takes its default, and the form (AD4b) always sends every key. (b) A `PATCH` of named keys:
   not proposed (it would make "which value is in force" depend on the file's history).
2. **A file that does not validate.** (a) **`osprey.yaml`'s Themes keys are served and the log says why**, as Maps does
   (`map_admin.py:580-594`), and the next `PUT` replaces the file. (b) The route answers 503: not proposed (every page,
   before sign-in as well, would lose its names).
3. **Where `_write_private` lives.** (a) **A shared module both import**, Maps unchanged. (b) `appearance_admin` imports it
   from `map_admin`: not proposed (two owners' files coupled through a private name).
4. **The 30-second cache.** (a) **Not the Conduit's**: each `GET` reads the file's stamp, as `MapAdmin._fresh` does
   (`map_admin.py:579-594`), so a change is seen at once by every replica; the page service caches (AD4c).

## Round 1's steps

1. **The scenario first (ADR-152 decision 12):** write Scenario TH's Conduit rows TH1 to TH10 in `spec/08` (where, below);
   the GOV.UK rows follow in AD4b.
2. Write the acceptance tests and show each red on main (the routes do not exist), and each access-control case red again
   with its planted fault once the route exists.
3. `packages/schemas/appearance.py`; `AppearanceConfig` reading its four fields from it, its own tests unchanged
   (`tests/harness/test_banner_text.py` and `tests/harness/test_govuk_identity_switch.py` run in the checks).
4. `services/api/settings_file.py`, `services/api/appearance_admin.py`, the two routes and their rights-table lines.
5. The render: the volume and the variable, `tests/harness/test_appearance_settings_render.py` (new, modelled on
   `test_map_settings_render.py`); the reference renders re-recorded only where the volume appears, and the difference
   reported line by line.
6. `spec/03` (step 6 of What). Run the checks; ruff and mypy by hand on every changed file; report every refusal's words.

## Acceptance test

`OspreyFlow_Build/tests/services/api/test_appearance_routes.py` (new), `test_appearance_admin.py` (new, the store),
`test_principal_free_routes.py` (new) and `tests/harness/test_appearance_settings_render.py` (new). Pure: the store on a
temporary folder, `osprey.yaml` a fixture file, the stores' ports pinned to 9. Red on main: no route, no module.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| TH1 | **Access control, the write:** `PUT /v1/appearance` by a signed-in person without `administer_system` (X8's `test_only_a_holder_of_administer_system_changes_the_appearance`) | 403 `right_required`, `right: administer_system`; the file not created; its stamp unchanged | the route's `require_right` removed |
| TH2 | **Access control, the write, unsigned:** `PUT` with no bearer, and with a bearer the Conduit does not know | 401; nothing written | the route declared without a principal, like the `GET` |
| TH3 | **Access control, the read** (X8's `test_the_public_appearance_read_carries_only_the_presentational_settings`): `GET` with no bearer, with an unknown bearer, and as a holder of `administer_system` | the same body for all three, its keys exactly the fixed list (written in the test, not read from the model) | the whole file returned (the planted file holds a key the list does not, as a hand edit would) |
| TH4 | **Access control, nothing about who or when** (`test_the_public_appearance_read_names_no_person_and_no_time`) | no person, no time, no path, nothing saying whether the file exists, in the body or the headers | a `changed_at` field, or a `Last-Modified` header, added to the answer |
| TH5 | **Only these routes answer with no principal** (`test_only_these_routes_answer_without_a_principal`): every route of the app, walked by its dependencies | the set is exactly `liveness_route` and `get_appearance_route` (`readiness_route` takes a principal, `app.py:9372`) | a second route declared without `PrincipalDep` (the test plants one on a copy of the app) |
| TH6 | A `PUT` naming `brand` (X8's `test_the_brand_cannot_be_changed_through_the_themes_route`), or `govuk_identity` (`test_the_govuk_identity_cannot_be_changed_through_the_themes_route`) | 422 `appearance_refused`, the field named, the sentence of What 4; the file unchanged | the key let through to the file; the key dropped silently and the rest written |
| TH7 | A `PUT` with `phase: gamma`, a banner of 201 characters or with a line break | 422 with the field's words; nothing written | the model's validator not shared with `AppearanceConfig` (the test checks both reject the same values) |
| TH8 | The first `PUT` (`test_the_appearance_file_replaces_osprey_yamls_themes_keys_whole`), then a `PUT` leaving `banner_text` out | the file holds every Themes key; `osprey.yaml`'s Themes keys no longer read (the test changes them and sees no change); `brand` and `govuk_identity` still `osprey.yaml`'s; the left-out banner is absent, not `osprey.yaml`'s | a key-by-key overlay (the banner falls back to `osprey.yaml`'s) |
| TH9 | The file's mode and the write (`test_the_appearance_file_is_written_atomically_and_600`) | `600`; a write interrupted after the temporary file leaves the old file whole | `0o644`; a write straight into the file |
| TH10 | **Two changes at once** (`test_two_changes_at_once_are_both_applied_one_after_the_other`): two `AppearanceAdmin`s on one folder (two replicas), each change held at a barrier inside the lock by the test | the second waits for the first, reads the file as the first left it, and both are applied in turn | the lock removed (the second's read happens before the first's write: shown by the test's barrier, not by chance, as PL4d3f forced its race) |
| TH11 | A file that does not validate (a hand edit) | `osprey.yaml`'s Themes keys served; one log line in words | a 500 on every `GET` |
| TH12 | The render (`test_appearance_settings_render.py`) | the volume and `OSPREY_APPEARANCE_SETTINGS_DIR` on the Conduit in compose; in `SHARED_VOLUMES` for cluster; absent where no Conduit is rendered | the volume mounted on a second service |

## Checks

```
tests/services/api/test_appearance_routes.py tests/services/api/test_appearance_admin.py
tests/services/api/test_principal_free_routes.py tests/harness/test_appearance_settings_render.py
tests/services/api/test_route_rights.py tests/services/api/test_map_admin.py tests/services/api/test_map_admin_routes.py
tests/services/api/test_liveness_route.py tests/schemas/test_rights.py tests/harness/test_map_settings_render.py
tests/harness/test_banner_text.py tests/harness/test_govuk_identity_switch.py
tests/test_doc_citations_check.py tests/test_test_file_coverage_check.py
```

The stores' ports pinned to 9; `ruff check .`; mypy on the changed modules as the Conduit's checks run it. Each new
Python test reads named files and walks no folder, so none should need a `scan_map.tsv` row (the conductor confirms).

## Where its scenario goes

`spec/08_ACCEPTANCE_SCENARIOS.md`: a new **Scenario TH — Admin › Themes: the appearance settings, read before sign-in and
changed by an administrator (slices AD4a1, AD4a2, AD4b, AD4c and AD4e, the Conduit and the GOV.UK tree)**, **directly
after Scenario AM** (`## Scenario AM` at :821, before `## Scenario TS` at :849). No part on main or on the other drafting
branches (`drafts/2026-11-28`, `drafts/admin-frame`, `drafts/graph-rest`, `drafts/reports-alerts`, `drafts/studio`,
`drafts/studio-editor`) inserts a section directly after AM. **For the conductor:** the reports drafts add rows inside
AM's table (GR3c, GR3d): check the hunks with `git merge-tree` when both are cut. Stream T's later parts add rows inside
TH.

## Files it edits in place

`packages/schemas/deployment.py` (`AppearanceConfig`'s four fields); `services/api/app.py` (two routes);
`services/api/map_admin.py` (one import, `_write_private` moved); `harness/render.py`, `harness/cluster.py` (the volume);
`tests/services/api/test_route_rights.py` (two lines); `spec/03_CONDUIT_MIDDLEWARE.md` (:82 and the route list);
`spec/08` (TH). **No other stream edits these files' lines**, but AD3t (Maps' prefetch) and the dataset parts touch
`app.py` elsewhere: union by hunk, checked with `git merge-tree` at cut.

## Out of scope

The logo, the audit, the command line, backup and restore, the operator's sentence (AD4a2); the GOV.UK page (AD4b); both
front ends reading the route (AD4c); the wider list (AD4e); the sign-in page (Amendment 6 point 8, AD4a2's command line);
`brand` and `govuk_identity` as anything but facts read from `osprey.yaml`.

## Proposed slices.tsv row

Ten columns, as `scripts/slice_line/common.py:51` names them, tab-separated, in the form of SE4b's row:

```tsv
AD4a1	AD4	Admin › Themes, the Conduit's store: appearance.yaml (600) in a volume of its own, GET /v1/appearance before sign-in with the presentational keys only, PUT /v1/appearance behind administer_system replacing the file whole and refusing brand and govuk_identity in words; one change at a time under a lock; the routes that answer with no principal pinned (ADR-152 Amendment 6; the owner's answers of 29 November 2026; draft drafts_2026-11-29/themes_assess)	-	2	lane/slice-AD4a1	full	OspreyFlow_Build/tests/services/api/test_appearance_routes.py,OspreyFlow_Build/tests/services/api/test_appearance_admin.py,OspreyFlow_Build/tests/services/api/test_principal_free_routes.py,OspreyFlow_Build/tests/harness/test_appearance_settings_render.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/harness/test_appearance_settings_render.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/harness/test_appearance_settings_render.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py ../OspreyFlow_Build/tests/services/api/test_map_admin.py ../OspreyFlow_Build/tests/services/api/test_map_admin_routes.py ../OspreyFlow_Build/tests/services/api/test_liveness_route.py ../OspreyFlow_Build/tests/schemas/test_rights.py ../OspreyFlow_Build/tests/harness/test_map_settings_render.py ../OspreyFlow_Build/tests/harness/test_banner_text.py ../OspreyFlow_Build/tests/harness/test_govuk_identity_switch.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/test_test_file_coverage_check.py && UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a1 uv run --frozen ruff check .
```

The `after` column is `-` because AD4-0 is the owner's diff, not a row: **the conductor cuts this row only once the diff
is applied** (the reservation check would otherwise fail on a heading the row's docstrings cite).
