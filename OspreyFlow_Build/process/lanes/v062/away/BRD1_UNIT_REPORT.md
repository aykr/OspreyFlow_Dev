# BRD1 unit report: the boards (GG4f1, GG4f2, GG4f3), for the conductor (30 November 2026)

This was an away review session on the server's build account, working alone, on the owner's word of 30 November 2026.
- **Branch:** `catchup/boards`, cut from origin/main and **level with origin/main `dfd946fe4`**.
- Nothing is pushed and `main` is untouched.
- **How the tests ran:** every test ran through `~/osprey-d246/d246_ns.sh` at nice 19, from this worktree's `OspreyFlow_Core`, with `REPO` set to the worktree.
- **Data:** synthetic only.

**In one line:** the three parts are built, and with this review's three fixes every test of the unit is green here. The exceptions are WebKit (it cannot launch on this host: missing system libraries) and two Matrix timeouts that came from load (both green when run alone). No part is held. BRD1 **does not need GG4e2 first**: see "What the unit waits for".

## 1. The parts, in order

All three are on `away/GG4f3`. Each `away/<ID>` is its ancestor (`git merge-base --is-ancestor`), so one merge brought them in. Their base, GG4d, is on main (`31486f9f8`). So are every part named in their `After` columns: GG4b, GG4c, GG4j, SE9g and GG4e1.

| # | Part | Tip | Brief | What it is |
| --- | --- | --- | --- | --- |
| 1 | GG4f1 | `361bc6fd7` | `slices/GG4f1.md` | A board's drawn watches (the Watched column) and *Looks like a loaded item*, decided *Same* / *Not the same* by form, with a confirmation page first |
| 2 | GG4f2 | `6a0e732b5` | `slices/GG4f2.md` | A drawn item's picture: shown through the `/v1` forwarder, uploaded (`conduit.ts` gains a raw body) or chosen from the board's own image Documents |
| 3 | GG4f3 | `b62457106` | `slices/GG4f3.md` | *Promote…* from a board by checkboxes (the sheet at `&promote=1`; more than 500 refused before sending), and *Promotions from this board* |

Three parts, so no split.

## 2. How the branch was made, and what was fixed

1. **The scenario numbers collided.** GG4e1 (on main) renumbered its rows to BD48–BD55. GG4f1 to GG4f3, built on GG4d before GG4e1 landed, used BD48–BD93 for theirs.
   - I put the GG4f rows after GG4e1's, adding 8 to each: **BD56–BD101** (BD48 to BD62 became BD56 to BD70, BD63 to BD77 became BD71 to BD85, and BD78 to BD93 became BD86 to BD101).
   - This was done on a local branch, `brd1/gg4f-renumbered` (`away/GG4f3` + one commit). On that branch every BD number of 48 or above is GG4f's, so the mechanical rename covered the spec, the tests, `FUNCTIONS.yaml` and the code comments. It also covered `EXPECTED_IDS` and the row-to-test-file map.
   - The away reports keep their original numbers as history.
2. **The merge** (`cbe7005ca`): eight conflicted files. Each was resolved keeping both sides whole:
   - **`spec/08`, Scenario BD:**
     - main's saved-views ruling paragraph is kept;
     - the heading names all seven slices;
     - GG4e1's *The picture* paragraph comes first, then GG4f's three paragraphs;
     - the *Works with scripts off* paragraph is main's (it names the picture);
     - the *Left out* paragraph is GG4f's, without its `layout` clause, since GG4e1 draws `layout`;
     - BD8 is main's (its `capSentence.ts` source); BD9 is GG4f's (the six reads);
     - the rows are BD48–BD55, then BD56–BD101;
     - the test-files sentence names all six page tests.
   - **`test_govuk_boards_scenario.py`:**
     - `EXPECTED_IDS` runs to BD101;
     - `_test_file` gains `board-picture.test.ts` for BD48–BD55;
     - both `BRIEF` lists are kept;
     - the test-file tuple holds all seven files.
   - **`FUNCTIONS.yaml`:** BD1 to BD101.
   - **`boardsWords.ts` `CENSUS.BoardOpened`:** both `layout` (GG4e1) and `may_promote` (GG4f3) are drawn.
   - **`boardsDraw.ts` session data:** GG4f's richer `boardSaid`, and main's board-by-board `withdrawing`.
   - **`conduit.ts` `Call`:** both `deadline` (GA1b) and `raw` (GG4f2).
   - **`glassShared.d.ts`:** both blocks, main's first.
   - **`boardsServer.ts`:**
     - main's `world` parameter is kept;
     - GG4f1's match goes into `KEYBOARD_WORLD`;
     - `matches: world.matches ?? []`.
