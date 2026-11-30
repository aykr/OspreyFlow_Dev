# GR1f1 away report: a case's settings and access as a GOV.UK page, read-only (28 November 2026, D246 away build)

Branch `away/GR1f1`, cut from `origin/main` at `ee0ab51af` (GR1d merged). Nothing was pushed or merged, and `main` is untouched.
Every test ran through `REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh …` from `OspreyFlow_Core`, at nice 19. No container or stack
was started. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No decision record changes.

**State: built, with the frozen checks green. No question of the owner's kind stopped the part. One item is noted for the owner (A
below); the part was built as ruled.**

## What it was built from

- The brief `slices/GR1f1.md`, every question (a) on the owner's standing word, and his answer of 27 November to its question 8
  (`RULINGS.md`, "GR1f1 Q8 (a)"). No newer ruling names GR1f1.
- **Re-read against this tree.** The lines the brief cites have moved, and one fact has changed:
  - **SE9h has merged.** `GET /v1/investigations/{id}/access` and `GET /v1/investigations/{id}/datasets` now write an audit row each
    (`services/api/app.py`, `get_investigation_access` and `case_datasets_route`). The access read's right is
    `require_right_recording_refusal(SHARE_CASE)`, which records the 403 too and still runs before the case's gate. Question 8 is
    moot: nothing is owed for it.
  - GR1b, GR1d and GR1e are all on main, so the case's page reads six routes (the case, the brief, the history, the list, the views
    and `GET /v1/me`) and scenario CS ran to CS61. The new rows are CS62 to CS73, inside CS's section, after CS61.

## What was built

At `/cases?case=<id>&settings=1` (question 1 (a)), linked from the case's page as "Settings and access", with the case's facts,
straight after its drawing boards' link. The page is read-only. It reads the case (its gate, first), then the list (the reader's
level), then `…/datasets`, then `…/access`, once each (question 2 (a)). It draws:
- **Data this case reads:** each dataset as `datasetLabel` names it ("Quay ledger · enron-quay", "Port composite · …0V9WB"). A
  composite also says ", a composite of 3 datasets". An empty answer is "None shown" (question 4 (a)).
- **Domain models:** the case's packs by the Studio's labels, then the shared sentence. `FROM_THE_DATASET` moved to
  `packages/glass-shared/src/investigation/cases.ts`, and `CaseDomains.tsx` now imports it (question 5 (a)).
- **Who can open this case:** "Your level" from the list. Only when the access read sends grants (to an Author), the page also shows
  "Everyone in your unit" with a level, and a table of the grants in the Conduit's order. A named grantee shows by name alone and an
  unnamed one by its account id; a team shows as "Team: <id>" (question 6 (a)).
- **The access read's 403** (no `share_case`) shows only the reader's level, and is never said as a failure (question 3 (a)).
- **Left out:** the access history (question 7 (a)) and every change.

The page and its link are the GOV.UK tree's alone. No default-tree page was built.

## Commits, in order

| Commit | What |
| --- | --- |
| `c2b2de05d` | **Written first:** Scenario CS rows CS62 to CS73, with three paragraphs: the page, who may see it, and its census sentence. |
| `6b09a7334` | **Red:** `case-settings.test.ts`, the fixture Conduit's access and case-datasets routes, and the scenario test's settings ids, prose, census, shared-sentence check and their plants. |
| `b4cf23be2` | The page: `cases.ts`, `views/caseSettingsWords.ts`, `tree-govuk/case-settings.njk`, `cases.njk` (the link and the branches), `casesWords.ts` (two readers exported, the address), the move of `FROM_THE_DATASET`, `glassShared.d.ts`, `FUNCTIONS.yaml`'s ids, and the keyboard and scripts-off walks CK10 and CO6. |
| `3905c33a6` | The shared pins of the case's page's stops (`casesServer.ts`, GR1a's CS12 and GR1d's `STOPS`) take the settings link. GR1a's fixture check now names `/tab`, since `/datasets` is modelled. |
| `2bafce8af` | One message in the scenario test reworded: `test_glass_shared_case_clients.py` refuses any mention of the workspace's old `investigation/cases.ts` path. |
| this commit | This report. |

## The red run and the green run

**Red** (after `6b09a7334`, before any page code):
```
REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh sh -c 'cd apps/pages && npx vitest run test/govuk/case-settings.test.ts; cd ../.. && .venv/bin/python -m pytest -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py'
```
- vitest: the file failed to import `server/views/caseSettingsWords.ts`, which did not exist (GR1a's and GR1d's first reds were the same).
- pytest: **31 failed, 52 passed**: the real inputs (no rows' tests, no census module, the shared sentence still in the workspace,
  the `cases-and-views` row without CS62 to CS73), and every plant whose precondition is a clean baseline.

