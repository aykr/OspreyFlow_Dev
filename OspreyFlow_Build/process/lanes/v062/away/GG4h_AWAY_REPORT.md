# GG4h away report: who owns or controls an entity, and its due diligence, as a GOV.UK page, read-only (29 November 2026, away build session)

Branch `away/GG4h`, from `away/GA1d` at `d313132a6` (GR1a is on `origin/main` and in this branch). Nothing was pushed or merged, and
`main` is untouched. Every test ran through `REPO=/home/ospreyflow_build/away-ask ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at
nice 19. All data is synthetic (suppliers, holding companies, a shipping firm; every name made up).

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`,
`osprey.yaml` and `data/`. No decision record is needed, so there is no diff file. No Conduit file changed.

**The merge timing is the owner's (question 0b).** His word for this round: parts that draw on the live graph merge only after WS4b.
GG4h is built now, as he asked, and **waits for WS4b to merge**. Scenario OW says so too.

## What was built

One page, `/cases/ownership`, GOV.UK tree only, GET only, no script, in GR1a's query form:

- **`?case=<id>`, the find form.** It reads `GET /v1/me/rights` (no `trace_ownership`: GR1a's 404 page), then the case's own read
  `GET /v1/investigations/{id}` for its gate alone. A GET form: "Organisation, account or person", *Find*.
- **`&q=<words>`, a find.** The rights, then one `POST .../suggest` of exactly the React place's body (contains, ignoring case,
  Organisation, Account and Person, 10). Each match is a link by name, then its type, in the route's order. "Nothing by that name in this
  case." when none; a sentence when the route says more matched (`more`; the React place does not say it, rule 2). Fewer than 2
  characters: an error summary and nothing asked for it.
- **`&node=<id>&type=<type>[&threshold=<n>]`, one entity.** As the React place: a Person, `GET .../kyc/{id}` alone; an Organisation, KYC
  then `GET .../ownership/{id}?threshold=<n>`; an Account, the trace alone. `kyc_not_applicable` is never asked for.
  - The due diligence: a summary list (Verified or Unverified, "Medium risk (40)", assessed on, each factor "words (+weight)"), and the
    verifying documents as a table (title, kind, expiry, state), never a document's id; none is "Verifying documents: none you can see".
  - The trace: "Who stands behind …", the threshold as a GET form ("Beneficial owner at (%)", *Trace again*), the beneficial owners'
    line in the React words, a warning for each circle ("… — traced once, not round and round."), and the table "Every owner and
    controller" (Party, Type, Cumulative share, Notes, Chains), each chain a list item from `describeChain`, with " = 40%",
    " — control" or " — share unknown" after it, as the React place writes it.
  - A threshold not above 0 and at most 100 is the React sentence in an error summary, the value kept, and nothing asked.
  - A 409 `ownership_too_complex` (from the trace, or from an organisation's KYC, which traces its owners) is "This structure is not
    traced: <the route's words>." (the React client's sentence), a 409, no table, no line.
- **Every refusal is GR1a's 404 page**, byte for byte: no right (the rights read, or a route's 403), no level, another unit, no case, an
  entity not seen or not there, and any address the page has no use for (asks nothing).
- **The case's page** (`cases.ts`, `cases.njk`) now reads `GET /v1/me/rights` last and links "Ownership and due diligence in this case"
  only for `trace_ownership`; rights that cannot be read show no link and say so.
- **The move (question 6 (a)):** `percent`, `describeChain` and `ownerNotes` moved byte for byte (checked) from
  `apps/workspace/src/ownership/OwnershipPlace.tsx` to `packages/glass-shared/src/ownership/words.ts`, exported by the index; the React
  place now imports them. That is the only `apps/workspace` change. The React place's suite: 6 of 6 after the move; with "share not
  stated" changed in the moved file it went red (`lists a party's chains in words, share by share`).
