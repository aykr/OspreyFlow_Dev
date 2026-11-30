# PL8c · skipped: PL8b is not on origin/main

Part 8 of the away build of 29 November 2026 was to be built **only if PL8b is on `origin/main` after `git fetch origin`**.

Checked at about 15:45 UTC, after `git fetch origin` (`origin/main` at `9e7f1cfc2`): **PL8b is not on `origin/main`.** There is no
`merge: slice PL8b` commit; `origin/main` holds only PL8b's brief, its row and its round 3 records. PL8c mounts PL8b's panel frame on
the live graph's side column (the owner's F1 (a) and F2 (a)), so it waits for PL8b.

Nothing was built for it. Written on `away/GG3i`, the current branch when the condition was checked.
