# WS4b, round 6: the link-picking keyboard spec waits for the page (the owner's line, 29 November 2026; test only)

The pre-flight for the next train (WS4b, CO3c and IS4a, stacked on main at about 18:30 UTC) found one red:
- **The test:** CO3c's guard, `OspreyFlow_Core/apps/workspace/keyboard/firstKeyWaits.test.ts`, "finds no case that presses a key on a page it has not waited for".
- **What it flags:** your new spec `apps/workspace/keyboard/canvas-link-picking.spec.ts`. It presses a key before it has waited for the page.

The guard is right: that shape is what made main's keyboard job flaky. **This round is the one row below and nothing else. No workspace code.**

| # | Do | Done when |
| --- | --- | --- |
| 1 | **First, merge main into your branch** (CO3m, and CO3c's guard once CO3c is on main; if CO3c is not on main yet, run the guard from `lane/slice-CO3c`'s `firstKeyWaits.test.ts` against your spec). **Then make every case in `canvas-link-picking.spec.ts` wait for the page before its first key press,** in the form the guard accepts: an awaited assertion that fails on an empty page, as CO3c's guard defines it. Change no case's meaning, and prove no less than before. | The guard passes with your spec in the tree. The spec passes (`npm run test:keyboard --workspace apps/workspace -- canvas-link-picking`). Your frozen checks are green. |
