# Slice GRAPH1b · GG2 · The graph spine as one server-reviewed unit: GG2b to GG2g4 on `catchup/graph` (the owner, 29 November 2026)

The review session that did not build it brought the spine level with `7a256e32`, fixed what it found (each red first), and wrote `process/lanes/v062/away/GRAPH1_UNIT_REPORT.md` on that branch. **Read it whole.** It merges after WS4b (ADR-152 decision 9).

## Round 1: merge `catchup/graph`, then main, then one test-only change

1. **Merge the local branch `catchup/graph` into your branch.** It is in the main checkout. Then merge main in, keeping both sides where main has moved (list and table rows, main's first). WS4b is on main by then, so `test_no_sigma_page_merges_in_the_window.py` goes green, as the report's section 9 says. Re-run `npm ci` and the workspace's keyboard suite.
2. **Q-GRAPH1-4, the owner's (a), 29 November 21:12 UTC:** he confirms GG2g question 5 (a) as his. `communities.ts` and `graphology-communities-louvain` stay in glass-shared, which replaces file 013 item 3 (22 November) on this point only. **The test-only change:** the four manifest guards list `graphology-communities-louvain` at the range glass-shared's `package.json` declares, and `STAYS` in `tests/glass_trees/test_glass_shared_canvas_logic.py` (about :116-117) drops `canvas/communities.ts`. The worker and the assigner stay. Each guard must still turn red on its own planted fault (rule 15).
3. **Build nothing else.** Every other question (Q-GRAPH1-1, -2, -5 to -12) and every open finding goes to the 0.7.1 backlog, under the owner's rule of 19:20 UTC. Security and access findings are also named in 0.7.0's release notes as known issues. The conductor writes those rows.
   - **The parity line (Q-GRAPH1-3)** is the owner's to apply, after this unit lands. Nothing fails without it.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job. List the rest for the backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## GRAPH1b: why it replaces GRAPH1 (the conductor, 30 November 2026, about 02:40 UTC)

`apps/pages/test/govuk/live-graph.test.ts` reads the Build folder (line 38, `const BUILD = join(CORE, "..", "OspreyFlow_Build")`; its one use, line 356, reads the GG2e1 parity-line draft). `tests/test_core_stands_alone.py::test_nothing_committed_in_core_names_the_build_folder` refuses any committed Core file that names the Build folder, and FRM1 stopped on exactly this. **GRAPH1b's acceptance leaves `live-graph.test.ts` out**, so you may change it.

**One more change in round 1:** remove the case at line 356 and the `BUILD` constant. The parity line is the owner's to apply after this unit lands (RULINGS, 29 November 21:12), and the unit merges without it. Its draft is a process paper, not something the pages tests can read. Then run `tests/test_core_stands_alone.py` and say what it gave.
