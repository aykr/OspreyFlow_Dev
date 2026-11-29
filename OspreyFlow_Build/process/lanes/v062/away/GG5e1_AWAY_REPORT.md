# GG5e1: away report (29 November 2026)

**State: stopped before building. The parts it needs are missing, and its row also waits for the owner.** Nothing was
built; this branch holds this report only. This session was resumed after a restart (see `GG5b1_AWAY_REPORT.md`). GG5e1
had not been started before the restart.

## Why it stopped

1. Its `slices.tsv` row gives `after` = `GG5b2,GG5d`. **GG5b2** is not built: it is stopped, because GG2b and GG2d are
   not merged. **GG5d** is not built: it is stopped, because it needs GG5b2 and GG5c. Neither is on `origin/main`
   (`cb78fbec1`). The brief allows GG5e1 to build GG5d's keyboard route for placing a point itself, but not to do
   without GG5b. It needs "GG5b built" (the module and the map page), and GG5b2 is not.
2. **Separately, the row says "WAITS FOR THE OWNER: approval of its round-1 sites route diff".** `RULINGS.md` (27
   November, after 09:40, item 7) answers Q1 to Q3 (a). Q2 (a) itself says the
   `GET /v1/investigations/{id}/sites` route comes "as an amendment diff for the owner's approval". No later ruling there
   approves that diff. So even with its dependencies in place, the route would have been written as a diff for the
   owner, not applied. Q3 (a)'s site marking is SE9j's own Conduit part, and this part did not reach it.

## What was built, red and green, review, gaps in a test

None.

## What was not done

All of GG5e1.

## Questions

None new. The owner's approval of the round-1 sites route diff is already outstanding on the row.

## Diffs for the owner

None. The sites route diff was not drafted, because the part did not start.