3. **Fixed after the merge:**
   - `947db2225`:
     - **`conduit.ts`:** the Ask page's deadline call (`waiting()`) took only a string body, but the merged `Call` can now carry raw bytes. Its type is now `string | Uint8Array`, and the call site passes a `Uint8Array`. No call combines a deadline with a raw body today.
     - **Two scenario-test plants** whose anchors GG4f moved:
       - "nothing written left unsaid" now anchors on GG4e1's own sentence, "nothing is written to its layout". Before, a GG4f row also saying "nothing is written" kept the check green under the plant.
       - "drawing reading a field the scenario does not name" planted `may_promote`, which GG4f3 now draws. It now plants `ceiling`, still a field the tables leave out. Both plants are shown red again.
   - `ce1b4a2cd`: **GG4e1's `board-picture.test.ts` BD52 and BD55** pinned a board's render to one read. Since GG4f it makes six (board, matches, drawn watches, `/v1/me`, pictures, promotions), all reads. The pin now names the six and still fails on any write (its `/layout` plant still red).

## 3. The acceptance commands (the union of the parts' rows in `slices.tsv`), and what was run

From `OspreyFlow_Core`:
```
npm exec --workspace apps/pages -- vitest run test/govuk/boards-matches.test.ts test/govuk/boards-pictures.test.ts test/govuk/boards-promote.test.ts
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_boards_scenario.py
# and each row's full check:
npm test --workspace apps/pages && npm run lint && npm run typecheck && node scripts/no_react_check.mjs && …   (the rows' own list)
```

