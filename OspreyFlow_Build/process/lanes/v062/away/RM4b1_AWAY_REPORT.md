# RM4b1 — the installation set's versions decided by a second person: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning (the session that resumed
RM2a2 after a restart). Branch `away/RM4b1`, cut from `away/RM4a`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM4b1.md`, its question (a).

## What was built

On `/connection-strength` (RM4a's page), a section "This installation's influencers", drawn only for a holder of
`manage_strength_influencers`. The page reads `/v1/me/rights` and, for a holder, `/v1/me` and `GET /v1/strength-influencers`. This is
not a gate: the route asks the right.

1. **Its versions**, newest first as sent. Each shows:
   - its number and its status in words ("waiting for a second person", "in force", "approved, since replaced", "sent back by {name}:
     {words}");
   - "Proposed by {name}: {words}." and "Approved by {name}.", names as the route sends them, "someone" otherwise, "you" for the
     reader's own (Q1 (a));
   - its influencers in RM4a's words.
   Then what OspreyFlow ships. **"No version approved yet: the shipped defaults are in force."** when none is: this is RM4a's case 2,
   which belongs here (RM4a's finding 1).
2. **The waiting version**, for a reader who did not propose it (`proposed_by` against `/v1/me`'s `id`):
   - "Approve" asks first ("Approve version 3 of the installation's influencers?"), then `POST /v1/strength-influencers/{v}/approve`
     with no body;
   - "Send it back" with "Why, in words" (1 to 500), `POST …/send-back` with exactly `{"words"}`;
   - each then a 303 with what happened.
3. **Refusals in the page's words**:
   - the proposer's own approval by hand (403 `own_change`): "You proposed this version, so someone else must approve it.";
   - a version no longer waiting (409): "This version is no longer waiting: here is the set now.";
   - a reader without the right posting by hand: the unknown path's page.

Goldens: `strength_routes.py` extended:
- **The store:** the in-memory store keeps the installation versions; the set in force is the latest approved one, and its `history`,
  `approve` and `send_back` model the real store's, refusals included.
- **Worlds:** another approves; another sends back; the proposer's own approval; a version no longer waiting; a data engineer without
  the right.
- RM4a's worlds now record the page's reads of the person too.

Scenario CN11 to CN21, inside CN.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/connection-strength-set.test.ts`): **9 failed, 2 passed** (CN17,
  the set's route not asked, was vacuously true before the section existed; CN19 is the service's own token check).
- The set goldens' check is red when the store forgets who proposed a version (the proposer's approval then goes through).
- During the build:
  - RM4a's CN3 went red, because an analyst Viewer holds `manage_strength_influencers` and so is drawn the set's forms. CN3 now proves
    only what it means: no override form.
  - CNK1 and CNO1 found two fields named "Why, in words"; the override's label is matched exactly.
  - RM4a's goldens check read the wrong answer once the page read more; it now finds the `PUT` by its method.
- Green:
  - `connection-strength-set.test.ts` and `connection-strength.test.ts` **21/21**;
  - keyboard and scripts off **4/4**;
  - the fuller run: pages suite **1,449 of 1,451** (only the two pre-existing traversal probes); lint, typecheck, the build's own
    typecheck, no-React and ruff clean; pytest **866 passed**; `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → CN11 (its plant: no id); 2 → CN12 (asked first); 3 → CN13; 4 → CN14; 5 → CN15 (the sentence, never the 404 page); 6 → CN16; 7 → CN17; 8 → CN18; 9 → CN19; 10 → CN21 with CNK2 and CNO2. RM4a's case 2 → CN20. |
| A test proves the real call site | The own-change and not-waiting refusals are the real routes' handling of the store's exceptions; the store's own check is planted at the store. |
| Every read and write has an access-control case | Read: CN17 (no right, the route never asked). Writes: CN14 and CN15 (the proposer), CN18 (no right), CN19 (token). |
| A refused read is the 404 page byte for byte | Not a refused read here: without the right the section is simply not drawn. A refused write by hand is the 404 page (CN18). |
| A hidden item and a missing item answer alike | No hidden item in the set (it is installation-wide). |
| Citations moved | `app.py`: history :16018 → **:16063**; approve :16068 → **:16113**; send back :16090 → **:16135**; `own_change` :3279-3285 and `influencer_change_refused` :3267-3276 are near **:3305-3325**. `strength.py:208-243` is unchanged. |
| New folder-walking test | None new; the CN check's scan row is proposed again (`scan_rows/RM4b1.tsv`). |
| Fixed port | None. |
| Scenario placement | CN11–CN21 are inside CN. |

## Gaps in a test (listed, not built)

- No census of `InfluencerSetVersion` or `InfluencerSetHistory`.
- A version's composition and rarity measure are not drawn (none in the world sets them).
- The send-back by the version's own proposer (a withdrawal, which the route allows) has no golden.

## What was not done

Proposing a new version and the influencer form (RM4b2).

## Questions

None of the owner's kind.

## Diffs for the owner

None.
