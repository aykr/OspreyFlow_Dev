# Slice GR1g2 · GR1 · A brief's requirement given what answers it, by form: a saved trend, a saved pattern, an assessment or a case, attached and taken off (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1`). No row in `slices.tsv`. **Size S to M.** The second half of the gap paper's GR1g.
No Sigma. **It may close the `cases-and-views` row**: "the last of GR1f3, GR1g and GR1e2 writes `/cases`" (the gap
paper's "Closes the row"); in stream C's order GR1e2 is last, so GR1e2 writes it unless it merges first.

## What it builds

1. **On GR1g1's brief page, under each requirement, *Attach***: a choice of kind and then of one thing of that kind,
   from the lists the reader may read, each read as the person:
   - **a saved trend** — `GET …/trends` (Viewer, `spec/03_CONDUIT_MIDDLEWARE.md:410`);
   - **a saved pattern** — `GET …/patterns` (Viewer);
   - **an assessment** (a judgement) — `GET …/judgements` (Viewer);
   - **a case** (the brief's "canvas view", which is a case the reader may open: `services/api/case_brief.py:3-7`;
     resolved by `investigations.get_authorized(ref_id, …, need=VIEWER)`, `services/api/case_brief_resolvers.py:79-81`)
     — `GET /v1/investigations`, the cases the reader holds a level on.
   One `POST …/requirements/{id}/attachments` with `{kind, id}`; `303` back.
2. **Each attachment shown by its title** (the brief's read already resolves a title per reader and drops what the
   reader may not read: `case_brief.py:440-453`), **with *Take off***: one `DELETE …/attachments/{kind}/{id}`; `303`.
   GR1a's read-only part today shows only the kind (`cases.njk:72`); the case page shows titles too after this part.
3. **Ten at most per requirement** (`MAX_ATTACHMENTS`, `case_brief.py:57`), counting only what the reader can read
   (:30-33); at ten, no *Attach* form, and the reason said.

## What it does not build

The texts and status (GR1g1); a new trend, pattern or assessment (stream R and AE1); any Conduit change.

## What exists today (re-read; lines move)

- **The routes** (`services/api/app.py`): `POST …/requirements/{id}/attachments` (:8773-8794) and `DELETE
  …/attachments/{kind}/{attachment_id}` (:8797-8821): `SHARE_CASE`, **Author**, audited, **no History step**
  (:8785; :8629-8630). Body `BriefAttachmentBody {kind, id}`, `extra="forbid"` (`case_brief.py:180-196`); `kind` one of
  `trend`, `pattern`, `assessment`, `view` (:62).
- **The refusals:** 404 `attachment_not_found`, "That cannot be attached to this brief.", **one answer for a target that
  does not exist and one the Author may not read**, "so the refusal cannot be used to learn that a hidden thing
  exists" (:17-20, :112-120); 409 `too_many_attachments`; 404 `requirement_not_found`.
- **The resolvers** (`case_brief_resolvers.py:58-86`): one per kind, each reading as the person.

## Acceptance (red before, green after)

Scenario **CS**'s attachment rows, written first, after GR1g1's; `apps/pages/test/govuk/case-brief-attach.test.ts`
(vitest), keyboard and scripts-off cases in GR1g1's specs.

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | Attach the trend "Night arrivals" (synthetic) | one `POST …/attachments` whose recorded body **equals** `{kind: "trend", id}`; `303`; its title shown | `kind` sent in the page's own word ("Trend") |
| 2 | Take it off | one `DELETE …/attachments/trend/{id}`; `303`; gone | — |
| 3 | Each of the four kinds | its list read once, as the person, only when that kind is chosen | all four lists read on every render |
| 4 | **Access control (rule 4), the reads:** a trend, pattern, judgement or case the reader may not read | **not offered** (each list is the reader's own); and the brief shows no title for an attachment the reader may not read, and does not count it | a list read once and shared between readers |
| 5 | **Access control, the refusal:** a hand-made attach of an id that does not exist, and of one the Author may not read | **the same words for both**, "That cannot be attached to this brief." | the page saying "you may not see it" for the second |
| 6 | **Access control, the writes:** an Editor, a Viewer | no *Attach* or *Take off*; a hand post gets 403 in GR1g1's words | offered |
| 7 | At ten | no *Attach* form; "A requirement can have at most 10 attachments." | the form offered |
| 8 | A list read that fails | the *Attach* form for that kind says the list could not be read; no other part of the page fails | the whole page a 502 |
| 9 | No internal id in visible text | ids only in values | an id as a fallback title |
| 10 | The fixture | refuses as the routes do: 404 alike for missing and unreadable, 409 at ten, 403 below Author, **422 for an unknown key**; each list answered per bearer | a fixture with one list for every reader |

## Where its scenario goes

Scenario CS, after GR1g1's rows.

## Files it edits in place, and the append-only lists it adds to

GR1g1's brief page, words and template; `tree-govuk/cases.njk`'s brief part (titles in place of kinds, one line); the
new test; the scenario ids. Stream C's files: after GR1g1, never beside a GR1f part.

## What it waits for

GR1g1. Not WS4b. Nothing from the owner.

## Questions (answered (a); none is the owner's kind)

1. **The "view" kind is a case.** (a) **Said as "a case" on the page**, as the resolver reads it; the word "view" is the
   Conduit's. (b) Say "view": it would read as a saved view, which it is not.

## Checks

The pages list below, with the cases scenario test.

## Proposed slices.tsv row

```tsv
GR1g2	GR1	A brief's requirement given what answers it, by form on GR1g1's page: a saved trend, a saved pattern, an assessment or a case, each from the reader's own list, attached and taken off; titles in place of kinds on the case page; one refusal's words for missing and unreadable (the gap paper's GR1g, split; draft drafts_2026-11-29/graph_rest)	GR1g1	2	lane/slice-GR1g2	full	OspreyFlow_Core/apps/pages/test/govuk/case-brief-attach.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/case-brief-attach.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g2 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GR1g2 uv run --frozen ruff check .
```
