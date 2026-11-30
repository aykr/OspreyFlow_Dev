# IS5e2, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5e2`. Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5e2.md`. Nothing pushed, nothing merged into main. **No row is
closed:** `studio-publish` closes with IS5e3, which writes the route. **A Default twin is owed for 0.7.5.**

**Resumed after a restart.** An earlier session under the same instructions stopped when its account ran out. It had cut
`away/IS5e2` from `origin/main` (`cb78fbec1`, which holds GG4d) and done nothing else: no commit, no uncommitted work, and the merge
of IS5e1 not made. So this part was built from the start. No other agent was working in this worktree (`pgrep`'s sessions were each
in their own folder) and no container was started.

- **IS5e1 is reviewed:** `away/IS5e1`'s report has its section "Catch-up, 29 November 2026", so no wait was needed.
- `git merge --no-edit away/IS5e1` (the owner's exception: the Studio parts built so far are not on main) made `167d51fa6`, with no
  conflicts.

## What was built

On IS5e1's page, `/studio/publish?case=…&pipeline=…`, a deployed pipeline (status `published`, or `flagged` as React's
`canEditSchedule` has it) now has a **Schedule** section below Run now. A draft has none.

### The form (`tree-govuk/studio/publish.njk`)

- **React's six choices as radios** ("Not scheduled — run by hand", "Every hour", "Every day", "Every weekday", "Every week",
  "Advanced (cron expression)"). The legend is React's "Run on a schedule".
- **The fields the drawn choice needs:**
  - "Minutes past the hour" for Every hour;
  - "On" (a weekday select) for Every week;
  - "At" with the hint "For example, 06:00" for every day, weekday and week;
  - the cron field for Advanced;
  - "Time zone" for any choice but none (React's six zones, Europe/London first; a zone the draft holds that is not one of them is
    put first, as React does).
- **"Run when a file arrives — filename pattern"**, always drawn, with React's hint naming the dataset's folder. A pipeline of no
  dataset has React's "This pipeline belongs to no dataset, so it has no folder to watch." and the field disabled.
- The paused line ("Paused — {reason}."), the owner line ("Scheduled runs act as {owner}, …") and "A pipeline may be deployed
  unscheduled and run only on demand.", each React's.
- **Three buttons:**
  - **Continue** redraws the form for the chosen radio and asks nothing. With scripts off, this is how the radio's fields appear.
    The hidden `drawn` field says which choice was drawn, so the new one is made by the page's copy of React's `changed`. For
    example, Every day at 07:15 moved to Advanced gives `15 7 * * *`.
  - **Preview** reads the pipeline as the person, then posts `POST /v1/ingest/schedule-preview` with `{cron, timezone}`. It saves
    nothing. It draws "Runs {words}.", "Next five runs:" and five times. Each time is in the zone and in UTC, en-GB's full date. The
    fields are kept as posted.
  - **Update schedule** sends exactly `ScheduleUpdateInput`, built as React's `handleUpdateSchedule` builds it:
    - `schedule_cron` is the page's `cronOf`, null for none;
    - `schedule_watch` is the pattern or null;
    - `schedule_timezone` is the zone when there is a cron, else null.

    On a 200 it asks the preview for the saved cron's words. It then 303s to the page with a banner, for example "Schedule updated.
    Runs every weekday at 06:30 (Europe/London)." The banner also carries "Runs when a file matching {pattern} arrives in the
    {dataset} folder." for a watch, or "Not scheduled — run by hand." for neither.
