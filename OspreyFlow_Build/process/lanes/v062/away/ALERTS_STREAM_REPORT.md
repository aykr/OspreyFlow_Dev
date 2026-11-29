# The alerts stream (RM1b, RM1c, RM1d1, RM1d2, RM1e): away session report, 28 November 2026

**Bottom line: all five parts are built, each on its own branch cut from the one before, each with its checks green through
`~/osprey-d246/d246_ns.sh`, and each with its own report.**

- **Every branch holds GR3b1's unmerged work.** On the owner's word (an exception for this stream, once), `away/RM1b` merged
  `away/GR3b1` (`c6e794589`). No other merge and no rebase was made.
- Nothing was pushed, and main was not touched.
- **RM1c to RM1e all wait for INDEX O5 to merge.** O5 is the owner's choice of when the address `/alerts/<id>` moves to the page
  service; it was built to its recommendation, (a).

This file replaces the earlier stopped-before-start version of the report.

## The branches, in merge order

| Branch | Report | What | Merge waits for |
| --- | --- | --- | --- |
| `away/RM1b` | `RM1b_AWAY_REPORT.md` | the queue page's 17 cases on the queue route's and the case list's goldens; `alertQueueConduit.ts` removed, its fault switches on the golden Conduit | GR3b1 |
| `away/RM1c` | `RM1c_AWAY_REPORT.md` | an alert's own page, `/alerts?alert=<id>` (a new FUNCTIONS row, `alert-detail`); `/alerts/<id>` answered with a `303`; the queue's rows linked; Scenario AL after Scenario B | RM1b, **O5** |
| `away/RM1d1` | `RM1d1_AWAY_REPORT.md` | Claim, Release, Give to (case, and the team's lead) | RM1c |
| `away/RM1d2` | `RM1d2_AWAY_REPORT.md` | close, propose, approve, send back, withdraw; the next alert after a close | RM1d1 |
| `away/RM1e` | `RM1e_AWAY_REPORT.md` | Suppress until…, for the team's lead | RM1d2 |

## The owner's questions

- **O5 (the address moves) stops RM1c's merge.** It was built to (a): accept the move.
  - Every later part carries it.
  - Under (b), the page would move to a holding path before merging; under (c), the stream would be held and merged as one train.
- **No other INDEX question touches these parts.**
- **Every brief's own questions were answered (a), as recommended.**
- **No security question arose**, and no access rule was added or loosened.

## Findings for the owner and the conductor

1. **The alert's address route does not answer what its docstring says** (RM1c).
   - `GET /v1/alerts/{id}` claims its explanation is "read as `explain_alert` reads it". It skips `_with_lead_tools` and
     `with_what_fired_it`, so it always says not suppressed, not the lead, with no hotlist entry.
   - The page reads the address for the case and the case route for the explanation, as React does.
   - The route itself is a backlog candidate.
2. **RM1a's fixture made up a refusal the queue route cannot give** (RM1b). There is no "level below Viewer", and Scenario AQ5's row
   still names it.
3. **Every new FUNCTIONS row edits 9 count pins in 7 files.** RM1c added one, and the Reports stream's GR6b adds others. Whichever
   merges second resolves the pins to the sum.
4. **The goldens grew new powers** (RM1d1), all additive to GR3b1's:
   - the golden Conduit matches a write by its JSON body;
   - it answers a repeated request in the order the route answered it;
   - one store serves a whole golden;
   - `goldenReaders()` gives every reader a bearer.

   A write's after-state can then come only from the route itself, never from a test. A FastAPI pitfall was found on the way: a
   dependency written as `lambda held=x: held` is handed a copy of `x` (see RM1d1's report).
5. **A true match on an alert that has an `Alert` node** confirms the node through a graph transaction. No golden world has one yet
   (RM1d2's report).
6. **For the conductor:**
   - scan row `scan_rows/RM1c.tsv`;
   - a Default twin line for `DEFAULT_TWINS_0.7.5.md` (RM1c's report);
   - spec/08 grows by about 50 lines from :642, so later anchors move;
   - GR3b2, in the Reports stream, also edits `test_page_goldens.py` and `goldenConduit.ts`, and both of these branches' edits there are
     additive.

## The red and green runs

Each part's report has its red run (the new acceptance test against the page as it stood before the part) and its green runs, with
their commands. In every pages suite run, the two traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`) were red. GR3b1's
and GG5a's reports measured them red on `origin/main` in this same namespace. They are not this stream's.

## What the Mac's verifier should look at first

1. **`OspreyFlow_Build/tests/glass_trees/page_goldens/alert_queue_route.py`'s stand-ins**, against the real queries:
   - `readable`, `_in_scope`, `QueueStore.list_queue` and `set_queue_triage`;
   - `Hotlists` (owner alone);
   - `Teams` and `People`.

   Every golden of the stream is only as strict as these are (rule 15).
2. **`apps/pages/server/alert.ts`.** It reads the address as the person before every write. Every refusal is one page. No Conduit
   sentence is passed through.
3. **`apps/pages/test/support/goldenConduit.ts`'s body key and sequence.**
