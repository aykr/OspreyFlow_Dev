# GR6a2 — Export PDF on the Published page; the Published place closes: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. This session resumed after a
restart at RM2a2. Branch `away/GR6a2`, cut from `away/RM2a1`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/GR6a2.md`, its question 1 (a). Question 2 is O4, answered by the owner as R-O4
(a): every export route asks `export_override`. **SE4b, the Conduit's own check, is on main and so on this branch's base**
(`services/api/app.py`, `refuse_override_without_the_right`, called first in `export_pack_route`). This part builds on it and proves by
test that an override is refused without the right.

## What was built

On `/reports/published?case=…&pack=…` (GR6a1's version page), a holder of `export` (per `/v1/me/rights`; not a gate) is drawn an "Export
PDF" form. It POSTs to the page, and the page sends `POST …/packs/{pack_id}/export` with `{}`.

- **200: the export, drawn at once on the POST** (Q1 (a)). There is no 303. The answer has `Cache-Control: no-store`. The page says "The
  export is ready. Use your browser's Print to save it as a PDF." and "Do not reload this page: that would export the pack again."
  - **The print page** (React's `packPrintHtml` read and followed, not copied) has a cover: the title, the version line, "Exported by
    {name} on {day}; handling level {level}; OspreyFlow export {ledger entry}", the withheld sentence under `disclose`, and the export's
    own handling level at the top and foot.
  - Then each item is a `print__page` of its own, with the item's own marking at its top and foot, drawn by GR5a1's item views (a trend's
    chart and table included).
  - The page breaks are a `@media print` rule in `packages/design/primitives.css` (`.print__page { break-after: page }`, and
    `.print__controls` left off the paper). There is no inline style, no script, and no PDF built here.
- **422 `override_required`:**
  - React's "These items need a justification before they can be exported. Say why, and give the originator reference.";
  - the blocked items by the labels the route sends;
  - for a holder of `export_override` (a fresh read of `/v1/me/rights`), "Justification" (at most 2,000), "Originator reference" (at
    most 200) and "Export with override", which sends exactly `{"justification", "originator_reference"}`;
  - for anyone else, "Someone who may override must export this pack." and no fields.
- **403 `export_refused`:** "Nothing in this pack can be exported by you." Nothing is drawn.
- **403 for the level:** "Only an editor of this case can export a pack."
- **403 `right_required`** (for `export`, or for `export_override` on an override posted by hand) and 404 are the unknown path's page.
- **The row:** `reports-published` is routed at `/reports/published`. The page module answers GET and POST, and the parity pin of the
  routed rows now holds it.

**Goldens:** `export_routes.py` (new, registered). It runs the real export route: `require_right(export)`, **SE4b's
`refuse_override_without_the_right`**, the Editor level, `readable_version` and the whole of `export_pack`, which re-checks each item, the
consult-originator 422, the mark, **the ledger entry** and the audit. Its stand-ins:
- `pack_routes`' store, cases, graph, alerts and names;
- an export ledger that keeps its entries;
- ADR-045's default policy, `disclose`.

There are three worlds, `export`, `consult` (a note handled `S2`) and `secret-only`, and ten readers, each holding a single write except
the keyboard's own.

**Scenario:** PB13 to PB25, inside PB after PB12. The prose says the page is "read-only, but for Export PDF", and the PB check holds that
sentence.

## The proof that an export is refused without `export_override` (the owner's instruction)

- **The route, at its real call site:** `consult.export-no-override-2` is a holder of `export` alone (`right:export`) posting a
  justification and an originator reference. Its golden is the route's 403 `right_required` naming `export_override`.
- **`test_page_goldens.py`'s `test_an_override_without_the_right_is_refused_and_writes_nothing`** recomputes that golden and checks it
  is that refusal **and that the export ledger recorded nothing**.
- **Its plant**, `test_the_export_check_fails_for_a_reader_given_the_override_right`, gives the reader the right where the route asks it
  (`app.rights_for`). The override then goes through and writes the ledger, and the check is red on both counts.
- **The page:** PB20 shows that a reader without the right meets the 422 with no fields. The same override posted by hand is the unknown
  path's page, byte for byte, with nothing drawn.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/published-export.test.ts`): **12 failed, 1 passed**. PB21 is
  the service's own token check.
