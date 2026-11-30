# Slice AD4e · AD4 · Admin › Themes, the wider list: header and footer links, the standard wording's slots and the statement links, typed and bounded in the Conduit, set on the GOV.UK form and drawn through the tree's own macros (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), on the owner's answer 5 of 29 November
("the wider list is typed and bounded, as the draft sets out"). No row in `slices.tsv`. **Re-read every citation before
cutting.** **Size M.** The gap paper's AD4e (§4). GOV.UK page only, with the Conduit's half (Amendment 6 point 6).

- **Build id:** AD4. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AD4c (the frame reading the route, and the sign-in renderer; AD4c follows AD4a2 and GF1) and AD4b (the form).
  **A Conduit part as well:** the new keys join X8's key-list test (Amendment 1 decision 4: "X8's key-list test … is
  written with the new keys"), each red first.

## What

1. **The keys** (Amendment 6 point 6), in AD4a1's `ThemesSettings` and so in `AppearanceConfig` (one set of validators):
   - `header_links`, `footer_links`: each a list of at most 8 `{text, href}`; `text` 1 to 60 characters, plain (the rule
     below); `href` a same-origin path (`/` then a path, never `//`, no `\`, no control character) or an `https://` address
     with a host. Anything else is refused in words naming the link and the reason (`javascript:`, `data:`, `http:`, a
     relative or protocol-relative address, an `https:` address with no host or with credentials in it);
   - `footer_statement`, `sign_in_sentence`: plain text, at most 500 characters each; with `banner_text` (already 200,
     one line) these are **the standard wording's three slots**, as the draft set them out (question 1);
   - `accessibility_statement`, `privacy_notice`, `cookies`: each an address under the rule for links, or unset.
   - **Plain** (Amendment 6 point 6, **[for approval]**): no `<` or `>`, no `{{`, `{%` or `{#`, and no line break; refused
     in words otherwise.
2. **The Conduit.** `GET /v1/appearance` answers the new keys (left out when unset) and the fixed key list in AD4a1's TH3
   grows by exactly these seven; `PUT` takes them with the rest (the whole set, AD4a1 question 1). AD4a2's audit row names
   each changed key as before; the operator's sentence (AD4a2's `status`) compares them too.
