# IS5b3, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5b3`, cut from `away/IS5b2` and then given `git merge --no-edit origin/main` for GG4d, as instructed (merge commit
`d785f62cb`, no conflicts; `origin/main` was at `9e7f1cfc2`). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5b3.md`. Nothing
pushed, nothing merged into main. **No row is closed:** `studio-sources` closes with IS5b4. **A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was not begun before the restart. It was
built in full in this session. GG4d's `PATCH` is in `apps/pages/server/conduit.ts`'s `Call` (`method?: … | "PATCH" | …`), from main.

## What was built

### Two edit forms on a source's page

A source's page (IS5b2) gains two links:
- **Edit governance**, under its governance summary;
- **Change the default marking**, under its default line.

Each opens a form on the same module (`studioSources.ts` hands `edit=…` and the two actions to the new `server/sourceGovernance.ts`),
drawn by `tree-govuk/studio/source-edit.njk`.

- **Edit governance** (`?source=<id>&edit=governance`) reads, as the person, the source, `GET /v1/handling-scheme` and `GET /v1/me` (for
  the clearance). It then draws **`tree-govuk/studio/governance-fields.njk`'s macro** (one macro, for IS5b4's registration too), filled
  as stored:
  - the classification as radios: **only the scheme's classifications at or below the reader's own clearance**, with the one the source
    keeps (question 1 (a): it narrows what is offered, never what is allowed; the route judges);
  - the handling code (the scheme's, "{code}: {label}");
  - the originator, the owning unit, and "Units its rows may name (comma between)";
  - the legal basis as a textarea;
  - the refresh: radios for "By hand" or "When a new file arrives (folder watch)", the filename pattern, how each file is read, the
    rows a new file no longer carries, and the watermark column, each in React's words.

  With scripts off every refresh field is drawn, and only those its choice needs are sent.
- **Save the governance** posts `action=governance` and sends one `PATCH …/governance` of **exactly `SourceGovernanceInput`**:
  - the handling as React's `handlingOf` builds it (the units only when some are named);
  - the legal basis trimmed;
  - the refresh's five policy fields. The store keeps the pause and, for an unchanged policy, its owner (`_refresh_after`).

  Anything still to give is said in React's words ("Still to give: an originator, a legal basis."), and nothing is sent.
- **The default marking** (`?source=<id>&edit=default-marking`) is radios of "No default marking" and the classifications at or below
  the reader's clearance. **Save the default marking** sends exactly `{"default_marking": <value>}`, or `null` to clear it.
- **After either:** a 303 to the source's page and a banner in React's words, "Saved as version {n}. These deployed pipelines now need
  attention until deployed again: {labels}.". When none needed attention, the brief's "Saved as version {n}. No deployed pipeline
  needed attention."
- **The rights said are the route's** (question 2 (a)):
  - governance needs Edit pipelines and Add ingest files;
  - the default marking needs Publish pipelines, Add ingest files and Edit pipelines.

  Each button is GS0's `gated` control. A post is always sent, whatever the page guesses.
- **Refusals:**
  - `governance_marking_refused` and `default_marking_refused`: **the route's `problems`, each in the error summary**, with the form kept
    as posted (SE2's rule, the route's words);
  - **409 `source_changed`**: "This source was changed since you opened it. Its governance is shown as it is now; make your change
    again." The form is read again as stored, and **what the person entered that differs is listed beside it** ("What you entered, not
    saved: …"). It is never sent again by itself;
  - a composite's 409: its words;
  - 401, 403 and an uncoded 404 (the right, the dataset's gate, the role, the source): one sentence ("Changing this source is not
    available to you: …"); the form's own reads use the list's sentence;
  - a failing Conduit: "Saving the source could not be carried out just now. Nothing was changed. …".

### The fake Conduit (`test/govuk/sourceGovernanceConduit.ts`, new)

It answers `PATCH …/governance`, `PUT …/default-marking` and `GET /v1/handling-scheme` in the real order:
1. the routes' own dependencies, in the order listed (rights, then the role for the default, then `NoLoadingAComposite`: the gate, then
   the composite);
2. the body (the handling's `units`; `SourceDefaultMarkingInput`'s `extra="forbid"` and length);
3. the source;
4. **SE2's checks, word for word from `marking_problems`**, only for a marking the edit changes, plus "left out" on a marked source.
   The default marking's own checks come here too;
5. a seeded race (409 `source_changed`);
6. the write, a new version with the pipelines named.

`fakeConduit.ts` gains a person's `clearance` for `/v1/me`, and the hook. The scheme and ceiling are synthetic.

### Held to React's own code

SN23 loads React's `GovernanceFields.tsx` at test time and holds the page's `governanceFormOf`, and the handling `governanceBody` sends,
to React's `governanceOf` and `handlingOf`, on three handlings.

### Scenario SN, SN23 to SN32

The rows are added in place after SN22. SN30 and SN32 are the page's own duties. The scenario test holds
`studio-source-governance.test.ts`, ten brief lines and the two new walks. The FUNCTIONS row names SN23 to SN32. Its route stays empty
until IS5b4.

## Acceptance tests

- `apps/pages/test/govuk/studio-source-governance.test.ts` (new): SN23 to SN30.
- `test/govuk/keyboard/studio-sources.spec.ts` (SN31) and `scripts-off/studio-sources.spec.ts` (SN32), through `studioSourcesWalk.ts`'s
  new walks:
  1. `editsTheGovernance`: Edit governance, the legal basis typed, Save, and the pipelines named;
  2. `declaresTheDefaultMarking`: the radio by the arrow keys, Save, and who declared it.
- `tests/glass_trees/test_govuk_studio_sources_scenario.py` (changed).

### Red

Commit `71049a823` (`~/osprey-d246/studio3/IS5b3-red.log`):
- vitest: the file fails to load (no `sourceGovernanceWords.ts`);
- pytest: **1 failed, 13 passed** (the real inputs).

### Green

Commit `6864040b3`.
- `studio-source-governance`, `studio-source` and `studio-sources` tests: **27 passed**.
- The scenario test: **14 passed**.
- Walks: **12 passed**.
- Found on the way:
  - **SN27 first expected the default marking's form for a person without Edit pipelines.** The source's own read needs that role
    (IS5b2's `SourceAuthorDep`), so no form can be drawn for them. The test now says so. See the finding below;
  - a cited sentence spans two string literals in `sources.py`, so the citation is the part on one line;
  - the walk raced its own navigation twice.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5b3`, logged at `~/osprey-d246/studio3/IS5b3-plants.log`.
