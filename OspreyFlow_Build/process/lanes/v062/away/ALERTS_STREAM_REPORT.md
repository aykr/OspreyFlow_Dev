# The alerts stream (RM1b, RM1c, RM1d1, RM1d2, RM1e): away session report, 28 November 2026

**Bottom line: nothing was built. The stream cannot start on this branch, because every part stands on GR3b1, which
is not on main and is not in this branch's history.** No product code, no test, no container, no run. This report is
the only change on `away/RM1b`. No other branch was cut.

## Why the stream stopped before RM1b

- RM1b's brief is "After: GR3b1 (the machinery)". Its whole *What* is to move `alert-queue.test.ts` onto goldens that
  GR3b1's `scripts/page_goldens.py` writes from the real route, served by GR3b1's `goldenConduit.ts` and drift-checked by
  GR3b1's `tests/glass_trees/test_page_goldens.py`. None of the three exists on this tree (checked: all missing at
  `fa7861f67`).
- GR3b1 is in **another stream** (Reports, R-a). Its away session is building it now, in `~/away-reports` on
  `away/GR3b1`. At the time of reading, that branch held only its brief commit (`9061042bf`, 18:38 UTC).
- This session may not merge or rebase. The 28 November 12:10 ruling lets an away session build only on **its own
  stream's** unmerged work, and GR3b1 is not in this stream.
- RM1c, RM1d1, RM1d2 and RM1e each come after the one before. RM1c's acceptance test also reads goldens of
  `GET /v1/alerts/{id}` (a registered route `alert_at_address`), and INDEX item 6 makes goldens from the real route the
  fixture of every new page (the owner's (B) of 25 November). So the chain is blocked at its root, not only at RM1b.

### What was considered and turned down

| Option | Why not |
| --- | --- |
| Build the goldens machinery here too | It would duplicate GR3b1's files while that session writes them. Two versions of `page_goldens.py` and `goldenConduit.ts` would conflict at merge, and the line would have to choose between them. |
| Build RM1c to RM1e on hand-written fixtures in `alertQueueConduit.ts`'s style | It goes against the owner's 25 November (B), which a ruling holds over a brief. RM1b's own red case, `test_the_queue_page_reads_no_hand_written_rows`, exists to refuse exactly that shape. The work would all have to be redone. |
| Point `away/RM1b` at `away/GR3b1`'s tip | That amounts to a rebase onto a branch of another stream. The owner fixed this branch's base as origin/main. |

## What was checked (the citations, re-read against this tree at `fa7861f67`)

Every route path the five briefs cite is still on its stated line of `OspreyFlow_Core/services/api/app.py`:

| Cited | Found |
| --- | --- |
| `GET /v1/alerts/{alert_id}` :9139, `open_alert_at_address` | :9139, :9145 |
| `require_queue_rows` :15195 | :15195 |
| the queue :15236, `read_alert_queue` | :15236, :15242 |
| `alert-assignees` :15304 | :15304 |
| claim :15499, release :15522, disposition :15545 | :15499, :15522, :15545 |
| approve-close :15587, send-back :15624, assign :15659 | :15587, :15624, :15659 |
| suppress :15723, `alert-teams` :15770, canvas :15939 | :15723, :15770, :15939 |

The schema citations in `packages/schemas/domain.py` also hold: `CLOSING_REASONS` :1142, `AlertExplanation` :1716,
`lead` :1746, `AlertAtAddress` :1749, `AlertDispositionInput` :1770, `AlertAssignInput` :1795, `AlertAssignee` :1801
and `AlertSuppressInput` :1812.

The following are as the briefs say:

- `apps/pages/test/govuk/alert-queue.test.ts` has 17 cases.
- `alertQueueConduit.ts`, `server/alertQueue.ts`, `server/views/alertQueueWords.ts` and `server/plainName.ts` exist.
- In `spec/08_ACCEPTANCE_SCENARIOS.md`, Scenario B starts at :536, Cross-cutting assertions at :642 and Scenario AQ at
  :1016. RM1b's brief cites AQ's status paragraph at :1018, two lines into the section, which is consistent.

The rest was not checked: `AlertQueue.tsx`'s line numbers, and `alert_queue.py`'s refusal sentences at :421-435,
:726-748 and :772-786. A builder re-reads them at the start in any case.

## The owner's questions and this stream

- **O5** stops RM1c's **merge**, not its start. The brief recommends (a) if no GOV.UK deployment runs before 0.7.0's
  cut, and (c) otherwise. No choice was built, because nothing was built.
- No security question came up. No right, key or rule was widened.

## What the owner (or the conductor) needs to decide to restart this stream

1. **Either** GR3b1 merges to main, and then this stream is re-cut from main as briefed (RM1b first). This is the
   simplest route.
2. **Or** the owner's word lets this stream build on `away/GR3b1` once its report is in, as an exception to "own
   stream only". `away/RM1b` would then be re-cut from GR3b1's tip. RM1b's machinery would come in by GR3b1's merge,
   and RM1b would merge after it.

RM1b itself is small (S–M, two rounds), so the queue page is the right place to prove GR3b1's machinery on a second
route before RM1c adds the first new one.

## What the Mac's verifier should look at first

There is no product change to verify. Look at the branch's diff: this file should be its only change.
