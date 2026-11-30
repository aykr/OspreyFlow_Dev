# Slice GRAPH2 · GG2 · The graph's rest as one server-reviewed unit: I7a, GG2h2, GG2f3, GG3h and GG3i on `catchup/graph2` (the owner's night rule, 29 November 2026)

An away review session that did not build it made `catchup/graph2` on top of GRAPH1's `catchup/graph`, and wrote
`process/lanes/v062/away/GRAPH2_UNIT_REPORT.md` on that branch. **Read it whole.** GRAPH1b (the spine) and WS4b are on main, and the
owner answered Q-GRAPH1-4 (a) on 29 November at 21:12. SE9l, half of the report's GRAPH2a, merged alone on 29 November.

## Round 1: merge `catchup/graph2`, then main, then one change

**Your first step: merge the local branch `catchup/graph2` into your branch.** It is in the main checkout. Then merge main in,
keeping both sides where main has moved (list and table rows, main's first). Where GRAPH1b's round 1 changed a file the report also
changed (`live-graph.test.ts`, the glass-shared manifest guards), main's side is the one that landed: keep it.

**The one change:** `apps/pages/test/govuk/keyboard/registryCoverage.test.ts` (I7a) reads `OspreyFlow_Build/process/lanes/v062/slices.tsv`
(its line 32). Core may not read the Build folder. Move that cross-check into a Build-side pytest beside the pages tree's other
guards (`OspreyFlow_Build/tests/glass_trees/`), or drop it if the INDEX check already covers it; say which, and why.

**The report's two owner items are built to (a)** and run as built: fix 3's one modifier rule in `packages/design/primitives.css`
stays, and GG2h2's icons stay in the legend and the live region. They go to the owner in the morning for confirmation.

Every open finding and question in the report goes to the 0.7.1 backlog, under the owner's rule of 19:20 UTC. Security and access
findings are also named in 0.7.0's release notes as known issues.

**`tests/test_core_stands_alone.py` refuses any committed Core file that names `OspreyFlow_Build`** (FRM1 stopped on it six times,
30 November). Run it and say what it gave.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job. List the rest for the
backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
