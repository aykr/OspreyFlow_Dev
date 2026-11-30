# AD4a2 · away report · Admin › Themes, the Conduit's second half: the logo, the audit, the command line, backup and restore

**Branch** `away/AD4a2`, cut from `away/AD4a1` at `58dc038d4`. Built on 29 November 2026 by an away build session on the
server's build account. Nothing was pushed, rebased or merged. Brief:
`drafts/themes-assess:…/drafts_2026-11-29/themes_assess/AD4a2.md`. Decision record: ADR-152 Amendment 6, points 5, 9 and
10, with the owner's T-1 (a) of 29 November. Its three logo points for approval were accepted, and were built **as
written, never narrower**.

## What was built

- **The logo's checks** (`services/api/appearance_logo.py`, new, pure). It is one function, `checked_logo(bytes,
  content_type)`, run by the route, by the command line, and again on every read of a stored logo.
  - **Size:** at most 256 KB, judged first (413), before anything is parsed.
  - **Type:** `image/png` or `image/svg+xml` only, and the bytes must be that kind.
  - **A PNG** is read by its signature and an `IHDR` that must be the first chunk. No image library is used.
  - **An SVG** is parsed by `defusedxml` with `forbid_dtd`, `forbid_entities` and `forbid_external`, so the parser
    fetches and expands nothing. It is refused if, **at any depth**, it holds:
    - a `script` element, in any namespace;
    - an attribute whose local name begins `on`, in any case and any namespace;
    - a `foreignObject`;
    - an `href` or `xlink:href` that is not `#name`;
    - **an animation (`set`, `animate`, …) whose `attributeName` is `href` or begins `on`**;
    - **a processing instruction** (beyond the XML declaration; ElementTree drops these as it parses, so they are
      looked for in the bytes).
  - **The SVG's size** is its `width` and `height` in pixels (a bare number or `px`), else its `viewBox`. With
    neither, it is refused; a size in other units is refused in words. Fractional pixels round up.
  - **Dimensions:** at most 2,000 by 2,000, and at least 1 by 1.
- **The logo's routes** (`services/api/app.py`):
  - `GET /v1/appearance/logo` takes **no principal**. It sends the checked bytes with their own type, `nosniff`, the
    amendment's policy exactly, `no-cache`, and an `ETag` of the digest. It reads nothing from the request.
  - `PUT` and `DELETE` are behind `administer_system`. `PUT` takes raw bytes with their `Content-Type`, **read no
    further than 256 KB and one byte** (`_bounded_body`, never `UploadFile`).
  - Refusals are `appearance_logo_refused` in words (413, 422, or 404 for "There is no logo to remove.").
  - `GET /v1/appearance` gains `logo: {address, sha256}` when one is set.
- **The store** (`services/api/appearance_admin.py`):
  - the file (`AppearanceHeld`, new in `schemas/appearance.py`) is the Themes keys plus `logo: {kind, sha256}`, never
    the bytes;
  - the logo sits beside the file (`appearance-logo.png` or `.svg`, `600`, by the shared private write, now
    `write_private_bytes` too). Setting one removes the other kind.
  - **The first change, a logo included, writes every Themes key as in force**, so uploading a logo never changes the
    names.
  - **A stored logo is served only while its bytes match the recorded digest and pass the checks again**, so a logo
    put on the volume by hand, or a file edited to record a planted SVG's digest, is not served (logged in words).
- **The audit** (point 9). Each change writes one row through `AuditWriter.record`:
  - `appearance_changed` holds `{"changed": {key: {old, new}}}` for only the keys that changed, old being what was in
    force;
  - `appearance_logo_changed` holds `{kind, sha256, previous_sha256}`;
  - `appearance_reset` holds `{previous, previous_logo_sha256}`.

  **The row is written inside the lock, after the files.** If it cannot be written, every file is put back from the
  copy read under the lock, and the route answers 503 `audit_unavailable`.
- **The command line** (`python -m services.api.appearance_admin`):
  - `show [--json]`;
  - `reset --by <who>`;
  - `logo <file> --by <who>` and `logo --remove --by <who>`.

  Each answer is in fixed words; exit 0, or 1 when refused. The audit names `command-line:<who>`. **`ospreyflow
  appearance show|reset`** wraps it inside the Conduit's container, as `ospreyflow map` does. **`ospreyflow status`**
  asks `show --json` when the Conduit is running and prints the amendment's sentence when the file is in force and its
  Themes keys differ from this folder's `osprey.yaml`. It says nothing when they agree, when `osprey.yaml` is in force,
  or when the Conduit cannot say.