- Green:
  - `published-export.test.ts` and `published.test.ts` **25/25**;
  - keyboard and scripts-off `published.spec.ts` **5/5** (PBK1–PBK4, PBO1);
  - the PB check **28/28**, the route and "read-only but for its export" plants red;
  - the goldens' SE4b check and its plant (above), green and red as they should be.
- The fuller run:
  - pages suite **1,439 of 1,443**. Two failures are the pre-existing traversal probes. `admin-people.test.ts` AP4 and
    `case-views.test.ts` CS61 failed under the run's load and pass alone (41/41 rerun); neither is touched by this part.
  - lint, typecheck, no-React and ruff clean;
  - keyboard published, scripts-off published and packs **18/18**;
  - pytest **2,529 passed, 24 skipped**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → PB13 (the cover's marking against the export's own `handling_level`, each item's against its own); 2 → PB14; 3 → PB15; 4 → PB16 (the originator reference too); 5 → PB17; 6 → PB18; 7 → PB19; 8 → PB20 (and the SE4b proof above); 9 → PB21; 10 → PB22; 11 → PB23; 12 → PB24 and the PB check; 13 → PB25, PBK3 and PBK4. |
| A test proves the real call site | Each answer is the real route over its stand-ins. The override's refusal is the route's own, red when the right is given at the call the route makes. |
| Every read has an access-control case | The export: PB17 to PB20. The version page's Export PDF is drawn only for `export` (PB19). |
| A refused read is the 404 page byte for byte | PB19 (no `export`) and PB20 (an override without the right). |
| A hidden item and a missing item answer alike | The SECRET note is absent from the OFFICIAL export, and its pages are one fewer; the withheld sentence says a yes, never which (PB17). |
| Citations moved | `app.py`: the export path :20451 → **:20496**; the `override_required` handler about :3675-3689 → **:3708**. `packs.py`: `export_refused` :305 → **:310**; the override raised :306-308 → **:311-313**. `schemas/packs.py` `PackExportRequest` :232 holds. `ExportControl.tsx` :45, :50 and :67 hold; :36 holds React's own ready words ("The export is ready. Save it as a PDF from the print dialogue."), which the page says for scripts off as the brief worded it. `PacksTab.tsx:339`, `PublishedTab.tsx:14` (the use at :78) and `packExport.ts:114` hold. `rights.py:30` holds. |
| New folder-walking test | None new. The PB check now reads `published-export.test.ts` as a part test. |
| Fixed port | None. |
| Scenario placement | PB13–PB25 are inside PB. |

**Findings and fixes**
1. **A blocked note is named by its kind.** The route's `BlockedItem.label` for an item that is neither an entity, an assessment nor an
   alert is the item's kind (`packs.py`, `_consult_originator`'s fallthrough, `label=item.kind`). So the page lists "note" where the brief
   says "the items by title". The page draws what the route sends. Naming a note by its words is a Conduit change, outside this part.
2. **The override's error redraw carries the blocked labels in hidden fields.** They are presentation only: the route decides again on the
   export. This is so the page can say them again without a second export.
3. **Earlier PB cases held:** PB10's reader is a reader of reports alone, who is drawn no form, and a POST with no action is still the
   unknown path's page. PB1 to PB12 pass unchanged.
4. **The print rules** are in `packages/design/primitives.css`, the stylesheet the GOV.UK tree uses until it has its own (its layout says
   so). They name two classes only, and `design-check` passes.

## Gaps in a test (listed, not built)

- The Packs page's own Export PDF, on a working pack whose newest version is live (React shows it on both tabs), is not built. The brief
  names it ("and, linked from it, on a working pack"), but its acceptance table tests only the Published page. Listed, not built.
- A print page holding an alert, an entity or a trend item has no golden (the worlds hold notes).
- `omit` as the manifest policy has no golden.

## What was not done

The Packs page's Export PDF (above). No PDF is made on the server, which is out of scope.

## Questions

None of the owner's kind. O4 was answered (R-O4 (a)), and SE4b is on main.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It did not build this part, and read it as a stranger would, against its brief.
It made no push, no rebase and no change to main.

