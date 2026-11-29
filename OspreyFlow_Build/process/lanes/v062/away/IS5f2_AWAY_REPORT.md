# IS5f2, away build report (29 November 2026)

An away build session on the server's build account, on the owner's word of 29 November 2026, in `~/away-studio3`, branch
`away/IS5f2`, cut from `away/IS5f1` (at its report). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5f2.md`. Nothing was pushed or
merged into main. **No row is closed:** `studio-connect` closes with IS5f3. **A Default twin is owed for 0.7.5.**

**This run was a restart.** The earlier session stopped before IS5e2 was built, so this part was begun and built in full in this
session.

## What was built

### Profile, on IS5f1's module (`server/connectProfile.ts`, `server/views/profileWords.ts`, `tree-govuk/studio/profile.njk`)

**`GET /studio/connect?case=…&pipeline=<id>&step=profile`** is in the Studio's frame. It reads, side by side, the draft (for its label
only) and `GET …/ingest/recipes/{id}/profile`, which reads the sample and masks it by the person's own clearance. The page draws the
values exactly as the route sends them and reads no file of its own.
- "Profile — {label}", and React's "{n} row(s) sampled — the whole source." or "… the source has more rows than were profiled.".
- **When `values_masked`**, React's notice: "You aren't cleared for this source's handling marking, so sample values are shown
  shape-masked — …".
- A GOV.UK table captioned "Columns", with React's five columns: Field (the row header), Inferred type ("{type} ({share})", React's
  `percent`), Nulls / distinct ("{nulls} / {distinct} of {sample}"), Sample values, and Pattern matches ("{adapter} {share}", or "—").
- "What will hurt later": the anomalies in React's order (by column first, then by row), each in React's words with its sample.
- "Back to Connect" as a link.

**IS5f1's *Continue to Profile*** is now drawn on Connect, as a link, when the draft is `ready_for_profile`. A draft not ready keeps
React's sentence, with no link.

**Refusals:**
- `recipe_not_ready_for_profile`, `connector_not_available`, `source_unreadable` and `source_handling_incomplete`: **each is React's
  `ERROR_MESSAGES` sentence**, in an error summary, with the way back. The route's own `detail` is never drawn;
- the right, the case's gate, or the draft (another unit's and none alike): the one sentence, with no label;
- a profile missing any field it must carry, or of the wrong kind: "The profile could not be read. …". It is never drawn in part
  (rule 2).

### The fake Conduit

`connectConduit.ts` gains the profile route, refusing in its real order:
1. the right;
2. the case's gate;
3. the draft;
4. not ready (409);
5. then the profiler's refusals with the statuses their handlers answer: 422 `connector_not_available` and `source_unreadable`, 409
   `source_handling_incomplete`.

The profile has three synthetic columns.

### Scenario CN, CN15 to CN22

The rows are added in place after CN14. CN20 and CN22 are the page's own duties. The scenario test gains
`studio-profile.test.ts`, eight brief lines and the walk. The FUNCTIONS row names CN1 to CN22, and its route stays empty until IS5f3.

## Acceptance tests

- `apps/pages/test/govuk/studio-profile.test.ts` (new): CN15 to CN20.
  - CN15 holds the page's `percent` to React's own on six shares, and its `ERROR_MESSAGES` to React's file.
  - CN20 removes each required field in turn, twelve of them, and each is "could not be read", with no table.
- `test/govuk/keyboard/studio-connect.spec.ts` (CN21) and `scripts-off/studio-connect.spec.ts` (CN22) gain `readsTheProfileByKeyboard`:
  Continue to Profile, the table read, and Back to Connect.
- `tests/glass_trees/test_govuk_studio_connect_scenario.py` (changed).

### Red and green

- Red, commit `0525ce645` (`~/osprey-d246/studio3/IS5f2-red.log`): vitest fails to load (no `profileWords.ts`);
  pytest 2 failed, 12 passed.
- Green, commit `19e8a9cc1`: the profile and Connect tests 18 passed, the scenario test 14 passed, the walks 8 passed, and lint and
  typecheck clean.

### Planted faults (rule 15)

`PLANT_WT=away-studio3 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5f2`, logged at `~/osprey-d246/studio3/IS5f2-plants.log`.
**All 8 went red**, and the tree was clean after:

| Plant | Red |
| --- | --- |
| a column dropped | CN15, CN16 |
| a share rounded to "100%" when it is not | CN15 |
| a value drawn that the route did not send (the page "unmasking") | CN15, CN16 |
| the masked notice not said | CN16 |
| a refusal said as "try again", not React's sentence | CN17, CN18 |
| the draft's gate not taken as a refusal | CN19 |
| a profile drawn in part (one field unchecked) | CN20 |
| Continue to Profile not drawn | the walks (CN21, CN22) |

### Checks

One fuller run on `19e8a9cc1`, through `~/osprey-d246/d246_ns.sh` at `nice -n 19` (`~/osprey-d246/studio3/IS5f2-checks.log`):

| Step | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1536 passed (1536)**, 79 files |
| lint, typecheck, `no_react_check` | clean |
| the brief's pytest list (with the three scenario tests) | **942 passed** |
| ruff | clean |
| the checks' walks; `npm run test:keyboard` | 21 passed; **152 passed** |
| gates: citation, ui-words, route-coverage, test-file-coverage, design | all exit 0 |


## Review against the brief (as the line's verifier would)

- **Every acceptance point has a test.**
- **Real call sites:**
  - the profile is read once, as the person (CN16 counts the reads);
  - React's `percent` is loaded and compared;
  - React's `ERROR_MESSAGES` is not exported, so it is held by its file's text.
- **Access control (rule 4):**
  - without `edit_pipelines`, a case not theirs, another unit's draft and an unknown one;
  - the last two are alike byte for byte, with no label.

  The brief's "but for the nonce" is not needed: the page's place has no nonce in it.
- **Rights on a merge, a promotion or a revert:** none here.
- **Citations re-read.** The brief's lines have moved:
  - `get_studio_recipe_profile` is `app.py:13741` (not :13694);
  - the handlers are `_recipe_not_ready_for_profile_handler` :4108 (not :4074), `_connector_not_available_handler` :4206,
    `_source_unreadable_handler` :4227 and `_source_handling_incomplete_handler` :4235;
  - React's lines are as the brief says: `ERROR_MESSAGES` :50, the columns from :109, "Profile — {label}" :190, the loading line
    :194, the masked notice :231, "What will hurt later" :241, and "← Back to the pipeline" :188.
- **The brief's React keyboard case is not Connect's.** `ingest-studio.spec.ts:217-227` is a *registered source's* re-profile (IS5b2's
  SN21). React has no keyboard case for a draft's Profile, so CN21 cites the screen itself and its walk is the first.
- **No folder walk, no fixed port**, and rows added in place.

## What was not done

- Mapping (S2's IS4m), as the brief says.
- The Default twin (owed for 0.7.5).
- Any Conduit change.

## Questions

None.

## Diffs for the owner

None.
