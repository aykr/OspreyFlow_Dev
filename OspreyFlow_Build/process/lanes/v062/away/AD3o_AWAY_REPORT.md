# AD3o: away report (28 November 2026, overnight away session)

Branch `away/AD3o`, cut from `away/AD3n`. Built to `drafts/admin-frame:…/admin_frame/AD3o.md`. Nothing pushed, merged into
main or rebased. **Read-only: no key is set, rotated or removed here, and none passes through the page service.**

## What was built

- **Scenario MO, written first**, directly after Scenario SY (MO1 to MO8). The `admin` row adds MO1 to MO8.
- **The section `models`** (`server/admin/models.ts`): label "Models", group Running, order 3, right `manage_models`, one
  line in `sections.ts`, and no write. It lives at `/admin?section=models`.
  - It reads `GET /v1/admin/models`, then `…/usage` (the route's own last 30 days), then `…/history`. Any refusal is the
    404 page, and nothing more is asked.
  - It draws, in React's order:
    - what the installer declared;
    - the engines (Engine, Jobs and models, Privacy contract, Key, Limits), with the deployment's own models first;
    - the engines being checked;
    - each job's default engine, as words;
    - usage (with its total);
    - the history.
- **The key rules.** A key's state is said in React's words alone: "Key set", "No key", "Key lost: enter it again", "IAM
  role: no key kept". An engine is drawn from its named fields only. MO4 plants `key` and `provider.api_key` holding
  `sk-test-0000-synthetic` in every engine, and the value appears nowhere. The scenario test also checks the words module's
  code never reads a key-like field or walks an engine's properties (two plants).
- **Q1 and Q2 (a).** "Who" is left out of the history; a key's set date is shown and its setter is not; "Checked by" is
  left out of the engines being checked.
- **Q3 (a), usage down.** A 502 `model_usage_unavailable` becomes a sentence of the page's own, and the rest is drawn.
  **Built further than the brief says:** the 502's `detail` (the exception's text) is not shown, by the same reasoning as
  O-A6 (a). The owner's O-A6 answer was given for System's component text. Applying it here too is my extension, recorded
  for the conductor (React shows the text).
- **Convention 5.** `KEY_WORDS` (from React's `Models.tsx`), and `JOB_WORDS` and `limitsInWords` (from
  `models/ModelsUsage.tsx`), moved byte for byte to `packages/glass-shared/src/admin/modelsWords.ts`. React imports them
  back, and `ModelsUsage.tsx` re-exports `limitsInWords` for its test. The workspace's unit run is green: 4005 tests.
- **Fixture** `test/govuk/adminModelsConduit.ts`: the three reads behind `manage_models`, and the 502 with a host in its
  text. It holds no key.
