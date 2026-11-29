# SA1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); SA1 was built after the restart.

- **Branch:** `away/SA1`, cut from `away/SI2`, with `away/GF2` merged in, as instructed.
- **The merge:** it conflicted in the routed-rows pins (GF2's `/accessibility-statement` and SI2's `/account`), in
  `test_tree_parity.py`'s routed ids and in `glassShared.d.ts`. Each conflict keeps both sides' additions, and the GOV.UK
  vitest folder (404) and the scenario selection (672) passed on the merge.
- **The brief:** `drafts/admin-frame:…/admin_frame/SA1.md`, built under:
  - **O-F2 (a):** the faces only in a switch-on build;
  - **P7 (a):** `signin-govuk-assets` becomes a whole-function "wiring" line once SA1 lands;
  - **question 3 (a):** only the two sign-in files move.
- Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/SA1-*.log`.

**Off gov.uk, and by default:** a default build's `/assets/govuk/` holds the stylesheet alone, with every GDS Transport face and
the crest removed by the workspace's own rule (SG18). The faces and the crest are there only in a build with the switch on
(SG19).

## What was built

- **`packages/themes/govuk/`**, new, holding:
  - `govuk_chrome.js`, moved byte for byte from `harness/` (`git mv`);
  - `signinAssets.mjs`, which writes the sign-in page's folder by the workspace's own stylesheet rules. It imports
    `withoutGdsTransport`, `rewriteAssetUrls`, `gateTypefaceOnTheAddress` and `identityOn` from
    `apps/workspace/scripts/sync_govuk_assets.mjs`, so there is one rule for the one file:
    - with the switch off, `govuk-frontend.css` alone, the faces and the crest removed;
    - with it on, the fonts, the images and the gated stylesheet.

    It fails in words if the package's stylesheet does not lose or gate the face cleanly.
  - `keycloak_theme.py` reads the moved script.
  - Every test or gate that named the old path was moved to the new one:
    - the `glass_shared_*` lists;
    - `keycloak_theme/govuk_sign_in.test.mjs`;
    - `identity.spec.ts`;
    - `tools/theme_rule_check.py`'s `SIGN_IN_FILES`, as its own error message asks ("Name its new place in
      SIGN_IN_FILES"), with the matching tests.
- **The build.** `apps/pages/scripts/build.mjs` writes `dist/govuk-signin/` on every build. The Dockerfile's builder copies
  `packages/themes` and that one workspace script.
- **The route.** `apps/pages/server/signinAssets.ts` serves `/assets/govuk/*` on the GOV.UK tree before the session:
  - GET and HEAD only, of a plain path to a file of a known type inside the folder;
  - every other request is the same plain-text 404, and with no folder the path is a 404 too, never the sign-in redirect;
  - `/assets/govuk` joins the paths the service owns (`pages.ts`).
- **The row.** `signin-govuk-assets` is a `parity exception` with no route. Its whole-function line in
  `PARITY_EXCEPTIONS.yaml` reads "Wiring, not a page …", agreed "the owner, 28 November 2026 (P7 (a))". It names SG17 to
  SG23 and leaves `KNOWN_WITHOUT_SCENARIO`. `test_functions_yaml.py`'s pinned set of whole exceptions gains it.
- **Scenario SG**: SG17 to SG23, in place after SI2's rows. The scenario test reads `signin-assets.test.ts` and
  `test_pages_setting.py`'s `test_sg22_*`, and checks that the row is the wiring line.

## A deviation from the brief, recorded

**The cache header.** The brief says "with the same headers as `/assets/pages` (immutable)". These files are named by the
package, not by their content: `govuk-frontend.css` keeps its name across an upgrade. Served immutable for a year, a browser
would keep the old stylesheet after a deployment's upgrade. They are therefore served `no-cache` (revalidated on each use), with
the right type, and the 404 is plain text as the brief says. If the owner wants immutable, it is one header in
`signinAssets.ts`.

## Gates changed to read the move (each still shown red)

- **`tools/theme_rule_check.py`:**
  - `SIGN_IN_FILES` names the new path;
  - a sign-in file already read as its theme folder's own is read once, not twice. The double read had reported one rule
    twice.
  - `test_theme_rules.py`: its "a rule in the chrome script" case now plants another theme's rule (a GOV.UK rule there is at
    home since the move), and the same-named-file and missing-file cases follow the new path. 111 passed.
- **`test_fonts_list.py`'s pages scan:** it now skips `apps/pages/server/signinAssets.ts`, which names the folder's path; what
  it serves is the built folder, read by SG18. A comment in `app.ts` was reworded rather than skipped.
- **`test_default_build_holds_no_gds_transport.py`'s FR21:** a switch-on build now holds the four faces twice, the identity's
  and the sign-in page's, and the case counts each.

## Red, then green

- **Red** (`SA1-red.log`): `signin-assets.test.ts` against the merge's `app.ts` and `pages.ts`. SG17, SG19, SG20 and SG21
  failed. SG18 (reading the built folder) and SG23 (the file moved) passed, since they read files, not the route.
- **Plants:**
  - SG17: no folder, so a plain 404;
  - SG20: escapes, encoded escapes, a `.map`, a dotfile, the bare prefix and a POST;
  - SG22: the route left on the workspace;
  - the scenario test's row plants.
- **Green:**
  - `signin-assets.test.ts`: 6 passed;
  - SG22: 1 passed;
  - the GOV.UK vitest folder: 410 passed;
  - the Keycloak theme's node tests: 31 passed;
  - the glass-trees, harness and theme selection: 1851 passed (`SA1-4.log`).

## The fuller run

`SA1-checks.log`, then `SA1-fix.log` and `SA1-fix2.log`:

- `npm test --workspace apps/pages`: 1290 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 50 passed. `identity.spec.ts` (reading the moved chrome script): 12 passed.
- The Keycloak theme's node tests: 31 passed. The theme gate reads 53 files, the moved script by its new name, all on the
  allowlist.
- typecheck and `no_react_check` pass. Gates: UI words, design, route coverage and test-file coverage pass.
- **Four faults, all mine, fixed and rerun:**
  - **lint:** the moved script is a browser script, now under `eslint.config.js`'s plain-script rule beside `harness/**/*.js`,
    and `signinAssets.mjs` imports `process`;
  - **a citation:** the page build script without its `apps/pages/` prefix;
  - **ruff:** one long comment line in `keycloak_theme.py`;
  - **`test_pages_foundation.py`'s pinned builder sources:** they now name `packages/themes` and the one workspace script
    (35 passed). The test's own guard, "nothing of the workspace's source", still holds: the script is in
    `apps/workspace/scripts`, not `apps/workspace/src`.
- pytest, the standing list plus this part's files: 1388 passed, before the foundation fix (its one failure, above).

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| 1 | SG17 |
| 2 | SG18 |
| 3 | SG19 |
| 4 | SG20 |
| 5 | SG21 |
| 6 | SG22 |
| 7 | SG23 |

**Access control (SG21):** a fixture Conduit records any call, and none is made. Three page paths under `/assets/govuk/` are
404 with no redirect. No cookie is set.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed;
- folder walks: `signin-assets.test.ts` walks only its scratch build output and the installed package's fonts folder, by
  name.

## Gaps in a test (listed, not worked)

- **The workspace's own copy of the stylesheet is not compared byte for byte with the page service's.** The two share the
  functions, but each writes its own banner.
- **No browser spec loads the sign-in page against the page service.** SG22 proves the route; SG17 proves the file.
- **No image is built here** (D246), so the Dockerfile's two new `COPY` lines are not proved by a build.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- The rest of Amendment 4's list (the token block, the GOV.UK rules in `primitives.css`, the fonts entry), as question 3 (a)
  says.

## Questions

None new. The wiring line is the owner's P7 (a), written as he gave it.

## Found after this report (fixed on this branch)

**HM1's fuller run, which includes the workspace's unit run, found `apps/workspace/src/brand/govuk/govukChrome.test.tsx` still
reading the chrome script at `harness/govuk_chrome.js`.** That file failed to load. It now reads the script from its new home, and
nothing else in it changed. This part's own fuller run did not include the workspace's unit run, which is why it was missed.

## Catch-up, 29 November 2026

Reviewed on branch `catchup/frame` (unit FRM1; the unit report is `FRM1_UNIT_REPORT.md`), level with `origin/main` at `7a256e323` (merge: slice CO3m), with `catchup/admin` (`673720426`), then `away/AD3f2` (holding AD3e3 and AD3f1), then `away/NY1` (holding GF1, GF2, HM2, SB2, SB1, SI1, SI2, SA1 and HM1) merged in. Tests run through `d246_ns.sh` at nice 19, with REPO set:

- **Page service (vitest, all of `apps/pages`):** 1484 of 1486 pass. That is the full run's 1483 plus CS61, which passed on its own
  once it was given 30 s (`842e56f03`). The two left are `assetsTraversal.test.ts`'s and `foundation.test.ts`'s probes against a
  naive route. They are not this unit's: both files are byte-identical to main's, and the same two fail in this account's earlier
  logs (`~/osprey-d246/gg3e-full.log`, `gg5a-checks*.log`).
- **The GOV.UK tree's keyboard and scripts-off specs:** 102 of 102 pass. **The Default tree's keyboard specs:** 21 of 21 pass.
  **`identity.spec.ts` (GF2):** 12 of 12 pass.
- **`npm run typecheck`, `eslint apps/pages`, `node scripts/no_react_check.mjs` and `npm run build --workspace apps/pages`:** all clean.
- **All of `OspreyFlow_Build/tests/glass_trees`, with `tests/harness/test_pages_setting.py`, `tests/services/api/test_guides.py` and
  `test_place_routes.py`:** 2677 passed, 24 skipped. They were first red in `test_fonts_list.py`, fixed in `d5b737fdf`.
- **All of `OspreyFlow_Build/tests/harness`:** 3330 passed and 211 skipped, with 40 errors, all in `test_page_addresses_caddy.py`.
  That test needs the real Caddy through Docker, which this account refuses (a server-only test, run under `stack_lease.sh`). It is
  not run here; GF1 changed `harness/render.py` and `cluster.py`, so it should be run on the test server.
- **Workspace vitest** (`src/auth`, `home`, `shell`, `rights`, `brand`, `admin`): 857 of 857 pass. **glass-shared:** 477 of 477 pass.
  **The Keycloak theme (`node --test`):** 31 of 31 pass.

**Fixed for this part:** `test_fonts_list.py` went red once the pages were built: the built `dist/server/signinAssets.js` names `/assets/govuk`, and only its source was skipped. The built file is now skipped with its source (`d5b737fdf`).
