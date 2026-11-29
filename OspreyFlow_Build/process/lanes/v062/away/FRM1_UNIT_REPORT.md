# FRM1: the frame, Home, sign-in and status parts, with Admin's AD3e3 and AD3f (away review, 29 November 2026)

Away review session, working alone on the owner's word of 29 November 2026. I did not build this unit. Branch `catchup/frame`, made
from `origin/main` at `7a256e323` (merge: slice CO3m), with no commit of main's since. Nothing pushed, rebased or merged into main.
No container started.

**Merged in, in order:**
1. `catchup/admin` (`673720426`, the reviewed Admin unit: one summary commit past main);
2. `away/AD3f2` (`a1cc2ab1b`, which holds `away/AD3e3` and `away/AD3f1`);
3. `away/NY1` (`a5bcfad4f`, which holds `away/GF1`, `GF2`, `HM2`, `SB2`, `SB1`, `SI1`, `SI2`, `SA1` and `HM1`).

`git merge-base --is-ancestor` confirms all thirteen tips are in `catchup/frame`. `catchup/admin2` (at main, another session's
worktree) was not taken: it was not named.

## The parts, in order

Thirteen parts, which is over the ten the instructions allow. **Split, if the owner wants one:**

- **FRM1a, the frame and the shell (10):** GF1, GF2, HM2, SB2, SB1, SI1, SI2, SA1, HM1, NY1, in that order (each cut from the last).
- **FRM1b, Admin (3):** AD3e3, AD3f1, AD3f2, in that order.

The two halves are not independent. FRM1a's frame adds two reads and four stops to every GOV.UK page, and FRM1b's Admin pages
render inside that frame. The fixes on this branch (the pins, and Admin's 401 body) belong to their merge. **I would merge the unit
whole.** If the owner does split it, FRM1b goes first and FRM1a carries the catch-up commits.

## Acceptance (the union of the briefs' rows; run from `OspreyFlow_Core` through `d246_ns.sh`)

```
npm exec --workspace apps/pages -- vitest run test/govuk/frame.test.ts test/govuk/frame-places.test.ts test/govuk/marking-strip.test.ts \
  test/govuk/withheld.test.ts test/govuk/account.test.ts test/govuk/session-words.test.ts test/govuk/signin-assets.test.ts \
  test/govuk/home.test.ts test/govuk/home-needs-you.test.ts test/govuk/admin-person-sign-in.test.ts test/govuk/admin-person.test.ts \
  test/govuk/admin-people.test.ts test/govuk/admin-roles.test.ts test/govuk/admin-index.test.ts test/govuk/admin-teams.test.ts
npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts identity.spec.ts
pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_frame_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_default_build_holds_no_gds_transport.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_status_bar_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_account_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_home_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_roles_scenario.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py
```

The checks: `npm test --workspace apps/pages`, `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs`,
`npm exec --workspace apps/workspace -- vitest run`, and `node --test ../OspreyFlow_Build/tests/keycloak_theme/*.test.mjs`.

## What was run, and the results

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

## Fixed

1. **A bad merge, adminPeople.ts.** `away/NY1` (SI2) changed `server/adminPeople.ts`, which main deleted when AD3c moved the page
   into `server/admin/`. I dropped the file, and fix 6 carries its change (`18580380c`).
2. **Merge conflicts kept whole.** `boards.ts` keeps main's `readBoard` (GG4d), which now passes the 401 body. `boardsWords.ts` keeps
   GG4d's `draw` and SB2's `markings`. `glassShared.d.ts` keeps GA1a's, AD3's and the frame's declarations, none of them twice. The
   help scenario's plant keeps main's form. The Admin People and boards pins take the frame and the Admin navigation together
   (`48960e6dd`, `18580380c`).
3. **25 red page tests from the meeting of two lines** (`c8b23086f`, `cc754808f`). Main's Admin (AD3c to AD3f), Ask (GA1a) and
   boards' drawing (GG4d) pages were built without the frame. Their pins now take the frame's two reads, its place link, its
   account link and its footer, after each page's own. Admin's place and card go to `/admin`, which main serves; `/admin/people`
   is no longer in the route list, so `/admin` was already what the code drew. The withdraw banner is read inside `<main>`, past
   the context banner.
4. **SI2's known defect: `/reports` drew a Conduit 401 as its 502 page** (`8e6e06b1e`, red then green). It now gets the ended-session
   page: status 401, the shared words (a disabled account said as one), and *Sign in again* back to the page.
5. **`test_fonts_list.py` was red once the pages were built.** SA1's route compiles to `dist/server/signinAssets.js`, which names
   `/assets/govuk`. Only its source was skipped; the built file is now skipped with it (`d5b737fdf`).
6. **CS61 (`case-views.test.ts`) went past the 5 s limit,** because the frame adds two reads to each of its many renders. It is
   given 30 s, as `cases.test.ts`'s census cases are (`842e56f03`).
7. **Admin's 401s dropped the Conduit's body**, so a disabled account met "your session has ended" on every Admin page (fix 1's lost
   change). The index's rights read, People, a person's lifecycle and Roles now pass it (`061be3f6d`, red then green, AX11).

## For the backlog

- **Admin pages read `GET /v1/me/rights` twice per render:** once for the side navigation (`admin/page.ts`), once for the frame's
  places (`places.ts`). Both are correct; one is redundant. The frame could take a section's `rights` from the outcome, as the
  side navigation already does.
- **The frame's two reads come on every page render,** so each page with a call pin must append `FRAME_READS`. Any branch adding
  a page test will meet this at merge (HM2's report said so too).
- **CS61's census renders the page many times** and, with the frame's reads, went past 5 s; it was given 30 s (`842e56f03`). A
  smaller world would be faster.
- **The skip of `dist/server/signinAssets.js` in the font list** means a GDS face planted in that one built file would not be
  caught. The source is skipped for the same reason, and SG18 reads the folder it serves. A planted case at the built path would
  close this.
- **`/reports`' 401 has no keyboard or scripts-off case** of its own (the ended page is SG16's, and it is shared).
- **The alert queue answers a 401 in its own words, not the shared ones** (SI2's finding). It is a working page, so it is left as
  it is.
- **The Default tree's Studio pages** (`model.ts`, `datasetMap.ts`, `studio.ts`) still pass no body (SI2's finding; Default tree).
- **The statements' words are placeholders** ("TODO: statement", "TODO: cookies"; GF1's finding). They are client-facing words,
  and AD4e's.
