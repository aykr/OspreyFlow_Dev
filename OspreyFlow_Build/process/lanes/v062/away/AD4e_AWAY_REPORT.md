# AD4e · away report · Admin › Themes, the wider list

**Branch** `away/AD4e`, cut from `away/AD4c` at `70ec555a8`, which carries AD4c's report. No merge was made. Built on 30 November 2026
by an away build session on the server's build account, on the owner's word of 30 November. Brief:
`drafts/themes-assess:…/themes_assess/AD4e.md`.
- **The GOV.UK page and the Conduit's half only**, with no React part and no Default twin.
- **The decision record:** ADR-152 Amendment 6 point 6, which is in `spec/06` on main (status Proposed, as AD4a1 to AD4b built on it).
  Nothing in `spec/06` or `ADR_RESERVATIONS.md` was touched.
- Nothing was pushed, rebased or merged into main.

## What was built

**The Conduit** (`packages/schemas/appearance.py`, one set of validators shared by `osprey.yaml`'s `appearance:` and the appearance
file):

- **Seven keys:**
  - `header_links` and `footer_links`: each at most 8 `{text, href}`;
  - `footer_statement` and `sign_in_sentence`: plain text, at most 500 characters;
  - `accessibility_statement`, `privacy_notice` and `cookies`: an address.
- **A link's text** is 1 to 60 characters and plain.
- **An address** (`address_problem`) is either:
  - a same-origin path: `/` then a path, never `//`; or
  - an `https://` address (the scheme in any case) with a host and no name or password.

  It may never hold a backslash or a control character.
- **Plain** (T-1d (a)) means no `<` or `>`, no `{{`, `{%` or `{#`, and no line break.
- **The refusals' words**, each 422 `appearance_refused` with the field. The page names a pair as the form numbers it:
  - "Footer link 3: the address must start with / or https://."
  - "… the address must not hold a name or a password."
  - "… the address must name a host."
  - "… the address must hold no backslash and no control character."
  - "Header link 1: the link text must be 1 to 60 characters."
  - "Header link 1: the link text must be plain text: no < or >, no {{, {% or {#, and no line break."
  - "There may be at most 8 header links."
  - "The footer statement must be plain text of at most 500 characters: no < or >, no {{, {% or {#, and no line break." (likewise
    "The sign-in sentence …")
  - "Privacy notice: <reason>." (likewise "Accessibility statement: …" and "Cookies: …")
  - a key a link does not take: "header_links is not a Themes setting." (the existing `_words_for`).
- **`AppearanceConfig`** declares the same seven fields, each left out of every dump while unset. So a deployment that sets none
  renders byte for byte what it did; the reference renders are unchanged.
- **`AppearanceTold`** answers each key when set and leaves it out while unset. The fixed key list grows by exactly these seven.
- **`appearance_admin._changed`** writes the audit row's values as JSON, so a link list is recorded as its data.
- The TypeScript types were regenerated (`ThemeLink.ts` new).