What was run on `catchup/boards` (records in `~/osprey-d246/rv-boards/run1.txt` and `run2.txt`):

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` (vitest, 80 files, 1,556 tests) | Run 1: 3 red. BD52 was a merge defect, fixed in `ce1b4a2cd`; GV3 and GV19 timed out under load. Run 2, after the fixes: 2 red, both not this unit's and both green when run alone (GV19 timed out under load again; AP4 got 401 for 502 once, `admin-people.test.ts`). Every boards file is green: `boards*.test.ts` and `board-picture.test.ts` |
| `npm run lint`, `npm run typecheck`, `no_react_check.mjs`, `version_isolation_check.mjs` | green |
| `pytest` all of `tests/glass_trees`, `test_ui_words_check.py`, `test_copy_says_no_client.py` | Run 1: 1 red, a plant fixed in `947db2225` while the run was going. Run 2: **2,068 passed, 24 skipped** |
| `test_govuk_boards_scenario.py` alone | 115 passed (every plant shown red) |
| Playwright `test/govuk/playwright.config.ts` (the keyboard and scripts-off cases, BK11 to BK13 and BO5 to BO7 among them) | **230 passed** |
| Playwright `test/csp/playwright.config.ts` | Chromium: 47 passed, `board-picture.spec.ts` included. WebKit: 47 could not launch (the host is missing `libgtk-4`, `libgraphene`, `libx264`), so this is the environment, not the code |
| `ruff check .` | green |

## 4. Fixed

1. Scenario row collision BD48–BD55 (GG4e1) vs GG4f1: GG4f renumbered to BD56–BD101 (`brd1/gg4f-renumbered`, merged in `cbe7005ca`).
2. The merge's eight conflicts, resolved keeping both sides (`cbe7005ca`).
3. `conduit.ts` `waiting()` body type against the merged raw body (`947db2225`).
4. Two scenario-test plants at anchors GG4f moved (`947db2225`).
5. `board-picture.test.ts` BD52/BD55 pinned to one read; now the six reads, no write (`ce1b4a2cd`).

## 5. For the backlog

1. **Scenario row ranges are allotted by nobody.** GG4e1 and GG4f1 both took BD48 onward, and the renumbering fell to the review. GG4e2's brief writes its rows "after GG4e1's", so it will collide with BD56 again. Proposal: the conductor reserves a row range in each brief.
2. **`may_draw` asks no Editor level** (GG4f1 Q9). The page offers drawing, matches and pictures to a creator lowered to Viewer, and the route then refuses them. This is a Conduit amendment to `open_board` (ADR-152 decision 11), with its access case first. It is not an access defect: the route refuses.
3. **`unnamed()` (GG4f3) rewrites only the two phrasings of the deployment's highest marking that the Conduit uses today.** A Conduit-side guarantee would be sturdier (stream report item 3).
4. **No test asserts `X-Content-Type-Options: nosniff`** on the forwarded picture `<img>` (GG4f2's report). This is helmet's default.
5. **GG4d's add and change forms offer no source document**, which the React editor does (stream report item 3).
6. **Two plants in `test_govuk_boards_scenario.py` share the label "a picture test retitled"** (one for GG4e1's `board-picture.test.ts`, one for GG4f2's `boards-pictures.test.ts`). Similarly, the dict keys `picture_test` and `pictures_test` differ by one letter. Rename them for clarity.
7. **Three vitest cases not in this unit are flaky on this server under load:** GV3 and GV19 time out at vitest's 5 s default, and AP4 (`admin-people.test.ts`) once got 401 where it expects 502. All three are green alone.
8. **WebKit cannot launch on this host** (missing `libgtk-4`, `libgraphene`, `libx264`), so the CSP suite's WebKit half has never run here. The Mac's run covers it.
9. **The three away reports and the stream report cite the pre-renumber BD numbers** (add 8 for BD48 and above). Each has a "Catch-up" note saying so.

## 6. Access

None found that lets anyone see or change what they must not today. Every new read is the Conduit's, as the person. The page filters nothing after an answer, and the write bodies are built from named fields. (`may_draw`, backlog item 2, offers a button the route then refuses. That is not access.)

## 7. For the owner

1. **The renumbering (BD56–BD101).** Options:
   - (a) accept it as done here (recommended);
   - (b) renumber differently, for example leaving a gap for GG4e2's rows. Any change also moves `FUNCTIONS.yaml` and the scenario test.
2. **GG4e2 and BRD1: which merges first.** BRD1 does not need GG4e2: GG4f was built on GG4d alone, and GG4e2 (moving items on the picture, and the link handle) adds nothing GG4f reads. But GG4e2's brief touches the same files. Its I7 coverage test keeps "a list of the ids not yet offered, each naming the slice that will offer it", and that list names GG4f1, GG4f2 and GG4f3. Its rows also go "after GG4e1's". Options:
   - (a) BRD1 first (recommended). GG4e2's catch-up then drops GG4f's ids from its "not yet offered" list and numbers its rows from BD102.
   - (b) GG4e2 first. BRD1 is re-caught-up and renumbered again.
3. **The stream report's three scope items** (`BOARDS_STREAM_REPORT.md`, "What needs the owner" item 3), each recommended (a) by the builder:
   - a source document on GG4d's forms;
   - the `may_draw` Editor-level backlog row;
   - the Conduit-side guarantee for the highest marking.
   These are listed in the backlog above. They are the owner's to rule, and none holds a part.
4. **No diff is left for the owner.** No guarded file was touched: neither Makefile, `ci.yml`, `06_DECISIONS.md`, `ADR_RESERVATIONS.md`, `osprey.yaml` or `data/`.

## 8. What the unit waits for

Nothing but the bundle. All prerequisites are on main (GG4b, GG4c, GG4d, GG4j, SE9g, GG4e1, PL8b). GG4e2 is not a prerequisite (owner item 2). Not run here: `graphify update .` (`graphify` is not on this account's PATH).
