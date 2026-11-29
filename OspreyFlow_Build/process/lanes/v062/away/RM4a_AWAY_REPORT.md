# RM4a — connection strength as a GOV.UK page: the influencers in force and a case's override: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning (the session that resumed
RM2a2 after a restart). Branch `away/RM4a`, cut from `away/RM2a1` as the instructions say. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM4a.md`, both questions (a).

## What was built

`/connection-strength?case=<id>` on the GOV.UK tree (`server/strength.ts`, `server/views/strengthWords.ts`,
`tree-govuk/connection-strength.njk`; Q1 (a), a page of its own). A new row `connection-strength` has its route empty until RM4b2, with
one line each in the route list and the page list.

1. **"Influencers in force"**: `GET …/strength-influencers` (`investigate`, a Viewer's level) as a captioned table in the order sent.
   Each influencer is shown by:
   - its label;
   - its layer ("shipped", "this installation", "this case");
   - the link types it changes, by their names;
   - the change and its size in words ("adds a boost of 0.135 before the curve", "multiplies the score by 1.5", "at least this strong:
     0.6", "no stronger than its stored weight");
   - when it applies (on direct links, where a record evidences it, where the link is in a dataset).
   Beneath: how strength is worked out and from which layer, the rarity measure, the route's rarity note, and the case's own version
   with its setter by name. No influencer's id appears as text.
2. **The case's override**, drawn only where the route says `can_override`: checkboxes to switch each installation or shipped influencer
   off in the case; the composition ("As the installation chooses" first); "Why, in words" (at most 500); and "Change".
   - The page reads the case afresh and sends **the case's own added influencers back exactly as read** (Q2 (a)) to
     `PUT …/strength-influencers`, then a 303 says "This case's influencers are saved."
   - A refused influencer is said against it in the route's words ("A link type since removed: “OLD_LINK” is not a link type this
     deployment declares").
   - The level's refusal is "Only an Author of this case can change how strength is worked out in it."
3. Any refusal of the read is the unknown path's page.

Goldens: `page_goldens/strength_routes.py` (route id `strength-routes`):
- **Run for real:** both routes, the right, the levels, `can_override` from the case's own level check, the whole legend (the layers
  resolved by the real `resolve_influencers` and `resolve_settings`), the non-Author's dataset-trigger narrowing, `check_influencers`,
  and the audit.
- **Stood in:** the influencer store is the real `InfluencerStore` subclassed with its storage in memory (`MemoryInfluencers`), so its
  `active_for_case` and `settings_for_case` run as they are.

Scenario CN (CN1 to CN10) directly after Scenario MS, before Scenario HP. Its check is `tests/glass_trees/test_govuk_strength_scenario.py`,
made on the RU check's pattern.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/connection-strength.test.ts`, the page module written and not
  yet in the page list): **7 failed, 3 passed**. The three that passed:
  - the read's refusals (the path was the unknown path's page anyway);
  - the token (the service's own check);
  - "no id printed", because the unknown path's page prints none.
  All three are meaningful once the page is served.
- The strength goldens' check is red when `check_influencers` is taken away: an influencer naming an undeclared link type is let in.
- The placement check has its own red (the section moved after Scenario HP).
- Faults found by the fuller run and fixed:
  - one plant in the scenario check, whose quoted words held an apostrophe (a syntax error);
  - the composition's words said "client", which the copy rules forbid on any page. They are reworded as "Raw-sum parity: rarity plus
    boosts, unbounded".
- Green:
  - `connection-strength.test.ts` **10/10**;
  - keyboard and scripts off **2/2**;
  - pages suite: the two pre-existing traversal probes, and two tests that fail only under the whole suite's load and pass alone
    (`case-views.test.ts` CS61; `sign-in-events.test.ts`, 30/30 alone);
  - lint, typecheck, the build's own typecheck, no-React and ruff clean;
  - pytest **1,023 passed, then the two word-rule files 41/41** after the rewording;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → CN1 (its plant: no bare number); 3 → CN2 (its plant: `added` kept); 4 → CN3; 5 → CN4; 6 → CN5; 7 → CN6; 8 → CN7; 9 → CN8; 10 → CN9; 12 → CN10 with CNK1 and CNO1. **Case 2 and case 11 have no test**: see below. |
| A test proves the real call site | The legend's resolution is the real store's; the refusal is `check_influencers`'s, planted there. |
| Every read and write has an access-control case | Read: CN5 (right, level, missing case), CN6 (no id). Write: CN3 (the route's `can_override`), CN7 (a non-Author by hand), CN8 (token). |
| A refused read is the 404 page byte for byte | CN5. |
| A hidden item and a missing item answer alike | No level and a case not there: the same page (CN5). |
| Citations moved | `app.py`: the case read :16113 → **:16158**; the `PUT` :16148 → **:16193**. `strength.py` is unchanged (`CaseInfluencersInput` :246-260, `CaseInfluencers` :263-270, `InfluencerRefusal` :273-277, `ActiveInfluencer` :281-287, `StrengthLegend` :290-). Scenario MS is at **:929** and HP at :959 before the insert. |
| New folder-walking test | `test_govuk_strength_scenario.py` reads named files only; scan row proposed (`scan_rows/RM4a.tsv`). |
| Fixed port | None. |
| Scenario placement | CN directly after MS, checked and shown red. |

**Findings:**
1. **Case 2, "None approved: the shipped-defaults sentence", cannot be told from the case's read.** `CaseInfluencers` does not say
   whether an installation version is approved; an approved set may hold no influencer. React says it from the installation history
   (`GET …/admin/strength-influencers`), which is RM4b1's read. The sentence belongs with RM4b1.
2. **The composition's word "client"** (React's "client parity") is forbidden on a page by the copy rules (no client is named). The page
   says "Raw-sum parity" instead.

## Gaps in a test (listed, not built)

- **No census** of `CaseInfluencers`, `StrengthLegend`, `ActiveInfluencer` and `StrengthInfluencer` (case 11). The strict reader is
  tested by CN9's six cuts, not field by field. The scenario's check carries no census sentence for this reason.
- A dataset-triggered or record-triggered influencer's words have no golden: every influencer in the world is a direct-links one.
- The override's composition chosen (standard or raw-sum parity) is not sent in any golden; only "As the installation chooses".

## What was not done

The installation set's versions (RM4b1); an influencer written by form (RM4b2).

## Questions

None of the owner's kind.

## Diffs for the owner

None.
