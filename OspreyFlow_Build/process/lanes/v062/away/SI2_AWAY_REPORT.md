# SI2: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); SI2 was built after the restart. Branch `away/SI2`, cut from `away/SI1`. Built
to `drafts/admin-frame:…/admin_frame/SI2.md`, under the owner's O-S1 (a) (the ended-session page) and question 2 (a) (the shared
refusal helper). Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/SI2-*.log`.

## What was built

- **The rule kept once.** `packages/glass-shared/src/auth/refusals.ts` holds `CONDUIT_DISABLED_DETAIL`,
  `DISABLED_ACCOUNT_WORDS`, `ACTIONABLE_REFUSALS`, `isDisabledAnswer(status, body)` and `actionableAnswerWords(status, body)`.
  These are pure functions over a status and a body: the page service's `Reply` and a `Response`'s JSON both give them.
  - React's `auth/disabledAccount.ts` and `auth/refusalWords.ts` now read the `Response` and call the shared functions,
    re-exporting the constants. Their behaviour is unchanged: the workspace's unit run is in the checks.
- **The shared answer.** `refusalWords` in `server/views/studioWords.ts`, which every page already calls, now says:
  - `DISABLED_ACCOUNT_WORDS` on a 401 whose `detail` is exactly the Conduit's;
  - the Conduit's own words for a 401 tagged `access_not_set`, `token_version` or `guest_not_admitted`;
  - for every other 401, the words every page said before, now `SESSION_ENDED_WORDS`.
- **The pages pass the Conduit's body.** Each GOV.UK page's 401 call site passed `undefined` and now hands it the reply's body,
  and nothing else in them changed:
  - Admin's People: its two reads;
  - boards: the `ended(body)` closure and its four calls;
  - cases: the `ended(res, title, body)` helper and its seven calls;
  - the document reader;
  - trends shown together, whose outcome carries the body;
  - `/account`.
- **The ended session (O-S1 (a)).** `answerEnded` in `app.ts` takes the tree.
  - On the GOV.UK tree, a page `GET` with a session the provider would not renew is the page
    `tree-govuk/session-ended.njk`, with a 401: "Your session has ended", "Sign in again to carry on.", and a *Sign in again*
    link to `/session/sign-in?returnTo=<the page>`, as `safeReturnTo` allows.
  - **Unchanged:** the Default tree's redirect, a script's JSON 401 and "Sign-in refused" for a sign-in refused moments after
    it was made.
  - The test rig (`test/support/providerRig.ts`) takes a `tree`.
- **The row closes.** `sign-in-session`'s route is `/account`. The routed-rows pins in seven scenario tests, plus
  `test_tree_parity.py`, gain it.
- **Scenario SG**: rows SG8 to SG16, in place after SI1's. The scenario test reads `session-words.test.ts` and itself (SG15),
  and checks the route.

## Red, then green

- **Red** (`SI2-red.log`): `session-words.test.ts` against SI1's `app.ts` and `studioWords.ts`, with only the two new names
  stubbed so the file loads. SG8, SG10, SG12, SG14 (the refused sign-in) and SG16 failed. SG9, SG11, SG13 and the Default-tree
  SG14 passed, because they hold what was already so.
- **Plants:**
  - SG8: the disabled detail with a character added, cut short, with a space before it, or in capitals, and on a real page
    the detail with "!" added. Each keeps the session's words.
  - SG10: a tag not on the list, and an untagged detail.
  - SG11: 403, 404 and 5xx carrying the disabled detail.
  - The scenario test's own plants.
- **Green:**
  - `session-words.test.ts` and `account.test.ts`: 17 passed;
  - the scenario selection: 566 passed.

## The fuller run

`SI2-checks.log`:

- `npm test --workspace apps/pages`: 1278 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 50 passed.
- Lint, typecheck, `no_react_check` and every gate pass.
- pytest, the standing list plus the account, frame, Studio frame, alert-queue and pages-setting files: 1149 passed.
- Ruff passes.
- **The React workspace's unit run: 413 files and 4005 tests passed.** The moved refusal rule is behaviour-preserving.

## Review against the brief (as the line's verifier would)

**Acceptance points:**

| Brief case | Covered by |
| --- | --- |
| 1 | SG8, on a real page (`/account`): the disabled words, the sign-out form kept, no "sign in again" |
| 2 | SG9 |
| 3 | SG10 |
| 4 | SG11 |
| 5 | SG12 |
| 6 | SG13 |
| 7 | SG14 |
| 8 | SG15 |
| 9 | SG16, plus SG12's link |

**Access control:** SG11 is in the shared function. SG8's page case shows a 403 with the disabled detail is not the disabled
answer.

**Clear on:**
- secrets: none; the test session secret is `generateSecret(48)`, never a literal;
- who made it: nothing;
- ports: none fixed;
- folder walks: none new.

## Findings (not fixed here)

- **The alert monitoring figures and the alert queue never call the shared answer for a 401.** `/reports` answers a 401 as its
  502 page; the alert queue answers as its own. So a disabled person meets "could not be read" there, not the disabled words.
  It does not loop. Both pages pin their 401 answers in their own scenarios, so changing them is their slices' (the brief's
  question 2 (a): "a page that never calls it is a finding").
- **The Default tree's Studio pages pass no body.** `model.ts`, `datasetMap.ts` and `studio.ts` still call
  `refusalWords(401, undefined, "")`, so they keep today's words. They are the Default tree's, outside this part.

## Gaps in a test (listed, not worked)

- **SG12's foreign `returnTo` case is conditional on the page being answered** (`//elsewhere…` may route otherwise). The
  `safeReturnTo` rule itself is `loginState.ts`'s, with its own tests.
- **The disabled words are proved on one real page.** That is `/account`; the other pages share the same function and only
  pass the body.
- **The keyboard walk of *Sign in again* by Enter is not a browser spec.** SG16 proves it is a plain link.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.

## Questions

None new. O-S1 (a) is the owner's answer, built as given.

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

**Fixed for this part:** Two fixes. (1) `/reports` drew a Conduit 401 as its 502 page, which this part's own report found. It now answers with the ended-session page, a 401 and the shared words, so a disabled account is said as one (`8e6e06b1e`, red then green in AM7). (2) SI2's edit to `adminPeople.ts` was lost in the merge, because main had moved that page into `admin/`. The index, People, a person's lifecycle and Roles now pass the 401's body to `refusalWords` (`061be3f6d`, red then green in AX11). `boards.ts`'s `readBoard` passes the body too (merge `18580380c`).
