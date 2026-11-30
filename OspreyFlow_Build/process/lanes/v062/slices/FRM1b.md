# Slice FRM1b · AD3 · The GOV.UK frame as one server-reviewed unit: 14 parts on `catchup/frame` (the owner's night rule, 29 November 2026)

The review session that did not build it made `catchup/frame` from `7a256e32` + `catchup/admin` (the morning's reviewed Admin unit) + `away/AD3f2` + `away/NY1`, and wrote `process/lanes/v062/away/FRM1_UNIT_REPORT.md` on that branch. **Read it whole.** Its report says it waits for nothing.

## Round 1: merge `catchup/frame`, then main

**Your first step: merge the local branch `catchup/frame` into your branch.** It is in the main checkout. Then merge main in, keeping both sides where main has moved (list and table rows, main's first). **Build nothing else.**

Every open finding and question in the report goes to the 0.7.1 backlog, under the owner's rule of 19:20 UTC, SI2's 401 drawn as the 502 page among them. Security and access findings are also named in 0.7.0's release notes as known issues.

**The one install risk the report names:** `tests/harness/test_page_addresses_caddy.py` needs a real Caddy through Docker, and GF1 changed `harness/render.py` and `cluster.py`. It is exempt from this Mac's no-local-stacks guard, so run it here and say what it gave. A red there is an install failure, and stops the merge.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job. List the rest for the backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## FRM1b: why it replaces FRM1 (the conductor, 30 November 2026, about 02:40 UTC)

FRM1's checks were red six times on one scan: `tests/test_core_stands_alone.py::test_nothing_committed_in_core_names_the_build_folder`. `apps/pages/test/govuk/frame.test.ts` (line 21) and `marking-strip.test.ts` (line 15) name `OspreyFlow_Build` in their header comments, and they were frozen as FRM1's acceptance, so its builder could not change them. **FRM1b's acceptance is `frame-places.test.ts` alone.**

**Round 1 is therefore the merge, plus one change and nothing else:** reword those two comments so neither names the Build folder (say "the harness's `tests/harness/test_pages_setting.py`" and "the harness's half, `tests/glass_trees/test_govuk_status_bar_scenario.py`"). Run `tests/test_core_stands_alone.py` and say what it gave.
