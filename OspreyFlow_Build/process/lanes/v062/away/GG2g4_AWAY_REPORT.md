# GG2g4 away report: the suppression mark, and drawn items read-only, on the live graph (29 November 2026, D246 away build)

Branch `away/GG2g4` in `~/away-spine2`, cut from `away/GG2g3`. Nothing pushed or merged; `main` untouched. Every test ran through
`REPO=~/away-spine2 bash ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. Synthetic data only. Worked from `slices/GG2g.md`
(shared sections, part "GG2g4", and the owner's answer of 27 November: Q8 (a)), `slices/GG2g4.md`, `RULINGS.md` (27 November, item 9),
`CLAUDE.md`.

**Resumed after a restart.** The earlier session stopped, when its account ran out, after GG2g4's four commits (`f32eacc7e`,
`e61bf2b97`, `950e411c4`, `eda5d3453`) and after the fuller run had finished (`checks.txt`, ending `== done`), with this report written but
not committed. The resumed session kept all of that, re-checked that the C15 diff still applies (`git apply --check`), repeated the review,
added one planted fault (below), and committed the report.

## For the owner first: the ADR-143 C15 amendment (a decision record: his)

**GG2g4 does not merge before the owner approves the amendment** (his answer to Q8, 27 November). The brief names the diff as
`process/lanes/v062/GG2G4_ADR143_C15.diff`; it was not on this tree, so it is written here: **`GG2G4_ADR143_C15.diff`** beside this
report, a new section appended to `spec/06_DECISIONS.md`, **not applied** (`spec/06` is never edited here). It says: drawn items are
read-only on the canvas for every reader; *Edit on board* only where the item's `board_id` is not empty, which `withhold_board_id` makes
its author alone; anyone else sees "Drawn on a board" with no link and no board id; and which tests would fail if it were broken. **Its
amendment number is left for the owner** ("Amendment ‹number: the owner's›"): numbers are reserved in `ADR_RESERVATIONS.md`, his file.
The build follows the amendment as proposed; nothing is decided here.

It also carries GG2f2's open question (the add-by-list form limit) until that merges.

## Questions (not the owner's kind)

1. **"Dashed."** C15 and the brief say drawn items are drawn dashed. The page's graph module (GG2a's, Sigma 4's own programs) has no
   dashed program for nodes or links; writing one is a drawing change in GG2a's module. So drawn items are drawn **in the drawing's quiet
   colour** (the `--text-secondary` token, no colour of the page's own) and the item panel says "Drawn on a board"; `data-drawn-as-drawn`
   counts them. A dashed program for the module is a later part (it would also serve inferred links, which the workspace dashes too). The
   amendment's last paragraph says so.
2. **The menu selects first.** `spec/02` §3.1d: "A node not in the selection is selected first, so the menu is always the selection's".
   GG2g1's menu did not; it does now (a menu opened on an item outside the selection makes it the selection). Found here, because the
   drawn item's menu must be its own.
3. **Who may mark** is read from `GET /v1/me/rights` (`edit_graph`) with the level from the case list (GG2f1a); either unread offers no
   mark. The route refuses all the same.

## What was built

- **The mark** (`modules/graph/liveMarks.ts`, words and calls; wired in `live-graph.page.ts`): the item's menu offers, last, *Mark for
  suppression (hides nothing yet)* to a holder of `edit_graph` at Editor. The reason box (`#live-graph-reason`, a dialog) is §9.5's: its
  title, its line, *Mark for suppression* off until there are words, Escape writing nothing and giving the focus back; the reason sent
  trimmed with `investigation_id` (`SuppressionMarkInput`). 404 `node_not_found` says "That item is no longer on the graph."; 403 and 422
  their own sentences.
- **Read back**: `GET …/suppression-marks` once the rights are read, and again when an item arrives that was not asked about; a marked item
  offers *Remove suppression mark* (one `DELETE`) and never the mark again.
- **Drawn items** (`provenance.drawn` set): drawn in the quiet colour; no expansion types in their menu, no *Expand*, no *Remove from
  view* (GG2g2), no *Clear the graph* (GG2g2), no mark; the panel's new *Drawn* line says "Drawn on a board", and *Edit on board* links
  to `/cases/boards?case=…&board=…` only from the item's own non-empty `board_id`.
- **The fixture**: the three mark routes in `expandConduit.ts`, refusing as the routes do (the list `investigate` at Viewer, the mark and
  unmark `edit_graph` at Editor, the right before the case's gate, 404 `node_not_found` never 403, a reason of spaces or over 1,000
  characters 422); a drawn link and a drawn node with and without their `board_id`.
