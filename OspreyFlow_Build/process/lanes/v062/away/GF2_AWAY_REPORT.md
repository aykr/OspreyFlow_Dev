# GF2: away report (29 November 2026, away build session)

**Resumed after a restart.** The earlier session stopped part-way through GF2, when its account ran out. It had left
uncommitted work on `away/GF2`: `govuk-frontend` 6.6.0 added to `apps/pages`' dev dependencies (with the lockfile line), a
first `apps/pages/scripts/identity.mjs`, the build hook in `build.mjs`, and a hand-typed `identity-header.njk`. I kept the dependency, the
hook and the shape of `identity.mjs`. I rewrote the header template, because the hand-typed crown path was corrupt (for example
`6.200,4` where the source has `6.2,0,4`). Both templates are now generated from `GovukHeader.tsx` and `GovukFooter.tsx`, with
the paths copied unchanged. `identity-footer.njk`, which the first `identity.mjs` named, did not exist; it does now.

Branch `away/GF2`, cut from `away/GF1`. Built to `drafts/admin-frame:…/admin_frame/GF2.md`, under O-F2 (a) (the page service is
built with the identity only for a deployment whose switch is on, as PL7c did for the workspace) and the brief's question 2 (a)
(the markup is written by hand from 6.6.0, with no Nunjucks macros). Nothing was pushed, merged into main or rebased. Logs:
`~/osprey-d246/gframe/GF2-*.log`.

**Off gov.uk addresses, and by default:** a default build of the page service holds no crown, no logotype and no GDS Transport
(FR20, on the real build's output). A deployment with the switch off draws none of them, even on a build that holds them
(FR15, FR18). The crown, the typeface and Crown copyright appear only with the switch on **and** the service's own public
origin on gov.uk (FR16, FR17, FR23).

## What was built

- **The build** (`apps/pages/scripts/identity.mjs`, `build.mjs`): only when `OSPREY_GOVUK_IDENTITY` is `1` or `true`, the
  build writes `dist/govuk-identity/` containing:
  - the two templates;
  - `public/<HASH>/govuk-identity.css`, which declares the four faces, copied byte for byte from `govuk-frontend`, under
    `fonts/`;
  - a `manifest.json`.

  `<HASH>` comes from the content, so the existing assets handler serves these files immutable, unchanged. The build fails, in
  words, if the package does not hold exactly four faces.
- **The image** (`apps/pages/Dockerfile`):
  - `ARG OSPREY_GOVUK_IDENTITY=` (empty) and the `ENV` from it, before `npm run build`;
  - the run-time stage removes `node_modules/govuk-frontend/dist/govuk/assets`. `govuk-frontend` is a dev dependency of the
    service in any case.
- **The harness**:
  - `render.GOVUK_IDENTITY_SERVICES = ("workspace", "pages")`. The `-govuk` tag, the build argument and the refusal of a
    render that pulls a release image now cover the page service as they cover the workspace.
  - The refusal's words now say "the workspace image (or the page service's)". The existing match "pulls the workspace image"
    still holds.
  - The cloud platform's `_Copies` gets the argument for both services.
  - `pages_service.frame_environment` writes `OSPREY_PAGES_GOVUK_IDENTITY=1` only when `wants_govuk_identity` is true.
