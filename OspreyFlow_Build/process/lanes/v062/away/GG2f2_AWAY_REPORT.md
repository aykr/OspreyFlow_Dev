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