- **Not built:** *Show the structure on the canvas* (Editor, a write; GG2f's). The page never asks `.../canvas`; the scenario test
  plants that call and sees it caught.

## The fixture is the real routes' (the part's own proof)

`apps/pages/test/govuk/ownershipWorld.json` is a synthetic graph (parties, links, documents, one party marked SECRET above the analyst,
a 501-owner organisation). `tests/glass_trees/test_govuk_ownership_scenario.py` runs the **real** `GET .../ownership/{id}`,
`GET .../kyc/{id}`, `POST .../suggest` and `GET /v1/investigations/{id}` in process over it: the real app, rights, case gate, exception
handlers and serialisation, the real `ownership.py` and `kyc.py`, the real `ComputeRustworkxAdapter` and search service. Only the graph
is a stand-in (`_Graph`: `get_node`, `expand`, `suggest_nodes`), each element judged by the adapters' Python access predicate
`handling_readable`. Every answer and refusal the fixture sends (`answers`, `refusals`) must equal the real routes' (KYC's
`assessed_on` aside, which is today's date). It also shows the hidden party is really filtered: a reader cleared SECRET is sent it.
The real order was found, not assumed: the right before the case's gate, and before the threshold's own 422.

## Built to (a), for the owner to confirm

Every question was (a), as the rulings say. Beyond the brief, built the narrower way:

1. **The find form and a find also read the rights** and are the 404 page without `trace_ownership` (the brief named only the case's
   link). Without this, a Data Engineer (who holds `investigate`, all the suggestion asks) could use the find and be refused after.
2. **An entity's address carries its type** (`&type=`, one of the three the find offers). A reload cannot otherwise tell a Person from
   an Organisation without a read the brief does not name. A type not offered is the 404 page. A forged type changes only which of the
   reader's own permitted reads is asked (an Organisation's address given `type=Person` shows its due diligence only; a Person's given
   `type=Organisation` is also traced, as the route allows); nothing is shown that the routes do not send this reader.
3. **A party with nothing to call it by is "An unnamed Organisation"** (its type). The shared `nodeName` falls back to the type and the
   last six characters of the id, and the KYC route's `party_name` to the whole id; neither reaches the page (rule 7).
4. **The find form reads the case's own route for its gate** (so a case the reader may not see is the 404 page); nothing of it is drawn.
5. **Days are written as days** ("31 January 2099", `formatDay`), not the React place's `2099-01-31`.
6. **A new `ownership` row; `matrix-ownership` narrowed to "Matrix view"** (question 2 (a)). `FUNCTIONS.yaml` now has 51 rows, so the
   count is 51 in `test_functions_yaml.py`, `test_tree_parity.py` and the help, admin people, pack trends and alert queue scenario tests.
7. **The suggestion's own 422** is said in the page's words ("That could not be looked for as it is. Try a shorter part of the name.").

## Of the owner's kind

- **Merge after WS4b** (0b), above.
- **GG2d overlap:** GG2d also changes the `matrix-ownership` row. Whichever merges second takes both sides (the brief says so). The
  count of 51 assumes GG2d adds no row.
