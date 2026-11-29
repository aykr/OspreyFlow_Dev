# GG4d: away report (drawing on a board by form, GOV.UK tree)

Away round on the server's build account (D246; the owner's word D295, 28 November 2026). Branch `away/GG4d`, cut from
`origin/main` at `b79164850`. Not pushed, not merged. The brief is `slices/GG4d.md` (the first commit, `56a19def0`), with its
proposed `slices.tsv` row at its end. No question in it was the owner's kind, so the part did not stop.

## What was built

A board's page (`/cases/boards?case=…&board=…`, GG4a's, written GG4c's way) now draws, with no script:

- **Where the reader may draw** (the board says `may_draw`), a section "Draw on this board" holds "Add an item", "Draw a
  link" (when two items or more are shown) and a GOV.UK summary list of the reader's own drawn items, each with "Change …"
  and "Withdraw …". "Own" uses the React editor's rule (`BoardEditor.tsx` `isMine`): the item is drawn, it is named in
  `items`, and its `asserted_by` equals the board's `created_by`. The page compares those two ids and shows neither.
- **Add an item, in two steps.** `&add=item` shows the case's `node_types` as links. `&add=item&type=<T>` shows the form:
  - what the item is called;
  - the board's `markings` as radios, none chosen;
  - the grade's three parts as selects of `grading_grades`;
  - a source note, which is required;
  - the type's required properties, from `GET /v1/ontology`.

  The new item is placed at the first free place of a plain grid worked out from `layout`. The place goes in two hidden
  fields.
- **Draw a link.** The form offers the board's `link_types`, and both ends are chosen from the items the board shows, by
  name.
- **Change.** The form holds the label, the markings at or above the item's own, the grade, and an empty note that keeps
  the old one. The post sends a `PATCH` with only what changed.
- **Withdraw.** A confirmation page comes first. The banner afterwards names what the route's `Withdrawn` says went, in the
  React editor's sentence.
- **After each write:** one call, then `303` to the board, then a banner said once (held in the session).
- **Each refusal** is the page's own sentence in the GOV.UK error summary, with the words kept. Someone else's board or item
  gets the board's 404 page. A 403 for the right or the level says "You cannot draw on this board".

Files: `apps/pages/server/boardsDraw.ts` (new), `server/boards.ts` (the board read is factored out and drawing is wired in),
`server/views/boardsWords.ts` (the words, the `draw` view, `nextPlace`), `server/conduit.ts` (`PATCH` added to `Call`),
`tree-govuk/boards.njk`, `FUNCTIONS.yaml` (the row's ids, BD1 to BD47; its route stays empty), and `spec/08` (BD32 to BD47
plus the drawing paragraph, inside Scenario BD).

Tests: `test/govuk/boards-draw.test.ts` (new) and `boardsConduit.ts` (the four drawing routes and `/v1/ontology`, refusing
in the routes' order). `keyboard/boards.spec.ts` gains BK7 to BK10 (one per action, rule 13), `scripts-off/boards.spec.ts`
gains BO4, and `boardsServer.ts` now routes drawing's calls to the boards fixture. `test_govuk_boards_scenario.py` is
extended. **No new path, no line in `PAGES` or `routes.yaml`**: drawing lives on GG4a's page.

## Red, then green (all through `~/osprey-d246/d246_ns.sh` at nice 19)

- **Scenario test, red** (`a97ffbac1`):
  ```
  REPO=~/away-boards bash ~/osprey-d246/d246_ns.sh env ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 .venv/bin/python -m pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_boards_scenario.py
  ```
  43 failed, 31 passed. The first reasons: "BD32 names boards-draw.test.ts but no case of it is titled BD32", and "the drawing
  module does not build its own body ('json: itemBody(')".
- **Acceptance test, red on GG4c's page** (`eeb16c424`):
  ```
  REPO=~/away-boards bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- vitest run test/govuk/boards-draw.test.ts
  ```
  17 of 19 fail. Two pass before the build, and neither is a drawing behaviour:
  - BD42: the service's anti-forgery check already guards every POST.
  - BD46: the fixture's own refusal order.
- **Keyboard and scripts-off, red on GG4c's page.** BK7 to BK10 and BO4 were copied into a throwaway worktree of
  `b79164850` (`~/boards-tmp/base`) and run there:
  ```
  REPO=~/boards-tmp/base bash ~/osprey-d246/d246_ns.sh npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts test/govuk/keyboard/boards.spec.ts test/govuk/scripts-off/boards.spec.ts -g "BK7|BK8|BK9|BK10|BO4"
  ```
  5 failed ("Tab never reached the target": there is no drawing link on that page).
- **Green** (`2664e7b65`), with the brief's whole check list (`~/boards-tmp/checks.sh`, run as
  `REPO=~/away-boards bash ~/osprey-d246/d246_ns.sh sh ~/boards-tmp/checks.sh`):
  - the 14 Python check files: 885 passed;
  - lint, typecheck and `no_react_check`: clean;
  - `ruff check .`: clean;
  - the keyboard and scripts-off specs: 14 passed;
  - `npm test --workspace apps/pages`: 1177 passed, **2 failed**. The two are `assetsTraversal.test.ts` ("the probe is red
    against a route that filters by type and hash") and `foundation.test.ts` ("the traversal probe is red against a route
    that joins the decoded path"). **Both fail identically on the untouched base `b79164850`** in the same namespace (shown
    in `~/boards-tmp/base`), and they failed in GG5a's away logs too. They belong to the namespace, not to this part. The
    Mac's run should be green on them.

