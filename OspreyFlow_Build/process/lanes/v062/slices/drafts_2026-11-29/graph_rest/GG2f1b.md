# Slice GG2f1b · GG2 · *Add to the case's graph* on a GOV.UK search hit, scripts on and off: one `add-by-ids` with the hit's id alone, then the live page (a draft)

**Status: a draft, not ruled.** Written 29 November 2026 by an away drafting session (branch `drafts/graph-rest`, read
from `origin/main` at `cb78fbec1` and a snapshot of `away/GG2g4`, the graph spine built away). No row in `slices.tsv`.
**Size S to M.** **The owner split GG2f1 on 29 November** (option (a) of `away/GG2f1`'s report,
`away/GG2f1:…/away/GG2f1_AWAY_REPORT.md`, "Recommendation"): **GG2f1a**, the expansion half, is built on `away/GG2f1a`;
**GG2f1b** is this, the seeding half, cut when GG3a's search page has merged. Its questions are GG2f1's questions 2 and 3,
ruled (a) under the owner's standing (a) when GG2f1 was taken in (RULINGS.md, "The overnight drafts", D274), so they are
stated as rulings here, not asked again.

**It merges after WS4b.** It draws nothing itself, but its scripts-on case and its 303 land on GG2e1's live page, which
draws with Sigma (decision 9, `spec/06_DECISIONS.md` about 41091-41102), and its row's `after` names GG2f1a, which does.

## What it builds

