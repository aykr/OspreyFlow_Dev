# CK1, away build report (28 November 2026)

An away build session on the server's build account, branch `away/CK1`, cut from `away/IS2d` (`c02760ea0`) as the owner's
instruction says: not from IS5b2, so neither Sources part is on this branch. Built to
`drafts/studio:…/drafts_2026-11-28/studio/CK1.md`. Nothing pushed, nothing merged into main. **It closes the `studio-checks` row:
its route is `/studio/load-rules` and its scenario CH1 to CH10. A Default twin is owed for 0.7.5.**

## What was built

### The page

`server/loadRules.ts` (new) is the module `loadRules`: id `studio-checks`, path `/studio/load-rules`, GET and POST,
`trees: ["govuk"]`. Its import and its module are each on a line of their own in `pageList.ts`, last, as hand-back 66 has it. The
template is `tree-govuk/studio/load-rules.njk` (new), in GS0's frame with **Pipelines as the open place**.
- It names **no place** of its own. The Pipelines place is IS4a's page (F1), and the scenario test fails if a `place:` appears.
- The frame's Pipelines tab still goes to the workspace, as it did.

- **`GET /studio/load-rules?case=…`, no pipeline:**
  - the dataset's pipelines from the frame's registry, as links, through the dataset map's own `mapRows` (DM7's filter: this
    dataset, no previous version);
  - a refused registry gives the one sentence; one that cannot be read is an alert;
  - no read of any pipeline's rules.
- **`GET …&pipeline=<id>`:**
  - one read of `GET /v1/investigations/{case}/ingest/recipes/{id}/checks`, as the person;
  - "Back to the pipelines", the heading "Load rules" with the pipeline's name (from the registry), React's intro, and React's
    not-chosen sentence while `chosen` is false;
  - a GOV.UK table (caption "Rules this pipeline may be checked by", React's `aria-label`) with React's four columns, Apply, Rule,
    Runs and A hit here. In each row:
    - Apply: a labelled checkbox, "Apply {name}";
    - Rule: the name, then the scope, severity and pending words, then the rule's words;
    - Runs: React's run words;
    - A hit here: radios ("loads with an alert", "holds the rows for review") for a rule that `can_hold`, else React's "loads with an
      alert (it runs after commit)".
  - The starting choice is React's `initialChoice`: before anything is chosen every rule is ticked; after, only what was chosen.
  - A whole-deployment rule's box is checked and disabled, tied by `aria-describedby` to its "Whole deployment · applies to every
    pipeline" line. If its author set it to hold, its radios are disabled on the hold.
  - With no rule offered: React's "No rule of this case or the deployment judges loads yet.", with no table and no Save.
  - *Save the load rules* is GS0's `gated` button: real and disabled with `whyNot`'s reason where the person lacks
    `edit_pipelines`.
- **`POST /studio/load-rules`** (`_csrf`, `case`, `pipeline`, each `apply` ticked, each `hit-<rule>`):
  - it reads the step again, then `PUT`s exactly `{"checks": checksToSend(view, choice)}`. This is React's function, re-expressed:
    - the ticked rules the step offers;
    - a rule that cannot hold always as an alert;
    - **a whole-deployment rule only when its hit is to hold here** (see Questions 1).

    A rule the form names that the step does not offer is never sent, and nor are the token or the case.
  - On a 200: React's "Saved: N rule(s) attached to this pipeline. Run Test to see the alerts its sample would raise." goes in the
    session (`loadRulesSaved`, for that case and pipeline), then a 303 to the pipeline's page, which says it once.
  - **Refusals:**
    - a 401, 403 or 404: one sentence, with nothing of a rule;
    - 422 `checks_refused`: the store's `message`, in an error summary, with the ticks and hits kept;
    - any other 4xx (a composite's or a drawn dataset's case, 409): the Conduit's `detail`, the ticks kept;
    - 5xx or unreachable: "Saving the load rules could not be carried out just now. Nothing was changed. Try again in a few
      minutes.".

The words are in `server/views/loadRulesWords.ts` (new). They are React's except the title, the pipelines list's three sentences,
"Back to the pipelines", the no-dataset sentence, the unreadable sentences and the two refusal subjects ("Reading the load rules",
"Saving the load rules").

### The fake Conduit

`test/govuk/loadRulesConduit.ts` (new) answers both routes, hooked into `fakeConduit.ts` with one call. It refuses in the real
order, which FastAPI fixes:
1. the right `edit_pipelines`;
2. the case's gate at the editor's level: 404 `investigation_not_found`, or 403 with `InsufficientAccessError`'s real words for a
   viewer. For the `PUT`, `NoLoadingInACompositeCase` then refuses a composite's case (409, the case's words) or a drawn dataset's;
