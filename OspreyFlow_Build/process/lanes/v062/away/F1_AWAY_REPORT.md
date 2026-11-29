# F1, away build report (28 November 2026)

An away build session on the server's build account, branch `away/F1`, cut from `origin/main` at `fa7861f67`. Built to the
brief `process/lanes/v062/slices/F1.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not
edited). Nothing pushed, nothing merged.

## What was built

A page says which Studio place (or Admin section) it is, on its own module. The frame reads the places of the pages its
tree serves. `PLACES` keeps the five ids and labels only, so no Studio page edits it again.

- `server/pages.ts`:
  - `PageModule.place?: { area: "studio"; id: StudioPlace } | { area: "admin"; id: string }`.
  - `registerPages` refuses in words, per tree:
    - two pages that claim one place ("two pages claim the Studio place "runs": … and …");
    - a Studio id that is not one of the five;
    - an area that is neither `studio` nor `admin`.
  - A Default page and its GOV.UK twin naming the same place are allowed.
  - `placesOf(pages, tree, area)` gives each place's page path in that tree, from the list alone.
- `server/app.ts`: `createApp` keeps `app.locals["places"]` (`{ studio, admin }`) once, from the pages it was given.
- `server/views/studioWords.ts`: `PLACES` loses `path`; `placeHref(path | undefined, caseId)` takes the path it is given.
- `server/studio.ts` (`loadFrame`): each tab's path comes from `app.locals["places"]`. A place with no page **in this tree**
  goes to the workspace. `opensModel` follows the same rule.
- Named places:
  - `studioModel` is `model`;
  - `studioReleases` is `releases`;
  - `adminPeople` is `{ admin, "people" }`.
- The Default tree's pages are unchanged byte for byte. SF6, DM10 and MS16 stay green with no edit.
- Test support: `test/support/studioWorld.ts` takes optional `pages`, `tree` and `viewDirs`.

**One pin moved, which the brief did not name:** `tests/glass_trees/test_model_step_scenario.py::test_the_page_is_the_function_row_and_is_registered`
read Model's path from `PLACES` (`path: "/studio/model"`). It now reads `place: { area: "studio", id: "model" }` from
`model.ts`, and Model's label line from `PLACES`. The brief's "SF6, DM10, MS16 and the keyboard specs stay green with no
edit" holds: those are vitest and Playwright cases, and none was edited.

## Acceptance tests and their red run

- `OspreyFlow_Core/apps/pages/test/server/places.test.ts` (new): P1 to P7, the brief's cases 1 to 7.
- `OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py`: four new cases, the brief's 8 and 9:
  - case 8: the real `PLACES` has no path, plus its plant;
  - case 9: two places side by side, in either order;
  - the conflict F1 removes.

Red, on main's code with the tests added (commit `d797af327`):

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/server/places.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py'
```

- vitest: **7 failed, 1 passed** of 8.
  - P1, P1b and P6 fail with `placesOf is not a function`.
  - P2 and P3 fail because a tab ignores a page's place.
  - P4 and P5 fail with "expected function to throw".
  - P7 passes, as it must: it is the no-change access case, and its planted fault is below.
- pytest: **5 failed**, the five new cases:
  - the plant's anchor is not in main's `PLACES`;
  - main's `PLACES` has `path`;
  - the conflict case finds nothing to conflict on main's shape.

## The green run

The same command after the build (`46a8dde26`): **8 passed** and **22 passed**.

### Planted faults (rule 15), each at the real call site

I ran each plant with `python3 ~/osprey-d246/studio_tools/plants.py plants_f1`. Each changes one thing in the real file,
runs `places.test.ts` through `d246_ns.sh`, then restores the file.

| Plant | Red |
| --- | --- |
| `placesOf` ignoring `tree` | P1 (GOV.UK-only place) and P3 |
| the place check made across trees | P4, P6 (twins refused) and P3 |
| any Studio id taken | P5 |
| a place read that calls the Conduit (`/v1/me/places`) | P7 |
| `path: null` put back on `PLACES`' Runs line | `test_the_places_check_is_red_for_a_path_put_back_on_one_line` |
| a branch that also edits `studioWords.ts` | `test_two_studio_places_that_also_edit_places_conflict` (git stops on `studioWords.ts`) |

