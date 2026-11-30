# Rules, watches, connection strength, trends and the export (RUL1 and RUL2): the unit report, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It is third in the owner's merge order.

It did not build these parts. It made no push, no rebase and no change to main. It started and stopped no container but the
test wrapper's. Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19.

The unit merges on the owner's accept line, with no second review, so this report is meant to be enough to decide on.
Each part's own findings are in its away report, under "Catch-up, 29 November 2026".

## Bottom line

**What is in the branch.**
- All sixteen parts are in `catchup/rules`.
- The branch is level with origin/main at `28979a5de`, with `catchup/reports` merged first, then the six tips.
- Main has since moved to `7a256e323` (CO3m: model administration, ten files, none of this unit's). That was not merged,
  so every test below ran on one tree.

**What the review fixed.** Eleven fix commits, each shown red at its real call site first, are on the branch. One of them
fixes the same lookup in five parts.
- Four are security or access faults:
  - GR6a2: the override's fields were drawn for anyone.
  - RM2b4: `/rules` skipped the anti-forgery check for every multipart POST.
  - RM2b3: Approve and Reject failed open.
  - RM2b1: the page sent a dataset it had not offered.
- One was a gate already red on the merged tree (RM2a2's old path).
- One was a goldens drift (RM1f).

**What it cannot merge yet.** Three holds stop seven parts; the other nine are free to merge.

| Hold | Parts held | Why |
| --- | --- | --- |
| The analytics store's leak, fixed in the next release (the owner's rule for this review) | **RM2b2, RM2b3**, and **RM2b4** above them | Preview and Test count events by an event's end, and read the first-ever event (a first-seen) |
| An open security finding (RUL-Q2) | **GR6a2** | a pack alert item can show a raw node id, which the export now prints |
| An open behaviour fault (RUL-Q12) | **RM4a**, and **RM4b1** and **RM4b2** above it | saving the connection strength form silently switches influencers back on |

**Free to merge now:** RM2a1, RM2a2, RM6, RM2b1, RM3a, RM3b, RM1f, GR4d1 and GR4d2.

## The parts in order, and the split

The sixteen parts are two units. The split follows the chains, since every chain starts on RM2a1.

**RUL1, the rules (seven parts, one chain):** RM2a1, then RM2a2, RM6, RM2b1, RM2b2, RM2b3 and RM2b4. RM2b4 closes `alert-rules`.

**RUL2, everything built on RM2a1 beside it (nine parts, five chains):**
- RM3a, then RM3b. RM3b closes `alert-watches`.
- RM4a, then RM4b1, then RM4b2. RM4b2 closes `connection-strength`.
- RM1f, which closes `alerts-rules-watches`.
- GR4d1, then GR4d2. GR4d2 closes `reports-trends`.
- GR6a2, which closes `reports-published`.

**Order:** RUL1 merges before RUL2, because all of RUL2 holds RM2a1. With the holds, the order becomes:
1. RM2a1, RM2a2, RM6 and RM2b1;
2. RUL2's free parts (RM3a, RM3b, RM1f, GR4d1, GR4d2);
3. RM2b2 to RM2b4, after the analytics fix;
4. RM4a to RM4b2, after RUL-Q12's fix;
5. GR6a2, after RUL-Q2's part.

**A merge mechanics point (RUL-Q0).**
- The review's fixes are commits on `catchup/rules`, on top of the merged tips, not on each `away/<ID>`.
- Each fix names its part. Here is where each fix touches:

| Fix | Files |
| --- | --- |
| GR6a2 | `published.ts` |
| RM2b4 | `rules.ts`; `ruleDraft.ts` for the import |
| RM2b3 | `ruleLive.ts` |
| RM2b1 | `ruleDraft.ts` |
| RM2a2 | `ruleWords.ts` |
| RM3b | `watches.ts` |
| The address-word lookups | `heldRows.ts`, `ruleDraft.ts`, `strength.ts`, `watches.ts` |
| GR4d2 | `trends.ts` |
| RM4b1 | `strengthWords.ts` |
| RM1f | two `me-route` goldens |

- A partial merge therefore needs a branch cut at the right point, with the fixes for the free parts carried.

## Where each id the alert pages draw comes from (the owner's question, answered from the code)

### 1. The alert's own page, `/alerts?alert=…` (RM1c, the reports unit)

This is the only page that draws an alert's transactions with their ends: "When, From, To, Amount".

**Where the names come from** (`views/alertWords.ts:201-218`, `tree-govuk/alert.njk:50-57`):
- From and To are `name(t.source_id)` and `name(t.target_id)`. `name` looks each up in the `nodes` of the same answer,
  `GET /v1/investigations/{case}/alert-queue/{alert}`.
- An end not among those nodes is drawn as "someone", never as its id.
- The ids themselves (`source_id`, `target_id`, `event_id`, `edge_id`) reach the page server, and none is put in the page.

**What those nodes are, and how they are read** (`alert_queue.py:247-275`, `alerts.py:2066-2183`):
- They are the alert's referents and its own `Alert` node (`evidence_node_ids`).
- Each is read as the reader, through `graph.get_nodes` in `read_evidence_ids`.
- The whole alert is refused, with the same 404 as a missing one, unless every referent outside its citations, every link,
  and every cited transaction comes back. Transactions are read through `list_events` as the reader.

**Every alert that cites transactions names both ends of each one as referents.** It is a typology finding:
`rule_evaluation.py:374` and `aml_rules.py:128` set `node_ids` to all the events' `source_id` and `target_id`, and no other
kind of alert writes `event_ids` (`rule_evaluation.py:814` is the only writer). Also:
- KYC, sentence and analyst alerts cite no event.
- Under `strict`, a hotlist alert out of reach writes no row.

**So: could a reader be shown an end they cannot see? No, from the code.**
- Every end drawn by name has been read as the reader.
- An end the reader cannot read refuses the whole alert.

**One way an end can be drawn as "someone" (not confirmed by a test).**
- A repoint renames an alert's referents to a node's revision in SQL (`alerts.py:1349`). I did not find the analytics
  events' stored ends renamed with them.
- If they are not, the end is the same entity under its old id, so it is drawn as "someone", not leaked.
- The cited links follow the same pattern: a link's end not among the referents is "someone". Under ADR-109 Amendment 11,
  `get_edges` gives the reader no link with an end they cannot read.

### 2. A pack's alert item: Packs (GR5a1), Published (GR6a1) and the export (GR6a2, this unit)

These draw `alertEvidence` (`packages/glass-shared/src/reports/packText.ts:148-154`). Each link and each transaction is
drawn by the snapshot's `source_name` and `target_name`.

**Where the names come from** (`services/api/packs.py:459-478`):
- They are frozen when the item is added, from the adder's own read of the same explanation.
- For a transaction, every end is a referent, as in part 1.
- An end not among the explanation's nodes is stored under its **raw node id**:
  `names.get(e.source, e.source)` and `names.get(t.source_id, t.source_id)`.

**How a raw id reaches the page.**
- An analyst may raise an alert citing a link without naming its ends: `RaiseAlertInput`
  (`packages/schemas/domain.py:1832-1862`) asks nothing of the kind.
- That link's ends are then drawn by their node ids.
- The item rests on the handlings of the nodes, links and transactions the alert cites (`alert_item`), not on those ends.
- A later reader of the pack or the publication is checked against the item's marking. Nothing re-reads the ends.

**So: could a reader be shown an end they cannot see? Yes.**
- They can be shown the id of a node they may not read, which breaks rule 7. Its existence is revealed too, which breaks
  rule 3.
- The fault is the Conduit's code, and it was there before this unit. GR6a2 puts it in print.
- This is the open security finding behind **RUL-Q2**.

### 3. The other pages of this unit

None draws a transaction's end.
- The alert queue's rows (RM1f) draw the Conduit's summary, which names referents read as the reader.
- The rule Preview and Test (RM2b2, RM2b3) draw subjects by name, each read as the author. Their frequency words count by
  an event's end (the hold above).

## Parts that draw, count or group by an event's end, or read cross-filter, histogram or first-seen

**Held: RM2b2 and RM2b3.** Their words count events by an event's end.
- The Preview and Test words come from `rule_sentences._frequencies`, which calls the analytics port's `event_frequency`.
- That counts each event once for each end, `source_id IN (…) UNION ALL target_id IN (…)`, and finds each subject's
  first-ever event, a first-seen (`analytics_duckdb/adapter.py:763-810`).
- It is filtered on the event's own handling only, not on the other end's node.
- RM2b4 sits above them on the chain, so it waits with them.

**Not held.** No other part does any of these.
- GR4d1 and GR4d2 read `trends`, `trends/options`, `trends/preview` and `…/figures`, through `analytics.trend` and
  `alert_trend`. They group by event type or by a declared category, never by an end; RUL-Q15 has the one way in.
- No page in the unit calls cross-filter, histogram or first-seen itself.

## Tests (the unit, level with main, on the final tree)

| Run | Result |
| --- | --- |
| `npx vitest run --root apps/pages` (the page service's whole suite) | **1,662 of 1,665**. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal.test.ts`, and `case-views.test.ts` CS61, as the reports catch-up recorded at `ac0fb1d5e`. Before the fixes: 1,661 of 1,664, the same three. |
| `npm run test:keyboard:govuk --workspace apps/pages` (every `keyboard/` and `scripts-off/` spec) | **130/130**, before and after the fixes |
| `pytest ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/harness/test_pages_setting.py` | **2,708 passed, 24 skipped**, none failed. Before the fixes, the folder alone gave 2,165 passed and one failure: RM2a2's old path in `test_glass_shared_report_clients.py`. |
| `npm run typecheck` (the root project) | exit 0 |
| `npx eslint apps/pages` | exit 0 |
| `tools.doc_citations_check`, `ui_words_check`, `design_check`, `colour_drift_check`, `route_coverage_check`, `test_file_coverage_check` | each exit 0 |
| `python -m scripts.page_goldens --check` | every route as it answers now, after the `me-route` fix (red before it) |

Each fix also ran its own red, then its file green, before it was committed.

## The union of the parts' acceptance commands

From `OspreyFlow_Core`, through `d246_ns.sh`:

**The page tests:**
```
npx vitest run --root apps/pages test/govuk/rules.test.ts test/govuk/rule.test.ts test/govuk/held-rows.test.ts \
  test/govuk/rule-draft.test.ts test/govuk/rule-sentence.test.ts test/govuk/rule-live.test.ts test/govuk/rule-change.test.ts \
  test/govuk/watches.test.ts test/govuk/hotlists.test.ts test/govuk/connection-strength.test.ts \
  test/govuk/connection-strength-set.test.ts test/govuk/connection-strength-form.test.ts test/govuk/alert-queue.test.ts \
  test/govuk/alert-queue-filters.test.ts test/govuk/trends.test.ts test/govuk/trends-build.test.ts test/govuk/packs.test.ts \
  test/govuk/reports-figures-more.test.ts test/govuk/published.test.ts test/govuk/published-export.test.ts \
  test/server/foundation.test.ts
```

**The keyboard and scripts-off specs:**
```
npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/rules.spec.ts scripts-off/rules.spec.ts \
  keyboard/watches.spec.ts scripts-off/watches.spec.ts keyboard/connection-strength.spec.ts \
  scripts-off/connection-strength.spec.ts keyboard/alert-queue.spec.ts keyboard/trends.spec.ts keyboard/packs.spec.ts \
  keyboard/published.spec.ts scripts-off/published.spec.ts
```

**The Build-side tests:**
```
env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q \
  ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_rules_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_watches_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_strength_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_alert_queue_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_trends_scenario.py \
  ../OspreyFlow_Build/tests/glass_trees/test_govuk_published_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py \
  ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_glass_shared_report_clients.py \
  ../OspreyFlow_Build/tests/harness/test_pages_setting.py
```

**The goldens check:**
```
PYTHONPATH=../OspreyFlow_Build .venv/bin/python -m scripts.page_goldens --check
```

## The merges, and every conflict resolved

The order was: `catchup/reports` (one file, clean), then `away/RM2b4`, `away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2` and
`away/GR6a2`. Every conflict was in an append-only list or a count pin, and both sides were kept whole.

**`server/types/glassShared.d.ts` (RM2b4):**
- main's Ask & Chat declarations and GR5a1's pack alert declarations;
- each kept whole, with its own comment block.

**`page_goldens/__init__.py` (RM3b, RM4b2, GR4d2, GR6a2):**
- every route module was imported and listed once;
- the shared `ROUTES` line took the union:
  `rules_routes, rule_routes, held_routes, rule_draft_routes, rule_blanks_routes, rule_live_routes, rule_change_routes,
  watches_routes, hotlists_routes, strength_routes, trend_routes, export_routes`.

**`test_page_goldens.py`:** each part's section was kept whole, in merge order.

**`keyboard/rules.spec.ts` RUK1:** RM2b's two rule links come before RM3a's two watch links, in the page's order. The
keyboard run (130/130) confirms it.

**The count pins** (`test_functions_yaml.py`, `test_govuk_admin_people_scenario.py`, `test_govuk_alert_queue_scenario.py`,
`test_govuk_help_scenario.py`, `test_govuk_pack_trends_scenario.py`, `test_tree_parity.py` and `foundation.test.ts`):
- they took the sum: 54, plus `alert-watches` (RM3a), `connection-strength` (RM4a) and `reports-trends` (GR4d1), makes
  **57**;
- the lines that merged clean but said 55 were raised too.

**`test_tree_parity.py`'s routed rows**, in `FUNCTIONS.yaml`'s order:
`reports-trends-shown-together, reports-trends, reports-packs, reports-published, alerts-rules-watches, alert-rules,
alert-watches, connection-strength, help`.

**`test_pages_setting.py`'s GOV.UK route list:** each of `/rules`, `/watches`, `/connection-strength` and `/reports/trends`
is held once.

## Files shared with other streams

**Append-only lists and pins:**
- `apps/pages/FUNCTIONS.yaml`, `server/pageList.ts` and `tree-govuk/routes.yaml`;
- `spec/08_ACCEPTANCE_SCENARIOS.md`: RU after Scenario A, WH after the cross-cutting assertions, CN after MS, TB after AP,
  AQ12 to AQ20 in AQ, PB13 to PB25 after PB12;
- `tests/harness/test_pages_setting.py` and `test_tree_parity.py`;
- the count pins listed above.

**Shared test support:**
- `page_goldens/__init__.py` and `test_page_goldens.py`;
- `test/support/goldenConduit.ts` (RM2a1 changed it: `REQUEST_ORDER_ROUTES`);
- `server/types/glassShared.d.ts`.

**The reports unit's own files:**
- `page_goldens/alert_queue_route.py` and `case_list_route.py`, with `alertQueue.ts`, `alertQueueWords.ts` and
  `alert-queue.njk` (RM1f);
- `published.ts`, `publishedWords.ts`, `published.njk` and `keyboard/published.spec.ts` (GR6a2);
- `packs.test.ts`, `reports-figures-more.test.ts` and `keyboard/packs.spec.ts` (GR4d1);
- `packages/design/primitives.css`: GR6a2's print breaks, with no new colour.

**When the reports unit's GR3d and GR6b meet this unit** (neither is in its base), the count pins take
`reports-data-feeds` too, which makes **58**.

## Every open finding

### Kind 2, security or access, open

**RUL-Q2 (GR6a2, holds it):** a pack alert item can show a raw node id.
- `packs.py:468-476` stores an end the alert does not name under its raw node id.
- The item's marking does not rest on that end.
- So Packs, Published and the export can show a reader the id of a node they may not read.
- It is the Conduit's code: not this part's, and not fixed here.

### Kind 1, behaviour, open

**RM4a (holds RM4a, RM4b1 and RM4b2):** the switched-off influencers.
- They are not drawn, so the next Change sends the override without them. It replaces the whole override, so every
  earlier switch-off is turned back on.
- See RUL-Q12.
- Also, link types are drawn as stored, not by their ontology names.

**RM2b2:** a Preview the route refuses is the unknown path's page.
- This includes `limit_exceeded` (rule 2): the person is not told there is a limit, or the way out.
- A sentence is needed.

**RM6:**
- Any 409, including a drawn case's `drawn_not_loaded`, is said as "a composite case". A sentence is needed.
- The message after a decision is rebuilt from the address, so a link can show any count.

**RM3a:**
- Watching a pattern already watched gives the Conduit's 500, because `UNIQUE (pattern_id, owner_id)` is not caught. See
  RUL-Q11.
- Any 403 with a string `detail` is called an Editor's refusal.

**RM3b:** wrong words in three places:
- a fixed audience is told "whom you chose";
- a fixed-audience create is told "not changed";
- an identifier over 200 characters is told "Enter the identifier".

**RM2a2:**
- Changes is reached only from a rule's page.
- The download's file name is the page's own copy of the route's.
- `hasFiles` copies the route's checks.

**RM2b1:** a known `done` word in a link prints its message on any rule.

**RM2b4:**
- A refused change names the wrong right.
- The blanks forms are drawn without `keep_watches`.
- The file cap is counted in bytes on the page and in characters at the route.

**RM4b1:** the shipped default composition and rarity measure are not drawn (brief item 1).

**RM1f:**
- A day count out of range is blanked.
- A template comment is stale.

**GR4d2:**
- The enumeration select is not built: an alert trend's rule key must be typed, and a wrong one gives an empty trend.
- Filters past the ninth, and a value beside "No filter", are dropped without a word.
- A bad interval gets the measure's error message.

**GR6a2:**
- Any 403 with a string `detail` is called the level's refusal.
- The last print page breaks after it.
- The layout's header prints above the cover's marking.
- The 400 redraw draws the blocked labels from the request body (escaped).

### Kind 3, test gaps (for the backlog)

Each part's away report lists its own. In brief:

**Stand-ins that accept what the real store refuses (rule 15).** The real stores' reach is proven in their own suites, so
these leave no access rule unproven, but the goldens cannot show the page under those refusals.
- The rules stand-in has no reach and no deployment-wide rules (RM2a1, RM2b1).
- The watches, monitors and hotlists stand-ins have no reach (RM2a1, RM3a, RM3b).
- The held rows stand-ins (RM6):
  - classification only;
  - partial decisions;
  - a recipe stand-in that ignores the principal.
- The audit stand-ins let every alert or list entry through (RM2a2).
- The trends stand-in ignores filters, the measure and the interval (GR4d1, GR4d2).
- The monitor stand-in accepts a duplicate (RM3a).

**Plants that cannot fail, or fail for another reason:**
- the RM2b4 plant passed by its `except RuntimeError` before its check ran;
- RM4a's CN6;
- RM2a1's matcher-only plants;
- RM6's RU36, never red.

**Rule 13, actions with no keyboard case that follows them:**
- RM2a2: Download, Show its alerts, Back to the alert;
- RM6: Cancel and the Held rows link;
- RM2b2: Remove, the relationship, the frequency, the strength;
- RM2b3: Make live;
- RM2b4: Change and Import;
- RM3b: the audience change;
- RM4b1: Send it back;
- RM4b2: the case addition;
- GR4d1, GR4d2 and GR6a2 reach controls by `.focus()`, not Tab.

**Missing goldens:**
- GR4d2: a sum, a month, a filter and an alert trend's preview;
- GR6a2: an entity, an alert and a trend item, and `omit`;
- RM3a: a "never" schedule;
- RM2b3: a proposer who is not the asker.

**Other gaps:**
- No pytest case checks `me-route`'s drift (RM1f).
- RU55 has no events, so it could not go red for the end count (RM2b2).
- RM1f's cross-reader cases build a new app for each reader, so a shared-cache fault could never fire.

## Questions for the owner (recommendation first)

**RUL-Q0. How the unit merges, given the holds.**
- (a) **The conductor cuts a branch from `catchup/rules` holding the free parts and their fixes, and the rest follows as
  each hold clears.**
- (b) The whole unit waits until all three holds clear.
- (c) Merge it all now, and take the held parts' risks.

**RUL-Q1 (RM1f).** `alerts-rules-watches` is routed (counted complete), but still carries B12 and B20, which the queue
page does not prove.
- (a) **Move B12 and B20 to `alert-watches` now.**
- (b) Un-route the queue's row.

**RUL-Q2 (GR6a2, security).** The pack alert item that can show a raw node id.
- (a) **A Conduit security part: an end the item does not name is a word ("someone"), never its id, and the item rests on
  both ends of every link it draws. Red first at `alert_item`. GR6a2 merges after it.**
- (b) GR6a2 merges now, and the part is cut before the release.

**RUL-Q3 (RM2a1, RM4a).** Dataset ids are drawn as text: the rules inventory's Dataset column, and a strength trigger's
datasets. React does the same.
- (a) **Names, from a read that sends them (a small Conduit change).**
- (b) Accept them: an OspreyFlow dataset id is not a source-system identifier.

**RUL-Q4 (RM2a1).** The screening lists' lede says "read through its connector", in React's words.
- (a) **Accept it: a connector is not a Pipeline.**
- (b) Reword it.

**RUL-Q5 (RM6).** The raw source row is drawn, as React and the brief do.
- (a) **Accept it, as the brief does.**
- (b) Leave out any column that may hold a source-system key.

**RUL-Q6 (RM2b1).** Where the offer read is refused, the page still sends the posted dataset and team, and the route
refuses.
- (a) **Keep it, as RU47 asks.**
- (b) Stop at the page.

**RUL-Q7 (RM2b2).** The Preview reads the case's whole ontology, while Test is narrowed to the draft's dataset.
- (a) **Leave it, as React does.**
- (b) Narrow the Preview.

**RUL-Q8 (RM2b3).** A second Author saving a draft again, unchanged, becomes its proposer, and the first can then approve
their own content.
- (a) **A security part: the Conduit tracks who wrote the content.**
- (b) Accept it: two people acted.

**RUL-Q9 (RM2b3).** A `deploy_rules` holder who is not an administrator is drawn Approve on a deployment-wide change.
- (a) **Draw it only for an administrator.**
- (b) Leave it to the route.

**RUL-Q10 (RM2b4).** Show as BPMN is a GET that writes a ledger row and an audit row on every view.
- (a) **A POST form, as INDEX's rule says.**
- (b) Leave it, as React does.

**RUL-Q11 (RM3a).** Watching a pattern already watched.
- (a) **The Conduit answers 409, and the stand-in refuses it.**
- (b) The page leaves watched patterns out.
- (c) Both.

**RUL-Q12 (RM4a).** The switched-off influencers.
- (a) **The Conduit's legend sends their labels, and the page draws them checked.**
- (b) Draw their ids, as React does.
- (c) Carry them as hidden values: kept off, but not shown.

**RUL-Q13 (RM4b1).** "No version approved yet".
- (a) **For holders of the right, as built.**
- (b) For every reader.

**RUL-Q14 (RM4b2).** "Raw-sum parity" replaces React's composition name.
- (a) **Accept the words.**
- (b) Other words.

**RUL-Q15 (GR4d1).** A property named `source_id` or `target_id` would let a trend group by an event's end.
- (a) **The Conduit refuses those names in a trend.**
- (b) Leave it.

**RUL-Q16 (GR6a2).** Export PDF on a working pack (`/packs`) is in the brief, but not built, while `reports-published`
closes.
- (a) **A small part for it before the row counts complete.**
- (b) Close the row on Published alone.

**RUL-Q17 (RM2b2, RM2b3, rule 11).** The spec is silent on counting events whose other end the reader may not see.
`spec/04_VAULT_BACKEND.md` says only "an event the principal may not see adds nothing".
- (a) **An ADR or a spec line with the analytics fix: an event counts for a reader only if they may read both ends.**
- (b) Only the event's own handling counts.

## What the unit waits for before it can merge

1. **The reports unit**, merged first: every tip holds its parts. When GR3d and GR6b meet this unit, the count pins become
   58, and `goldenConduit.ts`'s two answer orders are reconciled.
2. **The owner's accept line, and RUL-Q0.**
3. **For RM2b2, RM2b3 and RM2b4:** the analytics store's fix in the next release, and RUL-Q17.
4. **For GR6a2:** RUL-Q2's security part, or the owner's (b).
5. **For RM4a, RM4b1 and RM4b2:** RUL-Q12's answer, and its fix, red first.
6. **For RM1f's row to count complete:** RUL-Q1.
7. **Main moves:** main is at `7a256e323` now. A merge of main into the branch needs the runs above again.
