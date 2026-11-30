# ADM3: unit report (away review, 29 November 2026)

An away review session on the server, working alone, on the owner's word of 29 November 2026. It did not build these parts.
Branch `catchup/admin2`, made from origin/main at `7a256e323`. Nothing was pushed, rebased or merged into main.

**Base, merged in this order:** `catchup/admin` (`673720426`), `away/AD3w`, `away/AD3k2`, `away/AD3g`. AD3g was built and
has a report, so it is included. Every part below was confirmed in with `git merge-base --is-ancestor`. ADM2 shares this
branch; its report is `ADM2_UNIT_REPORT.md`.

## The parts, in order

Six parts, so no split is needed. Each part's report has a section "Catch-up, 29 November 2026".

| Part | Tip | What it is |
| --- | --- | --- |
| AD3h | `d2a03f83a` | Datasets: the table, egress, promotion policy |
| AD3i | `11ae131d3` | Datasets: a dataset's owners, by account id |
| AD3j | `ee1e58947` | Datasets: linked cases, the dry run, the layer's delete |
| AD3k1 | `5cf65cda8` | Connections: the list and *Test connection* |
| AD3k2 | `26e82d1c5` | Connections: a new connection by kind; a secret only by its name |
| AD3g | `6ad3d50f9` | Dashboard identities (the secret shown once, A-O-A9 (a)); the `admin` row closed at `/admin` |

## Acceptance commands (the union, all through `~/osprey-d246/d246_ns.sh` at nice 19, from `OspreyFlow_Core`, `REPO` set)

These are the same runs as ADM2's, on the same merged branch.

| Command | Result |
| --- | --- |
| `npm test --workspace apps/pages` | 86 of 90 files. The 4 failures are the two traversal probes and the AQ1 and CS61 load timeouts. Both of those files pass alone, 40 of 40 |
| `npm test --workspace packages/glass-shared` | 7 of 7 files |
| `npm run typecheck` | green |
| `npm run build --workspace apps/pages` | green |
| `.venv/bin/python -m pytest ../OspreyFlow_Build/tests/glass_trees` | 2081 passed, 24 skipped (the datasets, connections, dashboards, index and page-lists tests included) |
| `npx --workspace apps/pages playwright test --config test/govuk/playwright.config.ts keyboard/admin- scripts-off/admin-` | 95 passed after `2a09d70ee` (4 failed before it) |

## Fixed

- **The merge of the two lines.**
  - AD3k2's conflicts, seven files (`admin/page.ts`, `glassShared.d.ts`, `FUNCTIONS.yaml`, the index's tests and
    `test_page_lists_merge.py`), were taken from AD3g's own resolution at `7fa2ecf14`.
  - In AD3g's own merge, `glassShared.d.ts` keeps both sides, and `FUNCTIONS.yaml` takes AD3g's admin row.
  - Main had not touched those files since the lines forked; this was checked.
- **AD3g's branch carried a red from its merge of AD3w.** DP6 and GD6 did not include Datasets and Connections in their tab
  orders. Fixed in `2a09d70ee` (see ADM2).

## For the backlog

- **AD3h:** the following have no case of their own:
  - a Conduit 401 or an unreachable Conduit;
  - an empty list;
  - an unforeseen 422.
  FastAPI's 403-before-422 order is inferred from how it resolves dependencies, not measured.
- **AD3k2:** the following have no case of their own:
  - the create route's own 403, which the page cannot reach;
  - the Athena and S3 form refusals;
  - `connection_refused` on the name and datasets fields.
- **AD3g:**
  - the register and delete routes' own 403 has no case;
  - `removal_pending` is read and not drawn;
  - test names still say `…_and_no_route`.
- **AD3k2:** the page service's form reader takes 16 KB (`apps/pages/server/app.ts:406`), while the Conduit takes a CA
  certificate of up to 20,000 characters. A long chain may be refused before it reaches the Conduit. This is the
  conductor's call.
- **Every part:** the real Conduit, identity provider and mart were not run. Each fixture's refusals are read from
  `app.py`, `identity_admin.py` and `entra_people.py`.

## Access

- **AD3h:** `GET /v1/admin/datasets` returns every unit's dataset names, units, egress and policy to every holder of
  `administer_system`. This is not cut to the administrator's own unit. The page shows what the list sends, as React does.
- **AD3j:** a hand-made POST deletes a dataset's layer without a dry run first, as a direct call to the route does. The
  Conduit's guards (the right, the unit and a removed case) stand. There is no undo.

## For the owner

No diff is left for the owner. No change touched a Makefile, `ci.yml`, `06_DECISIONS.md` or `ADR_RESERVATIONS.md`.

- **AD3h, the datasets list by unit.**
  - (a) Leave it, as React shows it.
  - (b) A Conduit change that cuts the list to the administrator's own unit.
- **AD3h, DS8.** The brief's "`dataset_not_found` from a write: the 404 page" was replaced by the owner's answer:
  - a dataset the list holds gets words;
  - an id the list does not hold gets the 404 page;
  - another unit's dataset gets 403 with words.
  Confirm, or ask for the brief's 404.
- **AD3j, the delete.**
  - (a) As built: a hand-made post may delete without a dry run.
  - (b) The page requires a dry run first, as a page rule.
  - (c) The Conduit requires it.
- **AD3k2, the long CA certificate.**
  - (a) Leave the 16 KB reader.
  - (b) Raise it for this one form.
- **AD3g, a reloaded registration page.** The secret's page is the answer to a POST, so a reload offers to send it again. What the Conduit does with a second registration was not checked here. The secret is
  never re-shown and every page is `no-store`.
  - (a) Accept it.
  - (b) Answer with a 303 and lose the once-shown secret page.
- **The "Built to (a)" lists in each part's report** are for the owner to confirm.

## What the unit waits for

- The orchestrator's merge of `catchup/admin2`, together with ADM2.
- The owner's answers above. None of them holds a part.
