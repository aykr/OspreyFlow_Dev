# AD3f2 · Admin › Roles: teams, their lead and their cover (an away build report)

**Branch:** `away/AD3f2`, cut from `away/AD3f1`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3f2.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. This
part was not begun before the restart: it was built whole in the resumed session. **It is the last part of this session's list.**

## What was built

The GOV.UK tree only, with no Default-tree twin.

- **A custom role's own page.** `/admin?section=roles&role=<id>` is linked from the catalogue as *Team for {name}* (React's
  *Team* button). The brief names this page "AD3f1's", but AD3f1's brief defined no such page, and AD3f1 had left the address as the
  404 page; this part makes it the role's page. It shows the role's version, holders and rights, links to edit it and read its
  versions, React's sentence on what a team is, and three plain forms:
  1. **Make a team / Save team:** *Team name* and *Team mailbox*. The page checks the mailbox against `TeamInput`'s `EMAIL_PATTERN`
     and the name's 1 to 80 characters first. Then one `PUT /v1/admin/roles/{id}/team` with exactly `{"display_name", "mailbox"}`, and
     "Made a team." or "Team saved.".
  2. **The lead:** a GOV.UK radio list of the team's members by name. One with no name is "A member without a name" (question 2 (a));
     the id is never shown and travels only as a radio's value. *Name* or *Hand over* sends one `PUT /v1/admin/teams/{id}/lead` with
     exactly `{"lead"}`, then "Lead saved.".
  3. **The cover:** a radio list of the members other than the lead, and a **GOV.UK date input (day, month, year), checked on the page
     as a real date** (question 1 (a)). *Save cover* sends one `PUT …/cover` with exactly `{"cover", "until"}`, then "Cover saved.".
     *End cover*, while a cover stands, sends exactly `{"cover": null}`, then "Cover ended.".
- **The team in words:** React's line, "Lead: {name}; covering until {31 December 2026}: {name}. Acting today: {name}.".
- **Refusals:**
  - `service_account` (both routes), `not_a_member`, `disabled`, `cover_date` and `cover_is_lead` are each the Conduit's `message`
    in the error summary, never the code;
  - 403, 404 `no_such_role` and 404 `no_such_team` are the 404 page;
  - a lead or cover posted for a role that is no team is the 404 page, and nothing is sent.
- **Each post reads the catalogue first**, as the person, so a refused reader writes nothing.

Files:
- `server/admin/roles.ts`: the role's page and `teamPost`;
- `server/views/adminRolesWords.ts`: the team's words, the strict `Team` reader in the catalogue, `memberName`, `dateOf` and
  `dayWords`;
