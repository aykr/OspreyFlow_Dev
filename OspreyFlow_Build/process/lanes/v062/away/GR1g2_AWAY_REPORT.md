# GR1g2 away report: a brief's requirement given what answers it, by form

**Branch** `away/GR1g2`, from `away/GR1g1` (its report at `bea37d02e`). Built by the away build session of 29 November 2026, alone, on the
owner's word. Brief: `drafts/graph-rest:…/drafts_2026-11-29/graph_rest/GR1g2.md`. No Conduit change.

## What was built

- **On GR1g1's brief page** (`/cases?case=<id>&brief=1`), under each requirement: what is attached, **by its kind and its title** as the
  brief's read resolves it for this reader ("A saved trend: Night arrivals"), what they may not read left out with no count; for the
  case's Author holding `share_case`, *Take off* on each (one `DELETE …/requirements/{id}/attachments/{kind}/{id}`, `303`) and *Attach*
  (`&attach=<id>`), or at ten "A requirement can have at most 10 attachments." (counting what the reader may read, as the route counts).
- **The attach page**: the kind first, a GOV.UK radios `GET` form ("A saved trend", "A saved pattern", "An assessment", "A case") and
  *Continue*; then (`&kind=…`) that kind's own list, **read once, as the person, only when chosen** (`GET …/trends`, `GET …/patterns` by
  `pattern_id`, `GET …/judgements`, `GET /v1/investigations`), as radios by title, and *Attach it*: one `POST …/attachments` with
  exactly `{kind, id}`, the route's word for the kind; `303`. A list that cannot be read says so on that page only and offers nothing;
  an empty one says there is nothing to attach; nothing chosen is "Choose one to attach." with nothing sent.
- **Refusals** in the route's own sentences: a target that does not exist and one the Author may not read alike, "That cannot be
  attached to this brief."; 409 at ten; `requirement_not_found`; a 403 "Only the case's Authors can change its brief."
- **The fixture** (`caseBriefConduit.ts`, extended): the attach body `extra="forbid"`, the four kinds, an id of 1 to 200 characters;
  one 404 for missing and unreadable; ten counting the readable; an attach already there or a take-off of one not there no change;
  the brief's attachments titled per reader and the rest left out; each list its bearer's own (`run_analysis` for trends).

## Red, then green (from `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first** (`51c827af4`): CS101 to CS110 and the cases scenario test extended → 92 failed (the new test absent).
- **Red on GR1g1's page**: with the scenario commit's `caseBrief.ts`, `caseBriefWords.ts` and `case-brief.njk` put back
  (`/tmp/gr2_red.sh`, restoring after), `vitest run test/govuk/case-brief-attach.test.ts` → **9 failed | 1 passed (10)** (CS110 tests the
  fixture alone).
- **Green**: the ten page test files of the cases and assessment pages → **195 passed**.
- **Keyboard**: `keyboard/case-brief.spec.ts` and `scripts-off/case-brief.spec.ts` (BRK1 and BRO1 now attach a trend and take it off, by
  Tab, Space and Enter) → **2 passed**; **red** with *Attach it* removed → both **failed**. The cases and assessment keyboard specs → 24
  passed.
- `npm run typecheck` 0, `npm run lint` 0, `npm run build --workspace apps/pages` 0, `no_react_check` and `version_isolation_check` PASS,
  `ruff check .` passed; the same thirteen Python files as GR1g1's report → **859 passed**.

## Files touched

New: `apps/pages/test/govuk/case-brief-attach.test.ts`. Edited: `server/caseBrief.ts`, `server/views/caseBriefWords.ts`,
`tree-govuk/case-brief.njk`, `test/govuk/caseBriefConduit.ts`, `test/govuk/caseBriefServer.ts`, `test/govuk/keyboard/case-brief.spec.ts`,
`test/govuk/scripts-off/case-brief.spec.ts`, `spec/08_ACCEPTANCE_SCENARIOS.md` (CS101 to CS110, their paragraph),
`tests/glass_trees/test_govuk_cases_scenario.py`, `apps/pages/FUNCTIONS.yaml` (`cases-and-views`'s ids).

## Shared lists added to

`FUNCTIONS.yaml`'s `cases-and-views` ids (CS101 to CS110). The row's route stays empty: GR1e2, last in the cases stream, is to write it.

## Built to (a), for the owner to confirm

- Question 1: the route's `view` is said "A case".
- **The case's page still says an attachment by its kind alone**, as CS4 (an earlier, ruled row) says, "never a title or an identifier",
  and `casesWords.ts`'s census leaves `title` out. The brief asks for titles there too, which would change CS4 and its census; I left the
  case page as ruled and gave titles on the brief's page alone. If the owner wants titles on the case page, it is CS4's sentence, the
  census line and one line of `cases.njk`.
- A thing already attached is still offered in its list (the route treats it as no change); the page does not filter a route's list.

## Of the owner's kind

None found.

## What I could not check

- The Conduit's brief tests against a stack; Chromium only.

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs-a` (`origin/main` + the three drafts branches + `away/GG3f2`, which holds this part), and again on
`catchup/docs` (all nine parts, with `catchup/graph`). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees` on `catchup/docs-a`: 1,943 passed, 24 skipped, none failed.
- `npm test --workspace apps/pages` on `catchup/docs-a`: 1,477 of 1,480. The three: the two asset-traversal probes
  (`assetsTraversal.test.ts`, `foundation.test.ts`), which fail on bare `origin/main` in this namespace too, and CS61, a 5-second
  timeout at a load average of 17 that passes alone (23 of 23).
- The GOV.UK Playwright config, the keyboard and scripts-off specs for assessment, cases, case brief and document: 30 of 30.
- `apps/workspace` `vitest run src/export`: 34 of 34. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed: nothing in this part. It does not need WS4b: no page of it mounts a Sigma module.