**Behaviour-level red** is the 24 plants below, each in the real code.

**Green** (after `2bafce8af`; the log is `~/cases-tmp/GR1f1_green.log` on the build account):
```
REPO=~/away-cases bash ~/osprey-d246/d246_ns.sh sh -c '
  cd apps/pages && TMPDIR=/home/ospreyflow_build/cases-tmp/tmp npx vitest run;
  npx playwright test --config test/govuk/playwright.config.ts keyboard/ scripts-off/;
  cd ../workspace && npx vitest run src/investigation; cd ../..;
  npm run typecheck; npm run lint; node scripts/no_react_check.mjs; .venv/bin/ruff check .;
  .venv/bin/python -m pytest -q ../OspreyFlow_Build/tests/glass_trees ../OspreyFlow_Build/tests/test_ui_words_check.py \
    ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py'
```

| Check | Result |
| --- | --- |
| pages vitest | 56 files, **1,224 passed** |
| keyboard and scripts-off | **51 passed** |
| workspace vitest (`CaseDomains`, `CaseSettings`) | 12 files, **126 passed** |
| typecheck, lint | clean |
| `no_react_check` | PASS |
| `ruff check .` | All checks passed |
| GOV.UK and glass-trees Python gates (with words, copy and harness) | **2,279 passed**, 24 skipped |

**Two notes on the runs:**
- **The traversal probes.** With the wrapper's own `TMPDIR`, two probes fail: `assetsTraversal.test.ts` and
  `foundation.test.ts`. The wrapper puts `TMPDIR` under a dot-named folder, as GR1a, GG4a and GG3b recorded. With a plain `TMPDIR`
  both files pass, 32 of 32. They touch no file of this part.
- **One timeout.** In one full run, GR1d's census case in `case-views.test.ts` (CS61, "the reader fails…") hit vitest's 5 s
  default at 5,077 ms under load. That file run alone was 23 of 23, and the final full run above was green.
- **ruff on the scenario test.** Run on `test_govuk_cases_scenario.py` with Core's config, ruff gives 188 E501 (line length),
  against 164 before. CI runs ruff over Core only, where it passes.

### Planted at the real call site (rule 15)

`~/cases-tmp/plants_gr1f1.py` sits outside the checkout. For each plant it changes one thing in the real `cases.ts`,
`caseSettingsWords.ts`, `case-settings.njk` or `cases.njk`, runs `case-settings.test.ts`, and writes the file back byte for byte.
`git status` showed none of these files changed afterwards, and a clean run after the plants was green. **All 24 went red on the cases
they name** (log: `~/cases-tmp/plants_gr1f1.log`):
- **The reads:**
  - the datasets read before the case's gate (CS68, CS69);
  - the access 403 said as a failure (CS64);
  - the access 404 said as could not be read (CS69);
  - the datasets 403 said as the 404 page (CS69);
  - `settings=2` answered (CS68);
  - the access read made twice (CS69);
  - the last Author's grants kept and drawn for the next reader (CS63).
- **The words:**
  - a name ignored, the grants sorted, a team said as an account (CS62);
  - a whole ULID, a composite not said (CS65).
- **The reader and the census:**
  - a missing `grants` read as none, `egress`'s type check removed, a level outside `AccessLevel` drawn (CS70);
  - `names` moved to left out (CS71).
- **The templates:**
  - the reader's level not drawn (CS62, CS63, CS64);
  - the unit line left out, a grantee not a row header (CS62);
  - the domains sentence left out, a change offered (CS67);
  - a script (CS72);
  - an empty answer said as "reads no dataset" (CS66);
  - the settings link taken off the case's page (CS69, CS72).

**Planting found one weak plant:** the first version of "the last grants kept" referenced a map it never declared, so it crashed
everywhere instead of testing anything. It was rewritten to keep the map across renders, and then it went red on CS63 alone.

## Questions, and what I chose

None of these is of the owner's kind as the rules name them (security, a key, a decision record, widening a permission,
client-facing scope, removing what a decision record requires). **A is noted for the owner anyway.**

