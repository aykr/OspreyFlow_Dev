State: RUNNING

# The RULES bundle (bundle/rules), 30 November 2026

A bundling session on the server, on the owner's word of 30 November 2026. Branch `bundle/rules`, cut from origin/main `dfd946fe4`.

## Progress

1. `catchup/reports-rv` (REP1, 16 parts) merged cleanly. Tests to follow.
   REP1's own page tests 414/415 (the one red is main's traversal probe in `foundation.test.ts`); `tests/glass_trees` and
   `test_pages_setting.py` 2,785 passed; goldens check clean.
2. Fix (REP1, `d0b780259`): four Core files named the Build folder (`alert-queue.test.ts`, `alert.test.ts`, `goldenConduit.ts`,
   `scripts/page_goldens.py`). The comments now say "the build record's"; the goldens script takes its registry from
   `PYTHONPATH` (as every documented command already sets it) and says so if it is missing.
3. `away/RM2b1` (RM2a1, RM2a2, RM6, RM2b1). Conflicts in the count pins (57 + RM2a1's `alert-rules` = 58) and the goldens
   registry; both sides kept. Carried from `catchup/rules`: `9e00ab54b` (RM2a2), `73d221a5b` (RM2b1), and the RM6 and RM2b1
   hunks of `22981f302`.
   - Red: every rules page test (`PageRegistrationError`: `alert-detail` twice). The merge had listed the alert's page twice in
     `pageList.ts` and `/alerts` twice in `routes.yaml`. Fixed in `2b0c2e96b`.
   - After: the rules page tests 93/94 (the probe again), keyboard and scripts-off 19/19, glass_trees 2,854 passed.
