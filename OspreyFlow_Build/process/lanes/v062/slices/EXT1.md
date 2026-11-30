# Slice EXT1 · GG4 · Explore, the pathfinder, board moves, Add from search, the panel frame and the graph over the map: EXT1 on `catchup/extras` (the owner's word, 30 November 2026)

An away review session that did not build it made `catchup/extras` and wrote `process/lanes/v062/away/EXT1_UNIT_REPORT.md` on that branch.
**Read it whole.** It carries `catchup/graph2` (GRAPH2) and `catchup/map` (MAP1); when they have merged, their commits are on main already. **Q-EXT1-1** (GG5f's acceptance row) does not hold this unit: its acceptance is this row's. GG5e1's sites route is for 0.7.1 (the owner, 30 November 05:25): the sites list says "not available".

## Round 1: merge `catchup/extras`, then main

**Your first step: merge `server-backup/catchup/extras` into your branch** (the server's backup remote, in the main checkout's repository). Then merge main in.

## Round 1 is the minimum (the owner, 30 November 2026)

Merge, bring main in, run the row's checks, and **fix only what stops them. Nothing else.** Where main has moved, keep both sides
(list and table rows, main's first); where main has a file the unit also changed, main's side is the one that landed: keep it.

Every open finding and question in the report goes to the 0.7.1 backlog, under the owner's rule of 29 November 19:20. Security and
access findings are also named in 0.7.0's release notes as known issues.

**`tests/test_core_stands_alone.py` refuses any committed Core file that names `OspreyFlow_Build`** (FRM1 stopped on it six times,
30 November). If the unit brings such a file (`apps/pages/test/govuk/keyboard/registryCoverage.test.ts` reads `slices.tsv`, as
GRAPH2's brief says), move what reads the Build folder into a Build-side pytest beside the pages tree's other guards
(`OspreyFlow_Build/tests/glass_trees/`), or drop it if another check covers it; say which. Run that test and say what it gave.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
