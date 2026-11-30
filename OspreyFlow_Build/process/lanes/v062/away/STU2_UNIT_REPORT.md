# STU2 and STU3: the Studio's remaining GOV.UK pages, the unit report (29 November 2026)

This report is for the conductor, from an away review session on the server's build account, on the owner's word of 29 November
2026. The session worked alone in `~/away-rv-studio`, on branch `catchup/studio3`. Nothing was pushed, nothing was merged into main,
and no history was rewritten. **The unit merges on the owner's accept line with no second review, so everything needed to decide is
here.** Each part's away report now ends with a "Catch-up, 29 November 2026" section, which gives its findings one by one.

## The branch

- **Level with `origin/main` at `7a256e323`.** The branch is `origin/main` at `28979a5de`, then four merges, then `origin/main` again
  (`d3e8cae31`):
  - `catchup/studio` (it brought only `CATCHUP_STUDIO_2026-11-29.md`, because the first unit's ten parts arrive inside the two tips);
  - `away/IS5g1`, with no conflict. This is stream A's tip: IS5e2 to IS5g1, on `away/CK1` and `away/IS5e1` with their catch-up;
  - `away/IS5f3` (`e0f7b58d7`). This is stream B's tip: IS5b3 to IS5f3, on `away/IS5b2` with its catch-up.
- **Every part named is in.** `away/IS5f3` does not hold stream A, and `away/IS5g1` does not hold stream B. `away/IS5g2` (after
  IS5g1) is not one of the sixteen and was not merged.
- **The merge of `away/IS5f3` had three conflicts, each resolved the smallest way.**
  - `tests/glass_trees/test_route_pins.py` (`SCENARIO_TESTS`): both sides kept whole.
  - `apps/pages/test/support/fakeConduit.ts`, the imports: both sides kept whole.
  - `fakeConduit.ts`, the handlers: both sides kept whole, but for one block. Main's old `GET /v1/datasets/{id}/sources` block, on
    stream A's side, was dropped, because stream B's `answerSources` (IS5b1) replaces it, and keeping both would shadow it.
  - `apps/pages/test/govuk/studio-frame.test.ts` (SF, the tabs' links): Sources (IS5b1) and Runs (IS5d1) are both GOV.UK pages now,
    so the expectation holds both: `/studio/model`, `/studio/sources`, the workspace, `/studio/runs` and `/studio/releases`.
- **A fault that only the merge makes, fixed in `6cb3b0d03`.** Stream A's `publishConduit.ts` answered the pipeline draft read
  before stream B's Connect fake. So on the merged branch only, Connect's page tests were red: CN1, CN2, CN5, CN15 and CN23 to CN29.
  The publish fake now passes on a person it was not seeded for. **Whichever stream merges second must carry this change.**

## Where to split it, and the parts in order

Sixteen parts is too many for one accept line. **Split by stream, which is how the parts were built and is where the two tips
already are.**

| Unit | Parts, in order | Built on | This session's fix commits |
| --- | --- | --- | --- |
| **STU2** (9) | IS5e2, IS5e3, IS5d1, IS5d2, IS5d3a, IS5d4, IS5d3b, IS5d5, IS5g1 | `away/CK1` and `away/IS5e1` (the first unit) | `d902abb18` IS5e2; `5b51320a1` IS5d1; `a127b3f5c` IS5d3a; `4ca98f31d` IS5d3b; `6a42135bf` IS5g1 |
| **STU3** (7) | IS5b3, IS5b4, IS5c1, IS5c2, IS5f1, IS5f2, IS5f3 | `away/IS5b2` (the first unit), and **`away/GG3c` and `away/GG3e`**, which IS5b4 merged in | `6cb3b0d03` IS5f3 and the merge's fake; `f6c4d2bc0` IS5b3; `86ae4f90b` IS5c1; `852a6ca9a` IS5c2; `a23a6020d` IS5f1 |
| both | — | — | `666194a0d` (the id check, in both streams' modules and in two of the first unit's) |

This branch holds both units. If both are accepted, merge it whole. If only one is, the other stream's merge and fix commits come
out. The commits above are separate per part, so that is possible, but the conductor then also owns `6cb3b0d03`'s fake change and
`666194a0d`'s per-file hunks.

## What the unit waits for before it can merge

1. **The first unit** (`catchup/studio`: F1, GS0, GS3, GS2, GS1, IS2d, IS5b1, IS5b2, CK1, IS5e1), merged first. Both tips are built on
   it.
2. **STU3 only: GG3c and GG3e.** `away/IS5b4` merged `away/GG3e`, which is built on `away/GG3c`. **Neither is in main or in any
   catch-up branch** (`catchup/admin`, `catchup/graph`, `catchup/reports` and `catchup/studio` were each checked). So merging STU3
   merges both, unreviewed by any unit. They need their own review and accept line first, or the conductor must rule that STU3
   carries them. IS5f1's upload (round 2) and IS5b4's *Add files* link depend on GG3e's code.
3. **The owner's answers** to Q1 to Q4 below. **Q2 holds IS5b4.** **Q4 holds IS5f1's round 2** (`e456569e0`), which can be dropped
   alone.
4. **The analytics store's leak: no part is held.** None of the sixteen draws, counts or groups anything by an event's end, and none
   reads `POST /v1/analytics/cross-filter`, histogram or first-seen. This was checked over every part's added lines and by each
   review. The nearest thing is IS5g1's Test, which reads only `edges_by_type` counts and never `nodes` or `edges`.

## The tests, on the final tree

| Command | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1642 passed, 3 failed**, none of them this unit's (below) |
| `.venv/bin/pytest -c ../OspreyFlow_Build/pytest.ini ../OspreyFlow_Build/tests/glass_trees -q` | **2073 passed, 24 skipped** |
| `npm run test:keyboard:govuk --workspace apps/pages` (every GOV.UK `keyboard/` and `scripts-off/` walk) | **206 passed** |
| `npm run lint`; `npm run typecheck`; `node scripts/no_react_check.mjs`; `.venv/bin/ruff check .` | clean |
| `python -m tools.ui_words_check`, and `tests/test_ui_words_check.py` | exit 0; 8 passed |
| `python -m tools.design_check`; `tools.colour_drift_check` | exit 0 |
| `python -m tools.route_coverage_check`; `tools.doc_citations_check`; `tools.test_file_coverage_check` | exit 0 |

The tree was `666194a0d`, level with `origin/main` `7a256e323`, and was not touched while the run ran. **The three vitest failures:**
- CS61 (`case-views.test.ts`, main's own) failed while other sessions' runs loaded the machine. It **passes alone**, as the first
  unit's catch-up also found.
- `assetsTraversal.test.ts` "the probe is red against a route that filters by type and hash and nothing else", and
  `foundation.test.ts` "the traversal probe is red against a route that joins the decoded path", fail **the same way on a bare
  checkout of `origin/main` `7a256e323`**, run alone in the same wrapper. That checkout was a temporary worktree, removed afterwards.
  No part touches the asset route. These are main's own, or the wrapper's, and are **for the conductor**: they are probes of a
  deliberately weak route, red only when its leak shows, so a green there would be the alarm, and here they fail to show the leak.

The reports were written after the run. `doc_citations_check` was run again with them in: 3596 files scanned, every cited path exists.

Every command ran through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's `OspreyFlow_Core`, with
`REPO=/home/ospreyflow_build/away-rv-studio` (`/tmp/stu2_scripts/run_all.sh`, logs in `/tmp/stu2_logs/run3`). An earlier full run,
made before the fixes, was not a still-tree measurement: this session was editing while it ran, so it is not recorded as a result.
Its vitest step showed the merge-made Connect fault above, which is fixed.

**The union of the parts' acceptance commands** (each is covered by the run above):
- `npm test --workspace apps/pages`, which holds each part's own vitest files: `studio-publish`, `studio-schedule`, `studio-reopen`,
  `studio-runs`, `studio-runs-revert`, `studio-frame`, `studio-promotions`, `studio-removed-layers`, `studio-drawn-merge`,
  `studio-external`, `studio-verify`, `studio-source-governance`, `studio-source-register`, `studio-sources`, `screening-lists`,
  `screening-lists-manage`, `studio-connect`, `studio-profile`, `studio-deduplicate`, and `test/server/places.test.ts`;
- `npm run test:keyboard:govuk --workspace apps/pages`, which holds each part's `keyboard/` and `scripts-off/` walk:
  `studio-publish`, `studio-runs`, `studio-frame`, `studio-promotions`, `studio-drawn-merge`, `studio-external`, `studio-verify`,
  `studio-sources`, `screening-lists` and `studio-connect`;
- `.venv/bin/pytest -c ../OspreyFlow_Build/pytest.ini ../OspreyFlow_Build/tests/glass_trees`, which holds each part's scenario
  file:
  - `test_govuk_studio_publish_scenario`, `…_runs_…`, `…_promotions_…`, `…_drawn_merge_…`, `…_external_…`, `…_verify_…`,
    `…_sources_…` and `…_connect_…`;
  - `test_govuk_screening_lists_scenario`;
  - `test_route_pins` and `test_page_lists_merge`;
- `npm run lint`, `npm run typecheck`, `node scripts/no_react_check.mjs`, `ruff check .`;
- the Makefile's checks, as their recipes run them: `tools.ui_words_check` with `tests/test_ui_words_check.py`,
  `tools.design_check`, `tools.colour_drift_check`, `tools.route_coverage_check`, `tools.doc_citations_check` and
  `tools.test_file_coverage_check`.

## Files shared with other streams

Each part edits these lists as well as its own module, template, words file, fake and tests:
- `apps/pages/FUNCTIONS.yaml` (all sixteen);
- `OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` (all sixteen);
- `apps/pages/test/support/fakeConduit.ts` (12);
- `apps/pages/tree-govuk/routes.yaml` (7);
- `apps/pages/server/pageList.ts` (7);
- `OspreyFlow_Build/tests/glass_trees/test_route_pins.py` (7);
- `apps/pages/test/server/places.test.ts` (IS5d1 and IS5d3a; F1's file);
- `apps/pages/server/studio.ts` (IS5d1: the frame's `runsByPipeline`, shared with every Studio page);
- `tests/glass_trees/test_page_lists_merge.py` (IS5d1);
- through GG3e, `apps/pages/server/types/glassShared.d.ts`, where IS5b4's merge had a conflict.

**No part edits the Makefile, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`, nor did this session.** No part stages
`osprey.yaml` or `data/`.

## How it was reviewed

Each part was read against its brief (on `drafts/studio`), its away report, its own commits (merges and main excluded), the real
Conduit routes (`app.py`, `sources.py`, `studio_recipes.py`, `promotions.py`, `list_connector.py`) and the React screen. Eight
read-only reviewers each gave two parts a second, independent read, with no conclusion handed to them. **Every finding this report
calls fixed, or open and holding, was confirmed in the code by this session.** Findings marked *open* in a part's report and not
marked *checked* are the reviewer's reading, with file and line. Each is small, and none holds a part. Every fix was shown red first,
and a test added for an access rule that passed as built was shown red with the page's check planted out.

**Swept by this session across all sixteen patches, with nothing found:** `| safe`, a crown, the GOV.UK logotype or GDS
Transport, "recipe" in words on screen, a secret or token logged. **Checked by each review, with nothing found:** the anti-forgery
token forwarded to the Conduit, an open redirect, a count the route withheld drawn.

## Fixed in this session (each red first)

| Part | Kind | What | Commit |
| --- | --- | --- | --- |
| IS5f3 | 1 | A stored key transform the catalogue does not offer was dropped on an untouched save | `6cb3b0d03` |
| (merge) | 1 | Stream A's fake answered Connect's draft reads | `6cb3b0d03` |
| IS5e2 | 1 | The schedule form was drawn after the owned-externally 409 (the real draft read never says so) | `d902abb18` |
| IS5b3 | **2** | A governance save erased the per-row marking columns (`handling_columns`), so every row was later marked at the source's one classification | `f6c4d2bc0` |
| IS5f1 | 1 | A scratch build copy was committed | `a23a6020d` |
| IS5c2 | 1 | An import the route refused or failed was said as done | `852a6ca9a` |
| IS5c1 | **2** and 1 | The writes had no access case; *Stop reading* a made-up id said it was done | `86ae4f90b` |
| IS5d3a | **2** | A promotion's Details, and a decision forged on another dataset, had no access case | `a127b3f5c` |
| IS5d1 | **2** | The runs fake accepted any pipeline id; nothing held that no forged id is sent | `5b51320a1` |
| IS5d3b | **2** (two) | A reload or Back opened a second audited read grant; the sheet's link left the grant open | `4ca98f31d` |
| IS5g1 | 1 | The Test's `recipe_rule` and `deduplicate_changed` refusals were said as "try again" (502) | `6a42135bf` |
| all Studio pages | **2** (latent) | The id check passed `.` and `..`, which a URL resolves out of the pipeline's path (no route reachable today) | `666194a0d` |

## Open findings

**Holding a part:**
- **IS5b4, kind 2 (Q2).** The registration route never judges a source's marking, while the governance edit does. A forged hidden
  `classification` is stored as sent: above the person's clearance, above the deployment's highest marking, or a word the scheme
  does not know. This is in the Conduit, which React shares; a page-side check would narrow it, not close it.
- **IS5f1 round 2, kind 2 (with Q4).** Before the anti-forgery token is checked, the upload path renews the person's access token,
  and a bad id's 404 drains the body with no limit. `SameSite=Lax` stops a cross-site forger, and nothing reaches the Conduit.
  The fix is in GG3e's shared path.

**Kind 1, open (not holding; each is in its part's report):**
- IS5d3b: an Author without `review_promotions` gets no layers section; Merge drops, without a word, an item that now fails, and
  `left_out` is not drawn; a coded merge refusal leaves the grant open with no Cancel.
- IS5d4: the 16 kB form limit gives a large drawing a wordless 413; DW12's focus on each step's heading is not built.
- IS5b3: a nested `refresh_needs_a_key` refusal is said as a bare 422; an unchanged default marking still says "Saved".
- IS5b4: FastAPI's 422 lists are said on the check step; a failed connections read sends a connector registration as a file one.
- IS5f1: someone without `add_ingest_files` sees the form for a case not theirs, with 200 (no leak); a composite gets the form.
- IS5e2: "set … on the Runs tab" is still drawn over the schedule form; a post with no `kind` clears the schedule.
- IS5e3: a 201 the page cannot read is said as "Nothing was changed".
- IS5f3: "unchanged" is judged against a fresh read; key rows past 50 are dropped without a word.
- IS5c2: *Import rows* is not gated with its reason.
- IS5f2: the problem page's heading loses the label.
- IS5d1: a case not the person's is said as "loads into no dataset".
- IS5d2: an empty load id draws a command.

**Kind 3, for the backlog.** Each part's report lists them. They recur in a few patterns:
- a fake that looks drafts up by id alone, so "another unit's" equals "none": IS5e2, IS5e3, IS5g1, IS5d5, IS5b3. On every one of
  these pages the access control is the Conduit's, and the page reads only its reply, so none is left unproven on the page;
- fakes whose right refusal is `{detail: "Missing right: …"}`, not the real `{detail: {error: "right_required", right}}`;
- fakes that do not refuse what the real route refuses (rule 15): IS5d4's merge checks, IS5c2's weekday range, IS5b3's default
  above clearance, IS5b4's SQL patterns, IS5f1's upload order and caps;
- walks that choose a select with `selectOption`, or skip an action (rule 13): IS5f3's *Add key column*, IS5c2, IS5d3b's tick boxes;
- planted faults red by another path (rule 15): IS5e2's Continue, IS5e3 and IS5d3a's id-length plants, IS5d1's time zone;
- `test_functions_yaml.py`'s `KNOWN_WITHOUT_SCENARIO` still lists `studio-runs-drawn-merge` and
  `studio-runs-external-orchestration`, though IS5d4 and IS5d5 wrote their scenarios.

**Still open from the first unit** (not decided here): how a refused read answers. The Studio's pages show the frame and one
sentence; the tree's other GOV.UK pages show the 404 page (`CATCHUP_STUDIO_2026-11-29.md`).

## Questions for the owner

**Q1. IS5d5's two diffs, the job file (your O1 answered (a)).** Both were tried on this branch.
- **The route diff (`IS5d5_ROUTE.diff`)**, for `FUNCTIONS.yaml` and the scenario test:
  - **`git apply` takes only its FUNCTIONS hunk**: the second hunk's header is not valid, and it is dropped without a word.
  - **Applied whole by hand, it turns the part's own planted-fault test red**
    (`test_the_function_row_without_the_ids_or_with_a_route_is_caught`), because that test plants the very route the diff writes.
- **The parity line (`IS5d5_PARITY_LINE.diff`)** applies, and the parity checks pass with it. But:
  - its `agreed` is the literal `<date>`, which the check accepts;
  - its reason says "neither tree offers a job file", while the React tree still builds and downloads a per-pipeline Airflow job,
    which ADR-141 Amendment 2 point 3 removes.

The options:
- **(a) Recommended.** Agree the line with your date, and its reason corrected to say the React tree's download is still to be
  removed. Apply the route with the test's plant turned round (it should plant a wrong route). Add a backlog row to remove React's
  download. The row closes for 0.7.0, and the neutral file follows X3.
- **(b)** Apply neither. The row stays open, and the GOV.UK tree reads "partial" until X3 builds the neutral file.
- **(c)** The parity line only. The gap is recorded, but the row stays open, so nothing is gained.
- **(d)** An interim per-pipeline file. This needs an amendment to ADR-141 Amendment 2 point 3. Not recommended.

**Q2. Security: a source registered with a marking nobody judged (IS5b4, held).** The route `register_dataset_source` calls no
`marking_problems`, while the governance edit refuses a marking above your clearance or the deployment's highest marking. React's
form reaches the same route.
- **(a) Recommended.** A Conduit part adds the governance edit's check to registration, with its access test, before STU3 merges.
  IS5b4 waits for it.
- **(b)** IS5b4 merges with a page-side refusal of any marking the page does not offer, and the Conduit part follows. This narrows
  the hole for this page only.
- **(c)** Accept it as a gap that was already there, and record it. Not recommended.

**Q3. A governance save that replaces the whole handling (IS5b3; fixed on the page, still open in React and the route).** The
GOV.UK page now sends back every handling part it does not show. **React's form still erases the per-row marking columns** on every
save.
- **(a) Recommended.** The route merges the parts a save does not send (`_governed`), which closes it for every client, and React is
  checked with it.
- **(b)** React carries the stored parts, as the GOV.UK page now does.
- **(c)** Both.

**Q4. The upload through the page service (IS5f1 round 2; GG3e's question 3 condition, already with you).** Round 2 is built on your
(a). Two things now rest on that same answer: the condition GG3e says cannot be met as worded, and the token renewal and drain before
the anti-forgery check (above). Separately, the unsaved typing is lost on an upload, which is a parity line.
- **(a) Recommended.** Rule GG3e's replacement condition, and have GG3e's shared path check the token before it renews or drains.
  Round 2 then merges with it.
- **(b)** Drop round 2 (`e456569e0`) from STU3, and merge round 1 alone.

**Q5. Reopen for editing stops a live pipeline (IS5e3).** The Conduit supersedes the deployed version, and the new draft has no
schedule, so its runs by hand and on schedule stop, and its schedule and watch are lost. The page's banner now says so; the brief
assumed otherwise. Reopen is one button with no confirmation, as in React, and `spec/09` §6 is silent on this.
- **(a) Recommended.** Accept the banner, and add a confirmation step on both trees. Record the effect in `spec/09` §6 (rule 11).
- **(b)** The Conduit carries the schedule over to the new version.
- **(c)** Accept as built.

**Q6. `studio-runs` is closed while three parts of a run report are missing (IS5d2).** ADR-140 decision 16 gives each run report the
expert steps disclosed, *Open held rows*, and the schedules and watches. The GOV.UK report has none of them, and IS5d2 writes the
route that counts the row as done.
- **(a) Recommended.** A follow-up part adds them, and the route stays as written. Or hold the route until that part lands.
- **(b)** A part-of-function parity line for the three.
- **(c)** Accept as built.

**Q7. Parity lines the reports did not raise.**
- IS5d1: rows sorted by name, not in the registry's order.
- IS5c2: the list's id typed, not chosen; "Refresh by hand only" sends `{}`, not React's `{schedule: null}`.
- IS5f3: no Up, Down or Remove for the key's columns.

Options:
- **(a) Recommended.** Each follows React in a later part (the sort and `{schedule: null}` are one-line changes).
- **(b)** Each gets an exception line.

**Q8. Words and small rules.**
- **(i)** "You need Publish pipelines." names a right on the Deploy page (IS5e2). Is a right's own name exempt from "Publish is
  Deploy"? (a) Recommended: yes, a right is named as it is; (b) rename the right's words.
- **(ii)** Promotions show every reader the recorded counts, where the brief said a non-Author gets none (IS5d3a). (a) Recommended:
  accept the route's rule (the counts are the recorded ones, not live); (b) the page withholds them.
- **(iii)** A nameless entity is drawn as "{type} {last six of its id}" (IS5g1; React the same). (a) Recommended: accept; (b) the
  page drops the fragment.
- **(iv)** Registration's steps are GET forms, so the legal basis, originator and unit go into the address (IS5b4). (a) Recommended:
  POST the steps; (b) accept.
- **(v)** The revert command can name a synthetic demo pack (IS5d2, as React does). (a) Recommended: accept, since it is a pack's
  name, not a client or sector named in copy; (b) draw a neutral placeholder.
