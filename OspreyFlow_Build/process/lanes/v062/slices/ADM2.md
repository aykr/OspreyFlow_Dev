# Slice ADM2 · AD3 · Admin as one server-reviewed unit: ADM1, ADM2 and ADM3, 24 parts on `catchup/admin2` (the owner's night rule, 29 November 2026)

The review sessions that did not build it brought `catchup/admin` (ADM1, this morning) and `catchup/admin2` (ADM2 and ADM3, which hold `catchup/admin`) level with `7a256e32`. They wrote `process/lanes/v062/away/ADM2_UNIT_REPORT.md` and `ADM3_UNIT_REPORT.md` on that branch. **Read both whole.** The two units share one branch, which "cannot be split without reverting", so this is one row, one light seat and one proof. It waits for STU1, since AD3c is built on STU1's F1, and STU1 merges first.

## Round 1: merge `catchup/admin2`, then main

**Your first step: merge the local branch `catchup/admin2` into your branch.** It is in the main checkout. Then merge main in, keeping both sides where main has moved (list and table rows, main's first). **Build nothing else.**

Under the owner's rule of 29 November 19:20 UTC, every open finding and question in both reports, and in ADM1's parts' catch-up sections, becomes a backlog row for 0.7.1, and the unit merges. That includes this morning's ADM1 security findings: AD3e1's handling codes, AD3n's and AD3o's credentials drawn as sent, AD3l's schedule owner's name, and AD3m's and AD3n's form before the rights check. Security and access findings are also named in 0.7.0's release notes as known issues. The conductor writes those rows.

The reports name four pages-suite failures that are the server namespace's or its load's: the two traversal probes `assetsTraversal.test.ts` and `foundation.test.ts`, and the AQ1 and CS61 timeouts. If one of them is red on this Mac, show whether it is red on main too before treating it as this unit's.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job (a red proof, a page that does not work, data lost or corrupted). List everything else for the backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## It starts on STU1's green tip (the owner, 30 November 2026)

**Before your unit's own merge, merge `lane/slice-STU1` into your branch** (STU1's round 1, green at `5e93e4af`). The unit waited on
STU1 only for the merge order; it now does its round on a base that holds STU1. Round 1 is the minimum: merge, bring main in, run
the row's checks, fix only what stops them.
