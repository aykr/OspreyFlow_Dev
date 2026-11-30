State: READY at 572c72372, level with origin/main 06ed4e316

# The RULES bundle (`bundle/rules`), 30 November 2026

This was a bundling session on the server, on the owner's word of 30 November 2026. It worked alone, on branch `bundle/rules`, cut
from origin/main `dfd946fe4`.
- It made no push, no rebase and no change to main.
- It started no container, and changed no catchup or away branch.
- Every test ran through `~/osprey-d246/d246_ns.sh` at nice 19.

**RM2b2, RM2b3 and RM2b4 are left out cleanly.** No kept tip holds any of them: `git merge-base --is-ancestor away/RM2b2|3|4 HEAD`
is false for all three. `ruleLive.ts` and the rest of their code are absent. The three review fixes that touch them only are not
carried: `e8e9011e4` and `f9db8a37d` (RM2b4), and `fafcf1cb3` (RM2b3). The RM2b3 hunk of `22981f302` is left out too.

## The units and parts, in order

1. **REP1**, `catchup/reports-rv` (16 parts: GR3b1, GR3b2, GR3c, RM1b, RM1c, RM1d1, RM1d2, RM1e, GR3d, GR6b, GR4b, GR5a1, GR5a2,
   GR5a3, GR5b, GR6a1). It merged cleanly.
2. **RUL1, up to RM2b1**: `away/RM2b1`, which holds RM2a1, RM2a2, RM6 and RM2b1.
3. **RUL2**, merged in this order:
   - `away/RM3b` (RM3a, RM3b);
   - `away/RM4b2` (RM4a, RM4b1, RM4b2);
   - `away/RM1f`;
   - `away/GR4d2` (GR4d1, GR4d2);
   - `away/GR6a2`.

**Fixes the RUL review made, carried over** (each a `cherry-pick -x`, or a named part of one):
- RM2a2: `9e00ab54b`.
- RM2b1: `73d221a5b`.
- RM3b: `fba8b0105`.
- RM4b1: `a86698c5a`.
- RM1f: `30ce85e11`.
- GR4d2: `3aebf6d97`.
- GR6a2: `666f40d12`.
- `22981f302`, in parts, each with its own unit:
  - RM6 and RM2b1 (`heldRows.ts`, and `problemWords` in `ruleDraft.ts`);
  - RM3a (`watches.ts`);
  - RM4b1 (`strength.ts`).

The review's catch-up sections in the thirteen kept parts' away reports, and `RUL_UNIT_REPORT.md`, are carried as records.

**Conflicts** were all in append lists and count pins, and both sides were kept, main's first.
- The function count is now **61**: 57 after REP1, plus `alert-rules` (RM2a1), `alert-watches` (RM3a), `connection-strength`
  (RM4a) and `reports-trends` (GR4d1).
- The parity test's routed rows follow FUNCTIONS.yaml's order:
  `reports-figures, reports-trends-shown-together, reports-trends, reports-packs, reports-published, reports-data-feeds,
  alerts-rules-watches, alert-watches, connection-strength, help`.
- `alert-rules` stays unrouted, since RM2b4 closed it.

## Each red and its fix

| Unit | Red | Fix |
| --- | --- | --- |
| REP1 | `test_nothing_committed_in_core_names_the_build_folder`: `alert-queue.test.ts`, `alert.test.ts`, `goldenConduit.ts` and `scripts/page_goldens.py` named the Build folder | `d0b780259`. The comments now say "the build record's". The goldens script reads its registry from `PYTHONPATH`, which every documented command already sets, and says so when it is missing. |
| RUL1 | every rules page test: `PageRegistrationError`, `alert-detail` used twice | `2b0c2e96b`. The merge had listed the alert page twice in `pageList.ts`, and `/alerts` twice in `routes.yaml`; each is now listed once. |
| RM3b | ten watches and hotlists goldens cases | `4e86e0f9b`. Their route modules were imported but left out of `ROUTES`; they are now listed. |
| RM1f | five cases of REP1's `test_the_queue_stand_in_refuses_a_filter_it_does_not_model` | `c242f2962`. That guard asserted the stand-in refuses `show` and `older_than_days`. RM1f now models both and shows them red in `test_the_queue_filters_mean_what_the_real_query_means`, so the guard is retired. |
| GR3d (REP1) | `product-tree-link-check`: spec/08 AM20 cited `OspreyFlow_Build/spec/06_DECISIONS.md` | `83cc87a41`. It now cites `spec/06_DECISIONS.md`. |

