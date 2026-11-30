# Slice DOC1b · GR1 · A case's history restored by form, and Verify's graph on the GOV.UK tree: GR1e2 and IS5g2 (the owner's word, 30 November 2026)

An away review session that did not build them reviewed them on `catchup/docs` and wrote `process/lanes/v062/away/DOC1_UNIT_REPORT.md`
there. **Read its DOC1b sections.** DOC1b is GR1e2 and IS5g2 alone: GG3j moves to 0.7.1 with the dossier route fix (the owner, 30
November 05:25), so `away/GG3j` and its glassShared.d.ts fix are not merged here unless a check needs that one fix.

## Round 1: merge `server-backup/away/GR1e2` and `server-backup/away/IS5g2`, then main

Merge both tips into your branch, GR1e2 first, then main. Both carry Core tests that read the Build folder
(`keyboard/registryCoverage.test.ts`, `live-graph.test.ts`): main's `live-graph.test.ts` (GRAPH1b's) is the one that landed; keep it.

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
