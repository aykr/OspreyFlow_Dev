# GR1f3 away report: changing what a case reads, as a scripts-off form on the settings page (29 November 2026, D246 away build)

Branch `away/GR1f3`, cut from `away/GR1f2`. That branch is GR1f1's work plus GR1f2's stop report: **GR1f2 stopped before any code**,
at its owner's question 6. Nothing was pushed or merged, and `main` is untouched. Every test ran through
`REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh …` from `OspreyFlow_Core`, at nice 19. No container or stack was started. All
data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No decision record changes.

**State: built, with the frozen checks green. No question of the owner's kind arose. One departure from the brief's order, because
GR1f2 is stopped (A below).**

## What it was built from

- The brief `slices/GR1f3.md`, every question (a) on the owner's standing word (D274; its row in `slices.tsv`). None of its
  questions is of the owner's kind: its owner-side options are the (b)s (an amendment, a wider scope), and none was taken.
- **Re-read against this tree.** The brief's facts hold. The lines have moved:
  - `PUT /v1/investigations/{id}/datasets` is `set_case_datasets_route` (`services/api/app.py`, about line 4372):
    `require_right(SHARE_CASE)`, then the Author gate, then the body (`CaseDatasetsRequest`, 1 to 100 ids), then the 409
    `home_case_kept` before anything is written, then `_one` and the unit/kind check, each the one 422 `dataset_refused`.
  - The route answers `of_case`: the datasets the case now reads.
  - `GET /v1/datasets` sends the caller's unit's sources and composites by name, and none to a caller holding no right.

## What was built

