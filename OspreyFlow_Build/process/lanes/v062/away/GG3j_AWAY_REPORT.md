# GG3j · away report: stopped at the brief's security stop-condition (case 4)

**Away build session, 29 November 2026, branch `away/GG3j`.** Nothing of GG3j is built. The brief's acceptance case 4
says: *"The builder first checks whether the route refuses a document outside the case's datasets … if it answers, the
builder stops and reports a security finding, and builds nothing around it."* It answers. This is that report.

## What is on the branch

1. `76f2f5a1e`: the merge of `away/GG3f2` (documents, the case brief, I7a and GA1b). It merged cleanly.
2. `75a87dfbf`: the merge of `away/GG2g4` (the graph spine). It had four conflicts, each resolved by keeping both
   sides; neither side's lines were dropped:
   - `apps/pages/test/govuk/playwright.config.ts`: the comment only (both slices' notes on `globalSetup`). The setting
     I7a's `registryCoverage.test.ts` case 8 pins is the same on both sides.
   - `OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py` `KNOWN_WITHOUT_SCENARIO`: GG3f2's side removed
     `ask-chat` (GA1b wrote its scenario) and GG2g4's side removed `working-set` and `matrix-ownership`. All three
     removals are kept.
   - `apps/pages/server/types/glassShared.d.ts`: the Ask and export declarations and the Matrix and cap ones, both kept.
   - `spec/08_ACCEPTANCE_SCENARIOS.md`: scenario TL (GG3c) and scenarios GV and GW (GG2b and the spine) were inserted at
     the same place. Both are kept, TL first.

   I did not run the pages or Python suites over the merged tree at the time. GR1e2, branched from here, did: the type check
   failed, because the keep-both resolution of `glassShared.d.ts` lost a `/*` comment opener. The fix is cherry-picked here as
   `37e7a506f`. GR1e2's report lists the 28 glass_trees cases and the citation check that fail on this merged tree before any of
   its own work: they come with the two merged branches.
3. This report and `GG3j_records/` (the probe and its output).

## The security finding

**`GET /v1/investigations/{case}/dossier/documents/{document}` returns a document's full text to any reader in the
document's unit who holds `investigate` and a Viewer level on *any* case. It returns the text whether or not the
document is in that case's datasets, and whether or not its marking is above the reader's clearance.**

### Where

- The route (`OspreyFlow_Core/services/api/app.py:6356-6377`) gates on `require_right(INVESTIGATE)` and
  `InvestigationViewerDep`, the reader's level on the case named in the path. It then hands the document id straight to
  `dossier.get_document_view`. Its own comment says so (`app.py:6352-6353`): "`investigation_id` is not this route's
  own access-control scope (`owning_unit`, via `principal`, already is)".
- `get_document_view` (`services/api/dossier.py:66`) reads the text first, with
  `candidates.get_document_text(document_id, principal)`.
- `get_document_text` (`services/api/review.py:427-438`) runs
  `SELECT text FROM document_texts WHERE document_id = $1 AND owning_unit = $2`. The table
  (`review.py:94-99`) has only `document_id`, `text`, `owning_unit` and `created_at`: it holds no dataset and no
  handling, so the query cannot narrow by either.
- The findings read beside it (`list_for_document`, `review.py:314-333`) *is* narrowed to the case's datasets
  (`reach_clause`). The spans are narrowed through the graph (`narrow_to_visible`). So the marks are withheld, but the
  words they mark are not.
- The reader's own route does it properly. `document_reader.DocumentReader.read`
  (`services/api/document_reader.py:121-126`) first asks `working_set.visible_node(case, document, principal)` and
  refuses with `DocumentNotFoundError` unless the Document is visible in the case. Only then does it call the same
  `get_document_view` (`:167`). The module docstring (`:9-11`) states the rule the dossier route lacks: "A Document
  above the caller, one not in the case, and a node that is not a Document all answer `DocumentNotFoundError`".
- ADR-150 (`spec/06_DECISIONS.md:38342-38345` and `:38560`) calls the `owning_unit` rule "narrower than the Document
  node's handling". That holds only where the node's handling and the case's datasets are also applied, as search
  applies them. On the dossier route `owning_unit` is the *only* limit.

### Evidence (run, not read)

`GG3j_records/case4_probe.py` runs the real `dossier.get_document_view` and the real `ExtractionCandidateStore` over a
recording pool. The pool holds one synthetic `document_texts` row and answers each query as its WHERE clause reads. The
reader is scoped as the route would scope them: case A's datasets `["ds-a"]`, clearance OFFICIAL, unit `unit-1`. The
document belongs to another case's dataset `ds-b` and is SECRET, in the same unit.

```
cd OspreyFlow_Core && REPO=$PWD/.. bash ~/osprey-d246/d246_ns.sh env PYTHONPATH=.:packages \
  .venv/bin/python ../OspreyFlow_Build/process/lanes/v062/away/GG3j_records/case4_probe.py
```

The output (`GG3j_records/case4_probe.txt`):

```
SQL: SELECT text FROM document_texts WHERE document_id = $1 AND owning_unit = $2 | params: ('doc-b', 'unit-1')
SQL: SELECT * FROM extraction_candidates WHERE document_id = $1 AND owning_unit = $2 AND (dataset_id = ANY($3::text[]) OR dataset_id IS NULL) AND (view_id IS NULL OR view_id = $4) ORDER BY created_at | params: ('doc-b', 'unit-1', ['ds-a'], None)
principal datasets: ['ds-a'] clearance: OFFICIAL
document: {'dataset': 'ds-b', 'classification': 'SECRET'}
ANSWERED: doc-b text length 45 spans 0
```

The case's datasets reach the findings query and not the text query. The reader's clearance reaches neither.

**What I could not check:** a run against a real Postgres and ArcadeDB through the HTTP route. The test namespace has
the store ports closed, and starting the dev stack is outside this session's remit. The route adds nothing between
its gate and the call (`app.py:6367-6369`), so the probe exercises the same call the route makes. The real
access-control test for the dossier (`tests/services/api/test_dossier_access_control.py`) checks only hidden spans and
pending candidates. No case there asks for a document outside the case, or one above the reader.

### Who it reaches

Someone in the same unit as the document, holding `investigate` and a Viewer level on some case, who knows or obtains
the document id. Rule 3 is broken twice:

- The text is returned, so its content is disclosed.
- A 200 against a 404 tells the reader whether a document id exists in their unit, whatever its case or marking.

## Why nothing was built

The brief forbids building around it. A page that reads the route as the person, as GG3j's would, inherits whatever
the route answers. The brief's case 4 expects the page to leave such a document out, and a page cannot do that if the
Conduit answers. Any page-side filter would be the "applied in the Conduit after retrieval" (or worse, in the Glass)
that rule 3 forbids.

## For the owner: the likely fix (not built, needs your word, and maybe a decision record)

Gate the dossier route as the reader's route is gated. Before reading the text, ask
`working_set.visible_node(investigation.id, document_id, principal)`, and answer `DocumentNotFoundError` (404) unless
it returns a Document. The case's datasets and the reader's clearance then apply through the graph adapter, as
`document_reader.read` already does it. The tests that would fail if this were violated (rule 12) are three, each
against the real adapters in `test_dossier_access_control.py`:

- a document of another case's dataset, same unit, answers 404;
- a document marked above the reader answers 404;
- a document of the case at the reader's level still answers.

The branch leaves no diff for this. It changes a Conduit read path's access control, which the brief says GG3j does
not touch ("no Conduit change"), so the fix is a part of its own. I did not judge whether it needs an ADR amendment
(ADR-150's sentence on `owning_unit` may want correcting at the same time).

GG3j can then be built as its brief has it, unchanged.

## Built to (a), for the owner to confirm

None. The part stopped before any question arose.

## Catch-up, 29 November 2026

Away review session (unit DOC1, `DOC1_UNIT_REPORT.md`). Level with `origin/main` at `7a256e323`.
Tested on `catchup/docs`: `origin/main` + the three drafts branches + `away/GR1e2`, `away/GG3j`, `away/IS5g2` + `catchup/graph`
(GRAPH1's reviewed GG2 stack). Through `~/osprey-d246/d246_ns.sh` at nice 19:

- `OspreyFlow_Build/tests/glass_trees`: 2,185 passed, 24 skipped, 6 failed. The six are the ones GRAPH1 left: the five
  glass-shared guards of Q-GRAPH1-4 (the owner's) and `test_the_real_trees_hold_the_window` (I20, red until WS4b shuts the window).
- `npm test --workspace apps/pages`: 1,787 of 1,792. The five: the two asset-traversal probes, which fail on bare `origin/main` here
  too, and CS61, GV3 and GV19, 5-second timeouts under load that pass alone (51 of 51).
- The GOV.UK Playwright config, every part's keyboard and scripts-off specs (assessment, cases, case brief, document, case history,
  Studio Verify): 44 of 44. `npm run typecheck`, `npm run lint` and the pages build: clean.

Fixed on `catchup/docs`: the merge of `away/IS5g2` (eight glass_trees tests took GS3's general route check, with the cases
history-row check and 54 rows kept; `glassShared.d.ts` kept both sides). The merge of `catchup/graph` (every row-count pin is 54,
`foundation.test.ts`'s included). GW57 now expects the 422 with the figure, since GA1b's 32 kB form reader lets 5,001 lines through
(`a3603639c`).

Nothing of GG3j is built: its branch holds two merges, the type-check fix and this report. It waits for the dossier route's
access fix (the security finding above, under the unit report's Access list), and then for WS4b, since it sits on the GG2 stack.
