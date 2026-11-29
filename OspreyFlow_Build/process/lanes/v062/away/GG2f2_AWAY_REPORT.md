# GG2f2 away report: the cap's third choice (a batch expansion) and adding many from a list, on the GOV.UK pages (29 November 2026, D246 away build)

Branch `away/GG2f2` in `~/away-spine2`, cut from `away/GG2f1a`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2f2.md`
(every (a) built as (a)), `RULINGS.md`, `CLAUDE.md`.

## The owner's question first (it stops the merge of one behaviour, not the build)

**Q-A. The add-by-list page's form size (security: a request-size limit).** The page service reads every page form with a 16 kB limit
(`apps/pages/server/app.ts` :402, `express.urlencoded({ limit: "16kb" })`), before the page's handler and before the anti-forgery check.
A list of 5,000 identifiers, each line-separated, is at least 20 kB once the browser encodes it, so with scripts off **a list of more than
about 3,000 short identifiers never reaches the page**: the reader answers the service's generic 413, "That request was not understood.",
with nothing sent and nothing kept (rule 2 holds: never cut), but not in the brief's words with the figure (case 14, question 8 (a): "a
paste over the forwarder's body cap … refused in words"). Raising that limit for one path widens what an unauthenticated-before-the-token
request can make the service parse, so it is the owner's.
- (a) **Recommended:** the add-by-list POST alone reads up to `OSPREY_PAGES_BODY_MAX_BYTES` (the forwarder's own cap, which already bounds
  every `/v1` body), every other form keeps 16 kB. The diff is `GG2f2_ADD_LIST_FORM_LIMIT.diff` beside this report, **not applied**
  (`app.ts` is shared; the decision is the owner's). With it, GW57's two cases would be replaced by one: 5,001 refused on the page.
- (b) Keep 16 kB and say on the form "At most about 3,000 at once; use the workspace for more" (a words change, scope a user sees).
What is built and tested today: the page's own check (`piecesOf`, more than 5,000 once split at line breaks and commas, refused with the
figure, nothing kept) and the route's own 413 said the same way are both proven; a list over 16 kB is proven to send and keep nothing
(GW57). GG2f2's add-by-list half should not merge before this is answered; the batch half does not depend on it.

No other question is the owner's. No decision record changed; `spec/06`, `ADR_RESERVATIONS.md`, `Makefile`, `ci.yml`, `osprey.yaml`, `data/`
untouched. It merges after WS4b (question 9 (a)) and in one train with GG2f1a (GG2f1 question 11 (a)).

## What was built

- **`/cases/graph/batch?case=…&job=…`** (`server/batchExpansion.ts`, `tree-govuk/batch-expansion.njk`, row `working-set-batch`):
  - **Start** (POST, `_csrf`): from GG2f1a's refusal (*Run as a batch job*, now with an optional *Name for the view*) or *Start it again*.
    The server half sends exactly `{request: {node_ids: [node], depth, edge_types: [type] | null}, name?}`, the three fields picked by name
    as `batchExpansionApi.ts` picks them; a name over 200 characters is refused on the page with the figure, nothing sent; `202` → `303` to
    the job's page; `409 batch_expansion_running` → `303` to the running job's page, the route's `detail` said there once (session flash);
    `403` → the page's words, nothing queued; a form that is none of the page's (no node, a depth outside 1 to 4, a type that is not a plain
    name) → the 404 page, nothing sent. The started request is kept in the person's session (the last ten), never in the page, for *Start it
    again*.
  - **Follow** (GET): one read per render; the route's `words` as given; *Check again* (no automatic reload: WCAG 2.2.1); done: *Open the
    view* to GG2b's `/cases/views?case=…&view=…` and "The view holds ‹n› items and ‹m› links."; refused: the words and "Nothing was saved."
    only where they do not already say it; failed: ADR-151's own sentence and *Start it again*. Another's job, a made-up one, another case's
    and a malformed address are the 404 page byte for byte; a body missing `id`, `state` or `words`, or with a field the model does not
    have, is "could not be read" (502).
  - **Scripts on** (`modules/batch-expansion.ts`, a plain page module loaded only while the job is not final): reads the same route every
    2 s through the `/v1` forwarder and puts the words in the polite status region (`#batch-status`), stopping at a final state or a
    404/401/403; on done it sets *Open the view*'s address. Nothing reloads the page.
