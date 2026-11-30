# Slice STU1 · IS2 · The Studio on the GOV.UK tree, as one stream unit: the frame and places, Releases, the dataset map, Model, proposals, Sources and a source's page, load rules and publish (round 1 merges `away/IS5b2` then `away/IS5e1`; the owner's change of approach, 29 November 2026 about 07:35)


- **Build id:** IS2 (the Studio rows of `apps/pages/FUNCTIONS.yaml`; the parts carried IS5, IS3 and IS2 ids of their own: F1, GS0 and GS3 IS5, GS2 IS3, GS1 and IS2d IS2).
- **After:** nothing on main. It enters through two away branches (D246), cut from `origin/main` and each made level with main at `ac0fb1d5e` by its catch-up session.
- **Parts (10), in their chain:** F1 → GS0 → GS3 → GS2 → GS1 → IS2d, then two arms from IS2d: IS5b1 → IS5b2, and CK1 → IS5e1.
  `away/IS5b2` holds F1 to IS2d, IS5b1 and IS5b2; `away/IS5e1` holds F1 to IS2d, CK1 and IS5e1. Between them the two tips hold all ten.
- **F1 is shared with ADM1** (`away/F1` is an ancestor of `away/AD3c`). Whichever unit lands second finds F1 already on main; nothing to do but keep main's side of F1's files.
- **Nothing else is built.** No new page, case, route or row beyond what the ten parts built. The open points below are recorded, not fixed here, unless a check is red.

### Round 1 (D246): merge `away/IS5b2`, then `away/IS5e1`, then main

**Your first step: merge the local branch `away/IS5b2` into your branch, then `away/IS5e1`, then `main`.** Keep both sides wherever they meet.
- **Known conflicts (git merge-tree, onto main): the second tip, `away/IS5e1`, conflicts in**
  - `OspreyFlow_Build/tests/glass_trees/test_route_pins.py`;
  - `OspreyFlow_Core/apps/pages/test/support/fakeConduit.ts`.
  **Keep both sides.** In the route pins, take every page's route from both arms (Sources and the source page from IS5b2; load rules and publish from IS5e1); drop none. In `fakeConduit.ts`, keep each arm's routes and readers.
- **Where main has moved (since `ac0fb1d5e`):** the append-only lists (`server/pageList.ts`, `tree-govuk/routes.yaml`, `FUNCTIONS.yaml`, the route-list pins, `test_pages_setting.py`, `spec/08`). **Take every page's entry in each list; drop none.** In `spec/08`, keep main's sections exactly as main has them; each part's rows (S, SR/SK/SO, DM, MS, MP, SN, CH, PB) stay where its report places them, and no new section is added at the end of the file (RULINGS.md, 28 November about 10:45).
- **Read every part's report whole, its catch-up section included** (`process/lanes/v062/away/<ID>_AWAY_REPORT.md` on the tips): F1, GS0, GS3, GS2, GS1, IS2d, IS5b1, IS5b2, CK1, IS5e1. Each ends "Catch-up, 29 November 2026", written by a session that did not build it: that is the review.
- **Every figure in them was taken on the server under its own namespace; none is a measurement here.** The catch-ups name CS61 (`case-views.test.ts`), DR11, BD26 and `renewal.test.ts` as load flakes that passed alone: they are main's files, not this unit's.

### Acceptance

The union of the ten parts' acceptance tests (each red on main, where it does not exist), listed in the row's `acceptance_files`.

### Checks

The parts' frozen checks, as one list: the pages' tests, lint, typecheck and `no_react_check`; the unit's scenario files; the glass-trees gates; `test_route_pins.py` and `test_page_lists_merge.py`; `test_pages_setting.py`; ruff.

**Before your final report, run by hand the cheap checks the conductor will run again before the merge.**


### The conductor's word on the catch-up's three departures from the brief (29 November 2026, as recommended)

- **CK1, CH3:** the whole-deployment rule is sent only when it is held here, not always in the body. Accepted.
- **CK1, CH6:** a forged save is refused at the Conduit read before the `PUT`, so the `PUT` is never sent. Accepted: the refusal is earlier, not narrower. The access test proves the refusal.
- **IS5e1:** Deploy sends the draft's own schedule, not `{}`. Accepted.
- **IS2d MP15** (5 of React's 7 keyboard cases; the other 2 have no page equivalent) is a gap in a test: backlog row 63, no round (the owner's ruling of 09:50).

## Each part's catch-up and its open findings (read by the conductor before the row was cut)
 Each part's catch-up and its open findings

