# GR5a2 away report: adding an item to a working pack (a trend, an assessment, a note, an alert)

Away build session, night of 28 November 2026, branch `away/GR5a2`, cut from `away/GR5a1`. Brief:
`drafts/reports-alerts:…/reports_alerts/GR5a2.md`; every question built as (a). GOV.UK page only; nothing pushed or merged into main;
tests only through `~/osprey-d246/d246_ns.sh` at nice 19.

## What was built

- **"Add an item"** on the Packs page's working pack (`apps/pages/server/packs.ts`, `tree-govuk/packs.njk`,
  `server/views/packsWords.ts`), two forms with no script:
  1. the kind (Trend, Assessment, Note, Alert: React's four, no entity), a `GET` to `/packs?case=…&pack=…&add=<kind>` (Q3 (a));
  2. one read as the person for the kind (`GET …/trends`, `GET …/judgements`, `GET …/alert-queue` with every row it sends (Q2 (a)),
     `GET /v1/handling-scheme`), drawn as radios, or a text area and the scheme's markings in order with React's words and none chosen
     (Q1 (a)); then "Add item", `POST …/items` with exactly the fields that kind needs, and `303` back to the pack with a banner
     "Added to the pack: …" naming the item by its title, statement, words or the alert's words (never an id).
  - Each refusal in words, nothing written: no words or over 4,000 or no marking → the error summary and the step again (422, the
    words kept); the store's "a note cannot be marked above what its author may read" is matched and said "You cannot mark a note
    higher than you may read."; a 404 is "That item cannot be added." for every kind; a 403 "Only an editor of this case can change a
    pack."; a picker the route refuses says "You cannot add this kind of item."; an empty picker says React's sentence with no choice
    and no "Add item".
- **Goldens** (`pack-routes`): `add-trend`, `add-assessment`, `add-alert`, `add-note` (each: the pack, the four pickers, one add, the
  pack again), `add-refused`, `pickers` (the SECRET editor), `add-viewer`, `quiet`. The add route runs for real; its trend figures
  (`app._trend_figures`) and an alert's evidence (`alert_queue.explain_with_evidence`) and the queue's rows
  (`alert_queue.monitoring_queue`) are stood in at their own seams, each as the reader (all or nothing for an alert). New stand-ins:
  the trend store, the judgement store, an ontology. `services.api.packs` joined the clock modules (an item's `added_at`).
- **Tests**: `test/govuk/packs-add.test.ts` (PK18 to PK32); keyboard PKK4 to PKK7, one per kind (rule 13); scripts-off PKO2, each kind
  by forms alone.
- **Scenario PK18 to PK32** in spec/08 (inside PK, after PK17); the `reports-packs` row carries PK1 to PK32 and slice `GR5a1, GR5a2`;
  `test_govuk_packs_scenario.py` holds a row to the test of the part that wrote it (`packs-add.test.ts` from PK18).

## Red, then green

Red (`6a27ac074`, the test before the add flow): `Tests 13 failed | 2 passed (15)` (PK27, no token, and PK29, no working pack, green
as guards; their plants are in PK32).

Green: see the final run below.

Final run on `672e177aa`:

```
pytest tests/glass_trees + the four named gate files   2356 passed, 24 skipped
npm test --workspace apps/pages                        1282 passed, 2 failed (the two traversal probes, the server's own: GR4b report)
npm run lint / npm run typecheck                       clean / clean
node scripts/no_react_check.mjs                        PASS (315 resolved packages, 287 source files, 111 modules reached, 0 bundle files)
ruff check . (Core)                                    All checks passed!
make design-check                                      pass 31, fail 0
playwright keyboard/ scripts-off/ (whole GOV.UK set)   59 passed
```

## Questions and findings

1. **Case 7's trend half cannot hold as the brief wrote it.** `GET …/trends` lists every saved trend of the case to any reader of the
   case with `run_analysis`: a trend definition carries no marking, so there is no "trend only the SECRET reader may see" to leave
   out. Its figures are counted as the adder when it is added. Built and said so in PK24; the assessment and alert halves hold (the
   OFFICIAL reader is never offered the SECRET reader's assessment or alert). Not a security fault as far as this page can see: the
   list carries titles and definitions, not figures. If the owner wants trend titles marked, that is a Conduit change and a decision.
2. **The golden Conduit answers a golden file's writes in turn**, refusals included, so a case that posts several refused writes posts
   them in the order the route was asked them (PK25 says so).
3. **Case 12 (a published pack has no add)** is structural on this page: it reads only the working pack, so a reader who may not read
   it gets the unknown path's page, with no form (PK29).
4. No owner's-kind question.

## Not done

- No scan-map row (the conductor's). `graphify update .` not run.
