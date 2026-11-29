# GR1d away report: a case's saved views on its page: the list, saving a filtered view, sharing and deleting one's own (26 November 2026, D246 away round)

Branch `away/GR1d`, from `away/GR1a` at `005dcbfca` (built, not merged). Nothing was pushed or merged, and `main` is untouched. Every
test ran through `REPO=~/away-gr1d ~/osprey-d246/d246_ns.sh` from `OspreyFlow_Core`, at nice 19. All data is synthetic.

These files were not edited: `OspreyFlow_Core/Makefile`, `.github/workflows/ci.yml`, `spec/06_DECISIONS.md`,
`spec/ADR_RESERVATIONS.md`, `osprey.yaml` and `data/`. No decision record changes.

**State: the table is complete and green, with one row stopped under your rule-3 instruction (CS19's converted and merged
views, question 1). Six questions for you follow.**

## The rulings this round worked from

Your rulings of 26 November on GR1d's draft. They are not yet in `RULINGS.md`, which is the conductor's to write.
- Every proposal (a) (D274): the list; saving a filtered view; sharing and deleting one's own; boards named with a link; a row's
  words; share and delete offered on one's own alone; the part on the case's page; converted and merged views said in words.
- Question 4, who made a view: left out for 0.7.0 (D268). `created_by` is used to decide what is offered, and never shown.
- The address: the query form, a part of the case's page (GR1a question 1 (a)).
- Links to a view point at GG2b's query-form path, which is not built yet. **Written: `/cases/views?case=<id>&view=<id>`**, the form
  GG4a's boards page uses (`/cases/{case_id}/boards/{board_id}` → `/cases/boards?case=…&board=…`). Until GG2b merges, each view's name
  links to a path nothing serves. If GG2b chooses another query form, `viewHref` in
  `OspreyFlow_Core/apps/pages/server/views/caseViewsWords.ts` is the one line to change.
- The boards link likewise points at GG4a's `/cases/boards?case=<id>`, which is on `away/GG4a`, not merged.

## What was built

On a case's page (`/cases?case=<id>`), below the brief, under "Saved views":
- the views the Conduit sends, as a table in its order: each name a link to GG2b's page; "Shared with the case" or "Only you";
  what it shows ("12 items you can see", "First: Pier office"; or a filter in words, "Entity types: Person, Vehicle", "From 1 March
  2026 to 30 April 2026"); when it was saved;
- "Drawing boards are not listed here." with a link to the case's boards page;
- on the reader's own private views a "Share with the case" button (a form); on each of their own views a "Delete" link to a page
  that asks first (`/cases?case=<id>&delete=<view>`), whose one button sends the delete;
- a save form: a name and a date window as two GOV.UK date inputs. It sends `name` and `filter` alone, with `valid_from` at the
  start of the first day and `valid_to` at the end of the last, in UTC. Its errors are checked on the page first and said in an error
  summary and beside each field, with nothing sent;
- each write posts to `/cases` with the anti-forgery token, sends one call, then a 303 back to the case's page. That page says what
  was done once; the sentence is carried in the session, so a link cannot forge it.

One render of a case's page reads the case, its brief, the list, the views and `GET /v1/me`, once each and in that order, so the
case's own gate decides first. The asking page reads the case, its brief (the same gate as the case's page), the views and `/v1/me`. Refusals are GR1a's 404 page. A share or a
delete of another's shared view says "Only the person who saved a view can share or delete it." A failed or unreadable read of the
views or of `/v1/me` is the case's "could not be read" page (502). The whole page fails, not the views part alone: one rule,
as GR1a's list does.

## Commits, in order