**All 7 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| the case in the PATCH's body | SN23 |
| the route's problems replaced by "try again" | SN24, SN25, SN26, SN29 |
| every classification offered | SN25 |
| the empty string sent to clear | SN26 |
| the race sending the person's values again | SN28 |
| a composite told as "not available" | SN29 |
| Save the governance not drawn | the walks (SN31, SN32) |

**The brief's plant for SN27, "the button gated on React's single right", is not planted, because it cannot be shown red.** The extra
rights the page says (Add ingest files and Edit pipelines) are both needed to *read* the source, so a person without either never sees
either form. The only right that can be missing while a form is drawn is Publish pipelines, which React's control asks too. The route's
rights are said all the same, and SN27 holds the reachable case (Publish pipelines) and the two unreachable ones (the read refused).

### Checks

One fuller run on `6864040b3`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5b3-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 1435 passed, **2 failed**: AC9 (`ask.test.ts`) and CS61 (`case-views.test.ts`), main's own tests under load. Run again alone: **50 passed (50)** |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with the scenario test) | **910 passed** |
| ruff | clean |
| the walks (`keyboard/` and `scripts-off/` Studio specs) | 21 passed; `npm run test:keyboard`: 108 passed |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test**, SN27's plant aside (above).
- **Real call sites:** both bodies are read from the fake's received requests, and the handling builder is held to React's.
- **Access control (rule 4):**
  - every read (the source, the scheme, the reader's clearance) and both writes;
  - a dataset not theirs, an unknown source and another dataset's, byte for byte;
  - a composite in its words;
  - a forged write without a right, sent and refused.
- **Rights on a promotion or revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - the governance edit is `app.py:13005-13093`, not :12962-13050;
  - the default marking is :13096-13165, not :13053-13120;
  - `_STUDIO_ROLE_RIGHT` is :2827, not :2795-2799;
  - `SourceGovernanceInput` is `sources.py:655-665`, `SourceDefaultMarkingInput` :627-634 and `GovernanceEdited` :683-686, as the brief
    says;
  - SE2's ADR text is `06_DECISIONS.md:32015`, as the brief says;
  - React's `SourcePage.tsx` "Save the governance" is :191, "Edit governance" :238 and "Save the default marking" :275.
- **No folder walk, no fixed port, and no section moved.**

## What was not done

- Registering a source (IS5b4).
- The Conduit's two-edit guard test (the backlog row).
- Any Conduit change.
- **The Default twin** (owed for 0.7.5).

## Questions

None of the owner's kind. Both of the brief's are built as (a): the markings offered at or below the reader's clearance, and the
route's rights, all of them.

**For the morning (not the owner's kind):**
1. **A governance edit replaces the source's whole handling.** `SourceGovernanceInput.handling` replaces it (`_governed`), so any
   declaration the form does not show is dropped by a save: a source's `handling_columns` (per-row marking columns, ADR-127 decision 3),
   for one. React's `handlingOf` drops it too. The page sends exactly what its form shows, as the brief asks, so it behaves as React does.
   If `handling_columns` must survive a governance edit, the form (both trees) needs it, or the route needs to merge.
2. **SN27's extra rights are unreachable words** (above). A React backlog row is already named in INDEX.md (finding 4).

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
1. *Kind 2, fixed (`f6c4d2bc0`), checked.* The store replaces a source's whole handling (`sources.py`'s `_governed`). The page's PATCH
   held only the five parts it shows, so any save erased `handling_columns`, the per-row marking columns. A legal-basis typo was
   enough. Every later load then marked every row at the source's one classification, so rows marked SECRET would have been loaded
   as OFFICIAL. The page now reads the source as the person before the PATCH. It sends back, as stored, each handling part it does
   not show. The new SN23 case was red, then green. **React's form has the same fault**, and whether the route should merge instead
   is the owner's; see the unit report, Q3.
2. *Kind 1, open.* A watch refresh on a source read by a deployed pipeline with no deduplication key is refused by the real route:
   `{detail: {error: "refresh_needs_a_key", detail}}`. The page does not unwrap a nested `detail`, so it says "Changing this source
   was refused (422)." with no reason. The fake does not model this refusal.
3. *Kind 3 (rule 15), open.* The fake does not refuse a change or clear of a default marking already above the approver's clearance
   (`default_marking_problems`). The page offers "No default marking" unconditionally, and no test shows that refusal said.
4. *Kind 3, open.* SN29's "another dataset's source" is seeded nowhere. Neither write is posted for a dataset not theirs, and the
   default marking is not posted for a composite. The Conduit's gate is one code path, and the page sends whatever is posted.
5. *Kind 1, open, minor.* Posting the default marking unchanged still says "Saved as version …". React disables Save when nothing has
   changed.
6. *Kind 1, open, minor.* With scripts off, "By hand" plus "Only rows past a watermark column" with no watermark is sent, and refused
   as a bare 422.
7. *Kind 4, minor.* SN27's plant could not be built (both extra rights are needed just to read the source). Accept SN27 as
   unprovable on this page, or drop the words for those two rights.