3. the recipe's gate (404 `studio_recipe_not_found`, alike for none and another unit's);
4. the body as `LoadChecksInput` (`extra="forbid"`, at most 100, FastAPI's 422 list);
5. `check_choice`, as `services/api/load_checks.py` words it (not offered, a hold after commit, twice).

`seedLoadRules(person, recipe, rules, record, atSave)` holds a pipeline's offered rules. `atSave` models rules that change between
the page's read and its save (a rule retired meanwhile). That is the only way the page's save can meet `checks_refused`, because
the page sends only what the step offers.

### Scenario CH

Scenario CH is **directly after Scenario C, before DM**, as INDEX.md places it. It has ten rows. CH8 (anti-forgery) and CH10
(scripts off) are the page's own duties. `tests/glass_trees/test_govuk_studio_load_rules_scenario.py` (new) holds CH in step with
eleven plants of its own:
- the rows, the page tests and the cited words;
- the row's ids and route;
- the module's id, path, methods and tree, and that it names no place;
- the page on its own line, and the route once;
- no "recipe", "target model" or "Checks on load".

It is in `test_route_pins.py`'s `SCENARIO_TESTS` (one line). `test_functions_yaml.py`'s `KNOWN_WITHOUT_SCENARIO` drops
`studio-checks`, as that list asks a slice that writes a scenario to do.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-load-rules.test.ts` (new): CH1 to CH8.
- `test/govuk/keyboard/studio-load-rules.spec.ts` (CH9) and `scripts-off/studio-load-rules.spec.ts` (CH10). Both run the walk
  `test/govuk/studioLoadRulesWalk.ts`, which uses keys only, no mouse:
  1. open the pipeline from the list with Enter;
  2. Tab to the first rule's checked radio and press ArrowDown to "holds the rows for review";
  3. Tab to the after-commit rule's box and press Space to leave it off;
  4. Tab passes the disabled whole-deployment box to its hit;
  5. press Enter on Save, and check the body sent and the banner.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py` (new).

### Red

Committed as `d6b49bb18`, with no page, no route and an empty row. The log is `~/osprey-d246/studio/CK1-red.log`.
- vitest: **7 failed, 1 passed**. CH8 passes on the base, because the anti-forgery check refuses any POST before a route is matched.
- pytest: **6 failed, 36 passed**:
  - the real inputs;
  - the route once;
  - the module plant;
  - the forbidden-words plant;
  - the two route-pin cases.

While building, the test's refusal sentence changed from "The load rules are not available…" to "Reading the load rules is not
available…", because `refusalWords` says "{subject} is not available".

### Green

Commits `df5f3001b` (the page) and `770f240b0` (CH6 tightened; see the plants).
- `studio-load-rules.test.ts`: **8 passed**.
- Walks: **2 passed**.

### Planted faults (rule 15)

Run with `PLANT_WT=away-studio2 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_ck1`. The output is in
`~/osprey-d246/studio/CK1-plants.log`.

| Plant | Red |
| --- | --- |
| the not-chosen sentence dropped | CH1, CH5 |
| a hold sent for a rule that cannot hold | CH2 |
| the always-applying rule left off | CH3, CH5 |
| the whole-deployment rule sent with an alert | CH2, CH3, CH5 |
| a table drawn with no rule | CH4 |
| `checks_refused` said as "try again" | CH5 |
| the ticks lost after a refusal | CH5 |
| the recipe's 404 told apart from the case's | CH6 |
| the registry shown unfiltered | CH7 |
| the save skipped on the page's guess of the rights | CH6 (after the fix below) |
| a hit's label not tied to its radio | both walks (2 failed) |

**One plant first stayed green, and the test was at fault.** "The save skipped on a guess" did not go red: CH6 counted the
Conduit's calls across the whole test, so the page's earlier GET satisfied it. CH6 now clears the calls before the forged save and
expects exactly one read, made as the person. The plant, moved to before that read where a real skip would sit, is red. That is
commit `770f240b0`.

### Checks

```
REPO=$HOME/away-studio2 nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_load_rules_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1312 passed** (61 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest (the Studio list, the two scenario tests) | **903 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **85 passed** |

These ran before CH6 was tightened. After it, `studio-load-rules.test.ts` is 8 passed again. The change touches that one file.

## What was not done

- Writing a rule (Monitoring's), the alerts a sample would raise (Verify, IS5g1) and Publish (IS5e1 onwards), as the brief scopes.
- **A link to this page from each pipeline**: that is IS4a's page, not built.
- **The Default twin** (owed for 0.7.5).
- FUNCTIONS' `slice` field still says "R3 (H)". The brief's build id IS5 belongs to `slices.tsv`'s row, which is not edited.

## Questions

INDEX.md names no owner's question for CK1. Both of the brief's were built as (a):
1. **CH is written from the React screen**: C1 and C3 stay Scenario C's.
2. **The build is IS5.**

**For the conductor, and one the morning should look at (not the owner's kind):**
1. **The brief says the always-applying rule is "always in the body" (CH2, CH3). React does not send it that way, and the page
   follows React.** `ChecksScreen.tsx:46-53` (`checksToSend`) sends a whole-deployment rule only when its hit is chosen to hold here.
   Its own comment gives the reason: "it applies to every pipeline whatever is sent". The real `check_choice`
   (`services/api/load_checks.py:137-156`) accepts it either way. So the brief's planted fault, "left out of the body", would make
   the page differ from React and record a choice React never records. Decision 12 says each page is built to its React screen, so
   CH3 says React's behaviour and its plant is "sent with an alert". If the brief's version is what is wanted, it is a change to the
   React screen as well, so that the two trees agree.
2. **CH6's forged save meets the Conduit at the save's own read.** The page reads the step again before it `PUT`s, so a person
   without the right is refused at that read, and the `PUT` is not sent. The Conduit refuses either way, and the page never guesses
   (the plant above proves it). If a forged save must reach the `PUT` itself, the page would have to `PUT` without knowing the step's
   rules. I judged that worse.

## What the Mac's verifier should look at first

1. `checksToSend` and `choiceOf` in `views/loadRulesWords.ts` against `ChecksScreen.tsx:32-53`.
2. `answerLoadRules` against `app.py:14108-14163`, `:2885-2950`, `:2994-3004` and `:3102-3128`, and `load_checks.py:105-156`: the
   order, and the bodies (`checks_refused` carries `message`, not `detail`).
3. The page claiming no place, while opening with Pipelines current.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`**, through `away/IS2d` (level, with its catch-up and GS1's pin fix): `git merge
  --no-edit away/IS2d`, merge commit `31891f5c6`. **No conflicts.** Scenario CH sits directly after C, as the index says.
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK load rules, GOV.UK frame, F1's places: **36 passed**.
  - GOV.UK walks (load rules keyboard and scripts off): **2 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1365 passed, 0 failed**.
  - lint, typecheck, `no_react_check`, ruff: clean. The brief's 15 pytest files with the CH and MP scenario files: **923 passed**.
  - `citation-check` (3457 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1325, no drift): all exit 0.
- **Review against the brief.** CH1 to CH10 each have a test. CH6 holds the refusals (no right, a viewer's level, a case not
  theirs, another unit's pipeline and none) to one sentence, the two pipeline refusals byte for byte but for the nonce, and a
  forged save refused by the Conduit. CH9's walk covers React's keyboard cases that apply here: open from a pipeline, attach,
  leave off, set to hold, save (React's Verify case is IS5g's; its registry self-check has no pages-tree equivalent). No
  "recipe" on screen; no folder walk; no fixed port.
- **Findings:** none needing a change.
- **Still open (for the morning, not the owner's kind; both the report's own):** CH3's whole-deployment rule follows React
  (sent only when held here), not the brief's "always in the body"; CH6's forged save is refused at the save's own re-read,
  so the `PUT` is not sent. If the brief's version is wanted, React changes too (decision 12).
