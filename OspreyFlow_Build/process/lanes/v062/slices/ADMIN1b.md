# Slice ADMIN1b · AD3 · ADMIN1's merge turned 12 CI tests red: bring them green (the conductor, 1 December 2026)

**Why.** ADMIN1 (`3c046958`, the appearance settings and their backup) landed with its Mac proof green, but these files are
**server-only on the Mac** (they call the docker CLI; `tests/local_docker_guard.py` skips them while local stacks are off), and its
early warning on the server gave no verdict (the shield). CI #490 on `3c046958` then failed 12 (green on `88b303cd`, CI #489):

- `tests/cloud_platform_backup/test_backups_chart.py`, 3: the claims list now ends `…,shared-appearance-settings` where the tests
  expect it to end at `…shared-ingest` / `…-map-settings` (the standard shapes' claims run and restore; the claims run beside the
  shared pods).
- `tests/cp_policy_check/test_cp_egress_order.py::test_the_claims_backup_reads_the_shared_claim_s_parts_read_only[development|production|poc]`, 3:
  the claims backup now also mounts `/claims/shared-appearance-settings` (`('appearance-settings', True)`).
- `tests/harness/test_backup_whole_deployment.py`, 2 (`test_the_set_names_the_recipes_item`,
  `test_a_backup_set_holds_the_weights_file_and_its_checksum`): `harness.backup.BackupFailed: appearance: docker compose … exec …
  service "api" is not running`: the new appearance step reaches the real docker CLI where the test's fake deployment has no api.
- `tests/test_upgrade_stamp.py`, 4 (`test_start_build_passes_the_stamp`, `test_apply_passes_the_stamp_when_it_builds`,
  `test_the_local_release_passes_the_stamp`, and one more): a recorded `docker compose`/`docker buildx build` command lacks the
  upgrade stamp. On the owner's server these four did not fail (8 failed there, 1 December 00:3x); they fail on CI. Read CI's log.

CI's log: `/private/tmp/claude-502/-Users-ayankar-Documents-MyProjects-IntelAnalysis-and-NetworkDiscovery-Platform-ospreyflow/829cb021-1d85-404f-8889-89c951f32903/scratchpad/job_142238802211.log` (if gone: GitHub job 142238802211).

## The change

1. **Decide each red's side honestly:** where the appearance-settings claim belongs in the backup (it does: ADMIN1's acceptance
   says the appearance files come back whole), update the test's expectation and say so; where the code reaches a real docker
   CLI that a test's fake should answer, fix the code's seam or the fake (the fake must refuse what the real one refuses: rule 15).
   **Never** remove the appearance backup to make a test pass.
2. **Run the acceptance on the server** (it is the row's acceptance command: `stack_lease.sh offline slice-ADMIN1b -- …`): red
   first at this branch's start, then green. On the Mac the same files skip; a skip is not a pass.
3. For `test_upgrade_stamp.py`, which passed on the server: find why it fails on CI (its runner has docker; the stamp check reads
   the recorded commands) and fix that, with CI's log as the evidence.

Formatter first, then the checks. **Stop only for** something that stops 0.7.0 installing or starting.

## The light verifier seat

**One question: does this unit break anything?** Report what would stop a merge, and list the rest for the backlog in one block.
