# GR4d2 — a trend built, previewed and saved; Trends closes: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning. This session resumed after a
restart at RM2a2. Branch `away/GR4d2`, cut from `away/GR4d1`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/GR4d2.md`, its questions (a).

## What was built

On `/reports/trends?case=…`, "New trend" (a link under Saved trends) opens a form in two steps with no script (Q1 (a)). Every choice comes
from `GET …/trends/options`.

1. **"What to count"**, a GET form with `new=1`:
   - the title (1 to 120 characters);
   - what it counts: "Events" or "The case's alerts";
   - the event types as checkboxes (at most 12).
   "Next" (`next=1`) checks the step and draws step 2 with step 1's choices in the address.
2. **"How to count it"**:
   - the measure: "Count them", or for events "Add up a number" with the numbers **every chosen event type declares**;
   - the interval (week or month);
   - the period in weeks (1 to 104);
   - "Split by": nothing, event type, or a category every chosen type declares; for alerts, the four alert fields;
   - up to five filters, each a field chosen from the same shared list and a literal value of at most 200 characters.
3. **"Preview"**, a POST: `POST …/trends/preview` with exactly the `TrendDefinitionInput` chosen. The answer is drawn on the POST itself
   (Q2 (a)) as GR4d1 draws a trend, a chart and its table, with the form filled again.
4. **"Save trend"**, a POST: `POST …/trends`, then a 303 to `&trend=<new id>`.
5. **Refusals:**
   - a bound broken is the error summary, before any call;
   - 422 `trend_refused` is the route's own sentence only where it names a choice of the form (an offered event type's label or field),
     else "This trend cannot be counted as it stands.";
   - 409 `limit_exceeded` is the limit and "Choose a shorter period or fewer series.", with no figure;
   - the level's 403 on save is "Only an editor of this case can save a trend.";
   - a right's 403 and any refusal of the options read are the unknown path's page.
6. **The row:** `reports-trends` is routed at `/reports/trends`. The function is whole, and the parity pin of the routed rows now holds it.

**Goldens:** `trend_routes.py` gains:
- the real options, preview and save routes;
- an ontology whose meetings and calls each declare a `duration` (a number) and a category of their own;
- the store's `create`, as the real insert;
- a stand-in for the case's typology rules (none);
- one builder for each write (`trend-builder`, `-refuser`, `-limiter`, `-saver`, `trend-viewer-2`), so that no golden file holds two
  writes.

**Scenario:** TB17 to TB32, inside TB after TB16.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/trends-build.test.ts`): **14 failed, 2 passed**. TB26
  passed vacuously because GR4d1's list already refused such readers. TB28 is the service's own token check.
- After the page: 30 of 32. TB30 (the row) and TB31 (TK4–TK6) stayed red until written.
- Green:
  - `trends-build.test.ts`, `trends.test.ts` and `reports-figures-more.test.ts` **53/53**;
  - keyboard `trends.spec.ts` **6/6**;
  - the TB, parity, functions and goldens checks 155 passed;
  - the "route emptied" plant is red.
- The fuller run:
  - pages suite **1,459 of 1,462**. Two failures are the pre-existing traversal probes. The third is `case-views.test.ts` CS61, which
    times out under load and passes alone (as in every part's run tonight).
  - lint, typecheck, no-React and ruff clean;
  - keyboard trends and packs **19/19**;
  - pytest **2,554 passed, 24 skipped**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → TB17 (the union refused: only `duration`, no category); 2 → TB18; 3 → TB19; 4 → TB20 (a 303, so a reload of the trend page saves nothing); 5 → TB21 (with the period and the title too); 6 → TB22; 7 → TB23; 8 → TB24; 9 → TB25 (17 against 18 events, OFFICIAL against SECRET); 10 → TB26; 11 → TB27; 12 → TB28; 13 → TB29 (the form walked, the typed fields the title, the period and each filter's value); 14 → TB30 and the TB check; 15 → TB31, TK4 (Next), TK5 (Preview) and TK6 (Save trend); 16 → TB32. |
| A test proves the real call site | The options, preview and save are the real routes. The 422 is the real `check_in_case_domains` refusing a link type outside the case's domain models, posted by hand. The 409 is the analytics stand-in's bound, checked as the port checks it. The level's 403 is the real `InvestigationEditorDep`. |
| Every read has an access-control case | Options: TB24 and TB26. Preview: TB25. Save: TB27. Token: TB28. |
| A refused read is the 404 page byte for byte | TB26. |
| A hidden item and a missing item answer alike | The SECRET event is absent from the OFFICIAL preview, with no count (TB25). |
| Citations moved | `app.py`: options :19628 → **:19673**; preview :19688 → **:19733**; save :19715 → **:19760**. `trends.py`: `TrendOptions` :82-89 holds; `measure_field`/`group_by` :36-44 hold (:38, :44); `TrendFilter` :22-27 holds. `TrendsTab.tsx` :287, :293, :402 and :403 hold. |
| New folder-walking test | None. The TB check now also reads `trends-build.test.ts`; its scan row (`scan_rows/GR4d1.tsv`) should name it at merge (finding 3). |
| Fixed port | None. |
| Scenario placement | TB17–TB32 are inside TB. |

**Findings and fixes**
1. **Case 8's premise does not hold for the options read.** `trend_options_route` narrows the event types by the case's domain packs,
   not by the reader. Only the alert trend's rule values are the reader's (`typology_rules.list_for_case(…, principal)`), and the worlds
   hold no rule. So TB24 proves that each reader is offered what the route sent *them*, from their own read and their own golden; it does
   not prove that a type is withheld from one of them. Withholding a type by clearance is not a behaviour of the route. That is a test
   gap only if the owner wants rule values exercised; then it is a `TypologyRule` world.
2. **Event types are not re-checked by the page against the options** on Preview or Save. The route decides (`check_in_case_domains`,
   its 422, TB22). The shared fields are worked out from the offered types alone, so a type posted by hand offers no field.
3. The scan row proposed in GR4d1 names `trends.test.ts`. The TB check now reads `trends-build.test.ts` too. Change the row's words when
   GR4d1 and GR4d2 merge (a one-line diff in `scan_rows/GR4d1.tsv`).

## Gaps in a test (listed, not built)

- A filter's value is always free text (at most 200 characters, compared for equality). An enumeration's values as a select needs the
  chosen field before the value, which a single form with no script cannot do. A third step would.
- A sum (`measure: sum`) previewed has no golden. The analytics stand-in counts.
- An alert trend previewed or saved has no golden (TB18 proves only what step 2 offers).
- A `trend_refused` whose sentence names a choice of the form (the branch that shows the route's own words) has no golden.

## What was not done

Editing a trend: there is no route, and React has no edit.

## Questions

None of the owner's kind.

## Diffs for the owner

None.
