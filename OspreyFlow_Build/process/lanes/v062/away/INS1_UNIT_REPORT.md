# INS1 unit report: Inspect, Themes and AD3b (catch-up review, 30 November 2026)

Branch `catchup/inspect`, made from `origin/main` at `d0027a2a4` (the merge of GRAPH1b, the graph spine). An away review session on
the server, working alone, on the owner's word of 30 November 2026, under his rule of 29 November: only something that stops the
release installing, starting or upgrading, or a part doing its job, holds a part. Nothing pushed, rebased or merged to main; no
container started but the test wrapper's.

## The parts, in order

Seven parts, so no split. Merge as one unit, in this order (each is already merged on this branch in this order):

| # | Part | Tip | Group | What it is |
| --- | --- | --- | --- | --- |
| 1 | GG3d1 | `682f8b24e` | Inspect | The inspector on the live graph, read-only |
| 2 | GG3d2 | `7e2301afa` | Inspect | The inspector's changes, by form (notes, a link's change) |
| 3 | GG3d3 | `f6997c940` | Inspect | A node's neighbourhood risk as a page |
| 4 | AD4a1 | `58dc038d4` | Themes | Admin › Themes: the Conduit's store and its two routes |
| 5 | AD4a2 | `90c3a3df1` | Themes | Themes, the Conduit's second half: logo, audit, CLI, backup and restore |
| 6 | AD4b | `5974bf4cf` | Themes | Admin › Themes on the GOV.UK tree |
| 7 | AD3b | `eb2d307d2` | single | The page goldens for Admin › People (three routes) |

**AE3 is not in this unit** (see "For the owner", 1). GG2h1, IS2b1, AD4c and AD4e were stopped or skipped and are not part of it.

### The bases merged first

- `catchup/admin2` (`9e6ab43f0`, ADM2 and ADM3): AD4b is built on AD3w and AD3b on AD3e3, both in it.
- `catchup/graph2` (`407ecbca2`, GRAPH2): GG3d1 is built on GG3i, which is in it.
- **Not merged:** `catchup/docs` (AE3's AE2) and `catchup/rules` (AD3b's GR3b1). AD3b's tip carries `away/GR3b1` itself (9
  commits, no conflict with main); see "For the owner", 2.

## Acceptance commands (the union; from `OspreyFlow_Core`, through `REPO=… bash ~/osprey-d246/d246_ns.sh`, nice 19)

```
npx tsc --noEmit
npx tsc -p apps/pages/tsconfig.build.json --noEmit
npx vitest run --root apps/pages        # includes inspector, inspector-write, risk, admin-themes, admin-people goldens, registryCoverage
npx playwright test --config test/govuk/playwright.config.ts live-inspector.spec.ts keyboard/inspector.spec.ts
npx playwright test --config test/govuk/playwright.config.ts keyboard/admin-themes keyboard/admin-index keyboard/admin-maps keyboard/admin-system
PYTHONPATH=../OspreyFlow_Build:packages uv run pytest ../OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup
PYTHONPATH=../OspreyFlow_Build:packages uv run pytest \
  ../OspreyFlow_Build/tests/services/api/test_appearance_{admin,audit,commands,lock_cannot_hang,logo,routes}.py \
  ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/services/api/test_route_rights.py \
  ../OspreyFlow_Build/tests/cli/test_compose_lockout.py ../OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py \
  ../OspreyFlow_Build/tests/harness/test_appearance_settings_{backup,render}.py ../OspreyFlow_Build/tests/harness/test_backup_fresh_deployment.py \
  ../OspreyFlow_Build/tests/harness/test_cloud_platform_data_safety.py ../OspreyFlow_Build/tests/harness/test_reference_render.py
PYTHONPATH=../OspreyFlow_Build:packages uv run python -m tools.reference_render --check
PYTHONPATH=../OspreyFlow_Build:packages uv run python -m scripts.page_goldens --check
```

## Results on this branch

RESULTS

## Fixed

FIXED

## For the backlog

BACKLOG

## Access

ACCESS

## For the owner

OWNER

## What the unit waits for

WAITS
