# AD3p1: away report (29 November 2026, away build session)

Branch `away/AD3p1`, cut from `origin/main` at `9e7f1cfc2`; the first commit merges `away/AD3o` (the owner's exception: the Admin pages
built so far, not on main). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3p1.md`, under the owner's O-A7 (a) of 28
November and his key rules. Nothing pushed, rebased or merged but `away/AD3o`. No Conduit change. Only synthetic keys
(`sk-test-0000-synthetic` and made-up strings of that shape).

## What was built

- **The merge of `away/AD3o`.** One conflict, in `apps/pages/server/types/glassShared.d.ts`: main's Ask & Chat block and AD3o's
  Operations block were both additions at the same place. Resolved as their union, both kept.
- **Scenario MO, rows MO9 to MO19, written first**, after AD3o's rows. MO8's row now says each engine's link is a stop. The section's
  prose gains **"How a key crosses the page service"**. The `admin` row in `FUNCTIONS.yaml` carries MO9 to MO19 after MO8.
- **An engine's own page**, `GET /admin?section=models&engine=<name>`.
  - It reads `GET /v1/admin/models` as the person. A refusal, or an engine the view does not list, is the 404 page, with nothing more
    asked.
  - It shows the key's state in React's words and the date the key was set (never who set it). Then:
    - the key form, for every engine but one signed in by the IAM role;
    - *Remove the key* as a link, when a key is set or lost (as React offers it).
  - Each engine's name in the section's Engines table now links to its page. The section's own page still has no form or control
    (MO7 holds).
- **Set or rotate a key**, `POST …&engine=<name>&action=key`.
  - The form: one field, labelled "Key for {label} (not shown, never sent back)", or "New key for …" when a key is set.
    - It is `type="password"`, `autocomplete="new-password"`, with React's opt-outs (`data-1p-ignore`, `data-lpignore`, `data-bwignore`,
      `data-form-type="other"`), `spellcheck="false"`, and never a `value`.
    - The button says *Set the key* or *Rotate the key*, with React's hint.
  - The handler, in order:
    1. The anti-forgery check and the 16 KB reader run before it.
    2. It reads the view, so a person without the right, or an unknown engine, is the 404 page with **nothing sent**.
    3. It reads the one `key` field. An empty key, a key over 4,096 code points, a doubled field and an IAM-role engine are each
       refused on the page, with nothing sent.
    4. It sends one `PUT /v1/admin/models/engines/{name}/key`, whose body is exactly `{"key": …}`, with nothing in the address.
  - On a 200: fixed words in the session ("Key set." or "Key rotated."), then a `303` to the engine's page, which says them once.
  - A refusal (409 or 422) is drawn in the Conduit's fixed words, with the field empty. Words that held what was typed would be replaced
    by a fixed sentence (the echo guard).
  - A 5xx, or no answer at all: the engine is read again (that call carries no key), so its state is said truthfully, for example "Key
    lost: enter it again" after the gateway's 502.
- **Remove a key.** The link opens a question page, "Remove the key for {label}?", which writes nothing. Its form posts
  `action=remove-key&confirm=yes`, and that is one `DELETE …/key` with no body, then a `303` and "Key removed.". A post without the
  confirmation, or for an engine with nothing to remove, is the 404 page.
- **Fixture** (`test/govuk/adminModelsConduit.ts`).
  - It now serves `PUT` and `DELETE …/engines/{name}/key`, refusing in the real routes' order:
    - 401, then 403;
    - for `PUT`, any query (`_no_query`), then a body that is not exactly `{"key": <1 to 4,096>}` (`KeyInput`, extra fields forbidden);
    - then 404 for no such engine, 409 for an IAM-role engine, 422 for a local-only deployment, and 422 for a key with whitespace
      (`_plain_key`), each in the Conduit's own words.
  - It records **every body** it receives.
  - It keeps its view, so a write is seen by the next read. It never keeps a key.
  - It can answer the next key write with a canned reply (the 502 that leaves the key lost) or drop the connection.
- **The key-paths table** (`slices/AD1a_KEY_PATHS_TABLE.md`) gains rows 39 to 49, the page service's path, for the verifier to walk, with
  three points the tests cannot settle.

## Red, then green

The commands, from the worktree's `OspreyFlow_Core`, with `REPO=/home/ospreyflow_build/away-admin2`, through
`~/osprey-d246/d246_ns.sh` at `nice -n 19`. The logs are in `~/osprey-d246/admin2/`.

- **Red** (`b34b161f9`), `AD3p1-red.log`:
  - command: `npm exec --workspace apps/pages -- vitest run test/govuk/admin-models-keys.test.ts test/govuk/admin-models.test.ts`;
  - 10 of the 11 key cases failed: the engine page is the 404 page, and no write exists.
  - MO11 passed red. It needs a key written before it can find one, and nothing was written.
  - MO18 failed red, but for a defect in my test, not the page: its "no token" case passed `undefined`, which took the default and sent
    the real token. I fixed the test (`null` now means "no token"). The page's anti-forgery check already held, so MO18 then passed
    before the build. Both cases' real proof is the planted faults below.
  - The scenario pytest: 12 failed, because the section had no write.
- **Green** (`2a8160beb`, `0a5aeb4f3`):
  - the key test and the read-only test: 20 of 20;
  - the scenario pytest: 25 of 25, with 19 planted faults;
  - `keyboard/` and `scripts-off/admin-models.spec.ts`: 4 of 4. With the System and index specs: 8 of 8.
- **Planted faults at the real call site** (`~/osprey-d246/admin2/plant.py`, `plants-AD3p1.json`, `AD3p1-plants.log`): **18 of 18
  red.** Each fault went into `models.ts`, `models.njk` or `csrf.ts`, and the named case ran:
  - MO9: the form drawn before the view's refusal;
  - MO10: `_csrf` in the body;
  - MO11: the key put in the session for a banner; the key in a log line; the key sent twice;
  - MO12: the form drawn again holding a value; the Conduit's words drawn though they hold the key;
  - MO13: the 502 page;
  - MO14: the delete on the first press; the confirmation not asked for;
  - MO15: the over-long key sent;
  - MO16: a `value` attribute; a text field the browser may keep;
  - MO17: the key sent and the 403 drawn;
  - MO18: the anti-forgery check skipped for `/admin`;
  - MO19: a button needing a script, both in the unit test and in a browser with scripts off;
  - MO8: an engine's link left out of the stops.

  **The browser plant was green on its first run.** My walk pressed Enter in the field, which submits a form that has a single field
  even when it has no submit button. The walk now Tabs to *Set the key* and presses Enter on it. It went red after that change.
- **The checks** (`AD3p1-checks.log`, `AD3p1-pytest.log`):
  - `npm test --workspace apps/pages`: 1377 passed, 2 failed. The two are the known traversal probes (`assetsTraversal.test.ts`,
    `foundation.test.ts`), which fail the same way in every earlier Admin report;
  - typecheck, lint, `no_react_check` and ruff: clean;
  - the brief's pytest list, plus the System and Operations scenario tests: 863 passed.

## Files touched

- `OspreyFlow_Core/apps/pages/server/admin/models.ts`
- `OspreyFlow_Core/apps/pages/server/views/adminModelsWords.ts`
- `OspreyFlow_Core/apps/pages/tree-govuk/admin/models.njk`
- `OspreyFlow_Core/apps/pages/server/types/glassShared.d.ts` (the merge only)
- `OspreyFlow_Core/apps/pages/FUNCTIONS.yaml`
- tests under `OspreyFlow_Core/apps/pages/test/govuk/`:
  - `admin-models-keys.test.ts` (new);
  - `adminModelsConduit.ts`;
  - `keyboard/admin-models.spec.ts`;
  - `scripts-off/admin-models.spec.ts`.
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` (Scenario MO)
- `OspreyFlow_Build/tests/glass_trees/test_govuk_admin_models_scenario.py`
- `OspreyFlow_Build/process/lanes/v062/slices/AD1a_KEY_PATHS_TABLE.md`