- **The service**:
  - `config.ts` reads `OSPREY_PAGES_GOVUK_IDENTITY`. `1` or `true` means on; empty, `0`, `false` or unset means off; any other
    value is refused in words.
  - With the switch on, `frame.govukIdentity = { publicHost }`, where `publicHost` is the host of `OSPREY_PAGES_PUBLIC_ORIGIN`.
  - `frame.ts` decides `identity` (the switch, the GOV.UK tree and a build that holds the files) and `crown` (`identity`, plus
    `isGovUkHost(publicHost)` from glass-shared, the React frame's own rule).
  - `app.ts` adds the identity's templates to the template path and serves its public folder at
    `/assets/pages/govuk-identity/`, only then.
  - `start.ts` refuses to start, in words, when the switch is on and the build holds no identity folder.
- **The layout**:
  - with `identity`: the logotype in the first name's place, then the service's name (or else the organisation's);
  - with `crown` as well: the crown in the logotype, the typeface's stylesheet linked, and the full footer (crown, the two
    frame links, Run by, Built with, the OGL line, © Crown copyright);
  - off gov.uk: the slim footer, as with the switch off.
- **The browser proofs** (`identity.spec.ts`): the same five I9 cases, now run against `tree-govuk/layout.njk` served by the
  real page service. They read computed fonts, the crown and the logotype by their markup, and every request.
- **The row closes**: `govuk-frame` names FR1 to FR24 and its `route` is `/accessibility-statement`. The light/dark exception
  is kept, and FR24 checks it. The row's status stays "owner to rule".
- **Scenario FR**: FR15 to FR24, in place after GF1's rows.

## Red, then green

- **Red** (`GF2-red.log`): the new `frame.test.ts` cases against GF1's `app.ts`, `config.ts`, `frame.ts`, `start.ts`,
  `layout.njk` and `glassShared.d.ts`. FR15, FR16, FR17, FR18 and FR23 failed; FR19 passed, because the Default tree was already
  clean. 14 passed, 5 failed.
- **Red** (`GF2-harness-red.log`): the build/render cases against GF1's harness and Dockerfile. The file fails on import, since
  `GOVUK_IDENTITY_SERVICES` does not exist there. Each check is also shown red by a plant at the real call site:
  - FR15: the logotype drawn whatever the switch;
  - FR16: the crown under the switch instead of the address;
  - FR17: a switch-on build with one face missing;
  - FR19: the Default layout including the header;
  - FR20: the prune removed, `govuk-frontend` moved to run-time dependencies, and the build step unguarded (the last read from
    `build.mjs`'s text);
  - FR22: the Dockerfile's default set to `1`, the argument always passed, and the `-govuk` tag dropped;
  - FR24: the route emptied, and the exception removed.
- **Green**:
  - `frame.test.ts`: 19 passed, and 36 with `secretFiles.test.ts`;
  - `test_default_build_holds_no_gds_transport.py`: 36 passed;
  - `identity.spec.ts` (Chromium, via `d246_ns.sh`): 12 passed;
  - `test_fonts_list.py`: 64 passed;
  - `test_pages_setting.py`, `test_govuk_identity_switch.py` and `test_cluster_install.py`: 627 passed;
  - cloud platform, register, refresh and fonts: 334 passed, after the fonts fix below.

## The fuller run (`GF2-checks.log`, then `GF2-fix.log` and `GF2-fix2.log`)

- `npm test --workspace apps/pages`: 1265 passed, 4 failed.
  - Two are the namespace's known traversal probes (as in F2 and GF1).
  - The other two were mine, and both are fixed:
    - FR9 still asserted GF1's empty route;
    - the new browser cases passed a literal string as the session secret, which `secretFiles.test.ts` rightly catches. They
      now use `generateSecret(48)`.
  - Rerun: `frame.test.ts` and `secretFiles.test.ts` give 36 passed.
- `test:keyboard:govuk`: 49 passed.
- Lint, typecheck and `no_react_check` pass.
- Gates:
  - UI words, design, route coverage and test-file coverage pass.
  - Doc citations first failed: four comments cited the identity script without its `apps/pages/` prefix. They were corrected and it
    now passes.
- pytest over the standing list plus this part's files: 1276 passed.
- Ruff found one long comment line in `render.py`. It was fixed and passes.
- The licence gate's Node half (`tools/licence_check.mjs`) runs `license-checker` over the installed tree of
  `OspreyFlow_Core`, which holds `apps/pages`' packages too: 446 packages, all allowed. `govuk-frontend` is MIT, and was
  already installed for the workspace.

## Review against the brief (as the line's verifier would)

**Acceptance points:** all ten have a case:

| Brief case | Covered by |
| --- | --- |
| 1 | FR15 |
| 2 | FR16 |
| 3 | FR17 |
| 4 | FR18 |
| 5 | FR19 |
| 6 | FR20 |
| 7 | FR21 |
| 8 | FR22 |
| 9 | FR23 |
| 10 | FR24 |

**Real call site:** the build cases run the real `build.mjs` into a scratch folder, twice. The page cases use the real app with
a switch-on build made by the real `buildIdentity`. The render cases use the real `compose_services` and `render`.

**Access control:** there is no new Conduit read. The identity's files are served with no session, as every asset is, and are
the same for everyone. They are not served at all with the switch off: that path is then the assets handler's ordinary 404.
FR23 shows that `Host`, `X-Forwarded-Host` and `Forwarded` change nothing, in either direction.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed (port 0);
- placement: FR's rows are in place.

**Found and fixed:**
- the corrupt crown path, above;
- the two failures in the fuller run, above;
- the citation paths.

**I9 font scan** (`test_fonts_list.py`'s pages scan, which forbids GDS Transport anywhere in `apps/pages`):
- it now skips exactly `apps/pages/scripts/identity.mjs` and `apps/pages/identity-govuk/`, the switch-on build's own sources;
- the walker learned to skip a single file;
- FR20 proves on the real output that no default build holds what those sources write;
- a new case shows the same rule in any other pages file, a sibling script, or a sibling of the folder is still found;
- comments in `frame.ts` and `layout.njk` now say "the GOV.UK typeface" rather than the family's name.

**For the conductor:**
- **The routed-rows pins.** Closing the row meant changing the pins in seven scenario tests, plus `test_tree_parity.py` and
  `test_functions_yaml.py`. Each pinned the set of rows that carry a route to Help's and `/reports`. Each now adds
  `/accessibility-statement`, under the owner's P7 (a), and each pin's own planted fault still shows it red. **Any other
  branch with such a pin will need the same line at merge**: one in each `test_govuk_*_scenario.py` that has `routed !=`.
- **Scan map:** `GF2_SCAN_MAP_ROW.diff` proposes widening row 208
  (`test_default_build_holds_no_gds_transport.py`), which now reads `apps/pages/` and the lockfile by name and walks only its
  scratch output.

## Gaps in a test (listed, not worked)

- **The run-time `node_modules`** is judged from the lockfile's closure and the Dockerfile's prune, not from a built image
  (D246: no container from a test run). Whether `npm ci --omit=dev --workspace apps/pages` installs another workspace's
  packages was not measured. The prune covers it either way.
- **FR18's switch-off case** has no plant at `app.ts`'s own condition. The proof is the observable: nothing drawn, and the
  stylesheet 404 off and 200 on.
- **FR23** has no plant that reads the host from the request. The proof is the forged headers in both directions.
- **The image sizes** before and after were not read: no image can be built under D246.
- **The browser specs are not in CI** (`ci-wiring.patch` is still the owner's to apply), so `identity.spec.ts`'s new cases
  run only by hand.
- **The tab order:**
  - with the identity on gov.uk, the stops end with the frame's two links, then the OGL link and © Crown copyright (FR17);
  - with the identity on, the logotype link to www.gov.uk is the first stop after the skip link.

  No keyboard pin covers a switch-on page.
- **Network, while debugging the browser spec:** a first version let the browser follow a redirect itself. Playwright's route
  does not see that hop, so a request reached the real www.gov.uk. The spec now signs in through its own fetch, sets the
  cookie, and refuses any redirect. Nothing leaves the machine in the committed version.

## Not done

- No `slices.tsv` row.
- No `graphify update .`.
- No Default twin.
- No `govuk-header`/`govuk-footer` styles: the markup carries GOV.UK Frontend's classes, but the service's stylesheet is
  `packages/design`'s.

## Questions

None of the owner's kind. Where the brief was silent, I chose:
- with the identity on, the logotype takes the first name's place and the service's name follows it;
- off gov.uk with the switch on, the footer stays the slim one, as React's does.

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

**Fixed for this part:** Nothing. `govuk-frontend` 6.6.0 is in the lockfile; the identity's I9 proofs (`test_default_build_holds_no_gds_transport.py`) pass on a real build.
