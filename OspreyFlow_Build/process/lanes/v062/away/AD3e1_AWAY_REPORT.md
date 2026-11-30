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

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).** The brief says: "Every finding that names an access rule is the owner's". These
were found and recorded. None was changed.

1. **An access save can remove handling codes the giver does not hold, without saying so.** The form draws only the
   giver's own codes (`givableCodes`, as the brief's line 27 asked) and sends only the ticked ones. On Keycloak the
   Conduit sets the codes to exactly that list. A giver holding OPEN who changes only Blake's unit therefore takes
   RESTRICTED away from Blake. React draws every code in the scheme, with the person's own ticked; there the Conduit
   refuses with 403 `handling_code_you_do_not_hold` and nothing changes. The brief's own instruction causes this. The
   options:
   - (a) Send back, unchanged, the codes the person holds that the giver cannot give.
   - (b) Draw them as React does and let the Conduit refuse.
   - (c) Keep it as built.
2. **O-A2 (a) is ruled and built, but nothing proves it (rule 12).** AP37 adds `p-self`, who is not the reader; the
   fixture's `/v1/me` id is `id-<token prefix>`. Measured: a plant that gives the 404 page for the giver's own page
   (option (b)) **left AP37 green** (`AD3e1-plants.log`). The test it needs: a person with the reader's own id who holds
   `osprey-admin`, both forms drawn, and a save that removes Admin while nobody else manages people, said as
   `locks_out_administrators`.
3. **On Entra ID, refusals the real store makes are not modelled, and the page turns one of them into the 404 page.**
   - The store refuses with 403 `setter_cannot_set` and 409 `entra_holds_accounts` (`entra_people.py`). The fixture's
     `setAccess` models neither.
   - The page sends a 403 it has no words for to the 404 page, so a giver who may read the page is told it does not
     exist. React has words for this (`api.ts`).
4. **Two cases cannot fail for their named fault.** Measured by plants:
   - **AP33** stayed green when a refused write was drawn in words. The list read refuses before any `PUT`, so a 403 from
     the `PUT` itself is never reached.
   - **AP32** stayed green when every access field was sent on Entra ID. The body sent is never checked against the
     fields the deployment sets.
5. **Smaller access points, recorded:**
   - Ticking the Super user preset does not add its three roles, which the brief's question 3 (a) asks. It only refuses
     when one of them is unticked; React's button sets all three.
   - The unit is not trimmed, so a value of only spaces passes and is sent; React trims it.
   - AP31 does not assert that nothing else was sent after the above-clearance post.

**Level with main at `ac0fb1d5e`**, through `away/AD3d`. One conflict, in AP's prose in `spec/08`, resolved keeping
both: AD3e1's person's page, and AD3d's catch-up naming every read. The person's page's reads (AP34) were added to the
same sentence. AP25 to AP37 still sit inside AP's table.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3e1-*.log`:
- acceptance (`admin-person`, `admin-people-invite`, `admin-people`, `admin-index`): 59 passed;
- `npm test --workspace apps/pages`: 1297 passed, 2 failed (the known traversal probes);
- lint, typecheck, `no_react_check`, ruff: clean;
- workspace unit run: 4005 passed;
- pytest: 878 passed;
- keyboard and scripts off: 12 passed;
- the five checks: all exit 0.

**Findings and fixes (not the owner's kind)**

1. **The brief's row 14 asked for scripts off on the person's page, and there was none.**
   `scripts-off/admin-people.spec.ts` now also carries AP36's walk: a role ticked and saved, then the access saved, with
   `javaScriptEnabled: false`. It is named in AP36's row (`6e5e94467`). It was shown red by a Save roles button made
   script-only.
2. **Planted faults on record (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`, `plants-AD3e1.json`) planted
   six faults:
   - **Red, each for its stated reason (3):** AP28, the other grants dropped from a roles save; AP30, the short preset
     not refused; AP35, `/admin` left outside the anti-forgery check.
   - **Red, the scripts-off plant (1):** AP36.
   - **Green (3):** AP32, AP33 and AP37. These are owner items 2 and 4 above.

**Still open (the conductor's)**
- The keyboard case AP36 reaches its controls by `.focus()` and never presses Tab, so "each control and button in
  order" is proved nowhere.
- The keyboard case AK1's title still says "the table adds no stop", but each name is now a link and a stop.
- The 409 refusals use the page's own words rather than "the React words" that brief row 6 asks for. The first report
  flagged this, because React's message names `manage_people`.
- `AdminPeopleConduit`'s `/v1/me` id is derived from the token. A test of the giver's own page must build that id, as
  AD3e2's `withSelf` does.
- **The old session is still running.** The overnight session that built this part was still alive, idle at its prompt
  (about 0.3 s of CPU a minute, no child processes, last commit 9 hours earlier), with its working folder in
  `~/away-admin`. That worktree was clean, and it was detached to free `away/AD3e2`, as the owner's word allows.
