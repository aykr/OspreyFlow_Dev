# AD3g · Admin › Dashboard identities; the `admin` row closed (an away build report)

**Branch:** `away/AD3g`, cut from `away/AD3k2`. Its first commit merges `away/AD3w` at `f701b4ceb` (AD-b's sections, not on main: the
owner's exception), made after checking that its report was committed and its session (in `~/away-admin2`) was idle. It had no child
process and no commit since its report. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3g.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin. **The last part of this session's list.**

**The owner's key rules bind this part, and no finding against them is accepted narrower:**
- **Write-only:** the dashboard's secret is sent once, by the Conduit, and shown back only on the registration's own 200 page
  (A-O-A9 (a), as A-O-A1 (a)).
- **Replace and remove, never reveal:** there is no route or page that shows a secret again. A lost secret is replaced by removing the
  dashboard and registering it again, and the page says so.
- **Audited without the secret:** the Conduit's `register_dashboard` audit row names the client id, clearance and unit, never the
  secret. The page writes nothing to its log.
- **Only a holder of the right:** the Conduit's `manage_dashboards`, whose reads decide every page.
- **The server command stays as a second route:** nothing here removes or changes any command-line path.
- **The secret is synthetic and plainly fake:** `fake-dashboard-secret-0000-not-real`, in the fixture only.

## The merge (the owner's exception)

`away/AD3w` branched from AD3c, so it holds none of AD3d to AD3k2. Seven files conflicted, each resolved as the union of both chains:
- `server/admin/page.ts`: AD3d's section-read rights kept, AD-b's `rights` in the render context added;
- `FUNCTIONS.yaml`: AD-a's ids, then AD-b's from OP on, in the brief's order;
- the service's declarations;
- `test_page_lists_merge.py`;
- the index scenario test's comment;
- `admin-index.test.ts` AX12: its groups are People, Data, Running, Policies, Demo packs;
- the index keyboard spec's tab order.

AD-b's seven scenario tests (operations, system, models, maps, grading, audit, demo packs) were given the merged row's prefix: AP1 to
AP64, AX, AR, DS, CX, then their own.

**Three checks were already red on `away/AD3w` itself, not caused by the merge, and were made green here in their own commit
(`069b4f60e`):**
1. `test_studio_frame_scenarios.py` found its section by `"## Scenario S"`, which AD3n's Scenario SY also begins and which sits
   earlier in the file: 15 failures. It now reads `"## Scenario S —"`.
2. `test_govuk_alert_queue_scenario.py`'s plant "one case at a time" replaced the first occurrence in the spec, which AD3v's AU3 row
   now holds, so the check found nothing. The plant is anchored in its own section now.
3. `test_glass_shared_clients.py` found AD3n's declaration comment naming `admin/updateNotice.ts` at its old path. It now names
   `packages/glass-shared/src/admin/updateNotice.ts`.

**For the conductor:** these three fail on `away/AD3w` as it stands. AD-b's reports did not mention them.

## What was built

- **A new section `dashboards`** ("Dashboard identities", group People, place 3, right `manage_dashboards`, as `sections.json:9`). It
  has:
  - its module, `server/admin/dashboards.ts`;
  - its template, `tree-govuk/admin/dashboards.njk`;
  - its words and strict readers, `server/views/adminDashboardsWords.ts`;
  - one line each in `sections.ts`.
- **The table** (`GET /v1/admin/dashboards`): Dashboard, "Account (give this to a case's Author)" (the brief's question 3 (a)),
  Reads at, Figures (`feedFreshness`, React's words), and *Remove {name}*.
- ***Register a dashboard*** (`&new=1`).
  - The sign-in kind decides first (`GET /v1/admin/dashboards/sign-in`, behind the right), then the clearances
    (`GET /v1/handling-scheme`).
  - The form: *Name*, *Reads at clearance* as radios, *Unit*, and on Entra ID only the application id.
  - React's conditions for *Register* (its disabled button) are checked on the page first.
  - Then one `POST /v1/admin/dashboards` with exactly `DashboardInput` as React's client sends it.
- **The secret, A-O-A9 (a).**
  - On Keycloak the `POST` is answered by its own 200 page: React's words "{client_id} is registered. Its secret is shown once — copy
    it into the dashboard's settings now:", then the secret in a `code` element. It says the secret is kept nowhere here and how to
    replace a lost one.
  - Never in the session, a redirect, a hidden field, a log line or any later page (DI4). `no-store`, as every page.
  - On Entra ID no secret is answered: a `303` and React's Entra words once on the list.
- **Refusals in words, the answers kept:**
  - above one's own clearance (glass-shared's words);
  - a name held (glass-shared's);
  - `not_allowed` and `identity_provider_refused` (the Conduit's `detail`);
  - the mart unreachable (its `message`, "was not registered. Nothing was changed").
  The right's 403 is the 404 page.
- ***Remove*** (question 2 (a)): `&remove=<name>`, a confirmation page saying what removal does (the route's own account: grants
  revoked, figures gone, no sign-in, no undo), sending nothing. Then one `DELETE`, a `303` and "{name} is removed." once. A refusal
  (the mart, the provider) is said on the confirmation page.
- **Moved to glass-shared** (convention 5): `feedFreshness`, `entraRegistered` and `ENTRA_DASHBOARD_ROLE`, byte for byte, as
  `packages/glass-shared/src/admin/dashboardWords.ts`. React's `Dashboards.tsx` imports them back and re-exports the two that
  `AdminPlace` and its test read. React's Admin tests: `278 passed`.
- **The `admin` row closes** (DI10).
  - `FUNCTIONS.yaml`'s `admin` row has the route `/admin`. Its status stays `planned`, as Help's routed row has.
  - The index scenario test now checks that every section of `sections.json` but the two coming ones is listed in `sections.ts`, with
    a planted twin (Dashboard identities removed).
  - The nine scenario tests that held the route empty now ask `/admin`, each plant now an unrouted row.
  - The six tests that pinned the routed rows to Help's and the figures' now include Admin's: boards, cases, document, help, pack
    trends and the tree's parity.
  - Two plants anchored on the old words were repointed: alert queue's now routes `needs-you`.
- **Scenario DI** in `spec/08`, directly after DP: DI1 to DI11. Its scenario test is
  `tests/glass_trees/test_govuk_admin_dashboards_scenario.py`. The `admin` row's ids end with DI1 to DI11 after DP6.
- **Keyboard and scripts off:** `{keyboard,scripts-off}/admin-dashboards.spec.ts`, two cases each. A dashboard is registered (its
  secret's page reached) and one is removed after its confirmation.

## Red, then green (through `~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** `test/govuk/admin-dashboards.test.ts`:
  - **red** with the words and fixture and no section: `9 failed | 2 passed (11)`. DI8 and DI9 passed, because an unknown section is
    the 404 page and the anti-forgery check runs first;
  - **green** `11 passed`. One fault was found by the first green run: `words.none` is a Nunjucks keyword, renamed `noDashboards`.
- **Planted faults** (`~/osprey-d246/admin3/AD3g_plants.json`, each restored from git):

  | Plant | Red |
  | --- | --- |
  | the secret held in the session for a `303` | DI4 |
  | the secret also in a hidden field | DI4, DI11 |
  | the secret written to the service's log | DI4 |
  | the secret kept in the session beside the page | DI4 |
  | the secret shown on the list afterwards | DI4 |
  | the scheme asked before the sign-in kind decides | DI3 |
  | the sign-in kind asked before the list decides | DI1, DI2 |
  | the delete sent on the first press | DI4, DI7, DI11 |
  | a refusal drawn as its code | DI6 |
  | the application id field on Keycloak | DI5 |
  | Dashboard identities left out of `sections.ts` | nine cases, DI10 among them |

- **Keyboard and scripts off:**
  - green `4 passed` (with the index's: `6 passed`);
  - red with *Register* planted as `type="button"`: both register cases failed.
- **Scenario test:**
  - **red** with `spec/08` and `FUNCTIONS.yaml` without DI: `16 failed, 5 passed`;
  - **green** `21 passed`.
  - Its "cited word" plant stayed green at first. That found a real gap: **the citation reader splits a cell at `;`, so a quoted
    phrase holding a semicolon is never checked.**
    - DI4's citation had one, and so did three rows of this session's earlier parts: DS14, DS25 (AD3j) and CX6 (AD3k1). AD3j's and
      AD3k1's reports said every row's words held; for those three that was unproved.
    - All four now cite words with no semicolon, and a scan of every DS, CX and DI row finds 0 unread citations.
    - The reader itself is shared by every scenario test and was not changed. For the conductor: a quoted phrase with `;` passes
      unchecked in any scenario.
- **The full checks after the merge and this part** (`~/osprey-d246/admin3/AD3g-final.log`):
  - lint, typecheck (0 errors), the service's own compile against its declarations, `no_react_check` (`PASS`) and ruff: pass;
  - React's Admin tests (`src/admin`): `400 passed`;
  - **the whole `tests/glass_trees/` folder** with the words, no-client and pages-setting tests: **`2637 passed, 24 skipped`**;
  - **every GOV.UK page test** (`test/govuk/`): **`708 passed, 1 failed`**:
    - three cases (AP10, AP11 and HP10) first failed because they pinned the `admin` row's route as empty. They now read `/admin`,
      and alone they give `68 passed` with `case-views.test.ts`;
    - **the one failure is CS61** (`case-views.test.ts`). It is a 5-second timeout under the full suite's load, at 5085 ms. **It passes
      alone**, and no commit on these branches touches that file or its page. It is recorded here, not fixed;
  - the whole `npm test --workspace apps/pages` (the Default tree's tests as well) was not run.

## Files touched

- New:
  - `packages/glass-shared/src/admin/dashboardWords.ts`;
  - `apps/pages/server/admin/dashboards.ts`;
  - `apps/pages/server/views/adminDashboardsWords.ts`;
  - `apps/pages/tree-govuk/admin/dashboards.njk`;
  - `apps/pages/test/govuk/adminDashboardsConduit.ts`;
  - `apps/pages/test/govuk/admin-dashboards.test.ts`;
  - `apps/pages/test/govuk/{keyboard,scripts-off}/admin-dashboards.spec.ts`;
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_admin_dashboards_scenario.py`.
- Changed:
  - `packages/glass-shared/src/index.ts`;
  - `apps/workspace/src/admin/sections/Dashboards.tsx` (the move only);
  - `apps/pages/server/types/glassShared.d.ts`;
  - `apps/pages/server/admin/sections.ts`;
  - `apps/pages/FUNCTIONS.yaml` (DI's ids, the route);
  - `spec/08` (Scenario DI, and three citations in DS and CX);
  - the index, people, operations, system, models, maps, grading, audit and demo packs scenario tests;
  - the boards, cases, document, help, pack trends, alert queue and tree parity tests;
  - `admin-people.test.ts` (AP10, AP11) and `help.test.ts` (HP10);
  - and, in the merge, the files listed above.

## Shared lists added to

- `sections.ts`: `dashboards`;
- the `admin` row: DI1 to DI11, and the route `/admin`;
- `spec/08`: Scenario DI;
- glass-shared's index: `admin/dashboardWords`.

## Built to (a), for the owner to confirm

1. **O-A9:** settled by the owner, (a); built as above.
2. **Remove's confirmation:** (a), a confirmation page. React has none.
3. **The account column:** (a), shown as React shows it, as the account a case's Author gives Viewer to.
4. **On Entra ID**, where nothing secret is answered, the registration is a `303` to the list with React's Entra words once, rather
   than a page of its own.
5. **The confirmation's words** are this page's, written from the route's own docstring, since React has none.

## Gaps in a test, listed

- The 403 at the register or delete route itself cannot be reached through the page: the sign-in kind or the list refuses first. It is
  the 404 page by the code, with no case of its own.
- `removal_pending` (a removal under way) is read and not drawn. React does not draw it either.
- The real identity provider and mart were not run. The refusal words are read from `app.py` (`register_dashboard_route` `:18612`,
  `remove_dashboard_route` `:18690`) and the two `create_dashboard`s (`identity_admin.py:732`, `entra_people.py:1008`).
- The test names that still say `…_and_no_route` in AD-b's scenario tests were left as they are. Their one-line descriptions now say
  "or not at /admin".

## Of the owner's kind

- **The owner's key rules:** nothing here is narrower. The secret's one page is the only place it appears (DI4 and five plants).
- **The row closing is a tree-parity fact:** `test_tree_parity.py` now counts three rows with a page, Admin's included.

---

**This is the last part of this session's list.** Every part is reported on its own branch:
- `away/AD3h`;
- `away/AD3i`;
- `away/AD3j`;
- `away/AD3k1`;
- `away/AD3k2`;
- `away/AD3g`.

None was skipped. Nothing was pushed, rebased or merged but the two named `away/` branches.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM3_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** AD3g's own branch carries the DP6 and GD6 red from its merge of AD3w: the tab orders did not include Datasets and Connections (4 failed). Corrected in `2a09d70ee`; 95 passed after. The last merge's two conflicts were taken from this branch (`glassShared.d.ts` both sides, `FUNCTIONS.yaml`'s admin row with the DI rows and route `/admin`).