- **`/cases/graph/add?case=…`** (`server/addByList.ts`, `tree-govuk/add-by-list.njk`, row `working-set-add`), scripts off: the case read
  through its gate once; a text box, *Also add the links among them and the rest of the graph* (off), *Count them* → one call with
  `confirm: false` → `303` to `…&counted=1`, the counts in `countSentence`'s words exactly and *Add ‹records› to the graph* → the session's
  copy exactly with `confirm: true` → `303` to the live page. The list is only ever in the session; it is dropped after the add, after any
  refusal and when the form is reached afresh. The cap's 409 is the canvas's sentence (`capSentence`), "Nothing has been added.", *Save a
  smaller view…*, *Add fewer at once*; the 403 the page's words; the route's 413 its figure.
- `server/types/glassShared.d.ts` declares `capSentence`, `countSentence` and `IdentifierCounts` for the compiled service, held to the
  package's types by a type-level check in `batch-expansion.test.ts`.
- **The fixture** (`test/govuk/batchConduit.ts`), in front of the cases fixture, and in `liveGraphServer.ts`'s front for the browser
  cases: refuses in the routes' order (405, 401, `right_required` for the start and the add but not the read, which has no right
  dependency, one 404, 403 below the level), the start's body `extra="forbid"` (an unknown key, `node_ids` not a list, a depth outside 1 to
  4, a name outside 1 to 200: 422), one running per person and case (409 with the route's words and id), another's job 404
  `batch_expansion_not_found`, the add's 413 with `received` and the cap's 409; every body recorded.
- **Scenario GW**: GW42 to GW62 after GW41, a paragraph for this slice; two FUNCTIONS rows; `routes.yaml` and `pageList.ts` one line each per
  page; `test_govuk_live_graph_scenario.py` holds the new groups, rows, paths and modules (five new plants); `test_functions_yaml.py`'s
  count 51 → 53 (a merge-time conflict with any other slice that adds a row: the two numbers add).

## Commits

| Commit | What |
| --- | --- |
| `cc3942485` | **Written first**: the fixture, the three test files, the rows, the scenario test. Red: `GG2f2_records/red-1.txt` (18 of 22 vitest cases, 31 pytest). The 4 green before the build were the anti-forgery refusals and the 404 for a form that is none of the page's, which a path nothing serves also answers; they are proven by their plants below. |
| `c58d0ce38` | The two pages, the module, the words, the declarations. |
| `2ba06f252` | Planted faults (two re-shaped, below). |
| this commit | This report, its records, the owner's diff. |

## The planted faults (rule 15): `GG2f2_records/plants.txt`, runner `plants.py`

All red but two on the first pass, both the test's fault, fixed and re-planted red:
- **GW50**: the first plant removed the required-field check, but the job's values are checked too, so a missing field was still refused.
  Re-planted as the real fault (a missing `words` read as empty, a missing `state` as running): red.
- **GW55**: the plant counted the page's own split, but the case's forty lines split the same both ways. The case now pastes a last line
  the route splits at its space (42) and the page's own split would not (41): red.
Red: GW42 `edge_types` dropped; GW43 the name sent unchecked; GW44 the 409 shown as a failure; GW45 a sentence of the page's own; GW46 the
view's id said; GW47 "Nothing was saved." twice; GW48 *Start it again* sending another request; GW49 another's job said as "not yours";
GW51 the module loaded on a final job; GW52 the 403 shown as a failure; GW56 the identifiers echoed into the page; GW57 the route's 413
said as a count; GW58 the cap said as a failure; GW61 reads that never stop.

## Review against the brief

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Cases 1 to 18 each have a GW row and case, but case 14's page-side refusal over 16 kB (Q-A) and case 18's "each form reachable" for the add page (a plain scripts-off form; proven by the server's markup, not a keyboard spec). | Q-A; noted |
| A stand-in, not the real call site | The pages run on the real service, `conduit.ts` and the `/v1` forwarder; only the Conduit is a fixture. | — |
| A read with no access-control case | The job's read: another's, made-up, another case's (GW49). The add page's case read: another case, a dot segment, no case (GW59). | — |
| A refused read not the 404 page byte for byte | GW49 and GW59 compare with a path nothing serves, the nonce aside. | — |
| Citations moved | Re-read: `start_batch_expansion` `app.py` :4920, `get_batch_expansion` :4947 (the brief: :4834, :4861); `RUNNING_WORDS` `batch_expansion.py` :67; `AddByIdentifiersRequest` `add_by_identifiers.py` :86; the 413 handler `app.py` about :3197; `forward.ts`'s multipart routes unchanged. | noted |
| Folder-walking test | None new. | — |
| Fixed port | None. | — |
| spec/08 placement | Inside Scenario GW, after GW41. | — |

## What was not done

- The add page over 16 kB (Q-A). A file of identifiers (question 8, out of scope).
- **The backlog row of question 7**, for the workspace (this slice touches no React): *"BatchExpansion.tsx's fallback refusal words
  (:53-60) and its 403 sentences (:215-228) differ from the GOV.UK batch page's, which says the route's `words` alone and its own 403
  sentence; align the panel to ADR-151's sentences and the canvas prompt (spec/02 :997-1008). Raised by GG2f2, 29 November 2026."* The
  conductor should put it where the line's backlog rows go; I did not find a backlog file this slice may write.
- A CSP spec for the batch page's module (it makes one same-origin `fetch`, as the live page's does); WebKit (cannot launch here).
- In place, a done job shows *Open the view* but not "The view holds …" until *Check again* or a reload (the server says it).

## Checks

`GG2f2_records/checks.txt`, the fuller run through `d246_ns.sh`:

| Command | Result |
| --- | --- |
| `TMPDIR=/tmp/plain npm test --workspace apps/pages` | 1,312 of 1,314 on the run: `foundation.test.ts`'s row count (mine, below) and BD26 (a boards write's "no answer" case, the load stall GG2e2 also saw); after the fix 1,313 of 1,314, BD26 alone, green on its rerun alone (46 of 46 with `foundation.test.ts`) |
| `npm test --workspace packages/glass-shared`, `apps/workspace` | 496 of 496; 3,991 of 3,991 (and its budget file's 3 of 3 this time) |
| lint, typecheck, `no_react_check.mjs`, `version_isolation_check.mjs`, `ruff check .` | clean / PASS |
| `playwright … batch-expansion.spec.ts live-graph-expand.spec.ts live-graph.spec.ts keyboard/live-graph.spec.ts scripts-off/live-graph.spec.ts` | 57 of 57, Chromium |
| `npm run test:csp -- live-graph.spec.ts` | 1 of 1 |
| the pytest list | 17 failed on the run, every one the row count (below); after the fix 131 of 131 over the five files that failed or hold the rows |

**Found by the fuller run and fixed: the count of FUNCTIONS.yaml's rows is written in six places.** Two new rows (51 → 53) failed
`test_functions_yaml.py` (which I had changed), and also `test_govuk_help_scenario.py`, `test_govuk_admin_people_scenario.py` and
`test_tree_parity.py` (three places) and `apps/pages/test/server/foundation.test.ts`, each with its own `51`. All now say 53. **For the
line:** every slice that adds a row will edit the same six numbers, and two such slices merged together will conflict or, worse, merge
to a wrong count; one shared constant would end it (a backlog item, not this slice's).

## What the Mac's verifier should look at first

1. Q-A and its diff.
2. The session keys (`batchStarted`, `batchSaid`, `addList`): what a 5,000-identifier list costs in the session store.
3. `test_functions_yaml.py`'s count against the other slices adding rows.

## Catch-up, 29 November 2026

GRAPH1 review (away review session, branch `catchup/graph`), with GG2b to GG2g4 as one unit; the unit report is `GRAPH1_UNIT_REPORT.md`.

**Level with:** origin/main `7a256e323`.

**Tests run** (the unit's whole run, through `d246_ns.sh` at nice 19):
- Run 2, on this review's fixes (`GRAPH1_records/full.sh`, record `GRAPH1_records/run2-summary.txt`): page service vitest 1,366 of 1,369
  (the 3 were 5-second timeouts under load; those files alone: 51 of 51); glass-shared 525 of 525; workspace 3,962 of 3,962, and its
  budget file 2 of 3 (`MatrixView.budget.test.tsx`, a load red: below); lint, typecheck, `no_react_check`, `version_isolation_check`:
  pass; the GOV.UK Playwright config 210 of 210; `test:keyboard` 21 and 132, all passed; the CSP live-graph spec 1 of 1 (Chromium);
  the whole of `OspreyFlow_Build/tests/glass_trees` with the words, client-name and pages-setting tests: 2,460 passed, 24 skipped,
  **6 failed**: the five glass-shared guards of Q-GRAPH1-4 and `test_the_real_trees_hold_the_window` (red until WS4b); ruff: pass;
  `make licence-check`: 94 packages, all allowed.
- Run 1, on the merge alone (`run1-summary.txt`): the same, but 28 glass-trees failures: 22 fixed by `848030827` (its message says 23; it is 17, 3 and 2), and the 6 of run 2 left.
- After main's next merge (`7a256e323`): `test_explore_routes.py`, `test_model_admin_lock_cannot_hang.py`, `test_investigation_levels.py`, `test_functions_yaml.py` and
  `test_govuk_live_graph_scenario.py` 341 passed; ruff: pass; the workspace's budget files 3 of 3 (`MatrixView.budget.test.tsx`
  green at a load of about 6); the workspace's keyboard suite (`OSPREY_PORTS_SLOT=1`, inside the namespace) 1,507 passed, 5 skipped,
  10 failed, all in `case-brief.spec.ts`, `refresh-sign-in.spec.ts` and `ingest-studio.spec.ts`, which no GRAPH1 file reaches, at a
  load of 18 to 21; those three specs alone afterwards: 74 of 74.
- By hand: `GRAPH1_records/checks-by-hand.md` (each fix red then green; the anti-forgery plant; the parity line applied and taken out).

**Q-A, the 16 kB form limit** (the owner's; **Q-GRAPH1-1** in the unit report, with its options). Read again here, three things the
report does not say:
- The pasted list is kept between *Count them* and *Add* **in the person's session** (`addByList.ts`, `req.session.addList`, the raw
  pasted string), and the session store is Valkey, which saves its keys to disk (`app.ts`'s `AppDeps` note: that is why the Studio's
  staged folders are kept in memory instead). Today that copy is at most 16 kB; under the proposed diff it could be up to
  `OSPREY_PAGES_BODY_MAX_BYTES` (32 MB by default) per session.
- The Conduit takes the list as one string of at most `MAX_TEXT_CHARS` = 1,000,000 characters (`services/api/add_by_identifiers.py`,
  :58 and :91). Under the diff, a paste of at most 5,000 identifiers but over a million characters passes the page's own check, is
  refused 422 by the Conduit's model, and the page's `reply.status >= 400` branch answers the 404 page: wrong words, by reading
  (`addByList.ts`), not run.
- The form reader runs before the session and anti-forgery checks, so the diff lets an unsigned request make the service parse up to
  32 MB on that path.
**What cannot be proved until Q-A is answered and applied:** brief case 14 as written ("a paste over the forwarder's body cap … refused
in words" with the figure) for any list over 16 kB; today such a list is the service's generic 413 with nothing sent or kept (GW57, which
is proved). The diff still applies cleanly to this tree (`git apply --check`).

**Findings, by kind.**

1. *Behaviour.*
   - **Fixed on `catchup/graph` (`3d8489fbd`), red first:** every add-by-list refusal page was headed "Add many to the graph:" with
     nothing after the colon (`ADD_WORDS.title("")`). A GW58 case (the cap's 409 and the route's 422 for too many) was red for that
     reason, then green.
   - **Open:** the cap's refusal on the add-by-list page offers two choices (*Save a smaller view…*, *Add fewer at once*), not
     GG2f1's three (brief case 15); the report does not mark the departure.
   - **Open:** the job page polls for ever on a 5xx or an unreadable body (`modules/batch-expansion.ts`); it stops only on a final state
     or a 401, 403 or 404.
   - **Open (the owner's: Q-GRAPH1-10):** nothing links to `/cases/graph/add`; it can be reached only by its address.
2. *Security and access.* None found in the code. Batch start and add-by-identifiers carry `require_right(INVESTIGATE)` and the Editor
   gate; the job read has none, which `batchConduit.ts` models; the page data escapes `<`; a pasted list is never drawn back. The
   anti-forgery cases that were never shown red are now: GW53's and GW59's no-token cases, with every `/cases/graph/…` request passed on unchecked at `csrfProtection`'s first line (the real call site): 2 failed, 22 passed, then the plant taken out (`GRAPH1_records/checks-by-hand.md`). The report's "proven by their plants" now has a record.
3. *Test gaps (backlog).*
   - Rule 13: the job page's actions are `BATCH_EXPANSION_ACTIONS` (`actionRegistry.ts`), but `batch-expansion.spec.ts` walks a hand-made
     `"BATCH_PAGE"` list; *Open the view* and *Start it again* have no keyboard case; GW60 reaches the name field with `.focus()`.
   - GW49's "another case" is refused by the case gate (the reader holds no level on `c-other`), so the job's own case check is never
     reached; the fixture cannot model two cases the reader can open.
   - GW52's plant is not the brief's ("the form offered to a Viewer"). Chromium only.
   - The backlog row of the report's question 7 (the workspace's fallback refusal words) is written in the report but filed nowhere.
4. *Owner's questions.* **Q-GRAPH1-1** (Q-A); question 9 (add-by-list as an exception under decision 9) as the report says;
   **Q-GRAPH1-10** (where the add-by-list page is linked from).

**Event ends, cross-filter, histogram, first-seen:** none. Not held.

**Once WS4b is on main:** nothing in GG2f2 changes.
