# AD3b away report: the page goldens for Admin › People (three routes)

**Branch** `away/AD3b` in `~/away-misc`, made from `origin/main` (`a76e0d067`, after `git fetch origin`), with `away/AD3e3` and then
`away/GR3b1` merged in first (the owner's exception; one conflict, `server/types/glassShared.d.ts`, both sides' declarations kept).
Built by the away build session of 29 November 2026 on the server's build account, alone. Brief:
`drafts/graph-rest:…/drafts_2026-11-29/graph_rest/AD3b.md`. One round. Test-only: no page change, no product code, nothing under
`services/` or `packages/`, no Makefile edit (GR3b1's `GR3b1_MAKEFILE.diff` untouched). No Sigma: it does not wait for WS4b. Nothing
pushed or merged; `main` untouched. Every run through `REPO=~/away-misc bash ~/osprey-d246/d246_ns.sh` at nice 19, ports 9.

## What was built

- **Three route modules** under `OspreyFlow_Build/tests/glass_trees/page_goldens/`, registered in `ROUTES`: `admin_people_route.py`
  (`GET /v1/admin/people`), `admin_roles_route.py` (`GET /v1/admin/roles`), `admin_sign_in_route.py` (`GET /v1/admin/sign-in`), each
  with `ROUTE_ID`, `CLOCK_MODULES`, `goldens()` and `run()`, over one shared world, `admin_world.py`. Each runs the real app and route in
  process: `require_right(manage_people)`, `rights_for`, `_built_in_roles()` (the labels and rights the page draws), the holders counted,
  the sign-in kind's own `isinstance`, FastAPI's serialisation. Standing in, by `app.dependency_overrides`: the reader, the identity
  provider (`Directory`; on the Entra ID world a real `EntraPeopleAdmin` subclass over a store holding only `by_administrator`), the
  custom roles and the audit, each stand-in counting what it is asked.
- **The world** (synthetic): `main` is the page test's own `PEOPLE` and `CUSTOM` on Keycloak (four people: an analyst, an administrator
  in the custom role *Night desk*, one with no role, a disabled data engineer), so the moved cases assert what they asserted before;
  `entra` is the same people on Entra ID, its administrators setting clearance and unit. Readers: `administrator`,
  `other-unit-administrator`, `no-right`, `entra-administrator` (one reader per world, because the golden server keys an answer by reader
  and path). **12 goldens** at `OspreyFlow_Core/apps/pages/test/goldens/admin-{people,roles,sign-in}/`, written by
  `python -m scripts.page_goldens --write admin-people admin-roles admin-sign-in`; `--check` says all four routes "as the route answers now".
- **The refusals are the routes' own**: 403 `{"detail": {"error": "right_required", "right": "manage_people"}}` for each route, and the
  stand-ins record no call for that reader (asked "before anything else the route does").
- **The drift check** (`test_page_goldens.py`, a new section 12, 12 cases): each golden is the route's answer now, and a name edited by
  hand is named with its route and file; the refusals and that no store was asked; the other unit's administrator; the role labels equal
  `BUILT_IN_ROLE_LABELS` and the Super user preset; the sign-in kind on each world; no world opens a connection; writing one route
  touches no other and changes no byte with no change.
- **The page side**: `apps/pages/test/support/goldenConduit.ts` takes several routes at once (and refuses two goldens answering one
  request); `admin-people.test.ts`'s `world()` serves the list's three reads from the goldens whenever the world is the goldens' (the
  default people, roles and sign-in, nothing planted; the reader `administrator` with the right, `no-right` without), through a small
  front server that sends those three `GET`s to the golden server and everything else to the hand fixture, recording every call in the
  page's order. An `afterEach` fails a case that leaves a golden miss. **Moved onto the goldens**: AP1, AP5's refusals for want of the
  right (three sets of rights), AP7, AP8, AP10's first case, AP11's structure and identifier cases, and the refusal page in AP11; AP1
  now also asserts the three reads were the goldens', as the person. `CATALOGUE` (the view checks) is the roles route's golden, not the
  fixture's copy; AP2 (a world of other people, so the hand fixture's) holds the fixture's `BUILT_IN` labels to the route's golden.
