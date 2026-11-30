# Slice RULES1 · RM1 · The reports and rules bundle as one server-assembled unit, on `bundle/rules` (the owner's word, 30 November 2026)

A server session assembled `bundle/rules` on origin/main and tested it whole (`make -k ci`, `make test`, the page suite, the
keyboard suite, the goldens): REP1 (16 parts), then the thirteen kept rules and alerts parts. RM2b2, RM2b3 and RM2b4 are left out,
for 0.7.1 with the analytics fix. Its report is `process/lanes/v062/away/RULES_BUNDLE_REPORT.md` on that branch, "State: READY at
fdffc860f, level with origin/main dfd946fe4". **Read it whole.**

## Round 1 is the minimum (the owner, 30 November 2026)

**Merge `server-backup/bundle/rules` into your branch, then main, and run the row's checks. Fix only what stops them. Nothing
else.** Where main has moved, keep both sides (list and table rows, main's first).

The report names the server's only reds: two traversal probes in `test/server/foundation.test.ts` and `assetsTraversal.test.ts`,
recorded red on main there and touched by no file of this bundle. If they are red here too, say so and do not fix them in this round.

Every open finding and question goes to the 0.7.1 backlog, under the owner's rule of 29 November 19:20. Security and access findings
are also named in 0.7.0's release notes as known issues. `tests/test_core_stands_alone.py` refuses a committed Core file that names
the Build folder; the bundle's session fixed its four, and the row's checks run it.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## The bundle's scan rows (the conductor, 30 November 2026, about 11:15)

`process/lanes/v062/scan_rows/` is a protected path: a branch's change there is refused at the merge, and only the part's own file,
written by the conductor on main, is applied. **Remove the bundle's ten row files from your branch** (`scan_rows/GR3b1.tsv` to
`RM3a.tsv` and the rest it brought: `git rm` them, so the branch holds none of them, as main holds none). RULES1's one needed row,
for `tests/glass_trees/test_page_goldens.py`, is on main now in `scan_rows/RULES1.tsv`; the merge applies it. The other rows were
for tests that read named files and walk no folder, so the map needs none of them.
