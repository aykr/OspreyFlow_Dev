# Slice MAP1 · GG5 · The case map as one server-reviewed unit: GG5b2, GG5d1, GG5e1 and GG5e2 on `catchup/map` (the owner's night rule, 29 November 2026)

An away review session that did not build it made `catchup/map` on top of GRAPH1's `catchup/graph`, and wrote
`process/lanes/v062/away/MAP1_UNIT_REPORT.md` on that branch. **Read it whole.** GRAPH1b (the spine), WS4b and GG5b1 are on main,
and the owner answered Q-GRAPH1-4 (a) on 29 November at 21:12. GG5c's commits come in with the tip as docs only; none of its
code ships and its diff is not applied. GG5d2 (the boundary) is not built and is for 0.7.1.

## Round 1: merge `catchup/map`, then main

**Your first step: merge the local branch `catchup/map` into your branch.** It is in the main checkout. Then merge main in, keeping
both sides where main has moved (list and table rows, main's first). Where GRAPH1b's or GG5b1's merge changed a file the report also
changed, main's side is the one that landed: keep it. **Build nothing else.**

**GG5e1's sites route diff is the owner's** and is not applied. The report says that without it the sites list says "not available"
and the upload, the points, the grid and the plan over the map all work. Say so, from a test, if that holds.

Every open finding and question in the report goes to the 0.7.1 backlog, under the owner's rule of 19:20 UTC. Security and access
findings are also named in 0.7.0's release notes as known issues.

**`tests/test_core_stands_alone.py` refuses any committed Core file that names `OspreyFlow_Build`** (FRM1 stopped on it six times,
30 November). Run it and say what it gave.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job. List the rest for the
backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## Round 3: the three findings, fixed (the conductor, 30 November 2026, about 09:50)

The line refuses an accept for a finding that names a security rule, at any round (the owner's word of 21 November). MAP1's light
seat found the same three at `c15e596f` and `21fa69c1` (backlog rows 81 to 83), so this round fixes them. **Change nothing else.**

1. **Row 81, `apps/pages/server/sitePlans.ts` about line 296:** a 422 `above_the_deployments_highest_marking` is told a marking
   refusal in words, not "Only a PNG or JPEG picture can be a site plan". Show it red first with the fixture sending that 422.
2. **Row 82, `apps/pages/test/govuk/sitesConduit.ts` about line 226:** the fixture's site read (`…/sites/{site}` and `…/image`)
   refuses a site marked above the reader's clearance with the same 404 as a missing site, as the real Conduit does
   (`services/api/sites.py` 98 to 103, ADR-010 Amendment 2). Add a test that a reader below a site's marking is not shown it.
3. **Row 83, `sitesConduit.ts` about line 210:** the fixture models the case's ceiling and answers 409 `above_the_ceiling`. Add
   a test that the page says that refusal in words.
