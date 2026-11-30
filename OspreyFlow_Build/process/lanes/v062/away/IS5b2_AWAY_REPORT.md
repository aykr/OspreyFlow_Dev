# IS5b2, away build report (28 November 2026)

An away build session on the server's build account, branch `away/IS5b2`, cut from `away/IS5b1` at `62958e094`. Built to
`drafts/studio:…/drafts_2026-11-28/studio/IS5b2.md`. Nothing pushed, nothing merged into main. **No row is closed:
`studio-sources`' route still waits for IS5b4. A Default twin is owed for 0.7.5.**

## What was built

### One source's page: `GET /studio/sources?case=…&source=<id>`

It is on IS5b1's module (`server/studioSources.ts`, now `methods: ["GET", "POST"]`), drawn by `tree-govuk/studio/source.njk` (new)
in the frame, with Sources open. In the list (IS5b1) each source's name is now a link to its page.

- **Three reads, side by side, as the person:** the source, `…/profile` and `…/lineage`.
  - **A refusal of any of them** (401, 403 or 404) gives the list's one sentence ("Reading the sources is not available to you…"), and
    no field of the source.
  - **An id the page cannot use** (empty, too long, or with other characters) gets the same sentence and 404, as a source that is not
    there.
  - **A source that cannot be read whole** (`readSource`) is an error summary, "The source could not be read. Try again in a few
    minutes.", status 502, with nothing of it drawn.
