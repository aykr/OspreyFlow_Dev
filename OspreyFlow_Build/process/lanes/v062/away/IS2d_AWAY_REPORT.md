# IS2d, away build report (28 November 2026)

An away build session on the server's build account, branch `away/IS2d`, cut from `away/GS1`. Built to
`process/lanes/v062/slices/IS2d.md`, copied from `drafts/studio` with its proposed row at its end (`slices.tsv` not edited).
Nothing pushed, nothing merged. **It closes the `studio-model-proposals` row. A Default twin is owed for 0.7.5.**

## What was built

### The page

`server/modelProposals.ts` (new) is the module `modelProposals`: id `studio-model-proposals`, path `/studio/model/proposals`,
`trees: ["govuk"]`, GET and POST, on its own line in `pageList.ts`. It is in GS0's frame with Model as the open place. It names
no place of its own, because Model is the place.

- **GET** reads `GET /v1/datasets/{id}/model/proposals` once, as the person.
  - Each proposal is a GOV.UK summary card (`tree-govuk/studio/model-proposals.njk`) with:
    - its title and name;
    - the status tag in React's words, where an accepted one stands in the model (`in_model`);
    - "What it means: “…”";
    - its ends, "Proposed by … on …", and "Decided by …: “…”".
  - The actions are links, and only for one still to decide:
    - "Add … to the draft model…", or "…again…" for one lost from the model;
    - "Decline ……", pending only.
  - `?proposal=<id>&decide=accept|decline` opens that card's form: the reason and, to add it, a basis fieldset with none
    chosen. Cancel is a link back to `#proposal-<id>`.
  - A withheld proposal is one line ("A proposed link type above your clearance") and React's reason, with no id, name, ends,
    date, proposer, status or action anywhere in the page.
- **POST** takes `case`, `proposal`, `decide`, `basis` and `reason`.
  - **The page's own checks come first**, in React's order: the basis, then the reason. Either missing is said in React's words
    in an error summary linked to the field, with what was typed kept. Nothing is sent.
  - **Then it posts exactly `{basis, reason}` or `{reason}`.** It never sends `_csrf` or the case, and it never skips the post
    on a guess of the person's rights.
  - **On a 200**, the banner words go in the session (`proposalDecided`, for that dataset), and the page sends a 303 to the
    list, which says the banner once. The banner is never in the address.
  - **Refusals:**
    - 403, a 401, or a 404 that is the dataset's gate: the list's refusal sentence (`refusalWords`), with nothing of the list;
    - 404 `proposal_not_found`: "That proposal is no longer there to decide.";
    - 409 `composite_read_only`: its detail, with every action and form taken away;
    - 422 `proposal_refused`: its detail;
    - anything else: "Nothing was decided; try again.", with the form and the typed text kept.
- **A list the page cannot read whole** (`readProposals`: every required field of `ModelProposalView`) is said in words (502),
  never as a part of a card or as none.
- **A refused page drops the frame's proposals count** (the Model tab's label and the opening note). The real `needs-you`
  counts only for a holder of `accept_types` (`app.py:20793`), but the page does not rely on it.

### Words

The words are `server/views/modelProposalsWords.ts` (new), all React's but these:
- the page's own "Deciding the proposed link types" as the refusal's subject;
- "Success" as the banner's title;
- "Back to 1 Model";
- "…could not be read. Try again in a few minutes." in place of React's "Open the tab again to retry".

### Links in

`createApp` keeps `app.locals["pagePaths"]`, each page's path by id for its tree. `pagePathOf` and `context().pageHref` read
it. On the GOV.UK tree the frame's Needs-you reminder and the GOV.UK Model page's proposals link go to
`/studio/model/proposals?case=…`, with no `data-opens-model`. The Default tree has no such page, so its links still go to the
workspace, unchanged.

### The lists

- `/studio/model/proposals` goes at the end of `routes.yaml`.
- The row's route is that path, and its scenario is MP1 to MP17. It no longer borrows Scenario MS.
- `test_model_step_scenario.py` drops the row from its `FUNCTION_ROWS`, and its plant on that row.

### Scenario MP

It is **directly after Scenario MS, before HP**: 17 rows, each citing words in today's source.
- MP11 and MP16 are page-only duties: anti-forgery, and scripts off.
- `tests/glass_trees/test_govuk_model_proposals_scenario.py` (new) holds MP, the row, the cited words, the module, the route
  listed once, the words and the walks in step, with nine plants of its own. It is in `test_route_pins.py`'s `SCENARIO_TESTS`
  (one line).

### Other tests changed

- **`test_govuk_help_scenario.py`:** its plant "a row run on the other tree" replaced the first `| GOV.UK |` in spec/08, which
  is now in MP. It is re-anchored on Help's own row cell, so it plants at its real site again (rule 15).
- **GS3's GOV.UK Releases walk:** the reminder now lands on this page, not the workspace.
- **The fake Conduit:** `test/support/modelProposalsConduit.ts` (new) answers the three routes. It refuses in the routes'
  order: the right, the dataset's gate, the composite, the body, the reason, the clearance, the proposal, and the proposer
  (accept only). It is hooked into `fakeConduit.ts` with one call, as `fake.proposals`.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/model-proposals.test.ts` (new): MP1 to MP14 and MP17.
- `test/govuk/keyboard/model-proposals.spec.ts` (MP15) and `test/govuk/scripts-off/model-proposals.spec.ts` (MP16). These are
  the five decision walks of `test/govuk/studioProposalsWalk.ts`: add, decline, Cancel, the proposer's own refused, and one
  added again. They use no `.click()`.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py` (new).

