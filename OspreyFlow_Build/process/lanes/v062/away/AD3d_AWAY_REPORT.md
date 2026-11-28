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