- `SUPPRESSION_LIVE_ACTIONS` (`menu-item-mark-for-suppression`), proved by keys alone (LM5: `\`, End, Enter, the reason typed, Tab, Enter);
  GW90 to GW98 and a paragraph; the scenario test.

## Commits and runs

| Commit | What |
| --- | --- |
| `f32eacc7e` | GW90 to GW98 and LM5, written first. Red: `GG2g4_records/red-1.txt` (the spec could not load: nothing offered). |
| `e61bf2b97` | The build, and the C15 diff. Two of the spec's asserts made to poll (the mark and unmark answer after the click). |
| `950e411c4`, `eda5d3453` | Rows; `plants.txt`: all nine red at first try. |
| the report commit | The tenth plant (the review's finding below) and this report. |

Planted faults: GW90 the button on with an empty reason; the reason sent untrimmed · GW91 the mark sent on Escape · GW92 the mark offered
again over its reason · GW93 offered by level alone · GW94 "hidden" said for 404 · GW95 a drawn item offered the mark · GW96/97 the link
built when `board_id` is empty · GW98 LM5's proof removed (`assertAllCovered`).

## Review against the brief

| Point | Finding | Done |
| --- | --- | --- |
| Acceptance with no test | Cases 1 to 9 each a row. Case 6's "dashed" is question 1. | noted |
| A plant red for the wrong reason (rule 15) | "GW90 the reason sent untrimmed" removed the `trim()` inside `reasonOf`, which also turns "   " into words, so it went red at the button's `toBeDisabled` (spec :85) and proved nothing about the body. A tenth plant keeps the trimmed check and sends the untrimmed text (`? null : typed`): red at spec :91, the POST body's `toEqual`. | fixed, `plants.txt` |
| A read with no access-control case | The marks' list: a reader without `investigate` is refused by the fixture as by the route; the page asks it only after the rights are read. The list names only this case's marks (the fixture keeps them per case). The route's own projection (`marks_on_the_canvas`) is the Conduit's and is not re-proved here. | noted |
| A refused read not the 404 page | No page read added. | — |
| Citations | Re-read: the mark routes `app.py` :6434, :6465, :6500 (the brief: :6348, :6379, :6414), `SuppressionMarkInput` :6417, `node_not_found` handler :6519; `spec/02` §9.5 :2492 (the brief: :2487); C15 `spec/06` :26594 (unchanged); `withhold_board_id` `handling.py` :558 (the brief: :385-398). | noted |
| Folder-walking test, fixed port | None. | — |
| spec/08 | Inside Scenario GW, after GW89. | — |

## Checks

`GG2g4_records/checks.txt`, every step exit 0: pages 1,314 tests (64 files), glass-shared 525, workspace 3,962; lint, typecheck, the
no-React and version-isolation checks; the nine live-graph Playwright specs 116 passed; the CSP run; the glass-trees and scenario pytest
983 passed; ruff clean. The diff's sha256: `1833118f2b19485c000c3187c4c4df6cd22b6a0e8b18376cf351b02618a7431d`; it applies to this tree.

## What was not done

No dashed drawing program (question 1). The amendment is not applied and has no number (the owner's). Nothing pushed or merged.

## What the Mac's verifier should look at first

1. The C15 diff, for the owner.
2. Question 1: whether a quiet colour is enough until the module has a dashed program.
3. Question 2: the menu now selects the item it is opened on, as §3.1d says; GG2g1's cases were all re-run green with it.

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

**The ADR-143 C15 amendment** (the owner's; **Q-GRAPH1-2** in the unit report, with its options).
- **`GG2G4_ADR143_C15.diff` no longer applies to `spec/06`** (`git apply --check` fails: main has appended since; with full fuzz it
  would land mid-file at :42272), and **it names a function that does not exist**, `withhold_board_id`: the projection is
  `packages/ontology/handling.py`'s `_board_as_known`, which `withhold_sources` applies on every read path. The same words, re-cut to append
  at the end of today's `spec/06` with the right name, are **`GG2G4_ADR143_C15_after_main.diff`** beside this report (`83c46968f`;
  `git apply --check` passes). The old file is left as it was. The comment at `test/govuk/liveGraphServer.ts` that names
  `withhold_board_id` is a nit.
- Its number is the owner's: Amendment 8 of ADR-143 is taken (26 November), so it would be 9 at the earliest, with a reservation row.
- It goes beyond Q8 (a)'s words in two places: decision 1 adds "no expansion from the item's menu", and it drops "dashed" for the GOV.UK
  page (drawn items are drawn in the `--text-secondary` colour until the module has a dashed program; WS4b brings Sigma 4 dotted edge
  programs to the workspace, `dottedEdgePrograms.ts`, which weakens the reason).
- **What cannot be proved until it is applied:** nothing turns red or green with it; no test reads the ADR text (GW95 to GW97 cite
  `liveMarks.ts` and `handling.py`). The code already relies on it (`boardOf`/`boardHref`, the `isDrawn` gates in `markItems`,
  `liveExpandUi.ts` and the selection, the colour for dashes). If it were rejected, the page is wrong under C15 as written, and giving
  every reader *Edit on board* needs the withheld board id: a Conduit change.
- The author-only rule is the Conduit's and is proved there: `_board_as_known` empties `board_id` for anyone but the author, and
  `test_boards.py` (about :1500) asserts a non-author's drawn nodes carry `board_id == ""`. The page's GW96 fixture, though, sends a
  `board_id` to a reader while `asserted_by` is another account, which the real Conduit never does, and GW97 is one reader with an empty
  id, so "no board id in the page" passes by construction (test gap below).

**Findings, by kind.**

1. *Behaviour.*
   - **Fixed on `catchup/graph` (`b2d899def`), red first:** the menu offered *Mark for suppression* for an item whose mark had not been
     read. The set of marked ids was empty until `GET …/suppression-marks` answered, stayed empty if that read failed, and missed items
     that arrived before the re-read answered (`marksAsked` was set but never read). The store writes a new mark over the old (`ON CONFLICT
     (node_id) DO UPDATE`), so a second reader could replace an earlier reason and author: §9.5's "never the mark again". Now the mark is
     offered only for an id a read that answered covered, and a failed read is asked again at the next frame. A GW92 case with the marks
     read answering 503 and a mark on "a" was red (*Mark* offered: expected 0, received 1), then green with the suppression and keyboard
     specs.
   - **Not a fault (checked):** a reviewer's reading that a drawn item arriving in a later frame is not drawn as drawn. A GW95 case
     pushing a drawn node after the snapshot is green on the tree as built (`89f1171c9`, kept as its proof).
2. *Security and access.*
   - **Fixed on `catchup/graph` (`ccd567d56`), red first, in the Conduit (the route predates GG2g4; GG2g4's page calls it):** `POST
     …/nodes/{node_id}/suppression-mark` gated the path's case (`InvestigationEditorDep`) but wrote the mark and its audit entry under
     `body.investigation_id`, which nothing checked, so an Editor on one case could write a mark and an audit line against a case they may
     not open (rule 3). It now uses the gated case. A test in `test_explore_routes.py` posting to `case-e` with a body naming another case
     was red (written under the other case), then green.
   - **Open, and it holds this part (Q-GRAPH1-12):** the mark store is keyed by node alone (`suppression_marks.node_id` PRIMARY KEY), and
     `marked_among` has no case filter, so a mark made in case A, its reason and its author, is read back to any reader of case B who
     may see the node, and *Remove* (DELETE by `node_id`, `suppression.py`) removes case A's mark from case B. GG2g4's page is the first
     GOV.UK surface to read and remove these marks. Whether a mark is the record's (one for every case) or the case's is a decision, so
     the fix is not mine to choose. GG2g4's fixture keeps marks per case, so no page test can show this. By reading the store, not run
     (`test_suppression.py` needs Postgres).
   - The reason box: sent as JSON, never drawn back, `maxlength=1000` as the workspace's `ReasonPrompt`.
3. *Test gaps (backlog).*
   - GW96/GW97: the fixture models a payload the real Conduit never sends (above); "another reader of the same item" is not two readers.
   - The fixture answers 404 `markGone` before the 422 reason check, where the real route validates the body first.
   - No case for a Viewer holding `edit_graph`, and no plant on `expansion.canChange()`; no case posts a mark without `X-CSRF-Token`.
   - GW95 checks for the literal "Expand"; planting the link-type entries back on a drawn item's menu stays green.
   - *Remove suppression mark* has no registry id, and GW92 reaches it with `focus()` (rule 13).
4. *Owner's questions.* **Q-GRAPH1-2** (C15). The report's question 1 (a quiet colour until a dashed program) is folded into it.

**Event ends, cross-filter, histogram, first-seen:** none. Not held.

**Once WS4b is on main:** nothing in GG2g4's code changes; WS4b's dotted edge programs bear on Q-GRAPH1-2's "dashed".
