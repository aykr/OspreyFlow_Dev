# REP1 unit report: the Reports unit (16 parts, the reports and alerts streams), for the conductor (30 November 2026)

This is an away review session on the server's build account, on the owner's word of 30 November 2026. The session worked
alone; it did not build the parts.
- **The branch:** `catchup/reports-rv`, cut from origin/main and **level with origin/main `d0027a2a4`**.
- **What it holds:** `catchup/reports` (the 29 November catch-up's summary, `39efe279b`) and every part of the unit.
- **What it did not do:** push, rebase, or touch `main`.
- **How the tests ran:** every test through `~/osprey-d246/d246_ns.sh` at nice 19, with `REPO` set to this worktree.
- **The data:** synthetic only.

It reviewed fast, under the owner's rule of 29 November: a part is held only for something that stops the release installing,
starting or upgrading, or stops a part doing its job. **Nothing found holds a part.**

**In one line:** the two streams, which had never met, now meet on this branch. That merge made seven reds, all of them pins of one
stream's Reports places or of the function count, and all seven are fixed. Every test of the unit is green. The five page-service reds
left are not this unit's: three time out under load in files it does not touch, and two are red on main.

## 1. The parts, in order

`catchup/reports` held no merges: it is the earlier catch-up's summary commit alone. The parts are the 16 `away/<ID>` branches named
in that summary (`CATCHUP_REPORTS_2026-11-29.md`), and every tip is as the summary records it. Three tips hold them all; each part was
checked as an ancestor of this branch with `git merge-base --is-ancestor`.

| # | Part | Tip | Chain (tip that holds it) |
| --- | --- | --- | --- |
| 1 | GR3b1 | `739d3f431` | both |
| 2 | GR3b2 | `9ccc116dd` | both |
| 3 | GR3c | `018e29d49` | both |
| 4 | RM1b | `80716fa36` | alerts (RM1e) and GR6b |
| 5 | RM1c | `c5bb1d04a` | alerts (RM1e) and GR6b |
| 6 | RM1d1 | `49c10c8b6` | alerts (RM1e) |
| 7 | RM1d2 | `329744286` | alerts (RM1e) |
| 8 | RM1e | `b9dd770a8` | alerts (RM1e) |
| 9 | GR3d | `8f69bcbaf` | GR6b |
| 10 | GR6b | `273243056` | GR6b |
| 11 | GR4b | `8cc00d1bb` | R-b (GR6a1) |
| 12 | GR5a1 | `ad5f9e20a` | R-b (GR6a1) |
| 13 | GR5a2 | `93c3855ea` | R-b (GR6a1) |
| 14 | GR5a3 | `2c7c38ff5` | R-b (GR6a1) |
| 15 | GR5b | `f2a192d5b` | R-b (GR6a1) |
| 16 | GR6a1 | `6d11c1f78` | R-b (GR6a1) |

**A split, if the owner wants one (16 is over ten).** It can be made along the chains:
- **REP1a:** GR3b1 to GR3d and GR6b, with the alerts stream (parts 1 to 10). This is merged here as `away/GR6b` then `away/RM1e`.
- **REP1b:** the R-b chain, GR4b to GR6a1 (parts 11 to 16). This is merged here as `away/GR6a1`.

**REP1b needs REP1a first.** Every reconciliation in §3 sits in REP1b's merge.

**The rules unit holds both halves.** `catchup/rules` already holds RM1e and GR6a1, but not GR6b. Merging the whole unit at once is
simpler, and the fixes in §3 are made for that.

## 2. How the branch was made

1. `git fetch origin`. The branch was level with origin/main `d0027a2a4`, and was still level at the end.
2. `catchup/reports`, merged cleanly.
3. `away/GR6b` (`64a2aaa3c`). Seven conflicts, all over the function count:
   - main says 53 (GG2b and GG2f2), the branch says 52 (RM1c and GR6b); the sum is **55**;
   - the alert queue's route check takes GR6b's form;
   - the Help plant keeps main's `_replace_in_section`.
4. `away/RM1e` (`18637a322`). Two conflicts:
   - `page_goldens/__init__.py`: the union of the route modules;
   - `goldenConduit.ts`: RM1e's request-order answers.
5. `away/GR6a1` (`385af2fbc`). 18 conflicts:
   - **The count pins** take the sum, **57**.
   - **The route checks** in the boards, cases, document, alert queue, help and admin people scenarios take GR4b's form: no
     whole-list pin, and Help keeps its route. `test_tree_parity.py` pins the five routed rows that are real now:
     `reports-figures`, `reports-trends-shown-together`, `reports-packs`, `reports-data-feeds` and `help`.
   - **`goldenConduit.ts`** takes the reconciliation the rules unit already reviewed (`3953233e5` on `catchup/rules`): RM1d1's
     request order for `alert-work-route`, GR4b's per-file write count for every other route. Its reader list adds GR6b's
     `data-engineer`.
   - **`glassShared.d.ts`, `test_page_goldens.py` and `page_goldens/__init__.py`:** both sides kept whole.
   - **`shapes.py`:** GR4b's `Happen` kept.
   - **The Reports places** in `alert-monitoring.test.ts` and its keyboard spec: Published first, then Data feeds, in React's order.
   - **`reports-figures-more.test.ts`:** the placeholder list from R-b, with GR6b's real Data feeds page standing in place of its
     placeholder.
6. The fixes: `974c16530` and `c39e4d282`.

In the append-only shared lists (`pageList.ts`, `routes.yaml`, `FUNCTIONS.yaml`, spec/08, `glassShared.d.ts`), both sides were
kept whole. `FUNCTIONS.yaml`, `pageList.ts` and `routes.yaml` merged with no conflict.

## 3. The acceptance commands (the union of the parts' own tests), and what was run

The parts have no rows in `slices.tsv`, so these are the test files the parts wrote or changed. All are run from `OspreyFlow_Core`.

```
npm exec --workspace apps/pages -- vitest run test/govuk/alert-close.test.ts test/govuk/alert-monitoring.test.ts \
  test/govuk/alert-queue.test.ts test/govuk/alert-suppress.test.ts test/govuk/alert.test.ts test/govuk/alert-work.test.ts \
  test/govuk/data-feeds.test.ts test/govuk/packs-add.test.ts test/govuk/packs-items.test.ts test/govuk/packs-publish.test.ts \
  test/govuk/packs.test.ts test/govuk/pack-trends-order.test.ts test/govuk/pack-trends.test.ts test/govuk/published.test.ts \
  test/govuk/reports-figures-filter.test.ts test/govuk/reports-figures-more.test.ts test/server/foundation.test.ts
npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/ scripts-off/
.venv/bin/python -m pytest ../OspreyFlow_Build/tests/glass_trees -n 4 --dist loadgroup      # from OspreyFlow_Build: tests/glass_trees
.venv/bin/python -m pytest ../OspreyFlow_Build/tests/harness/test_pages_setting.py
.venv/bin/python -m scripts.page_goldens --check
npm run lint && npm run typecheck
make design-check ui-words-check route-coverage-check citation-check test-file-coverage-check   # from OspreyFlow_Build
```

| Run | Result |
| --- | --- |
| `tests/glass_trees` (whole folder) | **2,230 passed**, 24 skipped |
| Page service vitest (whole suite) | **1,729 of 1,734**. The 5 are not this unit's: see below |
| The six reports and saved-view files alone (`data-feeds`, `packs`, `reports-figures-more`, `case-views`, `saved-view`, `view-matrix`) | 125/125 |
| Playwright `keyboard/` and `scripts-off/` (every spec) | **187/187** |
| `test_pages_setting.py` | 555 passed |
| lint, typecheck, `scripts.page_goldens --check` | each exits 0, and every golden is what its route answers now |
| design, UI words, route coverage, citation, test-file coverage | each exits 0 |

**The five page-service reds that are not this unit's:**
- **Time-outs:** CS61 (`case-views`), GV3 (`saved-view`) and GV19 (`view-matrix`). Each hits the 5-second limit under this server's
  load, and passes when its file runs alone. The unit does not touch any of the three files.
- **The two traversal probes:** `foundation.test.ts` "the traversal probe is red against a route that joins the decoded path" and
  `assetsTraversal.test.ts` "the probe is red against a route that filters…".
  - Neither the probe tests nor `server/assets.ts` differ from main.
  - The 29 November catch-up recorded both red on main.
  - A probe that can no longer go red is a gate question for the line, not this unit's.

## 4. Fixed

1. **The merge conflicts** in §2, each resolved by keeping both sides. The function count is now the sum: 57 rows. That is 53 on main,
   plus `alert-detail`, `reports-data-feeds`, `reports-packs` and `reports-published`.
2. **`goldenConduit.ts`, the two answer orders made one file.** This takes the rules unit's reviewed form: RM1d1's request order for
   `alert-work-route`, GR4b's per-file write count elsewhere. The reader `data-engineer` is kept.
3. **Red once the streams met (`974c16530`):**
   - DF8 (Data feeds lacked the Published place);
   - PK15 (Packs lacked the Data feeds place);
   - AM17: `reports-figures-more.test.ts` registered `reports-data-feeds` twice, a `PageRegistrationError`, because Data feeds is
     now a real page of the list.
4. **Red once the streams met (`c39e4d282`):**
   - the tab orders of DK1 and DO1 (the shared `FEEDS_TAB_ORDER`);
   - PKK1 (`keyboard/packs.spec.ts`);
   - PBK1 (`keyboard/published.spec.ts`).

## 5. For the backlog

- **One rule for the golden Conduit's answer order.** Today it is two rules, chosen by route id (`REQUEST_ORDER_ROUTES`). The rules
  unit named this too.
- **Pins that cost every merge.** Every new FUNCTIONS row still edits about ten count pins. This merge edited seven files twice.
  GR6b's and GR4b's reports ask the conductor for the line fix: one constant read from the file.
- **Two registries.** `page_goldens/__init__.py` and `goldenConduit.ts` each hold a hand-kept list of routes; both conflicted here.
- **Stale docstrings.** `test_functions_yaml.py`'s module docstring lists the rows' history only to GR6b, and its "51 functions" test
  name is stale.
- **The traversal probes** (`foundation.test.ts`, `assetsTraversal.test.ts`) are red on main: a probe that cannot go red is not a
  gate (rule 15).
- **Time limits.** CS61, GV3 and GV19 hit vitest's 5 s limit under load. They want a longer limit, or a smaller world.
- **Carried from the parts' catch-ups, unchanged:**
  - RM1c: the address route's docstring;
  - GR3d: no end-to-end test of *See the trend* into the filtered figures;
  - GR6a1: a shared item partial, and a tab-order pin read from the page list;
  - RM1b: RM1f must model both of the queue's filters.

## 6. Access

- **GR5a2:** a case's saved trend titles and definitions carry no marking. Every reader of the case who holds `run_analysis` sees all
  of them, so a trend's title written from SECRET material would reach an OFFICIAL reader. The figures themselves are counted as the
  reader. The page draws what the Conduit sends; the fix is in the Conduit, and it is the owner's question (§7).

No other access finding. The unit's leak plants sit at their real call sites, and they are green after the merge:
- `report_route.seen_by` and `held_seen_by` (GR3b1);
- `alert_queue_route.readable` (RM1b);
- `packs.item_visible` (GR4b).

## 7. For the owner

No diff is left for him in this unit beyond GR3b1's, which is unchanged: `GR3b1_MAKEFILE.diff` and the scan row still land together,
and the diff still applies.

1. **RM1d2: the banner after a close.** After an alert is closed, the "Closed as True match…" banner shows on the *next* alert's page.
   - (a) Name the closed alert in the banner. **Recommended.**
   - (b) Keep it as built.
2. **GR6b: a run's metering.** Data feeds leaves out React's metering ("took 1.2 s, …").
   - (a) As built. **Recommended.**
   - (b) Add it: a one-function change.
3. **GR4b: the failed-write sentence.**
   - (a) The page's: "The order could not be changed just now…". **Recommended**: it never claims what the page cannot know.
   - (b) The brief's: "the order was not changed".
4. **GR5a1: "Suggested, not confirmed".** A word gate refuses this, so the page says "Suggested" and the shared sentence.
   - (a) As built. **Recommended.**
   - (b) A gate exception, so the page can use the brief's words.
5. **GR5a2: trend titles carry no marking** (the access line in §6).
   - (a) Give a trend its marking in the Conduit: a decision record and a Conduit change.
   - (b) Accept it, and record the gap in the decision log.

   Recommended: decide before trends hold words drawn from SECRET material.
6. **The split (§1).**
   - (a) Merge the whole unit as one train. **Recommended.**
   - (b) REP1a, then REP1b.

## 8. What the unit waits for

1. **The owner's accept line.** Nothing above holds a part.
2. **If main moves first:** this branch is level with `d0027a2a4`. Merging a newer main needs §3's runs again, and the count pins
   again if a FUNCTIONS row was added.
3. **Then the rules unit (`catchup/rules`) can merge** on top of this one. Its report says its count pins become 58 when GR3d and GR6b
   meet it. That is 57 here, plus its own row. `goldenConduit.ts` here is already the form its review made.
