# GS3, away build report (28 November 2026)

An away build session on the server's build account, branch `away/GS3`, cut from `away/GS0`. Built to
`process/lanes/v062/slices/GS3.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not edited).
Nothing pushed, nothing merged. **It closes the `studio-releases` row.**

## What was built

- **`studioReleases` names `trees: ["default", "govuk"]`.** It has one handler (GET export and download, POST upload, check,
  import and replace), so one set of reads, writes and refusals.
- **`tree-govuk/studio/releases.njk`** (new) extends GS0's GOV.UK frame. It draws the same view model, with GOV.UK markup
  written by hand:
  - Export is a GET form with `govuk-label` and `govuk-input` fields (name, version) and the frame's `gated` macro button.
    Its files are a `govuk-table` of download links captioned "The release's files", and the command line is in
    `govuk-inset-text`.
  - The folder is a `govuk-file-upload` with `multiple webkitdirectory`, in a multipart form whose first part is `_csrf`.
  - Then come Check the release and Import as drafts (in a `govuk-button-group`), and the replace-my-draft
    `govuk-checkboxes` with its hint and its own button.
  - A problem is a `govuk-error-summary` titled "There is a problem". A refused plan is an error summary titled "Nothing
    was written, because:".

  `RELEASE_WORDS` is unchanged. The Default template is not touched.
- **`STUDIO_WORDS.problemTitle`** ("There is a problem") added. GS0's frame summary uses it too.
- **The lists:**
  - `/studio/releases` goes at the end of `routes.yaml`;
  - the `studio-releases` FUNCTIONS row's route is `/studio/releases`. Its status stays "planned", as the other routed
    rows' does;
  - the anti-forgery check gives the GOV.UK app the Releases upload path, because `app.ts:416` reads the upload paths of
    the pages the tree serves. Nothing changed there; SR12 and its plant show it.
- **Scenario S, in place, not at the end:**
  - SR1 to SR16, SK1 to SK4 and SO1 to SO3 say "Default, GOV.UK" and name the GOV.UK tests beside the Default ones;
  - SF7's GOV.UK test is now `govuk/studio-releases.test.ts`: Export is the first real right-gated action on GOV.UK, as
    GS0's report said it would be. GS0's throw-away `studio-gated` fixture and its case are removed;
  - one intro sentence says so.

### Tests changed beyond the brief's acceptance files, and why

- **The routed-rows pin, in seven files.** These are `test_tree_parity.py:187` and the function check of the help,
  admin-people, cases, pack-trends, document, boards and alert-queue scenario tests. Each asserted the exact list of rows
  carrying a route (`["/help", "/reports"]`). Closing `studio-releases`, which this brief asks for, turns all seven red,
  and every later part that closes a row would have had to edit all seven: the shape `test_route_pins.py` forbids.

  Each now holds a rule instead: a routed row's route is a path the GOV.UK list holds, and Help's row carries `/help`. The
  tree-parity line also keeps "fewer rows routed than there are rows", so the tree still reads partial.

  The rule is shown red by the existing plants, whose expected words changed. The help plant routes `top-bar-home` to `/`,
  and the alert-queue plant routes `admin` to `/admin`; neither path is listed. **The conductor may prefer a different fix.
  The plain alternative is to edit each pin's list, a one-word change in seven files.**
- **GS0's and F1's cases that took Releases for a workspace place:**
  - `govuk/studio-frame.test.ts` SF6 now expects Releases' tab at `/studio/releases`. Its throw-away GOV.UK place moved
    from Releases to Runs, since a fixture naming `studio-releases` now collides with the real page;
  - F1's P3 expects the same;
  - GS0's GO3 follows "4 Runs".
- **HP8** drops `/studio/releases` from its list of paths the GOV.UK tree does not serve.
- **`test_studio_frame_scenarios.py`:**
  - every row runs on both trees;
  - the FUNCTIONS route check is `ROUTE_OF` (Releases' route `/studio/releases`, the frame's empty);
  - `/studio/releases` is listed once;
  - the Releases walks must press every step;
  - new plants: an SK row back on Default alone, and the wrong route on either row.
- **Test support:** `test/govuk/studioServer.ts` takes person overrides and hands the fake to the walk, and
  `test/govuk/studioReleasesWalk.ts` is new.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-releases.test.ts` (new, 26 cases). These are the Default file's 22 cases run
  on the GOV.UK app with GOV.UK markup assertions, plus four GOV.UK cases:
  - SF7 on Releases;
  - SR3 byte for byte;
  - SR12 on the GOV.UK app;
  - SR16 on the GOV.UK layout, with every control labelled.