- **Pause schedule / Resume schedule** is a second form, drawn when a schedule or a watch is set (React's condition), and labelled by
  whether it is paused. Each is a POST to `…/schedule/pause` or `…/resume` with **no body**, then a 303 and "Schedule paused." or
  "Schedule resumed.".
- **Rights** (words only; the Conduit decides):
  - Without `schedule_pipelines`, the fieldset is disabled and every button is disabled with `aria-describedby="why-schedule"`, with
    the reason shown once. The preview is not offered.
  - Without `publish_pipelines` (the Source approver role's right, `_STUDIO_ROLE_RIGHT`), Update is GS0's `gated` control, and Pause
    and Resume are disabled, each with its reason. These are React's `SCHEDULE_RIGHTS`.
  - Every action is posted whatever the page guesses.
- **Owned externally:** the draft read's `owned_externally_by` draws "This pipeline is owned externally: its orchestrator runs it, so
  its schedule is not set here." and no form. A 409 from the route says the Conduit's words, and the redraw has no form after it
  (PB17). How a pipeline comes to be owned externally is IS5d5's.

### Refusals

- 401, 404, and a 403 that is not `source_above_clearance` get one sentence: "Scheduling this pipeline is not available to you: …".
  Nothing of the pipeline is drawn. A recipe of another unit and an unknown one are byte for byte alike. Neither is previewed,
  because Preview reads the pipeline first.
- Any other 4xx is said in an error summary, with the fields kept:
  - `schedule_refused`'s `detail`, in `validate_schedule`'s and `validate_watch`'s words;
  - the externally owned 409's string `detail`;
  - the composite's `detail`;
  - for `studio_recipe_not_a_draft` (the store's refusal of a schedule on a draft), the page's own "Only a deployed pipeline has a
    schedule: deploy it first.", in place of the deploy screen's words.
- A time that is not a time: React's "Give a time such as 06:00.", with nothing sent.
- A radio changed and then previewed or updated without Continue: "Give the details for “{choice}”, then preview or update the
  schedule.", the form redrawn for that choice, and nothing sent. Its fields were never shown, so nothing is guessed.
- A failing Conduit: "Scheduling could not be carried out just now. Nothing was changed. Try again in a few minutes."

### Files

- `server/views/scheduleWords.ts` (new): `SCHEDULE_WORDS`, React's kinds, zones and days, and the page's copies of `cronOf`,
  `choiceOf` and `changed`. Also `formOf`, `choiceOfForm`, `scheduleBody`, `readPreview` and `runAt`.
- `server/publish.ts`: the schedule's view, `postedForm`, `schedulePost` and `refusedSchedule`.
- `server/views/publishWords.ts`: `Draft` and `readDraft` read `dataset_id`, `schedule_paused`, `schedule_paused_reason`,
  `schedule_owner` and `owned_externally_by`. Each falls back to null (or false) when the Conduit gives none of its kind.
- `tree-govuk/studio/publish.njk`: the section.
- **No shared Studio file was edited** (`server/studio.ts`, `views/studioWords.ts`, the frame templates).

### The fake Conduit (`test/govuk/scheduleConduit.ts`, new)

It answers the four routes, hooked into `fakeConduit.ts` before the publish routes. It refuses in the real order:
1. the right;
2. the case at the editor's level, then the composite and drawn refusals;
3. the recipe;
4. the Source approver role, with its real words (read from `studio_role_refusal`);
5. the body;
6. the handler: externally owned 409, then `validate_schedule` and `validate_watch` (422 `schedule_refused`), then the store's
   `studio_recipe_not_a_draft`. The save makes the setter the owner and resumes the schedule, as `studio_recipes.py`'s
   `update_schedule` does.

`describe` is copied word for word. **One stand-in, said in the file:** `validate_schedule`'s "more often than every 15 minutes"
walks croniter's slots, while the fake judges the minute field alone (`*`, a step under 15, or a list with two minutes under 15
apart). That covers every shape the tests send.

`publishConduit.ts` gained `seedOf` and the draft's schedule fields.

### Scenario PB

Eleven rows, **PB12 to PB22**, are added to Scenario PB in place, after PB11, with a paragraph on the schedule after the section's
first. PB20 (anti-forgery) and PB22 (scripts off) are the page's own duties.

The FUNCTIONS row `studio-publish` names PB12 to PB22. Its route stays `""` until IS5e3.

`test_govuk_studio_publish_scenario.py` changes:
- it holds `studio-schedule.test.ts` as a fourth page test;
- it adds PB20 and PB22 to `PAGE_ONLY`;
- it adds eleven brief lines;
- it reads `scheduleWords.ts` for forbidden words (with a plant);
- it gains `test_the_walks_set_preview_pause_resume_and_watch_by_keyboard`.

### The walks (`test/govuk/studioScheduleWalk.ts`, new)

React's cases, by Tab, the arrow keys and Enter, with no mouse:
1. `chooseExplainAndSave`: Every weekday by the arrow keys, Continue, the time typed, Preview, then Update;
2. `pauseAndResume`;
3. `setAFolderWatch`.

Each is in `keyboard/studio-publish.spec.ts` (PB21) and `scripts-off/studio-publish.spec.ts` (PB22).

## Red and green

- **Red:** commit `2803a0640`, with the tests, the fake, the rows and the FUNCTIONS ids, and no page. Log
  `~/osprey-d246/studio3/IS5e2-red.log`.
  - vitest: the file fails to load, because `server/views/scheduleWords.ts` does not exist. No test ran.
  - pytest: **4 failed, 11 passed**:
    - the section's rows (21 parsed of 22, because a cited `||` split a cell; fixed in the red commit);
    - the real inputs (the cited words, the words file missing);
    - the walks;
    - the forbidden-words plant.
- **Green:** commits `2ca50eaa4` (the page) and `797e4f9f5` (the walks).
  - `studio-schedule.test.ts` and `studio-publish.test.ts`: **18 passed**.
  - The scenario test: **15 passed** (in the checks below).
  - Walks: **12 passed** (`IS5e2-walks2.log`).
- **IS5e1's own tests changed.** PB1 and PB6 counted the deployed page's buttons as `["Run now"]`. The page now also has Update
  schedule, so PB1 says `["Run now", "Update schedule"]` (and `["Update schedule"]` for the flagged pipeline), and PB6 the same. This
  is the page gaining the schedule, not a relaxed check.
- **Fixed on the way:**
  - the walk pressed Continue and tabbed before the redraw had loaded, so it now waits for the time field;
  - the preview's dates are matched with or without the comma ICU puts after the weekday ("Monday, 30 November 2026"), which differs
    between ICU builds.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5e2`, logged at
`~/osprey-d246/studio3/IS5e2-plants.log` and `~/osprey-d246/studio/plant-plants_is5e2-*.log`. **All 16 went red**, and the tree was
clean after:

| Plant | Red |
| --- | --- |
| the `cronOf` copy drifting (`1-5` made `1-6`) | PB12 |
| the `choiceOf` copy drifting (`[0-6]` made `[0-7]`) | PB12 |
| the banner not in the preview's words | PB12 |
| a `PATCH` sent by Preview | PB13 |
| Continue asking the Conduit | PB13 |
| "Not scheduled" leaving `schedule_cron` out | PB14, PB16 |
| the fields lost on a refusal | PB15 |
| a refusal said as "try again" | PB15, PB17, PB19 |
| the watch not sent | PB15, PB16 |
| the form drawn when owned externally | PB17 |
| Pause sent with a body | PB18 |
| the preview offered without the right | PB19 |
| Update offered with one right of two | PB19 |
| a post skipped on the page's guess | PB19 |
| a preview asked for a pipeline not read | PB19 |
| Pause not drawn | the walks (PB21, PB22) |

### Checks

One fuller run, `~/osprey-d246/studio3/IS5e2-checks.log`:

```
REPO=$HOME/away-studio3 nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_publish_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1436 passed** (71 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest (the brief's list with the PB and CH scenario files) | **927 passed** |
| ruff | clean |
| keyboard | Default passed (the GOV.UK half runs only after it, by `&&`), GOV.UK **110 passed** |

## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test:** PB12 to PB20 in `studio-schedule.test.ts`, and PB21 and PB22 in the walks.
- **Real call sites:**
  - The `cronOf` and `choiceOf` copies are run against React's own `scheduleChoice.ts`, loaded by URL at test time, on 11 choices
    and 13 crons, and two plants show the comparison fails.
  - The PATCH body is read from the fake's received request, not from the page's function.
- **Access control (rule 4):**
  - every read: the draft read (IS5e1's) and the preview, which reads the draft first;
  - every write: Update, Pause, Resume and the preview, each forged without `schedule_pipelines`, refused by the Conduit and said in
    one sentence;
  - Update forged without `publish_pipelines`, refused without the role's words leaking;
  - a viewer's Update;
  - another unit's recipe against an unknown one, byte for byte, for Update, Preview and Pause.
- **The refused page byte for byte:** the elsewhere and nowhere pages are equal but for the nonce, the anti-forgery token and the id.
- **Rights on a merge, promotion or revert:** none in this part.
- **Citations re-read against the tree.** The brief's lines have moved:
  - `update_studio_recipe_schedule` is `app.py:14353-14404`, not :14310-14360. Its 409 is :14376-14383, and `validate_schedule` and
    `validate_watch` are :14384-14387;
  - `schedule_preview_route` is :14407-14419, not :14363-14376;
  - pause is :14441-14453 and resume :14456-14467, not :14397-14409 and :14412-14423;
  - `ScheduleUpdateInput` is `ingest.py:836-845`, `SchedulePreviewInput` :848-854, `SchedulePreview` :857-861;
  - `spec/09_INGEST_STUDIO.md`'s editor is :1271-1275 and its folder watch :1289-1293;
  - `PublishScreen.tsx` "Run when a file arrives" is :429.

  React's `ScheduleEditor.tsx:14-24`, `scheduleChoice.ts:24` and :43, and `PublishScreen.tsx:490-499` are where the brief says.
- **No folder-walking test** (no scan_map row needed), **no fixed port**, and **no section moved in spec/08** (rows added to PB in
  place; PB still directly after CH, which its test checks).
- **Words:** no "recipe" or "publish" shown (the scenario test reads `SCHEDULE_WORDS` and the template). The on-screen word is
  Pipeline.

**Findings fixed:** the cited `||` that split a row's cell (in the red commit), and the walk's race on Continue. Nothing else.

## What was not done

- Owning a pipeline externally (IS5d5), running (IS5e1), and any Conduit change, as the brief scopes.
- The row's route (IS5e3 writes it).
- **The Default twin** (owed for 0.7.5).
- React's run list beneath the schedule ("Runs" panel) is not drawn here. It is the Runs place's (IS5d1), and the brief does not ask
  for it.

## Questions

None of the owner's kind. The brief's one question, Advanced (cron), is built as (a): kept, as React keeps it. A cron expression is
a schedule's notation, which the route validates, not a language over data (rule 8).

**For the morning (not the owner's kind):**
1. **The banner's words come from a second call.** The `PATCH` answers the draft, which has no words, so after a good save the page
   asks the preview once for the saved cron's words. If that call fails, the banner says only "Schedule updated.". Nothing was
   wrong with the save.
2. **"Give the details for …"** is the page's own sentence, for a radio changed without Continue. React has no such state, since its
   fields appear as the select changes.
3. **The externally owned line** on a deployed pipeline's page is the page's own words. IS5d5 may want to word it with the Runs
   place's *owned externally*.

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
1. *Kind 1, fixed (`d902abb18`), checked.* With an externally owned pipeline, the schedule form was drawn again under the Conduit's
   409. The page judged "owned externally" by the draft read's `owned_externally_by`. The real read (`_row_to_draft`) never fills that
   field: the marker lives in `studio_external_owners`. The fake filled it, so PB17 passed only against the fake. The fake's read now
   answers the field as null, as the real one does, and PB17 went red. The page now draws no form after the route's own 409. A plain
   read still draws the form, because nothing tells the page before it is refused, and PB17 now says so.
2. *Kind 3, open (backlog).* PB19's "another unit's pipeline" (`r-elsewhere`) is seeded nowhere, so it is the same fixture as "none".
   The fake also looks drafts up by id alone, whatever the case or dataset. The access control is the Conduit's, and the page reads
   only its reply, so no rule is left unproven on the page. The fake should still model another unit's draft (shared with IS5e3).
3. *Kind 3, open.* The plant "Continue asks the Conduit" goes red on the moved-radio 400, not on "no non-GET call" (rule 15).
4. *Kind 1, open.* `DEPLOY_WORDS.committed` ("…its schedule and folder watch are set, on the Runs tab") is still drawn above the
   schedule form that now sits on this page. React shows it only in its deploy mode.
5. *Kind 1, open, minor.* A schedule post with no `kind`, or an unknown one, is read as "Not scheduled" and clears the schedule. It
   should be answered as not understood (400).
6. *Kind 3, open.* React's "a paused watch is resumed" case is cited by PB21 but not walked.
7. *Kind 4 (owner).* Update and Pause say "You need Publish pipelines." This is the right's own name, from IS5e1's `whyNot`. Is a
   right's name exempt from ADR-140's "Publish is Deploy"? See the unit report, Q8.
