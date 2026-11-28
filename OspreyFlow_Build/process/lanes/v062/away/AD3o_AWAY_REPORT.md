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
