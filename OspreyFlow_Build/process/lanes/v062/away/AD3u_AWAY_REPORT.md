# AD3u: away report (29 November 2026, away build session)

Branch `away/AD3u`, made from `away/AD3t` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3u.md`.
Nothing pushed, merged or rebased. Read-only; no Conduit change.

## What was built

- **Scenario GD, written first**, directly after Scenario MG (the brief's place). Its rows are GD1 to GD6. The `admin` row in
  `FUNCTIONS.yaml` carries GD1 to GD6 after MG32.
- **The section `grading-scheme`** (`server/admin/gradingScheme.ts`): label "Grading scheme", group Policies, order 1, right
  `administer_system` (the side navigation's offer), one line in `sections.ts`, and no write.
  - It reads `GET /v1/grading-scheme` and draws the scheme's name, then a table of Source, Intelligence and Handling, each with its
    grades **in the order sent**.
  - Then React's note on changing the scheme, and the command `ospreyflow grading change --to <scheme> --mapping <file> --dry-run` in a
    `code` element, as selectable text. **There is no Copy button** (question 2 (a)).
  - A failed read, or a body missing a part, is React's sentence and a 502, with no table. A refusal is the 404 page.
- **Question 1 (a), who may see it.** The route takes any signed-in person and no right, so the page draws what the Conduit serves to
  whoever reaches its address, and makes no rule of its own (ADR-152 decision 5). The side navigation lists it only to a holder of
  `administer_system`, as React's menu does. **This widens nothing**: the same person can already read `/v1/grading-scheme` through the
  forwarder. As the brief says, it is a finding, not a question of the owner's kind.
- **Convention 5.** `GRADING_COMMAND` and the parts (`GRADING_PARTS`) moved to `packages/glass-shared/src/admin/gradingWords.ts`. React's
  `GradingScheme.tsx` imports them back and re-exports `GRADING_COMMAND` for its own test. The stub declares both, and the page test holds
  the stub to the package's types.
- **Fixture** `test/govuk/adminGradingConduit.ts`: 401 with no bearer, and the scheme for any signed-in person. Its grades are out of
  alphabetical order on purpose, so that a sort would show.
- **Two earlier tests meet the new link**:
  - AD3c's AX2 now expects Grading scheme first in Policies, before the two coming sections;
  - AX14's keyboard order now has "a: Grading scheme" after "a: System".

  I ran every GOV.UK keyboard and scripts-off spec before this part (87 of 87 at AD3t) and after it (89 of 89). AX14 was the only one the
  new link moved.

## Red, then green

- **Red** (`36c060abb`), `AD3u-red.log`: the page test does not load (no words module). The scenario test: 16 failed.
- **Green** (`b5b45b35d`):
  - `admin-grading.test.ts` with `admin-index.test.ts`: 21 of 21;
  - the scenario test: 16 of 16;
  - all GOV.UK keyboard and scripts-off specs: 89 of 89.
  - Two faults in my own scenario test, found and fixed:
    - the copied file still read rows starting `| MG`;
    - one citation's words ran across a line break in `app.py`.
- **Planted faults** (`plants-AD3u.json`, `plants-AD3u-gd4.json`, `AD3u-plants.log`): **9 of 9 red:**
  - GD1: grades sorted;
  - GD2: a Copy button drawn;
  - GD3: the page refusing on its own rule; the link offered on another right;
  - GD4: the scheme asked before the session check (planted in `pages.ts`'s `signedIn`);
  - GD5: a table from a partial body;
  - GD6: a handler added; a stop added, with scripts on and off.
- **The checks** (`AD3u-checks.log`):
  - pages: 1437 passed, 3 failed. Two are the known traversal probes. The third is CS61 again, "Test timed out in 5000ms", while the
    workspace run shared the machine; it passed alone on AD3q and AD3r;
  - the workspace unit run: **4005 of 4005** (`AD3u-workspace.log`);
  - typecheck, lint, `no_react_check` and ruff: clean;
  - pytest: the brief's list, the Grading, Maps and Models scenario tests, and two `glass-shared` tests: 981 passed.

## Files touched

- `server/admin/gradingScheme.ts` (new)
- `server/views/adminGradingWords.ts` (new)
- `tree-govuk/admin/grading-scheme.njk` (new)
- `server/admin/sections.ts`
- `server/types/glassShared.d.ts`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-grading.test.ts` (new);
  - `adminGradingConduit.ts` (new);
  - `keyboard/admin-grading.spec.ts` (new);
  - `scripts-off/admin-grading.spec.ts` (new);
  - `admin-index.test.ts`;
  - `keyboard/admin-index.spec.ts`.
- `packages/glass-shared/src/admin/gradingWords.ts` (new) and `index.ts`
- `apps/workspace/src/admin/sections/GradingScheme.tsx`
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_grading_scenario.py` (new)

## Shared lists added to

- `sections.ts`;
- the `admin` row's ids (GD1 to GD6);
- `glass-shared`'s index.

## Built to (a), for the owner to confirm

1. **Q1:** the page adds no rule; the menu offers the section to a holder only.
2. **Q2:** no Copy button; the command is selectable text.

## Of the owner's kind

None.

## What I could not check

No real Conduit was run.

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