- **A. A reader without the right to investigate can open the settings page** (noted for the owner; built as ruled).
  - The brief's question 2 (a) and its case 8 fix the reads at exactly four, with no brief read. So such a reader, who gets GR1a's 404
    page for the case's page (CS7), gets the settings page at its address. They never reach it by a link: the case's page that links
    to it is their 404.
  - Everything it shows, the Conduit sends them: the list already shows them the case's name, level, domains and datasets by name.
    The grants go only to an Author holding `share_case`.
  - GR1d's asking page read the brief "for the same gate as the case's page", after its reviewer's finding.
  - **My recommendation:** keep it as built for 0.7.0. If the owner wants CS7's gate on every page of a case, the change is to read
    the brief as a second read on the settings page: one line in `drawSettings`, CS68 and CS69 widened, and GR1f2's count of reads
    moved with it.
- **B. The census is its own `SETTINGS_CENSUS`** (technical; my choice).
  - It sits in `caseSettingsWords.ts`, not in `casesWords.ts`'s `CENSUS` as the brief's case 10 says.
  - `CENSUS` drives GR1a's CS10 and CS11 over the case's page's six models. Putting `AccessView` and `Dataset` there would make those
    cases ask the case's page to draw fields it never reads. GR1b's `NEW_CASE_CENSUS` and GR1d's `VIEWS_CENSUS` set this precedent.
  - The scenario test holds `SETTINGS_CENSUS` to both models and to the scenario's "settings census" sentence.
- **C. The unit line with no unit-wide level** (wording; my choice). It reads "Everyone in your unit: No level unless named below".
  The brief's "No one else in your unit" is untrue when grantees in the unit are listed beneath it.
- **D. A named grantee is drawn by name alone** (the brief's case 1). The React panel shows the id beneath the name; this page does
  not draw it.
- **E. A team named in `names`** is said as "Team: <name>". Otherwise it is "Team: <id>".
- **F. A composite with no members** says no composite sentence, as `datasetChoiceLabel` does.
- **G. The datasets read's refusals.**
  - A 404 after the case's own read is the 404 page.
  - Any other refusal is "could not be read".
  - The access read is the same, but for its 403.

## What the Mac's verifier should look at first

1. **`server/cases.ts`, `drawSettings`, and the `settings` query rules in `casesGet`.** Check:
   - the order of reads;
   - the access 403 path;
   - that nothing is kept between renders (CS63);
   - that `?new=1&settings=1`, `settings` beside `delete`, and `settings` with no case are the 404 page and ask nothing.
2. **`server/views/caseSettingsWords.ts`, `accessOf`:**
   - grants drawn only when sent;
   - names used only for ids in `grants`;
   - the strict reader refusing a missing `grants`.
3. **The shared pins this part had to move** (rule 5 widened: shared, append-only lists):
   - `test/govuk/casesServer.ts`'s `CONTENTS_STOPS` (one stop added, and `SETTINGS_TAB_ORDER` added);
   - GR1a's CS12 in `cases.test.ts`;
   - GR1d's `STOPS` in `case-views.test.ts`;
   - CK5's walk in `keyboard/cases.spec.ts`;
   - GR1a's CS15 fixture line, which now names `/tab`.

   Any part merged since that pins the case's page's stops will conflict here.
4. **The move of `FROM_THE_DATASET`:**
   - `packages/glass-shared/src/investigation/cases.ts` and the index;
   - `apps/pages/server/types/glassShared.d.ts`, which gains `datasetLabel` and `FROM_THE_DATASET`;
   - `CaseDomains.tsx` and its two tests, which now import the sentence from the package.
5. **The fixture's two new routes** (`casesConduit.ts`, `settingsRoute`):
   - the right before the gate, for the access read only;
   - grants in `ORDER BY account_id` order;
   - none to a reader holding no right.

   CS73's last case holds them.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 in unit DOC2 (`catchup/docs-f`): `away/GR1f3` (it holds GR1f1, GR1f2's report and GR1f3), merged at
`87b3ca559`, **level with origin/main `d0027a2a4`** (GRAPH1b merged). The one conflict, `spec/08_ACCEPTANCE_SCENARIOS.md`, kept
both sides whole: main's Scenarios MP and AC, then Scenario CS under this stream's wider heading.

- Its own: `case-settings.test.ts` with GR1f3's, **27 of 27 passed**; `test_govuk_cases_scenario.py` inside the glass_trees run.
- `OspreyFlow_Build/tests/glass_trees`, all of it: **2,068 passed, 24 skipped**.
- `npm run typecheck`: clean.
- The page service's suite (`apps/pages`, vitest, plain `TMPDIR`): **1,530 of 1,533 passed**. The three red ones
  (`pack-trends` TS6, `saved-view` GV3, `view-matrix` GV19) are in no file of this stream, and pass alone (48 of 48): load
  timing. Under the wrapper's dot-named `TMPDIR` the traversal probes fail, as earlier reports found.
- **Fixed:** nothing; nothing was broken.
