# MAP1 — unit report (catch-up review, 29 November 2026)

An away REVIEW session on the server, working alone, on the owner's word of 29 November 2026. Branch `catchup/map`, made from
`origin/main` at `7a256e323`; the tip `away/GG5e2` (`30ac24ddf`, carrying the graph spine GG2b to GG2g4) merged in as `82bef6591`.
Nothing pushed; `main` untouched.

**State: TESTS RUNNING — this draft is completed below once they finish.**

## The parts, in order

1. GG5b1 — the map module on the page service: ranged reads through the forwarder, the glyph route, the worker (`1d58e38d4`).
2. GG5b2 — a case's map on the page service (`aab88ffb4`).
3. GG5d — the place search and the gazetteers (GG5d1 built; GG5d2, the boundary, not built) (`56a1df520`).
4. GG5e1 — the site plans page: upload, four points, grid, plan over the map (`8a1643764`).
5. GG5e2 — the site plan turned and tilted (`30ac24ddf`).

Five parts: no split needed.

**GG5c is not in this unit** (it moves to the next release), but it sits in the chain between GG5b2 and GG5d, so its commits
come in with the tip. They are docs only: `GG5c_AWAY_REPORT.md`, `GG5c_HIDDEN_END_CASE.diff` and `GG5c_records/red-hidden-end.txt`.
No GG5c code ships in this unit, and its diff is not applied.