- **Scenario AP** gains its one sentence in its status paragraph (`spec/08`, inside AP).

## Red, then green (from `OspreyFlow_Core`)

- **Red** (`AD3b_records/red-1-pytest.txt`, commit `da0e0b676`; the routes registered and goldens written `852409a50`; the page side `9ea839d51`): `test_page_goldens.py` with the new section and the route
  modules unregistered → 5 failed, 7 errors, 18 passed (GR3b1's own).
- **A fault found on the way**: the first green run left the "no store asked" cases red the other way: the administrator's read asked
  nothing. FastAPI reads a dependency override's default parameter as a query parameter **and copies it**, so `lambda d=directory: d`
  handed the route a copy whose calls were not counted (`report_route.py` hands its principal the same way; harmless there, since a
  principal is only read). Fixed by closures (`_giving`); the goldens' bytes did not change.
- **Green**: `test_page_goldens.py` 30 passed; `admin-people.test.ts` 18 passed; `--check` clean.
- **Planted faults** (`AD3b_records/plants.py`, `plants.txt`), all red: a golden's name edited by hand (AP1 red in the page test, and
  the drift check red); the page test's golden rule turned off, so every case falls back to the hand fixture (AP1 red); a label in the
  fixture's copy changed (AP2 red); a refusal golden hand-written as 404 (drift red); the stand-in asked before the right (the refusal
  case red); and the page test with the three golden folders taken away (red: `ENOENT … goldens/admin-roles`).

## Checks (`AD3b_records/ad3b_checks.sh`, `ad3b-checks.txt`)