- `test/govuk/keyboard/studio-releases.spec.ts` (SK1 to SK4, and the reminder from Releases).
- `test/govuk/scripts-off/studio-releases.spec.ts` (SO1 to SO3).
- `OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py`, changed.

### Red

Committed as `d74283ba1`. The template was written first and served by nothing: `studioReleases` was still Default-only,
`/studio/releases` unlisted, and the row's route empty.

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/govuk/studio-releases.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_studio_frame_scenarios.py'
```

- vitest: **26 failed** of 26.
- pytest: **3 failed**:
  - `test_the_real_inputs_have_no_problem`;
  - `test_the_function_rows_name_the_scenarios`;
  - `test_the_frame_s_own_route_is_listed_once`.

### Green

- vitest on the GOV.UK Releases, GOV.UK frame, HP, places and every Default Studio file: **198 passed**.
- The scenario, route-pin, functions, parity and help pytest files: **119 passed**.
- The GOV.UK Studio walks (`keyboard/studio`, `scripts-off/studio`): **15 passed**.

### Planted faults (rule 15)

I ran them with `python3 ~/osprey-d246/studio_tools/plants.py plants_gs3`, which plants, runs and restores.

| Plant | Red |
| --- | --- |
| `left_out` dropped from the export's words | SR2 |
| Import offered before a clean check | SR7, SR8, SR9, SR10 |
| the GOV.UK tree's upload paths left out of `csrfProtection` | 17 cases, among them SR6, SR11, SR12 and SR13 |
| a 404's detail shown | SR3 (both), SR11 |
| the gated button live without the rights | SF7 |
| the folder's label with no `for` | SR16 (both) |
| `/studio/releases` written as the route and not listed | HP7, HP9 and HP10 (5), and the scenario test's route check |
| the replace step left out of the page | the replace walks (2 failed) |

**Not planted here:**
- "the file taken from the form";
- "the right checked after the folder is read";
- "the version read from the form".

Each is in the handler shared with the Default tree. The GOV.UK file runs the same assertions against it (SR5, SR11,
SR9), and they are green.

### Checks

Run with:
```
REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1241 passed** |
| lint, typecheck, `no_react_check` | clean |
| pytest, the brief's 15 files | **858 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **60 passed** |
| all of `tests/glass_trees/` (beyond the brief) | **1734 passed, 24 skipped** |

The whole-folder run is beyond the brief's list. The routed-rows pins sit in files the brief's list leaves out: its first
full run had 7 failures in the admin-people scenario, and a further run found 9 in alert-queue.

## Questions

INDEX.md names no owner's question for GS3. Q1 was built as the brief's (a): **`webkitdirectory` is kept.** SO2 proves
that with scripts off Chromium sends each file's path below the folder (`webkitRelativePath`).

## What the Mac's verifier should look at first

1. **The routed-rows pins** (seven files): whether the rule is the fix the conductor wants.
2. **`tree-govuk/studio/releases.njk`** against the Default template: the same view-model fields, conditions and button
   names in the same order.
3. **SR12 on the GOV.UK app:** that the GOV.UK tree's upload path really reaches `readUploadForm`. The plant shows that
   leaving it out turns 17 cases red.
4. **The FUNCTIONS route.** `test_tree_parity` still reads partial. `/studio/releases` is the first Studio row to close.
