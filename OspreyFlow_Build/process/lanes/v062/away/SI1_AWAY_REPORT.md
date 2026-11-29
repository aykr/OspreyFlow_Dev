# SI1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); SI1 was built after the restart. Branch `away/SI1`, cut from `away/GF1`, as
the instructions say: SI1 does not hold HM2's places or SB2's strip. Built to `drafts/admin-frame:…/admin_frame/SI1.md`. The
brief's two questions were built as (a): the subject is left out, and a custom role is said as "A custom role". Nothing was
pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/SI1-*.log`.

## What was built

- **`/account`**, a page of its own:
  - **Files:** `server/account.ts`, `server/views/accountWords.ts` and `tree-govuk/account.njk`.
  - **Row:** id `sign-in-session`, GOV.UK tree only, GET only, behind the session.
  - **The read:** one `GET /v1/me` as the person, read strictly as `MeResponse`.
  - **What it shows:** a GOV.UK summary list of:
    - Name (the session's display name, as Home has it);
    - Clearance;
    - Unit (left out when empty);
    - Handling codes you may receive;
    - Roles: a built-in role by `ROLE_WORDS`' label (Help's), `role:<id>` as "A custom role", and any other id as "A role this
      page does not name". No id is ever drawn.
  - **Failures:** a 401 is "Your session has ended …". Anything else, including a body that is not the model, is "Your
    account's details could not be read." with 502.
  - **The list entries:** `pageList.ts` and `routes.yaml` each gained one line at the end, as hand-back 66's union merge needs.
- **The header link.** Every page's header has *Your account* after the sign-out form. Every stop pin gains it there, in the
  pin's own shape: `a: Your account`, `/account`, or the bare words.
  - **Where:** 16 test files and helpers in one pass, then a second for the remaining shapes, such as `.slice(2)` becoming
    `.slice(3)`, and `contentsProblems` now counting from after the account link.
  - **Keyboard:** two `tabTo` steps in `keyboard/cases.spec.ts`, and **AK1** (rule 13). AK1 is Tab to the link, Enter, and the
    account page's sign-out by Enter.
- **Scenario SG** is a new section in `spec/08`, directly after Scenario DR, with SG1 to SG7.
  - **The row:** `sign-in-session` names them and leaves `KNOWN_WITHOUT_SCENARIO`. Its route stays empty: SI2 writes it.
  - **Its test:** `tests/glass_trees/test_govuk_account_scenario.py` holds the table, the tests, the row, the route list and the
    placement in step, with a plant for each.
- **`test_studio_frame_scenarios.py`** finds its section by the full heading `"## Scenario S —"`. `"## Scenario SG"` begins
  with the same prefix, as SB did on the other line; this is the same fix as SB2's.

## Red, then green

- **Red** (`SI1-red.log`): `account.test.ts` with GF1's `pageList.ts`, `layout.njk` and `routes.yaml` (the module present but not
  listed). SG1 to SG6 failed. SG7 passed because `/account` was a 404 to every method.
- **Green**:
  - `account.test.ts`: 7 passed;
  - the GOV.UK vitest folder: 388 passed (`SI1-pages5.log`), after `SI1-pages1` to `-4` (18, then 15, then 3, then 1 failing)
    for the pins;
  - `test:keyboard:govuk`: 49 passed; with AK1, 3 matched by `--grep AK1` passed;
  - the scenario selection: 564 passed, with the account scenario's one plant fixed (it replaced the first copy of the cited
    words, in the behaviour column, not the citation).

## The fuller run

`SI1-checks.log`:

- `npm test --workspace apps/pages`: 1268 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 50 passed.
- Lint, typecheck, `no_react_check` and every gate pass.
- pytest, the standing list plus the account, frame and Studio frame scenario files: 587 passed.
- Ruff passes.

## Review against the brief (as the line's verifier would)

**Acceptance points:** SG1 to SG7, each with a case.

**Access control:**
- SG2: one call, bearer only, no cookie, no browser header. The fixture refuses a bearer it does not know, and a page sent with
  the wrong one draws no list.
- SG3: unsigned goes to sign-in, with no call made.

**Clear on:**
- no secret, code or subject is drawn (SG5: the subject is not in the page);
- who made it: nothing;
- ports: none fixed (the fixture listens on port 0);
- folder walks: none new;
- placement: SG is after DR.

## Gaps in a test (listed, not worked)

- **The account link adds a stop on every page.** The keyboard and scripts-off specs for every page now include it through
  the pins. Only AK1 opens it by Enter.
- **A role id the Help words do not name is said "A role this page does not name".** The brief did not say this; React would
  show the id. Recorded, not asked: it is the narrower choice, under rule 7's spirit.
- **SI1 and HM2/SB2 will meet at HM1's merge**, where HM1 merges `away/SB1` into this line. The pins conflict there: HM2's places
  go before the sign-out, and this part's account link after it. They are resolved there, not here.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.
- The row's route is SI2's to write.

## Questions

None.