3. **The form** (AD4b's section): after Banner words,
   - *Header links* and *Footer links*: **8 fixed pairs of fields each** (Link text, Address), blank pairs ignored and
     their order kept, so it works with scripts off (no "Add another" button that needs a script); the page sends only the
     filled pairs, in order;
   - *Footer statement* and *Sign-in sentence*: two text areas with their limits said in words;
   - *Accessibility statement*, *Privacy notice*, *Cookies*: three address fields, each with the hint "Leave blank to use
     the service's own page." (the first and third) or "Leave blank for no link." (the privacy notice).
   A 422 names the field: "Footer link 3: the address must start with / or https://.".
4. **The frame draws them** (GF1's middleware, fed by AD4c), each through a macro of the tree's own in
   `tree-govuk/macros/frame.njk` (new), escaping on:
   - header links as the GOV.UK header's navigation list, after the places HM2 draws, each a plain link;
   - footer links as the footer's inline list, then the statement links (each set one in place of GF1's
     `/accessibility-statement` and `#cookies` targets; the privacy notice only when set), then the footer statement as a
     paragraph;
   - an `https://` link to another host carries `rel="noopener noreferrer"`; none opens a new window.
5. **The sign-in sentence** reaches the sign-in page at the next re-render through AD4c's renderer, drawn by
   `harness/govuk_chrome.js` as text (`textContent`, never markup) under the sign-in form, escaped in the theme's messages
   as AD4c escapes the rest.

## What exists today (read at `cb78fbec1`)

- None of these keys exist (`AppearanceConfig`, `packages/schemas/deployment.py:1709-1786`). The deployment's links today
  are the Welcome page's (`WelcomeConfig`, :1620-1623, "the footer's links"), a different setting for a different page,
  not changed here.
- Amendment 1 decision 4 (`spec/06_DECISIONS.md` about :41860-41868) names the list: "header and footer links, standard
  wording and statement links", "a setting is data that the GOV.UK tree draws through its own tested, policy-checked
  macros", never a template.
- The footer's statement links are GF1's (`drafts/admin-frame:…/GF1.md`, What 3: `/accessibility-statement` and
  `#cookies`).

## Questions (the proposal first)

1. **(owner) The standard wording's slots.** The draft left "which slots" to the owner, and his answer 5 takes the draft as
   it set them out. (a) **The three the draft named: the banner's words, a footer statement and the sign-in page's
   sentence**, and no others in 0.7.0. (b) Name others (for example a sentence on Home): each is a key, a limit and a
   macro, and would join this part.
2. **(owner) "No markup" as checked** (Amendment 6 point 6, [for approval]): (a) **no `<`, `>`, `{{`, `{%`, `{#` or line
   break**, refused in words; (b) escaping alone, with markup characters accepted and printed as text.
3. **Link rows with scripts off.** (a) **8 fixed pairs**, the list's own limit. (b) One pair and an "Add another" that
   posts and redraws: more round trips for the same result.
4. **An outside link.** (a) **Allowed when `https://`, with `rel="noopener noreferrer"`, never a new window**; (b)
   same-origin only: not what the owner's answer says.

5. **The Welcome page's two links, found on the way.** `welcome.accessibility` and `welcome.privacy` already exist as
   deployment settings (`packages/schemas/deployment.py:1633-1638`, an `http://` or `https://` address, :1643-1648), for
   the React workspace's page before sign-in. So a deployment may already name its accessibility statement and privacy
   notice once. (a) **Where Themes' link is unset, the GOV.UK footer uses the Welcome setting if it is an `https://`
   address, then GF1's own page**, and `ospreyflow status` says which is in force; the two settings are not merged in
   storage. (b) Ignore the Welcome settings on the GOV.UK tree: an operator who set them sees them nowhere there. The
   conductor may want the owner's word on (a), since it reads a second setting for one link.

## Round 1's steps

1. TH's rows (TH54 on) in place after AD4c's.
2. The tests red on AD4c's tip.
3. The keys and their validators; the route's list; the form's fields; `macros/frame.njk`; the sign-in sentence.
4. Run the checks; report every refusal's words.

## Acceptance test

New cases in `OspreyFlow_Build/tests/services/api/test_appearance_routes.py` and `test_appearance_admin.py`,
`OspreyFlow_Core/apps/pages/test/govuk/admin-themes.test.ts` and `frame-appearance.test.ts`, and
`OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py`.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| TH54 | **Access control, the read:** `GET /v1/appearance` with no bearer (X8's key-list test, written with the new keys) | exactly the fixed list, now with the seven keys | the list in the test read from the model (it must be written out, so a new field fails it) |
| TH55 | **Access control, the write:** a `PUT` with the new keys by a person without `administer_system` | 403; nothing written | the new keys accepted on a second route without the check |
| TH56 | Each refused address: `javascript:alert(1)`, `JaVaScRiPt:…`, `data:text/html,…`, `http://example.invalid/`, `//example.invalid/`, `https://user:pw@example.invalid/`, `https:///x`, `/a\b`, a 61-character text, a 9th link | 422 naming the link and the reason; nothing written | each check removed in turn; the scheme compared case-sensitively |
| TH57 | Each refused wording: `<b>`, `{{ x }}`, `{% if %}`, a line break, 501 characters | 422 naming the slot | the check removed |
| TH58 | Accepted: `/help`, `https://www.example.gov.uk/privacy`, 8 links of 60 characters | saved; drawn in order | — |
| TH59 | The form with scripts off: pairs 1 and 3 filled, 2 blank | one `PUT` with two links in that order | the blank pair sent as an empty link |
| TH60 | The frame: header links after the places; footer links, then the statement links in place of GF1's targets, the privacy notice only when set, then the statement | as listed; an outside link with `rel="noopener noreferrer"` and no `target` | GF1's targets kept beside the set ones |
| TH61 | A link text `<script>x</script>` planted in the fixture's answer (a hand-edited file the Conduit would refuse, reaching the page anyway) | not drawn: AD4c's strict reading refuses the body and the fallback is used | the macro printing the text with `| safe` |
| TH62 | The sign-in sentence | in the theme as text, escaped; drawn by `textContent` | `innerHTML` in `govuk_chrome.js` |
| TH63 | Keyboard (`keyboard/admin-themes.spec.ts`, extended; rule 13), and the frame's new links in every page's tab order | each field reached; each page's stops: the old ones, the header links after the places, the footer links before the statements | a pin left unchanged |

## Checks

AD4b's and AD4c's lists, and AD4a1's Conduit list.

## Where its scenario goes

**Scenario TH's rows, in place after AD4c's** (TH54 to TH63).

## Files it edits in place

`packages/schemas/appearance.py` (AD4a1's); `services/api/appearance_admin.py`; `server/admin/themes.ts` and its template;
GF1's frame middleware and `tree-govuk/layout.njk` (one `{% include %}` of the new macro); `harness/govuk_chrome.js` (one
sentence); every page's keyboard pin (the footer's new stops, appended as GF1 appended its own).

## Out of scope

A department's own template (never: Amendment 1 decision 4); markup in any setting; the Welcome page's links; the React
workspace.

## Proposed slices.tsv row

```tsv
AD4e	AD4	Admin › Themes, the wider list: header and footer links (8 each, 60 characters, a same-origin path or https), the standard wording's three slots (plain text, no markup or template syntax) and the accessibility, privacy and cookies links, typed and bounded in the Conduit and its key-list test, set on the GOV.UK form with scripts off and drawn through the tree's own macros; the sign-in sentence at the next re-render (ADR-152 Amendment 6 and Amendment 1 decision 4; draft drafts_2026-11-29/themes_assess)	AD4c,AD4b	2	lane/slice-AD4e	full	OspreyFlow_Build/tests/services/api/test_appearance_routes.py,OspreyFlow_Core/apps/pages/test/govuk/admin-themes.test.ts,OspreyFlow_Core/apps/pages/test/govuk/frame-appearance.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/admin-themes.test.ts test/govuk/frame-appearance.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4e uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 VALKEY_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4e uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py ../OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py ../OspreyFlow_Build/tests/harness/test_keycloak_theme_govuk.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_themes_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_frame_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/test_doc_citations_check.py && UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4e uv run --frozen ruff check .
```
