# AD3f1 · Admin › Roles (an away build report)

**Branch:** `away/AD3f1`, cut from `away/AD3e3`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3f1.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. This
part was not begun before the restart: it was built whole in the resumed session.

## What was built

The GOV.UK tree only, with no Default-tree twin. A new Admin section, `roles` (label "Roles", group People, place 2, right
`manage_people`, as `apps/workspace/src/admin/sections.json` lists it), lives at `/admin?section=roles`:

1. **The catalogue** (`GET /v1/admin/roles`):
   - the built-in roles and the *Super user* preset, each with its rights by name (`rightName`, the Help page's words). The preset
     says "A preset: gives Analyst, Data Engineer, Rule author together". Each has *Copy {label} into a new role* and none can be
     edited (ADR-145 decision 7);
   - then the custom roles: name, v{n}, rights, and how many people hold each (brief question 4 (a)), with *Edit {name}*, *Copy {name}
     into a new role* and *Versions of {name}*;
   - *New role*.
2. **New, copy and edit** are one form, at `&role=new`, `&role=new&copy=<id>` and `&role=<id>&edit=1`:
   - *Role name*, then every right the built-in roles give, as checkboxes in a fieldset for each place they work in (React's
     `RIGHT_GROUPS`), each with its name and its sentence;
   - a copy ticks the role's rights, never the preset's `gives`;
   - a right the giver could not give is drawn disabled, with "You cannot give {right} here: you do not hold it." (question 2 (a),
     from `GET /v1/me/rights`);
   - *Save* is one `POST /v1/admin/roles` (201) or `PUT /v1/admin/roles/{id}`, with exactly `{"name", "rights"}`, then a `303`
     and "{name} saved as v{n}." once;
   - an empty name, or one over 60 characters, is refused on the page and nothing is sent.
3. **Editing a role that gives a right the giver could not give** (question 3 (a)): "You cannot change this role: it gives {right},
   which you do not hold.", with no form and no *Save*.
4. **Versions** (`&role=<id>&versions=1`, `GET /v1/admin/roles/{id}/versions`): a table of v1 to vN in order, with name, rights and
   date. **Who changed it is read and never drawn** (question 1 (a); the drafts' convention 3). The same goes for `CustomRole.changed_by`.
5. **Refusals:**
   - each 409 (`name_taken`, `no_rights`, `unknown_right`, `forbidden_pair`, `beyond_your_rights`, `locks_out_administrators`) is the
     Conduit's `message`, given a capital and a full stop, in an error summary titled "There is a problem", with the answers kept;
   - the codes are never drawn;
   - 403 and 404 are the 404 page, and 401 is the session's words.

Files:
- `apps/pages/server/admin/roles.ts` (new);
- `apps/pages/server/views/adminRolesWords.ts` (new);
- `apps/pages/tree-govuk/admin/roles.njk` (new);
- `server/admin/sections.ts`: its two lines;
- `server/types/glassShared.d.ts`: the build's declarations of `ADMINISTRATION_RIGHTS` and `groupsFor`, held to the package's own
  types by `admin-roles.test.ts`;
- **convention 5:** `RIGHT_GROUPS` and `groupsFor` moved byte for byte to `packages/glass-shared/src/admin/roleGroups.ts`.
  `apps/workspace/src/admin/sections/Roles.tsx` imports them back and re-exports them for its three importers;
- `test/govuk/adminRolesConduit.ts` (new): a fixture that refuses in `role_refusal`'s order:
  - the router, then the bearer, then the right;
  - FastAPI's 422 for the body;
  - for a PUT, `no_such_role`;
  - then `name_taken` (built-in labels and other custom names, case- and space-folded), `no_rights`, `unknown_right`,
    `forbidden_pair`, `beyond_your_rights` (every right in the body) and `locks_out_administrators`;
- `test/govuk/admin-roles.test.ts` (new, AR1 to AR12);
- `test/govuk/keyboard/admin-roles.spec.ts` and `test/govuk/scripts-off/admin-roles.spec.ts` (new): copy, new, edit and versions,
  each by Enter (rule 13);
- **spec/08 Scenario AR**, directly after "Cross-cutting assertions" and before AX, as the brief and INDEX place it;
- `FUNCTIONS.yaml`'s `admin` row: AR1 to AR12 after AX15, with its route still empty;
- `test_govuk_admin_roles_scenario.py` (new, pure, named files only, ten planted twins).

**Pins moved because the side navigation now offers Roles:**
- AX1, AX12 (its planted "appended section" is now a synthetic `later` at place 3, since `roles` is real) and AX14 in
  `admin-index.test.ts`;
- AP8 in `admin-people.test.ts`;
- the tab orders in `keyboard/admin-index.spec.ts`, `keyboard/admin-people.spec.ts` and `scripts-off/admin-people.spec.ts`;
- `test_govuk_admin_index_scenario.py`'s row check, which now asks for AP's then AX's ids as a prefix, with AR's after;
- `test_page_lists_merge.py`'s side-by-side merge, whose synthetic second section was `roles` and is now `datasets`.

## Red, then green

- **Page test, red** (the module written but not listed in `sections.ts`, so `section=roles` is the 404 page):
  `Tests 10 failed | 2 passed (12)`. AR10 and AR11 passed because an unlisted section's POST is already the 404 page and every POST is
  already checked for its token. They guard properties that held before this part.
- **Page test, green:** `12 passed`. The seven admin page files: `101 passed`.
- **Scenario test, red** against AD3e3's `spec/08` and `FUNCTIONS.yaml`: `12 failed, 4 passed`. **Green:** `16 passed`.
- **Keyboard and scripts off:** the two new specs `8 passed`; with the moved People and index specs, `34 passed` before a locator fix
  and `8 passed` after it. The locator fix was `exact: true` on *New role*, because the copy links also hold the words "new role".
- **The fuller run** (`~/osprey-d246/gframe/AD3f1-full.log`, through `d246_ns.sh` at nice 19):
  - keyboard (govuk) `82 passed`;
  - lint, typecheck and `no_react_check`: pass;
  - the five gates pass;
  - pytest `603 passed`; ruff pass;
  - the workspace's admin, help and home units `414 passed`; glass-shared `477 passed`.
  - **It found a real fault:** `budgetPageNotServed.test.ts` and `buildLayout.test.ts` failed, because the service's build (`tsc -p
    tsconfig.build.json`) types glass-shared from `server/types/glassShared.d.ts`, which did not declare the two new imports. The fix
    declares them and pins them with a `Conforms` check (`d49443426`). The pages suite then gave `2 failed | 1339 passed`: the two
    traversal probes that always fail in the namespace. CS61 passed in that run.

## The review, as the line's verifier would, against the brief

| Check | Finding |
| --- | --- |
| An acceptance point with no test | Every AR row has its case. AR12's keyboard half has one case per action (copy, new, edit, versions) in both specs, and the scenario test checks that all four are there. |
| A test of a stand-in, not the real call site | The page test drives `createApp`, and the keyboard specs drive `main()`, against the fixture over HTTP. The fixture refuses as the real routes do, in their order, including the case where `beyond_your_rights` reads every right in the body. |
| A read with no access-control case | The catalogue and the side navigation's offer (AR2); **the form's three pages (AR2, added in review: it was a gap)**; the versions (AR3); every write (AR10). |
| A refused read not the 404 page byte for byte | Each compares the whole page with the page of a path nothing serves, with only the nonce and token held steady. |
| A code or secret resting anywhere | None in this part. |
| "Who made it" shown | `changed_by` is sent by the fixture as the real route sends it. AR1 and AR9 assert it is in no page. |
| A citation whose line has moved | See below. spec/08's rows cite words, which the scenario test checks. |
| A new folder-walking test | None. `test_govuk_admin_roles_scenario.py` reads named files only and needs no `scan_map.tsv` row (convention 8). |
| A fixed port | None. |
| The scenario section in the wrong place | AR sits directly after "Cross-cutting assertions" and before AX (INDEX's table, lane AD-a). |

**Faults found and fixed:** the build's missing declarations (above), and the form pages' missing access-control case (above).

### Citations as they stand today (the brief's have moved)

- `services/api/app.py`:
  - `_role_refused` `:17593-17597` (brief `:17548-17552`);
  - `GET /v1/admin/roles` `:17625-17642` (brief `:17580-17597`);
  - `POST` `:17645-17676` (brief `:17600-17631`);
  - `PUT` `:17679-17718` (brief `:17634-17673`);
  - versions `:17721-17731` (brief `:17676-17686`).
- `packages/schemas/admin.py`: `BuiltInRole` `:550-558`, `CustomRoleInput` `:590-597`, `CustomRoleVersion` `:600-605`, `CustomRole`
  `:608-619` and `RolesCatalogue` `:622-626` (all unchanged).
- `services/api/custom_roles.py`: `giver_may_give` `:117-121`, `role_refusal` `:135-164` (brief `:117-121` and `:127-164`).
- `apps/workspace/src/admin/sections/Roles.tsx`: these lines have moved by this part's own edit. `RIGHT_GROUPS` and `groupsFor` are
  now in `packages/glass-shared/src/admin/roleGroups.ts`.

## Gaps in a test, listed and not built

- The keyboard and scripts-off cases were not shown red. They need the section, so they cannot pass without it.
- A failed read of the giver's rights on the form (the "rightsUnread" sentence, a 502) has no case.
- A Conduit 422 on a write the page did not foresee (for example, more than 64 rights posted by hand) is said as "could not be done
  just now", with no case.
- A save whose 201 or 200 body cannot be read is a 502 page after a write that happened. It is rare, and has no case.

None of these leaves an access rule unproven.

## Not done

Teams (AD3f2). Brief question 3's Conduit behaviour is recorded below as a finding, not changed: this part makes no Conduit change.

## Questions

None new. The brief's four are each built as (a), under the owner's word that a question marked (a) is built as (a):
1. who changed a version is left out;
2. a right the giver cannot give is drawn disabled with its sentence;
3. editing a role that gives such a right is not offered, and its sentence is said;
4. the holders' count is shown.

**A finding for the conductor (brief question 3, not a change):** `custom_roles.role_refusal` checks every right in the body, not
only the ones a change adds. So a giver without an administration right cannot re-save a role that holds one, even to rename it. The
page now says so up front. Whether the Conduit should check only the added rights is the owner's call, because it is an access rule.

## Diffs for the owner

None.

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

**Fixed for this part:** `glassShared.d.ts` conflicted with GA1a's declarations on main; both are kept (`48960e6dd`). AR1 and AR9 pin the frame's two reads after Roles' own rights read (`c8b23086f`). Roles' 401s pass the body (`061be3f6d`).
