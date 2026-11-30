# AD3k1 · Admin › Connections: the list and *Test connection* (an away build report)

**Branch:** `away/AD3k1`, cut from `away/AD3j`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3k1.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin. **No secret exists in this part:** every secret in a test is a made-up *name*
(`READER_PASSWORD`, `DELIVERIES_TOKEN`), as the real route only ever holds names.

## What was built

- **A new section `connections`** ("Connections", group Data, place 2, right `administer_system`, as `sections.json:16`). It has:
  - its module, `server/admin/connections.ts`;
  - its template, `tree-govuk/admin/connections.njk`;
  - its words and strict readers, `server/views/adminConnectionsWords.ts`;
  - one line each in `sections.ts` (union-merged).
- **The table** at `/admin?section=connections`, from `GET /v1/admin/connections`, then `GET /v1/admin/datasets` for names. It has
  five columns, Name, Kind, Reads, Secret's name, Datasets, plus *Test connection: {name}* on every row but Files.
  - The kind is in React's words.
  - **Reads** is where the settings point (host, base address, bucket or workgroup).
  - The secret's name is "—" for Files and JSON files, and "none: the deployment's own cloud role" for S3 and Athena.
  - Datasets are listed by name; one the datasets do not hold is "a dataset no longer listed", never its id.
  - **Nothing else of the settings is drawn**: no login, certificate, schema, TLS or paging (CX4). **Who named it (`created_by`) is
    read and never drawn** (question 1 (a)).
  - The datasets read refused or failing is said in that column alone (CX3).
- ***Test connection***, questions 2 (a) and 3 (a).
  - The post reads the connections first, as the person. A connection it does not list, or Files, is the 404 page, and nothing is
    sent.
  - Then one `POST /v1/admin/connections/{id}/test` with no body.
  - The answer is the table again (a 200), with "Connected" or "Not connected" as a tag and the Conduit's words on that row.
  - A test that cannot run says so on its row.
  - The right's 403 or the route's 404 is the 404 page.
