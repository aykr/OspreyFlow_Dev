# Catch-up and self-review, the Studio parts (29 November 2026)

A catch-up session on the server's build account, on the owner's word of 29 November 2026. It worked alone in `~/away-cu-studio`.
Nothing was pushed, nothing was merged into main, and no history was rewritten. Every test and check ran through `d246_ns.sh`
at nice 19. Each part's own report ends with a "Catch-up, 29 November 2026" section, which has the commands, the counts and
each finding.

**All ten parts are now level with main at `ac0fb1d5e`** (`origin/main` when the session fetched). Each branch also holds the
part it was cut from, with that part's catch-up in it. No merge had a conflict. The branches for IS2d (`~/away-studio`) and
IS5e1 (`~/away-studio2`) were checked out in finished sessions' worktrees. Both worktrees were clean and had no session in
them, so each was freed with `git switch --detach`. No part was left out.

| Part | Branch tip | Level with | Findings fixed | Open |
| --- | --- | --- | --- | --- |
| F1 | `51ebbbad1` | `ac0fb1d5e` (direct) | 1 nit: `placesOf`'s comment was on the wrong declaration | none |
| GS0 | `9f1f6a4c5` | `ac0fb1d5e` via F1 | none | SF7's GOV.UK case used a test-only page; GS3 closes it |
| GS3 | `6415a9cfb` | `ac0fb1d5e` via GS0 | 1: brief case 8 had no test (another person's dataset vs a missing one, byte for byte); added, shown red | none |
| GS2 | `f93c7ad71` | `ac0fb1d5e` via GS3 | none | the conductor's: is a closed row "built" or "planned" with a route? |
| GS1 | `60fa03134` | `ac0fb1d5e` via GS2 | 2: rule 13, the keyboard walk never pressed *Open a draft* (added, shown red); then my own break of a pin (`test_model_step_scenario.py`) from that fix, fixed and shown red | none |
| IS2d | `4e8001fcf` | `ac0fb1d5e` via GS1 | none in IS2d's own work | the conductor's: MP15's "seven React cases": five walked, and the other two have no server-page equivalent |
| IS5b1 | `e9c6f7db0` | `ac0fb1d5e` via IS2d | none | the conductor's (the report's own): the B ids on the row, and the brief's refusal order (the fake follows the real route) |
| IS5b2 | `6215fa59b` | `ac0fb1d5e` via IS5b1 | 1: SN18's Resume gate had no test; added, shown red | the conductor's (the report's own): the refresh rights, and IS5b3's marking note |
| CK1 | `8b0c94109` | `ac0fb1d5e` via IS2d | none | for the morning (the report's own): CH3 and CH6 follow React, not the brief |
| IS5e1 | `7856c5815` | `ac0fb1d5e` via CK1 | none | for the morning (the report's own): the Deploy and Run bodies follow React, not the brief's `{}` |

## For the owner (a convention across the GOV.UK tree; not decided here)

**How a refused read answers differs between the Studio's GOV.UK pages and the tree's other GOV.UK pages.**

- **The Studio's pages** (the frame, Releases, the dataset map, Model, proposals, Sources, load rules, Publish) answer a refused
  read with the frame and one refusal sentence (`refusalWords`). Their status is 200, 403 or 404. This is what their briefs
  prescribe, and it is what the Default tree's Studio does (SF11).
- **The other GOV.UK pages** (for example `server/cases.ts`'s `notFound`) answer with the service's 404 page.

Within each Studio page, "not yours" and "does not exist" give the same page byte for byte (but for the nonce and token), and
a test holds this for every part. So nothing tells a person whether a thing exists. The open point is only that the two
conventions differ, and so does the status code (a Studio refusal for no right is 403).

Making the Studio follow the 404 page would change what a person sees on every Studio page. It would also undo what eight
briefs and the Default tree's Scenario S say. That is a ruling for the owner, not a fix for this session.

## Noted, not a part's defect

- **Load failures.** Main's own `case-views.test.ts` CS61 failed in five of the ten full `npm test --workspace apps/pages`
  runs, while other sessions were loading the machine. It passed every time it was run alone. BD26 and BD31
  (`boards-write.test.ts`), AP4 (`admin-people.test.ts`), DR11 (`document.test.ts`) and one `renewal.test.ts` case each
  failed once in the same way, and each passed alone. None of these files belongs to a Studio part.
- **No change was needed to the files this session may not edit**, so there is no diff file for the owner. Those files are
  the Makefile, `ci.yml`, `06_DECISIONS.md` and `ADR_RESERVATIONS.md`.
- **The five Makefile checks passed on every part**: `citation-check`, `ui-words-check`, `design-check`,
  `route-coverage-check` and `test-file-coverage-check`.
- **No part showed** a new folder walk needing a `scan_map.tsv` row, a fixed port, a scenario section out of its index's
  place, or "recipe" on screen (the ruling: the on-screen word is "Pipeline").
