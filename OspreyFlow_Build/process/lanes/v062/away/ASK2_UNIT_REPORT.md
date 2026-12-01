# ASK2 unit report: the graph's questions (GG4h to GA1e), for the conductor (30 November 2026)

This is an away review on the server's build account, done by one session working alone on the owner's word of 30 November 2026. The
session did not build these parts. It reviewed fast, under the owner's rule of 29 November. Branch `catchup/ask` is cut from origin/main
and is **level with origin/main `d0027a2a4`**. Nothing was pushed and `main` is untouched. Every test ran through `~/osprey-d246/d246_ns.sh`
at nice 19, from this worktree's `OspreyFlow_Core`, with `REPO` set to the worktree. Synthetic data only.

**In one line:** the six parts merge cleanly onto main. With this review's two fixes (three merge conflicts and two documentation gates),
every test of the unit is green. Four page tests time out only under load. **Nothing holds a part.** Their dependencies (GG2g4, GR1a,
GR1d, WS4b) are all on main already. The two parity words are the owner's to apply whenever he wishes; the scripts-off cases run without them.

## 1. The parts, in order

The chain is linear and each part is cut from the one before. Each `away/<ID>` is an ancestor of `away/GA1e` (`git merge-base
--is-ancestor`), so one merge brought them all in. GA1b, GA1c and GA1d were already on main. GG4i4a and GG4i4b were skipped (they wait
for the 0.7.1 leak fix) and are not part of this unit. Each away report names its brief.

| # | Part | Tip | What it is |
| --- | --- | --- | --- |
| 1 | GG4h | `18982c9c1` | Who owns or controls an entity, and its due diligence, as a read-only GOV.UK page (a new `ownership` row) |
| 2 | GG4i1 | `f7ee6ab80` | The query builder as a GOV.UK page, scripts off; `patterns/store.ts` moved to glass-shared |
| 3 | GG4i2 | `a029f4d1f` | Metrics on the case's live graph page; `strength/words.ts` and `metrics/ranking` in glass-shared |
| 4 | GG4i3 | `08d1c7547` | Match strictness and its explanation on the live graph page; `resolution/explainView.ts` moved to glass-shared |
| 5 | GA1f | `d5b8a19d7` | *Ask to search* on the query builder page, scripts off (the id GG4i1b is not used) |
| 6 | GA1e | `2834fa176` | *Show all on graph* and *Save as a view* under an Ask & Chat answer |

There are six parts, so no split is needed. If the owner wants one anyway, the clean prefix is **GG4h** (no stream, its own page) against
the rest. GA1f needs GG4i1's page.

## 2. How the branch was made

