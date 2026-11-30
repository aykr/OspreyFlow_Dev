# RM2a1 — *What raises alerts* as a GOV.UK page: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. Branch `away/RM2a1`, cut
from `origin/main` at `ab261230e`, with `away/GR6a1` and `away/RM1e` merged first (the owner's exception: the Reports and Alerts parts
built on the server are not on main). Brief: `drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM2a1.md`, every question (a).

## First: the merge of the two streams

`git merge away/GR6a1` was clean; `git merge away/RM1e` conflicted in 11 files, all from the two streams growing the same shared
files side by side from GR3b1. Resolved in `8c44c22c4`, then `3953233e5`:

- **Row counts**: 53 everywhere (GR5a1 `reports-packs`, GR6a1 `reports-published`, RM1c `alert-detail`); the alert queue scenario keeps
  GR6a1's general route check (Help keeps its route; every routed row's route is listed), not RM1e's fixed set, which GR3c's emptying of
  `/reports` had already made wrong.
- **Golden route modules**: both streams' registered.
- **`test_page_goldens.py`**: both streams' checks, one after the other.
- **The golden Conduit (`apps/pages/test/support/goldenConduit.ts`)** — a real semantic clash, not a textual one. GR4b answers a write's
  later reads by **a per-file count of writes**; RM1d1 answers **each request in recorded order, the last standing**, across files. RM1d1's
  goldens hold several page tests' flows in one file (claim, release, then another alert read and a refused claim of it), which the
  per-file count cannot reach (AL17, AL27, AL28, AL31 went red under it). Kept: GR4b's rule by default, RM1d1's for any server that serves
  `alert-work-route` (`REQUEST_ORDER_ROUTES`), so each stream's reviewed behaviour is byte for byte what it was. RM1b's `fault`, RM1d1's
  request record (`url`, `json`, `headers`, `rawHeaders`), `goldenReaders` and `goldenOf`'s `path` added beside GR3b2's `failing`/`next`
  and `Seen.body`. **One rule for both is a follow-up for the line** (listed under gaps).

After the merge: pages suite 1,411 of 1,417 with the 4 above red, then 1,415 of 1,417 after the fix (the two are the pre-existing
traversal probes every away report names); glass trees and the harness pin 2,467 passed; lint and typecheck clean.

## What was built

`GET /rules?case=<id>` on the GOV.UK tree (`apps/pages/server/rules.ts`, `views/rulesWords.ts`, `tree-govuk/rules.njk`), a new row
`alert-rules` in `FUNCTIONS.yaml` (route empty), `/rules` in the route list and the page list (one line each, union-merge safe).

1. Every rule of the case and every watch of the reader's, in the order sent, React's ten columns, names only ("someone" otherwise), a
   stopped watch with `stopped_why`, "Never", "—", a share or "none closed".
2. A GET form of six text fields and *Filter*, applied by the page to the rows sent and their shown words alone; *Show every rule and
   watch* when filtering. The Conduit is asked once, with no query (RU4 proves it).
3. Each alert suppressed today beside its rule or watch: "One alert suppressed until {day}" as a link to `/alerts?alert=<id>`, then
   " by {name}: {reason}". The link's words carry the day so that two links in one cell have different names for a screen reader and the
   keyboard walk.
4. The screening lists beneath, read-only, React's six columns, connectors and sentences; subscribe and refresh left to the Studio, said in
   words.
5. A watch's name links to `/watches?case=…` once a page at `/watches` is in the served page list (RM3a lights it with no edit here). A
   rule's name gains its link in RM2a2.
6. Any refusal of either read is the unknown path's page; nothing more is asked once the first read is refused. No case, or a case that is
   not a plain name: the same page, nothing asked.

Goldens: `tests/glass_trees/page_goldens/rules_routes.py` (route id `rules-routes`), both reads run in process. Its case, readers and
alerts are added to the queue's stand-ins **only while it runs** (`monkeypatch.setitem`), so no other route's golden changed. The list
store stand-in filters by `ListClearance` as the real store's `WHERE` does; the watch stores answer the reader's own only. A small hook,
`extra`, was added to `alert_queue_route.answer` so a route module can replace one of its stand-ins.

