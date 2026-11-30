# Slice FLOOR1 · PL14 · The local-lite memory floor is 16 GB, as the spec says it (the owner, 30 November 2026)

**Why.** exit-tests run #3 measured GitHub's 16 GB runner: "the container runtime has 15.6GiB of memory configured and the local-lite
profile's floor is 16.0GiB". An ordinary 16 GB machine reports the same, so 0.7.0 refuses the full install on the minimum its own
documents name. `05_DEPLOYMENT.md` says it in words: local-lite is "One laptop, 16 GB" (line 17), and "If Preflight finds less
than 16 GB it offers a reduced variant" (line 866); ADR-049 Amendment 5 calls a 16 GB laptop "the exact clean-laptop case the
milestone is defined by". The code reads it as 16 GiB (`16 * 1024**3`). **This holds the release: it stops 0.7.0 installing.**

## The change, and nothing else

1. **The acceptance first, red:** `OspreyFlow_Build/tests/harness/test_memory_floor_is_16_gb.py`. It holds:
   - `LOCAL_LITE_FLOOR_BYTES == 16 * 10**9` and `PROFILE_FLOORS["local-lite"] == 16 * 10**9`;
   - a runtime reporting 15.6 GiB (`int(15.6 * 1024**3)`) passes the local-lite memory check, and one reporting 14.0 GiB fails it;
   - the refusal names the floor as "16 GB" (not "14.9GiB");
   - ArcadeDB's maximum heap for local-lite is still **8 GiB** (whatever the floor's arithmetic gives);
   - `PROFILE_FLOORS["cluster"]` and `PROFILE_FLOORS["cloud-platform"]` are still `16 * 1024**3`.
2. **`OspreyFlow_Core/harness/profiles.py`:** `LOCAL_LITE_FLOOR_BYTES = 16 * 10**9`, with a comment saying why (decimal GB, as the
   spec says it; run #3's measurement). **ArcadeDB's heap stays 8 GiB:** it is derived from the floor today
   (`int(LOCAL_LITE_FLOOR_BYTES * ARCADEDB_HEAP_FRACTION_OF_FLOOR / 1024**3)`, which would give 7); keep it at 8 by the smallest
   honest change, and say how. `cluster` and `cloud-platform` keep `16 * 1024**3`.
3. **`OspreyFlow_Core/harness/preflight/memory.py`:** the refusal and the passing detail name the floor as "16 GB" (the runtime's own
   figure may stay in GiB, as measured).
4. **Tests that pin the old number:** `tests/harness/test_profiles.py:96` (the local-lite floor) and `tests/harness/test_preflight.py:111`
   ("16.0GiB" in the refusal) follow the change.
5. **Words:** `OspreyFlow_Build/spec/05_DEPLOYMENT.md` lines 943 to 944 ("Servers start at 32 GB: a nominal 16 GB machine shows its
   system less than Preflight's 16 GiB floor") are corrected: the cloud servers' floor is still 16 GiB, the local-lite floor is
   16 GB. `OspreyFlow_Core/DEMO_GUIDE.md`'s "Minimum: 16GiB system RAM" says 16 GB. Comments that name the old figure
   (`test_harness_image.py`, `test_six_screen_live_exit.py`, `preflight/__main__.py`, the AWS `main.tf`, `console_fixed_host.py`)
   are corrected only where they state the local-lite floor.
6. **Not yours:** the ADR-049 amendment is the owner's diff. Do not edit `spec/06_DECISIONS.md` or `ADR_RESERVATIONS.md`.

Run the formatter first, then the checks. **Stop only for** something that stops 0.7.0 installing or starting.

## The light verifier seat (the owner, 29 November 2026)

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
