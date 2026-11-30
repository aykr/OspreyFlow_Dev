# The reports stream (R-a): away build report (28 November 2026)

An away build session on the server's build account (the owner's D246, D295 and D297: every screen a GOV.UK page for
0.7.0), worktree `~/away-reports`.
- The five parts were built in order, each on its own branch cut from the one before, starting from `origin/main` at
  `fa7861f67`.
- Nothing was pushed or merged, and main was not touched.
- No Makefile, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md` was edited. The one Makefile change is a diff for
  the owner.
- All data is synthetic. Nothing names the client.
- Every test ran through `~/osprey-d246/d246_ns.sh` (nice 19, closed store ports). No container was started.

| Part | Branch, tip | What | Its report |
| --- | --- | --- | --- |
| GR3b1 | `away/GR3b1`, `f938b1dd8` | the page goldens: the report route run in process, the drift check, the golden Conduit, three worlds | `away/GR3b1_AWAY_REPORT.md` |
| GR3b2 | `away/GR3b2`, `08c413b6d` | every alert monitoring case and the keyboard spec on goldens; `fakeReportConduit.ts` deleted | `away/GR3b2_AWAY_REPORT.md` |
| GR3c | `away/GR3c`, `ba4bc1c40` | POLE, KYC, the CSV download as the person, the Reports places | `away/GR3c_AWAY_REPORT.md` (**read its addendum**) |
| GR3d | `away/GR3d`, `25bda4835` | the rule filter, the way back to an alert, the newest alerts; `reports-figures` closes | `away/GR3d_AWAY_REPORT.md` |
| GR6b | `away/GR6b`, this branch | Data feeds as a page; `reports-data-feeds` closes | `away/GR6b_AWAY_REPORT.md` |

Each branch's first commit copies its brief to `process/lanes/v062/slices/<ID>.md` with its proposed `slices.tsv` row.
`slices.tsv` itself was not edited.

## The owner's questions, as built

- **O1 (the Figures' route while the function is not done): built to (a).** It stops only the merge. GR3c empties the
  route and GR3d writes it back.
  - **Under (a), GR3c and GR3d must merge as one train.** On GR3c alone, five page scenario tests that pin the routed
    rows are red (GR3c's addendum).
  - Under (b), GR3c's three O1 edits are reverted and the five tests are untouched.
- **O6 (the goldens' Makefile wrapper): built to the recommendation.** The command is
  `python -m scripts.page_goldens --write`, and `away/GR3b1_MAKEFILE.diff` is for the owner to apply when GR3b1 merges.
- **O2, O3 and O4** touch none of these parts.
- **O5** touches GR3d only through its dependency on RM1c (below).
- **No security question was decided another way than the stricter one.** No access rule was added or loosened.
  - Every stand-in under a golden asks for the reader inside its own read, and has a plant showing what one identity would
    leak.
  - The places and the download link are presentation; each route asks its own right.
  - Where React offers tabs while rights are unknown, the page offers Figures alone.

## Merge order and dependencies (for the conductor)

1. GR3b1, then GR3b2. Apply `GR3b1_MAKEFILE.diff`, and add the scan-map rows `scan_rows/GR3b1.tsv` and `GR3b2.tsv` (the
   GR3b2 row replaces GR3b1's for the same file).
2. **GR3c with GR3d, as one train, and only after RM1c.** GR3d links each newest alert and its way back to RM1c's address,
   `/alerts?alert=<id>`, which no page serves yet. RM1c's own merge waits on O5.
3. GR6b after GR3d (it is stacked on it). Add the scan-map row `scan_rows/GR6b.tsv`. GR6b's brief needs only GR3c: cut
   from GR3c, its routed-rows pins read `/help` and `/reports/data-feeds` under O1 (a).

## Line findings, for the conductor's batch

1. **Ten files pin the count of FUNCTIONS rows, or which rows carry a route.** GR6b had to edit all ten to add one row
   (listed in GR6b's report). That breaks the INDEX's own rule ("never the whole route list or a count of pages").
   Proposed: a line fix that moves these pins into one check in the style of `test_route_pins.py`.
2. **The `alert-queue` golden route (GR3d) may collide with RM1b**, which is drafted to put the queue page on the queue
   route's goldens (`away/RM1b`, not merged). It should become one module.
3. **The hand-written report fixture had drifted.** It sent `as_of` as a timestamp and `pole` as null, and it sent the
   left-out fields empty, so the field census had never been tested on them (GR3b1 and GR3b2). The goldens show this; the
   fixture is gone.
4. **Two traversal probes fail on `origin/main` in the namespace runner.** They are `assetsTraversal.test.ts:102` and
   `foundation.test.ts:203`, red on every branch here and as GG5a found on main. One flaky failure was seen once each:
   `boards-write.test.ts` BD26 and `secretFiles.test.ts`. Each passed alone and on the rerun.
5. **A backlog finding** (GR6b, from the brief): `data_feeds_route` lists the feeds of `principal.datasets`, not the
   case's. Nothing leaks, but every case shows every feed the reader holds.
6. **What I did not run:** `make test` in full on any branch, and `tests/glass_trees/` in full on GR3b1 to GR3d (each ran
   its row's check list). I ran all of `tests/glass_trees/` only on GR6b: 1,790 passed. That run is how GR3c's red was
   found, so GR3b1, GR3b2 and GR3d should each get a full `make test` on the Mac before they merge.

## What the Mac's verifier should look at first, across the stream

1. **The golden machinery** (`tests/glass_trees/page_goldens/`): the fixed clock modules, the refused connections, the
   refusal to write a 500, and each route module's stand-ins asking for the reader.
2. **The golden Conduit** (`apps/pages/test/support/goldenConduit.ts`): exact matching, misses recorded and failing each
   case that leaves one, and the two labelled plants (`failing`, `next`).
3. **The `/reports` handler's three reads** (the report, the rights, the queue) and the CSV branch's one read, each as
   the person.
4. **The merge order** above: GR3c and GR3d together, after RM1c.
