# AD3q: away report (29 November 2026, away build session)

Branch `away/AD3q`, made from `away/AD3p2` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3q.md`.
Nothing pushed, merged or rebased. No Conduit change. **No key is typed or sent in this part**: the connection test uses the key the
gateway holds.

## Step 1: the Conduit's own refusals, read first (the brief asked for this)

Each refusal below became a fixture refusal and a test case, red first:

- `set_defaults` (`model_admin.py:1868`, through `_validated` and `ModelsConfig`, `deployment.py:800-812`): a job not among the four, an
  engine that is not enabled, and an engine that takes no such job. All are 422, in words. The body is `DefaultsInput`, read by hand
  (`_model_admin_body`).
- `set_limits` (`:1964`): no such engine (404); a local-only deployment (422); `EngineLimits`' bounds; a budget without its period, or a
  period without a budget (`model_admin.py:61-78`, 422).
- `remove_engine` (`:1839`): no such engine (404). **An engine that is a job's default is refused** with "{name} is the default engine
  for {jobs}; choose another default first." (422).
- `test` (`:1992`): no such engine (404, "There is no engine {name} on this deployment."). An engine with no key, or a lost key, is not
  refused: the route answers a 200 whose result is `key_refused` with fixed words. A local-only or unavailable engine is `not_routed`.

## What was built

- **Scenario MO, rows MO32 to MO42, written first.** The prose says this part sends no key. The `admin` row in `FUNCTIONS.yaml` carries
  MO32 to MO42.
- **Each job's default** (`&defaults=1`, linked from the section as *Change each job's default engine*).
  - The view is read first. For extraction, vision and transcription, GOV.UK radios offer this deployment's own model and each engine that
    takes the job, with the current choice checked. Embeddings are never offered.
  - *Save the defaults* sends one `PUT /v1/admin/models/defaults` with the non-local choices alone, as React sends them, then a `303` to
    the section and "Each job's default engine is saved.".
  - A choice the form did not offer is refused on the page, with nothing sent.
- **An engine's limits** (`&engine=<name>&limits=1`, linked from the engine's page as *Set limits*).
  - The form holds the engine's own limits: requests a minute, tokens a minute, the token budget, and the period as a select.
  - The page checks what `EngineLimits` checks before anything is sent:
    - each number is whole and within its bound; commas and spaces are taken out, as React does; a blank field is no limit;
    - the period is a day or a month;
    - a budget and its period go together.
  - The save is one `PUT …/engines/{name}/limits` with exactly `{"limits": …}`, then a `303` and React's banner.
- **Remove the engine** (question 1 (a)). A link on the engine's page opens a question, "Remove {label}?". It says what removing does,
  including that a job whose default it is needs another default first. The question writes nothing. Its form (`confirm=yes`) sends one
  `DELETE /v1/admin/models/engines/{name}`, then a `303` to the section and "{label} is removed.". A post without the confirmation is the
  404 page.
- **Test the connection** (question 2 (a)). A one-button form on the engine's page sends one `POST …/engines/{name}/test`, with no body and
  no key. Its answer is the engine's page (a 200) with a tag, "Connected" or "Not connected", and the Conduit's fixed words.
- **Refusals.** Each is said in the Conduit's words. A detail that is not words becomes a fixed sentence ("The Conduit refused the change,
  and nothing was changed."), never the raw detail and never the 502 page. A 403 or 404 is the 404 page. A Conduit that cannot be reached
  is "not known whether the change was made".
- **Fixture.** It serves the four routes in the real order (401, then 403, then the body, then the service's own refusals), plus a canned
  reply for the next one.

## Red, then green

- **Red** (`4dd55bce4`), `AD3q-red.log`: 10 of the 11 cases failed. MO41 already held: the anti-forgery check is the service's. The
  scenario pytest passed red, since its rows and titles agree; it is the plants below that show it can fail.
- **Green** (`03cb77ed1`):
  - the four Models tests: 43 of 43;
  - `keyboard/` and `scripts-off/admin-models.spec.ts`: 8 of 8. MO42 walks the defaults, the limits, the test and a removal by keyboard
    alone, and MO8 and MO19 gained the new stops;
  - the scenario pytest: 27 of 27.
- **Planted faults** (`plants-AD3q.json`, `AD3q-plants.log`): **14 of 14 red:**
  - MO32: the limits form drawn for a refused person;
  - MO33: "local" sent as a default;
  - MO34: embeddings offered;
  - MO35: the period's check removed; the 422 drawn as the 502 page;
  - MO36: `_csrf` in the body;
  - MO37: the engine removed on the first press;
  - MO38: the test sent with a body; every answer said as "Not connected";
  - MO39: the raw detail shown;
  - MO40: the defaults sent for a refused person;
  - MO41: the anti-forgery check skipped;
  - MO42: a control needing a script, in the unit test and in a browser with scripts off.
- **The checks** (`AD3q-checks.log`):
  - pages: 3 failed. Two are the known traversal probes. The third, `case-views.test.ts` CS61, is in a file this part does not touch. Run
    alone straight after, it passed 23 of 23. The full run was under a machine load average of about 11 from other sessions, so I read it
    as a timing failure under load. Recorded, not fixed;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - the brief's pytest list: 835 passed.

## Files touched

- `server/admin/models.ts`
- `server/views/adminModelsWords.ts`
- `tree-govuk/admin/models.njk`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-models-settings.test.ts` (new);
  - `adminModelsConduit.ts`;
  - `keyboard/admin-models.spec.ts`;
  - `scripts-off/admin-models.spec.ts`.
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_models_scenario.py`

## Shared lists added to

The `admin` row's ids (MO32 to MO42).

## Built to (a), for the owner to confirm

1. **Q1:** removal asks first, on a page that names the engine and what removing does.
2. **Q2:** the test is answered by the engine's page, as a 200.
3. **The defaults are a page of their own** (`&defaults=1`), not a form on the section's page. This keeps MO7 true ("no form or control"
   on the section's page) and matches the engine's own pages.
4. **A refused limits form is drawn again from the held limits**, not from what was typed, as AD3p2's forms are.

## Gaps, and what I could not check

- The `not_routed` answers (a local-only deployment, an unavailable engine) are not cases. The page draws any 200 result's words the same
  way.
- An unreachable Conduit on these four writes is untested. Each has fixed words in the code.
- No real Conduit was run.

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
