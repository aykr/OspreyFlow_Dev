# GG5d: away report (29 November 2026)

**State: stopped before building. The parts it needs are missing.** Nothing was built; this branch holds this report only.
This session was resumed after a restart (see `GG5b1_AWAY_REPORT.md`). GG5d had not been started before the restart.

## Why it stopped

Its `slices.tsv` row gives `after` = `GG5b2,GG5c`. The brief says "It needs GG5b built", and the boundary filter and the
gazetteers are added to the case-map page that GG5b2 builds.

- **GG5b2** is not built. It is stopped, because GG2b and GG2d are not merged.
- **GG5c** is not built. It is stopped, because it needs GG5b2 and GG2b.

Neither is on `origin/main` (`cb78fbec1`).

## What was built, red and green, review, gaps in a test

None.

## What was not done

All of GG5d.

## Questions

None of the owner's kind.

## Diffs for the owner

None.
