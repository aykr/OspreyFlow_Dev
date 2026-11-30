# WEL1: Welcome as Help's last section on the GOV.UK tree (away review, 30 November 2026)

Away review session, working alone on the owner's word of 30 November 2026. I did not build this unit. The branch is
`catchup/welcome`, made from `origin/main` at `f09cbc07e`; no commit has landed on main since. Nothing was pushed, rebased or merged
into main, and no container was started.

## Was any of WL1 already on main or in base-FRM1b?

**No.** `git cherry` shows all three WL1 commits (`071e5ac3c`, `6196f73d4`, `6c85a557c`) missing from both `origin/main` and
`origin/base-FRM1b`. Neither tree has a `#keys` section in `help.njk`. `away/WL1` is not on `origin`; it exists only as a local
branch and on `backup`. Its base, `away/NY1`, is already in `origin/base-FRM1b`.

**What 0.7.0 would lack without it:**
- The GOV.UK tree's Help page would have no Welcome. A GOV.UK reader would get no "Keys worth knowing" section and no link to the
  user guide (`/v1/guides/user`) anywhere in Help. The owner's O-H1 (b) puts Welcome there.
- The canvas's keys would stay written only inside the React `WorkspaceWelcome.tsx`, instead of once in `glass-shared`.
- Scenario HP's rows HP11 to HP14 would have no test.

The React tree loses nothing, because its Welcome already exists.

**Merged in, in order:**
1. `origin/base-FRM1b` (`57381f720`, the frame as fitted on the Mac, holding NY1);
2. `away/WL1` (`6c85a557c`).

Both merged cleanly. `git merge-base --is-ancestor` confirms both tips are in this branch.

## The parts, in order

1. **WL1**: Welcome's keys and the user guide as Help's last section, at `/help#keys`.

That is one part, so no split is needed.

## Acceptance (run from `OspreyFlow_Core` through `d246_ns.sh`)

```
npm exec --workspace apps/pages -- vitest run test/govuk/help.test.ts
npm run test:keyboard:govuk --workspace apps/pages
pytest -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_help_scenario.py
npm exec --workspace apps/workspace -- vitest run src/welcome
npm run typecheck
```

## What was run, and the results

- **`npm test --workspace apps/pages`:** 5 failed and the rest passed (102 files).
  - Two are the namespace's known traversal probes, `assetsTraversal.test.ts` and `foundation.test.ts`. Both files are untouched
    by this unit.
  - Three were 5-second timeouts, in `alert-queue.test.ts` (AQ1) and `search.test.ts` (SP15 and SP17). They happened while
    glass_trees and the keyboard walk were also running. Rerun alone, both files pass.
  - `help.test.ts`: 31 of 31.
- **`test:keyboard:govuk` (the keyboard and scripts-off walks):** 207 of 207.
- **`npm run typecheck`:** clean. **Workspace `src/welcome`:** 15 of 15.
- **All of `OspreyFlow_Build/tests/glass_trees`:** 2198 passed, 24 skipped, 1 failed. The failure was fixed (below), and the file
  then passed 71 of 71.

Logs are in `~/osprey-d246/rv-wl1/`.

## Fixed

- `ca138066f`: WL1 added a comment to `apps/pages/server/types/glassShared.d.ts` that named `home/guides.ts`. That is the
  file's old workspace path, so `test_no_tracked_file_names_an_old_path` went red. The comment now gives the package path.

## For the backlog

- The keys section quotes React's `?` row word for word: "Open or close this panel". On Help that row has no panel to open (the
  wording).
- The keys are canvas keys, and they mean nothing on the GOV.UK tree until its canvas (GG2e) is built (from WL1's own report).
- No browser case follows Enter on the guide's link through to the PDF; the keyboard walk only reaches it by Tab (a test gap).
- WL1 added no `slices.tsv` row and did not run `graphify update` (from WL1's own report).
- The pages suite's 5-second timeouts (AQ1, SP15, SP17) fail when the machine is busy. They are not this unit's.

## Access

- None found. Help still makes only the frame's two reads (HP12). The guide's link is an ordinary link: the guide's route decides
  who may read the guide. A reader without the Glass's right gets that route's refusal through the forwarder, not a missing
  link, so nothing is shown that they could not already ask for.

## For the owner

- **Should the guide's link be drawn for readers whose rights do not open the Glass?**
  - (a) Keep it as built. Every reader sees the link, and those without the right get a refusal when they follow it.
  - (b) Draw it only under the Glass's right, as React does. Help would then need to read the reader's rights, which it does not
    do today.

  WL1 recorded this and did not build (b).
- No diff is left for the owner.

## What the unit waits for

Nothing. It is level with `origin/main` at `f09cbc07e` and its tests have run. It is ready for the bundling session to merge
into the Admin bundle. That bundle should also hold `base-FRM1b`, which WEL1 already contains.
