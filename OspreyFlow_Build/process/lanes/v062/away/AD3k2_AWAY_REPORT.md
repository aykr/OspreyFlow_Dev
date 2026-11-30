# AD3k2 · Admin › Connections: naming a new connection, by kind; a secret only by its name (an away build report)

**Branch:** `away/AD3k2`, cut from `away/AD3k1`. **Brief:** `drafts/admin-frame:OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/admin_frame/AD3k2.md`.
**Built on 29 November 2026** by an away build session on the build account, working alone on the owner's word of that day. The GOV.UK
tree only, with no Default-tree twin. It is the last part of sub-stream AD-a.

**The owner's key rules bind this part, and no finding against them is accepted narrower.**
- **No secret's value is ever taken, sent, kept, logged or shown.** A connection names its secret; the value stays the operator's, in
  `deployment.env`.
- The one "secret" in the tests is a plainly fake string, `"fake pass 0000 not-a-real-secret"`, standing for a password pasted by
  mistake. The test proves it goes nowhere.
- There is no key, so the rules on a one-time page and on replacing or removing a key do not arise. Connections are audited by the
  Conduit as before (`add_ingest_connection`, which records the id, kind and name, never a secret). The right is the Conduit's
  `administer_system`.

## What was built

- ***Name a connection***: a link under the connections' table to two plain steps (question 1 (a)).
  1. `&new=1`: the kind as radios in React's words, in a GET form.
  2. `&new=1&kind=<kind>`: that kind's own form, every field drawn, since a page with no script cannot show and hide fields. It has:
     - *Connection name*;
     - the datasets as checkboxes, every one but a composite, as React offers them;
     - the kind's fields in React's words and order: SQL's host to CA; the API's base URL, sign-in, secret, paging, page parameter,
       next-link path and CA; S3's region, bucket and folder; Athena's region, workgroup, catalog, databases and results location.
       Files and JSON files take none.
     The choices are radios in fieldsets. **The secret's field takes its name**, with React's sentence: "Type the name only, never the
     password or token itself". No field is a password field.
- **The datasets' read decides each step first**, as the person. A refusal is the 404 page, and nothing more is asked.
- **The post.** It reads the datasets first, takes the kind's own fields only, then makes React's checks (`notYet`). It sends
  React's body exactly (`connectionBody`): one `POST /v1/admin/connections`. Then a `303` to the list and "Named {name}." once.
- **A value typed into a secret's-name field** (question 2 (a)):
  - it is refused on the page by React's check (`notYet`, the name's pattern);
  - the field is drawn again **empty**, with "Type the secret's name, not the secret.";
  - it is never sent, and it is in no answer, no session record and no log line (CX14);
  - with the API's sign-in left at *None*, React's body never carries the field, and the field is still never drawn again.
- **A field the Conduit refuses** (`connection_refused`):
  - its words are drawn on that field and in the error summary, and **the field is drawn again empty**. The route's own reason is that
    a value pasted into a field the schema refuses is never answered back;
  - the page also takes out of the Conduit's words every typed value the Conduit's own redaction would hide. The real route redacts
    already, so this is a second guard, proved with a fixture Conduit that quotes the value (CX16; plant 6).
- **`read_refused` and `secret_in_use`** are the Conduit's own words, the answers kept.
- **Moved to glass-shared** (convention 5): the form's fields, `EMPTY_CONNECTION_FIELDS`, `connectionBody`, `notYet`, `SECRET_NAME`
  and the three tips, byte for byte but for the names of the fields' type and its empty value, as
  `packages/glass-shared/src/admin/connectionForm.ts`.
  - React's `Connections.tsx` imports them back and re-exports the names its test reads. `Connections.test.tsx`: `6 passed`.
  - The service's declarations hold `connectionBody`, `notYet`, the empty fields (both ways) and `SECRET_NAME` to the package's
    types.
- **The fixture** gains `POST /v1/admin/connections`, in the route's order after the right:
  1. `_connection_body`: `ConnectionInput` and each kind's settings with `extra="forbid"`, patterns and ranges, the words as
     `loc: msg`, each sent value not shaped like a name redacted, as `model_admin.redacted`;
  2. the host check (`read_refused`);
  3. the secret's owner (`secret_in_use`);
  4. then 201.

## Red, then green (through `~/osprey-d246/d246_ns.sh`, from `OspreyFlow_Core`, `REPO=~/away-admin3`)

