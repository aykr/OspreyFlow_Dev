# GR1g1 away report: a case's brief written by form on the GOV.UK tree

**Branch** `away/GR1g1`, made from `away/AE2` with `away/GR1f3` merged in first (`1988c043e`, the owner's exception: the cases unit,
built and not on main). Built by the away build session of 29 November 2026, alone, on the owner's word. Brief:
`drafts/graph-rest:…/drafts_2026-11-29/graph_rest/GR1g1.md`. No Conduit change.

## The merge of `away/GR1f3`

Seven files conflicted, each because AE1 and GR1f1 both added a line after the case page's drawing-boards link (`cases.njk`,
`casesWords.ts`, `casesServer.ts`, `keyboard/cases.spec.ts`, `cases.test.ts`, `case-views.test.ts`) and because GR1f3's branch, cut before
Scenario AC reached main, rewrote Scenario CS's heading next to it (`spec/08`). Resolved by keeping both sides: the settings link
(GR1f1's) and then the assessment link (AE1's), in every pinned stop list; Scenario AC kept whole; Scenario CS's heading GR1f3's. The
merged tree was checked before the merge was committed: `npm ci`, `npm run typecheck` 0, the cases and assessment page tests (143),
the scenario and list checks (188).

## What was built

- **The brief's page at `/cases?case=<id>&brief=1`** (`server/caseBrief.ts`, `server/views/caseBriefWords.ts`,
  `tree-govuk/case-brief.njk`), dispatched from `cases.ts` by three lines, as GR1f1's settings page is. It reads the case, its brief, the
  list (the reader's level) and `GET /v1/me/rights`, once each, as the person. The brief is read by the case page's own strict reader
  (`briefOf`, now exported, its rows carrying the requirement's id and raw status for the forms).
- **For the case's Author holding `share_case`** (an offer; the routes decide): *Priority information requirement* (a text box, `PUT
  …/brief/priority`, `{text}`, empty clears it); each requirement in the route's order with its status in words, *Change* (its own page,
  `&change=<id>`, `PUT …/requirements/{id}`, `{text}`), *Remove* (a page that asks first and names it, `&remove=<id>`, then one `DELETE`;
  *Cancel* a link that sends nothing) and *Mark as answered* / *Mark as open* (`PUT …/status`, `{status}`); *Add a requirement* (`POST
  …/brief/requirements`, `{text}`), not drawn at twenty, the page then saying "A brief can hold at most 20 requirements." Each form posts
  to `/cases` with `_csrf`, an `action` (`brief-priority`, `brief-add`, `brief-change`, `brief-remove`, `brief-status`), `case` and the
  requirement's id in a hidden field; one call built field by field (never `_csrf`, which the route's `extra="forbid"` refuses); a `303`
  back to the brief's page and a banner said once from the session.
- **Rule 5**: "A requirement is marked answered only by a person, never by a model."; no status is suggested, and an add never sends one.
- **Refusals**: empty requirement and over 2,000 characters said before sending in the route's own sentences, the text kept whole
  (never cut); the route's `CaseBriefError` sentences as given (`requirement_not_found`, `too_many_requirements`, `invalid_brief_text`),
  the text kept; any 403 "Only the case's Authors can change its brief."; a refusal for the case the 404 page of a path nothing serves;
  a 422 with no sentence "The change was not accepted. Nothing has changed."; a failure "The brief could not be changed just now…".
- **The case page** links to it, "Change the brief", under the brief, for the case's Author.
- **The fixture** `test/govuk/caseBriefConduit.ts` refuses as the routes do: the right first (`share_case` for writes, `investigate` for
  the brief's read: 403 `right_required`, before the case is looked for), the Author gate (404 the case, 403 below Author in the real
  words), the body with `extra="forbid"` (an unknown key 422 `extra_forbidden`), then `requirement_not_found`, 409 at twenty, 422 over
  2,000 after trimming.

## Red, then green (from `OspreyFlow_Core`, `REPO=$HOME/away-assess`, through `~/osprey-d246/d246_ns.sh`)

- **Scenario first** (`8b6ae9c8b`): CS86 to CS100 in Scenario CS and the cases scenario test extended → 92 failed (the new files absent).
- **The page test red**: with the scenario commit's `cases.ts`, `casesWords.ts` and `cases.njk` put back (`/tmp/gr1_red.sh`, restoring
  after), `vitest run test/govuk/case-brief.test.ts` → **13 failed | 2 passed (15)**; CS98 passes vacuously (the case page has no script
  either) and CS100 tests the fixture alone.
- **Green**: `vitest run test/govuk/case-brief.test.ts …cases.test.ts case-views.test.ts case-settings.test.ts
  case-datasets-change.test.ts cases-new.test.ts assessment.test.ts assessment-export.test.ts help.test.ts` → **185 passed**.
- **Keyboard and scripts off**: `npx playwright test --config test/govuk/playwright.config.ts keyboard/case-brief.spec.ts
  scripts-off/case-brief.spec.ts keyboard/cases.spec.ts scripts-off/cases.spec.ts` → **20 passed**. **Red**: with *Add the requirement*'s
  button removed (`/tmp/gr1_kbred.sh`, restoring after, diff empty) BRK1 and BRO1 **failed**.
- `npm run typecheck` 0 (after one fix, a narrowing in `caseBrief.ts`), `npm run lint` 0, `npm run build --workspace apps/pages` 0,
  `no_react_check` PASS, `version_isolation_check` PASS, `ruff check .` passed; Python (`test_govuk_cases_scenario.py`,
  `test_govuk_assessment_scenario.py`, the route, list, functions, parity, no-React, foundation, design-gates, words, copy, pages-setting
  and doc-citations checks) → **859 passed**.

## Files touched

New: `apps/pages/server/caseBrief.ts`, `server/views/caseBriefWords.ts`, `tree-govuk/case-brief.njk`, `test/govuk/case-brief.test.ts`,
`test/govuk/caseBriefConduit.ts`, `test/govuk/caseBriefServer.ts`, `test/govuk/keyboard/case-brief.spec.ts`,
`test/govuk/scripts-off/case-brief.spec.ts`. Edited: `server/cases.ts` (the dispatch: one import, the `brief` query's checks, one post
branch), `server/views/casesWords.ts` (the link's word and address, `briefOf` exported, a row's id and raw status), `tree-govuk/cases.njk`
(one line), `test/govuk/casesServer.ts`, `test/govuk/keyboard/cases.spec.ts`, `test/govuk/cases.test.ts` (pinned stops),
`spec/08_ACCEPTANCE_SCENARIOS.md` (CS86 to CS100 and their paragraph), `tests/glass_trees/test_govuk_cases_scenario.py`,
`apps/pages/FUNCTIONS.yaml` (`cases-and-views`'s ids only).

## Shared lists added to

`FUNCTIONS.yaml`'s `cases-and-views` scenario ids (CS86 to CS100). No route list or page list line: the page is the cases row's.

## Built to (a), for the owner to confirm

- **The address is `/cases?case=<id>&brief=1`, not the brief's `/cases/brief?case=…`.** A tree serves one page for each `FUNCTIONS.yaml`
  row (`pages.ts`), and `test_functions_yaml.py` holds the inventory's fifty rows, so a page at a path of its own would need a new row:
  the owner's change. The query form is the owner's own pattern for a case's settings (GR1f1). Question 1's (a), its own page linked from
  the case page, is kept in every other respect: one link on the case page, the page in its own module and template.
- Question 2 (two Authors at once): (a), said, not prevented.
- **The case page's link is drawn for the case's Author by level alone**, without reading the rights (the case page reads none, and
  adding a read would change CS's pinned reads); an Author without `share_case` who follows it is shown the brief and "Only the case's
  Authors can change its brief." with no form. The brief's row 8 asks for no link for that reader.

## Of the owner's kind

None found.

## What I could not check, or did not build

- **Focus moving to the error summary on a refusal** (the brief's row 14): with scripts off nothing can move focus; the summary is the
  first thing after the banner, `role="alert"`, and its link takes the keyboard to the field (BRK1, BRO1). GOV.UK moves focus with a
  script; this tree has none yet.
- The Conduit's brief tests were not run against a stack; no Conduit file changed.
- Chromium only.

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