## The gate, on the final tree

| Run | Result |
| --- | --- |
| `make -k ci` | Green, except the skipped targets below. `harness-a11y` refused to start in a linked worktree without `OSPREY_PORTS_SLOT`; run again with `OSPREY_PORTS_SLOT=7` (d246's own loopback), it passed 34/34. `product-tree-link-check`: 0 new after the fix. |
| `make test` | 21,460 passed, 624 skipped. The JS suites passed 4,062, 51 and 551. The only reds are server-only (below), and the product-tree-link test, which is fixed and now passes 8/8. |
| The page service's vitest, whole suite | 1,893 of 1,895. The two reds are main's traversal probes (`foundation.test.ts`, `assetsTraversal.test.ts`), which REP1 recorded red on main. No file of this bundle touches them. |
| `npm run test:keyboard:govuk` | 219/219 |
| `npx eslint apps/pages` | exit 0 |
| `scripts.page_goldens --check` | every route as it answers now |
| Each unit's own acceptance tests after its merge | green, but for the same probe |

**Skipped (this server cannot run them):**
- trivy (`trivy`, and the nine `trivy-image-*` targets);
- the container targets `opentofu-check`, `chart-check` and `cp-policy-check`, which use `docker run` and `helm template`, both refused under D246;
- `client-name-check`;
- the Docker tests: `test_page_addresses_caddy.py` (40 errors, the real Caddy) and
  `test_gateway_token_reader_role.py::test_the_verifier_command_runs_in_the_pinned_image`;
- `test_stack_lease.py::test_a_local_stack_never_reaches_the_server`: d246 points `DOCKER_HOST` at its refusing socket, so the
  stack is not "local", and neither file differs from main;
- the darwin-only snapshots;
- the timing budgets.

## Kept level with main

**30 November, origin/main `06ed4e316`** (GRAPH2, and the owner's process notes), merged as `037d116ce`.
- One conflict: `server/types/glassShared.d.ts`, an append list. Both sides kept, main's first.
- Main added no FUNCTIONS.yaml row, so the count stays 61. No page, route or function is listed twice, and no conflict marker is left.
- The units' acceptance tests, with GRAPH2's `timeline`, `view-over-cap` and `test_page_registry_owners.py`: vitest 162/163 (the
  traversal probe), keyboard 25/25, pytest 783 passed, the goldens check clean.
- `make -k ci` (`OSPREY_PORTS_SLOT=7`): green but for the skipped trivy and container targets; `harness-a11y` 34/34.
- `make test`: 21,516 passed, 624 skipped; the reds are the server-only three listed above (the real Caddy's 40 errors, the pinned
  image, the stack lease). The JS suites passed 4,059, 51 and 562.
- The page service's whole vitest: 1,972 of 1,977. Two are main's traversal probes. Three (`boards-write` BD26, `search` SP15 and
  SP17) failed only under the full parallel run, SP15 and SP17 at the 5 s default; run alone, both files pass 43/43. No file of the
  bundle touches them.
- `npm run --workspace apps/pages test:keyboard:govuk`: 236/236. eslint exit 0.

## Backlog lines

**Carried from the RUL review, for the kept parts.** The owner's rule makes each a backlog line; the RUL unit report has the detail.
- **RUL-Q2 (GR6a2, access).** A pack alert item stores an end the alert does not name under its raw node id
  (`packs.py:468-476`). So Packs, Published and the export can show a reader the id of a node they may not read. The fault is the
  Conduit's code, and GR6a2 puts it in print.
- **RUL-Q12 (RM4a):** saving the connection strength form switches the earlier switched-off influencers back on. Also, link types
  are drawn as stored.
- **RM6:**
  - any 409 is said as "a composite case";
  - the message after a decision is rebuilt from the address.
- **RM3a:**
  - a duplicate watch gives the Conduit's 500 (RUL-Q11);
  - any string 403 is called an Editor's refusal.
- **RM3b:** wrong words in three places: a fixed audience, a fixed-audience create, and an identifier over 200 characters.
- **RM2a2:**
  - Changes is reached only from a rule's page;
  - the download's file name is a copy;
  - `hasFiles` copies the route's checks.
- **RM2b1:** a known `done` word prints its message on any rule.
- **RM4b1:** the shipped default composition and rarity measure are not drawn.
- **RM1f:**
  - a day count out of range is blanked;
  - a template comment is stale;
  - B12 and B20 are still on the routed queue row (RUL-Q1).
- **GR4d2:**
  - no enumeration select;
  - filters past the ninth are dropped silently;
  - a bad interval gets the measure's message.
- **GR6a2:**
  - any string 403 is called the level's refusal;
  - print page breaks;
  - the header prints above the marking;
  - the 400 redraw draws blocked labels from the body.
- **RUL-Q3:** dataset ids are drawn as text.
- **The RUL review's test gaps:**
  - stand-ins without reach (rule 15);
  - plants that cannot fail;
  - rule 13's actions without a keyboard case;
  - the missing goldens, as listed in RUL's report.

**Carried from REP1:**
- GR5a2's trend titles carry no marking (REP1 §6).
- One rule for the golden Conduit's answer order.
- The count pins.
- Two registries.
- Stale docstrings.
- The traversal probes, red on main.
- The time limits of CS61, GV3 and GV19.

**New in this bundle:**
- **The count pins and the goldens registry again.** Every tip edited the same seven pins and `page_goldens/__init__.py`.
  Two of this bundle's reds (RM3b's registry, RUL1's double listing) were merge slips that a registry read from the folder and a
  pin read from FUNCTIONS.yaml would have prevented.
- **`harness-a11y` in a worktree.** It needs `OSPREY_PORTS_SLOT`, which `make ci` does not set on this server. The merge line on the
  Mac sets it, so this is a note for the server's d246 runs, not a product fault.
- **The goldens script now needs `PYTHONPATH`** set to the build record's folder (`PYTHONPATH=../OspreyFlow_Build`, from Core), as
  RUL's and REP1's documented commands already did. Running it bare now gives a usage error, where before it found the folder by
  itself.

## Acceptance tests suggested for the conductor's row

From `OspreyFlow_Core`; none of these files names the Build folder. The Build-side scenario, goldens and parity tests run inside
`make test`.

```
npx vitest run --root apps/pages test/govuk/alert-close.test.ts test/govuk/alert-monitoring.test.ts test/govuk/alert-queue.test.ts \
  test/govuk/alert-queue-filters.test.ts test/govuk/alert-suppress.test.ts test/govuk/alert-work.test.ts test/govuk/alert.test.ts \
  test/govuk/data-feeds.test.ts test/govuk/packs-add.test.ts test/govuk/packs-items.test.ts test/govuk/packs-publish.test.ts \
  test/govuk/packs.test.ts test/govuk/pack-trends-order.test.ts test/govuk/pack-trends.test.ts test/govuk/published.test.ts \
  test/govuk/published-export.test.ts test/govuk/reports-figures-filter.test.ts test/govuk/reports-figures-more.test.ts \
  test/govuk/rules.test.ts test/govuk/rule.test.ts test/govuk/held-rows.test.ts test/govuk/rule-draft.test.ts \
  test/govuk/watches.test.ts test/govuk/hotlists.test.ts test/govuk/connection-strength.test.ts \
  test/govuk/connection-strength-set.test.ts test/govuk/connection-strength-form.test.ts test/govuk/trends.test.ts \
  test/govuk/trends-build.test.ts
npx playwright test --config apps/pages/test/govuk/playwright.config.ts keyboard/alert-monitoring.spec.ts keyboard/alert-queue.spec.ts \
  keyboard/alert.spec.ts keyboard/connection-strength.spec.ts keyboard/data-feeds.spec.ts keyboard/pack-trends.spec.ts \
  keyboard/packs.spec.ts keyboard/published.spec.ts keyboard/rules.spec.ts keyboard/trends.spec.ts keyboard/watches.spec.ts \
  scripts-off/connection-strength.spec.ts scripts-off/data-feeds.spec.ts scripts-off/pack-trends.spec.ts scripts-off/packs.spec.ts \
  scripts-off/published.spec.ts scripts-off/rules.spec.ts scripts-off/watches.spec.ts
```

`test/server/foundation.test.ts` is left out of the row: its traversal probe is red on main.
