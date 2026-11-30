# GG2f1b · skipped: GG3a is not on origin/main

Part 7 of the away build of 29 November 2026 was to be built **only if GG3a is on `origin/main` after `git fetch origin`**.

Checked at about 15:45 UTC, after `git fetch origin` (`origin/main` at `9e7f1cfc2`): **GG3a is not on `origin/main`.** There is no
`merge: slice GG3a` commit, and no search page in `OspreyFlow_Core/apps/pages/server/`. GG3a is a cut row in `slices.tsv`, and
`origin/main` holds only its process records: its frozen commands and its round 5 table. GG2f1b adds *Add to the case's graph* to
GG3a's search hits, so it waits for GG3a.

Nothing was built for it. Written on `away/GG3i`, the current branch when the condition was checked.
