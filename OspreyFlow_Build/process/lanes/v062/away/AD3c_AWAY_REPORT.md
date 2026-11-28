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
