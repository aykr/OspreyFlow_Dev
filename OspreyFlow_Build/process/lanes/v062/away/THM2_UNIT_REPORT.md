# THM2 unit report: the last Themes parts, AD4c and AD4e (catch-up review, 30 November 2026)

Branch `catchup/themes2`. Made from `origin/main`, and now **level with `origin/main` at `06ed4e316`** (the merge of GRAPH2). This was
an away review session on the server, working alone, on the owner's word of 30 November 2026. It ran under his rule of 29 November:
only something that stops the release installing, starting or upgrading, or stops a part doing its job, holds a part. Nothing was
pushed, rebased or merged to main. No container was started but the test wrapper's.

## The parts, in order

Two parts, so no split. Merge them as one unit, in this order:

| # | Part | Tip | What it is |
| --- | --- | --- | --- |
| 1 | AD4c | `a2a77e8a4` | The GOV.UK frame draws the appearance in force from `GET /v1/appearance` (the logo too). The sign-in half was split off as AD4c2. |
| 2 | AD4e | `199e80edc` | Admin › Themes, the wider list: header and footer links, the footer statement, the sign-in sentence and the three statement links. |

**The bases, both merged here:**
- `catchup/frame` (`f4c4df753`, FRM1, which holds GF1);
- `catchup/inspect` (`ef999f521`, INS1, which holds Admin and the earlier Themes parts AD4a1, AD4a2 and AD4b).

**How it was merged.** `away/AD4e` already held `catchup/frame` merged with a main only 14 commits behind, and its conflicts were settled
there. So it went first; merging the frame straight onto today's main would have redone 13 conflicts AD4c had already solved. Then
came `catchup/inspect`, then `away/AD4c` (its last four commits were not in AD4e: the report and MP20's plant, which AD4e had
cherry-picked), then `origin/main`. Each named tip is an ancestor of this branch (`git merge-base --is-ancestor`).

**In the inspect merge, both sides of each shared list were kept whole:**
- Admin's scenario ids: AP, AX, AR, DS, CX, OP and on, then TH, with AD4c's TH60.
- FUNCTIONS.yaml's routed rows: Admin's `/admin` (AD3g) beside the frame's rows, in every scenario test's route list.
- `spec/08`: inspect's Scenarios IN and TL; MO15 with main's 32 kB reader.
- `glassShared.d.ts`: every declaration once.
- The Conduit client: inspect's deadline path, which sends a file's bytes too.
- The Admin index's keyboard order: Datasets and Connections, with the frame's stops.

## AD4c2: not built

**AD4c2 was not built.** No branch, worktree or commit of it exists on this machine. Every mention of it is in AD4c's and AD4e's reports.