| Commit | What |
| --- | --- |
| `8b55a4f0c` | **Written first:** Scenario CS's rows CS16 to CS32, the saved views' paragraphs and their census sentence, and GR1a's CS8 and CS12 wording for the views part. |
| `885dcabc6` | **Red first:** the scenario test holds rows CS16 to CS32 to `case-views.test.ts`, the module to GET and POST, and the views' census (read: drawn, used, left out; sent: sent, never sent). 26 failures. |
| `c21bcaa14` | **Red first:** `case-views.test.ts` and the fixture Conduit's views routes and `/v1/me`. It failed to import, as GR1a's did. |
| `27180afc1` | The page: `server/cases.ts`, `server/views/caseViewsWords.ts`, `tree-govuk/case-views.njk`, `tree-govuk/cases.njk`, and `casesWords.ts` re-exporting `utcStampOf`, so the views' words reach the bundled shared package through the file the build already bundles (`build.mjs` unchanged). |
| `d59a73787` | GR1a's page test for the views part: five reads, POST beside GET, the views part cut out of CS12's read-only check (CS31 checks it), the token blanked in the census, the two new sources under GR1a's no-sort and British checks. The row carries CS16 to CS32. |
| `0e01ace73` | Keyboard and scripts-off: CK4 to CK6 and CO3, and GR1a's CK2 and CO1 on the new tab order. |
| `daf12a12c` | CS24's wording, and one list typed for the strict typecheck. |
| `75ea57c71` | **The converted and merged sentences stopped** (question 1). |
| `ad778fd6d` | Planting found that CS31 counted a `tabindex="-1"` button as a stop; a stop out of the tab order is now no stop. |
| `55ea41875` | The independent review's findings (below). |
| `8e89f1b34` | HP9's route-list pin names the cases page's POST. |
| this commit | This report. |

## The table of cases

Rows CS16 to CS32 of Scenario CS, by the draft's numbering.

| Draft # | Row | State | Proof |
| --- | --- | --- | --- |
| 1 | CS16 | **green** | Five views sent, in the route's order, which is one that no sort by name gives either way. Each name links to GG2b's query-form address. Another's private view, a board and another case's view are never drawn. A case with none says "No saved views in this case yet.", with no table. |
| 2 | CS17 | **green** | 40 chosen, 12 the reader may see: "12 items you can see", "First: Pier office", and no 40 anywhere. "1 item you can see"; "No items you can see". |
| 3 | CS18 | **green** | No `first_item`: no first line, no "hidden", no number but `chosen`'s. |
| q3, q8 | CS19 | **green; the converted and merged part stopped** | A filter in words, dates as UTC days: from and to, from alone, to alone, types alone, a time near midnight. The converted and merged sentences are stopped (question 1): neither id nor sentence is on the page. |
| 4 | CS20 | **green** | "Drawing boards are not listed here." with the link to `/cases/boards?case=<id>`, with views and without. |
| 5 | CS21 | **green, with no entity types** | One `POST .../views` with exactly `{name, filter: {valid_from, valid_to}}`, never `node_ids`. Then a 303, and the sentence said once. A start alone or an end alone sends that end alone. Entity types are not offered (question 2). |
| 6 | CS22 | **green** | An error summary linked to `#to-day` and the message beside the field. What was typed is kept, the title says "Error:", and nothing is sent. A 422 from the Conduit is said in the page's words. |
| 7 | CS23 | **green** | No date, 31 February, a two-digit year, a part missing, no name, a blank name, 201 characters, two problems at once: each against its field, nothing sent. 200 characters saves. |
| 8 | CS24 | **green** | Share offered on the reader's own private views alone. One `POST .../share`, a 303, "Your view is now shared with the case.", and the row says so. |
| 9 | CS25 | **green** | The Delete link only opens the asking page (three reads, no write); its button sends one `DELETE`, then a 303 and the sentence. The asking page is the 404 page for another's view, a private one, a board, a gone one, another case's, an empty, dot or repeated `delete`, and `delete` without `case`. |
| 10 | CS26 | **green** | No level, another unit, no case: the 404 page, and only the case is asked, on the case's page and on the asking page. |
| 11 | CS26 | **built differently: question 3** | A reader without `investigate` gets GR1a's 404 page (CS7, ruled) and the views are not asked. Their hand posts get the Conduit's 403 and the same page. Another's shared view gives "Only the person who saved a view can share or delete it." (403). Malformed forms get the 404 page and ask nothing. |
| 12 | CS27 | **green** | Each of the 14 `CaseView` fields removed and wrongly shaped, on two kinds of view (28 cases a kind); each `ViewFilter` field; 13 wrong values; both or neither lens; `/v1/me` with no id. All give "could not be read" (502) through the service too. |
| census | CS28 | **green** | Each field changed in turn: a drawn one changes the part, a left-out one does not, and `created_by` (used) changes what is offered while its value never appears. The input census is held by CS21's exact body. |
| 13 | CS29 | **green** | Each form, with no token, an empty one, a wrong one and a longer one: 403, nothing asked. |
| one read | CS30 | **green** | Five reads once each, in order; three on the asking page; one call a write. A form error redraws from the five reads and writes nothing. Views or `/v1/me` failing (5xx, text, no answer, no id) gives 502; a 401 gives the sign-in words. A failed or unanswered write gives 502 and claims nothing. |
| 14 | CS31 | **green** | The full stop order of the case's page; the structure (labels, headings, tables) and scripts-off checks of the case's page, the asking page and a failed form. Keyboard: CK4 (save by typing and Enter; the error summary), CK5 (share), CK6 (delete, and the way back deletes nothing); scripts off: CO1's three tab orders and CO3 (save, share and delete with no script; an error said with no script). |
| rule 15 | CS32 | **green** | Below. |

