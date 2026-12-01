# Slice SEED1 · PL14 · apply's seed names its case's dataset; cross-spawn to 7.1.0 (the owner, 1 December 2026)

**Why.** exit-tests #5 (1 December 2026, main `e5d5be1a`): `deployment-exit-tests` and `over-the-wire-exit-test` both failed at
apply's seed stage: `could not create an investigation to seed into: {"error":"dataset_refused"}`. `OspreyFlow_Core/harness/apply.py`'s
`create_investigation` (about lines 536-621) POSTs `/v1/investigations` with no body but `domains`; since ADR-099 Amendment 12
(6 November 2026) the Conduit refuses a case that does not read exactly one dataset, named (`dataset_ids`, one id) or new
(`new_dataset_name`) (`services/api/app.py` about 4426-4438). So `harness.apply --seed` seeds nothing, and gate (b)'s deployment
exit tests cannot run. **It holds 0.7.0** (the owner).

## The change, and nothing else

1. **The acceptance first, red:** `OspreyFlow_Build/tests/harness/test_seed_case_names_a_dataset.py`. It calls the real
   `create_investigation` against a local HTTP stand-in for the token endpoint and the Conduit that **refuses as the real Conduit
   does** (rule 15): `422 {"error":"dataset_refused"}` unless the body names exactly one of `dataset_ids` (one id) and a non-empty
   `new_dataset_name`, and a `domains` list is kept as sent. Red against today's code (no dataset in the body), then green. Also
   a case that the name it sends is a plain, stable name a person would recognise for the seeded data (say what you chose, e.g.
   the seeds' names), and that a second seed into the same unit with the same name is handled honestly: the Conduit refuses a
   new name the unit already has (case and spacing aside), so either name it uniquely or reuse the existing dataset by id;
   say which and why, and test it against the stand-in's refusal.
2. **`OspreyFlow_Core/harness/apply.py`'s `create_investigation`:** send the dataset, keeping `domains` as today.
3. **And the CVE that stops every proof** (GRAPH3's proof, 1 December 2026 about 09:00 UTC: `make trivy` red on the merge result, and
   main has it too): `OspreyFlow_Core/package-lock.json` pins `cross-spawn` 7.0.6 (pulled in only by `eslint` 9.39.5, a development
   tool), CVE-2026-137199 CRITICAL, fixed in 7.1.0. Bring it to 7.1.0 in the lock by the smallest honest change (eslint's range
   already allows it: `npm update cross-spawn` or the equivalent, no new `overrides` unless the range refuses it), run `npm ci`,
   and show `make -C OspreyFlow_Build trivy` green on the result; say what else, if anything, the lock moved. **Security-worded,
   so it is fixed here, never accepted** (the owner's standing word).
4. Nothing else. The three other reds of exit-tests #5 are test faults and go to the owner as a diff; do not touch
   `test_phase8_exit_criterion_end_to_end.py`, `test_apply_env.py` or `test_sustained_load.py`.

Formatter first, then the checks. **Stop only for** something that stops 0.7.0 installing or starting.

## The light verifier seat

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