- **AD3f2's `&role=<id>` page address** was defined by AD3f2, because AD3f1's brief never defined it (AD3f2's note). Keep it, or
  move the team to `&team=1`.
- Each part's own "Gaps in a test" lists stand as written. None was worked here.

## Access

- **`custom_roles.role_refusal` checks every right in a body, not only the ones a change adds** (AD3f1's finding). It is
  stricter, not looser: a giver without an administration right cannot re-save a role that holds one. Nothing is exposed today.
  Whether to narrow the check is the owner's call (below).
- Nothing found that lets anyone see or change what they must not. The frame's reads are made as the person. The marking strip
  draws from the view the page drew, never from the route's list. The 404 page and every refusal make neither of the frame's
  reads (FR27, SB4). `/assets/govuk/*` serves only the build folder's own files, with no session read.

## For the owner

- **The diffs left by the parts, each for you to apply or not:**
  - `GF1_ADR152_DECISION14_CITATION.diff`: two line citations in ADR-152 decision 14 that moved (`deployment.py:1656` → `:1709`,
    `harness/render.py:1045` → `:1160`). Options: (a) apply it; (b) leave the citations stale.
  - `GF2_SCAN_MAP_ROW.diff`: the scan-map row for `test_default_build_holds_no_gds_transport.py`, widened to the page service's
    files, which its `test_fr20_*` to `test_fr22_*` cases read (for the conductor, convention 8). Options: (a) apply; (b) leave, and
    the scan map under-reports what that test reads.
  - `HM2_ADR145_PLACES_PATH.diff`: ADR-145's path for the places table, now `glass-shared/src/shell/places.ts`. Options: (a) apply;
    (b) leave.
- **AD3f1: should `role_refusal` check only the rights a change adds?** (a) Leave it as it is: stricter, and the page says so up
  front. (b) Check only the added rights, so a giver can rename a role holding a right they cannot give. This is an access rule.
- **SB1: the tree-parity rule was changed on your P7 (a).** With `status-bar` at `/help`, that row counts as having its page. Options:
  (a) keep it as built; (b) require a decision record first, in which case one table and one test come out.
- **Split or whole:** (a) merge FRM1 whole (my recommendation); (b) split it as FRM1a and FRM1b, above.

## What the unit waits for

Nothing on this branch. It waits for the orchestrator's merge to main. The owner's answers above change no code on it today.
One server-only check could not run here: `tests/harness/test_page_addresses_caddy.py`, which needs the real Caddy
through Docker. GF1 changed `harness/render.py` and `cluster.py`, so it should be run on the test server under a lease before
the merge. That is the one install or start risk not checked here.
