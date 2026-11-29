# The Cases stream's away report: GR1f1, GR1f2, GR1f3 (28 to 29 November 2026, D246 away build on the server)

Worktree `~/away-cases`. Three branches, each cut from the one before; the first was cut from `origin/main` at `ee0ab51af` (GR1d
merged). **Nothing was pushed, merged or rebased, and `main` is untouched.** Tests ran only through `~/osprey-d246/d246_ns.sh` at
nice 19. No container or stack was started, and neither the demo nor airbyte was touched. None of the owner's files was edited
(`OspreyFlow_Core/Makefile`, `ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`), so there is no diff for him. Nothing
under `osprey.yaml` or `data/` was staged. All data is synthetic.

## The three parts

| Part | Branch | State | Report |
| --- | --- | --- | --- |
| **GR1f1**: a case's settings and access as a GOV.UK page, `/cases?case=<id>&settings=1` | `away/GR1f1` | **built, checks green** | `GR1f1_AWAY_REPORT.md` |
| **GR1f2**: changing who can open a case | `away/GR1f2` | **stopped before any code** at its question 6 (the last Author grant), an owner's question (security) with no recorded answer | `GR1f2_AWAY_REPORT.md` |
| **GR1f3**: changing what a case reads, as a scripts-off form on the settings page | `away/GR1f3` (holds all three) | **built, checks green**, ahead of GR1f2 (its report's A) | `GR1f3_AWAY_REPORT.md` |

`away/GR1f3` is the branch to take for both built parts: it holds GR1f1, GR1f2's stop report and GR1f3. `away/GR1f1` alone holds
GR1f1 and its report, if the line wants to merge GR1f1 first.

## What waits for the owner

1. **GR1f2 Q6, the last Author grant (security).** My recommendation is (a), the React panel's rule. It offers no Remove and no
   lower level for the last Author grant the Author was sent; a hand post still goes to the route, which allows it. (c), a Conduit
   guard, would be an ADR-052 §4 amendment, and a security part of its own. On his "(a)", GR1f2 can be built from its brief, its
   forms added to the write pattern GR1f3 set up, and its CS rows taking the next free ids after CS85.
2. **Noted, built as ruled (GR1f1's A).** Following the brief's four reads, the settings page does not read the brief. So a reader
   without `investigate`, who gets the 404 page for the case's own page (CS7), can open the settings page at its address. They can
   never follow a link to it. It shows only what the Conduit sends them, and the case list already shows them the case's name,
   level, domains and datasets. If the owner wants CS7's gate on every page of a case, the change is to read the brief as a second
   read there.

## What changed on the way (for the conductor)

- **SE9h has merged.** GR1f1's question 8 (no audit row on the access and datasets reads) is moot: both reads are audited on this
  tree.
- **Scenario CS now runs to CS85:**
  - GR1f1 takes CS62 to CS73 and GR1f3 CS74 to CS85;
  - every row sits inside CS's section, after CS61;
  - the `cases-and-views` row of `FUNCTIONS.yaml` carries them, and its route stays empty.
- **Shared pins moved** (rule 5's append-only lists): the case's page's stops gain "Settings and access" after the boards link
  (`casesServer.ts`, GR1a's CS12, GR1d's `STOPS`, CK5's walk), and `withCases` gains a "sharer" reader. Any part merged since that
  pins the case's page's stops will conflict there.
- **`FROM_THE_DATASET` moved** to `packages/glass-shared` (GR1f1's question 5 (a)). `CaseDomains.tsx` and its two tests import it,
  and `apps/pages/server/types/glassShared.d.ts` declares it and `datasetLabel`.
- **The traversal probes.** `assetsTraversal.test.ts` and `foundation.test.ts` fail under the wrapper's own dot-named `TMPDIR`, as
  GR1a, GG4a and GG3b found, and pass with a plain one. The green runs set `TMPDIR` to a plain folder for the pages suite.
- **One timing note.** In one full run, GR1d's census case in `case-views.test.ts` hit vitest's 5 s default at 5,077 ms under
  load. It passed alone and in every later full run.
- **`graphify update .`** was not run: the build account has no `graphify` and the worktree no `graphify-out`.

## Where the evidence is (on the build account, outside the checkout)

- `~/cases-tmp/`:
  - the red and green logs of both built parts;
  - the two plant scripts and their logs: `plants_gr1f1.py` with 24 plants, `plants_gr1f3.py` with 23, every one red on the cases
    it names;
  - the edit scripts used.
- `~/osprey-d246/cases-env.log`: the worktree's environment build.