### Checks

The brief's list, run with `REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh ~/osprey-d246/studio_tools/checks.sh`.
The script runs, from `OspreyFlow_Core`:
- `npm test --workspace apps/pages`;
- `npm run lint` and `npm run typecheck`;
- `node scripts/no_react_check.mjs`;
- the brief's pytest files;
- `uv run --frozen ruff check .`.

Results:
- `npm test --workspace apps/pages`: **1192 passed, 2 failed**. The two failures are the asset route's traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`). They are the wrapper's: D246's `TMPDIR` is under a dot-named folder, as
  GR1a, GR4a, GG3b and GG4a found. With `TMPDIR` set to a plain folder in the same namespace, both files pass, 32 of 32. The
  checks script now sets that plain `TMPDIR` for vitest.
  - On the first full run BD26 (`boards-write.test.ts`) also failed once under load. Run alone it passed 17 of 17, and on
    the second full run it passed. It touches no file of this part.
- lint, typecheck and `no_react_check`: clean.
- pytest, the brief's 15 files: **849 passed**.
- ruff: clean.

## Questions

None of F1's questions is the owner's kind, and INDEX.md names none for F1. Both were built as the brief's (a):
1. **Where a place is said: on the page's module.** It rides on the union-merged `pageList.ts`, and no new list is added.
2. **Admin in this slice: the field, the check and `adminPeople`'s own section.** No page draws Admin places yet (AD3c will).

## What the Mac's verifier should look at first

1. **`loadFrame`'s tabs** (`server/studio.ts`, around `placesOfApp`):
   - a tab's path now depends on the app's tree. P3 shows a GOV.UK app with no GOV.UK Model page sends Model to the
     workspace with `data-opens-model`, and Releases to the workspace too;
   - GS0 relies on this for the GOV.UK frame.
2. **The per-tree place check** (`checkTree` in `pages.ts`), and that a Default page and its GOV.UK twin are allowed (P6).
3. **The moved Model pin** in `test_model_step_scenario.py`. It is the only test edited outside the brief's two files.
4. **`test_page_lists_merge.py`'s `_branch`** now commits with `git add -A`, so a branch can add its own module file. The
   older cases are unchanged in what they edit.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`** (`git merge --no-edit origin/main`, merge commit `421bb1d99`). **No conflicts.** Main
  had not touched `studioWords.ts`' `PLACES`, so no new place needed moving onto a module (the brief's IS4a note does not
  arise yet).
- **Tests and checks**, all through `d246_ns.sh` at nice 19, from this worktree (`~/away-cu-studio`):
  - `places.test.ts`: **8 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1244 passed, 2 failed** on the full run: AP4
    (`admin-people.test.ts`) and BD31 (`boards-write.test.ts`), both under load. Run alone straight after, the two files
    pass **35 of 35**. Neither file is F1's; AP4's page is the one F1 gave a `place`, and the place is not what AP4 checks.
  - lint, typecheck, `no_react_check`, ruff: clean.
  - the brief's 15 pytest files: **869 passed**.
  - `citation-check` (3420 files, every cited path exists), `ui-words-check` and its test (8 passed), `design-check` (and
    `colour_drift_check`, keycloak theme 31 passed, 2 skipped), `route-coverage-check` (435 routes, no drift),
    `test-file-coverage-check` (1323 files, no drift): all exit 0.
- **Review against the brief.** Every acceptance row 1 to 9 has a test (P1 to P7; the four merge cases), each with its plant
  recorded above. P7 is the access-control case and checks the exact set of Conduit reads. No new test walks a folder (no
  `scan_map.tsv` row needed), no fixed port, no scenario section (the brief says none), no on-screen "Pipeline" added.
- **Finding 1 (nit), fixed in `2d35ba3d4`:** `placesOf`'s doc comment sat above the `Places` type, so it documented the type.
  Moved onto the function. No behaviour, so no red test.
- **Still open:** nothing.
