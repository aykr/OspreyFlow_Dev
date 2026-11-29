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
