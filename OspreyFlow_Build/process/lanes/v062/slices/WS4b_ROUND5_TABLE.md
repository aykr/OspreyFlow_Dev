# WS4b, round 5: a load red, rerun on a quiet Mac, change nothing (the conductor, 29 November 2026; the night rule)

The train of WS4b, CO3c and CO3g was refused at about 16:30 UTC. `apps/workspace/src/matrix/MatrixView.budget.test.tsx` took 4,967 ms and 10,854 ms against its 2,500 ms first-frame budget (`BUDGET_MS`, :17), in WS4b's and CO3c's checks on the merge result.
- **Why this is load, not the part:** the Mac's load was 72 on 12 cores at the time. No file WS4b, CO3c or CO3g changes is in the Matrix view. The test passed in every green proof today.

| # | Do | Done when |
| --- | --- | --- |
| 1 | **Rerun your frozen checks on your branch merged with main, and change nothing.** If the Matrix budget test is green on a quiet run, you are done. If it is red when the Mac is quiet (load under 4), stop and say so with its figures: that is a finding, not load. | Your checks are green, with the Matrix test's time in your report. |