- **What it draws** (React's words throughout):
  - "Back to sources" (a link);
  - the name with "version N";
  - *Re-profile*: a GET form button (`reprofile=1`) that draws the page again with the same three reads and writes nothing;
  - *Open in a pipeline*: a link to the Pipelines place, taken from the frame's own tab, so it is the workspace until that place is a
    page of this tree.
  - **Governance** as a summary list: Marking (classification · handling code, else "not marked"), Legal basis and Refresh
    (`refreshInWords`, React's). A watched refresh adds Runs as and State.
  - **Default marking**: React's intro, and "X, declared by Y on D." or React's "None declared…".
  - **Profile**: React's line ("N rows (the whole source)|sampled; values above your clearance are masked.") and a table with
    Column, Type, Empty and Distinct. `readProfile` never takes the sample values, so none can be drawn, masked or not. A profile that
    cannot be read is an alert in its own place, never an empty table.
  - **Lineage**: a table with Pipeline, Version and Status (the Studio's words: deployed, needs attention…), or React's "No pipeline
    reads this source yet.". A lineage that cannot be read is an alert, never "no pipeline".

### The refresh by form: `POST /studio/sources`

The fields are `_csrf`, `case`, `source`, `action` (`read`, `pause` or `resume`) and, for a pause, `reason`.

- ***Refresh now*** is drawn only for a source with `read` (one read through a connection). It posts `…/read` with no body.
- ***Pause the refresh*** has the optional "Why pause it (optional)" field (`maxlength="500"`). It posts `…/refresh/pause` with
  exactly `{"reason": …}`, trimmed, or with no body when the field is left empty. The page checks the length first: over 500 is said
  ("Say why in 500 characters or fewer."), with the text kept, and nothing is sent.
- ***Resume the refresh*** posts `…/refresh/resume` with no body.
- **Pause and Resume are drawn for a watched refresh only**, one or the other, as React draws them.
- **A missing right is a real disabled button** with the frame's `whyNot` reason (GS0's `gated` macro): `schedule_pipelines` for
  pause and resume, `add_ingest_files` for *Refresh now*.
- **The page never skips a post on a guess of the person's rights.**
- **On a 200:** the banner words go in the session (`sourceChanged`, for that dataset and source), then a 303 to the source's page,
  which says the banner once. The words are React's:
  - "Read again: {words}." (the Conduit's words);
  - "The refresh is paused; its files wait until it is resumed.";
  - "The refresh is resumed.".
- **Refusals:**
  - a 401, a 403, or a 404 whose detail is `not_found` (the right, the gate, the role, the source): one sentence ("Changing this
    source's refresh…" or "Reading this source again…"), and nothing of the source;
  - any other 4xx (`read_refused`, `read_over_cap`, `composite_read_only`, `drawn_not_loaded`, "There is no such connection."): the
    Conduit's own words, from a string `detail` or the `detail` inside a coded one, in an error summary above the source's page.
    Never "try again";
  - a 5xx or an unreachable Conduit: "… could not be carried out just now. Nothing was changed. Try again in a few minutes.", with
    the reason kept.

The words are in `server/views/sourcePageWords.ts` (new). All are React's except the title, "Back to sources", the three unreadable
sentences, the two refusal subjects and the length check.

### The fake Conduit

`test/govuk/studioSourcesConduit.ts` now answers the seven sources routes. A seeded source's profile, lineage and read are held
beside it (`seed`), never in its body. The routes refuse in the real order:
1. the right (`add_ingest_files`, or `schedule_pipelines` for pause and resume);
2. the dataset's gate. For the three writes, `NoLoadingAComposite` then refuses a composite or a drawn dataset with 409 and its
   words;
3. the Source author role;
4. the source (one 404 `not_found` for another dataset's source and for none);
5. *Refresh now* on a file source is 422 `{"detail": {"error": "read_refused", "detail": …}}`. A pause's body is
   `PauseRefreshInput`.

The fake's hook in `fakeConduit.ts` now passes the whole `…/sources…` path to it.

### Scenario SN

Scenario SN gains SN11 to SN22. SN19 (anti-forgery) and SN22 (scripts off) are the page's own duties. SN1 and the section's intro
now say that names are links. SN13 says what the test proves: the three refusals past the right are alike in the page's place, and
another dataset's source and none are alike byte for byte. The frame's own strip differs for a dataset not theirs, because its
sources read is refused too, on every Studio page.

The FUNCTIONS row names SN1 to SN22. The scenario test checks the new rows, the new page test, `methods: ["GET", "POST"]`, and that
the walks hold the four steps.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-source.test.ts` (new): SN11 to SN20.
- `test/govuk/keyboard/studio-sources.spec.ts` (SN21) and `scripts-off/studio-sources.spec.ts` (SN22). These are three new walks in
  `test/govuk/studioSourcesWalk.ts`, all by key, with no mouse:
  1. a source opened from the list, re-profiled and opened in a pipeline;
  2. a refresh paused with why, then resumed;
  3. a connection's source read again.
- `test/govuk/studio-sources.test.ts`: SN1 now expects each name as a link.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py`: changed.

### Red

Committed as `811d60728`, on IS5b1's page. The log is `~/osprey-d246/studio/IS5b2-red.log`.
- vitest: **10 failed, 8 passed**:
  - SN11 to SN18 and SN20;
  - SN1 (names not yet links).
  - SN19 passed on IS5b1's tip, because the anti-forgery check refuses any POST before a route is matched (as IS2d's MP11 did).
- pytest: **1 failed** (the real inputs).

### Green

Commits `bcfa8c521` and `3736a3f20`, the second a type fix: a type guard narrowed the other branch to `never`.

- vitest `studio-source.test.ts` and `studio-sources.test.ts`: **18 passed**.
- The scenario test: **14 passed**.
- The Sources walks: **8 passed** (four with scripts on, four with scripts off).

### Planted faults (rule 15)

Run with `PLANT_WT=away-studio2 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5b2`. The output is in
`~/osprey-d246/studio/IS5b2-plants.log`. All 12 went red:

| Plant | Red |
| --- | --- |
| the lineage left out | SN11, SN20 |
| the masked line dropped | SN12 |
| a sample value drawn | SN11, SN12 |
| another dataset's source worded apart | SN13 |
| Re-profile a POST | SN14 |
| Refresh now offered on a file source | SN15 |
| the banner put in the address | SN15 |
| a refusal said as "try again" | SN16, SN18 |
| `_csrf` and the case in the pause's body | SN17 |
| the post skipped on a guess of the rights | SN18 |
| a failed profile drawn as an empty one | SN20 |
| the reason's label not tied to its field | both pause walks (2 failed) |

### Checks

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | first run 1 file failed (the build's `tsc`); after the fix **1322 passed** (62 files) |
| lint, `no_react_check` | clean |
| typecheck | first run 2 errors (the type guard); after the fix clean |
| pytest (the Studio list, the two scenario tests) | **903 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **91 passed** |

## What was not done

- **Editing governance and the default marking** (IS5b3, after GG4d), and registering (IS5b4). The page reads both and offers no
  edit; *Edit governance* and *Save the default marking* are not drawn.
- **React's "below the source's own marking" note** under the default marking. It needs the handling scheme's ordering
  (`GET /v1/handling-scheme`), which IS5b3 reads anyway for its select. A fourth read here would have gone beyond the brief's "same
  three reads" (SN14). Proposed for IS5b3.
- **The Default twin** (owed for 0.7.5).
- The row's route (IS5b4's).
- The shared Studio files are untouched. *Open in a pipeline* reads the frame's own Pipelines tab.

## Questions

INDEX.md names no owner's question for IS5b2. The brief's one was built as (a): **no confirmation to pause**, since Resume undoes it
and React asks none.

**For the conductor (not the owner's):**
1. **The rights the refresh buttons are gated on** are React's: `add_ingest_files` for *Refresh now*, `schedule_pipelines` for pause
   and resume. Each route also needs the Source author role (`edit_pipelines`). Anyone on this page already holds that role, because
   the page's own reads need it, so a separate gate would never fire. IS5b3's brief words all the route's rights for governance; here
   there is no difference to word.
2. **The "below its own marking" note** is IS5b3's to add (above).

## What the Mac's verifier should look at first

1. `sourcesPost` in `server/studioSources.ts`: the refusal mapping. A 404 is told apart by a string `detail` of `not_found` against
   the coded `{"error": "not_found", "detail": "There is no such connection."}`.
2. `answerSources` against `app.py:12824-12956` and `:13143-13179`: the order, and `NoLoadingAComposite` running after the gate.
3. `readProfile` never taking `sample_values`.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`**, through `away/IS5b1` (level, with its catch-up): `git merge --no-edit away/IS5b1`,
  merge commit `08c54a146`. **No conflicts.**
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK source page and Sources list, GOV.UK frame, F1's places: **46 passed** (47 with the new case below).
  - GOV.UK walks (Sources keyboard and scripts off): **8 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1374 passed, 1 failed**: CS61 in main's own
    `case-views.test.ts`, under load. It has passed alone each of the three times it failed in this session's runs.
  - lint, typecheck (run again after the new case), `no_react_check`, ruff: clean. The brief's 15 pytest files with the SN
    and MP scenario files: **923 passed**; the SN scenario file again after the new case: 14 passed.
  - `citation-check` (3460 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1325, no drift): all exit 0.
- **Finding 1, fixed in `e0eb6d8b6` (an acceptance point with no test).** SN18 is "Pause and Resume as disabled buttons with
  the reason; a forged post refused by the Conduit and said". The suite held Pause alone; Resume's gate was in the template
  but nothing would notice it gone. New case: a paused refresh, a person without Schedule pipelines; Resume is a real
  disabled button with the reason as hint text, and a forged resume is sent once, refused (403) and said with nothing of the
  source. Passed first time (the page was right). Red with Resume drawn live in the real `source.njk` (the reason passed as
  null): the new case alone failed, 1 of 11; restored, 11 passed.
- Also looked at, no change needed: SN13 holds the four refusals to one sentence, another dataset's source and one that does
  not exist byte for byte but for the nonce and token; SN21 walks re-profile, open in a pipeline, pause, resume and refresh;
  "Pipeline" on screen, `recipe_id` in code only; no folder walk; no fixed port.
- **Still open (the conductor's, as the report says):** the rights the refresh buttons are gated on, and the "below its own
  marking" note for IS5b3.
