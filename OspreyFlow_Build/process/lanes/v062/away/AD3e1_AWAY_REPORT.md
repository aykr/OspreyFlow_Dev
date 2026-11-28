# AD3e1: away report (28–29 November 2026, overnight away session)

Branch `away/AD3e1`, cut from `away/AD3d`. Built to `drafts/admin-frame:…/admin_frame/AD3e1.md`. Nothing pushed, merged into
main or rebased. **This part changes what a person may do.** Every rule is the Conduit's; the page offers by the shared rule
and adds none.

## What was built

- **Scenario AP's person rows, written first** (AP25 to AP37, in place after AP24). The prose names the person's page.
  The `admin` row lists AP1 to AP37, then AX1 to AX15.
- **A person's page**, `/admin?section=people&person=<id>`, linked from each name on the list (Q1 (a)).
  - It is drawn from the list's own row (Q2 (a): no new Conduit route). An id the list does not hold, given twice, a dot
    segment or not plain is the 404 page.
  - The id is only ever in an address or a hidden field, never in the page's text. AP's identifier check now looks at
    everything but the person-page link's address, the one place an id is allowed.
  - One render reads the people, the roles, the sign-in kind, `/v1/me`, the scheme and `/v1/me/rights`, each once, and
    hands the rights to the frame.
- **Roles.**
  - The boxes are "{Role} for {name}": the five built-in roles and each custom role. A role that would *newly* give an
    administration right the giver lacks is `disabled`, with its `withheldWords` sentence, decided over what the person
    holds now, as React does.
  - "Other grants (single rights, older roles) are kept as they are." is said, with those grants in words, and **every
    save sends them back** (AP28).
  - The Super user preset is one box (Q3 (a)). Ticked with one of its three roles unticked, it is refused on the page and
    nothing is sent. `SUPER_USER` moved to `glass-shared/admin/roleOffer.ts`, and React imports it back.
  - Saving makes one `PUT …/{id}/roles`, then a `303` and "Saved." once.
- **Access.**
  - Clearance radios come from `givableLevels`, and code checkboxes from `givableCodes`; the unit is a text field.
  - On Keycloak, the clearance and the unit are required on the page. On Entra ID, only the `administrator_sets` fields are
    drawn and sent (AP32 shows a smuggled `org_unit` is not sent); with none, there is no form, and a post is the 404 page.
  - Saving makes one `PUT …/{id}/access`, then a `303` and "Saved.".
- **Refusals** come back as the page again, with the answers kept and an error summary:
  - 409 `beyond_your_rights` (the rights in the Help page's words), `locks_out_administrators`, `lead_leaves_team` and
    `service_account`, each in **the page's own words**;
  - 403 `above_your_clearance` and `handling_code_you_do_not_hold` in the React mapped words;
  - 403 `right_required` and 404 `no_such_person` as the 404 page.

  **This differs from React for the conductor:** React shows these 409s' Conduit `message`. That message names a person,
  a team, or the identifier `manage_people`, so the page words them itself.
- **O-A2 (a), as the owner answered.** The giver's own page offers the same forms, and the Conduit decides (AP37).
- **The People fixture** serves both PUTs in the routes' own order. It now knows the older role names
  (`LEGACY_ROLE_RIGHTS`), so a person holding `loader` keeps it, and it models teams and leads for the 409s.
- **Tests**:
  - `admin-person.test.ts` (AP25 to AP37);
  - People's and the index's tests moved for the name links;
  - the People and index scenario tests (AP1 to AP37);
  - a new keyboard case (AP36): the name link, a role by Space and Enter, then the access saved.

## Red, then green

- Red (`~/osprey-d246/admin/AD3e1-red.log`): `Cannot find module '../../server/views/adminPersonWords.js'`.
- On the way to green, each failure was mine:
  - the fixture refused the older role name I used; the real `allowed_role` accepts legacy names, so the fixture was
    taught them and the test uses `loader`;
  - People's stops and identifier checks needed the name links;
  - the build's stub lacked `SUPER_USER` (`buildLayout.test.ts` red);
  - the new keyboard case's world had no enabled manager, so the Conduit's lock-out rule refused the change, as the real
    route would. The case now adds one.
- Green: the person, people, invite and index tests, 59 of 59; `buildLayout` and person tests, 22 of 22; keyboard, 7 of 7.

## The checks

`AD3e1-checks.log` and the reruns:
- pages: green but for the known traversal probes (`buildLayout` red until the stub fix, then green).
- lint, typecheck, `no_react_check` and ruff: clean.
- Workspace unit: 413 files passed.
- All of `glass_trees`: 1756 passed, 24 skipped. Words, client-name and pages-setting tests: 538 passed.

## Questions

None new. O-A2 is answered (a) and built as (a).
