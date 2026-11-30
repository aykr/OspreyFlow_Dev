# Slice AD4b · AD4 · Admin › Themes on the GOV.UK tree: a scripts-off form for the names, the phase, the banner's words and the logo, with the brand and the GOV.UK identity shown as facts (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), on the owner's answers of 29 November to the
AD4 decision draft. No row in `slices.tsv`. **Re-read every citation before cutting.** **Size S to M.** The gap paper's
AD4b (§4). **GOV.UK page only** (the owner, 28 November 2026, about 12:10 UTC, item 6).

- **Build id:** AD4. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AD4a2 (the logo's routes; AD4a1 for the rest) and **AD3c** (the Admin index at `/admin`, the section in the
  query, the append-only section table `server/admin/sections.ts`: `drafts/admin-frame:…/admin_frame/AD3c.md`, built on
  `away/AD3c`, not on main). It adds one section; it touches no other section's module.

## What

1. **One section line** in AD3c's `server/admin/sections.ts` (union-merged): `{ id: "themes", label: "Themes", group:
   "Running", order: 5, right: "administer_system", module: themes }`. *Running* holds System and Maps
   (`apps/workspace/src/admin/sections.json:19-27`), the deployment's own settings; order 5 puts it after Maps. The page is
   `/admin?section=themes`.
2. **The section module `server/admin/themes.ts`**, its template `tree-govuk/admin/themes.njk` (extending AD3c's
   `admin/frame.njk`) and its words `server/views/adminThemesWords.ts`:
   - **Who sees it.** `GET /v1/appearance` refuses nobody (it is public: Amendment 6 point 7), so, unlike People, **the
     section's own read cannot be its refusal.** The section is drawn only for a holder of `administer_system`, read from
     the `/v1/me/rights` answer AD3c's `page.ts` already asks once per render; for anyone else it is the 404 page, byte for
     byte the page of a path nothing serves (AD3a's rule, AP5). **This is an offer, not the control:** what the page draws
     is public already, and every write is refused by the Conduit's own `administer_system` check (AD4a1's TH1, AD4a2's
     TH13). Question 1.
   - **The facts, read-only**, from the same answer: "The look is the GOV.UK theme." / "The look is the OspreyFlow
     theme." (`brand`), and "The GOV.UK identity is on." / "The GOV.UK identity is off.", each followed by "It is changed
     when the deployment is set up again." (Amendment 6 point 4; the owner's answer 3).
   - **The form** (`POST /admin?section=themes`, anti-forgery first, `server/csrf.ts`), every field pre-filled from what
     is in force:
     - *Organisation* (text), *Service name* (text), each with its hint;
     - *Phase* (GOV.UK radios: Alpha, Beta, Live, None; `packages/schemas/deployment.py:1732`);
     - *Banner words* (text, one line, at most 200 characters, with a character count in words for scripts off:
       "You can enter up to 200 characters.");
     - beside *Save*, in words: "The sign-in page shows this after the deployment is next restarted." (Amendment 6 point
       8; the owner's answer 7).
     A save sends **one `PUT /v1/appearance` with every Themes key** (AD4a1 question 1 (a)), then `303` back to the
     section with a GOV.UK notification banner "Themes saved.". A 422 `appearance_refused` is drawn as GOV.UK's error
     summary with the field's own words on its field, the person's entry kept.
   - **The logo**: the current logo drawn as `<img src="/v1/appearance/logo" alt="">` with its kind ("A PNG logo is in
     use.") when one is set, else "No logo is set.".
     - *Upload a logo* is its own form (`multipart/form-data`, `_csrf` its first part, read by `readUploadForm`,
       `server/upload.ts:60`, `maxBytes` 256 KB plus the form's envelope; the hook refuses a person without
       `administer_system` before a byte of the file is read). The page sends the bytes once as `PUT
       /v1/appearance/logo` with the file's own type, and holds them nowhere after the call. A 413 or 422
       `appearance_logo_refused` is drawn in the Conduit's own words ("The logo was not changed: …").
     - *Remove the logo* asks first ("Remove the logo? The header shows the names only.", *Yes, remove it* / *Cancel*),
       then `DELETE /v1/appearance/logo`, `303`, a banner.
     - The page's hint says what is accepted, in the limits' own words: "A PNG or an SVG, at most 256 KB and 2,000 by
       2,000 pixels."
3. **`conduit.ts`'s `Call` gains a raw body** (`bytes?: { data: Buffer; type: "image/png" | "image/svg+xml" }`), sent
   with its `Content-Type` and a computed length, never logged. **[conductor]** If a part merged first (GG3e, GG4f2) has
   given `Call` a raw body, this part uses that one and adds nothing.
4. **Scripts off and by keyboard:** forms and links only; skip link, sign-out, AD3c's side navigation, then Organisation,
   Service name, the four radios, Banner words, Save, the file field, Upload, Remove the logo.

## What exists today (read at `cb78fbec1`)

- No Themes section anywhere: none in `apps/workspace/src/admin/sections.json` (:4-49; its "coming" entries are Approval
  rights and Uploads, :32-35), none in the GOV.UK tree (`tree-govuk/routes.yaml:10-19`).
- The `admin` row: `apps/pages/FUNCTIONS.yaml:336-342`, route empty until AD3g closes it (AD3c's convention). Themes adds
  no row: it is one section of `/admin` (AD3c, "Why this part is shaped as it is").
- `readUploadForm` (`server/upload.ts:60`): `_csrf` the first part, fields before files, a hook before the first file's
  bytes, files held in memory up to `maxBytes` (:45), 413 past it (:111).
- `Call` (`server/conduit.ts:26-34`) carries `json` only. The forwarder streams a raw upload only for four routes
  (`server/forward.ts:107-112`), and its form translation answers with the Conduit's JSON, not a page, so the section posts
  to its own page, not to `/v1`.
- The page service's own policy (`server/headers.ts:29-53`): `img-src 'self' data:`, `nosniff` on everything, so the
  logo's `<img>` from `/v1/appearance/logo` is allowed as it stands. How the logo's own policy survives the forwarder is
  AD4c's (the forwarder copies back only `Content-Type`, `Content-Disposition` and `X-Guide-Version`, `forward.ts:89`).
- The React workspace has no Themes screen (AD4d, optional).

## Questions (the proposal first)

1. **Who sees the section.** (a) **Only a holder of `administer_system`, by AD3c's rights read; anyone else the 404 page**,
   said in the module as an offer, the Conduit's checks being the control. Nothing is withheld that the public route does
   not already tell. (b) A new admin read, `GET /v1/admin/appearance` behind `administer_system`, so that the section's
   own read refuses as People's does: a new route under X8, the owner's, and not in his answers. Not proposed.
2. **The group and order.** (a) **Running, after Maps.** (b) Policies: not proposed (Policies holds who may do what).
3. **Two forms or one.** (a) **Two: the names and wording, and the logo**, so a file is never re-sent with a typo fix and a
   wording save never carries a file. (b) One multipart form: not proposed.
4. **Whether the page says what is in force.** (a) **Not on this page in 0.7.0**: the public route does not say whether
   the file or `osprey.yaml` holds the settings (Amendment 6 point 7), and the operator's command does (AD4a2).
5. **The default twin.** (a) **Listed in `DEFAULT_TWINS_0.7.5.md`** by the conductor (the 28 November ruling, item 6);
   AD4d is that twin's brief.

## Round 1's steps

1. TH's GOV.UK rows (TH27 on) in place after AD4a2's; AD3c's Scenario AX gains one row (AX16) for the new side-navigation
   link.
2. The tests red on AD3c's and AD4a2's tips.
3. The fixture `test/govuk/adminThemesConduit.ts` (new), **refusing what the real routes refuse** (rule 15): `PUT
   /v1/appearance` and the two logo writes 401 with no bearer or an unknown one, 403 `right_required` without
   `administer_system`, 422 `appearance_refused` for `brand` or `govuk_identity` or an unknown key, 413 past 256 KB, 422 for
   each of AD4a2's SVG and PNG refusals (the fixture runs the same planted files AD4a2's table names, from one shared
   folder of synthetic files `OspreyFlow_Build/tests/fixtures/appearance_logos/`); `GET /v1/appearance` and the logo answer
   anyone.
4. The section line, the module, the template, the words, `conduit.ts`'s raw body.
5. `keyboard/admin-themes.spec.ts` (rule 13). Run the checks; report the words.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/admin-themes.test.ts` (new, vitest, the real service for the GOV.UK tree) and
`OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py` (new, pure: TH's GOV.UK rows, the test's case
titles and the section table in step, each check with a planted twin as `test_govuk_admin_people_scenario.py` runs them).

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| TH27 | **Access control, the section's read:** a signed-in person without `administer_system` opens `/admin?section=themes` | the 404 page, byte for byte the page of a path nothing serves (but the token and nonce); no `GET /v1/appearance` asked | the section drawn because its read answered 200 |
| TH28 | **Access control, unsigned** | the sign-in redirect; nothing asked | the section served before the session |
| TH29 | **Access control, every write by a person without the right:** the save, the upload (the hook refuses before the file is read: the fixture sees no `PUT`, the reader no file bytes) and the removal | the 404 page; nothing sent | the file read, then the 403 drawn |
| TH30 | **Access control, the Conduit decides even so:** a holder of `administer_system` whose `PUT` the fixture refuses 403 (the right withdrawn between the two reads) | the 404 page; the banner not drawn | a `303` and "Themes saved." on a refused write |
| TH31 | A holder of `administer_system` | the two facts in words; the form pre-filled; the sign-in sentence beside Save; the logo or "No logo is set." | the identity drawn as a control |
| TH32 | Save | one `PUT /v1/appearance` whose body is exactly the four Themes keys, never `brand` or `govuk_identity`, never `_csrf`; `303`; the banner | `govuk_identity` sent from a hidden field |
| TH33 | Save with a 201-character banner, or a phase the Conduit refuses | the error summary and the field's words; the entry kept; nothing else sent | a generic failure page |
| TH34 | Upload a synthetic PNG of 1 KB | one `PUT /v1/appearance/logo`, `Content-Type: image/png`, the bytes exactly; `303`; the bytes in no session record, log line or later call | the bytes kept in the session for the banner |
| TH35 | Upload each refused file from the shared folder (an SVG with a nested `onload`, a 257 KB PNG, a GIF) | the Conduit's words; the old logo still drawn | the page's own check passing a file the Conduit refuses (the fixture answers as the real route) |
| TH36 | Remove the logo | the question first; one `DELETE` only after *Yes, remove it* | the delete on the first press |
| TH37 | No `_csrf`, on each of the three forms | refused before the handler; nothing sent (I17) | a form outside the check |
| TH38 | No script, no handler, no inline style; the logo only as an `<img>`; every setting escaped (a banner of `<b>x</b>` drawn as text) | as AP8 | `| safe` on the banner; the SVG inlined |
| TH39 | Keyboard (`keyboard/admin-themes.spec.ts`; rule 13): each control reached in order and each action completed by Enter or Space, scripts off | the save, the upload and the removal each end at the banner | the radios out of the tab order |
| AX16 | AD3c's side navigation for a holder of `administer_system` | *Themes* under Running after Maps; absent for anyone else | the line appended out of order (the order field ignored) |

