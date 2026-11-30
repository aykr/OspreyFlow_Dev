State: RUNNING (catchup/editor merged; testing it). STU1 not yet on main.

# STUDIO bundle report (30 November 2026)

Bundling session on the server, working alone, on the owner's word of 30 November 2026. Branch `bundle/studio`, cut from
origin/main `dfd946fe4`. Nothing pushed; no catchup or away branch changed; no container started. Tests through
`~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, with `REPO` set to this worktree.

The owner's change of plan (30 November): begin without waiting for STU1. STU1 lands on main from the Mac later, carrying
fixes (the Pipelines tab to `/studio/pipelines`, `places.test.ts` P1, P2, P3 and P7, the PP13 sentence in spec/08). When it
lands, origin/main is merged in, main's side taken wherever the same lines differ, and the gate run again.

IS2b1 moved to 0.7.1: `away/IS2b1` is an ancestor of none of the merged branches (checked with `git merge-base --is-ancestor`).

## Units and parts, in order

1. `catchup/editor` (`884e29adf`): EDIT1, the pipeline editor, holding the Studio pages STU1, STU2 and STU3. Merged clean.
2. `catchup/model` (MOD1): pending.
3. `catchup/load` (LOAD1): pending.
4. `IS5d5_ROUTE.diff`: pending.

## Reds and fixes

## Skipped

## For the backlog

## Suggested acceptance tests for the conductor's row