### Red

Committed as `0d2b37f57`, with no page, no route, and the row on MS's ids.

```
cd ~ && REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/govuk/model-proposals.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py'
```

- vitest: **14 failed, 1 passed**. MP11 passes on main because the anti-forgery check refuses any POST before a route is matched,
  which is what it asserts.
- pytest: **5 failed**:
  - the real inputs;
  - the route listed once;
  - a forbidden-words plant (no template yet);
  - the two route-pin cases.

### Green

- `model-proposals.test.ts`: **15 passed**.
- The proposals walks, with scripts on and off, and the GOV.UK Releases walk: **15 passed**.

### Planted faults (rule 15)

I ran them with `python3 ~/osprey-d246/studio_tools/plants.py plants_is2d`, which plants, runs and restores.

| Plant (the brief's table) | Red |
| --- | --- |
| the status drawn from `status` alone | MP1, MP3 |
| a withheld proposal drawn as a card | MP1, MP2 |
| `_csrf` and `case` sent in the body | MP3, MP5 |
| a default basis | MP4 |
| a `proposal_refused` said as "try again" | MP6 |
| not found and another unit's told apart | MP7 |
| a count on a refused page | MP9 |
| the post skipped on a guess of the rights | MP10 |
| a read per proposal | MP12 |
| a partial card drawn | MP13 |
| the Default link changed | MP14 |
| Cancel left out of the page | the walks (2 failed) |

Moving the section to the end is planted in the scenario test itself (`test_the_section_moved_to_the_end_is_caught`).

### Checks

Run with:
```
REPO=$HOME/away-studio nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/; npm run test:keyboard --workspace apps/pages'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1304 passed** |
| lint, typecheck, `no_react_check` | clean |
| pytest (first run) | **1 failed**, 2300 passed: the help plant above |
| pytest (after re-anchoring the help plant) | **2301 passed, 24 skipped** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **83 passed** |

## Questions

INDEX.md names no owner's question for IS2d. Both were built as the brief's (a):
1. **The path is `/studio/model/proposals`, a page of its own**, because two rows may not share a route.
2. **The decision form is its own confirmation:** a basis and a reason are required, as React's panel has it.

Rule 5 holds: no basis is chosen for the person, and nothing is called live.

## What the Mac's verifier should look at first

1. **The POST's refusal mapping in `proposalsPost`.** A 404 is told apart by `error: "proposal_not_found"` against the
   dataset's `detail: "not_found"`.
2. **`withoutCounts` on a refused page**, and that the session banner checks its dataset.
3. **The fake (`modelProposalsConduit.ts`) against `app.py:12135-12221` and `link_types.py:618-760`:** the order of the
   refusals, and that decline has no proposer rule.
4. **`pagePaths` in `app.locals`**, and the two links in.

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main. The branch was checked out in `~/away-studio`, clean and with no session in it; it was freed with
`git switch --detach` there.

- **Level with main at `ac0fb1d5e`**, through `away/GS1` (level, with its catch-up): `git merge --no-edit away/GS1`, merge
  commits `c0e80cbc7` and, after a pin fix made on GS1 (below), `841dc3de2`. **No conflicts.** Scenario MP sits directly after MS, as
  the index says.
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK proposals, GOV.UK and Default Model, GOV.UK and Default frame, HP, F1's places: **129 passed**.
  - GOV.UK walks (proposals keyboard and scripts off, Model keyboard and scripts off, Releases and frame keyboard): **26 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1355 passed, 2 failed**: CS61 (`case-views.test.ts`) and DR11
    (`document.test.ts`), main's own files, under load. Alone, straight after: **49 of 49**.
  - lint, typecheck, `no_react_check`, ruff: clean.
  - The brief's 15 pytest files and `test_govuk_model_proposals_scenario.py`: **906 passed, 1 failed**. The failure was
    `test_model_step_scenario.py::test_the_govuk_walks_press_every_step`, broken by my own GS1 catch-up fix (the pin looked
    for *Open a draft* in a spec I had moved it out of). Fixed on GS1 (`fff19eeaa`, recorded in GS1's catch-up) and merged
    in again; the two scenario files then: **61 passed**.
  - `citation-check` (3449 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1324, no drift): all exit 0.
- **Review against the brief.** MP1 to MP17 each have a test. MP9 holds a dataset not the person's and one that does not exist
  to one page byte for byte but for the nonce; MP10 shows forged decisions refused by the Conduit, not skipped by the page;
  MP7 holds a proposal decided meanwhile and another unit's to one sentence and one status; MP4 sends nothing with no basis
  (rule 5: none ticked). No "recipe" on screen; no folder walk; no fixed port.
- **Findings:** none in IS2d's own work needing a change.
- **Noted for the conductor (not the owner's kind):** MP15 in the brief says "the seven React cases". React's
  `keyboard/model-proposals.spec.ts` has seven tests: five are walked here (add, decline, Cancel, the proposer's own, added
  again). The other two have no equivalent on a server page: Escape closing the in-page form (here the form is a page, and
  Cancel is its link back) and React's own registry self-check (the pages tree has no action registry). Scenario MP's
  MP15 row lists the five.
- **Still open:** nothing.