On the settings page (`/cases?case=<id>&settings=1`, GR1f1's), under "Data this case reads", **for the case's Author holding
`share_case`** (React's `canChangeCase`):
- **The form:**
  - a heading "Change what this case reads";
  - GOV.UK radios in a fieldset with a legend, one for each dataset `GET /v1/datasets` sends, in its order, each by `datasetLabel`
    (a composite also ", a composite of 3 datasets"), the one the case reads checked;
  - the dataset's id in a radio's value alone; a radio's `id` is its place in the list;
  - the sentence "Everyone who can open this case will read the dataset you choose instead. Nothing is deleted.", and a button.
- **The write:**
  - the form posts to `/cases` with `_csrf`, `action=datasets`, `case` and `dataset`;
  - the server sends one `PUT …/datasets` with exactly `{"dataset_ids": [<id>]}`;
  - then a 303 back to the settings page, which says once "This case now reads <name>." with the name **from the route's answer**;
  - an answer it cannot read says "What this case reads has changed.";
  - the sentence is carried in the session, never in the address.
- **Refusals, each in the page's words, on the settings page drawn again from its own reads:**
  - no choice, an empty one or two: "Choose one dataset." (422, nothing sent, linked to the first radio and said beside the choice);
  - 409 `home_case_kept`: "This case is its dataset's home case, so it keeps reading that dataset.";
  - 422 `dataset_refused`: "That dataset is not one this case can read.";
  - 403: "Only the case's Author can change this.";
  - any other code: "Nothing was changed.";
  - a 404, or a refusal for a case the reader may not open: the 404 page of the case's own read, so no oracle;
  - a write that fails or is not answered: 502, "…could not be changed just now. Nothing has changed.…".
- **The domain models** are never offered, and no call carries `domains`.
- **The reads.** The settings page now reads `GET /v1/me/rights` as its fifth read, after GR1f1's four, and `GET /v1/datasets`
  once only when the form is offered. Rights that cannot be read offer nothing, and the Author is told so. A failed
  `GET /v1/datasets` is the "could not be read" page.

## Commits, in order

| Commit | What |
| --- | --- |
| `1e90d19b8` | **Written first:** Scenario CS rows CS74 to CS85, three paragraphs, and GR1f1's CS67 and CS69 and its paragraph widened for the rights read and the one form. |
| `0da0f0aa7` | **Red:** `case-datasets-change.test.ts`; the fixture's `PUT …/datasets` in the route's order; GR1f1's test widened (five reads, the PUT now modelled); the scenario test's change rows, prose, input census (`CaseDatasetsRequest`) and plants; the change's words. |
| `d22defc55` | The page: `cases.ts` (`drawSettings` with the rights and datasets reads and the redraw, `datasetsPost`, the POST's routing), `case-settings.njk` (banner, error summary, form), `cases.njk` (the failed write's page), `FUNCTIONS.yaml`'s ids, the keyboard reader holding `share_case` (`casesServer.ts`), CK11 and CO7. |
| `6a44013ce` | One test list typed for the strict typecheck. |
| this commit | This report. |

## The red run and the green run

**Red** (after `0da0f0aa7`; log `~/cases-tmp/GR1f3_red.log`):
```
REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh sh -c 'cd apps/pages && npx vitest run test/govuk/case-datasets-change.test.ts test/govuk/case-settings.test.ts; cd ../.. && .venv/bin/python -m pytest -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py'
```
- vitest: **12 failed, 15 passed**. CS74 to CS78, CS80 and CS83 to CS85 failed on the page with no form. GR1f1's CS63, CS64 and
  CS69 failed on the fifth read.
- Three cases were green before the build, each for its own reason:
  - CS79: no form offers `domains`, before the form as after it;
  - CS81: the anti-forgery check already refused;
  - CS82: it tests the fixture alone.
- pytest: **25 failed, 67 passed**.

**Green** (after `6a44013ce`; log `~/cases-tmp/GR1f3_green.log`, with typecheck rerun after its one fix):
```
REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh sh -c '
  cd apps/pages && TMPDIR=/home/ospreyflow_build/cases-tmp/tmp npx vitest run;
  npx playwright test --config test/govuk/playwright.config.ts keyboard/ scripts-off/;
  cd ../workspace && npx vitest run src/investigation; cd ../..;
  npm test --workspace packages/glass-shared; npm run typecheck; npm run lint; node scripts/no_react_check.mjs; .venv/bin/ruff check .;
  .venv/bin/python -m pytest -q ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/test_ui_words_check.py \
    ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py'
```

| Check | Result |
| --- | --- |
| pages vitest, with `csrf.test.ts` | 57 files, **1,236 passed** |
| keyboard and scripts-off | **53 passed** |
| workspace `src/investigation` | **126 passed** |
| `glass-shared` | **475 passed** |
| typecheck | 0 errors (one test list typed, `6a44013ce`) |
| lint | clean |
| `no_react_check` | PASS |
| `ruff check .` | All checks passed |
| Python gates | **2,288 passed**, 24 skipped |

The two asset traversal probes need a plain `TMPDIR` inside the wrapper, as in GR1f1's report (the wrapper's dot-named one breaks
them). They touch no file of this part.

### Planted at the real call site (rule 15)

`~/cases-tmp/plants_gr1f3.py` sits outside the checkout. For each plant it changes one thing in the real `cases.ts`,
`caseSettingsWords.ts` or `case-settings.njk`, runs `case-datasets-change.test.ts`, and writes the file back byte for byte. `git
status` was clean after, and a clean run after the plants was green. **All 23 went red on the cases they name** (log
`~/cases-tmp/plants_gr1f3.log`):
- **The write (CS74):** a second field sent; the banner from the posted id; the banner said twice; no 303.
- **The radios (CS75):** the current one not checked; an id out of a label; a radio's id the dataset's id.
- **Two ids sent (CS76).**
- **The refusals:**
  - the home case's refusal in the Conduit's words (CS77);
  - the dataset refusal as could not be read; an unforeseen refusal in the Conduit's words (CS78);
  - a refused hand post drawn as could not be read (CS80).
- **Who is offered the form (CS80):** offered on the level alone; offered on the right alone; unread rights not said.
- **The reads and writes (CS83):** a second datasets read; a failed datasets read drawn as nothing to choose; a failed write
  claimed done.
- **The template:**
  - the radios out of their fieldset; a radio with no label (CS84);
  - the change's sentence left out (CS75);
  - the problem not said beside the choice (CS76);
  - a domains field (CS79).

**Planting found two weak spots in my own test, both fixed before the green run:**
1. The "radios sorted" plant could not go red against the fixture's own answer, which the store already sorts by name. It now runs
   on an answer the route sent in another order (CS85).
2. Plant 18's first anchor also matched a line in the saved views' handler, so the script refused it. Its anchor is now unique, and
   it went red on CS83.

## Questions, and what I chose

None of the owner's kind.
- **A. Built ahead of GR1f2** (ordering; my choice).
  - GR1f3's brief waits on GR1f2 for two things: the settings page's write pattern, and its `GET /v1/me/rights` read. GR1f2 is
    stopped at an owner's question.
  - GR1f3 sets up both itself:
    - the rights read, the fifth, which GR1f1's brief already anticipated;
    - the POST, then the 303, with the session banner and the redraw with a problem.
  - When GR1f2 is built it adds its forms to them, and its scenario rows take the next free ids after CS85.
- **B. The heading and button words** (wording; my choice). "Change what this case reads" for the part, and "Change the dataset"
  for the button.
- **C. A failed `GET /v1/datasets` fails the whole page** (502), as a failed views read does on the case's page (GR1d's ruling). It
  is never drawn as "no dataset to choose".