| Part | Catch-up commit, date | Open finding (as the catch-up lists it) | Class |
| --- | --- | --- | --- |
| F1 | `51ebbbad`, 29 Nov 06:48 UTC | "Still open: nothing." (finding 1, a misplaced doc comment, fixed in `2d35ba3d4`) | none |
| GS0 | `9f1f6a4c`, 29 Nov 06:56 | SF7's GOV.UK case on a test-only `/_fixture/govuk-gated` page. **Closed by GS3's catch-up** (moved onto Releases' real Export). Noted: case 14's Enter on *Switch dataset* is walked with scripts off only (GO2). | closed; other |
| GS3 | `6415a9cf`, 29 Nov 07:06 | "Still open: nothing." (finding 1, the not-theirs/does-not-exist byte-for-byte case, added in `3763f9773`, red then green) | none |
| GS2 | `f93c7ad7`, 29 Nov 07:12 | Question 1: whether a closed row is "built" or "planned" with a route; "one convention is the conductor's to pick" | other |
| GS1 | `874765a2`, 29 Nov 07:22 | "Nothing new. X6 (make-live, versions, revert) stays out of scope". GS2's DM10 test-only Model page "title still says 'in place of GS1's', stale wording only". (Findings 1 and 2, the keyboard walk and its pin, fixed in `ef82b265c`, `fff19eeaa`) | other |
| IS2d | `8423c55f`, 29 Nov 07:43 | MP15: "the seven React cases" in the brief; five walked, the other two (Escape closing an in-page form; React's registry self-check) have no server-page equivalent | test gap (scope note) |
| IS5b1 | `373d3e4d`, 29 Nov 07:53 | The B ids kept on the row beside SN's; "the brief's refusal order is wrong" (the fake models the real `list_dataset_sources` order) | other |
| IS5b2 | `73119ae0`, 29 Nov 08:05 | "The rights the refresh buttons are gated on" are React's (`add_ingest_files`, `schedule_pipelines`) plus the Source author role every reader of the page already holds; "the 'below its own marking' note is IS5b3's". (Finding 1, Resume's disabled button and forged resume, added in `e0eb6d8b6`) | other (an access-wording question for IS5b3, not a gap: the Conduit refuses a forged post, SN18) |
| CK1 | `90548a5c`, 29 Nov 08:12 | (1) CH3's whole-deployment rule "follows React (sent only when held here), not the brief's 'always in the body'" (`ChecksScreen.tsx:46-53`; `load_checks.py:137-156` accepts either). (2) "CH6's forged save is refused at the save's own re-read, so the `PUT` is not sent" | (1) behaviour: departure from the brief (React parity, decision 12); (2) security/access: test departure, the forged write never reaches the `PUT` (the Conduit still refuses at the read) |
| IS5e1 | `fcc732b1`, 29 Nov 08:26 | (1) "Deploy sends the schedule the draft already holds, as React does, not the brief's `{}`" (`PublishScreen.tsx:246-262`; `app.py:14279-14293`). (2) "Run now sends React's `{"source_location": null}`" (same to `RunRecipeInput`). (3) The fake's order differs from the brief's | (1) behaviour: departure from the brief (React parity); (2) other; (3) other |

**No behaviour fault or security gap is open in the code as the catch-ups read it.** Three items depart from the brief on purpose (CK1 (1), CK1 (2), IS5e1 (1)) and need the conductor's word that the React form stands (decision 12); a verifier should check those three against their React sources.

## Round 3: the Pipelines tab, the one change to build (the owner, 30 November 2026, about 07:00; RULINGS.md)

Round 2 merged main and built nothing; its light seat sent it back. **This round's one job:**

1. **`OspreyFlow_Core/apps/pages/server/pipelines.ts`:** give the GOV.UK page `studioPipelinesGovuk` (line 262) a place, as the
   Default page has at line 163: `place: { area: "studio", id: "pipelines" }`. Then the GOV.UK Studio frame's "3 Pipelines" tab
   leads to the GOV.UK tree's own `/studio/pipelines`, never to the React workspace. Correct the doc comment at lines 9 to 11
   ("The GOV.UK tree has no Studio frame yet").
2. **`OspreyFlow_Core/apps/pages/test/server/places.test.ts` P3** (lines 112 to 120): the GOV.UK tabs expect
   `["3 Pipelines", <the GOV.UK tree's /studio/pipelines href>, …]`, not `WORKSPACE`. Show it red first against the old line 262.
3. **`OspreyFlow_Build/spec/08_ACCEPTANCE_SCENARIOS.md` PP13** (line 832): the sentence "on the GOV.UK tree, which has no Studio
   frame, …" says what is now true: the GOV.UK tree has the Studio frame (GS0), and its Pipelines tab is this page.

**Change nothing else.** No refreeze is needed: the frozen file list and commands are unchanged.
