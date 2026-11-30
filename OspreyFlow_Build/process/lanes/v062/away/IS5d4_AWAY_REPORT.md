# IS5d4, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5d4`, cut from `away/IS5d3a` at its report (`276c6d171`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5d4.md`.
Nothing pushed, nothing merged into main. **It closes the `studio-runs-drawn-merge` row**: its route is `/studio/runs/drawn-merge`.
**A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session, in one pass rather than the brief's two rounds.

## What was built

### Scenario DW, first

Scenario DW is **directly after Scenario RP**, as INDEX.md places it. It has fourteen rows, written from React's `runs/drawnMerge.tsx`,
with the sheet's lists from `boards/PromoteSheet.tsx`. The row had no scenario. DW11 (anti-forgery) and DW13 (scripts off) are the
page's own duties.

The FUNCTIONS row names DW1 to DW14, and its route is the page's path. `test_govuk_studio_drawn_merge_scenario.py` (new) is RP's
re-pointed; it requires the route and is in `test_route_pins.py`'s `SCENARIO_TESTS`.

### The page: `/studio/runs/drawn-merge?case=…`

`server/drawnMerge.ts`, `server/views/drawnMergeWords.ts` and `tree-govuk/studio/drawn-merge.njk` are new.
- Module `studioDrawnMerge`: id `studio-runs-drawn-merge`, GET and POST, `trees: ["govuk"]`. Runs is the open place, and it names no
  place.
- **The Runs place links to it ("Merge this drawing into a dataset") only for a drawn dataset this reader may merge**, as React draws
  its panel only then. The Runs page asks `merge-targets` for a reader whose rights may hold `merge_datasets`, and draws the link on a
  200. A refusal draws nothing.

**The steps, each a form posted with its token:**
1. **The target**: React's heading and sentence, then the route's datasets as radios (legend "Merge into") and **Map and match**
   (`action=open`). With none, React's why-none and no further step. A dataset that is not drawn gets the route's `not_drawn` words.
