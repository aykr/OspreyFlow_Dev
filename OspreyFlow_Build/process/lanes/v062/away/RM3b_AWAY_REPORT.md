# RM3b — hotlists on the GOV.UK watches page; `alert-watches` closes: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning (the session that resumed
RM2a2 after a restart). Branch `away/RM3b`, cut from `away/RM3a`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM3b.md`, both questions (a).

## What was built

On `/watches?case=…` (RM3a's page; one row, one page module), beneath the watched patterns (`server/watches.ts`,
`server/views/watchesWords.ts`, `tree-govuk/watches.njk`):

1. **"Hotlists"** ("A list of identifiers with an owner and a review date."): `GET …/hotlists` (`keep_watches`, the place, a Viewer's
   level; the reader's own hotlists alone). Each is a row of a captioned table:
   - its identifier as the person typed it (Q2 (a): the list is the reader's own, so it shows what it is sent);
   - its review date ("15 January 2027");
   - its state;
   - React's words for whom its alerts reach ("Alerts reach only you.", "Alerts reach you and your team.").
2. **A new hotlist**: "Identifier (e.g. MSISDN, email, account number)", a GOV.UK date input for the review date, and, only where the
   deployment lets the owner choose (`audience_editable`), "Only me" or "Me and my team". It sends exactly `{"identifier",
   "review_date", "audience"}` to `POST …/hotlists`, or no `audience` where the deployment fixes it. The page's own checks come first, in
   an error summary: an identifier, a real date, a date in the future.
3. **Whom a hotlist's alerts reach, changed**: `PUT …/hotlists/{id}/audience`, where the deployment allows it. Posted by hand where it
   does not, the route's 403 `hotlist_audience_fixed` is the page's sentence: "This deployment fixes who a hotlist's alerts reach, so it
   was not changed." Another's hotlist posted by hand is the route's 404 `hotlist_not_found`, and the page's unknown path's page.
4. **The row's route**: `alert-watches` takes `route: "/watches"`, so Watches is whole. The parity pin moves with it; the WH check now
   asks for the route.

Goldens: `page_goldens/hotlists_routes.py` (route id `hotlists-routes`):
- **Run for real:** the three routes, the right, the place, the levels, the deployment's audience setting and its refusal in the route's
  own words, and FastAPI's date validation (a 30 February refused).
- **Stood in:** the hotlist store (each reader's own, `WHERE owner_id`), the deployment's monitoring settings (one world where owners
  choose, one fixed), and the alert store's `publish_rule_facts`.
- RM3a's watches goldens now read the hotlists too, as the page does. The alert queue's `answer` gains the `store` hook here as on the
  RM2 chain.

Scenario WH12 to WH23, inside WH; the WH section now says what the page does with hotlists, and that none is ended or edited (Q1 (a)).

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/hotlists.test.ts`): **10 failed, 2 passed**. The two were
  WH20 and WH21: the right's refusal was already the unknown path's page, and the service's own token check refuses any POST without one.
- The parity pin and the WH check's route row went red when the row took its route, and were moved.
- The hotlists goldens' checks: each is red at its call site (every owner's hotlists; the audience always editable).
- During the fuller run, two faults of mine:
  - a type error in the date input's reading (destructuring), which only the build's own typecheck caught;
  - one row's cited words that were not in the file it cited (`watch_routes.py`); the citation is now `HotlistPanel.tsx`'s own words.
  I also truncated the keyboard spec while appending to it (a write opened before its read); it was put back from git and the append
  redone, and RUK and WHK1 ran green again after.
- Green: `hotlists.test.ts` and `watches.test.ts` **23/23**; keyboard and scripts off (`watches.spec.ts` both, and `rules.spec.ts`)
  **7/7**.
- The fuller run:
  - pages suite **1,450 of 1,453**: the two pre-existing traversal probes, and `case-views.test.ts` CS61 under the whole suite's load;
  - lint, typecheck (after the fix), no-React and ruff: clean;
  - pytest **870 passed** before the citation fix, then the three it moved re-run green (73/73 in those files);
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → WH12 (its plant: no code printed); 2 → WH13 (its plant: one date, never three fields sent); 3 → WH14; 4 → WH15; 5 → WH16; 6 → WH17; 7 → WH18; 8 → WH19; 9 → WH20; 10 → WH21; 11 → WH22; 12 → WH23 with WHK2 and WHO2. |
| A test proves the real call site | The audience refusal is the real route's; the date validation FastAPI's; the owner filter planted at the store the routes reach; the editable setting planted at `MonitoringSettings`. |
| Every read and write has an access-control case | Read: WH18, WH20. Create: the level (Editor) and the right through the route. Audience: WH17 (fixed), WH19 (another's). |
| A refused read is the 404 page byte for byte | WH19 compares with `/nothing-is-served-here`; WH20 is the right's refusal. |
| A hidden item and a missing item answer alike | Another's hotlist is the route's missing one, and the page's unknown path (WH19). |
| Citations moved | `app.py`: list :7411 → **:7443**; create :7378 → **:7410**; audience :7458 → **:7490**; the fixed refusal :7441-7454 → **:7470-7487**. `watch_routes.py:44-56` `CreateHotlistRequest` is unchanged; `HotlistList` :58-61 is unchanged. |
| New folder-walking test | None new. The WH check's scan row is proposed again (`scan_rows/RM3b.tsv`). |
| Fixed port | None. |
| Scenario placement | WH12–WH23 are inside WH, which stays directly after the cross-cutting assertions. |

## Gaps in a test (listed, not built)

- No census of `Hotlist` or `HotlistList`. Only the fields drawn are read, strictly.
- The 30 February golden (`shapes`) records the route's own refusal of a date the page never sends; the page's own check is tested by
  WH15.
- "In the future" is checked against the server's clock (`new Date()`), not the goldens' fixed one. WH15's past date is 2020, far enough
  that this cannot flake.

## What was not done

Adding or removing a hotlist's identifiers, or ending one (Q1 (a): no route). Nothing in `apps/workspace`.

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

**Its own checks, after this part's fixes:** `hotlists.test.ts` 12/12 after the fix.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 1, fixed:**
  - A review date with month 13, day 32 or day 00 made `toISOString()` throw, and the person met the service's 500
    (`watches.ts:149`).
  - It is now the error summary.
  - Red first in WH15 (it had answered 500).
- **Kind 1, open:** wrong words in three places.
  - Where the deployment fixes the audience, `done=hotlist` still says "Its alerts reach whom you chose."
  - A create refused as `hotlist_audience_fixed` says "…so it was not changed."
  - An identifier over 200 characters says "Enter the identifier".
- **Kind 2: none.** Another person's hotlist, posted by hand, is refused as missing (WH19).
- **Kind 3:**
  - The hotlist stand-in does not run `canonical_identifier`, and applies no reach.
  - WH20 checks the status alone, not the unknown path's page byte for byte.
  - WHK2 does not walk the audience change by keyboard.
- **Words:** the numbers are in the drama range, and the address is on a reserved domain: synthetic.
