# AD3e3 · Sign-in on Admin › People (an away build report)

**Branch:** `away/AD3e3`, cut from `away/AD3e2`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3e3.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day.
**Resumed after a restart:** the session that began this part ran out part-way. It left `away/AD3e3` with no commit of its own and
these uncommitted files: the words, the module and the wiring, the templates, the fixture's routes and two updated call
pins. I read them against the brief, kept them (every file was sound), and finished the part from there: the page
test, its red, the scenario rows, the keyboard cases, the review and this report.

**Its merge waits for the owner's words on O-A1 and O-A3** (the brief's own line, and `INDEX.md`). He gave both on 28 November,
each as (a), so this part is built to (a) for both. The merge is still his.

## What was built

The GOV.UK tree only, with no Default-tree twin.

1. **Reset sign-in** (Keycloak only):
   - the person's page has a *Reset sign-in…* link, with none for a service account or on Entra ID;
   - the link goes to `&reset=confirm`, which has the words, *Reset sign-in* and *Keep it as it is*;
   - confirming sends one `POST /v1/admin/people/{id}/reset-sign-in` with no body;
   - an emailed reset gives a `303` back to the person and a banner shown once;
   - a reset by one-time code gives **the POST's own 200 page, which shows the code once (O-A1 (a))**. The code goes into no
     session, address, redirect, hidden field or log line. On Entra ID the confirmation, and a post of it by hand, are the 404 page.
2. **Refused organisation sign-ins, and the join:**
   - a table above People: organisation account, last refused, times refused (brief question 3 (a): shown as React shows them);
   - each row has a *Join to* select and a *Join* button, which go to a confirmation in React's `joinWords`, then *Join the
     accounts* or *Cancel*;
   - the join is one `POST …/organisation-link` with exactly `{"subject"}`;
   - the arrival's `subject` exists only in hidden form fields, never in the visible text (rule 7);
   - `already_linked`, `not_a_person` and `no_such_arrival` are said in the Conduit's words.
3. **Guest accounts** (Entra ID only, under O-A3 (a)):
   - a checkbox, *Admit guest accounts*, and *Save*;
   - saving is one `PUT /v1/admin/sign-in/guests` with exactly `{"admitted": true|false}`;
   - `locks_out_administrators` is said in words;
   - who changed the setting is read but never drawn, because it belongs on Audit.
4. **Add a person by their Entra object id** (Entra ID only, under O-A3 (a)):
   - the page checks `AddPersonInput`'s own pattern first, so an id in upper case, short or empty is said and nothing is sent;
   - a good id is one `POST …/by-object-id` with exactly `{"object_id"}`, then a `303` and a banner;
   - on Keycloak the form is not drawn, and a post by hand is the Conduit's `not_entra`, said in its words.
5. **Each write:**
   - 403 `right_required` and 404 give the 404 page;
   - 401 gives the session's words;
   - no `_csrf` is refused, and nothing is sent.

Files:
- `apps/pages/server/admin/personSignIn.ts` (new);
- `apps/pages/server/views/adminSignInWords.ts` (new);
- `apps/pages/tree-govuk/admin/person-sign-in.njk` (new);
- `server/admin/people.ts`, `tree-govuk/admin/people.njk` and `tree-govuk/admin/person.njk` (wired);
- `test/govuk/adminPeopleConduit.ts`: five routes, each refusing what the real route refuses (rule 15): the method (405), the bearer
  (401) and the right (403) first, then each route's own 409 and 422;
- `test/govuk/admin-person-sign-in.test.ts` (new, 15 cases);
- four cases each in `keyboard/admin-people.spec.ts` and `scripts-off/admin-people.spec.ts` (rule 13: one per action);
- spec/08 Scenario AP rows **AP51 to AP64, in place after AD3e2's AP50** (the brief: no new section);
- the `admin` row's `scenario` in `FUNCTIONS.yaml` (AP51 to AP64 before AX1; its route stays empty, because Admin is not complete);
- `test_govuk_admin_people_scenario.py` and `test_govuk_admin_index_scenario.py`: the ids, the page test and the brief's behaviour line.

The pins of the People list's calls (AX10 in `admin-index.test.ts`, AP7 in `admin-people.test.ts`) now include
`GET /v1/admin/organisation-arrivals` after `/v1/admin/people/rows`.

## Red, then green

- **Red against AD3e2's code**, with `server/admin/people.ts`, `tree-govuk/admin/people.njk` and `person.njk` checked out from
  `away/AD3e2` and the new test run: `Tests 12 failed | 2 passed (14)`.
  - The two that passed are AP62 (writes without the right are the 404 page) and AP63 (no `_csrf`). AD3e2 already sent an unknown
    action to the 404 page and already checked every form's token.
  - Both guard properties that held before this part, so they are kept as guards and not claimed as red.
- **Green:** `Tests 14 passed (14)`, then 15 with the case below. The six admin page files: `88 passed`. The two Playwright People
  specs: `26 passed`.
- **The review's fix, red then green:** the new AP51 case ("a failed read … is said in words"):
  - against the part's code before the fix: `1 failed`;
  - after it: the admin files `48 passed`.
