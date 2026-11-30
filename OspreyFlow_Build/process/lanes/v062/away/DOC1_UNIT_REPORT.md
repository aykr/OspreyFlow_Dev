# DOC1 · unit report: catch-up review of 29 November 2026

Away review session, alone, on the owner's word of 29 November 2026. Level with `origin/main` at `7a256e323` (merge of slice CO3m).
Nothing is pushed. Two branches:

- **`catchup/docs`**: all nine parts. It is `origin/main` + `drafts/themes-assess` + `drafts/graph-rest` + `drafts/studio` + `away/GR1e2`
  + `away/GG3j` + `away/IS5g2` + `catchup/graph` (GRAPH1's reviewed GG2 stack, which the last three tips are built on), the fixes,
  and every part's "Catch-up, 29 November 2026" section and this report.
- **`catchup/docs-a`**: DOC1a alone, made to show the split holds. It is `origin/main` + the three drafts branches + `away/GG3f2`, and
  carries no commit of this review's. Its catch-up sections and this report are on `catchup/docs`.

**The tips.** Every part is in one of `away/GG3f2`, `away/GR1e2`, `away/GG3j` and `away/IS5g2` (`git merge-base --is-ancestor`).
`away/GG3j` was not named and is a tip: it holds `37e7a506f`, the `glassShared.d.ts` comment-opener fix, which is not in `away/GR1e2`.

## The parts, in order, and the split

**DOC1a: does not need WS4b.** It merges from `away/GG3f2` (one line of history: AE1 → AE2 → GR1g1 → GR1g2 → GG3f1 → GG3f2).

1. AE1: a case's assessment as a GOV.UK page, read and recorded by form.
2. AE2: subgraph and report export from the assessment page.
3. GR1g1: a case's brief written by form.
4. GR1g2: a brief's requirement given what answers it, by form.
5. GG3f1: marking words in a document as an entity, by form on the reader.
6. GG3f2: a document's extraction and its findings, by form on the reader.

No page of these mounts a Sigma module, and `test_the_real_trees_hold_the_window` passes on `catchup/docs-a`. **But `away/GG3f2`
carries parts of other units, by the owner's exceptions:** GR1a, GR1f1, GR1f2, GR1f3, I7a, I11, GA1b, GG3c and GG3e. GG3c, GG3e and
I7a are in `catchup/graph2`. GR1f1 to GR1f3 and GA1b are in no catch-up branch I could find. DOC1a merges with those parts or after them.

**DOC1b: needs WS4b.**

7. GG3j: **nothing is built.** It stopped at its brief's security condition (case 4: the dossier route, under Access). The branch holds
   merges, the type-check fix and the report.
8. GR1e2: restoring a step of a case's history by form, then the live graph.
9. IS5g2: Verify's graph on the GOV.UK tree. It mounts Sigma itself (`tree-govuk/studio/verify.njk` → `modules/graph/studio-verify.page.ts`).

GG3j, GR1e2 and IS5g2 are built on the GG2 stack (GG2a to GG2g4), whose saved view and live graph pages mount Sigma. On
`catchup/docs`, `test_the_real_trees_hold_the_window` names eight mounts: the saved view, live graph and Studio Verify templates and
their server files. So DOC1b merges after WS4b, and after GRAPH1 (`catchup/graph`).

## Acceptance commands (the union), and what they gave

From `OspreyFlow_Core`, with `REPO` set, through `~/osprey-d246/d246_ns.sh` at `nice -n 19`:

```
.venv/bin/python -m pytest -q -p no:cacheprovider ../OspreyFlow_Build/tests/glass_trees
npm test --workspace apps/pages
npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts \
  keyboard/assessment.spec.ts keyboard/cases.spec.ts keyboard/case-brief.spec.ts keyboard/document.spec.ts \
  keyboard/case-history.spec.ts keyboard/studio-verify.spec.ts \
  scripts-off/case-brief.spec.ts scripts-off/document.spec.ts scripts-off/case-history.spec.ts scripts-off/studio-verify.spec.ts
npm exec --workspace apps/workspace -- vitest run src/export
npm run typecheck && npm run lint && npm run build --workspace apps/pages -- --out <tmp>
```

The parts' own vitest and pytest files are all inside the first two lines: `assessment`, `assessment-export`, `case-brief`,
`case-brief-attach`, `case-settings`, `cases`, `case-views`, `document`, `document-designate`, `document-findings`, `case-history`,
`studio-verify`, `studio-verify-graph` and `bundleRules`, and the `test_govuk_assessment`, `cases`, `document` and `studio_verify`
scenario tests.

| | `catchup/docs-a` (DOC1a) | `catchup/docs` (all) |
| --- | --- | --- |
| glass_trees | 1,943 passed, 0 failed | 2,185 passed, 6 failed: GRAPH1's five glass-shared guards (Q-GRAPH1-4) and the Sigma window (WS4b) |
| pages vitest | 1,477 / 1,480: 2 asset probes (environment, red on main too), CS61 (timeout; alone 23/23) | 1,787 / 1,792: 2 asset probes, CS61, GV3, GV19 (timeouts; alone 51/51) |
| Playwright (parts' specs) | 30 / 30 | 44 / 44 |
| workspace `src/export` | 34 / 34 | not rerun (no change) |
| typecheck, lint, build | clean | clean |

Before this review's fixes, `catchup/docs` had 28 glass_trees reds (all from the GG2 stack; GR1e2's report found the same 28) and
the GW57 red.

## Fixed

- **The merge of `away/IS5g2`** (`fa869f5be`). Eight glass_trees tests took IS5g2's side, GS3's general check (a routed row's route is
  in the route list). `test_govuk_cases_scenario.py` kept GR1e2's history-row check, and `test_tree_parity.py` 54 rows. In
  `glassShared.d.ts`, the assessment, timeline and Ask declarations were kept and the comment opener with them. An add/add on the
  drafts' `IS5d5_PARITY_LINE.diff` kept main's, the owner-dated copy.
- **The merge of `catchup/graph`** (`3a8ca8a57`). The alert queue's route check is GS3's. Every `FUNCTIONS.yaml` count pin is 54
  (alert queue, pack trends and `foundation.test.ts`): GR1e2 adds `case-history`.
- **GW57** (`a3603639c`). GA1b raised the page service's form reader to 32 kB, so 5,001 one-line identifiers (20 kB) reach the page's
  own count, which refuses them with the figure (422) and sends nothing. The case pinned the 16 kB reader's 413.

## For the backlog

- The two asset-traversal probes (`assetsTraversal.test.ts` "the probe is red against a route that filters by type and hash and
  nothing else" and `foundation.test.ts` "the traversal probe is red against a route that joins the decoded path") fail on bare
  `origin/main` in the d246 namespace. The naive route leaks nothing there, so in this environment the probe cannot be shown red.
  The real route is still probed and refuses. Find out why: the namespace's tmpdir, or the HTTP helper's normalising.
- CS61, GV3 and GV19 time out at vitest's 5 s at a load average of about 17. `catchup/graph2`'s `842e56f03` gives CS61 30 s; GV3 and
  GV19 want the same.
- A list over 32 kB is still the page service's bare 413, not the brief's words with the figure.
- AE1: `SaveJudgementRequest.probability_band` is a free string; the Conduit does not check it against the yardstick.
- GG3f1: the scripts-on selection module is not built. GG3f2: the scripts-on "Reading the document…" module and question 2 (an
  email's reader, waiting on GG3d1) are not built.
- GR1e2: its walks do not assert the fixture received the POST (the vitest cases do), and the restore never ran against a real store.
- IS5g2: no Default-tree twin, and no perf run at a sample's size.
- `graphify update .` was not run: `graphify` is not on this account's PATH.

## Access

- **On main, found by GG3j:** `GET /v1/investigations/{case}/dossier/documents/{document}` (`services/api/app.py:6356`) returns a
  document's full text to anyone in its unit with `investigate` and a Viewer level on any case, whether or not the document is in that
  case's datasets or within the reader's clearance. A 200 against a 404 also gives away whether the id exists.
- **On main, recorded by AE1:** `contradicting` citations are not checked at save, so a forged form can store a node id the saver
  cannot see. The read then flags the judgement for every reader.

## For the owner

1. **The dossier route** (GG3j's finding). (a) Recommended: gate it as `document_reader.read` is, with
   `working_set.visible_node(case, document, principal)` before the text, and a 404 otherwise. Three access-control tests against the
   real adapters (another case's dataset, above the reader, the case's own document at the reader's level). It is a Conduit part of
   its own, and ADR-150's sentence on `owning_unit` may want an amendment. (b) Leave it for 0.7.1, with GG3j not built until then.
   GG3j waits for it either way.
2. **GA1b's 32 kB form reader** now decides GW57 (GG2f2's question). (a) Recommended: keep 32 kB; 5,001 lines are refused in the
   brief's words. (b) Go back to 16 kB, and GW57 goes back to the bare 413.
3. **GR1e2 question 5:** `/cases` is written as `cases-and-views`' route, so the row counts as complete before WS4b and stream C.
   (a) Keep it. (b) Revert the route and its pin lines until DOC1b merges.
4. **GR1g1:** the brief is at `/cases?case=<id>&brief=1`, not the brief's `/cases/brief?case=…`, to avoid a new `FUNCTIONS.yaml` row.
   (a) Keep. (b) A row and path of its own. Also: the case page's brief link is drawn by level alone, so an Author without
   `share_case` sees the link and then a read-only brief. (a) Keep. (b) Read the rights on the case page, which changes CS's pinned reads.
5. **GR1g2:** titles on the brief's page only, and the case page names an attachment by its kind (CS4). (a) Keep. (b) Titles on the
   case page too, which changes CS4, its census and `cases.njk`.
6. **AE1:** a flag's reason can carry a node id ("cited node … was superseded"), drawn as sent, as React does. (a) Keep. (b) The page's
   own words.
7. **AE2:** the exported report file names who recorded each judgement and raised each gap, as React's builder does. (a) Keep, for
   both trees. (b) Remove them from the shared builder.
8. **IS5g2:** no Default-tree twin, per this build's GOV.UK-only instruction. (a) Keep. (b) A twin as a part of its own.
9. **GRAPH1's Q-GRAPH1-4** (the five glass-shared guards) holds DOC1b's glass_trees run red too; it is answered in GRAPH1's report.

## What the unit waits for

- **DOC1a** (AE1, AE2, GR1g1, GR1g2, GG3f1, GG3f2): nothing of its own, and not WS4b. It waits only for the other units' parts that
  `away/GG3f2` carries (GR1a, GR1f1 to GR1f3, I7a, I11, GA1b, GG3c, GG3e) to merge first or alongside. The source to merge is
  `away/GG3f2`, plus `catchup/docs`' report commits.
- **DOC1b** (GG3j, GR1e2, IS5g2): WS4b (the Sigma window, I20), GRAPH1 (`catchup/graph`) and the owner's Q-GRAPH1-4. GG3j also
  waits for the dossier route fix (owner question 1); nothing of it is built.
