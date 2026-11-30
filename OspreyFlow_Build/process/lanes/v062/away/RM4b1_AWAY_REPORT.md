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

**Its own checks, after this part's fixes:** `connection-strength-set.test.ts` 11/11 after the fixes.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:**
  - "No version approved yet" was decided by finding "in force" in a version's first line, which a sent-back version's
    words could hold.
  - It now reads the version's own `in_force`.
  - Red first in CN20.
  - Separately, `?problem=` and `&done=` looked up any key an object has of its own (`strength.ts:130-132`). Red first in
    CN11.
- **Kind 1, open:** brief item 1 is part-built. Only the shipped defaults' influencers are drawn, not the default
  composition and rarity measure. The builder lists this.
- **Kind 2: none.**
  - The proposer's own approval is refused at the store (`strength_influencers.py:291-294`), and CN15 shows it.
  - The page hides both buttons from the proposer.
- **Kind 3:** Send it back (brief case 10) has no keyboard case.
- **Kind 4:** **RUL-Q13:** "No version approved yet" is drawn only for holders of `manage_strength_influencers`. The
  options:
  - (a) as built;
  - (b) for every reader of the page.

  I recommend (a).
