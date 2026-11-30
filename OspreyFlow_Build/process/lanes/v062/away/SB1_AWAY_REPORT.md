# SB1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); SB1 was built after the restart. Branch `away/SB1`, cut from `away/SB2`.
`away/SB2` was later merged in again to take one fix, described under "Found and fixed". Built to
`drafts/admin-frame:…/admin_frame/SB1.md`, under the owner's answers of 28 November:

- **O-F3 (a):** the canvas's dimmed and grouped counts are a part-of-function line.
- **P7 (a):** a row may name a route the service already serves; for `status-bar`, that route is `/help`.
- **Question 3 (a):** the sentence goes above what it qualifies.

Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/SB1-*.log`.

## The built GOV.UK pages, the routes each reads, and the withheld flags (step 1)

| Page | Routes read | A withheld flag for what the page draws? |
| --- | --- | --- |
| `/help`, `/accessibility-statement` | none | no |
| `/admin/people` | `GET /v1/admin/people`, `GET /v1/admin/roles` | no |
| `/reports` | `GET /v1/investigations/{id}/reports` (`ReportFigures`) | no |
| `/packs/trends` | the pack's draft or published read (`PackDraft`, `PublishedPack`) | **yes**: `withheld`. The page already says `WITHHELD_ITEMS_SENTENCE` through F2's macro, F2's first caller. |
| `/cases`, a case's page, its views, New case | `GET /v1/investigations`, `…/{id}`, `/brief`, `/history`, `/views`, `/v1/me`, `/v1/me/rights`, `/v1/datasets` | no |
| `/cases/boards` | the boards list and a board's open | Each node's and link's `Provenance.sources_withheld` is about its sources. The page draws no sources: `boardsWords.ts` leaves `sources` and `sources_withheld`. So it says nothing of them. |
| `/alert-queue` | `GET /v1/investigations`, `…/alert-queue` | no: an entry is withheld whole, with no flag |
| `/cases/document` | `…/documents/{id}/reader` (`DocumentReaderView`) | no |

So **no built page gains the sentence in this part**: the one page whose route flags what it draws already says it. Pages built
later call the macro themselves.

## What was built

- **`apps/pages/test/govuk/withheld.test.ts`** (SB10 to SB15), on the packs fixture with an item hidden from the reader:
  - the sentence once, with no number;
  - with the flag false, nothing and no empty paragraph;
  - a `withheld_count: 37` planted beside the flag, printed nowhere;
  - a refused read is the 404 page, with no sentence;
  - only `pack-trends.njk` calls the macro, and no template writes a sentence of its own. The board's `sources_withheld` is
    left, as `boardsWords.ts` says;
  - the sentence is a paragraph with no stop.
- **The row closes, on the owner's two answers:**
  - **`PARITY_EXCEPTIONS.yaml`** gains the `status-bar` part-of-function line: "The canvas's dimmed and grouped counts …
    they are the live graph's (GG2e) …". `agreed: "the owner, 28 November 2026 (O-F3 (a))"`.
  - **The `status-bar` row's route is `/help`.**
- **`scripts/tree_parity.py`**: `_check_unique_routes` refused two rows on one route ("one route belongs to one function").
  P7 (a) says `test_tree_parity.py` accepts a row naming a route the service already serves. I added `BORROWED_ROUTES`,
  written out row by row as the owner named them: `/help` for `status-bar`, and `/` for `top-bar-home` and `needs-you`. Any
  other pair is still refused, and the docstring says why.
  - **This is the gate behind I22, where the workspace is removed from a deployment once the tree is complete.** It now lets
    those three rows count as having their page when that page is listed, exactly as P7 (a) intends.
  - `test_only_the_owners_borrowings_may_share_a_route` shows the table, a refused pair (`admin` on `/help`), and a refused
    borrowing on another route (`status-bar` on `/cases`).
- **The routed-rows pins** in the seven scenario tests, `test_tree_parity.py` and `test_functions_yaml.py` gain `status-bar`'s
  `/help`.
- **Scenario SB**: rows SB10 to SB15, in place after SB2's. The row names them, and the scenario test now also checks the
  route and the exception line, with plants: the route emptied, and the line removed.

## Found and fixed (a fault SB2 had left)

**The Studio frame's scenario test broke on SB2's heading.** `test_studio_frame_scenarios.py` found its section by the prefix
`"## Scenario S"`, which since SB2 first matches `"## Scenario SB"`. Every case in that file failed: 17 failures. SB2's fuller
run did not list the file, so it did not show this; this part's wider selection did.

- **The fix:** the full heading, `"## Scenario S —"`, and its one message, committed on `away/SB2` and merged here.
- The anchor `SB` is `INDEX.md`'s own; the collision is worth the conductor's note for any later anchor that begins with `S`
  (or with another existing section's letters).

## Red, then green

- **Red:** no behaviour of a built page changes in this part, so `withheld.test.ts` passes on SB2 too. Its cases are proofs of
  what F2 built and of what no page does. Its plants:
  - SB12: the planted count;
  - SB14: a template carrying a sentence of its own, which the same reading would find.

  The row plants are `test_each_check_is_red` and `test_only_the_owners_borrowings_may_share_a_route`.
- **Green:**
  - `withheld.test.ts`: 6 passed;
  - the glass-tree scenario selection: 566 passed, after the two fixes below (`SB1-py.log`);
  - the Studio frame, route-pins, status-bar and pages-setting tests: 610 passed (`SB1-py2.log`).

## The fuller run (`SB1-checks.log`, then `SB1-ruff.log`)

- `npm test --workspace apps/pages`: 1291 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 51 passed.
- Lint, typecheck, `no_react_check` and every gate pass.
- pytest, the standing list plus the status-bar, frame, Studio frame, alert-queue and pages-setting files: 1153 passed.
- Ruff found four long lines in `tree_parity.py`, mine. They are fixed and it passes.

**Fixed along the way:**
- **`withheld.test.ts`'s header listed every route of the tree**, which `test_route_pins.py` refuses (a page added later
  would have to edit it). It now names the pages in words.

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| 1 | SB10 |
| 2 | SB11 |
| 3 | SB12 |
| 4 | SB13 |
| 5 | SB14 |
| 6 | SB15 |

**Access control:** SB12 shows a count beside the flag is printed nowhere. SB13 shows the refusal is the 404 page with no
sentence.

**Clear on:**
- secrets: none;
- who made it: nothing;
- ports: none fixed;
- folder walks: `withheld.test.ts` reads `tree-govuk/*.njk` by listing that one folder, which `test_route_pins.py`'s row
  (`scan_map.tsv:169`) already covers for `apps/pages/test/`.

## Gaps in a test (listed, not worked)

- **SB12 does not pin whether the reader accepts or refuses the extra key.** A planted `withheld_count` may make the page
  answer "could not be read" rather than draw the pack. Either way the count is nowhere, and the case asserts only that.
- **SB14's plant is shown on the template's text,** not through a rendered page.
- **A Studio page's own sentence is not checked here.** `DATASET_WITHHELD` in `studioWords.ts` is the Default tree's.

## For the owner

**The tree-parity rule changed** (above) on P7 (a)'s words. With `status-bar` at `/help`, that row now counts as having its page
whenever `/help` is in the route list. The tree is still partial, because other rows have no route. HM1 and NY1 are expected to
use the `/` borrowings. If the owner meant P7 (a) to need a decision record, the change is one table and one test to remove.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.

## Questions

None new: O-F3 (a) and P7 (a) are the owner's answers, built as he gave them.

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

**Fixed for this part:** Nothing.
