# The Studio's GOV.UK stream, away build report (28 November 2026)

One away build session on the server's build account worked the six parts in order, each on its own branch cut from the one
before. Nothing was pushed, merged or rebased, and main was not touched. Each part's own report is in this folder.

| Part | Branch (tip) | What | Closes |
| --- | --- | --- | --- |
| F1 | `away/F1` | A page names its own Studio place (and Admin section); the frame reads the places of its tree's pages; `PLACES` keeps ids and labels | — |
| GS0 | `away/GS0` | The Studio frame on the GOV.UK tree, the first page both trees serve | — (`studio-frame` closes when its places are pages) |
| GS3 | `away/GS3` | Releases on the GOV.UK tree | `studio-releases` |
| GS2 | `away/GS2` | The dataset map on the GOV.UK tree | `studio-dataset-map` |
| GS1 | `away/GS1` | The Model step on the GOV.UK tree | `studio-model-text` |
| IS2d | `away/IS2d` | The proposed link types at `/studio/model/proposals`, GOV.UK only (a Default twin owed for 0.7.5) | `studio-model-proposals` |

Every part was built red first: its acceptance tests were committed failing before the build. Each part's checks are green
through `~/osprey-d246/d246_ns.sh`, as its report records. Every planted fault in each brief's table was run against the real
file through `~/osprey-d246/studio_tools/plants.py`, which plants, runs and restores.

## The owner's questions

INDEX.md's owner's questions (O1 to O3) concern IS5d5, IS5f1 and plan scope beyond parity. None is in these six parts:
- **Built to the recommended option because a question stopped only the merge:** none.
- **Skipped because a question stopped the part's start:** none.
- **X3, X4, X6 and X7 were not built.** GS1's page shows the live model and no make-live, as the Default page does.

Every in-brief question was answered by the brief's (a), as each report says. No security question arose that needed a
choice between readings.

## Choices of my own, which the conductor or the owner may want another way

1. **The routed-rows pins (GS3).** Seven tests pinned the exact list of FUNCTIONS rows carrying a route:
   - `test_tree_parity.py`;
   - the help, admin-people, cases, pack-trends, document, boards and alert-queue scenario tests.

   Closing `studio-releases` turned all seven red, and every later row would have to edit them again. Each now holds a rule
   instead: a routed row's route is listed, and Help's row carries `/help`. The simplest alternative is to add each new route to
   all seven lists.
2. **A closed row's status (GS2).** `studio-dataset-map` keeps "built" with its route, where the other closed rows say
   "planned". One convention may be wanted.
3. **SF7 on GOV.UK (GS0, then GS3).** The frame alone has no right-gated action. GS0 proved the `gated` macro on a throw-away
   place, and GS3 moved the proof onto Releases' Export.
4. **HP8's GOV.UK half (GS1).** Since every real page now names the GOV.UK tree, the half reads the Default-only pages from the
   list, which is now empty. HP7's last case carries the point meanwhile.
5. **IS2d's banner is held in the session**, as the cases page holds its own, never in the address.
6. **IS2d drops the frame's proposals count on a refused page.** The real `needs-you` counts only for a holder of the right.
   My fake counted for anyone, a fake more permissive than the dependency, so the page removes the count whatever `needs-you`
   answers.

## Owed by others, and notes

- **Default twins for 0.7.5:** IS2d only, as INDEX.md lists. GS0 to GS3 and F1 owe none.
- **`graphify update .` was not run:** there is no `graphify` on this account.
- **The D246 wrapper's `TMPDIR` sits under a dot-named folder**, so the two asset traversal probes fail there, as earlier away
  reports found. The checks script gives vitest a plain `TMPDIR`, and with it both pass.
- **BD26 (`boards-write.test.ts`) failed once under full-suite load on F1's first run.** It passed alone and on every later
  run.
- **Scenario MP, inserted after MS, moved the first `| GOV.UK |` of spec/08 into MP.** One plant in
  `test_govuk_help_scenario.py` had anchored on that first occurrence, so IS2d re-anchored it on Help's own row.
- **The forbidden files are untouched across the stream:**
  - `OspreyFlow_Core/Makefile` and `.github/workflows/ci.yml`;
  - `spec/06_DECISIONS.md` and `spec/ADR_RESERVATIONS.md`;
  - `osprey.yaml` and `data/`;
  - `slices.tsv`.

  No diff for the owner was needed.
- **The `spec/08` sections:**
  - Scenario S, DM and MS were edited in place;
  - Scenario MP was added directly after MS, before HP;
  - none was added at the end.

## What the Mac's verifier should look at first, across the stream

1. **F1's `placesOf` and `pagePaths` in `app.locals`.** Every later part's links depend on them, both tabs and links in.
2. **The pins changed outside each brief's own files**, which each report lists:
   - the routed-rows rule (GS3);
   - HP7 and HP8;
   - `test_functions_yaml.py`'s dataset map lines (GS2);
   - `test_model_step_scenario.py`'s row list (GS1, IS2d).
3. **IS2d's decision POST:** the exact body sent, the refusal mapping by status and `error`, and the session banner.
4. **The order of merge.** Each branch carries the one before it, so they land F1, GS0, GS3, GS2, GS1, IS2d. Each later part
   edits tests the earlier parts wrote, as its report says.
