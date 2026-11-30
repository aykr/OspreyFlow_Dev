# Slice AD3b · AD3 · The page goldens for Admin › People: the list's three reads answered by the real routes in-process, and the people list's cases served from them (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and from `away/GR3b1` (the goldens' machinery, built away) and `away/AD3e2` (the
admin stream, built away)). No row in `slices.tsv`. **Size S to M.** Test-only: no page change, no product code. No Sigma:
it does not wait for WS4b.

**The owner's ruling it carries out** (`process/lanes/v062/RULINGS.md:651`, 25 November): "**GR3b:** (a) **one part per
route**: the report route first (GR3b), then AD3b and RM1b as each page's next part; … (c) **the drift check** …
**runs in `make test` on every merge**; **regenerating the goldens is a separate target a builder runs on purpose, never
automatic.**" GR3b was drafted again as GR3b1 and GR3b2 (`drafts/reports-alerts`, `drafts_2026-11-28/reports_alerts/`),
and **GR3b1 is built on `away/GR3b1`**; RM1b is drafted there too. This is AD3b.

## Two facts that change where it sits

1. **The gap paper says AD3b goes "before AD-a's AD3d"** (`GOVUK_GAP.md` §7, stream P: "AD3b touches `/admin/people`'s
   tests"). **That is overtaken:** the admin stream is built away and is taken in as one unit (RULINGS.md, 29 November,
   about 07:35, item 1). On `away/AD3e2` (which holds AD3c, AD3d, AD3e1 and AD3e2):
   - `apps/pages/server/adminPeople.ts` is **deleted** and People is a section of `/admin`
     (`server/admin/people.ts:1-30`: `GET /admin?section=people`, the invite form, the person's page);
   - `test/govuk/admin-people.test.ts` and `adminPeopleConduit.ts` are rewritten, and `admin-person.test.ts`,
     `admin-people-invite.test.ts` and `admin-person-lifecycle.test.ts` are new.
   So AD3b is written against the admin stream's shape and **merges after the admin unit**, not before it.
2. **The list reads three routes now, not two:** `GET /v1/admin/people`, then `GET /v1/admin/roles`, then `GET
   /v1/admin/sign-in` (`away/AD3e2:…/server/admin/people.ts:10-12`). On main AD3a reads the first two
   (`apps/pages/server/adminPeople.ts:79`, :90).

## What it builds

1. **Three route modules** under `OspreyFlow_Build/tests/glass_trees/page_goldens/` (GR3b1's registry, `ROUTES` in
   `page_goldens/__init__.py`): `admin_people_route.py`, `admin_roles_route.py`, `admin_sign_in_route.py`, each with
   `ROUTE_ID`, `CLOCK_MODULES`, `goldens()` and `run()`, as `report_route.py` is written. Each runs the real route
   in-process (the app built as GR3b1's report route builds it), its store stood in for at the narrowest seam.
2. **The worlds** (synthetic, rule 9): a unit with four people of different states (invited, active, disabled, a role
   each), the roles of that unit, and the sign-in kind (Keycloak and Entra ID, one world each). **Readers:** an
   administrator with `manage_people` in the unit; one in another unit; one without the right; no bearer.
3. **The refusal goldens**: 403 `right_required` naming `manage_people`, for each route, **checked "before anything else
   the route does"** (`services/api/app.py:2761-2763`); and the other unit's answer, whatever the route gives (the
   builder records it; the goldens hold the route's own answer, never a hand-written one).
4. **The people list's cases moved** (`admin-people.test.ts` as the admin unit leaves it) onto GR3b1's
   `apps/pages/test/support/goldenConduit.ts`. `adminPeopleConduit.ts` **narrows to what no golden is yet**: the writes
   (invite, roles, access, lifecycle) that the admin unit's other tests use, each named in the report with the part
   that would make its goldens (a backlog line each; not this part's).
5. **Run** `python -m scripts.page_goldens --write admin-people admin-roles admin-sign-in` once, commit the goldens, show
   the drift test green, then show it red with one golden edited by hand.

## What it does not build

Any page change; the person's page, invite and lifecycle goldens (their own parts, after this); RM1b (stream L); any
change under `services/` or `packages/`; a Makefile edit (GR3b1's wrapper is a diff for the owner,
`away/GR3b1:…/away/GR3b1_MAKEFILE.diff`, untouched).

## What exists today (re-read; lines move)

- **The routes** (`services/api/app.py`): `GET /v1/admin/people` (:17523-17531), `GET /v1/admin/roles` (:17623-17626),
  each `require_right(MANAGE_PEOPLE)`; the sign-in kind's route as the admin unit's `people.ts` names it (the builder
  cites its line).
- **The fixture today** (`apps/pages/test/govuk/adminPeopleConduit.ts` on main): hand-written, with "the built-in role
  labels copied in" (:85-86); it models 401, 403 with the right's name, 404 and 405 (:156-163), 422 for a POST missing
  fields (:174), and **a successful write as 500** (:177).
- **The page test** on main: `admin-people.test.ts`, 18 cases (`it(` at :361-795), AP1 to AP11; the scenario
  `test_govuk_admin_people_scenario.py` (checks :160-233, plants :428-565); Scenario **AP**
  (`spec/08_ACCEPTANCE_SCENARIOS.md:791`, AP1 to AP11 at :805-815).
- **GR3b1's machinery** (`away/GR3b1`): `page_goldens/__init__.py` (the registry, `FIXED_NOW`, `NoConnectionError`, one
  JSON form), `report_route.py`, `scripts/page_goldens.py` (`--write`, `--check`), `goldenConduit.ts`.

## Acceptance (red before, green after)

`OspreyFlow_Build/tests/glass_trees/test_page_goldens.py` (GR3b1's; red until the three modules' goldens exist) and
`OspreyFlow_Core/apps/pages/test/govuk/admin-people.test.ts` (the moved cases, red against the golden server until the
goldens exist).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | Each registered world's golden against the route now | equal | a golden edited by hand |
| 2 | **Access control (rule 4), the read:** the administrator of another unit | the route's own answer for that reader (no person of this unit in it), written by the route | a stand-in that answers one unit for every reader |
| 3 | **Access control, the right:** no `manage_people` | 403 `right_required`, the right named, for each of the three routes, before any store is asked (the stand-in records no call) | a refusal golden hand-written |
| 4 | No bearer | the golden server's 401, as the Conduit says it | a server answering the nearest golden |
| 5 | The role labels | from the roles route's golden, never a copy in the fixture | a label copied into a test |
| 6 | The moved page cases | green on goldens, asserting what they asserted before | a case left on the hand fixture with no reason given |
| 7 | No live store | the run passes with `ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9` | a world that opens a connection |
| 8 | The write command | rewrites only the named routes' files; with no change, no byte changes | keys reordered |

## Where its scenario goes

No new section. Scenario AP's status paragraph gains one sentence (`spec/08:791` onward): "The fixture's answers for the
list are the routes' own, written by `scripts/page_goldens.py` and held to the routes by
`tests/glass_trees/test_page_goldens.py`." An edit inside AP.

## Files it edits in place, and the append-only lists it adds to

- In place: `admin-people.test.ts`, `adminPeopleConduit.ts` (narrowed), `page_goldens/__init__.py`'s `ROUTES` (three
  lines: **an append-only list shared with GR3b2 and RM1b**, proposed for `test_page_lists_merge.py`'s union lists, or
  merged one after another), `spec/08`'s AP paragraph.
- New: the three route modules, their golden files under `apps/pages/test/goldens/admin-people/` (and the other two
  route ids).

## What it waits for

**GR3b1** (the machinery; built on `away/GR3b1`, not merged); **the admin stream unit** (AD3c to AD3e2, built away,
taken in as one unit). Not WS4b. Nothing new from the owner: the ruling above is his.

## Questions (each answered (a); none is the owner's kind)

1. **One part for three routes.** (a) **Yes**: the ruling is "each page's next part", and the page reads three routes
   on one render. (b) One part per route: three parts for one page's fixture.
2. **The writes' fixture.** (a) **Kept, narrowed, each write named** with the part that would golden it. (b) Goldens for
   the writes here: the invite answers a one-time code once (the admin unit's O-A1 (a)); a golden must never hold a real
   code, so a write's golden needs its own decision on what the world's code is (synthetic, fixed), which is a part of
   its own.

## Checks

GR3b1's checks: `npm test --workspace apps/pages`, lint, typecheck, `no_react_check.mjs`; `test_page_goldens.py`,
`test_govuk_admin_people_scenario.py`, `test_functions_yaml.py`, `test_doc_citations_check.py`; `ruff check .`. Pure only
(ports 9).

## Proposed slices.tsv row

```tsv
AD3b	AD3	The page goldens for Admin › People: GET /v1/admin/people, /roles and /sign-in answered by the real routes in-process (GR3b1's machinery, three route modules), the people list's cases served from them, the hand fixture narrowed to the writes; merges after GR3b1 and the admin stream unit (the owner's GR3b ruling (a), 25 November; draft drafts_2026-11-29/graph_rest)	GR3b1,AD3e2	2	lane/slice-AD3b	full	OspreyFlow_Build/tests/glass_trees/test_page_goldens.py,OspreyFlow_Core/apps/pages/test/govuk/admin-people.test.ts	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/admin-people.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD3b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD3b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_page_goldens.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_admin_people_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/AD3b uv run --frozen ruff check .
```
