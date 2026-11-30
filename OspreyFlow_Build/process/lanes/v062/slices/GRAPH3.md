# Slice GRAPH3 · GG2 · The graph's remaining units as one server-assembled unit, GRAPH3 on bundle/graph (EXT1 with the map MAP1 and its three findings fixed, ASK2, base-MAP1, the boards BRD1 and the node pictures PIC1) (the owner's word, 30 November 2026)

A server session assembled `bundle/graph` on origin/main and tested it whole. Its report, `process/lanes/v062/away/GRAPH_BUNDLE_REPORT.md` on that
branch, reads READY. **Read it whole.**

## Round 1 is the minimum (the owner, 30 November 2026)

**Merge `server-backup/bundle/graph` into your branch, then main, and run the row's checks. Fix only what stops them. Nothing else.**
Where main has moved, keep both sides (list and table rows, main's first).

- **Run the formatter first, before any finish check** (the owner, 30 November 2026): from `OspreyFlow_Core`, `ruff format .` and
  `ruff check --fix .` through the row's own environment, and commit what they change as its own commit. Then the checks.
- **The page tests run one file at a time on macOS** (`maxWorkers: 1` in `apps/pages/vitest.config.ts`, RULES1's `f46be473`, on
  main since 12:25): main brings it; keep it.
- **`process/lanes/v062/scan_rows/` is a protected path.** Your branch must hold no file there that main does not hold byte for
  byte: remove any the bundle brought (`git rm`). A pure walker the bundle adds needs a row; say which, and the conductor writes it
  on main as `scan_rows/GRAPH3.tsv`.
- **`tests/test_core_stands_alone.py`** refuses a committed Core file that names the Build folder.

Every open finding and question goes to the 0.7.1 backlog, under the owner's rule of 29 November 19:20. Security and access findings
are also named in 0.7.0's release notes as known issues. **Stop only for** something that stops 0.7.0 installing, starting or
upgrading, or a page not doing its job.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.

## Round 2 (the owner, 30 November 2026): one round taking in everything

Round 1's work is committed (`adc5a18d`); its builder was stopped so ADMIN1 could have the slot. **This round merges main**, which then
holds ADMIN1, DOCS1 and the owner's five diffs, and resolves each clash as the rehearsal did: the "Clashes" section of
`process/lanes/v062/away/REHEARSAL_REPORT.md` on `server-backup/rehearse/070`, "bundle/graph" (46 files; file, side taken, why).
Run the formatter first, then the checks.
