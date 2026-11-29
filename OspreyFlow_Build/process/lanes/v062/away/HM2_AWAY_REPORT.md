# HM2: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); HM2 was begun and finished after the restart. Branch `away/HM2`, cut from
`away/GF2`. Built to `drafts/admin-frame:…/admin_frame/HM2.md`. The brief's three questions were built as (a):

- the rights are read after the page decides;
- there is no datasets line and no cross-link in the banner;
- there are no counts beside a place.

Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/HM2-*.log`.

## What was built

- **The table, kept once.** `places.ts` and `places.json` moved from `apps/workspace/src/shell/` to
  `packages/glass-shared/src/shell/`, beside `placesByRole.json`, the record `test_place_routes.py` already reads.
  - **I did not use the brief's `src/places/`.** Keeping the two place records together seemed the better home. This is
    recorded here, not a question.
  - `YOU_ARE_IN` (the banner's words) moved with them from `ContextBanner.tsx`.
  - `Place` is exported as `PlaceEntry`, because `home/homeData.ts` already exports a `Place`.
  - Every React importer now imports `@ospreyflow/glass-shared` (11 files). `PLACES_JSON` in `test_guides.py` and
    `test_place_routes.py` points at the new path. The cited paths in comments, `services/api/guides.py`, `spec/02` and the
    workspace were updated to match.
  - **`spec/06_DECISIONS.md` names the old path twice.** It is not edited: `HM2_ADR145_PLACES_PATH.diff` is for the owner.
- **`apps/pages/server/places.ts`**: a middleware for the GOV.UK tree alone. It wraps `res.render`, so the read happens
  inside the page's own render, after the page has decided. For a render below 400, other than the `error` view, with a
  session and a forwarder, it:
  1. reads `GET /v1/me/rights` once, as the person;
  2. computes `placesFor`;
  3. links each place to the first of its pages the tree's `routes.yaml` lists. The Glass goes to `/cases`, Rules and
     Monitoring to `/alert-queue`, Admin to `/admin` or else `/admin/people`, and the Studio to `/studio`, which is not yet
     listed, so the Studio is not linked;
  4. hands the template `framePlaces`.

  Where the read fails, `framePlaces` is not set: no places, no banner, nothing said. The current place comes from the path:
  `/cases` and `/packs` are the Glass's; `/alert-queue` and `/reports` are Rules and Monitoring's; `/admin` is Admin's;
  `/studio` is the Studio's. `/help` and the statements page are in no place.
- **The layout**:
  - `<nav class="govuk-places" aria-label="Places">`, after the names and before the sign-out, with `aria-current="page"` on
    the current place;
  - a `govuk-notification-banner`, `role="region"` and labelled "Where you are", after the phase banner: "You are in
    {place}", and on a case's page (`view.kind === "case"`) "· {case name}" from the page's own view.

  There is no script or handler in either.
- **The pins.** The frame now reads once per render, so every page test that counts calls or stops gains it:
  - **Call pins** (12 vitest files): one `FRAME_READ` (`test/support/frameRead.ts`) after each 200 render's own calls. A
    4xx/5xx render (CS24's 502, CS59's 422) has none, which the pins now show.
  - **Stop pins:** `GLASS_PLACE_STOPS` / `GLASS_PLACE_HREFS` after the skip link, in the vitest files and in the
    `*Server.ts` keyboard constants. Only the fixtures whose rights open the Glass gain it.
  - **Setup splices:** `alert-monitoring.test.ts` and `alert-queue.test.ts` now clear the sign-in's own home render read.
  - **Restated assertions:** HP4 and FR11 ("asks the Conduit nothing") now say the page asks nothing and the frame reads
    once. Their `spec/08` rows say so too.
- **Keyboard (rule 13)**: PK1 in `keyboard/cases.spec.ts` and PO1 in `scripts-off/cases.spec.ts` each open the Glass by Enter
  from a case's page and check the banner, including the case's name.
- **Scenario FR**: FR25 to FR34, in place after GF2's rows. The `govuk-frame` row names them, and the scenario test reads
  `frame-places.test.ts`.

## Red, then green

- **Red** (`HM2-red.log`): `frame-places.test.ts` against GF2's `app.ts` and `layout.njk`, with the new module present but not
  wired. FR25, FR29, FR30 and FR33 failed; the other six passed. Those six are negative or table invariants that already held
  on GF2; each has its plant:
  - FR26: a place drawn on no right, in the layout;
  - FR29: no `aria-current`;
  - FR30: `/studio` added to the route list, after which the Studio is linked;
  - FR25: every right given, after which every place is offered.
- **Green**:
  - `frame-places.test.ts`: 10 passed;
  - the GOV.UK vitest folder: 397 passed (`HM2-pages5.log`), after the pin passes (`HM2-pages1` to `-4` show 35, then 27,
    then 7, then 2 failing);
  - `test:keyboard:govuk`: 51 passed, including PK1 and PO1;
  - the React workspace's unit run: 413 files passed, with the import changed;
  - typecheck passes, after typing `res.render`'s callback;
  - the scenario, guides, place-routes, `glass_shared_*` and `functions_yaml` tests: 582 passed.

## The fuller run

`HM2-checks.log`, then `HM2-fix.log`:

- `npm test --workspace apps/pages`: 1277 passed, 2 failed. The two are the namespace's known traversal probes, as in F2, GF1
  and GF2.
- `test:keyboard:govuk`: 51 passed.
- Lint, typecheck and `no_react_check` pass.
- Gates:
  - UI words, design, route coverage and test-file coverage pass.
  - Doc citations failed on two lines of GF2's own report, which cited the identity script by a short path. Both are fixed
    here; the copy on `away/GF2` still holds them. It now passes: 3434 files, every cited path exists.
- pytest, the standing list plus this part's: 1637 passed.
- Ruff found one long line in `services/api/guides.py`, from the path change. It is fixed and passes.
- The React workspace's unit run: 413 files and 4005 tests passed.

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| 1 | FR25 |
| 2 | FR26 |
| 3 | FR27 |
| 4 | FR28 |
| 5 | FR29 |
| 6 | FR30 |
| 7 | FR31, PK1 and PO1 |
| 8 | FR32, the workspace unit run, and `test_place_routes.py` on the new path |
| 9 | every pin |
| 10 | PK1 and PO1 |

**Access control:**
- FR26: no rights means no places.
- FR27: the unknown path's 404, and the 404 of a case the fake does not hold, are byte for byte the same for a reader with
  every right and one with none, once the anti-forgery token and nonce are made the same. Neither makes a rights read.
- **The places are never the control:** each place's page makes its own read, and the Conduit refuses. FR26's plant shows a
  drawn place changes nothing in the page.

**Real call site:** the middleware runs in the real `createApp`, against the real page list and layout, and the read goes to a
fake Conduit over HTTP.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed;
- folder walks: none new;
- placement: FR's rows are in place.

## Gaps in a test (listed, not worked)

- **FR31's banner.** That the banner adds no read is shown by the CS8 and CS59 pins: one `FRAME_READ` and nothing else.
  FR31's own case tests `bannerFor` directly, plus PK1 and PO1 in a browser. No separate counted-fixture case exists for it.
- **FR27's plant.** There is no plant at the middleware's own status check (the wrapper made to read on a 404). The proof is
  the two 404s compared byte for byte, with no read counted.
- **Nothing beyond the Glass is reachable from a fixture yet.** No page test's fixture grants the rights that open Admin or
  Rules and Monitoring together with a page of theirs, so only the Glass appears in the existing pins.
- **The rights are read twice on some pages.** A page that reads `/v1/me/rights` itself (the cases list, New case, the boards
  list) now has it read twice in one render: its own read and the frame's. Sharing one read per request was not built.

## For the conductor and the owner

- **SB2 adds the frame's second read** (the handling scheme). The pins will move again there.
- **The row these rows belong to.** The `top-bar-home` row is where the places and banner belong, but it is still in
  `KNOWN_WITHOUT_SCENARIO`. FR25 to FR34 are named on `govuk-frame`, the row this scenario's test holds. HM1, which closes
  `top-bar-home` at `/`, can move them.
- **Merge collisions.** The pin edits touch every GOV.UK page test, so a branch adding a page test with call or stop pins
  needs the same lines at merge.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.
- No styling for `.govuk-places` on the page service: the React `places.css` is the workspace's.

## Questions

None.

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

**Fixed for this part:** Admin's place is `/admin`, which main serves since AD3c; `/admin/people` is no longer in the route list. FR25 and FR29 now expect `/admin`, and the frame's place link was added to the Admin pages' stops (`c8b23086f`, `cc754808f`). No code change: `PLACE_PAGES` already listed `/admin` first.
