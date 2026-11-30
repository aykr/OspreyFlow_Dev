# AD3w: away report (29 November 2026, away build session)

Branch `away/AD3w`, made from `away/AD3v` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3w.md`.
Nothing pushed, merged or rebased. Read-only; no Conduit change. Every pack is invented. The one flagged as real data is a synthetic row
with the flag set (rule 9).

## What was built

- **Scenario DP, written first**, directly after Scenario AU (the brief's place). Its rows are DP1 to DP6. The `admin` row in
  `FUNCTIONS.yaml` carries DP1 to DP6 after AU12.
- **The section `demo-packs`** (`server/admin/demoPacks.ts`): label "Demo packs", group Demo packs, order 1, right `administer_system`,
  one line in `sections.ts`, and no write.
  - It reads `GET /v1/admin/demo-packs`, as the person. The Conduit audits the read.
  - It draws one summary card (a `section`) a pack, in React's words:
    - its title and what it shows;
    - "Real personal data. …" as a GOV.UK warning, when the pack is flagged;
    - "Licence: …" and "Credit: …";
    - "Loaded, in "{case}"." **linked to `/cases?case=<id>`**, only where the Conduit says the reader can open the case, and never showing
      the id. Otherwise "Not in any case you can open.";
    - for a download pack, a link to its file;
    - **the command the Conduit built, drawn exactly as sent**, in a `code` element. The words module never builds one: the scenario test
      refuses "ospreyflow demo" in it, with one plant.
  - **The page runs nothing**: no form, no button, no script.
- **The questions:**
  - Q1 (a): no Copy button;
  - Q2 (a): the download link keeps React's new tab and `rel="noreferrer"`, and says "(opens in a new tab)" in its words, as GOV.UK's
    guidance asks. Only an `https://` source is linked;
  - Q3 (a): the loaded case is named and linked.
- **Fixture** `test/govuk/adminDemoPacksConduit.ts`: 401, then 403 without the right. It holds two invented packs: a seed pack, loaded in
  a case the reader can open; and a download pack flagged as real data, not loaded.
- **Three earlier tests meet the new group** (the Demo packs link is offered to every holder of `administer_system`):
  - AX12's group headings;
  - AX14's index stops;
  - AD3u's GD6 stops, with scripts on and off.

## Red, then green

- **Red** (`6b03b488e`), `AD3w-red.log`: 5 of the 6 cases failed. DP6 passed red, because the page of a path nothing serves has no script
  either; its plants below show it can fail. The scenario test: 5 failed.
- **Green** (`e147f227a`):
  - the page test with the index test: 21 of 21;
  - the scenario test: 16 of 16;
  - **all GOV.UK keyboard and scripts-off specs: 93 of 93.**
- **Planted faults** (`plants-AD3w.json`, `AD3w-plants.log`): **10 of 10 red:**
  - DP1: the command rebuilt by the page; the download link dropped;
  - DP2: cards drawn for a refused person;
  - DP3: the real-data flag ignored;
  - DP4: the case id shown; a case named that the reader cannot open;
  - DP5: a Copy button drawn;
  - DP6: a stop added, with scripts on and off; a handler added.
- **The checks** (`AD3w-checks.log`), the chain's last tip:
  - pages: 1455 passed, 3 failed. Two are the known traversal probes. The third is CS61, below;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - pytest: the brief's list, plus every Admin scenario test (People, index, Operations, System, Models, Maps, Grading scheme, Audit and
    Demo packs) and two `glass-shared` tests: **1043 passed**.

## For the conductor: CS61

`case-views.test.ts` CS61 failed on every full pages run from AD3q onward, each time with "Test timed out in 5000ms". Run alone, it passes
each time (23 of 23). It is not in a file this chain touches. It loops over many checks against the real page, so as the suite grows,
CS61 is starved when it shares the machine with other sessions. It may need a longer timeout of its own; I have not changed another
part's test.

## Files touched

- `server/admin/demoPacks.ts` (new)
- `server/views/adminDemoPacksWords.ts` (new)
- `tree-govuk/admin/demo-packs.njk` (new)
- `server/admin/sections.ts`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-demo-packs.test.ts` (new);
  - `adminDemoPacksConduit.ts` (new);
  - `keyboard/admin-demo-packs.spec.ts` (new);
  - `scripts-off/admin-demo-packs.spec.ts` (new);
  - `admin-index.test.ts`;
  - `keyboard/admin-index.spec.ts`;
  - `keyboard/admin-grading.spec.ts`;
  - `scripts-off/admin-grading.spec.ts`.
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_demo_packs_scenario.py` (new)

## Shared lists added to

`sections.ts`, and the `admin` row's ids (DP1 to DP6).

## Built to (a), for the owner to confirm

Q1 to Q3, as above.

## Of the owner's kind

None.

## What I could not check

- No real Conduit was run.
- `graphify update .`, which CLAUDE.md asks for after code changes, could not run: `graphify` is not installed on this account.
- The `admin` row's route is still empty, as the drafts intend: AD3g, the last section's part, writes it.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM2_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** DP6's and GD6's tab orders (keyboard and scripts-off) did not include Datasets and Connections once both lines were merged (4 failed). Corrected in `2a09d70ee`; 95 passed after.