- **Backup and restore:**
  - `harness/backup.py`'s `backup_appearance_files` reads each named file as base64 in the container (the logo is
    binary) and writes it `600` into `config/appearance/`, as the item `appearance`. It never reads the lock file, and a
    fresh deployment's set holds nothing.
  - `harness/restore.py`'s `restore_appearance_files` writes each file `600` beside its place and renames it over (the
    logo first, the file last), then removes a logo of a kind the set does not hold.
  - `harness/cloud_platform_backups.SHARED_PARTS` gains `shared-appearance-settings`. The runbook and both copies of
    the administration guide name it.
- **The spec:**
  - `spec/03`: the three logo routes, the §3.0a sentence (now three routes with no sign-in), and the `PUT`'s audit;
  - `spec/08`: TH13 to TH26.

## Red, then green

- **Red on AD4a1's tip** (`d9d39a317`, the tests alone, the logo module held out of the tree). Six files fail to
  import:
  - `appearance_logo` does not exist;
  - `command_parser` and `themes_of` are not in `appearance_admin`;
  - `AppearanceAdmin` takes no `audit`.
- **Green.** Both runs go through the d246 wrapper, from `OspreyFlow_Core`.
  - **First run:** AD4a1's whole check list, plus AD4a2's files, the backup and render tests, `cloud_platform_backup/`
    and the drift gate: **837 passed, 54 skipped**. The rest were:
    - the 3 known stack cases of `test_route_rights.py` (Postgres refused, as in AD4a1);
    - 4 in `test_cloud_platform_data_safety.py`, which pins the shared parts list and the runbook's words. I updated
      both, and changed the case's name from "three" to "four folders";
    - 44 `fixture 'rig' not found` errors in `cli/`. These come from collecting `tests/cli/` in one run with the other
      folders: **the same files pass on their own (52 passed)**.
  - **Re-run:**
    - `harness/test_cloud_platform_data_safety.py cloud_platform_backup test_admin_guide_copies.py
      test_doc_citations_check.py harness/test_reference_render.py`: **513 passed, 52 skipped**;
    - `cli/test_lifecycle.py cli/test_status_says_the_appearance_file_overrides.py cli/test_compose_lockout.py
      cli/test_map_verb.py`: **52 passed**.
  - **ruff** `check .` is clean.
  - **mypy** is clean on `packages/schemas/appearance.py`, `services/api/appearance_admin.py`, `appearance_logo.py`,
    `settings_file.py`, `app.py`, `harness/backup.py`, `restore.py` and `cloud_platform_backups.py`. `cli/` is not in
    CI's mypy; it shows 4 errors that were already there (`doctor.py:681`, `conduit_client.py:138`, `main.py:888`,
    `main.py:1349`), none on a line this part added.
- **Planted faults at the real call site** (`/tmp/ad4plant/plant.py`, each restored from git): **all 30 went red.**
  - **TH13:**
    - `require_right` removed from the logo `PUT`;
    - the `DELETE` declared with no principal (red in `test_only_these_routes_answer_without_a_principal`).
  - **TH14:** a `Vary: Authorization`.
  - **TH16:**
    - the size check removed;
    - **the whole body read before the size is judged**;
    - the pixel limit removed;
    - the type and the bytes not compared.
  - **TH17**, each check removed in turn: script, on-attribute, foreignObject, href, animation, DTD allowed,
    processing instruction, an SVG with no size passed, and **the checks run on the root alone** (red on the nested
    `onload`, so the nesting is what the table proves).
  - **TH18:** every `href` refused.
  - **TH19:**
    - `nosniff` dropped;
    - the type taken from `Accept`;
    - a stored logo not checked against its digest.
  - **TH20:** the path on disk in the answer.
  - **TH21:**
    - the audit call removed;
    - the bytes written into `resolved_query`.
  - **TH22:** the files not put back.
  - **TH23:** the logo written outside the lock.
  - **TH24:**
    - the volume left out of `backup.py`;
    - the restore writing in place, not by rename (red by the hard link that keeps the old bytes).
  - **TH25:**
    - the comparison removed;
    - the sentence never said.
  - **TH26:** the reset's audit removed.

## Files touched

New:
- `services/api/appearance_logo.py`
- `packages/schemas/generated/{AppearanceHeld,LogoRecord,LogoTold}.ts`
- `tests/services/api/test_appearance_{logo,audit,commands}.py`
- `tests/harness/test_appearance_settings_backup.py`
- `tests/cli/test_status_says_the_appearance_file_overrides.py`

Edited:
- `services/api/appearance_admin.py`, `settings_file.py` and `app.py`
- `packages/schemas/appearance.py` and its generated `AppearanceTold.ts` and `index.ts`
- `harness/backup.py`, `restore.py` and `cloud_platform_backups.py`
- `cli/ospreyflow/main.py`
- `deploy/RUNBOOK.md`, `docs/administration-guide.md` and `spec/10_ADMINISTRATION_GUIDE.md` (the same sentence in
  both guide copies)
