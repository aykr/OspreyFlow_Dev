# Slice DUCK1 · PL13 · DuckDB's spatial extension over HTTPS, never plain HTTP (the owner, 1 December 2026)

**Why.** The rehearsal found that `OspreyFlow_Core/services/api/Dockerfile` line 122,
`duckdb.connect().install_extension('spatial')`, fetches from DuckDB's default repository over plain HTTP
(`http://extensions.duckdb.org`), so the API image cannot be built where outbound port 80 is closed: the owner's server, and
perhaps a client's network. **It holds 0.7.0**: it stops 0.7.0 building from source behind such a firewall.

## The change, and nothing else

1. **The acceptance first, red:** `OspreyFlow_Build/tests/test_duckdb_extension_source_is_https.py`, pure (no network, no docker).
   It reads `services/api/Dockerfile` and `packages/adapters/analytics_duckdb/schema.py` and fails if any extension install
   names an `http://` source **or relies on DuckDB's default repository** (an `install_extension(...)` / `INSTALL` with no
   explicit `https://` repository: the default is plain HTTP). Plant the violation in the shape the code really has (rule 15:
   today's `install_extension('spatial')` with no repository must be red; an explicit `http://extensions.duckdb.org` must be
   red; the fixed `https://` form green). Show it red against today's tree, then green.
2. **`services/api/Dockerfile`:** install `spatial` from `https://extensions.duckdb.org` (DuckDB's `repository=` argument to
   `install_extension`, or `SET custom_extension_repository`, whichever is the smallest honest change in the pinned duckdb
   version: check the version in the lock file and say which you used and why). The extension still lands in the image's cache
   under `$HOME/.duckdb`, as the comment above it says.
3. **`packages/adapters/analytics_duckdb/schema.py`'s `load_spatial_extension`:** it calls `install_extension("spatial")` before
   `load_extension`. At run time it must **never** reach the network over plain HTTP: either it only loads the copy already in
   the image (no install at run time), or, if an install there is still needed (e.g. the tests' own connections outside the
   image), it uses the same `https://` source. Say which, and keep the existing analytics tests green.
4. Nothing else changes. Do not touch other Dockerfiles unless they also install a DuckDB extension (search, and say).

Run the formatter first, then the checks. **Stop only for** something that stops 0.7.0 installing or starting.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