- **Moved to glass-shared** (convention 5): `CONNECTION_KINDS`, `connectionWhere` and `connectionSecretOf`, byte for byte but for
  their names (React's `KINDS`, `where`, `secretOf`), as `packages/glass-shared/src/admin/connectionWords.ts`.
  - React's `Connections.tsx` imports them back under its old names.
  - The workspace's `Connections.test.tsx` passes, and with `Datasets.test.tsx`: `13 passed`.
- **The fixture** `test/govuk/adminConnectionsConduit.ts` refuses in the real routes' order:
  1. the router (404 or 405);
  2. a missing or unknown bearer (401);
  3. the right (403);
  4. at the test, 404 `not_found`;
  5. then `ConnectionTest`.
  A failed check is a 200 with `ok: false`, as `check_connection` answers. Two more options model a test that fails to run (500) and
  the right withdrawn between the list and the test (403).
- **Scenario CX** in `spec/08`, directly after DS and before AX: CX1 to CX9, and the prose. Its scenario test is
  `tests/glass_trees/test_govuk_admin_connections_scenario.py`. The `admin` row's ids: CX1 to CX9 after DS32.
- **Keyboard and scripts off** (rule 13): `{keyboard,scripts-off}/admin-connections.spec.ts`, two cases each. The first test button is
  pressed by Enter; the next is reached by Tab and pressed by Enter.

## Red, then green (through `~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** `test/govuk/admin-connections.test.ts`:
  - **red** with the words and fixture and no section: `7 failed | 2 passed (9)`. CX7 and CX8 passed, because an unknown section is
    the 404 page and the anti-forgery check runs first;
  - **green**: `9 passed`. With every Admin page test: `78 passed`.
- **Planted faults** (`~/osprey-d246/admin3/AD3k1_plants.json`, each restored from git):

  | Plant | Red |
  | --- | --- |
  | the datasets asked before the list decides | CX1, CX2 |
  | the datasets' refusal stops the page | CX3 |
  | a dataset drawn by its id | CX1 |
  | the connection's id drawn | CX1, CX3 |
  | the whole settings drawn | CX1, CX4 |
  | a test sent with a body | CX5 |
  | a failed check as the failure page | CX6 |
  | a test refused by the right said in words | CX7 |
  | a test for a connection the list does not hold sent anyway | CX7 |

  **The 403 plant stayed green the first time.** The list read refuses first, so the branch was reachable only if the right is
  withdrawn between the two reads. The fixture now models that race (`test_refused`), CX7 pins it, and the plant is red. This is
  rule 15's lesson: the plant had hit a fallthrough, not the branch.
- **Keyboard and scripts off:**
  - green `4 passed`;
  - red with the test button planted as `type="button"`: `4 failed`.
- **Scenario test:**
  - **red** with `spec/08` and `FUNCTIONS.yaml` without CX: `15 failed, 5 passed`;
  - **green** `20 passed`; with the Admin scenario and functions tests, `133 passed`.
- **Checks:**
  - lint, typecheck (0 errors), the service's own compile against its declarations (`tsc -p tsconfig.build.json`),
    `no_react_check` (`PASS`) and ruff: pass;
  - the brief's pytest list with the CX test: `869 passed`;
  - the whole pages suite was not run (the part's own files only, as instructed).

## Files touched

- New:
  - `packages/glass-shared/src/admin/connectionWords.ts`;
  - `apps/pages/server/admin/connections.ts`;
  - `apps/pages/server/views/adminConnectionsWords.ts`;
  - `apps/pages/tree-govuk/admin/connections.njk`;
  - `apps/pages/test/govuk/adminConnectionsConduit.ts`;
  - `apps/pages/test/govuk/admin-connections.test.ts`;
  - `apps/pages/test/govuk/{keyboard,scripts-off}/admin-connections.spec.ts`;
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_admin_connections_scenario.py`.
- Changed:
  - `packages/glass-shared/src/index.ts`;
  - `apps/workspace/src/admin/sections/Connections.tsx` (the move only);
  - `apps/pages/server/types/glassShared.d.ts`;
  - `apps/pages/server/admin/sections.ts`;
  - `apps/pages/FUNCTIONS.yaml`;
  - `spec/08`.

## Shared lists added to

- `sections.ts`: `connections`;
- the `admin` row: CX1 to CX9;
- `spec/08`: Scenario CX;
- glass-shared's index: `admin/connectionWords`.

## Built to (a), for the owner to confirm

1. **Who named it:** (a), left out (RULINGS.md:440).
2. **The test's answer:** (a), the table again (a 200), never through the session.
3. **Words in place of ✓ and ✗:** (a), "Connected" and "Not connected" as tags.
4. **Each test reads the connections first** (one more `GET`), so the row and its name are the Conduit's, and Files gets no test.

## Gaps in a test, listed, and what could not be checked

- **The declaration file can only partly hold the moved functions to the package.** `connectionWhere` and `connectionSecretOf` take
  the generated `Connection` type, which the service's declaration file cannot import. The test holds the kinds both ways and the
  return types. Their words are held by CX1 and CX4 against React's output, and the root typecheck checks the service's call against
  the real type. That is narrower than earlier parts' checks, and is said here.
- An empty list ("No connection is named yet.") has no case.
- An unreachable Conduit at the test says "Not connected" with the could-not-run words. That path takes the same branch as the 500
  case (CX6).
- The real Conduit and a real connection were not run. `check_connection`'s words are the fixture's.
- No access rule is left unproven: the list (CX2), the datasets (CX3) and the test (CX7).

## Citations as they stand today (the brief's have moved)

- `services/api/app.py`:
  - `list_admin_connections` `:10992` (brief `:10855-10857`);
  - `test_admin_connection` `:10997` (brief `:10860-10883`).
- `packages/schemas/sources.py` is unchanged: `Connection` `:422`, `ConnectionTest` `:457`.
- `apps/workspace/src/admin/sections/Connections.tsx`: the test button and result `:256-268`, after the move.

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
- **Fixed:** nothing in this part.
