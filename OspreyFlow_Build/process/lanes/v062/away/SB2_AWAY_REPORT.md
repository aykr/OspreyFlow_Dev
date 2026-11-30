# SB2: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); SB2 was built after the restart. Branch `away/SB2`, cut from `away/HM2`.
Built to `drafts/admin-frame:…/admin_frame/SB2.md`. The brief's three questions were built as (a):

- the 404 page says the floor alone, with no read;
- a failed scheme read leaves the floor alone;
- the strip takes the classifications of the items the page itself draws.

Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/SB2-*.log`.

## What was built

- **The floor reaches the service.**
  - `harness/pages_service.frame_environment` always writes `OSPREY_PAGES_MARKING = harness.site.marking_floor(config)`: the
    deployment's `governance.marking`, or the scheme's lowest. A marking outside the scheme is refused at render, in that
    function's own words.
  - `config.ts` reads it into `frame.marking`. It refuses an empty value, a line break, or more than 64 characters, naming
    the setting and never the value.
  - `frameView` gives `markingFloor`.
- **`apps/pages/server/markingStrip.ts`** wraps `res.render`, as HM2's places do, for the GOV.UK tree. For a page's own render
  below 400 (not the `error` view, and with a session and a forwarder), it:
  1. reads `GET /v1/handling-scheme` once, as the person;
  2. takes `classification` as the order;
  3. hands the layout `frameMarking = screenMarking(view.markings, order, floor)`, F2's moved function.

  If the read fails, or its body is not the route's, `frameMarking` is the floor. Every other render (the 404 page, every
  refusal and error) draws `frame.markingFloor` from the layout itself, with no read. It is wrapped before the places, so each
  render reads the rights and then the scheme.
- **The layout** draws F2's `markingStrip` macro under the skip link and above the header, on every page. It has no stop, no
  script, no style and no colour class.
- **The pages that draw marked items give their markings in their own view:**
  - the board page (`boardView`): every node and link it draws, drawn and loaded. Never the route's own `markings` list,
    which is the markings the reader may choose;
  - trends shown together (`view()` in `packTrendsWords.ts`): each drawn trend's own marking, never the pack's.

  No other built page draws a handling: `classification` appears only in `boardsWords.ts` and `packTrendsWords.ts` across
  `server/views/*Words.ts`.
- **The fixture.** `boardsConduit.ts` serves `GET /v1/handling-scheme` (any signed-in person, no right) as the real route does.
  It can be made to fail (`scheme_answer`, `scheme_no_answer`). Its header comment says so.
- **The pins.** The frame's reads are now two. `test/support/frameRead.ts` gains `SCHEME_READ` and `FRAME_READS`, and every
  pin that named HM2's one read now spreads both (12 files, by one script).
  - AM3's tokens are now three per render.
  - The stop pins are unchanged: the strip has no stop.
  - `test_pages_setting.py`'s `VALUES` gains `OSPREY_PAGES_MARKING`, and GF2's `OSPREY_PAGES_GOVUK_IDENTITY`, which GF2
    missed because no reference render has the switch on. Each is a value `config.ts` refuses.
- **Scenario SB** is a new section in `spec/08`, directly after Scenario FR, with rows SB1 to SB9. The `status-bar` row names
  `A3, SB1, …, SB9`, with its route still empty: it closes in SB1, under P7.
  `tests/glass_trees/test_govuk_status_bar_scenario.py` holds the table, the tests, the row and the placement in step. It is
  also SB7's own test, rendering the reference's `small` shape in memory.

## Red, then green

- **Red** (`SB2-red.log`): `marking-strip.test.ts` against HM2's `app.ts` and `layout.njk`. SB1 to SB5 and SB8 failed. SB6 is
  the rule's own case, so it passed. SB9 then passed vacuously, so I strengthened it to require a strip first.
- **Plants**:
  - SB1: the strip under a page's own block, so `/help` shows none;
  - SB2: the floor alone;
  - SB3: the route's `markings` list, which says OFFICIAL-SENSITIVE where the drawn items are OFFICIAL;
  - `test_each_check_is_red`: a dropped row, a case renamed, a moved citation, A3 dropped, and the section moved;
  - SB7: the variable left out, or set otherwise.
- **Green**:
  - `marking-strip.test.ts`: 8 passed;
  - the GOV.UK vitest folder: 397 passed (`SB2-pages2.log`, after `SB2-pages1`'s 21 pins);
  - the scenario files, `test_pages_setting.py` and `test_cluster_install.py`: 582 passed.

## The fuller run (`SB2-checks.log`)

- `npm test --workspace apps/pages`: 1285 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 51 passed.
- Lint, typecheck and `no_react_check` pass. Every gate passes, citations included.
- pytest, the standing list plus this part's: 1131 passed.
- Ruff passes.

## Review against the brief (as the line's verifier would)

**Acceptance points:** all nine have a case.

**Access control:**
- SB3: a SECRET item on the board is not sent to an OFFICIAL-SENSITIVE reader. The strip stays OFFICIAL, and "SECRET" is
  nowhere on the page.
- SB4: the unknown path's 404 is byte for byte the same for two readers of different clearance (once the per-session token and
  nonce are made the same), and says the floor. A board the reader may not open is the 404 page with the floor. Neither makes
  a scheme read.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed;
- folder walks: none new (the scenario test reads named files);
- placement: SB is directly after FR.

## Gaps in a test (listed, not worked)

- **Only one built page shows a marking above the floor in a page test.** SB2 proves the board page. Trends shown together
  gives `markings`, but no page case shows a strip above the floor there.
- **No plant at the middleware's own status check.** The proof is the byte-for-byte 404 comparison and the zero read count.
- **Without the harness, the strip can be empty.** With `OSPREY_PAGES_MARKING` left out (a test's or a developer's start, never
  the harness's) and the scheme read failing, the strip is empty: `stripMarking([], null, null) === ""`. The harness always
  sets it (SB7). Whether `config.ts` should refuse to start without it on the GOV.UK tree was not decided. It would touch
  every start-up test.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.
- No style for `.classification-strip` on the page service.

## Questions

None.

## Found after this report (fixed on this branch)

`OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py` found its section by the prefix `"## Scenario S"`, which since
this part matched `"## Scenario SB"` first, and every case of that file failed. The file was not in this part's fuller run. Fixed on
this branch by the full heading `"## Scenario S —"` (commit "the Studio frame's scenario test finds its own section"), found by
SB1's wider run, which is green with it.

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

**Fixed for this part:** The frame's second read (`GET /v1/handling-scheme`) was added to the call pins of the pages main built without it (Admin, Ask, boards' drawing): `c8b23086f`. `boardsWords.ts`'s merge keeps both GG4d's `draw` and SB2's `markings`.
