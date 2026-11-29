# Slice AD4c · AD4 · The GOV.UK frame draws the settings in force, read from `GET /v1/appearance` (the logo in the header with its own policy kept), and the sign-in page takes them at the next re-render (a draft)

**Status: a draft, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account
(worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut at `cb78fbec1`), on the owner's answers of 29 November to the
AD4 decision draft. No row in `slices.tsv`. **Re-read every citation before cutting.** **Size M.** The gap paper's AD4c
(§4; stream Q's last part in §7: "AD4c after T's AD4a1"). **GOV.UK page only**, with the harness half the sign-in page
needs (the owner's answer 7).

- **Build id:** AD4. **Dial setting:** balanced. **Rounds limit:** 2.
- **After:** AD4a2 (the route with the logo, and the command line's `show --json`) and **GF1** (the frame drawn from the
  settings, `drafts/admin-frame:…/admin_frame/GF1.md`). **It edits `tree-govuk/layout.njk`'s source of settings**, so in
  lane Q1 it runs alone, after SB1 (the gap paper's order: F2 → GF1 → GF2 → HM2 → SB2 → SB1 → AD4c).
- **If it runs past one round,** the sign-in half (What 4) is cut off as **AD4c2**, after AD4c, with its own cases (TH50 to
  TH53).

## What

1. **The page service reads the settings in force** (Amendment 6 point 7, the owner's answer 6):
   `server/appearance.ts` (new) asks `GET /v1/appearance` on the server with no bearer (the route needs none), keeps the
   answer for at most 30 seconds, and gives GF1's middleware (`res.locals.frame`) what it draws. The answer is read
   strictly: a body that is not the fixed list's shape, or a value outside its limits (the phase outside the four, a
   banner over 200 characters or with a line break), is not drawn.
   - **When the Conduit cannot answer** (unreachable, 5xx, a body read as not valid), the frame is drawn from **the last
     good answer if there is one, else from GF1's environment variables** (`OSPREY_PAGES_SERVICE_NAME` and its kin, set
     from `osprey.yaml` at render), and one log line says so in a fixed phrase. A page never loses its frame, and never
     draws a value nobody set.
   - **GF1's variables stay, as that fallback.** The page service still reads nothing from the Conduit's volume
     (decision 5: the Conduit is the only way in).
2. **The logo in the header**, beside the organisation's name (decision 14: "the department's name and logo with the
   service name"): `<img src="/v1/appearance/logo?v=<sha256>" alt="">`, the name beside it as text (so the image needs no
   text alternative: it is decorative), its height fixed by the tree's stylesheet, never by an attribute or inline style.
   The digest in the query changes the address when the logo changes. No logo: the names only, as GF1 draws them.
3. **The logo keeps its own policy through the forwarder.** The page service's forwarder copies back only `Content-Type`,
   `Content-Disposition` and `X-Guide-Version` (`server/forward.ts:89`), and helmet sets the service's own policy on every
   answer (`server/headers.ts:29-53`), so the logo would reach the browser under the pages' policy, not its own. For
   `GET /v1/appearance/logo` alone (one fixed path, matched on the canonical form `forward.ts` already computes), the
   forwarder sends the Conduit's `Content-Security-Policy` in place of the service's, keeps `nosniff`, and copies `ETag`.
   **Which front door serves `/v1`** depends on the deployment's state (the workspace's nginx while it is rendered; the
   page service after I22's cutover): the test checks the logo's headers through the page service, and through the
   workspace's nginx configuration as rendered.
4. **The sign-in page at the next re-render** (Amendment 6 point 8, the owner's answer 7). `login_theme_options`
   (`harness/keycloak_theme.py:393-399`) takes the appearance in force: when the Conduit is running, the renderer asks
   `python -m services.api.appearance_admin show --json` in its container, as `ospreyflow map` runs `map_admin`
   (`cli/ospreyflow/maps.py:31`), and uses the Themes keys from it with `brand` and `govuk_identity` from `osprey.yaml`;
   when it is not running (a first install), `osprey.yaml`'s. The callers stay as they are: `write_login_theme` from
   `harness/apply.py:1419`, `scripts/refresh.py:249`, `harness/cluster.py:504`. **Every value is escaped as the service
   name already is** ("Keycloak prints this message unescaped", `keycloak_theme.py:416-418`), because a value typed in
   Admin now reaches the sign-in page.
   - **The logo on the sign-in page** is question 2.

## What exists today (read at `cb78fbec1`)

- The GOV.UK layout draws the literal word "OspreyFlow" and no footer (`apps/pages/tree-govuk/layout.njk`, 35 lines; its
  comment :1-7). GF1 (not built) draws the names, the phase banner and the footer from four environment variables
  (`harness/pages_service.py`'s `service_environment`, :114, today the tree :131, the port, the origin, the Conduit at
  :134, the session secret and Valkey).
- The page service holds no cache of any Conduit answer (`server/conduit.ts` has none) and sets `Cache-Control: no-store`
  on its own pages (`server/headers.ts:23-27`).
- The page service's policy allows `img-src 'self' data:` and sets `nosniff` on every answer (`headers.ts:39`, :50).
- The sign-in theme is rendered from `osprey.yaml` alone: `render_login_theme` (`keycloak_theme.py:402`) writes the
  service name, organisation, phase, banner and `govukIdentity` (:445-455) into the theme, read in the page by
  `harness/govuk_chrome.js` from `window.OSPREY_GOVUK`.
- The React workspace reads the appearance only from `/deployment.json` (`apps/workspace/src/auth/oidcConfig.ts:126`,
  `:149`, `:178`; `main.tsx:35`). **It is not changed here** (question 1).

## Questions (the proposal first)

1. **(owner) The React workspace's read of the route.** Decision 14 says both front ends read `GET /v1/appearance`; the
   owner's ruling of 28 November (item 6) says every brief from now builds the GOV.UK page only. (a) **The React read is
   AD4d's, a default twin for 0.7.5.** On a GOV.UK deployment the workspace is not rendered once the tree is complete
   (I22), which 0.7.0 requires, so in 0.7.0 no GOV.UK deployment shows the React look beside Admin's settings; on a default
   deployment no page writes the settings (the GOV.UK tree is not served there) and only the command line's logo could
   differ. (b) The React read in this part, a one-fetch change in `oidcConfig.ts`, against the ruling's words.
2. **The logo on the sign-in page.** (a) **Yes, at the next re-render**: the renderer copies the logo's bytes from `show
   --json`'s digest-checked answer into the theme's resources, served by Keycloak from its own origin, drawn as an `<img>`
   with the name beside it. (b) Names only on the sign-in page: not proposed (the department's logo would be missing at
   the first page a person sees).
3. **The cache.** (a) **30 seconds, one entry, the last good answer kept for the fallback**; a save in Admin shows on the
   saver's next page, because AD4b's `303` lands after the page service has forgotten the answer (the save clears it in
   this process; another replica waits out its 30 seconds). (b) No cache: a Conduit call on every page, not proposed.
4. **A value the page service reads as not valid.** (a) **Not drawn; the fallback is used and the log says so**, as the
   Conduit refuses such a file itself (AD4a1, TH11). (b) Drawn as sent: not proposed (a page draws only what passed).

## Round 1's steps

1. TH's frame rows (TH40 on) in place after AD4b's; Scenario FR (GF1's) gains a row for the source of its settings.
2. The tests red on GF1's and AD4a2's tips.
3. `server/appearance.ts` and its fixture (a `GET /v1/appearance` answering as the real route, including a body with an
   extra key and a value over its limit, as a hand-edited file would make); GF1's middleware fed from it; the logo in the
   layout; the forwarder's one path; `login_theme_options`.
4. Run the checks; report the fallback's log phrase and every header the logo carries.

## Acceptance test

`OspreyFlow_Core/apps/pages/test/govuk/frame-appearance.test.ts` (new), new cases in `test/server/forward.test.ts` and
`OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py` (new), with the scenario test
`test_govuk_frame_scenario.py` (GF1's) extended.

| # | Case | Expected | The planted fault that shows it red |
| --- | --- | --- | --- |
| TH40 | **Access control, the frame's read asks as nobody:** one render of `/help` | one `GET /v1/appearance` with no `Authorization` header (the person's bearer is not sent to a route that needs none) | the person's bearer added to the call |
| TH41 | **Access control, one answer for every reader:** two readers of different clearance, and the same reader before and after a role change | the same frame, byte for byte | the frame keyed by the session |
| TH42 | The route answers `organisation: "A department"`, `service_name: "Test service"`, `phase: beta` | GF1's FR1 and FR3 drawn from it; the environment's values not used | the environment read first |
| TH43 | The route answers, then is changed, then 30 seconds pass (a fake clock) | the old answer within 30 seconds, the new after | a cache with no end |
| TH44 | The Conduit unreachable, with a good answer kept; then with none kept | the kept answer; then GF1's environment values; one log line each time | a frame drawn empty; a 502 page |
| TH45 | A body with an extra key, or `phase: gamma`, or a 201-character banner | not drawn; the fallback; the log line | the extra key drawn; the banner cut to 200 |
| TH46 | A logo set | the header's `<img>` with the digest in its address, `alt=""`, the name as text beside it; no `style` attribute | the logo inlined as SVG markup; an `alt` repeating the name |
| TH47 | **The logo's own policy through the page service** | `GET /v1/appearance/logo` answers the Conduit's `Content-Security-Policy` exactly (with `sandbox`), `nosniff`, the type checked and the `ETag`; every other `/v1` answer keeps the service's own policy | the Conduit's policy copied back on every path; the logo under the service's policy |
| TH48 | Every setting escaped: a service name `<script>x</script>` and a banner `{{ 7*7 }}` from the fixture | printed as text, `{{ 7*7 }}` unevaluated | `| safe` on a setting |
| TH49 | The Default tree | unchanged: no appearance read, no logo | the middleware mounted for both trees |
| TH50 | The sign-in theme with the Conduit running and the file holding `service_name: "Test service"` | the theme's title and `window.OSPREY_GOVUK` from the file; `govukIdentity` still from `osprey.yaml` | the renderer reading `osprey.yaml` only |
| TH51 | The sign-in theme with no Conduit running | `osprey.yaml`'s values; no error | a failed render on a first install |
| TH52 | A service name `<b>x</b>` in the file | escaped in the theme's messages and in the script's JSON | the file's value written unescaped |
| TH53 | The logo reaches the sign-in theme (question 2 (a)) | the bytes copied whose digest is the answer's; refused, in words, when they differ | the bytes copied unchecked |

## Checks

GF1's list, with `frame-appearance.test.ts`, `test/server/forward.test.ts`, `test_sign_in_follows_the_appearance.py`,
`tests/harness/test_keycloak_theme_govuk.py`, `tests/harness/test_banner_text.py`, `tests/test_refresh.py`,
`tests/glass_trees/test_default_tree_carries_no_govuk_assets.py`, and the design check over the layout and the sign-in
theme's files (the adviser's rule 4 of 24 November: anything under the sign-in page or the themes).

## Where its scenario goes

**Scenario TH's rows, in place after AD4b's** (TH40 to TH53); one row in **Scenario FR** (GF1's) naming the source of the
frame's settings.

## Files it edits in place

`apps/pages/tree-govuk/layout.njk` (the logo; lane Q1's file, one part at a time); GF1's frame middleware;
`apps/pages/server/forward.ts` (one path's headers: GG3b, GG3e, GG2f1 and GG5b also touch it); `harness/keycloak_theme.py`
(`login_theme_options`); the tree's stylesheet (the logo's height).

## Out of scope

The React workspace's read (AD4d, question 1); the wider list drawn (AD4e); the GOV.UK identity (GF2: it stays the build's
and the environment's); any Conduit change.

## Proposed slices.tsv row

```tsv
AD4c	AD4	The GOV.UK frame draws the settings in force from GET /v1/appearance (read with no bearer, 30 seconds' cache, the last good answer then GF1's variables as the fallback), the logo in the header as an image with its own policy kept through the forwarder, and the sign-in page taking the settings in force at the next re-render, every value escaped (ADR-152 Amendment 6; draft drafts_2026-11-29/themes_assess)	AD4a2,GF1	2	lane/slice-AD4c	full	OspreyFlow_Core/apps/pages/test/govuk/frame-appearance.test.ts,OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/frame-appearance.test.ts test/server/forward.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_frame_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4c uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/harness/test_sign_in_follows_the_appearance.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_frame_scenario.py ../OspreyFlow_Build/tests/harness/test_keycloak_theme_govuk.py ../OspreyFlow_Build/tests/harness/test_banner_text.py ../OspreyFlow_Build/tests/test_refresh.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/glass_trees/test_default_tree_carries_no_govuk_assets.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD4c uv run --frozen ruff check .
```
