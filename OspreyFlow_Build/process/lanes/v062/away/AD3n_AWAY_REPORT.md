# AD3n: away report (28 November 2026, overnight away session)

Branch `away/AD3n`, cut from `away/AD3m`. Built to `drafts/admin-frame:…/admin_frame/AD3n.md`. Nothing pushed, merged into
main or rebased.

## What was built

- **Scenario SY, written first**, directly after Scenario OP (SY1 to SY9). The `admin` row adds SY1 to SY9.
- **The section `system`** (`server/admin/system.ts`): label "System", group Running, order 2, right `administer_system`,
  one line in `sections.ts`. It lives at `/admin?section=system`.
  - It reads `GET /v1/admin/system` first, then `GET /v1/admin/settings/dataset-owners` (Q2 (a)). Either one's refusal is
    the 404 page, and nothing more is asked.
  - It draws, in React's headings:
    - the components ("answered in N ms", the notice, or "not answering");
    - the model notice and the models (with the local model's sentence);
    - the engines (Key present **Yes/No** from `key_present` alone, and the privacy contract in React's words);
    - the version and the update notice (the shared `updateWords`; a release link only for an `https://` address; the
      notes in a `<details>`);
    - the highest marking;
    - the cases converted to views.
  - *Ask again* is a plain link to the same address (Q3 (a)).
- **O-A6 (a), as the owner answered.** A component's `detail` is never read: the words module does not touch the field.
  SY4 plants a host-and-port failure text in the fixture and shows it appears nowhere. The scenario test checks the words
  module's code never reads a component's `detail`, with a plant.
- **The engines read only named fields**, so SY1 shows a key-shaped field planted in the answer (`sk-test-0000-synthetic`)
  reaches nowhere.
- **Dataset owners**: three radios (React's labels) and *Save*, posted with the token first. It makes one
  `PUT {"owners_may_be": …}`, then a `303`, then a banner said once: "Dataset owners may now be: people only." A value not
  of the three is refused on the page (422, error summary), with nothing sent. 403 is the 404 page.
- **Convention 5.** `OWNERS_MAY_BE`, `contractWords` and `convertedWords` moved from React's `System.tsx` to
  `packages/glass-shared/src/admin/systemWords.ts`. React imports them back and re-exports `convertedWords` for
  `AdminPlace.test.tsx`. The workspace's unit run is green: 413 files, 4005 tests.
- **Fixture** `test/govuk/adminSystemConduit.ts`: the routes' rights, `extra="forbid"`, the literal check, and
  synthetic engines with no key anywhere in it.
- **Tests**: `admin-system.test.ts` (SY1 to SY9, holding the stub to the package's types),
  `test_govuk_admin_system_scenario.py` (9 plants, no folder walked), and `keyboard/admin-system.spec.ts` (*Ask again*,
  and the setting by arrow keys and Enter).
- **The index's tests moved with the new section**:
  - AX12's literal group list now reads People, Running, Policies;
  - the keyboard index order adds "System" for an administrator.

## Red, then green

- Red (`~/osprey-d246/admin/AD3n-red.log`): `Cannot find module '../../server/views/adminSystemWords.js'`.
- First run after the build (`AD3n-green1.log`): SY1 and AX12 failed.
  - SY1 failed on my own markup: a `<strong>` around the component's name split the text.
  - AX12 failed because its hard-coded group list predated System.
  - Both are fixed. The Admin tests now pass, 66 of 66.
- The SY scenario test was red once on its own check: its `.detail` pattern also caught the update notice's
  `notice.detail`. It now matches only a component's field (`["detail"]`, `c.detail`), and 65 tests pass.

## The checks

`AD3n-checks.log`, `AD3n-workspace.log`, and the reruns:
- pages: 1252 passed, 2 failed (the known traversal probes).
- Workspace unit: 4005 passed.
- Keyboard: all 12 Admin specs passed.
- pytest of the row's files: 880 passed and 5 failed. The 5 were the scenario test's own check above; they are fixed and
  green on the rerun.
- lint, typecheck, `no_react_check` and ruff: clean.

## Not done

No `slices.tsv` row.

## Questions

None new. O-A6 is answered (a) and built as (a).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (worktree `~/away-cu-admin`), on the owner's word of 29
November. Nothing pushed, merged into main or rebased.

**For the owner (not decided here).**

- **The update check's own failure text is drawn as written.** `updateWords` puts `update.problem` on the page
  (`packages/glass-shared/src/admin/updateNotice.ts`). That text can hold the checkout's origin address as written
  (`harness/release.py`). An origin of the form `https://user:token@host/…` would carry a credential. It can also hold a
  raw exception, "The check could not reach GitHub (…)". This is the same kind of text O-A6 (a) holds back for a
  component. React shows it today; this part adds it to GOV.UK. The options:
  - (a) Hold it back as O-A6 (a) does: say only that the check could not be made.
  - (b) Show it, as React does.
  - (c) A Conduit or harness part that strips any user information from the origin before it is written.

  It touches credentials, so it is the owner's. Nothing was changed.
- **Carried from AD3m:** a person without the right who posts an out-of-range value gets the page's 422, not the 404
  page. This is the conductor's to rule (the brief's rows pull both ways), not the owner's.

**Level with main at `ac0fb1d5e`**, through `away/AD3m`. No conflicts. Scenario SY is still directly after OP.

**Tests and checks**, through `d246_ns.sh` (nice 19); logs in `~/osprey-d246/cu-admin/AD3n-*.log`:
- acceptance: `admin-system.test.ts` and `admin-index.test.ts`, 24 passed;
- `npm test --workspace apps/pages`: 1304 passed, 2 failed (the known traversal probes);
- lint, typecheck, `no_react_check`, ruff: clean. Workspace unit run: 4005 passed (the part changed `System.tsx`, so
  convention 5 wants this run in the row);
- pytest, the row's files with the System and Operations scenario tests and the two `glass-shared` tests: 908 passed;
- keyboard and scripts off: 18 passed;
- the five checks: all exit 0.

**Findings and fixes**

1. **A 422 from the Conduit on the owners setting was drawn as the 502 page.** The brief says "A 422 in words".
   - Red, `9c2522f67`: SY6 has a 422 save answer.
   - Green, `bd98d580c`: the Conduit's 422 is the form's own words, at 422.
   - That red commit also ran SY7's case title together. `test_govuk_admin_system_scenario.py` found it, and it was
     restored in `f40650926`.
2. **The fixture accepted a body that the real route refuses (rule 15).** FastAPI reads a model body only when it is
   sent as JSON. The fixture now refuses any other content type with a 422 (`791e856fc`). This was shown red by a plant
   that drops the page service's own `Content-Type`: SY5 then fails.
3. **SY9's "scripts off" had no browser case.** `scripts-off/admin-system.spec.ts` was added and named in SY9's row
   (`f40650926`). It was shown red by a Save button that needs a script.
4. **The brief's planted faults had never been shown red (rule 15).** The harness (`~/osprey-d246/cu-admin/plant.py`,
   `plants-AD3n.json`) planted each one, and all 8 went red, each for its stated reason (`AD3n-plants.log`):
   - SY1, the key said by its value;
   - SY2, the setting asked first;
   - SY3, the status drawn without the form on the setting's refusal;
   - SY4, a component's failure text shown;
   - SY5, the form's other fields sent;
   - SY6, any value sent;
   - SY7, a refused write drawn in words;
   - SY8, `/admin` left outside the anti-forgery check.

   With findings 2 and 3, that is 10 plants, all red.

**Still open (the conductor's)**
- The scenario test's O-A6 check reads only the words module. SY4 in vitest is the real guard.
- The brief's citations `app.py:19525-19533` and `:19530-19531` have moved by one line, to `:19526-19534` and `:19532`.
  Nothing this part wrote cites them.
- Neither the report nor SY's status line cites the owner's ruling on O-A6 (RULINGS.md, "A-O-A6 (a)").
- The proposed row's checks should add the workspace unit run and the scripts-off spec.
