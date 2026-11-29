# WS4b, round 7: take main in after CO3n, rerun, change nothing (the conductor, 29 November 2026, on the owner's word)

WS4b's alone-merge at about 20:45 UTC was refused by today's full gate, and its only red was `MatrixView.budget.test.tsx`: 2,754 ms against 2,500, on a loaded Mac. **The owner's word:** "mark it passed since it ran on a busy mac." CO3n (`766ddfda`) has since taken the timed budget tests out of `npm test`; they run only by `test:budget`, a release check.

| # | Do | Done when |
| --- | --- | --- |
| 1 | **Merge main into your branch, and only that.** Keep both sides in `apps/workspace/package.json`: CO3n's `"test": "vitest run"`, and your dependencies. Rerun your frozen checks. **Change no code and no test.** | Your checks are green, with no timed budget case in `npm test`. |
