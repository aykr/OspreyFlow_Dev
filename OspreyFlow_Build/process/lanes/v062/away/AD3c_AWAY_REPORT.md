# AD3c: away report (28 November 2026, overnight away session)

Branch `away/AD3c`, cut from `away/F2`, with `away/F1` merged in (the owner's exception, merge commit `303683bff`). Built to
`drafts/admin-frame:…/admin_frame/AD3c.md` and INDEX.md's conventions. Nothing pushed, merged into main or rebased.

## What was built

- **Scenario AX, written first** in `spec/08`, directly after "Cross-cutting assertions" (AX1 to AX15). AP7, AP8 and AP10 and
  AP's opening paragraphs are amended for the new address, the side navigation's read and its stop. The `admin` row's
  `scenario` now lists AP1 to AP11, then AX1 to AX15. Its route stays empty, and its comment says the last section's part
  writes it.
- **`/admin`, one page, the section in its query** (`server/admin/page.ts`: id `admin`, GET and POST, GOV.UK only). The
  page module replaces `adminPeople` on the same line of `pageList.ts`. `routes.yaml`'s `/admin/people` became `/admin` on
  the same line.
  - A `section` that is not exactly one plain listed id (empty, given twice, `..`, `People`, `people/x`, `section[x]`,
    unknown) gets the 404 page, and nothing is asked.
  - A POST to a section with no write, or to the index, gets the same 404 page.
  - Two section ids that clash refuse the service's start.
- **`server/admin/sections.ts`**: append-only and union-merged. There is a new line in `.gitattributes`, and
  `test_page_lists_merge.py` reads it by the page list's rule, with a two-branch merge case in either order and four
  plants. Entries are of the form `{ id, label, group, order, right, get, post? }` (`server/admin/section.ts`). The menu's
  order is the group, then the order field (`navGroups`), never the line order.
- **`server/admin/coming.ts`**: "Approval rights" and "Uploads", in `sections.json`'s words, shown as words with the word
  Coming and no link.
- **People moved, its behaviour unchanged**: `server/adminPeople.ts` became `server/admin/people.ts`, which returns an
  outcome rather than rendering. `tree-govuk/admin-people.njk` became `tree-govuk/admin/people.njk`, which extends the frame.
- **The frame** (`tree-govuk/admin/frame.njk`): the one h1, then `<nav aria-label="Admin sections">` with an h2 per group
  and `aria-current="page"` on the current section, then the section. **The index** is `tree-govuk/admin/index.njk`, and
  its words are in `server/views/adminWords.ts`.
- **The fixture corrected and extended** (`test/govuk/adminPeopleConduit.ts`):
  - `/v1/admin/people/rows` serves GET alone (the false `DELETE` is gone);
  - `GET /v1/me/rights` takes the principal and no right, and answers 401 with no bearer or an unknown one;
  - it gains the `rights_answer` and `rights_no_answer` options.
- **Tests**:
  - `test/govuk/admin-index.test.ts` (AX1 to AX15);
  - `test/govuk/keyboard/admin-index.spec.ts`;
  - `tests/glass_trees/test_govuk_admin_index_scenario.py`: the rows, citations, prose, the admin row and the route
    list, and the section table held to `sections.json` (label, group, order, right, coming sentence), with 14 plants.
    It walks no folder, so it needs no scan-map row;
  - People's own tests (`admin-people.test.ts`, `keyboard/admin-people.spec.ts`, `test_govuk_admin_people_scenario.py`)
    moved to the new address and module, every other case unchanged;
  - `test_route_pins.py` lists the new scenario test.

The brief's questions were all built as (a): one page with the section in its query; `/admin/people` becomes a path nothing
serves; the coming entries shown as words; unbuilt sections not listed; and unreadable rights handled as the brief
describes (502 on the index, a sentence on a section page).

## Where the build differs from the brief (for the conductor)

1. **AX10's order follows INDEX convention 2, not the brief's table.** The brief's AX10 put `GET /v1/me/rights` before the
   section's reads. Convention 2 puts the frame's reads after the page has decided, so a refused section asks nothing
   more. The build asks for the people, then the roles, then the rights. The scenario says so in a closing paragraph.
2. **F1's `place: { area: "admin" }` is now named by no page.** F1 gave `adminPeople` the Admin place `people`. AD3c's
   shape, sections in one page rather than pages, leaves F1's admin area unused, so `test/server/places.test.ts` P1 now
   expects an empty admin map, and P4's clash case uses two fixture pages. Whether to keep F1's admin area is the
   conductor's call.
3. **The section list needs two comment lines between its import and `SECTIONS`.** Built, the two-branch merge test
   failed: git joined the two insertions, which were fewer than four lines apart, into one conflict, and union kept the
   `export const SECTIONS` line twice. With the comment lines, both orders merge clean. This was a real red-then-green
   (rule 15), and the comment in the file says why the lines are there.
4. **Plants that broke because AX now comes first in `spec/08`.** The Help and People scenario tests' plants replaced
   the first `| GOV.UK |` or prose line in the whole document, which is now AX's. Both now plant inside their own
   section. HP10's "routed elsewhere" plant used `/admin`, which is now the Admin page's own path, so it uses `/admins`.

## Red, then green

- Red (`~/osprey-d246/admin/AD3c-red.log`, commit `test(pages): AD3c, Scenario AX written first…`):
  `Error: Cannot find module '../../server/admin/page.js'`, so the whole of `admin-index.test.ts` was red.
- First green of the page (`AD3c-green1.log`): `admin-index.test.ts` 15 of 15. The same run had 16 AP cases red, as
  expected, at the old address. After the move, both files passed, 33 of 33.
- Acceptance set (`AD3c-green2.log`):
  - vitest `admin-index`, `admin-people` and `places`: 41 passed;
  - pytest of the two scenario tests, `test_page_lists_merge.py` and `test_route_pins.py`: 100 passed. On the run before
    item 3's fix, this set was 5 failed: the three AP plants and the two merge cases.
- Keyboard (`playwright … test/govuk/playwright.config.ts keyboard/admin-`): 5 passed (AX14 ×2, AK1 to AK3).

## The checks

`AD3c-checks.log`, `AD3c-scen.log`, and the lint run, all through `d246_ns.sh` at nice 19:
- `npm test --workspace apps/pages`: 1217 passed, 4 failed.
  - Two are the known traversal probes (`foundation.test.ts`, `assetsTraversal.test.ts`), the wrapper's dot-named
    `TMPDIR` (see F1's report).
  - `cases-new.test.ts` CS38 (a closed address) failed under load; it passed alone. It is the same kind as BD26.
  - `help.test.ts` HP10 was a real failure, fixed (item 4) and green on its rerun.
- All of `OspreyFlow_Build/tests/glass_trees/`: 1756 passed, 24 skipped.
- lint, typecheck, `no_react_check` and ruff: clean.

## Not done

- No `slices.tsv` row.
- AD3b (the People goldens) is not on this tree, so no golden path moved.
- The browser specs are not wired into CI (`ci-wiring.patch` is still the owner's to apply), so they were run by hand only.

## Questions

None of the owner's kind.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased. **No finding of the owner's kind.**

**Level with main at `ac0fb1d5e`.** `away/F1` was already level with main when looked at (its own catch-up had merged
`origin/main`), so `away/F2` (level, with its catch-up) and then `away/F1` at `51ebbbad1` were merged in. No conflicts.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3c-*.log`:
- acceptance: `admin-index.test.ts` 15 of 15 and `test_govuk_admin_index_scenario.py` 24 of 24 (with the two new cases
  below). `admin-people.test.ts` 18 of 18 alone; in the full acceptance run AP4's closed-address case failed once (401 for
  502) and passed three times of three when run again;
- `npm test --workspace apps/pages`: all passed but four. Two are the known traversal probes (the namespace's dot-named
  `TMPDIR`). Two were load: DR11 (the same closed-address case, `document.test.ts`, not this part's) and CS61 (a 5 s
  timeout); each passed three of three when run again. They are the same kind as BD26 and CS38 in the earlier reports;
- lint, typecheck, `no_react_check`, ruff: clean. pytest, the row's 13 files (with `test_ui_words_check.py`,
  `test_copy_says_no_client.py` and `tests/harness/test_pages_setting.py`, which the first report did not show): 808 passed;
- keyboard, `playwright … keyboard/admin-`: 5 passed (AX14 ×2, AK1 to AK3);
- `make citation-check`, `ui-words-check`, `design-check`, `route-coverage-check`, `test-file-coverage-check`: all exit 0.

**Findings and fixes**

1. **The "corrected" fixture said something false about the real Conduit (AX15; rule 15).** It answered
   `DELETE /v1/admin/people/rows` with 405, and Scenario AX15 said so. The real router sends it to
   `DELETE /v1/admin/people/{user_id}` (`remove_person_route`) as a person called "rows": Starlette takes a later full
   match over an earlier method-only match. This was probed against the real router, through the namespace:
   `DELETE full: [('/v1/admin/people/{user_id}', 'remove_person_route')] partial: ['/v1/admin/people/rows']`.
   - Red, `df55e03af`: AX15 expects what the real route does (the right first; Keycloak's 502 "no such person" for a person
     it cannot find; and a GET on a person's address is 405). A new pure case,
     `test_ax15_says_where_a_delete_on_the_rows_path_goes`, ties AX15's words to `app.py`'s routes, with two plants (AX15
     back to its 405; the real DELETE route gone). The run had 1 vitest and 3 pytest failures (`AD3c-ax15-red.log`).
   - Green, `20d7eb035`: the fixture serves DELETE on a person's address, the rows path included. AX15's row was
     rewritten.
   - **For the conductor:** INDEX.md's finding "The real route is `GET` only" and AD3c's brief repeat the error. AD3e2's
     fixture inherits it, and is fixed in AD3e2's catch-up.
2. **Most of the brief's planted faults had never been shown red (rule 15).** The only red on record was "Cannot find
   module". Each fault named in the brief's fourth column was planted in the real module by a harness
   (`~/osprey-d246/cu-admin/plant.py`, `plants-AD3c.json`). The harness changes one thing, runs the matching case, and
   restores the file; nothing it plants is committed. **12 of 12 went red, each for its stated reason**
   (`AD3c-plants.log`): AX1 (the rights filter removed), AX2 (a coming entry as a link), AX3 (the index drawn empty), AX4
   (the page checking the rights itself), AX6 (the first of two values taken), AX7 (People given a POST), AX9 (People
   outside the frame), AX10 (the rights asked first), AX11 (a partial body taken), AX12 twice (the sort removed;
   `aria-current` dropped), and AX13 (a script in the frame). The reviewer had read the AX12 plant as a tautology, but
   AX12 goes red when the real sort is removed. Not planted: AX5 (the session check is the app's, not the page's), AX8
   (the old module no longer exists), and AX14 (the keyboard spec, which passed).
3. **AX5 cited words that do not support it.** It now cites `pages.ts`, "an unsigned request is sent to sign-in"
   (`4340ec645`).

**Still open (the conductor's, none the owner's)**
- AX10's order follows INDEX convention 2 (rights after the section's reads), not the brief's table. The brief's §5 and
  its AX10 row should be amended.
- F1's `place: { area: "admin" }` is now named by no page, and `places.test.ts` P1 asserts an empty admin map. Whether to
  keep F1's admin area is the conductor's call. `checkSections` duplicates F1's clash check for sections.
- AX13 checks the markup with scripts off, but no case follows each link with scripts off (no
  `scripts-off/admin-index.spec.ts`).
- The row's proposed checks should name `test_ui_words_check.py`, `test_copy_says_no_client.py` and
  `test_pages_setting.py`, as run here.
