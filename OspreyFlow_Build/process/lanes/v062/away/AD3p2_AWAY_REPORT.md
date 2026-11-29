# AD3p2: away report (29 November 2026, away build session)

Branch `away/AD3p2`, made from `away/AD3p1` (no merge needed). Built to
`drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3p2.md`, under the owner's O-A7 (a) and key rules. Nothing pushed, merged or
rebased. No Conduit change. Only synthetic keys were used.

## What was built

- **Scenario MO, rows MO20 to MO31, written first**, after AD3p1's rows.
  - The prose now says: an edit or a check carries its key the same way as a key set; **a changed address goes with the key typed for
    it**; and a refused form is drawn **from what the Conduit holds, never from what was typed**.
  - The `admin` row in `FUNCTIONS.yaml` carries MO20 to MO31.
- **Edit an engine** (`&engine=<name>&edit=1`, linked from the engine's page as *Edit the engine*).
  - The view is read first, as the person.
  - The form is drawn from what the Conduit holds:
    - the label analysts see;
    - each job's model;
    - the address (not for Bedrock);
    - a key field (not for an IAM-role engine);
    - the contract checkbox and its reference.
  - The name and the kind are shown as words, since they are fixed.
  - The key field is **drawn always**, labelled "Key for the new address (only if you change the address; not shown, never sent back)…",
    and **sent only when it is not empty** (question 3 (a)).
  - The save is one `PUT /v1/admin/models/engines/{name}`, built as React's `providerOf` builds it, then a `303` and "{label} is saved."
    or "{label} is checked and saved.".
  - A key typed for an IAM-role engine, or a key over 4,096, is refused on the page with nothing sent.
  - A refusal draws the form again from the held values, with the Conduit's fixed words (or the echo guard's sentence). A 5xx reads the
    engine again before drawing it.
- **Add an engine**, React's two steps, by plain pages so that it works with scripts off:
  1. *Add an engine* (on the section, unless the deployment is local only) opens `&new=1`, the deployment's list as links.
  2. `&new=1&provider=<id>` is that provider's form: the label (the list's own), the address where it asks one or a field to change its
     own, each of its jobs' models, its key or token if it has one, and the contract fields.
  3. *Check* sends one `POST /v1/admin/models/checks`, built as React's `AddEngineForm` builds it (the list's prefix is taken off a
     model name, except for your own gateway).
  - **A failed check** draws the form again, empty, with the Conduit's fixed words for each model and no *Add*.
  - **A passed check** is the `POST`'s own page (question 2 (a)): the Conduit's words, then *Add the engine* and *Cancel*. Each is a
    form whose only field, besides the anti-forgery token, is the hidden check id.
  - *Add*: one `POST …/checks/{id}/add` with no body. *Cancel*: one `DELETE …/checks/{id}`. Each goes only for a check the view holds,
    then a `303` to the section and React's banner. A check the view does not hold is "no longer held", with nothing sent. A 410 is said
    in the Conduit's words.
- **The section** gains the *Add an engine* link and says once what an *Add* or a *Cancel* did.
- **One reader for the key field** (`typedKey`), used by the key, the edit and the check. The scenario test now holds the module to
  exactly three sends that can carry a key (`{ key }` and two `withKey({ provider }, key)`). Only fixed words may go in the session, and
  a redirect may only go to the engine's page or the section.
- **Fixture.**
  - It serves `PUT /engines/{name}`, `POST /checks`, `POST /checks/{id}/add` and `DELETE /checks/{id}`, refusing in the routes' order:
    - 401, then 403, then any query;
    - a body not shaped as `EngineInput` or `EngineCheckInput` (extra fields forbidden; a field named with its fixed words);
    - then, for an edit: a name or kind change, a key for an IAM-role engine, an address moved with no key, a key with whitespace;
    - for a check: an engine already added or being checked, a key for an IAM-role provider, a missing key;
    - then a canned answer: a failed check, or a 410 at *Add*.
  - It records every body. Its engines now carry `kind`, `auth` and `region`, as the real route sends them. Its view now has a three-entry
    catalogue.
  - `test/govuk/adminModelsWorld.ts` (new) holds the test world: the Valkey double, the console catcher, and `keyFoundIn`, which takes
    which call may carry the key.
- **The key-paths table** gains rows 50 to 54.

## Red, then green

The commands are as in AD3p1's report. The logs are in `~/osprey-d246/admin2/`.