- **Found in the React place, not changed here (the brief kept the workspace change to the move):** it shows part of an id for an
  unnamed party (`nodeName`'s fallback), shows a KYC name that the route set to the id (`party_name` falls back to `party.id`), and
  never says the suggestion's `more` (a cut list shown as complete, rule 2).

## Red, then green

Red, at `6dcb184ee` (scenario, tests, fixture, world; product files set aside to a scratch folder for the run, then restored):

```
cd OspreyFlow_Core && REPO=… d246_ns.sh nice -n 19 npm exec --workspace apps/pages -- vitest run test/govuk/ownership.test.ts \
  test/govuk/cases.test.ts test/govuk/case-views.test.ts
  → ownership.test.ts failed to import (no page); CS8, CS22, CS59 failed (the case page's new rights read): 3 files failed
… uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_ownership_scenario.py
  → 45 failed, 9 passed
```

Green (the same commands): `ownership.test.ts` **25 of 25** (OW1 to OW21; OW21 is five cases of plants), cases and case-views
**59 of 59**, the scenario test **58 passed**. Browser: `keyboard/ownership.spec.ts` and `scripts-off/ownership.spec.ts` **5 of 5**
(OK1 to OK3, OO1, OO2).

Planted at the real call site (rule 15), each seen red with its anchor present, then restored from a saved copy:
- `ownership.njk`, a match's link given `tabindex="-1"`: OK1 and OO1 red.
- `ownership.njk`, the threshold form made a POST: OK2 and OO2 red.
- `ownershipWords.ts`, `partyName` returning `nodeName`'s fallback: OW1 and OW2 red.
- `glass-shared/src/ownership/words.ts`, "share not stated" changed: the React place's suite red.
- In-test plants on the real page, view and answer (OW6, OW15, OW21): a share as worked out, `share_unknown` dropped, control as a share,
  a chain or a circle twice, a placeholder row, the threshold kept at 25, an id printed, a 403 said, a skipped heading, a field with no
  label, a script, a tab stop, each required field removed and given a wrong shape, each census list swapped; and the fixture refusing
  every named refusal as the world (held to the real routes) says.
- In the scenario test: 37 plants on the inputs, 5 on the world, 1 on the fixture's role rights.

The row's checks (`checks.sh`), final run at `cc69171fa`:
- `npm test --workspace apps/pages`: 1,352 passed, 3 failed. Two are the known traversal probes (`assetsTraversal.test.ts`,
  `foundation.test.ts`), as on a clean main. The third was this part's: `foundation.test.ts` pins `FUNCTIONS.yaml` at 50 ids; it now
  says 51 (fixed in the report's commit, rerun: only the traversal probe fails in that file). CS61 passed in this run.
- `npm run lint`, `npm run typecheck`, `no_react_check.mjs`, `ruff check .`: exit 0. The pages build's `tsc -p tsconfig.build.json`: clean.
- The row's Python list: 906 passed. Separately, the whole `tests/glass_trees/` folder: 1,904 passed, 1 failed (a spec helper named
  like a browser call, fixed in `cc69171fa`, its file rerun 71 of 71); the ownership, pack trends, alert queue, case clients and
  citation tests together: 237 passed. The React Ownership place: 6 of 6.

## Files touched

- New: `OspreyFlow_Core/apps/pages/server/ownership.ts`, `server/views/ownershipWords.ts`, `tree-govuk/ownership.njk`,
  `packages/glass-shared/src/ownership/words.ts`; tests `apps/pages/test/govuk/ownership.test.ts`, `ownershipConduit.ts`,
  `ownershipWorld.json`, `ownershipServer.ts`, `keyboard/ownership.spec.ts`, `scripts-off/ownership.spec.ts`;
  `OspreyFlow_Build/tests/glass_trees/test_govuk_ownership_scenario.py`.
- Changed: `apps/pages/server/cases.ts` and `tree-govuk/cases.njk` (the rights read and the link), `server/pageList.ts`,
  `server/types/glassShared.d.ts`, `tree-govuk/routes.yaml`, `FUNCTIONS.yaml`; `apps/workspace/src/ownership/OwnershipPlace.tsx`
  (imports only); `packages/glass-shared/src/index.ts`; `spec/08` (Scenario OW, before Scenario S).
- Tests changed only where this part makes them untrue: `cases.test.ts` (CS8's read list, CS24's), `case-views.test.ts` (the read
  list): the rights read; the seven count pins named above.

## Shared lists added to

`pageList.ts` (`ownershipPage`), `routes.yaml` (`/cases/ownership`), `FUNCTIONS.yaml` (row `ownership`), `glassShared.d.ts`
(`percent`, `describeChain`, `ownerNotes`, `nodeName`, with their shapes, held to the package by `OWNERSHIP_STUB_CONFORMS_TO_THE_PACKAGE`),
the glass-shared index (`ownership/words`). `tests/harness/test_pages_setting.py` needed no change (it no longer pins the route list).

## Review as a stranger: gaps, and what could not be checked

Found in review and fixed: an unnamed party, markup in a name and the suggestion's 422 had no case (added to OW1 and OW2); a nunjucks
keyword (`none`) used as a word's key; the threshold read as drawn when it is checked; a plant anchored in another class of
`domain.py`; the scenario test naming the shared client's path in a shape another gate reads as an old path; a spec helper's name
clashing with a browser call's.

Not tested or not checkable here:
- **No real graph store.** The trace's walk is the real code over a stand-in graph; ArcadeDB's own access step is its conformance
  suite's. The stand-in returns an expand's far ends and never the seeds; the real adapter's order of nodes may differ (the page keeps
  whatever order it is sent).
- **The index-backed suggestion** is not run (no index); a "contains" find always goes to the graph, so `limited` is always false.
- **No axe scan** on any GOV.UK page, as GR1a reported.
- **`case-views.test.ts` CS61** timed out at 5 s in the first full run (passes alone, 3.3 s, and passed in the final run); the case page's extra read adds a little to it.
- The traversal probes (`assetsTraversal.test.ts`, `foundation.test.ts`) fail as on a clean main.
- `graphify update .` was not run: `graphify` is not on this account's PATH.

## Catch-up, 29 November 2026

Reviewed by the ASK2 away review session (30 November 2026), which did not build this part, on branch `catchup/ask`. The branch is
level with origin/main `d0027a2a4`, with `away/GA1e` merged in (`7433bf383`). This part's tip `18982c9c1` is an ancestor of the branch.
Every test ran through `d246_ns.sh` at nice 19. The unit's results are in `ASK2_UNIT_REPORT.md`.

- **Tests:** pages Vitest 1620 of 1621 passed (GW9, a port race, passed on the re-run). glass-shared 599 of 599, workspace 4028 of 4028.
  lint, typecheck, `no_react_check`, `version_isolation_check` and ruff were clean. `tests/glass_trees` with the words and no-client
  checks: 2242 passed, 24 skipped. GOV.UK Playwright (keyboard and scripts-off included): 288 passed. CSP `live-graph.spec.ts` passed.
  CS61, GV3, GV19 and SP17 timed out under load (load average about 16) and pass file by file.
- **Fixed:** the FUNCTIONS.yaml count in two scenario tests is now 54 (main's 53 plus this part's Ownership row): a merge conflict, resolved.