`npm test --workspace apps/pages` 1,386 passed, 1 failed: CS61 (`case-views.test.ts`) past vitest's 5 s under the full run, 23 of 23 when
its file runs alone (the same flake AE2 and AE3 saw; not this part's file). glass-shared 477 passed; lint and typecheck clean;
`no_react_check` and `version_isolation_check` PASS; the brief's pytest list with `test_govuk_alert_monitoring_scenario.py` 833 passed;
`ruff check .` clean.

## Files touched

New: `page_goldens/admin_world.py`, `admin_people_route.py`, `admin_roles_route.py`, `admin_sign_in_route.py`; the 12 goldens.
Edited: `page_goldens/__init__.py` (`ROUTES`, three entries), `tests/glass_trees/test_page_goldens.py` (section 12),
`apps/pages/test/support/goldenConduit.ts`, `apps/pages/test/govuk/admin-people.test.ts`, `apps/pages/test/govuk/adminPeopleConduit.ts`
(its header only), `spec/08_ACCEPTANCE_SCENARIOS.md` (AP's status paragraph).

## Shared lists added to

`page_goldens/__init__.py`'s `ROUTES` (three lines; append-only, shared with GR3b2 and RM1b: to be merged one after another, since it is
not in `test_page_lists_merge.py`'s union lists); `goldenConduit.ts`'s `GoldenReader` (three names).

## Built to (a), for the owner to confirm

- Q1 (one part for three routes) and Q2 (the writes' fixture kept, each write named): (a).
- **Where I differed from the brief's letter, and why:**
  1. **The world is the page test's own** (four people: active, an administrator, no role, disabled), not "invited, active, disabled":
     the moved cases must assert what they asserted before (GR3b1 made the same choice for its world).
  2. **The People list reads six routes now, not three**: on `away/AD3e3` the list also reads `GET /v1/admin/people/rows`,
     `GET /v1/admin/organisation-arrivals` and `GET /v1/me/rights` (AP7's own list). Those three stay on the hand fixture, each named in
     its header as a later part's, with the writes, `GET /v1/me`, `GET /v1/handling-scheme`, the disable plan and the guests' setting.
  3. **`adminPeopleConduit.ts` is not narrowed in code**: the invite, person, lifecycle and sign-in tests still read the list through
     it (a person's page is drawn from the list's row), so taking the three reads out of it would move those tests too, which are other
     parts'. Its header now says what the goldens serve and what it still answers.
  4. **`test_page_lists_merge.py`** is not given `ROUTES`: merging one after another, as the brief allows.

## Anything of the owner's kind

- **The other unit's administrator is sent every person.** `list_people_route` answers "Every person in the realm", whoever asks, and
  the roles route counts holders across the realm: the golden for `other-unit-administrator` (an administrator of `unit-2`) holds
  `unit-1`'s four people, written by the route. The brief's case 2 expected "no person of this unit in it"; the route does not do that.
  Whether an administrator should see only their own unit's people is a decision about who may see what: **not changed here, and not
  for a builder**. The golden records what the route does; `test_the_other_units_administrator_is_the_routes_own_answer` holds it.

## Gaps in the tests, and what I could not check

- No case serves a golden world with **no bearer** through the People page: the golden server's 401 is GR3b1's own case
  (`alert-monitoring.test.ts`); AP4's ended session is still the hand fixture's (an unknown bearer is a world no golden holds).
- The plant "the stand-in asked before the right" changes the world's own counting, not the route: the route's order itself is the
  real `require_right` dependency and cannot be planted without editing `services/` (out of this part's scope).
- The Entra ID world's people are the Keycloak world's people: no Entra-only field (a guest, `access_read_at`) is golden'd.
- Nothing ran against a live identity provider: the identity provider is stood in for at `get_identity_admin`, as GR3b1's stores are.

## Catch-up, 29 November 2026

Reviewed on 30 November 2026 by an away review session on the server, in unit INS1 (`INS1_UNIT_REPORT.md`), branch
`catchup/inspect`. **Level with `origin/main` at `d0027a2a4`** (the merge of GRAPH1b), with `catchup/admin2` (`9e6ab43f0`) and
`catchup/graph2` (`407ecbca2`) merged first, then GG3d1, GG3d2, GG3d3, AD4a1, AD4a2, AD4b and AD3b in that order.

**Tests run** (from `OspreyFlow_Core`, through `d246_ns.sh` at nice 19):
- `npx tsc --noEmit`: clean (after the fixes below).
- `npx vitest run --root apps/pages`: 1958 passed, 7 failed. Five are load timeouts that pass alone with `--testTimeout 60000`
  (GV3, GV19, CS61, SP17, BD26: 94 passed). Two are the known traversal probes, red in the namespace on every branch.
- `pytest OspreyFlow_Build/tests/glass_trees -n 6 --dist loadgroup`: 2412 passed, 24 skipped.
- Playwright (GOV.UK config): `live-inspector`, `live-inspector-write`, `keyboard/inspector`, `keyboard/admin-themes`,
  `keyboard/admin-index`, `keyboard/admin-maps`, `keyboard/admin-system`, `keyboard/live-graph`: 92 passed.
- The Themes Conduit, CLI and harness tests (`test_appearance_*`, `test_compose_lockout`, `test_status_says_the_appearance_file_overrides`,
  `test_appearance_settings_{backup,render}`, `test_backup_fresh_deployment`, `test_cloud_platform_data_safety`, `test_reference_render`,
  `test_principal_free_routes`, `test_route_rights`): 483 passed, 3 failed. The three are `test_route_rights.py`'s stack cases,
  which refuse a connection with no stack running (none may be started here).
- `python -m tools.reference_render --check`: 0 differences. `python -m scripts.page_goldens --check`: every route "as the route answers now".
- **Fixed for this part:** the `glassShared.d.ts` conflict (both sides kept), and a comment opener the keep-both resolution lost (`018bc29ad`). This part carries `away/GR3b1` (9 commits) from the rules line; see the unit report, For the owner.
