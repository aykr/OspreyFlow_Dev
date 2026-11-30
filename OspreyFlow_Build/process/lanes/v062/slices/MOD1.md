# Slice MOD1 · IS2 · A server-reviewed unit on `catchup/model` (the owner's night rule, 29 November 2026)

The review session that did not build it brought the stream level with `7a256e32` and wrote `process/lanes/v062/away/MOD1_UNIT_REPORT.md` on that branch. **Read it whole.** It waits for STU1, which is merged before it.

## Round 1: merge `catchup/model`, then main

**Your first step: merge the local branch `catchup/model` into your branch.** It is in the main checkout. Then merge main in, keeping both sides where main has moved (list and table rows, main's first). **Build nothing else.**

Under the owner's rule of 29 November 19:20 UTC, every open finding and question in the unit report becomes a backlog row for 0.7.1, and the unit merges; security and access findings are also named in 0.7.0's release notes as known issues. The conductor writes those rows. **Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job (a red proof, a page that does not work, data lost or corrupted). List everything else in your report for the backlog, in one block.

The row's acceptance is the unit's own page tests. Its Python acceptance files run in the merge's `make test`. Their live cases need the stores, which this Mac does not run, so CI's live-service job proves them.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## It starts on STU1's green tip (the owner, 30 November 2026)

**Before your unit's own merge, merge `lane/slice-STU1` into your branch** (STU1's round 1, green at `5e93e4af`). The unit waited on
STU1 only for the merge order; it now does its round on a base that holds STU1. Round 1 is the minimum: merge, bring main in, run
the row's checks, fix only what stops them.