- **Red** (`99979e804`), `AD3p2-red.log`:
  - 11 of the 12 new cases failed. MO30 already held: the anti-forgery check is the service's.
  - AD3o's MO1 failed because I gave a fixture engine an address it did not need. I reverted that before the red commit.
  - The scenario pytest: 8 failed.
- **Green** (`c64c5551a`):
  - the three Models tests: 32 of 32;
  - `keyboard/` and `scripts-off/admin-models.spec.ts`: 6 of 6, MO31 walking an add and an edit by keyboard alone;
  - the scenario pytest: 27 of 27.
- **Planted faults** (`plants-AD3p2.json`, `AD3p2-plants.log`): **17 of 17 red.** Each fault went into `models.ts`, `models.njk` or
  `csrf.ts`, and the named case ran:
  - MO20: the edit form drawn for a refused person;
  - MO21: an empty key sent;
  - MO22: the key kept for the next page;
  - MO23: a refused form drawn with what was typed;
  - MO24: a typed model name printed; *Add* offered after a failed check;
  - MO25: the key in a hidden field; the check's id in the address;
  - MO26: *Add* sent with a body;
  - MO27: the 502 page for a check past its time; a check the view does not hold sent on;
  - MO28: *Cancel* sent as a `POST`;
  - MO29: the check sent and the 403 drawn;
  - MO30: the anti-forgery check skipped;
  - MO31: *Check* needing a script, in the unit test and in a browser with scripts off;
  - MO8: *Add an engine* left out of the stops.
- **AD3p1's 18 plants, re-run on this branch:** 18 of 18 red. Four of them first reported a moved anchor, because the template now has
  three key fields and the post router changed. I re-anchored them, and all four went red (`AD3p1-plants-rerun.log`).
- **The checks** (`AD3p2-checks.log`):
  - pages: 1389 passed, 2 failed. The two are the known traversal probes;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - the brief's pytest list: 835 passed.

## Files touched

- `server/admin/models.ts`
- `server/views/adminModelsWords.ts`
- `tree-govuk/admin/models.njk`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-models-engines.test.ts` (new);
  - `adminModelsWorld.ts` (new);
  - `adminModelsConduit.ts`;
  - `admin-models.test.ts`: MO4's fixture check now accepts a catalogue entry's boolean `key`, which is "signs in by a key", not a key;
  - `keyboard/admin-models.spec.ts`;
  - `scripts-off/admin-models.spec.ts`.
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_models_scenario.py`
- `slices/AD1a_KEY_PATHS_TABLE.md`

## Shared lists added to

The `admin` row's ids (MO20 to MO31), and the key-paths table (rows 50 to 54).

## Built to (a), for the owner to confirm

1. **O-A7 (a)**, the owner's answer: the edit's and the check's bodies carry the key by the same path.
2. **Q2:** the check's answer is the `POST`'s own page, the check's id only in hidden fields.
3. **Q3:** the edit's key field is drawn always and sent only when filled.
4. **Narrower than React: nothing typed is drawn back after a refusal.** React keeps what was typed in its fields. Here a refused edit is
   drawn from the held values, and a refused new engine's form is empty but for the list's label. The reason: a key pasted into a label,
   address or model field would otherwise be drawn back. The cost is that the person types their changes again.
5. **The provider is chosen by link, then its own form**, not a select that redraws the form, so the add works with scripts off.
6. **"Checked and saved"** is said when the address moved, a model name is new, or a key was typed. React leaves the typed key out.

## Of the owner's kind

None new. The address an engine holds is shown on its page and pre-filled in the edit form, as React shows it. AD3o's catch-up recorded
that an address could carry a key, and the edit form now draws it back as a `value`. The Conduit refuses a key-shaped address
(`_no_key_shown`), so only an address held from before that rule could show one.

## Gaps, and what I could not check

- These paths are untested: an unreachable Conduit on the edit, the check, *Add* or *Cancel*; and a 5xx on the edit. Each has fixed
  words in the code, and AD3p1's MO12 proves the same pattern for the key.
- React's *Cancel the check* in the Being-checked table is not offered there. A check is cancelled from its result page only.
- The fixture's engine names keep AD3o's hyphens (`pr-alpha`), which the real schema refuses (`[a-z][a-z0-9_]*`). So the fixture's
  name check allows hyphens.
- No real Conduit or gateway was run.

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