## The questions, and what was chosen (every proposal (a))

| Q | Chosen | Re-read on this tree |
| --- | --- | --- |
| 1 scope | (a) add, link, change, withdraw; moving is GG4e's | change and withdraw cover drawn **items**; a drawn link's own change or withdrawal is left to GG4e's module (`link_marking_kept` forbids changing its marking at all) |
| 2 type then form | (a), the types as links (actions as links, decision 13) | required properties come from `GET /v1/ontology`, as the React form takes them |
| 3 placement | (a) first free place of a plain grid | the place goes in two hidden fields (BD27's one-call rule means no read on the post); a non-place is the 404 page |
| 4 document | (a) not offered | **GG4b has merged**: the ruling's "until GG4b" is met. How a document is chosen is now a question of its own (below) |
| 4b note | GG4b's question 3 was ruled (a): **required** | the form requires it; an old item without one is refused `no_source`, in words |
| 5 ids | (a) only in a link's query, a hidden field or an option's value | GG4a's `NEVER` check now sets aside the change and withdraw links' `href`, just as it sets aside GG4c's form fields |
| 6 lowering | (a) only markings at or above the item's own | a lower one posted by hand gets the `marking_never_lowered` sentence |
| 7 withdraw | (a) confirmation, then a banner naming what went | the link names come from the confirmation's own read, kept in the session; one it did not show is "on another board", as in React |
| 8 refusals | (a) a sentence per code | the deployment's highest marking is never named (the owner's GG4f3 Q8b ruling) |

**Not the owner's kind, decided on the brief's word and said here:**

- GG4a's census stays as it was. `items`, `Board.created_by` and `asserted_by` stay left out of the census of the tables,
  which BD12 draws for a reader who may not draw. The scenario now says that drawing compares them and never writes them,
  and BD32 proves what they offer.
- I worded "Change Tall man" visibly rather than with `govuk-visually-hidden`, because GG4a's check forbids the word "hidden"
  in the page.
- The note sentence ends with a full stop, as React's does. Without it, the build test's bare-import heuristic read
  `…comes from"` as an import.

**For a later part (my recommendation; this is user-visible scope, so it is the owner's to rule):** offer a source document
on the add and change forms, chosen from the board's own Document nodes, as the React editor does (`BoardEditor.tsx`
`documents`). GG4b's read-time check already withholds it from a reader who may not read it.

## What the Mac's verifier should look at first

1. `server/boardsDraw.ts`, `drawPost`: that each body is built from named fields only. The scenario test checks for
   `json: itemBody(`, `json: linkBody(` and `json: changed`, and that nothing passes `req.body` through.
2. The isMine rule in `boardsWords.ts` (`boardView`'s `draw.mine`), against `BoardEditor.tsx:274-275`.
3. The edits to GG4a's and GG4c's tests:
   - `boards.test.ts`: `FORM_FIELDS` sets aside one more attribute shape, and the "route not modelled" probe moves from
     `/items` to `/matches`;
   - `boards-write.test.ts` BD28 and `boardsServer.ts` `DRAW_BOARD_TAB_ORDER`: the board's tab order gains drawing's stops.

   That is all they change.
4. The two traversal probes on the Mac (expected green there).