**The page** (AD4b's section):

- **The form:**
  - 8 fixed pairs of fields for the header links and 8 for the footer links, each labelled "Header link n: link text" and
    "Header link n: address", and so on;
  - the footer statement and the sign-in sentence as text areas;
  - the three statement links, with the hints "Leave blank to use the service's own page." and "Leave blank for no link.".
  - It works with scripts off; there is no "Add another".
- **Save** sends every Themes key:
  - of a link list, **only the filled pairs, in order**, a pair counting as filled when either half is typed;
  - none for an empty list or an empty field.
  - A refusal is drawn as the error summary. The Conduit's link number is turned back into the form's own (its 2nd link sent may be
    the form's pair 3), linked to that field, with the entry kept.

**The frame** (AD4c's source):

- `readWider` reads the seven keys by the Conduit's rules. A body that breaks any of them is not drawn: the fallback, and AD4c's log
  line.
- `withWider` puts them in the frame view.
- `tree-govuk/macros/frame.njk` (new) draws:
  - the header links after the places, as a "Service links" navigation;
  - the footer links before the statement links;
  - the statement links with Themes' addresses in place of GF1's targets, and the privacy notice only when set;
  - then the footer statement.
- An `https://` link carries `rel="noopener noreferrer"`, and no link has a `target`. Everything is escaped.

**The keyboard walk** (`keyboard/admin-themes.spec.ts`, TH39 and TH63) Tabs through every new field in order. It types header link 1
and saves it.

## Not built, and why

- **The sign-in sentence on the sign-in page** (the brief's TH62). It waits for AD4c's sign-in half, AD4c2, which was split off and
  not built (AD4c's report). The key is stored, checked and answered; nothing draws it on the sign-in page yet.
- **T-6 (a): the Welcome page's `welcome.accessibility` and `welcome.privacy` as the GOV.UK footer's fallback, and `ospreyflow status`
  saying which link is in force.** Not done in this round, for time. Doing it needs:
  - a new page-service setting for each (the harness's `service_environment`);
  - its check in `config.ts`;
  - the `status` sentence.

  Unset, the footer uses GF1's own pages, which is T-6 (b)'s behaviour for now. Nothing is widened by leaving it out.
- **The GOV.UK identity footer** (`identity-footer.njk`, a switch-on build's) does not draw the wider list. Only the slim footer does.

## Red, then green

All runs go through `~/osprey-d246/d246_ns.sh` at `nice -n 19`, from `OspreyFlow_Core`.

- **Red:**
  - `6c44edbe9` (the Conduit tests alone): `test_appearance_wider_list.py`, 33 of 33 failed.
  - `396b07142` (the page tests and rows): TH32, TH60, TH61, TH62 and TH63 failed. The scenario tests failed on the rows' cited words.
- **Green:**
  - `test_appearance_wider_list.py`: 74 passed (the table's 41 rows included).
  - The appearance suites (`test_appearance_routes`, `_admin`, `_audit`, `_logo`, `_commands`, `test_principal_free_routes`,
    `test_place_routes`, `tests/schemas`, `test_reference_render`, `test_appearance_settings_render`, `test_keycloak_theme_govuk`,
    `test_banner_text`): 857 passed. Three of `test_route_rights.py`'s cases failed: they connect to a real store, which the wrapper
    has none of (`Connect call failed`). That is the environment, not this part.
  - `vitest run test/govuk/frame-appearance.test.ts test/govuk/admin-themes.test.ts test/govuk/frame.test.ts`: 48 passed.
  - Playwright `keyboard/admin-themes.spec.ts` with `admin-index.spec.ts`: 5 passed.
  - `npm test --workspace apps/pages`: 1859 passed, 3 failed:
    - `assetsTraversal` and `foundation`, the two known probes;
    - `buildLayout.test.ts` MP20, AD4c's: its plant still took out the old `fonts.json` copy line. It was fixed in `e8d20b40c` (12 of
      12) and the fix was cherry-picked to `away/AD4c` as `d96111035`.
  - `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs` and `ruff check .` are clean.
  - The Python list: see the last section.
- **Planted faults at the real call site** (`~/.cache/ad4c_tools/plants_e.py`, each restored from git). **All 12 went red:**

| Case | Planted fault | Result |
| --- | --- | --- |
| TH60 | a blank pair sent as an empty link | red (TH32, TH44, TH60) |
| TH60 | the refusal numbered as the Conduit counts, not the form | red |
| TH61 | no `rel` on an outside link | red |
| TH61 | GF1's accessibility target kept beside Themes' own | red |
| TH61 | the header links not drawn | red (TH61, TH63) |
| TH62 | a link text's plain check removed from the frame's reading | red |
| TH62 | any scheme taken as an address by the frame's reading | red |
| TH63 | the footer links not drawn before the statements | red (TH61, TH63) |
| TH57 | a protocol-relative address taken as a path | red |
| TH57 | the 8-link limit removed | red |
| TH58 | the plain check removed | red (TH57, TH58) |
| TH56 | the `PUT`'s `administer_system` check removed | red |

  The fixture Conduit's wider-list rules (`wideRefusal`) are held to the real check through the shared table
  `OspreyFlow_Build/tests/fixtures/appearance_wider/refusals.json` (41 rows). `test_appearance_wider_list.py` holds the table to the
  real validators, and `admin-themes.test.ts` (TH60) holds the fixture to the table (rule 15: the fake refuses what the real one
  refuses).

## Files touched

- New:
  - `packages/schemas/generated/ThemeLink.ts`
  - `apps/pages/tree-govuk/macros/frame.njk`
  - `OspreyFlow_Build/tests/services/api/test_appearance_wider_list.py`
  - `OspreyFlow_Build/tests/fixtures/appearance_wider/refusals.json`
- Edited:
  - `packages/schemas/appearance.py` and `deployment.py`, and the generated `AppearanceHeld`, `AppearanceTold`, `OspreyConfig`,
    `ThemesSettings` and `index`
  - `services/api/appearance_admin.py`
  - `apps/pages/server/appearance.ts`, `frame.ts`, `app.ts`, `admin/themes.ts` and `views/adminThemesWords.ts`
  - `tree-govuk/layout.njk` and `admin/themes.njk`
  - `test/govuk/adminThemesConduit.ts`, `admin-themes.test.ts`, `frame-appearance.test.ts`, `keyboard/admin-themes.spec.ts` and
    `test/server/buildLayout.test.ts`
  - `test_appearance_admin.py` and `test_appearance_commands.py` (their key lists, written out)
  - `test_govuk_admin_themes_scenario.py` and `test_govuk_frame_appearance_scenario.py`
  - `FUNCTIONS.yaml`
  - `spec/08`

## Shared lists added to

- `spec/08` Scenario TH: the wider list's paragraph, then two tables:
  - the Conduit's TH55 to TH59;
  - the pages' TH60 to TH63.
  - **TH51 to TH54 are left for AD4c2** (the brief's TH50 to TH53, moved by one as AD4c's were).
- `FUNCTIONS.yaml`:
  - the `admin` row gains TH60, after TH40;
  - the `govuk-frame` row gains TH61 to TH63, and its slice gains AD4e.
- X8's key-list test is written out with the seven keys (TH55: `ALL_TOLD_KEYS`), as Amendment 1 decision 4 asks.

## Built to (a), for the owner to confirm

1. **T-1d (a)** (the brief's question 2): "no markup" is checked as no `<`, `>`, `{{`, `{%`, `{#` or line break, refused in words. The
   same rule holds a link's text.
2. **T-3 (a) and T-4 (a)** (question 1): the wider list is decision 14's list plus these keys, and the standard wording's slots are
   three: the banner, the footer statement and the sign-in sentence.
3. **Question 3 (a):** 8 fixed pairs.
4. **Question 4 (a):** an outside `https://` link is allowed, with `rel="noopener noreferrer"` and never a new window.
5. **A pair with one half typed is sent**, so the Conduit refuses it in its own words. It is not dropped in silence.
6. **The Conduit's link number is shown as the form's pair number.** The Conduit counts the links sent; the page knows which pair each
   came from.
7. **The scheme `https://` is accepted in any case.** `HTTPS://` is the same scheme. Every other scheme is refused, in any case.

## Of the owner's kind

- **T-6 is not built** (above). If the owner wants (a), it is a small part of its own: two page-service settings and a `status`
  sentence.
- **An outside link is any `https://` address.** The page does not know its own public host, so even an `https://` address on the
  service's own host takes `rel="noopener noreferrer"`. That is harmless.

## The stranger's review: gaps, and what could not be checked

- **The real Conduit was not run behind the page.** The page tests run over the fixture Conduit, held to the real check only through
  the shared table's 41 rows. A refusal outside the table, such as a wrong type inside a link, is worded by the fixture's own guess.
- **The frame's strict reading (`readWider`) and the Conduit's validators are two codes for one rule.** TH62's plants show that the
  frame's reading refuses what it should. No test compares the two rule by rule beyond TH62's cases.
- **The identity footer** (a switch-on build) does not draw the wider list. It was not tested.
- **The sign-in sentence is not drawn anywhere yet** (AD4c2).
- **Not run:** `test_route_rights.py`'s three store-backed cases, the scripts-off Playwright specs, and the Default tree's keyboard
  specs. The Default tree reads none of this.

## The final Python run

The run covered:
- `tests/glass_trees` whole;
- `tests/harness/test_pages_setting.py`, `test_reference_render.py` and `test_keycloak_theme_govuk.py`;
- `test_ui_words_check.py`, `test_copy_says_no_client.py` and `test_doc_citations_check.py`;
- `tests/cli/test_status_says_the_appearance_file_overrides.py`;
- `tests/services/api/test_appearance_routes.py`, `test_principal_free_routes.py` and `test_place_routes.py`.

The result: **3358 passed, 1 failed**. The one was `test_doc_citations_check.py`, red on three short paths in AD4c's report. They now
cite in full (`docs(process)` on both branches), and the check is 10 of 10 again, with this report in place.

## Catch-up, 29 November 2026

(Run on 30 November 2026 by the THM2 away review session, branch `catchup/themes2`.)

- **Level with `origin/main` at `06ed4e316`** (the merge of GRAPH2). This part's tip `199e80edc` was merged first, then
  `catchup/inspect`, then `away/AD4c`'s last four commits, then `origin/main`.
- **Tests run** (through `~/osprey-d246/d246_ns.sh`, nice 19, from `OspreyFlow_Core`):
  - `test_appearance_wider_list.py`, `test_appearance_routes.py`, `test_appearance_admin.py`, `test_principal_free_routes.py` and
    `test_place_routes.py`: green inside the Python run (3600 passed). The one red of `test_place_routes.py` was the stale record, fixed.
  - `admin-themes.test.ts`, `frame-appearance.test.ts`, `frame.test.ts`: green inside the page run (2062 of 2063; the one was GW9 under
    load, green alone).
  - Playwright `keyboard/admin-themes.spec.ts` with `admin-index.spec.ts`: 5 passed (the index's order now has inspect's Datasets and
    Connections between Roles and System, with the frame's stops).
- **Fixed:** nothing of this part's own code. The merge fixes are in the unit report (`dabb662ab`, `c6ca91e3a`, `84a81d0e4`,
  `1437397d7`).
- **TH62, the sign-in sentence on the sign-in page, still waits for AD4c2,** which was not built.
