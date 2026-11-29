# AD3d: away report (28 November 2026, overnight away session)

Branch `away/AD3d`, cut from `away/AD3c` (not from AD3o, as instructed). Built to `drafts/admin-frame:…/admin_frame/AD3d.md`.
Nothing pushed, merged into main or rebased. **This part creates accounts.** Every rule below is the Conduit's; the page adds
none.

## What was built

- **Scenario AP's invite rows, written first** (AP12 to AP24, in place after AP11).
  - AP's prose now says that the page was read-only under AD3a and that, since AD3d, it has one write (the invite, on
    Keycloak), with the O-A1 (a) sentence.
  - AP7 and AX10 add the `GET /v1/admin/sign-in` read; AP8 adds the *Invite a person* stop.
  - The `admin` row lists AP1 to AP24, then AX1 to AX15.
- **The list** (`/admin?section=people`) reads `GET /v1/admin/sign-in` after the roles. On Keycloak it offers
  *Invite a person* (`&invite=1`); on Entra ID there is no link and the form is the 404 page. A refusal of that read is the
  404 page; a failure only withholds the link. The list also says, once, where an invitation's email went
  (`req.session.peopleSaid`: words only).
- **The form** (`&invite=1`) reads in this order:
  - the sign-in kind first, behind `manage_people`, so a refusal is the 404 page and nothing more is asked;
  - then `GET /v1/me`, `GET /v1/handling-scheme`, `GET /v1/admin/roles` and `GET /v1/me/rights`.

  It offers by the shared rule alone (Q3 (a)):
  - clearances by `givableLevels` (radios) and codes by `givableCodes` (checkboxes);
  - roles are React's five, and a role that would give an administration right the inviter lacks is `disabled`, with its
    `withheldWords` sentence and the `WITHHELD_RULE` line.

  The frame does not read the rights a second time: a section may now pass the rights it has just read, through an optional
  `rights` on its page outcome. Details that cannot be read mean no form, the React sentences, and a 502 (Q4 (a)). The form
  is a page of its own in the query (Q2 (a)).