- `tree-govuk/admin/roles.njk`: the role view;
- `test/govuk/adminRolesConduit.ts`: the three `PUT`s, refusing in the routes' order (rule 15):
  - for the team: the body, the role, then a service account among the holders;
  - for the lead and cover: the body, the team, then for a cover `cover_date` (before the fixture's `TODAY`) and `cover_is_lead`, then
    `_member_of` (service account, not a member, disabled);
  - a lead who was the cover stops covering;
- `test/govuk/admin-teams.test.ts` (new, AR13 to AR22);
- three new cases each in `keyboard/admin-roles.spec.ts` and `scripts-off/admin-roles.spec.ts` (make a team, hand over the lead,
  save a cover);
- spec/08 **Scenario AR's rows AR13 to AR22, in place after AR12** (the brief: no new section);
- the `admin` row's ids;
- `test_govuk_admin_roles_scenario.py`: the ids, the teams test, the keyboard check for the three team cases, and two more plants.

AR3 in `admin-roles.test.ts` dropped `&role=role-north` from its list of addresses that are the 404 page, because that address is now
the role's page; `&role=role-north&team=1` takes its place.

## Red, then green

- **Page test, red** against AD3f1's `roles.ts`, `adminRolesWords.ts` and `roles.njk`: `Tests 8 failed | 2 passed (10)`. AR20 and AR21
  passed because AD3f1 already sent an unknown action to the 404 page and already checked the token. They guard properties that held
  before.
- **Green:** `10 passed`; with the roles and index files, `37 passed`.
- **Scenario test, red** against AD3f1's `spec/08` and `FUNCTIONS.yaml`: `10 failed, 8 passed`. **Green:** with the index, people and
  functions tests, `90 passed`.
- **Keyboard and scripts off:** the two Roles specs `14 passed`. That was after one locator fix: Bo Sample is a radio in both the
  Lead and the Cover lists, so the lead case is scoped to its group.
- **The fuller run** (`~/osprey-d246/gframe/AD3f2-full.log`):
  - pages: `3 failed | 1348 passed`. Two are the namespace's traversal probes. The third is BD26 (`boards-write.test.ts`), a write
    with no answer, which failed under load; alone it gives `17 passed`, and this part changes no boards code;
  - keyboard (govuk) `88 passed`;
  - lint, typecheck and `no_react_check`: pass;
  - the five gates pass;
  - pytest `605 passed`; ruff pass.

**A slip in this session, recorded plainly.** The first attempt to show the page test red used a swap script that opened a file for
writing before it read the kept copy. When the keep folder turned out to be missing, it emptied `server/admin/roles.ts`, and the WIP
commit `…(WIP)` recorded the empty file. `roles.ts` was rebuilt from `away/AD3f1` plus this part's two edit scripts and committed whole
in `659dba9c0` ("restored whole"). The swap scripts now read everything before they write, and refuse an empty file. The red result
above stands: during that run `roles.ts` held AD3f1's real code. The branch's history keeps the empty-file commit, because rebasing is
not allowed; whoever merges should squash or simply note it.

## The review, as the line's verifier would, against the brief

| Check | Finding |
| --- | --- |
| An acceptance point with no test | Each of the brief's 10 points has its case (AR13 to AR22, in the same order). Point 10's keyboard half has one case per form in both specs, and the scenario test checks that all three are there. |
| A test of a stand-in, not the real call site | `createApp` and `main()` against the fixture over HTTP. The fixture refuses in the routes' order, with the refusals' own words. |
| A read with no access-control case | The role's page (AR13); every team write (AR20). |
| A refused read not the 404 page byte for byte | Whole-page comparison, with only the nonce and token held steady. |
| A code or secret | None in this part. A mailbox is a contact, never a sign-in (`TeamInput`). |
| "Who made it" shown | The role's page draws no `changed_by`. AR13 asserts it is absent (added in review). |
| A citation whose line has moved | See below. |
| A new folder-walking test | None. |
| A fixed port | None. |
| The scenario section in the wrong place | Rows AR13 to AR22 sit straight after AR12, inside AR's table. |

### Citations as they stand today (the brief's have moved)

- `services/api/app.py`:
  - `make_team_route` `:17737` (brief `:17689-17728`), its `service_account` at `:17753`;
  - `_member_of` `:17776` (brief `:17731-17748`);
  - `set_team_lead_route` `:17799` (brief `:17751-17774`);
  - `set_team_cover_route` `:17825` (brief `:17777-17814`), `cover_date` at `:17841` and `cover_is_lead` just after it.
- `packages/schemas/admin.py`: `TeamInput` `:561` (unchanged), `TeamLeadInput` `:629` (unchanged), `TeamCoverInput` `:635` (unchanged).
- `apps/workspace/src/admin/sections/Roles.tsx`: *Team name* `:141`, *Make a team* / *Save team* `:149-152`. These moved by AD3f1's move
  of `RIGHT_GROUPS` (brief `:171-182`).

## Gaps in a test, listed and not built

- The keyboard and scripts-off team cases were not shown red. They need the role's page, so they cannot pass without it.
- A team whose role nobody holds says "Nobody holds this role yet…" and offers no lead or cover form, with no case.
- A cover whose last day has passed is drawn by the Conduit's `acting_lead`, not checked by the page. The fixture models it, but no
  case pins it.
- A 422 from the Conduit on a team write that the page did not foresee is said as "could not be done just now", with no case.

None of these leaves an access rule unproven.

## Not done

Nothing in the brief's scope. The team's queue tools and any Conduit change are out of scope, as the brief says.

## Questions

None new. The brief's two are built as (a): the date input checked on the page, and "A member without a name".

**For the conductor:** the brief places these forms on "AD3f1's" role page, `&role=<id>`, which AD3f1's own brief never defined. This
part defines it as described above. If the line would rather keep the team under a `&team=1` address, it is a small change to
`rolesGet`'s query check.

## Diffs for the owner

None.

---

**This is the last part on this session's list.** Every part named is reported on its own branch:
- the frame and the shell: GF1, GF2, HM2, SB2, SB1, SI1, SI2, SA1, HM1, NY1 and WL1;
- Admin: AD3e3, AD3f1 and AD3f2.

SI3 and AD3h onward were not built, as instructed.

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

**Fixed for this part:** Nothing in AD3f2's own code. `admin-teams.test.ts` passes as merged.
