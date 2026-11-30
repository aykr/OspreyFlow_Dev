# HM1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); HM1 was built after the restart. Branch `away/HM1`, cut from `away/SA1`, with
`away/SB1` merged in as instructed. Built to `drafts/admin-frame:…/admin_frame/HM1.md`, under:

- **P7 (a):** the row may name the service's own route `/`. SB1 had already written `BORROWED_ROUTES` for `top-bar-home` on `/`,
  as the owner named it.
- **Questions 2 (a) and 3 (a):** no Conduit change, and the reads as React makes them, bounded by the cases list.

Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/HM1-*.log`.

## The merge of away/SB1 (HM2's places, SB2's strip, SB1's row) into the SI line

- **The conflicts were in 17 files: every page test's stop pins** (HM2 put the places before the sign-out; SI1 put the account link
  after it). The routed-rows pins, `test_tree_parity.py`, `app.ts`'s imports and `glass-shared`'s index also conflicted.
- **How each was resolved:**
  - **Stop pins:** SB1's version, with SI1's account link added after the sign-out, in the pin's own shape.
  - **Code:** both sides kept.
  - **Routed rows:** all of GF2's, SB1's and SI2's together.
- **Two faults after the merge, fixed:**
  - **AK1's `describe` block lost its close**, because the conflict's boundary fell inside it.
  - **The account page's call pin** gained the frame's two reads.
- **Run on the merge:**
  - the GOV.UK vitest folder: 434 tests, with one failure, CS61's reader case. It passes alone (23 of 23) and failed only under
    the whole folder's load, as GF1's report recorded;
  - `test:keyboard:govuk`: 52 passed;
  - typecheck passes;
  - the glass-trees and pages-setting tests: 2362 passed.

## What was built

- **`server/home.ts`**: the GOV.UK tree's `/`. The Default tree's `/` is untouched; `app.ts` chooses by tree.
  - **The person's reads:** `GET /v1/me` (clearance, and the subject an alert's assignee names) and `GET /v1/me/rights`, as the
    person.
  - **The figures:** `loadHome` from `glass-shared`, with a `fetcher` that is this service's own Conduit call (the bearer only;
    a reply wrapped as a `Response`), and then `summariseHome`. A 403 leaves a figure out, as `loadHome` does. Any other failure
    is "could not be read" on its card alone. A 401 on the person's reads is the shared session words (SI2's).
  - **The cards:** one per place `placesFor` gives, with the words now kept once in `glass-shared` (`HOME_CARD_WORDS`, moved
    out of `HomePage.tsx`, which imports them back), its facts, and a link to the place's page when the tree serves one
    (HM2's `PLACE_PAGES`).
  - **The identity line:** "Signed in as {name}, with clearance {clearance}."
  - **Recent cases:** a table of links to `/cases?case=<id>`, in the shared summary's order (newest first).
- **`tree-govuk/home.njk`**: the cards as sections in a list, each with its own heading. There is no control but links, and no
  script.
- **Keyboard (rule 13):**
  - `keyboard/home.spec.ts` HK1: Enter on the Glass's card, then on a recent case;
  - `scripts-off/home.spec.ts`: the card by Enter with no script.
- **The pins.**
  - The sign-in's own home render now reads Home's figures. Help's HP4 and the frame's FR11 clear the calls after sign-in, and
    pin only their own page's reads.
  - The routed-rows pins, the alert-queue dict and `test_tree_parity.py` gain `top-bar-home`'s `/`.
  - Help's plant "a row routed with the list left short" now routes `panel-frames`, since `top-bar-home` is routed for real.
  - The frame scenario's KNOWN plant now anchors on `panel-frames`.
- **Scenario HO** is a new section after SG, with HO1 to HO9.
  - **The row:** `top-bar-home` names them, borrows `/` and leaves `KNOWN_WITHOUT_SCENARIO`.
  - **Its test:** `tests/glass_trees/test_govuk_home_scenario.py` holds the table, the tests, the row (including that
    `BORROWED_ROUTES` names it) and the placement, with plants.

## The figures' routes (question 2: no Conduit change)

`loadHome` reads only routes the Conduit has:
- `/v1/investigations`;
- per case: `…/alert-queue` (`read_alert_queue`), `…/alert-queue/counts`, `…/held-rows` (`read_held_rows`), `…/ingest/recipes`
  (`edit_pipelines`) and `…/explore/counts` (`investigate`);
- `/v1/admin/system` (`administer_system`);
- `/v1/admin/dashboards` (`manage_dashboards`).

## The cost of a render (question 3)

The fixture has two cases. A holder of `investigate`, `read_alert_queue`, `triage_alerts` and `edit_pipelines` gets, in one render:
- the page's own reads: `/v1/me` once, `/v1/me/rights` once, the list once, and three reads per case (6);
- the frame's reads: `/v1/me/rights` and `/v1/handling-scheme`, once each.

HO7 pins that each route is read once overall and once per case. For five cases the per-case reads would be 15.

## Red, then green

- **Red** (`HM1-red.log`): `home.test.ts` against the merge's `app.ts` and the stub `home.njk`. HO1, HO2, HO3, HO5, HO6 and HO7
  failed.
  - HO4 and HO8 passed: they hold what was already so.
  - HO9 passed vacuously, so I strengthened it to require the two cards.
- **Plants:**
  - HO2: a 403 is never drawn as "could not be read" or as zero;
  - HO5: a 500 is said on its card alone;
  - the scenario test's plants.
- **Green:**
  - `home.test.ts`: 9 passed;
  - `test:keyboard:govuk`: 54 passed, with HK1 and the scripts-off case;
  - the scenario selection: 1143 passed, after the frame scenario's plant fix.

## The fuller run

`HM1-checks.log`:

- `npm test --workspace apps/pages`: 1321 passed, 4 failed:
  - two are the namespace's known traversal probes;
  - CS61's reader case and CS38 fail only under the whole suite's load. Each passes alone: `case-views.test.ts` 23 of 23, and
    `cases-new.test.ts` 21 of 21 (`HM1-cn.log`). GF1's report saw CS61 do the same.
- `test:keyboard:govuk`: 54 passed.
- Lint, typecheck and `no_react_check` pass. Gates: all pass but one citation in SA1's report (a short path), fixed on `away/SA1`
  and merged.
- pytest, the standing list plus every scenario, theme, font, build and pages-setting file of this line: 1377 passed.
- Ruff passes.
- **The React workspace's unit run: 3990 tests passed, but one file failed to load.** `govukChrome.test.tsx` still read SA1's
  moved script at its old path. That is SA1's fault: fixed there (`e4a7493fe`, its report says so) and merged here. The file
  passes, 15 of 15.

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| HO1 to HO8 | each its own case |
| HO9 | `home.test.ts`, plus the keyboard and scripts-off specs |

**Access control:**
- HO2: a 403 leaves the figure out.
- HO3: no rights means no card.
- HO4: unsigned, nothing is asked (the sign-in's own `POST /v1/session-events` report is the sign-in's, filtered by name).
- The fetcher sends only the bearer, through `conduit.ts`.

**Clear on:**
- no case id in the visible text (HO6);
- no secret;
- who made it: nothing;
- ports: none fixed;
- folder walks: none new.

## Gaps in a test (listed, not worked)

- **The Admin card's figures** (System and dashboards) are not asserted beyond being drawn: HO1's holder has neither right.
- **"Needs your attention" is NY1's**, not drawn here.
- **"Recent cases" are in the summary's order (newest first)**, not "in the order sent", which is what the brief's HO6 said.
  This follows React's Home.
- **The Home styles** (`.govuk-home-cards`) are not written.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.

## Questions

None new.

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

**Fixed for this part:** HO1 expects Admin's card at `/admin`, which main serves; `/admin/people` is no longer served (`c8b23086f`). No code change: `home.ts` already said `/admin`.