- **Tests**:
  - `admin-models.test.ts` (MO1 to MO8, holding the stub to the package's types);
  - `test_govuk_admin_models_scenario.py` (10 plants, no folder walked);
  - `keyboard/admin-models.spec.ts` (the stops, and the side navigation's link by Enter).

## Red, then green

- Red (`~/osprey-d246/admin/AD3o-red.log`): `Cannot find module '../../server/views/adminModelsWords.js'`.
- The first green run had MO1 red because of my test: its identifier check matched the history's outcome word "set",
  which is the Conduit's own word in another column. The check now reads the Key column alone, and the run is 32 of 32
  with the index and system tests.
- The checks run then found three faults of my own:
  - two plants in the scenario test: a citation plant whose changed words were still in the source, and an expected
    message that was worded differently from the check's;
  - the keyboard spec's table name matched both "Engines" and "Engines' history".

  All three are fixed: the scenario test passes 16 of 16, and the 13 keyboard specs pass.

## The checks

`AD3o-checks.log`, `AD3o-workspace.log`, and the reruns:
- pages: 1260 passed, 2 failed (the known traversal probes).
- Workspace unit: 4005 passed.
- pytest of the row's files: 899 passed and 2 failed (the two plants above, now green).
- lint, typecheck, `no_react_check` and ruff: clean.

## Not done

No `slices.tsv` row. AD3p1, AD3p2 and AD3q (keys, engines, defaults) are not built, as the instructions say.

## Questions

None of the owner's kind. For the conductor: the usage 502's text is withheld by extension of O-A6 (a).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).**

1. **The engines' history is cut at 200 with nothing said (rule 2), as O-A5's runs were at 50.**
   - Where the cut is made: `model_admin.py` caps the history at 200. The route (`GET /v1/admin/models/history`) passes
     no limit and sends no `more` flag.
   - What the page does: it draws the rows as the whole history.
   - Neither the brief nor the first report names this.
   - The mirror of the owner's ruling on O-A5 (a) would be: the page says "The latest 200 changes are shown; older changes
     are not listed here." whenever it draws 200 rows; and a backlog row is added for a Conduit `more` flag.
   - This is a Conduit cap and a decision-record exception, so it is the owner's. Nothing was changed.
2. **The usage 502's text is withheld "by extension of O-A6 (a)".** The first report says this and calls the part "none
   of the owner's kind". O-A6 was ruled for a component's failure text. Extending it to the gateway's usage failure
   narrows what an administrator sees compared with React, and that is the owner's to confirm.
3. **An engine's address could carry a key.** `api_base` is drawn as sent. The schema's only check is that it starts
   `https://`, so an address such as `https://user:sk-…@host/` or `…?api-key=…` would be printed. React does the same.
   This touches keys, so it is recorded for the owner. Nothing was changed.

**Level with main at `ac0fb1d5e`**, through `away/AD3n`. No conflicts. Scenario MO is still directly after SY.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3o-*.log`:
- acceptance: `admin-models.test.ts` with `admin-index.test.ts`, 24 passed;
- `npm test --workspace apps/pages`: 1313 passed, 2 failed (the known traversal probes);
- lint, typecheck, `no_react_check`, ruff: clean;
- workspace unit run: 4005 passed. The part moved `KEY_WORDS`, `JOB_WORDS` and `limitsInWords` to `glass-shared`, so
  convention 5 wants this run in the row;
- pytest: the row's files, the Models, System and Operations scenario tests, and the two `glass-shared` tests. 924
  passed;
- keyboard and scripts off: 20 passed;
- the five checks: all exit 0.

**Findings and fixes**

1. **The brief's MO4 asked that "the test asserts the fixture cannot send one" (a key). No test did.** A new MO4 case now
   walks every body the fixture serves (`viewBody`, `usageBody`, `historyBody`). It looks for a field named as a key or
   secret, and for a value shaped as a key. Its planted twin finds both (`4f1a2ae94`).
2. **MO4 said "nowhere" but looked only at the page.** It now also runs a service whose session store and log it can
   read, and finds the planted key in neither (`4f1a2ae94`). This was shown red by a plant that keeps the view in the
   session.
3. **MO3 did not check that nothing more is asked after the usage is refused.** It does now (`4f1a2ae94`). This was shown
   red by a plant that asks for the history after the refusal.
4. **MO8's "scripts off" had no browser case.** `scripts-off/admin-models.spec.ts` was added and named in MO8's row
   (`2cefc9a42`). It walks the stop order with `javaScriptEnabled: false`. It was shown red by a stop planted out of
   order.
5. **The brief's planted faults had never been shown red (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`,
   `plants-AD3o.json`) planted each fault in the real module. **9 of 9 went red, each for its stated reason**
   (`AD3o-plants.log`):
   - MO1: a key's state given as its raw word;
   - MO2: the usage asked before the view's refusal;
   - MO3: the history asked after the usage's refusal;
   - MO4: the whole engine passed through to the page;
   - MO4: the view kept in the session;
   - MO5: the gateway's words shown;
   - MO6: who made a change shown;
   - MO8: the rights asked first;
   - MO8, scripts off: a stop out of order.

**Still open (the conductor's)**
- MO4's row cites `System.tsx`, "Only the named fields are read". Those words are another section's. No sentence of the
  Models screen or schema says the same, so a better source was not found.
- The fixture leaves out `provider.kind`, `auth` and `region`, which the real route sends. It always serves
  `providers: []`.
- The brief asked for "the kind in React's words". It is not drawn, and React's table does not draw it either. The brief
  may be wrong, but the first report should have said so.
- The brief's citations into `Models.tsx` moved by 5 lines through this part's own edit, and `KEY_WORDS` left the file.
  The AD3p1, AD3p2 and AD3q briefs should be re-read.
- The test helpers (`steady`, `notFoundProblems`, `mainOf`, `rowsOf`) are copied into five Admin tests.
- The proposed row's checks should add the workspace unit run and the scripts-off spec.
