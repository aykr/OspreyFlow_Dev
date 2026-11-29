# GG5c: away report (29 November 2026)

**State: stopped before building. The parts it needs are missing.** Nothing was built; this branch holds this report only.
This session was resumed after a restart (see `GG5b1_AWAY_REPORT.md`). GG5c had not been started before the restart.

## Why it stopped

Its `slices.tsv` row gives `after` = `GG5b2,GG2b`. The brief says "It needs GG5b built (… and the case map of a saved
view's places)", and the heat layer and hotspot table are added to that case-map page.

- **GG5b2** is not built. It is stopped itself, because GG2b and GG2d are not merged (`GG5b2_AWAY_REPORT.md`).
- **GG2b** is on neither `origin/main` (`cb78fbec1`) nor this branch (checked with `git merge-base --is-ancestor`).

## What was built, red and green, review, gaps in a test

None.

## What was not done

All of GG5c, including the rule-3 conformance case its row says is written first. That case would not need the page,
but it was not built: the instructions are to stop the whole part, and one piece of it alone would be a part the brief
does not describe.

## Questions

None of the owner's kind.

## Diffs for the owner

None.