### Planted at the real call site (rule 15)

`~/gr1d-tmp/plants.py`, outside the checkout, changed one thing in the real `cases.ts`, `caseViewsWords.ts`, `case-views.njk` or
`csrf.ts`. It ran `case-views.test.ts`, or the keyboard and scripts-off folder, and restored the file from git. `git status` was empty
afterwards. **All 34 plants went red on the case they name:**
- **The reads:** the views read before the case's gate (CS26, CS30); the views read twice (CS30); the asking page reading no brief
  (CS26).
- **The words:** `chosen` as the view's size; the first item not said (CS17); no first item said as hidden ones (CS18).
- **The offer:** share on one's own shared view (CS24); delete on another's view (CS24, CS25).
- **The form:** `node_ids` sent (CS21); a backwards window, no date or a 201-character name sent (CS22, CS23); a name counted in
  UTF-16 units (CS23); the Conduit's 422 shown (CS22); the sentence said twice (CS21).
- **Writes and refusals:** the delete sent from the first link (CS25); a hand post's refusal in the Conduit's words; another's
  shared view said as not there (CS26).
- **The reader and census:** a type check, the one-lens check, the undeclared-field check and the no-choice-filter check removed;
  `/v1/me` read without its id (CS27); who made a view shown; a left-out field drawn (CS28).
- **The template:** the boards sentence gone (CS20); a name not a link; the rows reversed (CS16); a script, a field with no label,
  the share button out of the tab order (CS31); the forms outside the anti-forgery check (CS29).
- **Keyboard and scripts off:** the share button out of the tab order (CK5, CO1); the delete link taken off (CK2, CK6, CO1, CO3).

**Planting found two real gaps, each now fixed:**
1. `share: !shared` could not fail against any answer the route gives, because the route never sends another's private view. The
   plant was replaced by share on one's own shared view.
2. CS31 counted a `tabindex="-1"` button as a stop.

In the first full run, four cases (CS24, CS25, CS31, CS32) also went red under plants unrelated to them. Run by hand, and rerun later
with the reasons printed, only the named cases and their real consequences went red. The clean suite passed twice in a row. That run
overlapped other away rounds' suites on this machine, so I read the extra reds as load noise, not as a fault. The test for each plant
("every case it names is red") holds either way.