2. **1. Map the models**: a table with a select per drawn type ("Leave out" and the target's types). There is a caption with the
   route's `why_not`, or React's "Left out: …", or React's "Each goes in as a new …" for a type mapped onto another. Each drawn
   property of a retyped type gets a select ("Not carried (it stays on the drawing)", the target type's properties, "(required)").
   **Read the matches again** (`action=map`) reads the sheet with the mapping chosen. With scripts off, that is how a select's change
   is read.
3. **2. Match**: a box per match the route offers, **never ticked for the person** (rule 5). Each is labelled
   "{drawn} looks like {loaded} ({type}): {why}, 87%" with the tag "Suggested: a person confirms it later". React's legend is used,
   and React's `more_matches` sentence.
4. **What goes**: a box per item, labelled as React's checklist. **The rights check:** an item the sheet says fails a check is a
   disabled box, with "Cannot go: {every failing check}" tied to it. The page also **leaves any such item out of every body it sends,
   even when one is posted** (DW5). The sheet's checks are listed "Passed" or "Not passed", with `recorded_as`.
5. **3. Dry run** (`action=dry-run`) posts `DrawnMergeInput` and draws React's `dryRunWords`, what is left out and what is not carried.
6. **4. Merge**, or **4. Send for review** under `second_person_reviews`, is a real button. It is disabled, with "Merge waits for the
   dry run.", until a dry run of **these** choices has run. It posts exactly `DrawnMergeInput`, then 303s with a banner:
   - "{status}: {n items}, load {id}.";
   - the dry run's `recorded_as`;
   - for any match, "Each match you chose is kept as a suggestion, for a person to confirm later; neither item is changed.".

   **Cancel** is a link back that sends nothing.

**The held dry run.** The session holds a digest of the dry run's body: target, items, matches and mapping, order-free. It is never
the form's word that one ran. A merge whose body digests otherwise is refused with "Run the dry run again: the choices have changed
since it ran." (409), and nothing is sent (DW10). The digest is dropped once the merge is sent.

**At each step the sheet is read again, as the person:** first as it stands, then under the mapping posted. What is drawn, and what
is sent, is therefore what the route offers now. Matches no longer offered are let go, as React's rematch does.

**Refusals:**
- no `merge_datasets`, or a dataset not theirs: one sentence ("Merging this drawing is not available to you: …");
- `not_a_target`: the route's words on step 1. This covers a forged target, or an administrator who is no Author of it;
- `not_a_mapping` and `not_a_type`: on the sheet, with the choices kept;
- `check_failed`, `not_a_match` and `merge_waiting`: their words on the sheet;
- `item_not_found`: "One of the items is no longer there to merge: Map and match again.";
- **a merge the Conduit did not answer** is never said to have changed nothing (it may have been written): "The merge could not be
  confirmed: it may have been sent. Analyst promotions show whether it was; do not merge again until they do.".

### The fake Conduit (`test/govuk/drawnMergeConduit.ts`, new)

It answers the four routes, hooked into `fakeConduit.ts`, in the real order:
1. `_MERGES`;
2. the dataset's gate;
3. the body (`extra="forbid"`, `item_ids` 1 to 5,000), or the sheet's `mapping` (`not_a_mapping`);
4. `not_drawn`;
5. `not_a_target` (the seed's targets are the reader's Author datasets alone);
6. the handler: `not_a_type`, then `merge_waiting`, then `not_a_match`, then `item_not_found`. **Every check is run again: a ticked
   item that fails one is refused, `check_failed` in the store's words.**

`recorded_as` is `promotions._recorded_as` word for word.

## Acceptance tests

- `apps/pages/test/govuk/studio-drawn-merge.test.ts` (new): DW1 to DW11 and DW14.
- `test/govuk/keyboard/studio-drawn-merge.spec.ts` (DW12) and `scripts-off/studio-drawn-merge.spec.ts` (DW13), through
  `test/govuk/studioDrawnMergeWalk.ts`. These are React's cases, by Tab, Space, Enter and the arrow keys:
  1. chosen, mapped and matched;
  2. a match ticked and the dry run made, with the merge waiting for it;
  3. merged as the dry run showed;
  4. a type mapped onto another, its properties placed;
  5. cancelled, with nothing sent.

### Red

Commit `4e25cb984` (`~/osprey-d246/studio3/IS5d4-red.log`):
- vitest: **11 failed, 1 passed** (DW11 passes on the base, because the anti-forgery check comes first);
- pytest: **7 failed, 43 passed**. The help scenario's route pin was red too, because the FUNCTIONS route was written before its
  `routes.yaml` line.

### Green

Commits `dc6868c75` (the page) and `a1b209da1`.
- `studio-drawn-merge.test.ts`: **12 passed**.
- The scenario and route-pin tests: **50 passed**.
- Walks: **10 passed**.

**The fix in `a1b209da1`:** the brief's tag "Suggested, not confirmed" broke the repository's copy rule
(`test_copy_says_no_client.py` and `test_pages_foundation.py` forbid "not confirmed" and "unconfirmed" in the Glass's copy, as words of
an unsettled setting). The tag is now "Suggested: a person confirms it later", and the unanswered merge's key is renamed. Both tests
are green again (55 passed with the scenario test).

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5d4`, logged at
`~/osprey-d246/studio3/IS5d4-plants.log`. **All 10 went red** (run before the tag's fix, which touches no plant's anchor but the
renamed key, renamed in the plant file too), and the tree was clean after:

| Plant | Red |
| --- | --- |
| a target of the page's own guess | DW1 |
| an empty radio list for no target | DW2 |
| the mapping not sent with the sheet's read | DW3 |
| a match ticked by default (rule 5) | DW4 |
| an item that fails a check sent | DW5 |
| Merge offered before a dry run | DW7 |
| the held dry run not compared | DW10 |
| Send for review not said | DW8 |
| an unanswered merge said as nothing changed | DW9 |
| Dry run not drawn | the walks (DW12, DW13) |

### Checks

`~/osprey-d246/studio3/IS5d4-checks.log`, before the copy fix:

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1478 passed, 1 failed**: AC9 in main's own `ask.test.ts`, under load. With the drawn-merge test it passes alone (39 passed). |
| lint, typecheck, `no_react_check` | clean |
| pytest | **973 passed, 2 failed**: the copy rule above. Fixed; those two files and the scenario test are **55 passed**. |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **134 passed** |
| `doc_citations_check`, `ui_words_check`, `route_coverage_check`, `test_file_coverage_check`, `design_check` | all exit 0 |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **The rights check on the merge (the brief's question 1 (a)):**
  - the targets are the route's;
  - each failing check is said beside its item, and the item is not offered;
  - it is left out of every body, forged or not (DW5's plant);
  - the route re-runs every check, as the fake does.

  The page adds no rights rule of its own (rule 3).
- **Access control (rule 4):** every read and write.
  - Targets, sheet, dry run and merge without `merge_datasets`, refused.
  - A dataset not theirs.
  - A forged target and an administrator, refused in the route's words.
  - Nothing written in any of them.
- **Rule 5:** no match is ticked by the page, and the banner says each is a suggestion to confirm.
- **Rule 2:** `more_matches` is said, never cut.
- **Citations re-read.** The brief's lines have moved:
  - `_MERGES` is `app.py:11573`;
  - `merge-targets` is :11585-11592, not :11540-11547;
  - `merge-sheet` is :11609-11632, not :11564-11587, and `not_a_mapping` is at :11605;
  - the dry run is :11635-11652, not :11590-11607;
  - the merge is :11655-11681, not :11610-11637;
  - `drawn_merge.py`'s "Rule 5: proposed, never confirmed by the merge" is :779, not :777-778.

  React's `drawnMerge.tsx` lines (:246, :253, :307, :386, :414, :450, :453) are where the brief says.
- **No folder walk, no fixed port, and DW in its place.**

## What was not done

- A removed case's layer (IS5d3b).
- Confirming a merged match (GG3d2).
- Any Conduit change.
- React's focus moves (`drawn-merge-focus.spec.ts`: focus kept on a changed select, the heading focused when the merge is sent). These
  are a script's behaviours. On the page each step is a new page, and each heading is in view; DW12 checks the headings.
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. The brief's question 1 is built as (a).

**The brief's question 2 (a) says the dry run is held "in `staging.ts`, under the session". It is held under the session, but as a
digest, not in `staging.ts`. This is for the morning; it is not the owner's kind.**
- `staging.ts` is GS3's store for a release folder. Its record type is a folder's files and check, not a merge's choices.
- The reason (a) gives ("the choices can run to 5,000 ids, too many for hidden fields alone") does not arise as feared. The choices
  are not carried in hidden fields: they are the sheet's own boxes and selects, which the form posts at each step.
- What must be held is only *which* body the dry run ran, and a digest of it in the session does that. It is never the form's claim,
  and is compared at the merge (DW10, with its plant).

If a full hold is wanted, `staging.ts` gains a second record type. That is a change to GS3's module, which this part did not make.

**A limit for the morning (rule 2), not fixed here:**
- the pages service reads a form of at most 16 kB (`app.ts:408`, `express.urlencoded({ limit: "16kb" })`);
- a drawing with many hundreds of items ticked would post more than that, and be refused by the body parser, not by this page in
  words;
- React has no such limit.

The fix is either a larger limit for this route, or a page that says so in words. It is a shared setting, so it is left for the
morning.

**The sheet is read twice at each later step**: as it stands, then under the mapping posted. That is because the mapping's own form
fields need the sheet's rows to be read. Each read is audited by the Conduit (`read_drawn_merge_sheet`). React reads it once per
change. This is a cost, not a fault.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026, in `~/away-rv-studio`, branch
`catchup/studio3`. It did not build this part. Nothing was pushed, and nothing was merged into main. The unit's report is
`STU2_UNIT_REPORT.md`, beside this one.

- **Level with `origin/main` at `7a256e323`.** The branch is `origin/main`, then `catchup/studio`, `away/IS5g1` and `away/IS5f3`
  merged in that order, then `origin/main` again. The merge of `away/IS5f3` had three conflicts in shared lists; the merge commit
  `e0f7b58d7` records each one.
- **Tests,** through `d246_ns.sh` at nice 19 from the worktree's `OspreyFlow_Core`, with `REPO` set to the worktree, on the final tree
  (the unit report has each command): on `666194a0d`, the whole page service `npm test --workspace apps/pages`: **1642 passed, 3 failed**. None of the three is this unit's. CS61 (`case-views.test.ts`) failed under load from other sessions' runs and passes alone. The two asset traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`'s "the traversal probe is red…") fail the same way on a bare checkout of `origin/main` `7a256e323`, run in the same wrapper. `tests/glass_trees`: **2073 passed, 24 skipped**. The GOV.UK walks by keyboard and with scripts off: **206 passed**. lint, typecheck, `no_react_check` and ruff: clean. `ui_words_check` and its test (8 passed), `design_check`, `colour_drift_check`, `route_coverage_check`, `doc_citations_check` and `test_file_coverage_check`: all exit 0. Each fix's own test files were also run red and then green, alone (the commit says which).
- **How it was read.** The brief, this report and the part's own commits were read against the real routes (`app.py`) and the React
  screen, with a second, independent read by a read-only reviewer. Every finding marked *checked* below was confirmed in the code by
  this session. Each fix was shown red first.
- **Event ends and the analytics routes:** this part draws, counts and groups nothing by an event's end (source or target). It reads
  none of `POST /v1/analytics/cross-filter`, histogram or first-seen. **It is not held for the analytics store's leak.**

**Findings**
1. *Kind 1, open, checked (the setting).* Forms are read with a 16 kB limit (`server/app.ts`). Every box, match and select is posted
   at each step, so a drawing of a few hundred items gets a 413 from the body parser, with no words. The report flags this; it is
   unfixed.
2. *Kind 1, open (a brief item missing).* DW12's "focus on each step's heading after it" is not built, and React's two focus cases
   were dropped. After each post, keyboard focus starts at the top of the frame again.
3. *Kind 3, open.* DW9's "administrator who is no Author" forges an id that exists for nobody, so it is the same as an unknown id.
4. *Kind 3, open.* The write routes' own 403 and 404 are never reached, because the sheet read refuses first. "A dataset not theirs"
   is tested on GET only.
5. *Kind 3, open.* The fake's refusal order differs from the real one (`merge_waiting` comes first). It does not model
   `mapping_repeated`, `not_a_property`, `items_changed`, or `properties`' `extra="forbid"` and its maximum of 200. The page says any
   code in the route's words, so the risk to a person is low.
6. *Kind 3, open.* DW11 was green on the base, because the global anti-forgery check runs first, and has no plant. `test_functions_
   yaml.py` still lists `studio-runs-drawn-merge` in `KNOWN_WITHOUT_SCENARIO`, though this part wrote its scenario.
7. *Noted (the conductor's).* The dry run is held as a digest in the session, not in `staging.ts` as question 2 (a) said. This is
   sound, because the route runs every check again.
