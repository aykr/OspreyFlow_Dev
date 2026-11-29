# NY1: away report (29 November 2026, away build session)

This session restarted during GF2 (see GF2's report); NY1 was built after the restart. Branch `away/NY1`, cut from `away/HM1`. Built
to `drafts/admin-frame:…/admin_frame/NY1.md`. The brief's three questions were built as (a):

- one read per render, with no re-read;
- on Home only, not in the header;
- the row's route is HM1's P7 answer, `/`. SB1's `BORROWED_ROUTES` already names `needs-you` on `/`, as the owner did.

Nothing was pushed, merged into main or rebased. Logs: `~/osprey-d246/gframe/NY1-*.log`.

## What was built

- **`server/home.ts`**: one `GET /v1/me/needs-you` per render, as the person. The route names no right and sends the reader's
  own alone. It is read strictly as `NeedsYou`, and `needsYouView` makes the rows, in React's order and words (`NeedsYou.tsx`,
  `NEEDS_YOU_WORDS` from `glass-shared`):
  - each overdue promotion's own words;
  - each schedule notice's words;
  - "{n} more notices of your scheduled loads, not listed here" when `schedule_notices_total` exceeds the listed. **This is
    React's words, not the brief's "and {n} more".** It is never cut silently (rule 2);
  - each dataset with proposals to decide: "{n} proposed link types to decide in {dataset}".
- **Links:**
  - a promotion links to `/admin?section=operations` only once the tree lists `/admin`;
  - a proposal links to `/studio/model?dataset=<id>` only once it lists `/studio/model`.

  Neither is listed today, so both are words: a link to a path nothing serves is a dead link.
- **The other states:** nothing at all when every list is empty, as React hides it. When the read fails, or its body is not the
  route's, "What needs you could not be read." appears on its own and the rest of Home is drawn.
- **`tree-govuk/home.njk`**: a section "Needs your attention" under the cards, a plain list, no control.
- **The row.** `needs-you` names HO10 to HO16, borrows `/`, and leaves `KNOWN_WITHOUT_SCENARIO`.
  - The routed-rows pins (seven scenario tests, the alert-queue dict and `test_tree_parity.py`) gain it.
  - Help's plant expectation follows.
  - `test_govuk_admin_people_scenario.py` pinned `needs-you` as empty ("not as it was"). It now pins the row as NY1 left it,
    and its own plants still show it red: one gives the row a scenario of AP1, and one leaves `admin` in the known list,
    re-anchored on `panel-frames`.
- **Scenario HO**: HO10 to HO16, in place after HM1's rows. The scenario test reads `home-needs-you.test.ts` and checks the
  `needs-you` row.

## Red, then green

- **Red** (`NY1-red.log`): `home-needs-you.test.ts` against HM1's `home.ts` and `home.njk`, with only the new export stubbed so the
  file loads. HO10, HO12, HO14, HO15 and HO16 failed. HO11 (nothing drawn) and HO13 (no proposals) passed, as they hold of a page
  with no list.
- **Plants:**
  - HO10: the total equal to the listed, so the "more" row goes;
  - HO15: the tree serving neither page, so no link, and both, so both link.
- **Green:**
  - `home-needs-you.test.ts` and `home.test.ts`: 16 passed;
  - typecheck passes;
  - the scenario selection: 580 passed.

## The fuller run

`NY1-checks.log`:

- `npm test --workspace apps/pages`: 1330 passed, 2 failed. The two are the namespace's known traversal probes.
- `test:keyboard:govuk`: 54 passed.
- Lint, typecheck, `no_react_check`, every gate and ruff pass.
- pytest, the standing list plus the home, account, frame, status-bar, Studio frame, alert-queue and pages-setting files:
  1166 passed.
- The React workspace's unit run: 413 files and 4005 tests passed.

## Review against the brief (as the line's verifier would)

**Acceptance points:** brief cases 1 to 7 are HO10 to HO16.

**Access control:**
- HO12: one read, drawn whole, nothing added.
- HO13: no proposals unless sent.

**Clear on:**
- secrets: none;
- who made it: nothing. A promotion's sender is not shown: the route sends a promotion's words alone, as `PromotionOverdueNotice`
  says ("the alert without its recipients");
- ports: none fixed;
- folder walks: none new.

## Gaps in a test (listed, not worked)

- **No keyboard case for a needs-you link (rule 13).** Today no row links, as neither page is served. When AD3l or the Studio's
  Model twin lists its page, that part owns adding a keyboard case for the row's link.
- **Rows are words only.** React's tooltips (`promotionTip`, `noticeTip`) are not drawn.

## Not done

- No `slices.tsv` row.
- No `graphify update`.
- No Default twin.
- The header's *Needs you · n* is recorded for 0.7.5 (question 2).

## Questions

None.