- `spec/03` and `spec/08`
- AD4a1's test files, moved to the audited store
- `tests/services/api/test_route_rights.py`
- `tests/harness/test_backup_fresh_deployment.py` (its stand-in Docker answers the appearance read as empty)
- `tests/harness/test_cloud_platform_data_safety.py`
- `tests/cli/test_compose_lockout.py`
- the 8 cloud-platform reference files: only the added `- name: shared-appearance-settings` and
  `subPath: appearance-settings` lines, plus the manifests' digests

## Shared lists added to

- `ROUTE_RIGHTS`: the three logo routes.
- `REFERENCE_CATALOGUES`: `get_appearance_logo_route`.
- `test_principal_free_routes.WITHOUT_SIGN_IN`: the logo's `GET`.
- `cli/ospreyflow/main.VERBS`: `appearance`.
- `test_compose_lockout.VERBS`: `appearance show`.
- `cloud_platform_backups.SHARED_PARTS`.
- `generate_ts.ALL_MODELS`, through `schemas.appearance.ALL_MODELS`.

## Built to (a), for the owner to confirm

1. The brief's questions 3 to 5 as their (a): raw bytes with their type; a change whose audit row cannot be written is
   undone, with a 503; the command line's principal is `command-line:<who>`.
2. **Refusals beyond the amendment's list**, each the safer reading and never narrower:
   - an animation that sets an `href` or an `on` attribute;
   - a processing instruction;
   - an SVG `width` or `height` not in pixels;
   - a PNG whose first chunk is not `IHDR`;
   - a logo of 0 pixels.
3. **A stored logo is checked again as it is read, and must match its recorded digest.** Neither is stated in the
   amendment; both make "the logo is set through Admin and the command line only" hold for what is served.
4. **A logo set with no file yet writes the file with the Themes keys in force**, so the upload does not reset the
   names.
5. **`ospreyflow status` compares against this folder's `osprey.yaml`**, the file the operator edits, not the
   Conduit's rendered copy. It compares only the four Themes keys.
6. **`ospreyflow appearance reset` passes `--by` as the operator's account name**, so the audit reads
   `command-line:<account>`. `ospreyflow map` sends `cli:<account>`; the brief asked for `command-line:`.
7. **The words**, each this part's:
   - "The logo is larger than 256 KB."
   - "The logo must be a PNG (image/png) or an SVG (image/svg+xml)."
   - "The logo is not a PNG: its first bytes are not a PNG's." and "… its first chunk is not its header."
   - "The logo is not an SVG: it cannot be read as XML." and "… its root element is not svg."
   - "The logo holds a document type declaration or an entity, which is refused."
   - "The logo holds a processing instruction, which is refused."
   - "The logo holds a script element, which is refused." and "… a foreignObject element …"
   - "The logo holds an event attribute (<name>), which is refused."
   - "The logo links outside itself (href), which is refused: only a link to a part of the logo (#name) is allowed."
   - "The logo holds an animation that sets <name>, which is refused."
   - "The logo is <w> by <h> pixels: it must be at most 2,000 by 2,000."
   - "The logo has no size: …" (two forms) and "The logo's width and height must be in pixels."
   - "There is no logo." and "There is no logo to remove."
   - the command line's lines: "osprey.yaml's appearance is in force (again).", "There is nothing to reset: …", "The
     logo is in place: …", "The logo is removed.", "The audit could not be written, so nothing was changed."

## Of the owner's kind

None new. The logo's checks are as Amendment 6 states them, with the refusals above added and none removed.

## The stranger's review: gaps, and what could not be checked

- **Not checked:**
  - the three stack cases of `test_route_rights.py`;
  - a real backup and restore against containers: the shell commands are run for real, but against a folder;
  - the real `AuditWriter` against Postgres: a stand-in keeps its arguments and raises its `AuditWriteError`;
  - `ospreyflow status` against a real Conduit.
- **Not checked:** a browser opening the logo's address directly. The policy and `nosniff` are tested as headers. AD4c
  carries the policy through the page service.
- **Gaps found and fixed in review:**
  - the "type from Accept" plant first did nothing, so it was rewritten to use the header (rule 15);
  - the logo address's type (mypy);
  - one test asserted a shortened form of the refusal's words.
- **A finding for the conductor, not fixed here:** `create_site` still reads its upload with no limit (the INDEX's
  finding). This part does not copy that shape.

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
- **Fixed for this part:** the four cloud-platform manifests, regenerated as for AD4a1. `placesByRole.json` was regenerated (`OSPREY_WRITE_PLACES_BY_ROLE=1`), so `right:administer_system` now carries the `glass` place its appearance routes answer (`bbfb7916c`).
