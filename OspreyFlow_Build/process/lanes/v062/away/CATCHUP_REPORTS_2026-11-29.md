# Catch-up and self-review of the reports and alerts parts, 29 November 2026

A catch-up session on the server's build account, on the owner's word of 29 November 2026. It worked in the worktree
`~/away-cu-reports`.

**What it did:**
- brought each part level with main;
- ran each part's own tests and the five checks (citation, UI words, design, route coverage, test-file coverage);
- reviewed each part against its brief;
- fixed what it found, red first;
- added a section headed "Catch-up, 29 November 2026" to each part's away report.

It made no push, no merge into main, no rebase and no amend. Every test ran through `~/osprey-d246/d246_ns.sh` at nice
19.

## Bottom line

- **All 16 parts are level with main at `ac0fb1d5e`**, and every chain holds its parts.
- **Main has moved since the one fetch.** During the session, `origin/main` moved to `077daa809` (three merges: SE9i, CO3h
  and CO3k) through a fetch in this shared clone. As instructed, none of it was merged.
- **No part was left.** Three were checked out in finished, clean worktrees and were freed with `switch --detach`: RM1e
  in `~/away-alerts`, GR6b in `~/away-reports` and GR6a1 in `~/away-reports2`.
- **Every part's checks are green.** The one exception is the traversal-probe test in `foundation.test.ts`, which is
  also red on main at `ac0fb1d5e`. A whole pages-suite baseline on main gave three reds: that probe, `assetsTraversal` and
  `case-views` CS61.

**The finding that recurred.** In 11 parts, a refusal the scenario calls "the 404 page" or "the unknown path's page" was
checked only by its status or its words. Each is now compared with that page byte for byte, except for the session's
token and the nonce. For each one, a planted refusal under another title passed the old check and fails the new one.

**Five questions for the owner** sit at the top of their parts' sections: RM1d2, GR6b, GR4b, GR5a1 and GR5a2. None was
decided here.

## One line per part

Every tip in this table is level with `ac0fb1d5e`.

| Part | Tip | Findings fixed | Open, and the owner's |
| --- | --- | --- | --- |
| GR3b1 | `739d3f431` | none | the scan row and `GR3b1_MAKEFILE.diff` land with the row (the diff still applies) |
| GR3b2 | `9ccc116dd` | none | none |
| GR3c | `018e29d49` | 1. red in `make test` (42 failures in six other scenarios' whole-route-list pins, under the owner's R-O1 (a)): the pins narrowed, so GR3c is green alone and no longer needs the GR3c-and-GR3d train; 2. AM16's CSV refusal is now AM6's 404 byte for byte; 3. my own plant route `/reports/dashboards` tripped the old-path check, now `/dashboards` | none |
| RM1b | `80716fa36` | 1. AQ5 no longer names a refusal the route cannot give; 2. the queue's stand-in refuses `show` and `older_than_days`, which it silently ignored (rule 15) | RM1f must model both filters |
| RM1c | `c5bb1d04a` | none (one merge conflict resolved) | R-O5 (a) is ruled, so the merge hold is lifted; the address route's docstring gap is a backlog candidate |
| RM1d1 | `49c10c8b6` | AL23: refused writes held to the page byte for byte | none |
| RM1d2 | `329744286` | 1. AL33 faked the empty queue with a `fault`, now the route's own answer (a new reader and flow); 2. AL32 held byte for byte | **Owner:** the "Closed as True match…" banner shows on the *next* alert's page; recommend naming the closed alert |
| RM1e | `b9dd770a8` | AL38 held byte for byte (two merge conflicts resolved) | none |
| GR3d | `8f69bcbaf` | the two streams met here: `alert_queue_route.py` was written by both, and this part's module is now `figures_queue_route.py`; the golden Conduit keeps all three switches. Also: AK5 and AK6 were red once RM1c's alert page existed (one expected read each) | no end-to-end test of *See the trend* into the filtered figures (the link forms agree) |
| GR6b | `273243056` | 1. every count pin is now 52 (RM1c's and GR6b's rows); 2. a plant-words seam from the merge; 3. DF5 held byte for byte | **Owner:** run metering left out (recommend: as built); the line fix for the ten pin files still stands |
| GR4b | `8cc00d1bb` | TS23 held byte for byte. Its own removal of the route-list pins was taken over GR3c's narrowing | **Owner:** the failed-write sentence differs from the brief (recommend: the page's); `goldenConduit.ts` must be reconciled with RM1d1's when the streams meet |
| GR5a1 | `ad5f9e20a` | PK8 held byte for byte | **Owner:** "Suggested, not confirmed" is refused by a word gate, so the page uses "Suggested" and the shared sentence (recommend: as built); counts take the sum when the chains meet |
| GR5a2 | `93c3855ea` | PK29 held byte for byte | **Owner:** saved trend titles carry no marking, so every reader of the case with `run_analysis` sees them (a Conduit change and a decision) |
| GR5a3 | `2c7c38ff5` | none (brief case 12 holds by the page's structure, carried to GR5b) | none |
| GR5b | `f2a192d5b` | 1. PK55 gains the brief's other-case refusal and is held byte for byte; 2. PK54 shows that snapshots carry no control | none |
| GR6a1 | `6d11c1f78` | PB5 and PB6 held byte for byte | small follow-ups only (a shared item partial; a tab-order pin read from the page list) |

## For the line when the streams merge

1. **The order.** Take GR3c, then GR3d, as the chain stands.
   - GR3d already holds RM1c, and GR6b holds both streams.
   - The R-b chain (GR4b to GR6a1) has met neither RM1c nor GR6b.
2. **When R-b meets RM1c and GR6b:**
   - **The count pins** take the sum. That is 50, plus `alert-detail`, `reports-data-feeds` and `reports-packs`; GR6a1's
     report adds `reports-published`.
   - **The route checks** should take GR4b's form: no whole-list pin, Help keeps its route.
   - **`goldenConduit.ts`:** GR4b's and RM1d1's write-body keys and sequences must become one.
3. **Every new FUNCTIONS row still edits about ten files.** GR6b's and GR4b's reports both ask the conductor for a line
   fix.
