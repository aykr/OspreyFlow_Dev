# AD1c, round 12: the one allow-list line, and proof that only the init step holds the reader's password (the conductor, 29 November 2026)

The owner's ruling of 29 November, about 05:50 UTC (RULINGS.md, item 1, option (1)). The merge gate refused AD1c's tip at `cp-policy-check`: in all five rendered profiles, "whole-secret: Deployment/litellm/litellm-db: is given ospreyflow-secrets's OSPREY_LITELLM_TOKENS_READ_PASSWORD". **This round is the two rows below and nothing else.**

| # | Do | Done when |
| --- | --- | --- |
| 1 | **Allow the key for litellm.** In `OspreyFlow_Build/tools/cp_policy_check.py`'s `NAMED_SECRET_ALLOWED`, add `OSPREY_LITELLM_TOKENS_READ_PASSWORD` to litellm's set (about :293-294), beside `OSPREY_LITELLM_DB_PASSWORD`. Add a comment citing ADR-135 Amendment 15 d.4 (`spec/06_DECISIONS.md` about :41770-41773: the one-shot `litellm-db` step creates the role and computes its SCRAM verifier) and the owner's ruling of 29 November. Nothing else in the allow-list changes. | `make cp-policy-check` reports 0 violations in all five profiles. Its own tests (`tests/cp_policy_check/`) are green. |
| 2 | **Red first: only the `litellm-db` init step receives the password; the running gateway container does not.** The policy check judges by pod and cannot tell them apart. Write a test (for example in `tests/cp_policy_check/` or beside the render's tests) that reads each rendered profile's `Deployment/litellm` and asserts:<br>(a) `OSPREY_LITELLM_TOKENS_READ_PASSWORD` appears in the `env`/`envFrom` of the init container `litellm-db` only;<br>(b) the gateway container and any other container in the pod are never given it, by `secretKeyRef`, `envFrom` or a mounted secret.<br>Plant at the real shape (rule 15): add the key to the gateway container in the rendered manifest's source (`harness/render.py` or `harness/cluster.py`, where the containers are built) and show the test red, naming the container; then remove the plant. The compose path: say in your report how compose's one-shot and the gateway service receive it, and test the same rule there if the compose render gives the gateway the key. | The test is red under the plant and green without it, in every profile, and on the compose render if it applies. Give the commands and failing lines. Your frozen checks are green. |

**Not in scope:** any other secret, any other pod, ADR-135, the verifier's computation.

Then the verifier checks the round again, as usual. If it finds anything beyond these two rows, the slice goes to the owner. It is a security rule, so it is never accepted narrower.

## After the stop (the conductor, 29 November about 08:10)

Rows 1 and 2 are done (`32cf0d78`, `cd820609`). The red stop is the scans leg alone: `tests/glass_trees/test_route_pins.py` is on main (`22d967f`, `8fbbeb4`) and not on your branch, which is older than it.
- **After the owner's clear-stop line: take main in (`git merge main`), and only that.** Resolve any conflict in the two files you touched, keeping both sides.
- Then rerun your frozen checks and the scans.
- Change nothing else. Rows 1 and 2 stand as committed.

## Take main in again: CO3m's lock fix (the conductor, 29 November about 18:35; rule 5, no round spent)

CO3m merged (`7a256e32`). It rewrote `services/api/model_admin.py`'s models-file lock: no thread waits in `flock`, a 30-second limit, and the sweep skips a pass. Your branch conflicts with it in that file.
- **Merge main into your branch, and only that.** Keep both sides: CO3m's lock code as it is on main, and your clear-orphans and failed-Add code. Where your code takes the models-file lock, it uses CO3m's lock as main now has it.
- Change nothing else. Rerun your frozen checks, and CO3m's acceptance (`tests/services/api/test_model_admin_lock_cannot_hang.py`) on the merged tree.