**Level with origin/main at `28979a5de`.** The session merged main, then `catchup/reports`, then the six tips (`away/RM2b4`,
`away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2`, `away/GR6a2`). Every one of the sixteen parts is in the branch. Main
moved during the session to `7a256e323` (CO3m: model administration, ten files, none of this unit's); that was not merged, so
every test below ran on one tree. The merge conflicts and how each was resolved are in `RUL_UNIT_REPORT.md`.

**Tests.** All of them ran on the unit's final tree, through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's
`OspreyFlow_Core` with `REPO=~/away-rv-rules`:

| Run | Result |
| --- | --- |
| The page service's whole suite (`npx vitest run --root apps/pages`) | 1,662/1,665. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal`, and `case-views` CS61. |
| Every `keyboard/` and `scripts-off/` spec (`npm run test:keyboard:govuk`) | 130/130 |
| `pytest` on all of `tests/glass_trees` and `tests/harness/test_pages_setting.py` | 2,708 passed, 24 skipped. Before the fixes, one red: RM2a2's old path. |
| `npm run typecheck`, `npx eslint apps/pages` | both exit 0 |
| The six checks (citations, UI words, design, colour drift, route coverage, test-file coverage) | each exit 0 |
| `scripts.page_goldens --check` | every route as it answers now, after RM1f's `me-route` fix |

The unit's commands, its shared files and every question are in `RUL_UNIT_REPORT.md`.

**Its own checks, after this part's fixes:** `published-export.test.ts` 13/13 and `published.test.ts` 12/12 after the fix.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** the export draws each pack alert item's links and transactions by their snapshot's `source_name` and `target_name`. That is
the reason for the open kind 2 finding below. It reads none of cross-filter, histogram or first-seen.

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 2, fixed:** the override's fields could be drawn for anyone.
  - Posting `override=1` by hand with a field left empty drew them, whoever posted it: the 400 redraw hard-coded
    `mayOverride: true` (`published.ts:133`). That is brief case 8's named fault, on a path PB20 did not walk.
  - The redraw now reads `/v1/me/rights`. A reader without `export_override` meets the unknown path's page, byte for byte,
    and nothing is sent.
  - Red first in PB20.
  - SE4b itself holds: `export-no-override-2` meets the real `refuse_override_without_the_right` at its call site, and the
    plant at `rights_for` is red for the reason named.
- **Kind 2, open, holds GR6a2:** a pack alert item can draw an internal node id.
  - The item names an end the alert does not name by that end's raw node id: `packs.py:468-476`,
    `names.get(e.source, e.source)` and `names.get(t.source_id, t.source_id)`.
  - The item's marking rests on the nodes, links and transactions the alert cites, not on that end.
  - An analyst-raised alert may cite a link without naming its ends: `RaiseAlertInput` asks nothing of the kind.
  - So a reader of the published pack, and of this export, can be shown the id of a node they may not read. That breaks
    rule 7 and, by its existence, rule 3.
  - It is the Conduit's code, not this part's. It reaches Packs and Published (GR5a1, GR6a1) too, and now print. See
    **RUL-Q2**.
- **Kind 1, open:**
  - Any 403 with a string `detail` is called the level's refusal (`published.ts`).
  - The last printed page also breaks after it, so a blank last sheet is likely.
  - The layout's header prints above the cover's top marking.
  - On the 400 redraw, the blocked items' labels are taken from the request body (escaped), not from the Conduit.
- **Kind 3:**
  - `export_problems` skips the ledger check when `LEDGERS` was never filled.
  - No golden holds an entity, alert or trend item; `omit` is untested.
  - There is no scripts-off walk of the export: PBO1 is GR6a1's.
- **Kind 4:**
  - **RUL-Q2:** the options:
    - (a) a Conduit security part: an end the item does not name is a word ("someone"), never its id, and the item rests on
      both ends' handlings. GR6a2 merges after it.
    - (b) GR6a2 merges now, and the part is cut before the release.

    I recommend (a).
  - **RUL-Q16:** Export PDF on a working pack (`/packs?case=…&pack=…`, in the brief) is not built, yet `reports-published`
    closes. The options:
    - (a) a small part for it before the row counts complete;
    - (b) the row closes on Published alone.

    I recommend (a).
- **Words:** a goldens docstring names the handling scheme by the name main and the decision log already use. No new name
  is added.