- **D. Rights that cannot be read** offer nothing, and only the case's Author is told so: "Whether you can change this case could
  not be read just now, so no change is offered." This is GR1a's rule for New case. React offers the change while the rights are
  unknown, but a page offering a form the route may then refuse is worse with no script to take it away.
- **E. An answer the page cannot read after a 200**: the change was made. The page says "What this case reads has changed." with no
  name, as GR1b treats a 201 it cannot read.
- **F. Two ids posted by hand** are never sent: "Choose one dataset.". The route would refuse them, so nothing is lost.

## What the Mac's verifier should look at first

1. **`server/cases.ts`, `datasetsPost`:**
   - the body built only by `changeBody`;
   - each refusal drawn again from the settings page's own reads (so a refusal for a case the reader may not open becomes the 404
     page);
   - the banner taken from the route's answer.
2. **`drawSettings`'s reads:**
   - the rights read after GR1f1's four;
   - `GET /v1/datasets` only for the Author holding `share_case`;
   - the banner shown only on a GET render of its own case.
3. **`casesPost`'s routing:** `action=datasets` goes to the change, and anything else still goes to the saved views' handler. A
   repeated `action` or `case` is the 404 page, and nothing is asked.
4. **GR1f1's test, widened** (`case-settings.test.ts`): five reads, plus `GET /v1/datasets` for the Author. Its fixture line for a
   `PUT …/datasets` is now 422 for an empty body.
5. **The shared keyboard fixture** (`casesServer.ts`): a third reader, "sharer", holding `share_case`, and
   `SHARER_SETTINGS_TAB_ORDER`. `withCases`' default reader is unchanged.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 in unit DOC2 (`catchup/docs-f`): `away/GR1f3` (it holds GR1f1, GR1f2's report and GR1f3), merged at
`87b3ca559`, **level with origin/main `d0027a2a4`** (GRAPH1b merged). The one conflict, `spec/08_ACCEPTANCE_SCENARIOS.md`, kept
both sides whole: main's Scenarios MP and AC, then Scenario CS under this stream's wider heading.

- Its own: `case-datasets-change.test.ts` with GR1f1's, **27 of 27 passed**; `test_govuk_cases_scenario.py` inside the glass_trees run.
- `OspreyFlow_Build/tests/glass_trees`, all of it: **2,068 passed, 24 skipped**.
- `npm run typecheck`: clean.
- The page service's suite (`apps/pages`, vitest, plain `TMPDIR`): **1,530 of 1,533 passed**. The three red ones
  (`pack-trends` TS6, `saved-view` GV3, `view-matrix` GV19) are in no file of this stream, and pass alone (48 of 48): load
  timing. Under the wrapper's dot-named `TMPDIR` the traversal probes fail, as earlier reports found.
- **Fixed:** nothing; nothing was broken.