## Checks

AD3c's list (the page parts' list, `$HOME` for the environment path), with `test_govuk_admin_themes_scenario.py`, the new
vitest file and `keyboard/admin-themes.spec.ts` (run by hand until the owner applies `test/govuk/ci-wiring.patch`), and
the design check over `tree-govuk/admin/themes.njk`.

## Where its scenario goes

**Scenario TH's rows, in place after AD4a2's** (TH27 to TH39); **AX16 inside Scenario AX** (AD3c's), after AX15.

## Files it edits in place

`server/admin/sections.ts` (one line, union-merged); `server/conduit.ts` (`Call`'s raw body, unless a part merged first
added one); AD3c's `test_govuk_admin_index_scenario.py` (AX16 in its list). AD-a and AD-b each add their own lines to
`sections.ts` and never edit this one.

## Out of scope

The settings drawn in the frame (AD4c); the wider list's fields (AD4e); the React section (AD4d); any Conduit change; the
sign-in page.

## Proposed slices.tsv row

```tsv
AD4b	AD4	Admin › Themes on the GOV.UK tree: /admin?section=themes, a scripts-off form for the organisation, service name, phase and banner words, a logo upload and removal, the brand and the GOV.UK identity shown as facts, the sign-in page's restart said in words (ADR-152 Amendment 6; draft drafts_2026-11-29/themes_assess)	AD4a2,AD3c	2	lane/slice-AD4b	full	OspreyFlow_Core/apps/pages/test/govuk/admin-themes.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/admin-themes.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_index_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4b uv run --frozen ruff check .
```
