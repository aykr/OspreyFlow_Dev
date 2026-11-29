# Slice GR1g1 · GR1 · A case's brief written by form on the GOV.UK tree: its priority, its requirements added, changed and removed, and each requirement's status (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GR1f3`, the cases stream built away). No row in `slices.tsv`.
**Size M.** The gap paper's GR1g (`GOVUK_GAP.md` §3.1, `cases-and-views`: "the brief's writes: no part has them"),
**split as the gap paper allows**: GR1g1 (this) the texts and the status, GR1g2 the attachments. No Sigma: it does not
wait for WS4b.

## What it builds

1. **A brief page, `/cases/brief?case=…`**, for the case's **Author** (the routes' level, below), reached by a link
   *Change the brief* under the case page's Brief part (`apps/pages/tree-govuk/cases.njk:63-72`). A page of its own,
   so the case page (`server/cases.ts`, which GR1f1 to GR1f3 also edit) gains one link and nothing more.
2. **Forms, each a plain `POST` with `_csrf`, each answered by a `303` back to the brief page** (GG4c's and GR1d's write
   pattern):
   - *Priority information requirement*: a text box, **2,000 characters at most** (`MAX_TEXT_CHARS`,
     `services/api/case_brief.py:60`), `PUT …/brief/priority`;
   - *Add a requirement*: a text box, `POST …/brief/requirements` (201), **20 at most** (`MAX_REQUIREMENTS`, :54), the
     form not offered at twenty and said why;
   - for each requirement: *Change* (its text, `PUT …/requirements/{id}`), *Remove* (a confirmation page first, then
     `DELETE`), and *Mark as answered* or *Mark as open* (`PUT …/requirements/{id}/status`, `{status}`).
3. **The status is the person's own act, and the page says so** (rule 5): no model path sets it
   (`case_brief.py:25-29`), and the page offers no "suggested" status.
4. **Each refusal in the route's own sentence** (`CaseBriefError`: `{"error", "detail"}`, "The sentence is shown as
   given", :85-90), in a GOV.UK error summary above the form, the reader's text kept in the box.

## What it does not build

Attachments (GR1g2); the brief's read (GR1a's, unchanged); a history step's restore (GR1e2); any Conduit change.

## What exists today (re-read; lines move)

- **The routes** (`services/api/app.py:8623-8821`): `GET …/brief` (:8633-8643, `INVESTIGATE`, Viewer, not audited);
  `PUT …/brief/priority` (:8646-8667); `POST …/brief/requirements` (:8670-8692, 201); `PUT …/requirements/{id}`
  (:8695-8719); `DELETE` of it (:8722-8743); `PUT …/requirements/{id}/status` (:8746-8770, body `BriefStatusBody`;
  rule 5 in its docstring, :8759-8760). **Every write: `require_right(SHARE_CASE)` and `InvestigationAuthorDep`**,
  audited with the case, and writes a History step.
- **The bodies** (`case_brief.py:180-196`): `BriefTextBody {text}`, `BriefStatusBody {status: "open"|"answered"}`, each
  `extra="forbid"` (**an unknown key is refused as 422**, unlike the plain models elsewhere); "The add and edit routes'
  bodies refuse a `status` field" (:28-29).