- `git fetch origin`. The branch was already level with origin/main `d0027a2a4`. Then `git merge --no-ff away/GA1e` (`7433bf383`). The
  four conflicts were resolved and are recorded in the merge commit:
  - the FUNCTIONS.yaml row count in `test_govuk_alert_queue_scenario.py` and `test_govuk_pack_trends_scenario.py`: **54** (main's 53
    plus GG4h's Ownership row; the file has 54 rows);
  - `apps/pages/server/types/glassShared.d.ts`: both sides kept whole (main's `TYPOLOGY_LABELS`; the unit's Ownership and query builder
    declarations);
  - `apps/pages/test/govuk/add-by-list.test.ts`: main's two GW57 cases kept. They are the same cases, as main had already rewritten them for
    the 32 kB form reader.

## 3. Acceptance commands (the union), and the results

All of these run from `OspreyFlow_Core` inside `REPO=<worktree> bash ~/osprey-d246/d246_ns.sh …`:

| Command | Result |
| --- | --- |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1620 of 1621 passed in the first run (GW9) and 1617 of 1621 in the second (CS61, GV3, GV19, SP17); each failing file passes alone, see §4 |
| `npm test --workspace packages/glass-shared` | 599 of 599 |
| `npm test --workspace apps/workspace` | 4028 of 4028 |
| `npm run lint`, `npm run typecheck` | clean |
| `node scripts/no_react_check.mjs`, `node scripts/version_isolation_check.mjs` | PASS |
| `uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py` | 2242 passed, 24 skipped |
| `npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts` (keyboard and scripts-off included) | 288 passed |
| `npm run test:csp --workspace apps/pages -- live-graph.spec.ts --project chromium` | 1 passed |
| `uv run --frozen pytest … ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/test_product_tree_link_check.py` | 2 failed, then 13 passed after fix 2 |
| the parts' scenario tests (`test_govuk_{ownership,patterns,metrics,resolution,ask}_scenario.py`), with the two gates, after fix 2 | 262 passed |
| `uv run --frozen ruff check .` | clean |

## 4. Fixed

1. **The merge** (`7433bf383`): the four conflicts in §2.
2. **Two documentation gates were red on the unit** (`02be3800a`). Both pass on main, where `f981cbc99` fixed the same kind of thing for GRAPH1b:
   - `test_product_tree_link_check.py`: `spec/08` rows PQ23, MT4, MT5, MT20, MT21, RS20 and RS21 cited `OspreyFlow_Build/…` from an
     Apache-scoped document. The prefix is gone and the citations are now `spec/08_…` and `tests/scenarios/…`, as main's other rows are.
   - `test_doc_citations_check.py`: the old workspace paths of the three moved files (`patterns/store.ts`, `strength/words.ts`,
     `resolution/explainView.ts`) joined `tests/fixtures/citation_allowlist.txt` as history, with their reason. GA1e's report now names
     `apps/pages/scripts/build.mjs` by its whole path.

The load reds are not fixed and are not this unit's. GW9 (first run), then CS61, GV3, GV19 and SP17 (second run), each pass file by
file. GW9 is a race: its `closedAddress()` frees a port that a parallel worker's server can take. The others are timeouts at a load average
of about 16, as the parts' own reports record.

## 5. For the backlog

- GW9's `closedAddress()` (`test/govuk/live-graph.test.ts`, and the same helper in `search.test.ts` and `sign-in-events.test.ts`) frees an
  ephemeral port before use, so a parallel server can answer 200. The test should hold a port that refuses instead.
- CS61, GV3, GV19 and SP17 time out under load (5 s default). They need a longer per-test timeout, or less work per test.
- Nothing links to the query builder page yet (GG4i1, GA1f): it is reached only by its address. A link from the case's page, offered on
  `investigate`, is a small follow-up.
- GG4i1's moved `store.test.ts` gained the `removeElement` link case; the workspace's own patterns suite still lacks it.
- React findings reported and not changed (the briefs kept the workspace to the move):
  - `MetricsPanel.tsx` cuts to 20 without saying so and labels with a raw id, and shows nothing over 20,000 items (rule 2);
  - `ClusterExplainOverlay.tsx`'s `labelFor` falls back to the id (rule 7);
  - `nodeName`'s fallback shows part of an id, and the KYC `party_name` falls back to `party.id`;
  - the patterns panel never shows what a run found.
- A Conduit finding: `match()` always answers `edges=[]`, so a pattern's matched links are never sent (GG4i1).
- The search's `limited_reason` is not said on the query builder page; only `more` is (GG4i1).
- Gaps in what was tested:
  - only Chromium ran, not Firefox or WebKit;
  - there was no axe scan;
  - 401 was shown against the fixture only, since the real calls override `get_principal`;
  - the graph was a stand-in, not ArcadeDB, and the patterns store a stand-in that does not model ADR-099 Amendment 3's dataset reach;
  - the cap was set to 4 in process (GA1e);
  - the real 16-minute model wait was not run (GA1f);
  - GG4i3's one full snapshot per open page per change was not measured at scale.
- `graphify update .` was not run: `graphify` is not on this account's PATH.
- Wording: GG4h's report still speaks of 51 FUNCTIONS.yaml rows; the count is 54 after the merge.

## 6. Access

None found. Each read and write is gated as its route allows, and the routes refuse a hand-made post all the same (each part's own
access-control rows). GG4h's forged `&type=` changes only which of the reader's own permitted reads is asked. Nothing in this unit
widens who can see or change anything today.

## 7. For the owner

1. **The parity words for scripts off: `GG4i2_PARITY_EXCEPTIONS.diff` (the metrics panel) and `GG4i3_PARITY_EXCEPTIONS.diff` (the
   explanation).** Neither applies to main as it stands: both apply on top of GG2e1's own line (`GG2e1_PARITY_LINE.diff`), and that line
   is not in `apps/pages/PARITY_EXCEPTIONS.yaml` on main (checked with `git apply --check`). The options:
   - (a) apply GG2e1's line, then GG4i2's sentence, then GG4i3's, and change `test_the_parity_line_is_left_to_the_owner` (in
     `test_govuk_metrics_scenario.py` and GG4i3's scenario test) in the same commit, since it goes red once the line is in;
   - (b) leave them unapplied for now. The scripts-off cases run anyway, and each page says the ranking or explanation needs scripts.
   Neither holds the merge.
2. **A job's result has no read route (GG4i1 Q4 (b), GG4i2 Q5 (b)).** `spec/03` §3.3 names `GET /v1/jobs/{id}/events`, and no route serves
   it, so a pattern run at or above the limit is accepted and its answer is unreachable. The page never sends such a run. The options:
   - (a) a security part that builds the read;
   - (b) amend `spec/03` to say the route is not yet served (rule 11).
3. **The live Matrix covers the top of the live graph page with scripts on** (GG4i3's finding 1; GG2e2's, already on main). The shared
   `matrix-view` class is `position: absolute; inset: 0` (`packages/design/primitives.css`), so the heading and lede cannot be clicked,
   though the keyboard still reaches them. GG4i3 placed its section below the region to avoid it. The options:
   - (a) a small part that changes the shared stylesheet;
   - (b) leave it for the backlog.
   It does not hold this unit.
4. **Built to (a), for the owner to confirm:** each part's report lists its own under "Built to (a), for the owner to confirm". In brief:
   - GG4h: the find also needs `trace_ownership`, an address carries `&type=`, and a new `ownership` row is added;
   - GG4i1: a pinned part is named by a one-part run, the banner is held in the session, and a run too big for one form is not offered
     the add;
   - GG4i2: the section opens folded, and *Member of* is a column;
   - GG4i3: another reader's page resyncs on the marker;
   - GA1f: *Restore the previous pattern* is offered, and a proposal carries no saved pattern's id;
   - GA1e: the cap's third choice is the way back to the conversation, not a batch job.

## 8. What the unit waits for

Nothing. WS4b, GG2g4, GR1a and GR1d, which the parts named, are on origin/main. It merges on the owner's accept line. Items 1 to 3
above are his, and none of them holds a part.