1. **On each hit of GG3a's search page** (`/cases/search?case=…`, cut, not merged: `slices.tsv` row 99), a plain form,
   *Add to the case's graph*, posting to the page service with `_csrf` and the hit's node id in a hidden field. Offered
   only to a reader at **Editor** or above on the case (the route's gate, below), read from the case list's level as
   GR1a's page reads it.
2. **Its server half** calls `POST /v1/investigations/{case}/working-set/add-by-ids` once, with **exactly**
   `{node_ids: [<hit id>], link_ids: []}`, as the person, and answers **303 to `/cases/graph?case=…`**. With scripts off
   that page says GG2e1's parity sentence and the case's saved views; with scripts on the node arrives from the stream.
3. **`not_shown`** (the route's count of ids it left out, never which: `AddedByIds`, `services/api/working_set/models.py:367-376`)
   is said **"It could not be added."** on the search page (a 303 back to the search with a one-time flash, or the
   search page re-rendered: the builder takes GR1d's flash pattern if it has one, and says which), and nothing more.
4. **A cap refusal from this form** (409 `limit_exceeded`) is a page of its own in `spec/02`'s words
   (:997-1008), using GG2f1a's `capSentence` (`packages/glass-shared/src/canvas/capSentence.ts`, on `away/GG2f1a`), with
   the choices that apply to an add (*Save a smaller view…*, linking to the case page's saved views as GG2f1a's refusal
   does, and *Cancel* back to the search). *Expand by one relationship instead* and *Run as a batch job* are an
   expansion's and are not offered (an add is not an `ExpandRequest`).
5. **`spec/03` §3.2's words** for add-by-ids gain "and a page's *Add to the case's graph*" (GG2f1 question 2 (a); rule 11;
   a words change only, `spec/03_CONDUIT_MIDDLEWARE.md:453-455` today says "an Ask & Chat answer's items"). The route's
   docstring (`services/api/app.py:5787-5790`) is left as it is: no Conduit file changes.

## What it does not build

Expanding (GG2f1a); batch expansion and add by identifiers or by list (GG2f2, built away); seeding from anywhere but a
search hit (Ask's *Show all on graph* is GA1e's; Explore's add many is the gap paper's conditional GG4g3); any change to
the search page's read; any Conduit code.

## What exists today (re-read; lines move)

- **The route** (`services/api/app.py:5774-5790`): `require_right(INVESTIGATE)` (:5776), `InvestigationEditorDep`,
  `AddByIdsRequest` (:5724-5729, `node_ids`, `link_ids`; a plain `BaseModel`, so **an unknown key is dropped, not
  refused**), read by the same `_seed_ids` as `seed`, each id through the Vault for the case's reader; history label
  `SEEDED`; audited `add_by_ids`. Answers `AddedByIds` (`outcome`, `not_shown: int`).
- **Why not `/seed`:** it wants whole `Node` bodies it then throws away (GG2f1's brief, "What exists today"; ruled (a)).
- **The search page:** not on main. GG3a's brief (`slices/GG3a.md:11-15`) builds a `GET` form whose server half calls
  `POST …/search` once, results in a table "in the route's order", with "Adding a result to the working set is
  GG2b's" (:15, since moved to GG2f) and `data-action`/`data-id` hooks; scenario **SP**.
- **What GG2f1a left to this part** (`away/GG2f1a:…/away/GG2f1a_AWAY_REPORT.md`, "What was not done", and its review
  table): GG2f1's cases 1, 2, 3 and 15.
- **The forwarder and the token:** a page `POST` carries `_csrf` (`apps/pages/server/csrf.ts`); a scripts-on module call
  goes through the `/v1` forwarder with `X-CSRF-Token` (`apps/pages/server/forward.ts`). This part needs no module call:
  the form is a plain post in both cases, and with scripts on the browser follows the 303 to the live page.

## Acceptance (red before, green after)

Scenario **GW**'s seeding rows, written first, after the last GW row on main when it is built (GW98 on `away/GG2g4`), and
one row in Scenario **SP** (GG3a's) saying the form is on each hit for an Editor; `apps/pages/test/govuk/graph-seed.test.ts`
(vitest, the real page service against a fixture Conduit) and one Playwright case in
`apps/pages/test/govuk/live-graph-expand.spec.ts` (scripts on: the node arrives once).

| # | Case | Expected | The planted fault that shows it red (rule 15) |
| --- | --- | --- | --- |
| 1 | An Editor adds the hit "Pier office" (synthetic) with scripts off | one `POST …/working-set/add-by-ids` whose recorded body **equals** `{node_ids: [<id>], link_ids: []}`; `303` to `/cases/graph?case=…` | `_csrf` passed through in the body (the route would drop it silently, so the body is asserted, not refused) |
| 2 | The same with scripts on | the node appears on the live page from the stream's frame, once | the page's module also applying the answer's delta (the fixture counts frames applied) |
| 3 | `not_shown: 1` | "It could not be added."; no id, no reason, no count but that | the page saying "hidden" or "not found" |
| 4 | **Access control (rule 4), the write:** a Viewer | no form on any hit; a hand-made post gets the route's 403, said "You need the Editor level on this case to change its graph." | the form offered without the level |
| 5 | **Access control, the case:** another unit's case, no level, a missing case, in the post's `case` | the same 404 page, words and status, as a path nothing serves; no call made after the case's refusal | a 403 passed through for no level |
| 6 | A hit id that is not one of the search answer's (a hand-made post) | sent as given: the route reads it for the reader and leaves it out if hidden, `not_shown` said as in case 3 | the page "checking" by a second search (a read the route already makes) |
| 7 | The cap (409 `limit_exceeded`) | the refusal page in `spec/02`'s words through `capSentence`; *Save a smaller view…* and *Cancel*; nothing added | the expansion's four choices offered |
| 8 | A 409 that is not the cap's | "It could not be added just now. Try again." | read as the cap's |
| 9 | No internal id in the HTML but the hidden field | none | the node id in visible text |
| 10 | The fixture | refuses as the route does: 403 `right_required` without `investigate`, 403 below Editor, 404 for another case, 422 for a body without `node_ids`; **an unknown key dropped**, as the plain model drops it; every body recorded | a fixture that accepts a Viewer's add |
| 11 | Keyboard | the form's button reached by Tab after its hit's row and activated by Enter, in `keyboard/search.spec.ts` (GG3a's) | — |

## Where its scenario goes

In Scenario GW, after its last row (the live page's), and one row in SP after GG3a's last. Never at the end of `spec/08`.

## Files it edits in place, and the append-only lists it adds to

- In place: GG3a's search page module (`apps/pages/server/search.ts`, its words and template, as GG3a names them), for the
  form on each hit; `spec/03` §3.2's one sentence.
- New: the post handler (`apps/pages/server/graphSeed.ts`), its words, the refusal template, `graph-seed.test.ts`.
- Append-only: `pageList.ts` (one line, the post's path), `tree-govuk/routes.yaml` (no new page path: the post path
  is not a page; the builder confirms whether `routes.yaml` lists post-only paths, as GR1b's New case does, and follows
  it), the scenario test's ids, I7a's table if a registry id is offered (none is expected).
- **Shared with streams being built now:** GG3a's search files (stream D's neighbour, cut in the line); the spine's
  `live-graph-expand.spec.ts` (GG2f1a's).

## What it waits for

**GG3a** (the search page; cut, in the line, not merged); **GG2f1a** (`capSentence`, the live page's expansion spec);
**GG2e1** through GG2f1a; **merges only after WS4b**. Nothing from the owner.

## Questions

None of the owner's kind. One for the conductor: GG2f1a's report proposes this row with `after: GG2f1a,GG3a,WS4b`; this
brief agrees.

## Checks

The pages list below, with the search and live graph scenario tests.

## Proposed slices.tsv row

```tsv
GG2f1b	GG2	Add to the case's graph on a GOV.UK search hit, scripts on and off: one add-by-ids with the hit's id alone, 303 to the live page, not_shown said It could not be added., the cap's refusal for an add in spec/02's words; spec/03 §3.2's words for add-by-ids; merges after WS4b (the owner's split of GG2f1, 29 November 2026; draft drafts_2026-11-29/graph_rest)	GG2f1a,GG3a,WS4b	2	lane/slice-GG2f1b	full	OspreyFlow_Core/apps/pages/test/govuk/graph-seed.test.ts,OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm exec --workspace apps/pages -- vitest run test/govuk/graph-seed.test.ts && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f1b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py	cd OspreyFlow_Core && npm test --workspace apps/pages && npm test --workspace packages/glass-shared && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && node scripts/version_isolation_check.mjs && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f1b uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py ../OspreyFlow_Build/tests/glass_trees/test_page_lists_merge.py ../OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py ../OspreyFlow_Build/tests/glass_trees/test_tree_parity.py ../OspreyFlow_Build/tests/glass_trees/test_no_react_check.py ../OspreyFlow_Build/tests/glass_trees/test_pages_foundation.py ../OspreyFlow_Build/tests/glass_trees/test_design_gates_reach.py ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/test_doc_citations_check.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_live_graph_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_search_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_cases_scenario.py && ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 UV_PYTHON=3.12 UV_PROJECT_ENVIRONMENT=$HOME/dev/osprey-acceptance/GG2f1b uv run --frozen ruff check .
```