Scenario RU (RU1 to RU13) directly after Scenario A, before Scenario B, with the `---` separator kept on both sides.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/rules.test.ts`, before the page): **12 failed, 1 passed** —
  RU9 passed vacuously because `/rules` was then itself the unknown path's page; it is meaningful once the page exists.
- Scenario test, red with the tree's spec/08 put back without Section RU: **18 failed, 11 passed**.
- Green: page test **13/13**; keyboard and scripts off (`playwright test … keyboard/rules.spec.ts scripts-off/rules.spec.ts`) **4/4**;
  scenario test **29/29**; the rules goldens' checks **7/7**, each leak plant red at its call site.
- The fuller run (the proposed row's checks, plus the five neighbouring scenario files whose pins moved): pages suite **1,428 of 1,430**
  (the two pre-existing traversal probes); lint, typecheck, no-React clean; pytest **1,048 passed**; ruff clean; `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | Cases 1–12 → RU1–RU12; the empty case is RU13. |
| A test proves the real call site, not a stand-in | The page is tested over the routes' own goldens; the access rules are the real routes' (`require_rules_place`, the viewer check, `monitoring_queue`'s evidence read). Each leak plant is planted at the stand-in the route itself reaches (`readable`, `Lists.subscriptions`, `Watches.list_authorized`). |
| Every read has an access-control case | Inventory: RU7 (clearance and watch owner), RU8 (place, right, level, missing case). Lists: RU7 (clearance), RU9 (refused alone). |
| A refused read is the 404 page byte for byte | RU8 and RU9 compare with `/nothing-is-served-here` (session token and nonce masked, as PB5 does). |
| A hidden item and a missing item answer alike | A case the reader holds no level on and a case not there: the same route answer (`test_the_rules_refusals_are_the_routes_own`) and the same page (RU8). |
| Citations moved | The brief's `app.py:15818` is now **:15863** (`alert-sources`), `:18809` now **:18854** (`/v1/screening-lists`); `domain.py:1892-1894` now **:1891-1893**; `AlertSourcesPanel.tsx:56-58` is the filter at **:55-58**, its "words a column is filtered on" at **:18**; `spec/02_GLASS_FRONTEND.md:638-639` is **:639**; Scenario A is still **:367**, Scenario B now **:568**. The scenario's rows cite words, not lines. |
| New folder-walking test | None walks a folder; the scan-map row is proposed anyway, `process/lanes/v062/scan_rows/RM2a1.tsv`. |
| Fixed port | None: the golden Conduit and the pages service listen on port 0. |
| Scenario section placement | RU directly after A (checked, and the check shown red by moving the section). |

Fixes made during review: the suppressed links' words made distinct (both read "One alert suppressed", which the keyboard walk stopped
at as one stop, and which a screen reader would read as two identical links).

## Gaps in a test (listed, not built)

- RU1's "sorted by name" plant checks the assertion, not a page that sorts; a page that sorted would fail RU1's exact list anyway.
- The empty-lists sentence (RU6) is drawn over the route's own lists answer with its list emptied (a `fault`), not a golden of a reader
  cleared for no list: the real store returns an empty list only for a deployment with none subscribed or a reader cleared for none.
- The golden Conduit's two sequencing rules (above) should become one; until then a page reading both `alert-work-route` and a pack route
  in one server would be answered by RM1d1's rule.

## What was not done

- The `alerts-rules-watches` row was not narrowed in its name (INDEX item 1 says the queue and filters; RM1f closes it).
- Nothing in `apps/workspace`.

## Questions

None of the owner's kind. Two judgments, recorded:

1. **The Dataset column draws `dataset_id`** (React does; `AlertSource` carries no dataset name). It is OspreyFlow's own dataset id, not a
   source-system identifier, so rule 7's "no source-system identifier" is not engaged; INDEX's "names only" is about people. If the
   owner reads "no id" more widely, the column becomes "A dataset" / "—" in one line of `rulesWords.ts`.
