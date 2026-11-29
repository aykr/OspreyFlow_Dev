# GF1: away report (29 November 2026, away build session)

Branch `away/GF1`, cut from `origin/main` at `ab261230e`, with `away/F2` merged first (the owner's exception). Built to
`drafts/admin-frame:…/admin_frame/GF1.md`, under O-F1 (a) (the statements page behind sign-in). Nothing pushed, merged into
main or rebased. Logs: `~/osprey-d246/gframe/GF1-*.log`.

## What was built

- **`apps/pages/server/config.ts`**: `FrameSettings` (`frame` in `Config`), read from `OSPREY_PAGES_SERVICE_NAME`,
  `OSPREY_PAGES_ORGANISATION`, `OSPREY_PAGES_PHASE` and `OSPREY_PAGES_BANNER_TEXT`. The service refuses to start, in words that
  name the setting and never the value, on a phase outside the four, a banner over 200 characters, holding a line break or
  blank, or a name set to the empty string (`AppearanceConfig`'s rules).
- **`apps/pages/server/frame.ts`**: `frameView`, worked out once in `createApp` and given to every render as `res.locals.frame`
  by one middleware (before the session, so the 404 and error pages carry the same frame). The header names follow
  `governmentHeaderNames`' rule. The title's last part is the service's name, else OspreyFlow.
- **`tree-govuk/layout.njk`**: the names, the phase banner (`role="region"`, "Service phase"), and the slim footer: "Run by
  {organisation}" when set, "Built with OspreyFlow, open source.", *Accessibility statement* and *Cookies*. There is no crown,
  logotype, GDS Transport, Crown copyright or licence line. All of it is autoescaped, with no script, handler or inline style.
- **`/accessibility-statement`** (`server/statements.ts`, `views/statementsWords.ts`, `tree-govuk/statements.njk`): id
  `govuk-frame`, GOV.UK tree only, GET only, behind the session. It has two sections, the second at `#cookies`. It is added
  to `pageList.ts` (one import line, one list line) and to `routes.yaml` (one line at the end), as hand-back 66's union
  merge needs. The row's `route` stays empty for GF2.
- **The harness** (`harness/pages_service.py`): `frame_environment` adds the four variables to the service's own block, each
  left out when unset (the phase when it is `none`).
- **Every page's stops** now end with the footer's two links. One constant, `test/support/footerStops.ts`, is appended to
  every pin in eleven vitest files, five `*Server.ts` keyboard helpers and three keyboard specs. Nothing else in those
  pins changed.
- **Scenario FR** (FR1 to FR14) is in `spec/08`, directly after "Which test proves these, and at which tier". The
  `govuk-frame` row names FR1 to FR14, and the id is out of `KNOWN_WITHOUT_SCENARIO`.
  `tests/glass_trees/test_govuk_frame_scenario.py` holds the table, the tests, the row, the route list and the placement in
  step, and shows each check red.

## A security fault found and fixed while building (not in the brief)

The banner's words are the deployment's own text, written into the compose file and the chart. Unescaped, a banner holding
`${OSPREY_PAGES_SESSION_SECRET}` would be filled in by Compose from `deployment.env` and drawn on every page. The chart's
translator (`harness/cluster.py`, `_Translator.env`) would also read it as a Secret reference. The fix has two parts:
- `frame_environment` writes every `$` as `$$`;
- `_REF` in `cluster.py` no longer matches after a `$`, and a plain value's `$(` is escaped for Kubernetes
  (`_no_compose_escapes`, which already existed).

`test_fr7_a_banner_holding_a_variable_reference_reaches_the_service_as_its_own_words` was shown red both ways. Without the
escape, compose wrote the raw text and the chart turned the banner into `$(…)`. Without the lookbehind, the chart read `$${`
as a reference. The reference render and `test_cluster_install.py` stay green, so no existing value changed.

## Red, then green

- Red, `frame.test.ts` before the code (`GF1-red.log`): `Cannot find module '../../server/frame.js'`, 0 run. There was no
  frame module, statements page or words.
- Red, the harness cases before `frame_environment` (`GF1-harness-red.log`): FR7 failed for `small-govuk` and `cluster-govuk`
  (no variables).
- Red, the pins before they were updated (`GF1-pages1.log`): 13 files and 15 cases, every one a stop list without the
  footer's two links.
- Each plant in `frame.test.ts` is the real layout in a temporary copy of the tree with one thing changed, served by the real
  app through `AppDeps.treeDir`. The plants are: the literal name, an empty header, the banner for live, the licence line,
  `| safe`, a handler, and the footer in the Default layout. Each is asserted to show its fault.
- Green: `frame.test.ts` 13 passed; the GOV.UK vitest folder, 381 passed; FR7/FR8 harness cases, 15 passed;
  `test_pages_setting.py` with `test_cluster_install.py`, 572 passed.

## The fuller run (`GF1-checks.log`, the brief's check row and the gates, through `d246_ns.sh` at nice 19)

- `npm test --workspace apps/pages`: 1260 passed, 3 failed. Two are the namespace's known traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`), as in F2's report. The third, CS61's "the reader fails for a missing
  field…", failed once under full-suite load. It then passed 3 times out of 3 alone, and GF1 touches only CS60's pin in
  that file.
- `test:keyboard:govuk` (keyboard and scripts-off): 49 passed.
- Lint, typecheck and `no_react_check` pass. The citation, UI words, design, route-coverage and test-file-coverage gates
  pass.
- pytest, the row's files plus `test_govuk_frame_scenario.py` and `test_pages_setting.py`: 1121 passed.
- Ruff passed after fixing one long comment line of this part's.

## Review against the brief (as the line's verifier would)

- **Acceptance points.** FR1 to FR14 each have a case, and FR1 also runs end to end, from the environment through
  `main()` to the page.
- **Real call site.** The plants go through the real `createApp`, the real middleware and the real templates. The harness
  plants patch the real renderers.
- **Access control.** FR10 (unsigned → sign-in, nothing of the page) and FR11 (the frame and the page ask the Conduit
  nothing, with a fake Conduit set) are both covered. A POST to the page is the 404 of a path nothing serves.
- **No secret, code or "who made it".** None rests anywhere, and the banner can no longer pull one in (above).
- **No folder walk and no fixed port.** The new tests walk no folder (no `scan_map.tsv` row is needed) and use no fixed
  port: the services listen on port 0.
- **Placement.** The FR section sits where INDEX.md says.
- **Fixed:**
  - FR4 now follows ADR-132 Amendment 7 as `deployment.py` states it: the banner's own words stand alone at live or none.
    The brief said "nothing for live or none". Its FR4 case (no words) still holds.
  - My first `KNOWN_WITHOUT_SCENARIO` check matched another mention of the id.
  - The new section moved the first `| GOV.UK |` in `spec/08`, so HP's plant "a row run on the other tree" now aims at
    HP's own row (`test_govuk_help_scenario.py`).

## Gaps in a test (listed, not worked)

- `governmentHeaderNames`' rule is written again in `frame.ts`. It is not moved to `glass-shared` (convention 5 lists other
  moves and the brief did not ask for this one). FR1 holds the four cases React's own test holds, but nothing ties the two
  copies together.
- The other scenarios' prose still lists stop orders ending at "Home" (for example AP8, TS11 and CS12). FR12 states the
  footer's stops for every page; the prose was not edited.
- FR12 is proved on `/help` and the 404 page, plus every existing pin. There is no generic every-route walk.
- `AppDeps.treeDir` is a test-only seam in production code. It is documented there, and `start.ts` never passes it.

## Not done

- No `slices.tsv` row (the conductor's). `graphify update .` was not run: it writes the main checkout's graph.
- No Default twin (for 0.7.5: INDEX.md's list).
- No styles for `.app-footer` or `.app-header__service`. `.phase-banner` exists in `packages/design/primitives.css`.

## Questions and findings for the owner

- **The statements' words are placeholders.** The workspace's two files hold "TODO: statement" and "TODO: cookies". Under
  question 3 (a) the page copies them, so `/accessibility-statement` shows those words. A department's real statements are
  client-facing words, and AD4e's. They are not written here.
- **A diff for the owner:** `GF1_ADR152_DECISION14_CITATION.diff`. Two line citations in ADR-152 decision 14 have moved:
  `deployment.py:1656` → `:1709`, and `harness/render.py:1045` → `:1160`.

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

**Fixed for this part:** Nothing in GF1's own code. The real-Caddy harness test (`test_page_addresses_caddy.py`) could not run here (no Docker); run it on the test server, since this part changed `harness/render.py` and `cluster.py`. The frame's account link and footer were added to the stops pinned by the pages main built without the frame (Admin, Ask, boards' drawing): `c8b23086f`, `cc754808f`.
