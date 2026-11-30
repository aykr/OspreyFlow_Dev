# AD4b · away report · Admin › Themes on the GOV.UK tree

**Branch** `away/AD4b`, cut from `away/AD4a2` at `90c3a3df1`. Its first commit, `e6066acc8`, merges `away/AD3w` (the Admin
page and its sections; the owner's exception). The merge was clean, with no conflict. Built on 29 November 2026 by an away
build session on the server's build account. Nothing was pushed, rebased, or merged but that. Brief:
`drafts/themes-assess:…/themes_assess/AD4b.md`. **The GOV.UK page only; no Default twin** (T-5 (a): no React part).

## What was built

- **`server/admin/themes.ts`** (new), the section, at `/admin?section=themes`, in Running at order 5, after Maps:
  - **Who sees it.** `GET /v1/appearance` refuses nobody, so the section asks `GET /v1/me/rights` first. Anyone without
    `administer_system` gets the page of a path nothing serves, and nothing more is asked. The module says this is an
    offer, not the control. **The Conduit decides every write**: a 403 or 404 on a write is the not-found page, whatever
    the rights read said (TH30).
  - **The facts**, in words, never controls: "The look is the GOV.UK theme." or "… the OspreyFlow theme.", and "The GOV.UK
    identity is on." or "… is off.", each followed by "It is changed when the deployment is set up again."
  - **The form**, filled from what is in force:
    - Organisation, Service name, the four phase radios and Banner words, each with its hint ("You can enter up to 200
      characters.");
    - "The sign-in page shows this after the deployment is next restarted." beside Save;
    - **Save sends one `PUT /v1/appearance` of exactly the four Themes keys**, built in the module, with an empty field
      sent as none. Nothing else the form carries (`brand`, `govuk_identity`, `_csrf`) is sent.
    - A 422 `appearance_refused` is drawn as the error summary, linking to the field, with the Conduit's words on the
      field and the entry kept.
  - **The logo:**
    - shown as "A PNG logo is in use." or "An SVG logo is in use." with `<img src="/v1/appearance/logo" alt="">`, else "No
      logo is set.";
    - *Upload a logo* is a form of its own (`multipart/form-data`, read by `readUploadForm`). **The rights are asked in
      the reader's hook, before a byte of the file is read.** The kind comes from the file's name (`.png` or `.svg`); any
      other name is refused in the Conduit's own words with nothing sent. The bytes are sent once as `PUT
      /v1/appearance/logo` with their own type, and dropped. The Conduit's refusals are drawn after "The logo was not
      changed:".
    - *Remove the logo* is a link to the question "Remove the logo? The header shows the names only.". The `DELETE` is
      sent only on *Yes, remove it*.
- **`server/views/adminThemesWords.ts`** (new): the words, and a strict reading of the public answer. A body of another
  shape is not drawn.
- **`tree-govuk/admin/themes.njk`** (new): forms and links only, everything escaped.
- **`server/conduit.ts`:**
  - `Call` gains `bytes: {data, type}`, sent as a `Blob` (fetch computes the length), never logged;
  - `Reply` gains `type`, the answer's media type. The logo's kind is read from it, because the public read tells only
    the address and the digest.
- **`server/admin/sections.ts`:** one import line and one list line.
- **`server/admin/page.ts`:** the Admin page is marked `upload: true`, so the anti-forgery check leaves a multipart body to
  the section's reader. **A security fix of this part's own, found in review:** that marking would also have handed a
  token-less multipart POST to every other section, and Maps' `&prefetch=1` acts on its query alone. So the page now lets a
  multipart POST reach only a section that declares `upload: true` (Themes alone). Any other gets the anti-forgery check's
  403 before its handler. This was shown red first: the forged forms to Maps and System reached their handlers.
- **`server/admin/section.ts`:** `AdminSection.upload?: true`.
- **The spec:**
  - `spec/08`: TH's GOV.UK rows TH27 to TH40, in the GOV.UK pages' five-column form, after the Conduit's;
  - `FUNCTIONS.yaml`: the `admin` row gains TH27 to TH40 after DP6.

## Red, then green

- **Red** (`d7ed528ad`, tests alone): the vitest file cannot import `adminThemesWords`. In the scenario test, 18 cases
  fail, among them the index test's two new plants. The shared logo table's two cases already pass: they test the
  fixture files against AD4a2's real `checked_logo`.
- **Green.** All runs go through the d246 wrapper.
  - `vitest run test/govuk/admin-themes.test.ts`: 13 of 13.
  - `npm test --workspace apps/pages`: 1468 of 1471 in the previous run. The three failures are not this part's (below);
    the final run is reported at the end of this file.
  - The keyboard walk, Playwright `keyboard/admin-themes.spec.ts` with `admin-index.spec.ts`: 5 passed.
  - The Python list (the brief's checks, the ten Admin scenario tests, `test_doc_citations_check.py`): 399 passed.
  - `npm run lint` and `npm run typecheck` are clean, and `node scripts/no_react_check.mjs` passes.
- **Not this part's, recorded:**
  - `test/server/assetsTraversal.test.ts`, "the probe is red against a route that filters by type and hash and nothing
    else";
  - `test/server/foundation.test.ts`, "the traversal probe is red against a route that joins the decoded path".

  Neither file, nor the asset route, differs from `away/AD3w` (`git diff away/AD3w..HEAD` touches neither). Both probes
  fail here, and they were not investigated.
  - `test/govuk/case-views.test.ts` CS61 fails in the whole-suite run (it did twice) and passes alone four times out of
    four, on the final code as well. Neither the file nor the case-views page differs from `away/AD3w`. The cause was not
    confirmed; a timeout under the machine's load (two other away sessions share it) is the likely one.
- **Planted faults at the real call site** (`/tmp/ad4plant/plantv.py`, each restored from git): **all 15 went red**, each
  with its one case.
  - **TH27:** the section drawn without the rights read.
  - **TH29:**
    - the upload's hook removed;
    - a save sent before the rights.
  - **TH30:** a 303 on the Conduit's 403.
  - **TH31:** the identity drawn as a checkbox.
  - **TH32:** `govuk_identity` sent from a hidden field.
  - **TH33:** a generic failure page on a refusal.
  - **TH34:**
    - the bytes put in the session's banner (caught by an assertion added in review: the next page must not carry them);
    - the type taken as PNG whatever the name.
  - **TH35:** the Conduit's words replaced by the page's.
  - **TH36:** the `DELETE` on the first press.
  - **TH38:**
    - `| safe` on the banner;
    - an inline SVG.
  - **TH40:**
    - the section put before Maps;
    - offered on another right.

  The scenario test's own 10 plants and the index test's 2 new ones are permanent cases, each shown red then green in the
  suite.

## Files touched

New:
- `apps/pages/server/admin/themes.ts`
- `server/views/adminThemesWords.ts`
- `tree-govuk/admin/themes.njk`
- `test/govuk/admin-themes.test.ts`, `adminThemesConduit.ts` and `keyboard/admin-themes.spec.ts`
- `OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py`
- `OspreyFlow_Build/tests/fixtures/appearance_logos/` (six synthetic files and `answers.json`)

Edited:
- `server/conduit.ts`, `server/admin/page.ts`, `section.ts` and `sections.ts`
- `FUNCTIONS.yaml`
- `test/govuk/admin-index.test.ts` and `keyboard/admin-index.spec.ts` (Themes in the expected menu and the tab order)
- `test/server/conduitPatch.test.ts` (`Reply.type`)
- `tests/glass_trees/test_govuk_admin_index_scenario.py`
- `spec/08`

## Shared lists added to

- `sections.ts`: the import and the list entry, with the union-merge discipline kept.
- `FUNCTIONS.yaml`'s `admin` row: TH27 to TH40.
- **The index test's `GOVUK_ONLY` table**, in both its Python and its TypeScript forms: Themes, held to its own label,
  group, order and right, because the React place's `sections.json` does not list it and must not (T-5 (a)).
- The index keyboard pin: `a: Themes` after `a: System`.

## Built to (a), for the owner to confirm

1. The brief's questions 1 to 5 as their (a):
   - the section drawn by the rights read, as an offer;
   - Running, after Maps;
   - two forms;
   - the page does not say what is in force;
   - the default twin left to the conductor (and none built, under T-5 (a)).
2. **The side navigation's row is TH40, inside Scenario TH, not AX16 inside AX.** Every later Admin scenario test pins the
   `admin` row's ids as AP1 to AP11, then AX1 to AX15, then OP1 …. An AX16 could not sit after AX15 without breaking all of
   them. The conductor may move it.
3. **The logo's kind is read from the logo's own answer (`Reply.type`).** This avoids a Conduit change in a page part.
   AD4e or a later part may add `kind` to the public read instead.
4. **The kind comes from the file's name.** The multipart reader does not keep a part's type. A wrong name with good bytes
   is still judged by the Conduit (a GIF named `.png` is refused as not a PNG).
5. **The page's upload cap is the Conduit's 256 KB plus one byte**, so the Conduit judges a file at the limit's edge in its
   own words.

## Of the owner's kind

- **`upload: true` on the Admin page** changes how the anti-forgery check treats every Admin section. The guard above keeps
  every other section exactly as it was. That is a security-relevant change to AD3c's page, and it is said here for the
  conductor's review.

## The stranger's review: gaps, and what could not be checked

- **The keyboard walk sets the file with `setInputFiles`.** A test cannot drive the operating system's file dialog by
  keyboard; the rest of the upload is by keyboard.
- **Each render of the section asks for the rights twice** (the section's own read, then the side navigation's), and **the
  logo's bytes once** to learn its kind.
- **The logo's image is served through the page service's forwarder under the service's own policy** until AD4c carries
  the Conduit's policy through. The image still loads (`img-src 'self'`).
- **Not checked:** a real browser opening `/v1/appearance/logo` through the page service, and the real Conduit behind the
  page. The fixture models the real routes' refusals, the logo's from a table proven against `checked_logo`.
- **AD4c and AD4e were skipped:** `AD4c_AWAY_SKIPPED.md` and `AD4e_AWAY_SKIPPED.md`, on this branch.

## The final run (after the multipart guard)

- `npm test --workspace apps/pages`: **1468 passed, 3 failed** (the three above, none this part's).
- Playwright `keyboard/admin-themes`, `admin-index`, `admin-maps` and `admin-system`: **10 passed**.
- The Python list (`glass_trees/test_govuk_admin_themes_scenario.py`, `test_govuk_admin_index_scenario.py`,
  `test_pages_foundation.py`, `test_design_gates_reach.py`, `test_page_lists_merge.py`, `test_functions_yaml.py`,
  `test_tree_parity.py`, `test_ui_words_check.py`, `test_copy_says_no_client.py`, `test_doc_citations_check.py`): **188
  passed**.
- `python -m tools.design_check` (from `OspreyFlow_Build`): "no finding outside DESIGN.md §9". **Found and fixed in
  review:** the template's comment had named the image tag, which the detector read as an image with no source.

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
- **Fixed for this part:**
  - `FUNCTIONS.yaml`'s admin row now holds TH27 to TH40 after DI's ids, with the route `/admin`, since AD3g closed the row while this part was built. `test_govuk_admin_themes_scenario.py` now checks for TH after DI and the route `/admin`, with its plant changed to match.
  - `admin-index.spec.ts` now has Themes after System in main's longer tab order.
  - `server/conduit.ts`: main's model-deadline path took only a string body, so the logo's bytes now go there as a Buffer (a type error before).
  - DI10 lets Themes through as the GOV.UK tree's own section (T-5 (a)) and asserts it is there (`bbfb7916c`).