- **The fuller run** (`~/osprey-d246/gframe/AD3e3-full.log`, through `d246_ns.sh` at nice 19):
  - pages: `3 failed | 1325 passed`. The three are the known non-faults: the two traversal probes (`assetsTraversal.test.ts`,
    `foundation.test.ts`), which always fail in the namespace, and CS61 (`case-views.test.ts`) under load. CS61 alone: `23 passed`;
  - keyboard (govuk): `74 passed`;
  - lint, typecheck and `no_react_check`: pass;
  - gates: `doc_citations_check`, `ui_words_check`, `design_check`, `route_coverage_check` and `test_file_coverage_check` all pass;
  - pytest: `587 passed`;
  - ruff: pass.

  The fix above came after the fuller run, so it was re-checked by the admin files, typecheck and lint.

## The review, as the line's verifier would, against the brief

| Check | Finding |
| --- | --- |
| An acceptance point with no test | Each of the brief's 14 points has its case (AP51 to AP64, in the same order). Point 14's keyboard half has one case per action, in both specs. |
| A test of a stand-in, not the real call site | The cases drive `createApp` against the fixture over HTTP, and the keyboard cases drive `main()`. The fixture refuses as the real routes do: `extra="forbid"` on guests, the object-id pattern, `not_entra`, `entra_holds_accounts`, `already_linked`, `not_a_person`, `no_such_arrival`, `locks_out_administrators`, and the method, bearer and right before each. |
| A read with no access-control case | The arrivals (AP51), the guests (AP52), the reset's confirmation (AP55) and every write (AP62). |
| A refused read not the 404 page byte for byte | Each compares the whole answer with the page of a path nothing serves, with only the nonce and anti-forgery token held steady. |
| A one-time code resting anywhere | AP54 checks five places for the code: the answer's `Location`, a hidden field, the page service's log, **every entry in the session store, read one by one** (added in review), and the next two pages. It also checks that the answer is sent `no-store`. |
| "Who made it" shown | The guests' `changed_by` and `changed_at` are read and never drawn (AP52 asserts it). |
| A citation whose line has moved | The brief's lines have moved; the current ones are below. spec/08's rows cite quoted words, which `test_every_row_cites_words_that_are_in_the_source` checks. |
| A new folder-walking test | None, so no `scan_map.tsv` row is needed. |
| A fixed port | None: the page service listens on port 0, and the fixture's port comes from the OS. |
| The scenario section in the wrong place | Rows AP51 to AP64 sit in Scenario AP's table, straight after AP50, with no new section (the brief's "Where its scenario goes"). |

**A fault found in behaviour, and fixed:** a failed read of the arrivals or of the guests' setting (500, no answer, or a
malformed body) left its section out silently. React says "could not be read". The page now says each failure in words, and still
draws the People table. Commit `c535081c6`, red then green.

**Also found while writing the rows:** AP54's first citation quoted `one_time_code: str | None = None`. Its `|` split the
spec/08 table cell, so the row was not read and the scenario check reported the ids out of order. The citation now quotes
`one_time_code: str`. This was caught by the check before commit.

### Citations as they stand today (the brief's have moved)

- `services/api/app.py`:
  - reset: `:18379-18384` (brief `:18334-18347`);
  - arrivals: `:18436-18440` (brief `:18391-18403`);
  - link: `:18451-18455`;
  - guests: GET `:18140`, PUT `:18148`, the 409 at `:18158` (brief `:18095-18130`);
  - by object id: `:18188-18206` (brief `:18143-18166`).
- `packages/schemas/admin.py`:
  - `OrganisationLinkInput` `:112-116` (unchanged);
  - `SignInDelivery` `:119-125` (unchanged);
  - `GuestSignInInput` `:190-195`;
  - `AddPersonInput` `:198-206`.
- `apps/workspace/src/admin/sections/People.tsx`:
  - *Reset sign-in* `:644-654` (brief `:702-718`);
  - `joinWords` `:710` (brief `:772-780`);
  - the arrivals section `:809-816`;
  - *Admit guest accounts* `:914-927` (brief `:976`).
- `services/api/identity_admin.py`: `already_linked` at `:634` and `:653`.

## Gaps in a test, listed and not built

- The keyboard and scripts-off cases (AP64) were not shown red against AD3e2. They need the part's links and forms, so they cannot
  pass there.
- A `join-ask` or `join` with a `subject` that matches no arrival gives the 404 page (`arrivalFor`), with no test of its own.
- The session-store check reads the in-memory store. The Valkey store is the same code path with another backing store, and was
  not exercised.
- The log check covers the page service's own `log`. The Conduit's logs are outside this part.
- An emailed reset to a person with no email address is decided by the Conduit (delivery `one_time_code`). The page draws whatever
  delivery comes back, and no separate case pins it.

None of these leaves a security or access rule unproven. The reads and writes are proven refused, and the code is proven to be
held nowhere.

## Not done

Nothing in the brief's scope is left. Out of scope, as the brief says: Roles (AD3f), any Conduit change, and the sign-in page itself.

## Questions

None new. O-A1 and O-A3 are the owner's, and he answered (a) for both on 28 November; built so. Brief question 3 (the
count of attempts) is built to its recommended (a).

## Diffs for the owner

None. Nothing here touches `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md` or
`ADR_RESERVATIONS.md`.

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

**Fixed for this part:** The Admin People pins now take the frame's reads and stops after the page's own (`18580380c`, `c8b23086f`, `cc754808f`). The Admin 401s pass the Conduit's body (`061be3f6d`).