- **Page test** `test/govuk/admin-connections-new.test.ts` (CX10 to CX21):
  - **red** against AD3k1's module and template, with the words, fixture and glass-shared move in place: `10 failed | 11 passed (21)`
    (with AD3k1's 9). CX19 and CX20 passed, because an unknown address or action is already the 404 page and the anti-forgery check
    runs first;
  - **green**: `21 passed`, after two fixes found by the first green run: the Conduit's host words drawn uncapitalised, and the test's
    label reader. With every Admin page test: `108 passed`.
- **Planted faults** (`~/osprey-d246/admin3/AD3k2_plants.json`, each restored from git):

  | Plant | Red |
  | --- | --- |
  | a secret's field drawn again as typed | CX14 |
  | a value in a secret's field sent anyway | CX14 |
  | the typed form kept in the session | CX14 |
  | the refused value written to the service's log | CX14 |
  | a field the Conduit refused drawn again as typed | CX16 |
  | the Conduit's words drawn with what was typed | CX16 |
  | `_csrf` in the body | CX13 |
  | the form drawn before the datasets' read decides | CX10 |
  | a field of another kind on the SQL form | CX12 |
  | a host refusal drawn as its code | CX15, CX17 |

  **Plant 6 stayed green the first time.** The fixture's loose Conduit quoted nothing, and nor do the real validators, so the guard
  was never exercised. It now quotes the value it refused, and the plant is red (rule 15).
- **Keyboard and scripts off:**
  - green `6 passed`, with a new CX21 case in each spec: the kind by the arrow keys, *Continue* by Enter, the fields typed, a dataset
    by Space, and *Name the connection* by Enter;
  - red with the submit planted as `type="button"`: both CX21 cases failed.
- **Scenario test:**
  - **red** with `spec/08` and `FUNCTIONS.yaml` at AD3k1's rows: `14 failed, 9 passed`;
  - **green** `23 passed`.
- **Checks:**
  - lint, typecheck (0 errors), the service's own compile against its declarations, `no_react_check` (`PASS`) and ruff: pass;
  - the brief's pytest list with both Admin scenario tests: `872 passed`;
  - the whole pages suite was not run (the part's own files only, as instructed).

## Files touched

- New:
  - `packages/glass-shared/src/admin/connectionForm.ts`;
  - `apps/pages/test/govuk/admin-connections-new.test.ts`.
- Changed:
  - `packages/glass-shared/src/index.ts`;
  - `apps/workspace/src/admin/sections/Connections.tsx` (the move only);
  - `apps/pages/server/types/glassShared.d.ts`;
  - `server/admin/connections.ts`;
  - `server/views/adminConnectionsWords.ts`;
  - `tree-govuk/admin/connections.njk`;
  - `test/govuk/adminConnectionsConduit.ts`;
  - both connections keyboard specs;
  - `spec/08`: CX10 to CX21, and the status line;
  - `FUNCTIONS.yaml`;
  - `test_govuk_admin_connections_scenario.py`.

## Shared lists added to

- The `admin` row's ids: CX10 to CX21.
- glass-shared's index: `admin/connectionForm`.

## Built to (a), for the owner to confirm

1. **Two steps:** (a), the kind first, then its form.
2. **A value in a secret's-name field:** (a), refused on the page, drawn again empty, never echoed. **Widened in the same direction:**
   any field the Conduit refuses is drawn again empty too, and its words carry nothing typed. This is never narrower than the
   owner's rules.
3. **The datasets offered:** every one but a composite, **as React offers them**. The brief proposed every dataset sent; React
   filters composites out (`Connections.tsx`, `all.filter((d) => d.kind !== "composite")`), and the page follows React (A-O-A4 (a)).
4. **On the API form, the secret's, page parameter's and next-link fields are always drawn**, with hints saying when each counts,
   since no script can show them. React's body sends each only when its choice asks for it, so a field left filled is never sent.

## For the owner and the conductor

- **The page service's form reader takes at most 16 KB** (`apps/pages/server/app.ts:406`), while the Conduit takes a CA certificate
  of up to 20,000 characters (`packages/schemas/sources.py:219`, `MAX_CA_CERTIFICATE`).
  - A long certificate chain, once form-encoded, may be refused by the page service before it reaches the Conduit.
  - This part does not change the shared reader, and no case tests a long certificate.
  - Raising the limit for this one form is the conductor's call. It touches no key.
- **`AD1a_KEY_PATHS_TABLE.md` was not changed.** It walks the model key paths, and no key or credential passes through this form:
  only a secret's name, or, by mistake, a pasted value that the page refuses before it is sent.

## Gaps in a test, listed

- The 403 on the create route itself cannot be reached through the page, because the datasets' read refuses first. Plant-free, the
  branch makes it the 404 page. It has no case, unlike AD3k1's test, which models the right withdrawn mid-way.
- The Athena and S3 forms' own refusals (region, bucket, folder) have no case of their own; `notYet` is React's, moved unchanged.
- The Conduit's `connection_refused` for the name or datasets fields (drawn on them) has no case.
- The real Conduit was not run. Its refusal order and words are read from `app.py` (`_connection_body` `:11025`,
  `add_admin_connection` `:11050`) and `schemas/sources.py`.

## Citations as they stand today (the brief's have moved)

- `services/api/app.py`:
  - `add_admin_connection` `:11050` (brief `:10912-10944`);
  - `_connection_body` `:11025` (brief `:10905-10909`);
  - `secret_in_use` `:11068-11074`;
  - `_connector_refused` `:12876`.
- `packages/schemas/sources.py` (unchanged): `ConnectionInput` `:436`, `SECRET_NAME` `:36`.
- `services/api/model_admin.py`: `redacted` `:801`, `_NAMEABLE` `:711`.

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
- **Fixed:** the merge with AD3w's line conflicted in seven files. Each was taken from AD3g's own resolution at `7fa2ecf14`. Nothing in this part's own code changed.
