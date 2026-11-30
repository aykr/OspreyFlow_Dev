# Slice FRM1 · AD3 · The GOV.UK frame as one server-reviewed unit: 14 parts on `catchup/frame` (the owner's night rule, 29 November 2026)

The review session that did not build it made `catchup/frame` from `7a256e32` + `catchup/admin` (the morning's reviewed Admin unit) + `away/AD3f2` + `away/NY1`, and wrote `process/lanes/v062/away/FRM1_UNIT_REPORT.md` on that branch. **Read it whole.** Its report says it waits for nothing.

## Round 1: merge `catchup/frame`, then main

**Your first step: merge the local branch `catchup/frame` into your branch.** It is in the main checkout. Then merge main in, keeping both sides where main has moved (list and table rows, main's first). **Build nothing else.**

Every open finding and question in the report goes to the 0.7.1 backlog, under the owner's rule of 19:20 UTC, SI2's 401 drawn as the 502 page among them. Security and access findings are also named in 0.7.0's release notes as known issues.

**The one install risk the report names:** `tests/harness/test_page_addresses_caddy.py` needs a real Caddy through Docker, and GF1 changed `harness/render.py` and `cluster.py`. It is exempt from this Mac's no-local-stacks guard, so run it here and say what it gave. A red there is an install failure, and stops the merge.

**Stop only for** something that stops 0.7.0 installing, starting or upgrading, or a page not doing its job. List the rest for the backlog, in one block.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
