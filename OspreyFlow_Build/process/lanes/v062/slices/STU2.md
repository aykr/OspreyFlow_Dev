# Slice STU2 · IS5 · The Studio's remaining GOV.UK pages as one unit: STU2 and STU3, sixteen parts on `catchup/studio3` (the owner's night rule, 29 November 2026)

**A server-reviewed unit.** The review session that did not build it brought both streams level with `7a256e32`, fixed twelve faults (each red first), and wrote `process/lanes/v062/away/STU2_UNIT_REPORT.md` on that branch. **Read it whole.**

- **STU2 (9):** IS5e2, IS5e3, IS5d1, IS5d2, IS5d3a, IS5d4, IS5d3b, IS5d5, IS5g1.
- **STU3 (7):** IS5b3, IS5b4, IS5c1, IS5c2, IS5f1, IS5f2, IS5f3.
- **STU3 also carries GG3c and GG3e,** which IS5b4 merged in. They are in no other unit. They come in with this one, on the conductor's ruling; the light seat's question covers them.
- **One row and one proof for the whole branch,** as the report says ("If both are accepted, merge it whole"). Splitting it would mean pulling interleaved fix commits apart by hand.

## Round 1: merge `catchup/studio3`, then main

**Your first step: merge the local branch `catchup/studio3` into your branch.** It is in the main checkout. Then merge main in. Keep both sides where main has moved: list and table rows, main's first. STU1 is merged before this unit, so its parts are already on main.

**Build nothing else.** Under the owner's rule of 19:20 UTC, every open finding and every question in the unit report (Q1 to Q6, and each part's open findings) is a backlog row for 0.7.1, and the unit merges. That includes Q2 (a source registered with a marking nobody judged), Q3 (React's governance save erases the per-row marking columns) and Q4 (the upload's token renewal before the anti-forgery check). The conductor writes those rows; do not fix them here.

## Acceptance and checks

**The union of the parts' acceptance** is the report's list, "The union of the parts' acceptance commands" (about :85-100):
- `npm test --workspace apps/pages` (each part's vitest files);
- `npm run test:keyboard:govuk --workspace apps/pages`;
- `pytest` over `tests/glass_trees`;
- lint, typecheck, `no_react_check`, `ruff`, and the Makefile's UI-words check.

The row's frozen acceptance is the pages suite. Its checks are the rest.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job (a red proof, a page that does not work, data lost or corrupted). List everything else in your report for the backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge. List the rest for the backlog in one block.

## It starts on STU1's green tip (the owner, 30 November 2026)

**Before your unit's own merge, merge `lane/slice-STU1` into your branch** (STU1's round 1, green at `5e93e4af`). The unit waited on
STU1 only for the merge order; it now does its round on a base that holds STU1. Round 1 is the minimum: merge, bring main in, run
the row's checks, fix only what stops them.