**What 0.7.0 lacks without it.** The sign-in page (the Keycloak theme) does not follow Admin › Themes:
- **The sign-in page keeps the deployment's own appearance.** It is rendered from `osprey.yaml`'s `appearance:` by
  `login_theme_options(config)` when the theme is built. Names, phase and banner saved in Admin › Themes appear on every GOV.UK page
  within 30 seconds, but never on the sign-in page (the brief's TH50 to TH53, now TH51 to TH54).
- **No logo on the sign-in page** (AD4c's question 2). `appearance_admin show --json` carries the logo's digest, never its bytes, so a
  Conduit change is needed first.
- **The sign-in sentence (AD4e's `sign_in_sentence`) is stored, checked and answered, but drawn nowhere** (TH62).

So for 0.7.0, a deployment that changes its names or banner in Admin › Themes shows the old ones on the one page before sign-in.
Nothing is widened. The page is simply not themed by Admin.

**AD4c's two findings, for whoever cuts AD4c2:**
- `login_theme_options` is given an `OspreyConfig` alone, so either its three callers pass the deployment folder or it gains a way to
  find it.
- The logo needs a new `appearance_admin` verb, or a read of the public route from inside the container.

## Acceptance commands (the union)

All are run from `OspreyFlow_Core`, through `REPO=<worktree> nice -n 19 bash ~/osprey-d246/d246_ns.sh`:

```
npm run typecheck
npm run lint
node scripts/no_react_check.mjs
npm run build --workspace apps/pages
TMPDIR=/tmp/plain npm test --workspace apps/pages        # frame-appearance, admin-themes, frame, frame-places, forward, buildLayout among them
npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts keyboard/admin-themes.spec.ts keyboard/admin-index.spec.ts
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q \
  ../OspreyFlow_Build/tests/glass_trees \
  ../OspreyFlow_Build/tests/harness/test_pages_setting.py ../OspreyFlow_Build/tests/harness/test_reference_render.py \
  ../OspreyFlow_Build/tests/harness/test_keycloak_theme_govuk.py \
  ../OspreyFlow_Build/tests/test_ui_words_check.py ../OspreyFlow_Build/tests/test_copy_says_no_client.py \
  ../OspreyFlow_Build/tests/test_doc_citations_check.py \
  ../OspreyFlow_Build/tests/cli/test_status_says_the_appearance_file_overrides.py \
  ../OspreyFlow_Build/tests/services/api/test_appearance_routes.py ../OspreyFlow_Build/tests/services/api/test_appearance_admin.py \
  ../OspreyFlow_Build/tests/services/api/test_appearance_wider_list.py \
  ../OspreyFlow_Build/tests/services/api/test_principal_free_routes.py ../OspreyFlow_Build/tests/services/api/test_place_routes.py
ARCADEDB_HTTP_PORT=9 POSTGRES_PORT=9 uv run --frozen ruff check .
```

**The results, on this branch:**
- typecheck, lint, `no_react_check`, the build and ruff: clean.
- The page suite: **2062 of 2063 passed**. The one, GW9 (`live-graph.test.ts`), failed once under load and passed alone (13 of 13).
- Playwright: 5 passed.
- pytest: **3600 passed, 24 skipped, 3 failed**. All three were fixed below and re-run green (188 passed).
- After the last `origin/main` merge (GRAPH2, 9 files on this side), the files it touched were re-run:
  - `case-views`, `document-add`, `registryCoverage`, `saved-view` and `view-matrix`: 5 files green;
  - `test_page_registry_owners.py` and the citation check: 25 passed;
  - typecheck and lint: clean.

## Fixed

Each was red, or would have stopped the build, and is committed on this branch:

1. **`dabb662ab`: the page service did not build.** `server/admin/sections.ts` (a union-merged list) held `import { roles }` and
   `roles,` twice, which is `TS2300`. It now holds each once. `routes.yaml` and `pageList.ts` were checked for the same fault: none.
2. **`c6ca91e3a`: inspect's pages had never been drawn inside the frame.** 38 page tests were red: Datasets, Connections, Dashboard
   identities, the timeline, a document, adding a file, and the alert monitoring page. The fixes:
   - each call pin takes the frame's two reads after the page's own, and each stops pin the place link, *Your account* and the
     footer's two links;
   - the golden Conduit (GR3b1) records the shell's reads that no golden answers (the frame's rights and scheme, and the sign-in's Home
     reads) as calls, answers them with the Conduit's own 404, and does not count them as misses;
   - a golden visit clears the sign-in's reads, as the other visit already did.

   Test code only.
3. **`84a81d0e4`:**
   - **`placesByRole.json` said a holder of `administer_system` alone is offered the Glass.** INS1's catch-up regenerated it before
     AD4c's rule placing `/v1/appearance` in Admin was on its branch. Regenerated from the routes, the record is one line shorter.
     It is again Admin alone, as on main, the frame and AD4e. `test_place_routes.py` and `test_glass_shared_admin_clients.py` are
     green, and so are the glass-shared and workspace shell tests.
   - **Four citations named `scripts/*.mjs` without the path to them.** Two came from main and two from inspect. They now cite
     `apps/pages/scripts/…`, and the citation check is green.
4. **`1437397d7`: the keyboard table's owner check could not read inspect's inspector.** Main's GRAPH2 moved that check into
   `test_page_registry_owners.py`, which reads `NOT_YET_OFFERED` line by line and knew one spread only. The inspector (GG3d1, GG3d2)
   adds four spreads. The check now reads each of them from `liveInspector.ts` by the same rules, and two new planted cases show it red:
   an owner that is no row of `slices.tsv`, and a list taken away.
5. **The merges' own conflicts** are settled as written under "The parts, in order" (`ea60ebe0c` onwards, and `e2ce1bf63` for
   main's GRAPH2).

## For the backlog

- **Signed-out pages draw a logo whose address answers 401** (AD4c's own finding). `alt=""` hides it, but the request fails on every
  signed-out GOV.UK page.
- **The 2-second bound on `GET /v1/appearance` is not tested.** A hanging Conduit is tested only as "unreachable".
- **The GOV.UK identity footer (a switch-on build) does not draw AD4e's wider list.** Only the slim footer does, and it is untested.
- **T-6 (a) is not built:** the Welcome page's accessibility and privacy addresses as the footer's fallback, and `ospreyflow status`
  naming the link in force.
- **The frame's `readWider` and the Conduit's validators are two codes for one rule.** They are compared only through TH62's plants
  and the 41-row shared table.
- **The golden worlds hold no answer for the frame's reads.** So the alert monitoring page is tested inside a frame that could not
  read its places. Recording the frame's two reads from the real routes into the golden worlds would close that.
- **Page-suite flakes under load:**
  - GW9 here, and AQ1, GV10, AC9 and BD26 in AD4c's run;
  - `closedAddress()` can hand out a port another file's server then takes.
- **Union-merged lists can still double a line.** `test_page_lists_merge.py`'s check did not catch `sections.ts`'s doubled `roles`
  before the build did. It ran after the build in this run; the type checker found it first.
- **Not run in this review:** the scripts-off Playwright specs, the Default tree's keyboard specs, and `test_route_rights.py`'s three
  store-backed cases (no store in the wrapper).
- **Ruff, run on `test_page_registry_owners.py` from outside `OspreyFlow_Build`'s own config, reports line length.** Main's lines in
  that file report it too; the project's `ruff check .` is clean.

## Access

- None open on this branch. The one widening found, the places record offering the Glass to `administer_system` alone, was in the
  record (an offer that every Glass page's own read still refused). It came from the merge, and it is fixed (`84a81d0e4`).
- By design (AD4e's question 4 (a)): a holder of `administer_system` may put any `https://` address in the header and footer links
  that every reader sees. Each one carries `rel="noopener noreferrer"` and none opens a new window.

## For the owner

1. **Signed-out logo (AD4c).**
   - (a) The forwarder carries the one logo path with no session and no bearer. The route is public, but this changes who can reach
     something through this door.
   - (b) The frame draws no logo on a render with no session.
2. **AD4c2: cut it for 0.7.0, or leave the sign-in page unthemed by Admin for this release?** If it is cut, it needs your choice on
   two points:
   - `login_theme_options`'s callers pass the deployment folder, or the function finds it itself;
   - a new Conduit verb for the logo's bytes, which the brief put out of scope.
3. **T-6 (AD4e):**
   - (a) a small part of its own: two page-service settings and a `status` sentence;
   - (b) leave the footer on GF1's own pages, as now.
4. **AD4c's and AD4e's choices built to (a), to confirm:**
   - AD4c: a failed read is kept for 30 seconds too; the logo is drawn only with the GOV.UK identity off; TH48 is tested through the
     page service.
   - AD4e: T-1d (a), the plain rule; 8 fixed pairs; `https://` links in any case; a half-typed pair is sent so the Conduit refuses it.
5. **The golden Conduit's change in this review** (Fixed, 2) leaves the shell's reads out of its misses.
   - (a) Keep it.
   - (b) Record the frame's reads into the golden worlds from the real routes (a backlog row above) and take the exception out again.

## What the unit waits for

- **`catchup/frame` (FRM1) and `catchup/inspect` (INS1)** reaching main, or merging in the same bundle. Both are merged here, so this
  branch carries them whole.
- **Nothing else holds AD4c or AD4e.** The sign-in half, AD4c2, is a separate part not yet cut. It holds neither, but 0.7.0's sign-in
  page lacks what it would bring (see "AD4c2: not built").