## Shared lists added to

- the `admin` row's scenario ids (MO9 to MO19);
- the key-paths table (rows 39 to 49).

No `sections.ts` line: Models is already listed. No `slices.tsv` row.

## Built to (a), for the owner to confirm

1. **O-A7 (a)** is the owner's answer, and was applied as written.
2. **Q2, the body's size:** a key over 4,096 is refused on the page. Code points are counted, as Python counts a string.
3. **Q3, autocomplete:** `new-password` with React's opt-outs.
4. **The view is read before the key is sent.** This was not in the brief. It is what makes the brief's case 9 ("nothing sent" for a
   person without the right) true. It narrows the path: a refused person's key never leaves the page service.
5. **An IAM-role engine is refused on the page**, so the key is never sent. Without this, the key would travel for the Conduit's 409.
6. **The echo guard:** if the Conduit's words ever held what was typed, a fixed sentence is drawn instead.
7. **A 5xx re-reads the engine**, so a lost key is said from the Conduit's own state, not guessed.
8. **Removal is offered for a set or lost key**, as React offers it. For any other state the question is the 404 page.

## Of the owner's kind

- **A refusal page reloaded.** A browser that reloads a refusal page (which is the answer to a POST) offers to send the form again. That
  would send the same key, to the same address, once more. It is the browser's doing, not the page's, and every success is a `303`, so a
  set key is never re-sent. The key-paths table records it (row 49's note). I believe it is within the owner's rules, since the key goes
  only where it was typed for, but the owner should say so.
- **What AD3o's catch-up left open still stands:** the engines' history is cut at 200 rows with nothing said; the usage 502's text is
  withheld by extension of O-A6; an engine's address could carry a key. This part does not change them. The engine's page shows the
  address too, as the section does.

## What I could not check

- No real Conduit or gateway was run: the fixture is the dependency. Its refusals were modelled from `app.py:20982-21025` and
  `model_admin.py:1887-1962,2393-2396`, read today.
- The Node process's memory is not inspected. The key sits in `req.body` until the request ends.
- `express-session`'s own saving was observed through the Valkey double, not a real Valkey.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM2_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** nothing in this part.