- **The refusals** (`case_brief.py:81-120`): 422 `invalid_brief_text`; 404 `requirement_not_found` ("That requirement is
  not in this brief.", another case's included); 409 `too_many_requirements`. **No version or `If-Match`**: the row
  lock is the concurrency control (:36-37) — two Authors writing at once each get their write, the later last.
- **The React editor:** `apps/workspace/src/investigation/CaseBrief.tsx`, its calls `briefApi.ts:55-100`.
- **GR1a's page** reads the brief once (`server/cases.ts:241`) and draws it read-only (`cases.njk:63-72`).

## Acceptance (red before, green after)

Scenario **CS**'s brief-writing rows, written first, after CS's last row on main when built (CS61 on main; CS85 on
`away/GR1f3`); `apps/pages/test/govuk/case-brief.test.ts` (vitest, the real page service against a fixture Conduit),
`keyboard/case-brief.spec.ts`, `scripts-off/case-brief.spec.ts`.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | The Author sets the priority "Who moves goods through the pier at night?" (synthetic) | one `PUT …/brief/priority` whose recorded body **equals** `{text}`; `303` to the brief page, which shows it | `_csrf` in the body (the route's `extra="forbid"` refuses it as 422, and the fixture must too) |
| 2 | Add a requirement | one `POST` with `{text}` only; never a `status` key | the form's status field passed through |
| 3 | At twenty requirements | no *Add* form, and the page says "A brief can hold at most 20 requirements." | the form offered and the 409 waited for |
| 4 | Change a requirement's text | one `PUT …/requirements/{id}`; `303` | — |
| 5 | Remove, then the confirmation | the confirmation page names the requirement's text; *Remove* sends one `DELETE`; *Cancel* sends nothing | a `DELETE` on the first `POST` |
| 6 | Mark as answered, then as open | one `PUT …/status` each, `{status: "answered"}` then `{status: "open"}` | — |
| 7 | A text of 2,001 characters | said by the page before sending, and the route's 422 sentence if sent by hand | cut to 2,000 (rule 2) |
| 8 | **Access control (rule 4), the writes:** an Editor, a Viewer, and an Author without `share_case` | no link, no form for any; a hand-made post gets the route's 403, said "Only the case's Authors can change its brief." | the forms offered to an Editor |
| 9 | **Access control, the case:** another unit's case, no level, a missing case | the one 404 page, words and status, as a path nothing serves, on the brief page and on each post | a 403 passed through for no level |
| 10 | **Access control, the requirement:** a requirement id of another case | the route's 404 `requirement_not_found` said as "That requirement is not in this brief." | — |
| 11 | **The read** (rule 4): the brief page's own read of the brief | as GR1a's: the person's bearer; a refused read the one 404 page | a read with the page service's own credential |
| 12 | No internal id in visible text | requirement ids only in form actions and hidden fields | an id in a heading |
| 13 | Scripts off | every form works; no script on the page | — |
| 14 | Keyboard | each form reached and sent by keys alone; the confirmation's buttons; focus to the error summary on a refusal | — |
| 15 | The fixture | refuses as the routes do: 403 `right_required` naming `share_case`, 403 below Author, 404 the case, 404 `requirement_not_found`, 409 at twenty, 422 over 2,000 and **422 for an unknown key** | a fixture that accepts a body with `status` on add |

## Where its scenario goes

Scenario CS, after its last row. Never at the end of `spec/08`.

## Files it edits in place, and the append-only lists it adds to

- In place: `apps/pages/tree-govuk/cases.njk` (one link under Brief, for an Author) and `views/casesWords.ts` (its words)
  — **the files GR1f1 to GR1f3 also edit**: it runs after GR1f3 in stream C, never beside it.
- New: `apps/pages/server/caseBrief.ts`, `views/caseBriefWords.ts`, `tree-govuk/case-brief.njk`, the confirmation
  template, the three tests, a fixture.
- Append-only: `pageList.ts`, `tree-govuk/routes.yaml` (`/cases/brief`), the scenario test's ids, `build.mjs`'s list if
  it has page words (none expected).

## What it waits for

GR1a (merged); **GR1f3** (the same `cases.njk` and `casesWords.ts`; the cases stream, on `away/GR1f3`, taken in as a
unit by the owner's 29 November order). Not WS4b. Nothing from the owner.

## Questions (each answered (a); none is the owner's kind)

1. **Its own page or forms on the case page.** (a) **Its own page**, linked from the case page, so stream C's other
   parts and this one share one link's line, not a template. (b) Forms on the case page: every write re-renders five
   reads.
2. **Two Authors at once** (no version on the route). (a) **Said, not prevented**: the brief page shows the brief as
   read when it was drawn, and after each write the 303 shows it as it now is. A version would be a Conduit change. (b)
   A version check: a Conduit change and the owner's.

## Checks

The pages list below, with the cases scenario test.

## Proposed slices.tsv row

```tsv
GR1g1	GR1	A case's brief written by form on the GOV.UK tree at /cases/brief?case=…, for its Authors: the priority, requirements added, changed and removed (with a confirmation), and each requirement's status as the person's own act (rule 5); each refusal in the route's own sentence (the gap paper's GR1g, split; draft drafts_2026-11-29/graph_rest)	GR1f3	2	lane/slice-GR1g1	full	OspreyFlow_Core/apps/pages/test/govuk/case-brief.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/case-brief.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g1 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g1 uv run --frozen ruff check .
```