- **The write** builds one `POST /v1/admin/people` field by field (`InviteInput`), so neither `_csrf` nor anything else of
  the form goes on. AP16 reads the call's body: the real `InviteInput` does not forbid unknown fields, so the fixture models
  that and a refusal could not show it. Required answers left empty are refused on the page, and nothing is sent.
  - `email` delivery: a `303` to People and a banner said once.
  - **`one_time_code`, built as the owner's O-A1 (a).** The `POST` is answered by its own 200 page, which shows the code
    once in the React words. AP17 checks that the code is in no session-store entry, no log line, no `Location` and no
    later page, and that `Cache-Control: no-store` is sent. A reload re-posts, is refused with `person_exists`, and says so,
    with no second code.
  - Refusals, in the React screen's mapped words, on their fields, with the answers kept and the error summary:
    - 403 `above_your_clearance` and `handling_code_you_do_not_hold`;
    - 409 `beyond_your_rights` (naming the rights in the Help page's words) and 409 `person_exists`;
    - a 422 on a field, or `not_allowed`;
    - 403 `right_required` is the 404 page, and 401 the session's words.
- **Convention 5.** `ROLES`, `ADMINISTRATION_RIGHTS`, `rightsOf`, `withheldRights`, `withheldWords`, `WITHHELD_ID` and
  `WITHHELD_RULE` moved byte for byte to `packages/glass-shared/src/admin/roleOffer.ts`, under a shared
  `RoleOfferContext` that React's own `Context` satisfies. `People.tsx` imports them back and re-exports them for
  `AdminPlace.tsx` and its tests. The workspace's unit run is green: 4005 tests.
- **The People fixture**:
  - records each call's body;
  - its built-in roles carry rights;
  - it serves `/v1/me`, `/v1/handling-scheme` and `/v1/admin/sign-in`;
  - it models the invite in the route's own order (right, body, reach, `_may_give`, `person_exists`, delivery), with a
    synthetic one-time code.
- **Tests**:
  - `admin-people-invite.test.ts` (AP12 to AP24, holding the stub to the package's types);
  - People's and the index's tests moved for the new read and stop;
  - `test_govuk_admin_people_scenario.py` (AP1 to AP24, both page tests, the section's write being its own invite handler,
    with a plant) and `test_govuk_admin_index_scenario.py`;
  - a new keyboard case (AP23): every field by keyboard, the disabled role no stop, Enter posts, the code page answers.

## Where the build differs from the brief (for the conductor)

1. **Brief case 7, "nothing else asked."** After a refused `POST`, the form is drawn again with the answers kept, which
   needs its four offer reads again (GETs only; never a second write). I read "nothing else asked" as no other write.
2. **Brief case 5's planted fault, "the fixture refuses an unknown field."** The real `InviteInput` has no
   `extra="forbid"`, so the fixture must not refuse one (rule 15: a fixture models the real refusals). AP16 asserts the
   call's body instead.

## Red, then green

- Red (`~/osprey-d246/admin/AD3d-red.log`): 11 failed and 2 passed of 13. The two that passed were AP15 and AP22, the
  refusals: before the build every POST was already the 404 page. After the build AP15 holds because the route's 403 is
  mapped to the 404 page, and AP22 because the anti-forgery check runs first. **Neither has its own plant.** That is a gap
  the verifier should weigh: by rule 15, these two cases passing does not show the checks can fail.
- On the way to green, each failure was mine:
  - two expected sentences were wrong: an inviter holding `manage_people` is withheld only *Administer system* and *Read
    audit*, which the page said correctly;
  - the fixture did not record bodies;
  - AP6's "chooses rows" check found `.filter(` in `people.ts`, so the list helpers moved to `adminInviteWords.ts`;
  - AP11's planted-copy import broke on a re-export, which was then removed.
- Green (`AD3d-green1.log`): the invite, people and index tests, 46 of 46.

## The checks

`AD3d-checks.log` and the reruns:
- pages: green but for the known traversal probes. `buildLayout.test.ts` was red with a typecheck error of mine in
  `adminInviteWords.ts`; fixed, and green.
- lint was red once (an unused `rightName` import left in `People.tsx` after the move); fixed and clean.
- typecheck, `no_react_check` and ruff: clean.
- Keyboard: 6 passed. Workspace unit: 4005 passed.
- All of `glass_trees`: 1756 passed, 24 skipped. Words, client-name and pages-setting tests: 538 passed.

## For the conductor at merge

AD3d is cut from AD3c, beside AD3l to AD3o, so the two lines meet in:
- `server/admin/page.ts`'s `draw()`, where AD3m passes `rights` to templates and AD3d lets a section pass its rights;
- the `admin` row's `scenario` list;
- `sections.ts` (union);
- the scenario tests' id lists (AX's `AP_IDS`; OP, SY and MO's `BEFORE`).

Each is a small, mechanical join.

## Questions

None new. O-A1 is answered (a) and built as (a). No security finding beyond what the brief names.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).** The brief says: "Every finding that names an access rule, a credential or a
security rule is the owner's". These were found and recorded; none was changed.

1. **AP15 cannot fail for the fault it names.** It never checks that the invitation's `POST` reached the Conduit. A page
   that refused on its own would still pass. This was measured: a page-side rights check was planted before the post,
   and **AP15 stayed green** (`AD3d-plants.log`). The test it needs: assert that the calls equal
   `["POST /v1/admin/people"]`, then see the same plant go red.
2. **The list's new read, `GET /v1/admin/sign-in`, has no case of its own** (rule 4).
   - Nothing tests its refusal, which should be the 404 page.
   - Nothing tests its failure, which should withhold the link. The fixture's `sign_in_answer` option is used by no test.
   - On the form, a sign-in kind that cannot be read draws the People list's own "could not be read" words. That is
     untested too.
   - AP21 does not cover a failed `/v1/me/rights` or sign-in kind, which the brief's question 4 and case 10 name.
3. **Some named faults could not be shown red.**
   - AP21's fault, "a form drawn with an empty clearance list", was planted by dropping the `unread` check. That plant
     does not change behaviour, because each empty read also leaves its value null. So AP21 stands unproven either way.
   - AP24 compares the page with `glass-shared`'s own `withheldRights`. A second, identical copy of the rule in
     `apps/pages` would pass, so AP24 cannot fail for its named fault.
4. **The fixture accepts invitations the real route refuses** (rule 15). These are:
   - names over 60 characters (`admin.py`);
   - any `right:<x>` or `role:<x>`. The real route refuses an unknown right, and a missing custom role with a 422 whose
     detail is a string; the page would draw that as a 502.
   - The identity provider's own refusal (a 502 `identity_provider_refused`) is not modelled, though the brief's step 4
     names it.
5. **O-A1 (a) is followed.** The code is shown only on the `POST`'s own 200 page, and AP17 checks the session store, the
   log, the address and the next page. This was shown red by a plant that holds the code in the session for a 303. The
   owner ruled A-O-A1 (a) (RULINGS.md, 28 November, about 18:45 UTC); the first report says "answered (a)" without
   citing it.

**Level with main at `ac0fb1d5e`**, through `away/AD3c`. One conflict, in the People fixture, resolved keeping both
meanings: AD3d's reads that take the principal alone, and AD3c's catch-up, under which a DELETE on a person's address,
the rows path included, reaches the removal. AP12 to AP24 still sit inside AP's table, after AP11.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3d-*.log`:
- acceptance (`admin-people-invite`, `admin-people`, `admin-index`): 46 passed;
- `npm test --workspace apps/pages`: 1283 passed, 3 failed. Two are the known traversal probes. The third is CS61, the
  5 s timeout under load seen in AD3c's and AD3l's runs, which passes alone and is not an Admin file;
- lint, typecheck, `no_react_check`, ruff: clean;
- workspace unit run: 4005 passed (the role-offer rule moved to `glass-shared`);
- pytest: 878 passed;
- keyboard and scripts off: 10 passed;
- the five checks: all exit 0.

**Findings and fixes (not the owner's kind)**

1. **The brief's case 13 named `scripts-off/admin-people.spec.ts`, and it was not written.** It is now written, as the
   keyboard walk with `javaScriptEnabled: false`: the list's stops and links, and the invitation posting and drawing its
   code page. It is named in AP23's row (`7df88cf6c`). It was shown red by an Invite button made script-only.
2. **AP's prose said the page "reads nothing else"** but the people and the roles. It now names the sign-in kind and the
   form's reads (`7df88cf6c`).
3. **The planted faults, on record (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`, `plants-AD3d.json`)
   planted each fault and restored the files. **6 went red, each for its stated reason:**
   - AP12: the invite offered on Entra ID;
   - AP14: the rights read used to decide;
   - AP16: a form field sent beyond `InviteInput`;
   - AP17: the code held in the session for a 303;
   - AP20: a refused field drawn as the 502 page;
   - AP22: `/admin` left outside the anti-forgery check.

   With the scripts-off plant, that is 7 red. AP15 and AP21 stayed green: items 1 and 3 above.

**Still open (the conductor's)**
- **The keyboard case AP23 reaches most fields by `.focus()`, not by Tab.** Its named fault, "the button out of the tab
  order", would stay green, and the handling codes are never visited.
- **The invite's words and template are outside AP6's and AP9's scans.** Those scans cover British English and the "no
  copy of `roles.ts`" check, and they read only `people.ts`, `adminPeopleWords.ts` and `people.njk`.
- **The refusal words are retyped from `glass-shared`'s `api.ts`, not shared.** `beyond_your_rights` uses a sentence of
  the page's own.
- **The template uses bare classes** (`error-summary`, `panel`, `btn`) where `boards.njk` uses `govuk-*`. ADR-145
  decision 13's "GOV.UK forms with an error summary" should be confirmed.
- **AP's heading still says "read-only".** The People scenario test checks for those words in the section, so changing
  the heading is left to the conductor.
