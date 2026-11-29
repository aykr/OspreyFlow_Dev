# GG3a, round 5: take main in, and only that (the conductor, 29 November 2026; rule 5, no round spent)

GG3a was verified, then met main in `spec/08_ACCEPTANCE_SCENARIOS.md` and `apps/pages/server/types/glassShared.d.ts`, because other parts merged first.

| # | Do | Done when |
| --- | --- | --- |
| 1 | **Merge main into your branch (`git merge main`), and only that.** Resolve the two conflicts by keeping both sides: main's scenario rows and type declarations, and yours. Change nothing else. | Your frozen checks are green on the merge. `git diff main...HEAD` shows only GG3a's own work, as at your verified tip. |
