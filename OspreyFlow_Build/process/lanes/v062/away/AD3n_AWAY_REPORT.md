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