## The independent review and what changed

A read-only lane reviewer read the files (it had no shell, so no diff). Its findings were checked against the source.

**Fixed (`55ea41875`):**
1. **The asking page read no brief**, so a reader without `investigate` saw a delete page for their own view, while the case's own
   page was the 404 page. It now reads the brief, and CS26 checks it.
2. **The fixture refused a board in the view lookup; the real store does not** (`services/api/case_views.py`: neither `get` nor
   `_fetch` filters by `drawing`). The fixture now has no such filter, and the two assertions of the made-up refusal are gone. The page
   never offers a board's share or delete, since the list holds none; the Conduit itself would accept a hand-posted one for the reader's
   own board.
3. **CS32's in-file plants that ran no check** (the boards sentence, a stop moved) now run CS20's and CS31's own checks. CS32's text
   names the in-file plants and points to this report for the rest. The first red of `case-views.test.ts` was a failed import, as
   GR1a's was; the behaviour-level red is the 34 plants above.
4. Spec wording: where the case's entity types come from (`/v1/ontology` is the deployment's list); CS14 no longer lists saved views
   as later work; the title and opening no longer call the whole page read-only; the asking page's reads.
5. **The strict reader** refuses a filter with no choice made and a field neither model declares, each planted.
6. **A name is counted in code points**, as pydantic counts it, in the page and in the fixture.
7. **A write whose access cannot be prepared** says nothing has changed, not "could not be read".
8. **Keyboard wording:** the error summary's links are said as links, not claimed to be followed; the use of `.focus()` is said.

**Not done here:**
- `case_id` is not compared with the address's case, and `shared: false` on another's view is not refused. Neither comes from the
  route.
- No friction fragment was written. The brief did not ask for one, and GR1a wrote none.
- `readSaveForm` repeats the shared package's `viewBody` ends (`T00:00:00Z`, `T23:59:59Z`); importing it would need the build to
  bundle another words file.
- The axe gap (GR1a's).

## Questions for the owner (each is a ruling; none was guessed)

1. **A rule-3 stop: `converted_from_case` and `merged_load`.** `GET /v1/investigations/{id}/views` sends every reader of a shared
   view the id of the retired case the view was converted from (ADR-144 decision 6: a branch was a case with its own sharing, and a
   reader of the shared view may hold no level on it), and the id of the load that merged a drawing into the case's dataset (whose
   names the datasets route withholds from a reader holding no right, as GR1a found). Proposal 8 (a) said them in words, never the
   ids. Under your instruction **that row is stopped**: the strict reader checks both fields' shape and the page draws neither, nor
   any sentence about them. The React panel receives the same ids. Options:
   - (a) The route is right to send them (the creator chose to share the view): the page says the two sentences, as proposed.
   - (b) A Conduit part sends a flag in place of the ids (`converted: true`, `merged: true`), or sends them only to a reader who may
     open the case or the load; the page then says the sentences.
   - (c) Your words.
