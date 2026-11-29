# Slice CO3n · CO3 · The workspace's timed budget tests leave the per-merge proof and run as a release check (the owner, 29 November 2026; test only)

**The owner's word:** "mark it passed since it ran on a busy mac and move to release ready." A red on a timed budget test, on a loaded Mac, is not a failure of the part being merged. The timed tests leave the per-merge proof, and run once, on a quiet machine, on the release commit (RL2 item 3c). **Merged first and alone.**

## What exists today

- `OspreyFlow_Core/apps/workspace/package.json:9` reads `"test": "vitest run && vitest run --config vitest.budget.config.ts"`.
- `"test:budget"` (:10) already runs the budget config alone: `vitest.budget.config.ts`, one file at a time, `include: [BUDGET_TESTS]` = `src/**/*.budget.test.{ts,tsx}`.
- **The timed files:** `src/matrix/MatrixView.budget.test.tsx` (2,500 ms first frame), `src/canvas/communityLinks.budget.test.ts` and `src/canvas/settledAnchor.budget.test.ts`.
- **Who runs `npm test`:** the Mac's gate (Core's `test-js`, `Makefile:36-37`), each part's checks, and GitHub's job (`ci.yml` about :1286).
- **The pin:** `src/testing/budgetRun.test.ts` asserts, among other things, that `npm test` starts the budget run ("an `npm test` that never starts it").

## The table (each row red first; rule 15)

| # | Do | Done when |
| --- | --- | --- |
| 1 | **The acceptance first, red:** `OspreyFlow_Core/apps/workspace/src/testing/budgetOutOfDefault.test.ts`. It reads `package.json` and asserts two things: the `test` script runs no budget config and no `*.budget.test.*` file; and `test:budget` runs `vitest.budget.config.ts`, which still includes every `*.budget.test.*` file under `src/`. | It is red on main, because `test` runs the budget config, and green after row 2. |
| 2 | **`package.json`'s `test` becomes `vitest run`.** `test:budget` is unchanged. | `npm test --workspace apps/workspace` runs no timed case. `npm run test:budget --workspace apps/workspace` runs all three. |
| 3 | **`budgetRun.test.ts`'s pin of "`npm test` starts it" becomes "`test:budget` is the one command that runs it".** Keep its other cases: a budget file left in the parallel run, a budget file in neither run, a parallel budget run, and a timed case written in an ordinary test file. They still hold. | `budgetRun.test.ts` is green. Its changed case is red when `test:budget` is removed or no longer runs the budget config. |

## Not in this part

- **The release check's wiring:** the owner's `ci-release` hook. It is a diff to `OspreyFlow_Build/Makefile` for the owner, prepared by the conductor, staged by file name.
- **GitHub's workflow:** `ci.yml` is the owner's.
- Any budget figure, and any other test.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a test that cannot be made to hold as above. List the rest for the backlog.