2. **`/rules` with no case is the unknown path's page** (the brief is silent; the alert queue lists cases, but the rules page has no
   route of its own for that).

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It did not build this part, and read it as a stranger would, against its brief.
It made no push, no rebase and no change to main.

**Level with origin/main at `28979a5de`.** The session merged main, then `catchup/reports`, then the six tips (`away/RM2b4`,
`away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2`, `away/GR6a2`). Every one of the sixteen parts is in the branch. Main
moved during the session to `7a256e323` (CO3m: model administration, ten files, none of this unit's); that was not merged, so
every test below ran on one tree. The merge conflicts and how each was resolved are in `RUL_UNIT_REPORT.md`.

**Tests.** All of them ran on the unit's final tree, through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's
`OspreyFlow_Core` with `REPO=~/away-rv-rules`:

| Run | Result |
| --- | --- |
| The page service's whole suite (`npx vitest run --root apps/pages`) | 1,662/1,665. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal`, and `case-views` CS61. |
| Every `keyboard/` and `scripts-off/` spec (`npm run test:keyboard:govuk`) | 130/130 |
| `pytest` on all of `tests/glass_trees` and `tests/harness/test_pages_setting.py` | 2,708 passed, 24 skipped. Before the fixes, one red: RM2a2's old path. |
| `npm run typecheck`, `npx eslint apps/pages` | both exit 0 |
| The six checks (citations, UI words, design, colour drift, route coverage, test-file coverage) | each exit 0 |
| `scripts.page_goldens --check` | every route as it answers now, after RM1f's `me-route` fix |

The unit's commands, its shared files and every question are in `RUL_UNIT_REPORT.md`.

**Its own checks, after this part's fixes:** `rules.test.ts` and the rules goldens' checks in `test_page_goldens.py`, inside the unit runs above.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. The inventory reads `GET …/alert-sources` and `GET /v1/screening-lists`, and the suppressed alerts beside each. It reads none of cross-filter, histogram or first-seen. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1: none fixed, none open.**
- **Kind 2: none.** The page draws only what the two reads send. A rule's id goes into a link only from the reader's own
  inventory row. A refused read is the unknown path's page, byte for byte (RU8, RU9).
- **Kind 3, for the backlog:**
  - The rules stand-in (`page_goldens/rules_routes.py`, `Rules.list_for_case`) returns every rule of the case to every
    reader. The real store limits the list to the reader's datasets and adds deployment-wide rules
    (`typology_rules.py`, `reach_clause` and `_DEPLOYMENT_WIDE`), so no golden proves that a rule out of reach is left out.
    RM2a2's `rule_routes.Rules` models the reach for `case-rulebook` alone. The store's own reach is tested in its own
    suites (`test_rule_maker_checker_store.py`, `test_rule_editor_routes.py`).
  - The watches stand-in (`Watches.list_authorized`) checks the owner but not the dataset reach.
  - The plants in RU1, RU2, RU5, RU6 and RU11 edit the rendered page, then look for the edit. They prove the matcher, not
    the invariant. RU11's census is the real proof for "no id as text".
  - The brief's plants for case 4 (the filter sent) and case 8 (the 403 in words) are only ever asserted green.
  - RU9 uses a refusal written by hand, not a golden.
  - The watch links are reached by Tab in RUK1, but never followed (rule 13).
- **Kind 4, for the owner:**
  - **RUL-Q3:** the Dataset column draws OspreyFlow's own `dataset_id`, as React does. Is that an id under rule 7?
  - **RUL-Q4:** the lists' lede says "read through its connector", copied from React. Does this word need changing?
- **Scope:** the part also changed the shared `goldenConduit.ts` (`REQUEST_ORDER_ROUTES`: two ways of ordering answers).
  That was the merge of the two streams. The follow-up, one rule for both orders, is the conductor's.