2. **No route sends the case model's entity types.** They reach a client only inside an opened board (`BoardOpened.node_types`,
   C14: the core and the live model's packs). `/v1/ontology` is the deployment's whole ontology, not the case's. **Built, as
   proposal 5 (a) says for this case: the form offers the date window alone, and says so.** Options:
   - (a) Keep it.
   - (b) A Conduit part adds `GET /v1/investigations/{id}/node-types` (the board's C14 list), and the form offers the types as
     checkboxes.
   - (c) Offer `/v1/ontology`'s types, the deployment's whole list.
3. **A reader without the right to investigate.** The views route lists to the level alone, but GR1a's case page is the 404 page for
   such a reader, because the brief needs the right (CS7, ruled). Draft row 11 asked for the list to be shown to them with nothing
   offered. **Built: they see GR1a's 404 page and the views are not asked.** A form they post by hand gets the Conduit's 403 and the
   same page. Options:
   - (a) Keep it.
   - (b) The case's page draws without the brief for such a reader, with its views and no forms. That changes GR1a's ruled CS7.
4. **A view's link leads nowhere until GG2b merges.** Options:
   - (a) Keep the link, as you ruled.
   - (b) The name stays plain text until GG2b merges (the draft's own words), and GG2b adds the link.
5. **The window's days are UTC days.** The window is saved and said in UTC days: "to 30 April" is sent as
   `2026-04-30T23:59:59Z`. A view saved elsewhere with another time is said as its UTC day. Options:
   - (a) Keep it.
   - (b) Say the time too.
6. **One failure fails the page.** A views or `/v1/me` read that fails makes the whole case's page "could not be read", brief
   included, as GR1a does for the list. Options:
   - (a) Keep it.
   - (b) The views part alone says it could not be read, and the brief is drawn.

## Tests run, all through D246

**Page tests (`apps/pages` vitest):**
- Whole suite: **931 passed, 2 failed.** The two are the asset route's traversal probes (`assetsTraversal.test.ts`,
  `foundation.test.ts`), the wrapper's, as GR1a found. With `TMPDIR` on a plain folder both files pass, 32 of 32.
- `case-views.test.ts`: 22 of 22. `cases.test.ts`: 22 of 22.

**Playwright, the GOV.UK keyboard and scripts-off folder (`npm run test:keyboard:govuk`):** 18 of 18.

**Python, GR1a's 13 files: 845 passed, 1 failed.** The failure is `test_doc_citations_check.py`'s whole-repository case, for two
citations in GR1a's own report (`process/lanes/v062/away/GR1a_AWAY_REPORT.md` lines 44 and 151 cite the build script by a short path). That file is
untouched on this branch, so the failure was there before GR1d. I left GR1a's report as it is; the fix is to write the path out in
full. `test_govuk_cases_scenario.py`: 48 of 48, its plants included.

**Static checks, all exit 0:**
- root `tsc --noEmit`
- the pages build's `tsc -p tsconfig.build.json`
- `eslint apps/pages`
- `node apps/pages/scripts/build.mjs --out` to a scratch folder. The compiled `caseViewsWords.js` imports `./casesWords.js` alone, and
  the bundled `casesWords.js` imports no workspace package.

**`make` gates, with `make`'s own exit code:**
- **Exit 0:** `design-check`, `ui-words-check`, `product-tree-link-check`, `test-file-coverage-check`, `route-coverage-check`,
  `schemas-check`, `no-branches-check`, `authorized-query-check`, `demo-guide-check`, `decision-log-publication-check`,
  `provenance-annotation-check`, `domain-model-coverage-check`, `no-langchain-check`, `confinement-check`.
- **`citation-check`:** exit 2, for GR1a's two citations alone (above).
- **`slice-line-check`:** 825 passed, 1 skipped. Its exit 1 comes after the pass, from the wrapper's clean-up `rm` refusals, as GR1a
  saw.

**Not run:** `client-name-check` (`client_names.local.sha256` is not on this machine); `lanes-check` (fails under D246 for the
wrapper's Docker socket, as GR4a found); `graphify update .` (not installed on this account).

## What is left

- **Merge overlap with GG4a** (`away/GG4a`, also stacked on GR1a): both change `casesWords.ts` (GG4a adds `caseBoardsHref`; GR1d
  re-exports `utcStampOf`), `cases.test.ts`, `casesConduit.ts` and `cases.njk`. Whichever merges second takes both.
  `boardsHref` here and GG4a's `caseBoardsHref` give the same address; one should go.
- **GR3b:** the views fixture is hand-written, as GR1a's is; when GR3b lands, its answers should come from the real routes' goldens.
- **The axe gap** of the GOV.UK tree (GR1a's report) holds here too.
- **The `RULINGS.md` entry** for these rulings is the conductor's.
