# DOC2 unit report: GR1f1, GR1f2, GR1f3 and I11 (30 November 2026, away review on the server)

Branch `catchup/docs-f`, made from origin/main `d0027a2a4` (GRAPH1b merged), with `away/GR1f3` merged in at `87b3ca559`. Nothing was
pushed, rebased or merged to main. No container was started. None of the owner's files was edited, and nothing under `osprey.yaml`
or `data/` was staged. Reviewed under the owner's rule of 29 November: a part is held only for something that stops the release
installing, starting or upgrading, or stops a part doing its job.

## The parts, in order

| # | Part | Tip | Built on | State in this unit |
| --- | --- | --- | --- | --- |
| 1 | **GR1f1**: a case's settings and access as a GOV.UK page, read-only, `/cases?case=<id>&settings=1` | `away/GR1f1` (in `away/GR1f3`) | origin/main `ee0ab51af` (GR1d merged) | **in, green** |
| 2 | **GR1f2**: changing who can open a case | `away/GR1f2` (in `away/GR1f3`) | `away/GR1f1` | **left out: a stop report, nothing built.** It stopped before any code at its question 6 (the last Author grant). Only its report comes in with the merge. |
| 3 | **GR1f3**: changing what a case reads, as a scripts-off form on the settings page | `away/GR1f3` | `away/GR1f2` | **in, green** |
| 4 | **I11** | none | none | **No part.** No branch (`git branch -a`, every ref) and no away report holds a part named I11. In `git log --all --grep I11`, I11 is only ADR-152's invariant: one copy of moved logic, and the workspace's suite and budget unchanged before and after. Other parts cite it (GG2c, GG2d, GG2f1a, GG2g3, GG3c, GA1e). There is nothing to merge or review under that name. |

Three tips. No split is needed.

## Acceptance commands (the union)

From `OspreyFlow_Core`, through `~/osprey-d246/d246_ns.sh` at nice 19 with `REPO` set:

```
cd apps/pages && npx vitest run test/govuk/case-settings.test.ts test/govuk/case-datasets-change.test.ts
.venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees
npm run typecheck
cd apps/pages && TMPDIR=<a plain folder> npx vitest run
# and from the parts' reports, not run in this review:
npx playwright test --config test/govuk/playwright.config.ts keyboard/ scripts-off/   (apps/pages)
npx vitest run src/investigation   (apps/workspace)
npm test --workspace packages/glass-shared; npm run lint; node scripts/no_react_check.mjs; .venv/bin/ruff check .
.venv/bin/python -m pytest -q ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py
```

Results in this review:
- the parts' own tests: **27 of 27 passed**;
- glass_trees: **2,068 passed, 24 skipped**;
- typecheck: clean;
- the page service: **1,530 of 1,533 passed**. The three red ones (`pack-trends.test.ts` TS6, `saved-view.test.ts` GV3,
  `view-matrix.test.ts` GV19) are in no file this unit changes, and pass alone (48 of 48): load timing.

## Fixed

- The merge's one conflict, `spec/08_ACCEPTANCE_SCENARIOS.md`, kept both sides whole: main's Scenarios MP and AC, then Scenario CS
  under the stream's wider heading (`87b3ca559`). Every other shared file merged cleanly.
- Nothing else. No test, page or route was broken.

## For the backlog

- The page service's large-list cases (`saved-view` GV3, `view-matrix` GV19) and `pack-trends` TS6 time out under a full loaded run,
  and pass alone. GR1d's census case in `case-views.test.ts` showed the same at 5,077 ms (the stream report).
- `assetsTraversal.test.ts` and `foundation.test.ts` fail under the wrapper's dot-named `TMPDIR` and pass with a plain one. This
  is the wrapper, not the probes, but the wrapper could set a plain `TMPDIR` itself.
- GR1f1 E: a team the access answer does not name is drawn as "Team: <id>", so an internal id is on the page. Name it, or say "a
  team" instead.
- GR1f1 B: `SETTINGS_CENSUS` is its own list, apart from `casesWords.ts`'s `CENSUS`, against the brief's case 10. The precedent is
  sound, but the brief's wording should follow it.
- The keyboard and scripts-off Playwright runs, and the workspace's whole suite, were not re-run in this review. The parts' reports
  give them as green on their own base.
- `graphify update .` was not run: this account has no `graphify`.

## Access

- GR1f1 A: a reader without the right to investigate gets the 404 page for a case's page (CS7), but can open that case's settings
  page at its address. They see only what the Conduit sends them (the name, their level, the domains and the datasets, which the
  case list already shows them), never the grants. It is built as the brief ruled.
- GR1f2 Q6, not built: on today's Conduit, nothing refuses removing or lowering a case's last Author grant by a hand-sent `PUT` or
  `DELETE`. It is open on the React panel's route today. GR1f2 adds no new way in.

## For the owner

1. **GR1f2 Q6, the last Author grant (security).** Until this is answered GR1f2 stays unbuilt. The options:
   - (a) the React panel's rule: no Remove and no lower level offered for the last Author grant (the builder's recommendation);
   - (b) offer them, with a warning;
   - (c) a Conduit guard, which is an ADR-052 §4 amendment and a security part of its own.
2. **GR1f1 A, the settings page without the right to investigate.** The options:
   - (a) keep it as built for 0.7.0 (the builder's recommendation);
   - (b) read the brief as a second read on the settings page, so CS7's gate holds on every page of a case: one line in
     `drawSettings`, with CS68 and CS69 widened.
3. **"I11" in this unit's list.** No part of that name exists. If he meant a part, it needs naming. Otherwise it is the invariant
   the parts above satisfy, and nothing waits for it.

No diff is left for him.

## What the unit waits for

Nothing of its own. GR1f1 and GR1f3 can merge from this branch. GR1f2 waits for the owner's answer to Q6, and nothing waits for
"I11".

**Whether DOC1a can merge:** **yes, once this unit has merged.** `catchup/docs-a` already holds `away/GR1f3` whole (through
GR1g1's merge, `1988c043e`), and `away/GR1f3` is the only tip this unit takes. With DOC2 on main, nothing in DOC1a is left
unreviewed from these four. GR1f2 has no code to wait for, and no I11 part exists.
