# AD3v: away report (29 November 2026, away build session)

Branch `away/AD3v`, made from `away/AD3u` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3v.md`.
Nothing pushed, merged or rebased. Read-only; no Conduit change. The fixture's entries are synthetic: suppliers, orders and deliveries.

## What was built

- **Scenario AU, written first**, directly after Scenario GD (the brief's place). Its rows are AU1 to AU12. The `admin` row in
  `FUNCTIONS.yaml` carries AU1 to AU12 after GD6.
- **The section `audit`** (`server/admin/audit.ts`): label "Audit", group Audit, order 1, right `read_audit`, one line in `sections.ts`,
  and no write.
  - **The filters are a plain `GET` form** to `/admin`, with `section=audit` hidden. Its fields:
    - *Record*: radios of React's three;
    - *Kind*: React's list;
    - *Person*: a select of the names the last page sent, as React offers them;
    - *Case*, *Dataset*, *From* and *To*;
    - *Show entries*.
  - Its query (`record`, `kind`, `person`, `case`, `dataset`, `from`, `to`, `offset`) becomes the Conduit's query exactly as React builds
    it, by React's own `queryOf`, now shared as `auditQueryOf`:
    - From is from midnight UTC, and To takes the whole day;
    - a record's own filters only (the rule audit takes no kind or dataset; the engines' history no case either);
    - fifty at a time.
  - **The read** is one of `GET /v1/admin/audit`, `…/audit/rules` or `…/audit/models`, as the person. The Conduit audits every read.
  - **The entries** are drawn as React draws them: when (UTC); who, by name; what, in words; the kind, in words; the case, by name; and the
    words, by React's own `entryWords`, which says when they are withheld.
  - The record's `note` is said above the table.
  - **Paging** says "Entries X–Y of N, newest first." There are *Newer entries* and *Older entries* links, carrying the filters. **The
    total is the Conduit's, and nothing is cut.**
- **Refusals.** A missing right, the rule audit's administrator's role (its plain-string 403), and a case the reader may not read (404)
  are each the 404 page, never the Conduit's words. An unknown kind (422 `audit_filters`) is said on the kind field.
- **Refused before anything is asked:**
  - the 404 page: an offset that is not a whole number, a record that is not one of the three, a value given twice, or a query the page
    does not take (`limit`, for one);
  - said on the form: a date that is not one, or the rule audit with no case (React's sentence).
- **Convention 5.** React's records, kinds, kind labels, `PAGE`, `actionWords`, `entryWords`, the form and `queryOf` moved to
  `packages/glass-shared/src/admin/auditWords.ts`. React imports them back, and re-exports `entryWords`, `actionWords` and `queryOf` for its
  own test. The stub declares them, and the page test holds the stub to the package's types.
- **Fixture** `test/govuk/adminAuditConduit.ts`. It serves the three routes in the router's order:
  - the rights;
  - the rule audit's role;
  - FastAPI's own 422 for a query out of bounds;
  - `case` required for the rule audit, and 404 for a case the reader may not read;
  - 422 `audit_filters`.

  It holds 120 stream entries, so paging shows on three pages.

## Corrections to the brief

1. **AU9, "only React's keys".** React's `entryWords` draws **every** key of an entry's `detail` that the Conduit sent, so "React's keys"
   are all of them. The page shares React's function, so the two are the same.
   - This is safe because the Conduit sends `detail` only where the reader's own read would show it, and nulls it otherwise.
   - AU9 now proves that each entry is drawn as React draws it, and that a withheld entry's detail is never drawn, even if one were sent.
   - The scenario test refuses any walk of an entry in the page's words module (one plant).
2. **Q2, the count.** React does not show `result_cardinality`, so the page does not either (AU7).
3. **Q3 (a):** the rule audit's radio is always drawn, and choosing it without the role gets the 404 page from the Conduit's refusal.

## Red, then green

- **Red** (`d48fcb4cb`), `AD3v-red.log`: the page test does not load (no words module). The scenario test: 16 failed.
- **Green** (`39eb7fa85`, `fix` commit after it):
  - the page test: 12 of 12;
  - the scenario test: 16 of 16;
  - all GOV.UK keyboard and scripts-off specs: 91 of 91. AU12 pages by Older and Newer, then sends the form with a kind, by keyboard.
  - The full run found one fault of mine. `buildLayout.test.ts` reads a quoted word after `from` as a bare import, and my `values["from"]`
    tripped it. The fields are now read by a destructure, and that test passes (21 of 21 with the audit test).
- **Planted faults** (`plants-AD3v.json`, `AD3v-plants.log`): **14 of 14 red:**
  - AU1: an *Older* link past the total; the rows cut to 20;
  - AU2: the form drawn before the read;
  - AU3: the 403's plain string shown;
  - AU4: the engines' history asked on the stream's route;
  - AU5: To sent as midnight (planted in the shared `auditQueryOf`);
  - AU6: the 422 as the 502 page;
  - AU7: a count printed;
  - AU8: the note dropped;
  - AU9: the detail drawn raw;
  - AU10: an offset that is no number sent on (re-run after the destructure moved its anchor);
  - AU11: a read per entry;
  - AU12: *Show entries* needing a script, in the unit test and in a browser with scripts off.
- **The checks** (`AD3v-checks.log`, before the fix):
  - pages: 1448 passed, 4 failed. The four were:
    - the two known traversal probes;
    - CS61's timeout under load;
    - `buildLayout`, which my destructure fixed.
  - the workspace unit run: **4005 of 4005** (`AD3v-workspace.log`);
  - typecheck, lint, `no_react_check` and ruff: clean;
  - pytest: 997 passed.

## Files touched

- `server/admin/audit.ts` (new)
- `server/views/adminAuditWords.ts` (new)
- `tree-govuk/admin/audit.njk` (new)
- `server/admin/sections.ts`
- `server/types/glassShared.d.ts`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-audit.test.ts` (new);
  - `adminAuditConduit.ts` (new);
  - `keyboard/admin-audit.spec.ts` (new);
  - `scripts-off/admin-audit.spec.ts` (new).
- `packages/glass-shared/src/admin/auditWords.ts` (new) and `index.ts`
- `apps/workspace/src/admin/sections/Audit.tsx`
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_audit_scenario.py` (new)

## Shared lists added to

- `sections.ts`;
- the `admin` row's ids (AU1 to AU12);
- `glass-shared`'s index.

## Built to (a), for the owner to confirm

1. **Q1:** who acted is shown, by name.
2. **Q2** and **Q3** as above.
3. **The dates are `type="date"` fields**, as React's are, not GOV.UK's three-field date pattern. A browser that has no date picker shows a
   text field, and the page refuses a value that is not a day.
4. **Every refusal, a case not found included, is the 404 page.** React instead says "No case of yours by that id…" for the rule audit's
   404. I followed the drafts' convention 2.

## Of the owner's kind

None.

## What I could not check

- No real Conduit was run.
- How each Conduit-side filter narrows is the fixture's own approximation.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM2_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** nothing in this part.
