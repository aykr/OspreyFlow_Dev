# Slice AD4a2 · AD4 · Admin › Themes, the Conduit's second half: the logo checked, kept and served; every change audited; the command line, `reset` and the operator's sentence; backup and restore (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), on the owner's answers of 29 November to the
AD4 decision draft, every question (a). No row in `slices.tsv`. **Re-read every citation before cutting.** **Size M.** The
gap paper's AD4a2 (§4).

- **Build id:** AD4. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AD4a1. **This part changes the Conduit** (two new routes and one more public read under X8): each route's
  access-control test first (rule 4), red with its planted fault at the real call site (rule 15).
- A Conduit and harness part. No `apps/pages` and no `apps/workspace` file changes here.

## What

1. **The logo routes** (Amendment 6 point 5, the owner's answer 4):
   - **`PUT /v1/appearance/logo`**, behind `administer_system`: the body is the file's bytes, its `Content-Type`
     `image/png` or `image/svg+xml`. The route reads at most 256 KB + 1 byte and refuses past 256 KB before parsing
     (413, in words). **Checks, each refused in words naming the reason (422 `appearance_logo_refused`), the logo in
     force left as it was:**
     - the bytes are what the type says: a PNG's signature and `IHDR` chunk, read by the hand-rolled header reader
       the site plans already use (`image_dimensions`, `packages/geo/image_dimensions.py:37`, PNG and JPEG; a JPEG is
       then refused here, as not PNG or SVG; no image library is a dependency); an SVG parsed by `defusedxml` (already a dependency, `OspreyFlow_Core/pyproject.toml:30-32`; used at
       `services/api/tier4_registration.py:56`) with document type declarations and entities forbidden;
     - at most 2,000 by 2,000 pixels: a PNG's `IHDR` width and height; an SVG's `width` and `height`, else its `viewBox`,
       and an SVG with none of them refused (Amendment 6 point 5, **[for approval]**);
     - an SVG holding, at any depth, a `script` element, an attribute whose local name begins `on` (any case), a
       `foreignObject`, or an `href` or `xlink:href` whose value is not a same-document fragment (`#` then a name);
     - the `Content-Type` and the bytes agree (a PNG sent as `image/svg+xml` is refused).

     The checked bytes are written beside the file as `appearance-logo.png` or `appearance-logo.svg` (the other removed),
     by the same private atomic write as the file (AD4a1's `settings_file.py`), under the same lock. The file records the
     logo's kind and SHA-256 digest; the bytes are never in the file.
   - **`DELETE /v1/appearance/logo`**, behind `administer_system`: removes the logo; 404 in words when there is none.
   - **`GET /v1/appearance/logo`**, **no sign-in**: the bytes, with `Content-Type` the kind checked,
     `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`,
     and `Cache-Control: no-cache` with an `ETag` of the digest; 404 when there is none. Nothing is read from the request.
   - **`GET /v1/appearance`** gains `logo`: `{"address": "/v1/appearance/logo", "sha256": "…"}` when a logo is set, left out
     when not. The key-list test (AD4a1's TH3) changes in this part, with the planted fault re-run.
2. **The audit** (Amendment 6 point 9, the owner's answer 8): every change writes one row through the general audit
   (`AuditWriter.record`, `services/api/audit.py:251`; its columns :267-279):
   - `appearance_changed` for a `PUT /v1/appearance`: `resolved_query` holds `{"changed": {"<key>": {"old": …, "new": …}}}`
     for each key that changed, and nothing for one that did not;
   - `appearance_logo_changed` for a logo set or removed: `{"kind": "png"|"svg"|null, "sha256": "<new>"|null,
     "previous_sha256": …}`, **never the bytes**;
   - `appearance_reset` for the command line's `reset`;
   - the row is written after the file, inside the lock; if the audit cannot be written the route answers 503 and the
     change is undone (the file put back from the copy read under the lock), so no change stands without its row.
     AD4a1's `PUT` gains its row here.
3. **The command line** (Amendment 6 point 10, the owner's answer 9): `python -m services.api.appearance_admin`, on
   `map_admin`'s shape (`command_parser`, `map_admin.py:1306-1324`), each answer in fixed words, exit 0 or 1:
   - `show [--json]`: what is in force, and whether the file or `osprey.yaml` holds it, with the day the file last changed;
   - `reset --by <who>`: removes the file and the logo, so `osprey.yaml` is in force again; audited `appearance_reset`;
   - `logo <file> --by <who>` and `logo --remove --by <who>`: the same checks as the route.
   The command line's audit row names `--by` as its principal, as `grading.operator_reader` does
   (`services/api/grading.py:202-213`), prefixed `command-line:` so that a reader of the audit can tell it from a
   signed-in change.
4. **The operator's sentence** (**[for approval]** in Amendment 6 point 10: there is no `check` verb,
   `cli/ospreyflow/main.py:238-432`): `ospreyflow status` (`_status`, `main.py:1309`) runs `show --json` inside the
   Conduit's container (as `ospreyflow map` runs `MAP_PATH`, `cli/ospreyflow/maps.py:31`) and, when the file holds the
   Themes keys and `osprey.yaml`'s differ from them, says: "osprey.yaml's appearance is not in force: Admin › Themes
   changed it on <day>. To put osprey.yaml back in charge: ospreyflow appearance reset." A thin verb
   `ospreyflow appearance show|reset` wraps the module, as `ospreyflow map` wraps `map_admin` (`main.py:366-373`).
5. **Backup and restore**, as `maps.yaml` is:
   - `harness/backup.py`: `APPEARANCE_FILES_IN_CONDUIT` beside `MAPS_FILE_IN_CONDUIT` (:907), `backup_appearance_files`
     beside `backup_maps_file` (:910, called :980), into `config/appearance/`; a fresh deployment with no file backs up
     nothing and says so (as `tests/harness/test_backup_fresh_deployment.py:44-47` proves for maps);
   - `harness/restore.py`: `restore_appearance_files` beside `restore_maps_file` (:701-725), each file written private and
     renamed into place;
   - `harness/cloud_platform_backups.py`: `{"name": "shared-appearance-settings", "subPath": "appearance-settings"}`
     beside :341.

## What exists today (read at `cb78fbec1`)

- After AD4a1 (not yet built): the store, `GET` and `PUT /v1/appearance`, the volume.
- **No logo setting anywhere** (`packages/schemas/deployment.py`, the harness, the Conduit, the command line), as decision 14
  itself found (`spec/06_DECISIONS.md` about :41190-41193).
- **The Conduit sets no `X-Content-Type-Options` and no `Content-Security-Policy` anywhere** (a grep of `services/api`);
  the one route that sends a file, `read_guide_route` (`app.py:20797-20818`), sets `Cache-Control: private, no-store`
  (:20811) through `FileResponse`.
- The Conduit's one `UploadFile` route, `create_site` (`app.py:10295-10330`, "First `UploadFile` route in the Conduit",
  :10309), reads the whole upload with no limit in the route (a limit at the front proxy was not checked) (`data = await image.read()`, :10314; it calls no `max_upload_bytes`, the
  helper at `services/api/ingest_sources.py:224`). **This part does not copy that shape**; it reads a bounded raw body.
  (Recorded for the conductor in the INDEX: the route itself bounds no site image.)
- The general audit writer's row (`audit.py:267-279`: `recorded_at, principal_id, action, investigation_id,
  resolved_query, result_cardinality, justification, org_unit`); Maps and Models keep audit tables of their own
  (`map_admin.py:265-275`, `model_admin.py:1518-1535`), which the owner's answer 8 does not follow.
- Backup and restore of the maps file: `harness/backup.py:907-910`, `:980`; `harness/restore.py:701-725`;
  `harness/cloud_platform_backups.py:341`; tests `tests/harness/test_map_settings_backup.py`,
  `test_backup_fresh_deployment.py`.
- **`ospreyflow check` does not exist.** The verbs are `doctor` (the machine's prerequisites, `main.py:238`), `status`
  (each service's state, `main.py:302`, `_status` :1309), and others; nothing says that `maps.yaml` overrides `osprey.yaml`
  either.

## Questions (the proposal first)

1. **(owner) Where the operator's sentence goes.** The answer names `ospreyflow check`, which does not exist. (a) **In
   `ospreyflow status`**, which reads the running deployment (Amendment 6 point 10, [for approval]). (b) A new
   `ospreyflow check` verb for this one sentence. (c) In `ospreyflow doctor`, which today checks the machine, not the
   deployment.
2. **(owner) The three [for approval] points of Amendment 6 point 5** (an SVG's DOCTYPE and entities refused; an SVG's
   size from `width`/`height` else `viewBox`, none refused; the logo set by Admin and the command line only). This part
   builds them as written; each is a sentence in the diff the owner may strike before applying it.
3. **The logo's body.** (a) **Raw bytes with their `Content-Type`**, bounded before parsing: one shape for the page service
   (AD4b) and the command line. (b) A multipart `UploadFile`: not proposed (a second parser, and today's one such route has
   no size limit).
4. **An audit that cannot be written.** (a) **The change is undone and the route answers 503**, so no change stands
   without its row (Amendment 6 point 9: "every change"). (b) The change stands and the log says so: not proposed.
5. **The command line's principal in the audit.** (a) **`command-line:<--by>`**, as grading's operator reads
   (`grading.py:202-213`). (b) A row with no principal: the general audit's `principal_id` is not optional.

## Round 1's steps

1. TH's rows for this part, in place after AD4a1's (TH13 on).
2. The tests red on main and on AD4a1's tip; each access case red again with its fault once the route exists.
3. The logo's checks as a pure module (`services/api/appearance_logo.py`), with a table of planted files; the routes; the
   audit; the command line and its `ospreyflow appearance` verb; `status`'s sentence; backup and restore.
4. `spec/03`'s route list gains the three logo routes, and its :82 sentence the logo's `GET`. (`spec/05_DEPLOYMENT.md`
   names no settings file in what is backed up, not even `maps.yaml`, so it is not edited.)
5. Run the checks; ruff and mypy by hand on every changed file; report every refusal's words.

## Acceptance test

`OspreyFlow_Build/tests/services/api/test_appearance_logo.py` (new), new cases in `test_appearance_routes.py`,
`tests/services/api/test_appearance_audit.py` (new), `tests/services/api/test_appearance_commands.py` (new),
`tests/harness/test_appearance_settings_backup.py` (new, modelled on `test_map_settings_backup.py`) and
`tests/cli/test_status_says_the_appearance_file_overrides.py` (new). Red on main and on AD4a1.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| TH13 | **Access control, the logo's writes:** `PUT` and `DELETE /v1/appearance/logo` by a signed-in person without `administer_system`, and unsigned | 403 `right_required` and 401; the logo unchanged; no audit row | the route's `require_right` removed; the route declared with no principal |
| TH14 | **Access control, the logo's read:** `GET /v1/appearance/logo` with no bearer, an unknown bearer, and as an administrator | the same bytes and headers for all three; 404 for all three when there is none | a `Vary: Authorization`, or the bytes only to a signed-in caller |
| TH15 | **Only these routes answer with no principal** (AD4a1's TH5, extended) | `liveness_route`, `get_appearance_route`, `get_appearance_logo_route`, nothing else | the `DELETE` declared without a principal |
| TH16 | A logo that is neither PNG nor SVG (a GIF; a PNG sent as SVG), over 256 KB (256 KB + 1), or over 2,000 pixels either way (X8's `test_a_logo_that_is_not_png_or_svg_or_is_over_the_limit_is_refused_in_words`) | 413 or 422 in words naming the reason; the logo in force unchanged | each check removed in turn; the size read after parsing the whole body |
| TH17 | An SVG with `onload` on a nested `<g>`, `OnClick` on a `<rect>`, a `<script>` inside a `<defs>`, a `<foreignObject>`, `href="https://…"` and `xlink:href="data:…"` on a nested `<use>`, a DOCTYPE with an entity (`test_an_svg_logo_with_a_script_an_on_attribute_a_foreign_object_or_an_outside_href_is_refused`) | each refused in words naming what it holds | each check removed in turn, **each planted where a real upload carries it, inside nested elements, not at the root** (rule 15) |
| TH18 | An SVG with `href="#a"` on a `<use>`, and a PNG of 2,000 by 2,000 | accepted | a check that refuses every `href` (the test proves the fragment passes) |
| TH19 | The logo served (X8's `test_the_logo_is_served_with_nosniff_and_a_policy_of_its_own`) | the content type checked, `nosniff`, the policy exactly, the digest's `ETag` | the `nosniff` header dropped; the type taken from the request's `Accept` |
| TH20 | `GET /v1/appearance` with a logo | `logo.address` and `logo.sha256` (of the bytes served); no path on disk | the file's path in the answer |
| TH21 | Every change (X8's `test_every_appearance_change_is_audited_with_who_made_it`): a `PUT`, a logo set, a logo removed, a `reset` | one row each, with who, when, the action, the keys changed with old and new values (only those that changed), the logo's digest; **never the logo's bytes** (the test searches every column for them, base64 and hex too) | the audit call removed; the bytes written into `resolved_query` |
| TH22 | The audit cannot be written (the writer raises) | 503; the file and the logo as they were before | the write left in place |
| TH23 | Two logo changes at once, one each from the route and the command line (the test's barrier inside the lock) | both applied in turn; the file's digest is the last logo's | the logo written outside the lock |
| TH24 | Backup then restore (`test_the_appearance_file_and_the_logo_come_back_byte_for_byte_from_a_backup`) | the file and the logo byte for byte, `600`; a fresh deployment backs up nothing and says so | the volume left out of `backup.py`; the restore writing in place, not by rename |
| TH25 | `ospreyflow status` with the file present and `osprey.yaml` different (`test_status_says_when_the_appearance_file_overrides_osprey_yaml`) | the sentence of What 4, with the day | the comparison removed; the sentence said when they agree |
| TH26 | `reset --by test-operator` (`test_reset_puts_osprey_yaml_back_in_force_and_is_audited`) | the file and the logo gone; `GET` answers `osprey.yaml`'s keys; one `appearance_reset` row naming `command-line:test-operator` | the audit call removed |

## Checks

AD4a1's list, with these added: `tests/services/api/test_appearance_logo.py`, `test_appearance_audit.py`,
`test_appearance_commands.py`, `tests/harness/test_appearance_settings_backup.py`,
`tests/harness/test_map_settings_backup.py`, `tests/harness/test_backup_fresh_deployment.py`,
`tests/harness/test_backup_whole_deployment.py`, `tests/cli/test_status_says_the_appearance_file_overrides.py`. The
conductor confirms the `tests/cli/` folder's scan-map row (the new file walks no folder).

## Where its scenario goes

**Scenario TH's rows, in place, after AD4a1's** (TH13 to TH26).

## Files it edits in place

`services/api/app.py` (three routes); `services/api/appearance_admin.py` (AD4a1's); `harness/backup.py`,
`harness/restore.py`, `harness/cloud_platform_backups.py`; `cli/ospreyflow/main.py` (the `appearance` verb, `_status`);
`spec/03`; `tests/services/api/test_route_rights.py` (three lines). `cli/ospreyflow/main.py` is also touched
by any part that adds a verb: union by hunk.

## Out of scope

The page that uploads the logo (AD4b); drawing it (AD4c); the sign-in page (AD4c); the wider list (AD4e); a logo named
in `osprey.yaml` (withdrawn by Amendment 6 point 5, [for approval]).

## Proposed slices.tsv row

```tsv
AD4a2	AD4	Admin › Themes, the Conduit's second half: the logo (PNG or SVG, 256 KB, 2,000 by 2,000, an SVG refused for script, on-attributes, foreignObject, an outside href or a DOCTYPE) kept beside the file and served before sign-in with nosniff and its own policy; every change audited in the general audit with the logo's digest, never its bytes; python -m services.api.appearance_admin show, reset and logo; ospreyflow status says when the file overrides osprey.yaml; backup and restore (ADR-152 Amendment 6; draft drafts_2026-11-29/themes_assess)	AD4a1	2	lane/slice-AD4a2	full	OspreyFlow_Build/tests/services/api/test_appearance_logo.py,OspreyFlow_Build/tests/services/api/test_appearance_audit.py,OspreyFlow_Build/tests/services/api/test_appearance_commands.py,OspreyFlow_Build/tests/harness/test_appearance_settings_backup.py,OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_logo.py ../OspreyFlow_Build/tests/services/api/test_appearance_audit.py ../OspreyFlow_Build/tests/services/api/test_appearance_commands.py ../OspreyFlow_Build/tests/harness/test_appearance_settings_backup.py ../OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py	cd OspreyFlow_Core && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_logo.py ../OspreyFlow_Build/tests/services/api/test_appearance_audit.py ../OspreyFlow_Build/tests/services/api/test_appearance_commands.py ../OspreyFlow_Build/tests/harness/test_appearance_settings_backup.py ../OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py ../OspreyFlow_Build/tests/harness/test_map_settings_backup.py ../OspreyFlow_Build/tests/harness/test_backup_fresh_deployment.py ../OspreyFlow_Build/tests/harness/test_backup_whole_deployment.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/test_test_file_coverage_check.py && UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4a2 uv run --frozen ruff check .
```
