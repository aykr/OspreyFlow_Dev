# AD4c · away report · the GOV.UK frame draws the appearance in force from `GET /v1/appearance`

**Branch** `away/AD4c`, cut from `main` at `d0027a2a4`. Built on 30 November 2026 by an away build session on the server's build
account, on the owner's word of 30 November. Brief: `drafts/themes-assess:…/themes_assess/AD4c.md`. **The GOV.UK page only; no React
part** (the owner's word, and T-5 (a)). Nothing was pushed, rebased or merged into main.

**The owner's two merges, the only merges made:**
1. `a82cf821a` merges `away/AD4b` (which holds AD4a1, AD4a2, AD3w and AD4b);
2. `1e7f574f1` merges `catchup/frame`, the reviewed frame unit, which holds GF1 (`git merge-base --is-ancestor away/GF1 catchup/frame`
   is true).

AD4b's note `AD4c_AWAY_SKIPPED.md` came in with the first merge. It is now superseded by this report; it was left in place, because it
is AD4b's record.

## Split: the sign-in half is AD4c2, not built

The brief says: "If it runs past one round, the sign-in half (What 4) is cut off as **AD4c2**". It ran past one round. The two merges
met main's newer pages, and catching them up was a round's work of its own (below). So **What 4 was not built**: the sign-in page
taking the appearance at the next re-render (the brief's TH50 to TH53).

Found while reading for AD4c2, for whoever cuts it:
- **`login_theme_options(config)` cannot ask the Conduit while its callers stay as they are.** The brief says the callers stay
  unchanged (`harness/apply.py:1422`, `scripts/refresh.py:248`, `harness/cluster.py:510`), but the function is given an `OspreyConfig`
  alone. It knows no deployment folder or compose project to `exec` into. Either the callers pass the folder, or the function gains a
  default way to find it. That is a choice for the part.
- **The logo on the sign-in page (question 2 (a)) needs a Conduit change.** `appearance_admin show --json` carries the logo's kind and
  digest, never its bytes (`services/api/appearance_admin.py`, `shown()`). Copying the bytes into the theme needs a new verb, or a read
  of the public route from inside the container. The brief lists "any Conduit change" as out of scope.
- Nothing of it can be run here. The renderer's `docker compose exec` is refused by the test wrapper, so a test can only inject the
  answer.

## What was built (What 1 to 3)

- **`apps/pages/server/appearance.ts`** (new): the one source of the appearance for the process.
  - It asks `GET /v1/appearance` on the server with **no `Authorization` header, no cookie** and nothing of the request, with a
    2-second bound.
  - It keeps **one entry for at most 30 seconds**, by the app's own clock, and asks one question at a time.
  - `forget()` drops the entry. A question already in flight when `forget()` is called does not become the kept answer after it
    (found in review: `df4d72055`).
  - It reads the answer **strictly** (`readAppearance`). The keys must be exactly `AppearanceTold`'s. The phase must be one of the
    four. A banner must be one line of 1 to 200 characters. A name may be null or non-blank text. The logo must be exactly
    `{address: "/v1/appearance/logo", sha256: <64 hex>}`.
  - When the Conduit cannot answer (unreachable, a non-200 status, or a body read as not valid), it draws **the last good answer, else
    nothing of the Conduit's**: the frame is then GF1's, from the environment.
  - **The fallback's log phrases**, one line each time the Conduit is asked and does not answer well:
    - `pages: appearance: the Conduit could not be reached; the frame is drawn from the last good answer, else the deployment's settings`
    - `pages: appearance: the Conduit answered <status>; the frame is drawn from the last good answer, else the deployment's settings`
    - `pages: appearance: the Conduit's answer is not the appearance's fixed list; the frame is drawn from the last good answer, else the deployment's settings`
  - `settingsInForce` puts the answer's four Themes keys in place of the environment's, **whole**. The marking floor and the GOV.UK
    identity stay the environment's (GF2).
- **`server/app.ts`**:
  - `AppDeps.appearance`;
  - on the GOV.UK tree alone, one middleware after GF1's. It does nothing for a `/v1` path. It draws `res.locals.frame` from the
    answer, worked out once per answer, so it is the same for every reader.
  - The source is kept on `app.locals.appearance` for Admin › Themes.
- **`server/start.ts`** makes the source on the GOV.UK tree when `OSPREY_PAGES_CONDUIT_URL` is set. The Default tree never has one.
- **`server/frame.ts`**: `FrameView.logo`, the address `/v1/appearance/logo?v=<sha256>`.
- **`tree-govuk/layout.njk`**, in the header's non-identity branch:
  - `<img class="app-header__logo" src="…" alt="">`, then the organisation's name as text;
  - nothing new when no logo is set.
  - The comment now says where the settings come from, and that every setting is escaped.
- **`packages/design/primitives.css`**: `.app-header__logo { display: block; height: var(--sp-32); width: auto; max-width: 160px; }`.
  The height is the stylesheet's, never an attribute's.
- **`server/forward.ts`**: for `GET` or `HEAD` of the canonical path `/v1/appearance/logo` alone, it copies back the Conduit's
  `Content-Security-Policy` (in place of helmet's), `ETag` and `X-Content-Type-Options`. Every other path keeps the service's own
  policy, whatever the Conduit sends.
- **`server/admin/themes.ts`** (AD4b's): a save, an upload or a removal that the Conduit took calls `forget()` before its 303.
- **Every header the logo carries through the page service** (TH48, measured in the test):
  - `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`;
  - `X-Content-Type-Options: nosniff`;
  - `Content-Type: image/png` (or `image/svg+xml`);
  - `ETag: "<sha256>"`;
  - and the service's own `Cache-Control: no-store`, `Referrer-Policy`, `Cross-Origin-Opener-Policy` and `X-Frame-Options`, from
    helmet.
- **Through the workspace's nginx** (before the cutover): its `location /v1/` has no `add_header` and no `proxy_hide_header`, and the
  file has no server-level `add_header`. So the Conduit's headers pass untouched. TH48 reads the template.

## The merges' catch-up (its own commits)

Main's pages built since the frame's base, and AD4b's Admin sections, had never been drawn inside GF1's frame. After the two merges,
the page suite was red in 39 cases, besides the two known probes. The fixes:

- **`1e4996c78`**:
  - each call pin takes `...FRAME_READS` after the page's own reads;
  - each stops pin takes the place link, *Your account* and the footer's two;
  - four census cases (GV3, GV19, SP15, SP17) are given 30 s, as FRM1 gave CS61;
  - MO15's over-size key is 40,000 characters, past main's 32 kB form reader;
  - the Pipelines page names its Studio place (F1), as main's places list did.
- **`8deb1ebbc`**: F1's places test takes main's Pipelines page.
- **`9a90582df`**, for the Python gates:
  - **GF2's FR20 met GG5b1.** `apps/pages/scripts/build.mjs` copied the whole `fonts.json`, which names GDS Transport, into every build. The
    built list now holds only its `map-glyphs` entries, which is all the glyph route reads.
    **Found afterwards, while AD4e ran the whole suite:** that change broke `test/server/buildLayout.test.ts`'s MP20 plant, which
    takes out the old `cpSync` line of `fonts.json`. The plant now takes out the new `writeFileSync` line (`e8d20b40c` on AD4e,
    cherry-picked here as `d96111035`). It is red then green again: 12 of 12.
  - **The glyph-origin scan read `glyphs: "Place-name fonts"` in `adminMapsWords.ts` as a map style's template.** The key is now
    `glyphFonts`.
  - **The appearance's write routes fell under the place table's Glass catch-all.** So `administer_system` alone would have been
    offered the Glass (the record of places by role went red). `test_place_routes.py` now places `^/v1/appearance` in Admin, and the
    record is unchanged. **This is a security-relevant classification:** see "Of the owner's kind".
  - **spec/08:**
    - SG and HO directly after DR again (the union had put GV and GW between them);
    - MO15 cites main's 32 kB reader.
  - **FR6's citation** now points to `packages/schemas/appearance.py`. AD4a1 moved the banner's words there.
  - The alert queue's plant anchors on its own sentence (AD3v's audit row now says "one case at a time" above it).
  - One old path was removed from a comment in `glassShared.d.ts`.
- **The merges themselves**, conflicts kept whole:
  - Admin's scenario ids are AP1 to AP64, AX1 to AX15, AR1 to AR22, then OP onwards, with TH last, and every Admin scenario test's
    prefix follows them;
  - the Admin page reads the rights once, from the section when it read them;
  - the Conduit client keeps both GA1b's deadline and AD4b's bytes;
  - the reference renders were re-recorded from the merged renderers (additions only: AD4a1's appearance volume).

## Red, then green

All runs go through `~/osprey-d246/d246_ns.sh` at `nice -n 19`, from `OspreyFlow_Core`, with `REPO` set to the worktree.

- **Red** (`d48a16cb7`, the tests alone, with the build set aside as a patch):
  - `vitest run test/govuk/frame-appearance.test.ts`: "Cannot find module '../../server/appearance.js'".
  - `pytest … test_govuk_frame_appearance_scenario.py test_govuk_frame_scenario.py test_govuk_admin_themes_scenario.py`: 4 failed
    (each row's cited words not in its source; the row check's plant).
- **Green:**
  - `vitest run test/govuk/frame-appearance.test.ts test/server/forward.test.ts test/govuk/admin-themes.test.ts
    test/govuk/frame.test.ts test/govuk/frame-places.test.ts`: 158 passed. `frame-appearance.test.ts` alone, after review: 11 of 11.
  - The three scenario tests: 40 passed.
  - `npm test --workspace apps/pages`: 1851 passed, 6 failed:
    - `assetsTraversal.test.ts` and `foundation.test.ts`, the two known probes. They are not this part's; FRM1 and AD4b recorded
      them.
    - AQ1, AC9, BD26 and GV10. All four pass when their files run alone (77 of 77). AQ1 and GV10 are timeouts under load. AC9 and
      BD26 use a `closedAddress()` port that another file's server can take in a parallel run, so the "closed" Conduit answers 401
      instead. That is a test-isolation fault, not this part's code. It was not fixed.
  - `npm run lint`, `npm run typecheck` and `node scripts/no_react_check.mjs` are clean.
  - The Python list: `tests/glass_trees` whole, with `tests/harness/test_pages_setting.py`, `test_reference_render.py`,
    `test_keycloak_theme_govuk.py`, `test_banner_text.py`, `test_refresh.py`, `test_ui_words_check.py`,
    `test_copy_says_no_client.py`, `test_doc_citations_check.py` and `tests/services/api/test_appearance_routes.py`,
    `test_appearance_admin.py` and `test_principal_free_routes.py`.
    - First run: 3298 passed, 9 failed. The nine were the merge's, fixed in `9a90582df`.
    - The nine files' re-run (with `npm run build`): 213 passed.
    - `test_place_routes.py`, the admin clients, account and home scenarios: 190 passed.
  - `python -m tools.design_check`: "no finding outside DESIGN.md §9".
- **Planted faults at the real call site** (`~/.cache/ad4c_tools/plants.py`: one change to the real source, the page test run, the
  file restored from git). **All 18 went red**, each in its own case:

| Case | Planted fault | Result |
| --- | --- | --- |
| TH41 | the person's bearer added to the call | red (TH41, FR35) |
| TH42 | no kept answer: the Conduit asked on every render | red (TH42, TH44) |
| TH43 | the environment read first | red |
| TH44 | a kept answer with no end | red |
| TH44 | a save that does not drop the kept answer | red |
| TH44 | a question asked before a save kept after it | red |
| TH45 | a frame drawn from nothing when the Conduit cannot answer | red |
| TH45 | no log line | red |
| TH46 | an extra key drawn | red |
| TH46 | the banner cut to 200 | red |
| TH46 | any address taken as the logo | red |
| TH47 | an alt repeating the name | red |
| TH47 | the height set by an attribute | red |
| TH48 | the Conduit's policy copied back on every path | red |
| TH48 | the logo under the service's policy | red |
| TH49 | `\| safe` on a setting | red |
| TH50 | the source used on both trees | red |
| FR35 | `start.ts` making no source | red |

  The scenario test's own six plants are permanent cases (`test_each_check_is_red`), each shown red then green.

## Files touched (AD4c's own)

- New:
  - `apps/pages/server/appearance.ts`
  - `apps/pages/test/govuk/frame-appearance.test.ts`
  - `OspreyFlow_Build/tests/glass_trees/test_govuk_frame_appearance_scenario.py`
- Edited:
  - `server/app.ts`, `start.ts`, `frame.ts`, `forward.ts` and `admin/themes.ts`
  - `tree-govuk/layout.njk`
  - `packages/design/primitives.css`
  - `test/govuk/adminThemesConduit.ts` (AD4b's fixture: the logo's real headers, `LOGO_POLICY`, and forced answers for the public
    reads, including a dropped connection)
  - `FUNCTIONS.yaml`
  - `spec/08`
  - `test_govuk_frame_scenario.py` and `test_govuk_admin_themes_scenario.py`

## Shared lists added to

- `spec/08`:
  - Scenario TH gains the frame's paragraph and TH41 to TH50, after AD4b's TH40;
  - Scenario FR gains FR35.
- `FUNCTIONS.yaml`: the `govuk-frame` row gains FR35 and TH41 to TH50, and its slice gains AD4c.
- `test_govuk_frame_scenario.py`: `TESTS` gains `frame-appearance.test.ts`; `GF1_IDS` runs to FR35.
- **The ids moved by one:** the brief's TH40 to TH49 are TH41 to TH50, because AD4b took TH40 (its side navigation's row). AD4e's
  brief starts at TH54; its rows can stay there or follow on from TH51.

## Built to (a), for the owner to confirm

1. The brief's questions:
   - question 1 (a): no React read (your word: GOV.UK only);
   - question 3 (a): 30 seconds, one entry, the last good answer kept;
   - question 4 (a): a value read as not valid is not drawn.
   - Question 2 (the logo on the sign-in page) belongs to AD4c2 and was not built.
2. **A failed read is kept for the 30 seconds too.** So a Conduit that is down is asked at most once per 30 seconds per process, not
   on every render. A page waits at most 2 seconds for the read.
3. **The logo is drawn only when the GOV.UK identity is off.** With the identity on, the logotype takes the first name's place (GF2),
   and a department's logo beside the GOV.UK logotype was not in either brief.
4. **TH48 is tested through the page service in `frame-appearance.test.ts`**, not as new cases in `test/server/forward.test.ts`, as
   the brief named. It runs the real forwarder inside the real app.

## Of the owner's kind

- **Signed-out pages draw a logo whose address answers 401.** The forwarder carries no `/v1` path without a session, and the frame
  draws the logo on every GOV.UK page. That includes `/accessibility-statement` (served before sign-in, FR10) and the ended-session
  page. With `alt=""` the broken image shows nothing, but it is still a request that fails. Two fixes are possible:
  - (a) the forwarder carries the one logo path with no session and no bearer. The route is public by Amendment 6 point 5, but this
    changes who can reach something through this door, so it was **not done**;
  - (b) the frame draws no logo on a render with no session.
- **`test_place_routes.py` now places `/v1/appearance` in Admin.** Without that row, the shared table's record would have offered the
  Glass to a holder of `administer_system` alone. That would only be an offer, because each Glass page's own read still refuses, but
  it would be a widening, so the record was kept as it was and the classification fixed instead.
- AD4b's `upload: true` on the Admin page (its own report) is unchanged here.

## The stranger's review: gaps, and what could not be checked

- **Not checked:**
  - a real browser opening the logo through the page service;
  - the real Conduit behind the page;
  - the real nginx (only its template is read).
- **The fixture's public-read answer is AD4b's.** It is held to the real route by the field list in `adminThemesConduit.ts` and by
  `LOGO_POLICY` (held by `test_the_fixture_logo_policy_is_the_routes`). No test runs the page service against the FastAPI app itself.
- **TH42 compares the frame's appearance parts** (header without places and account, banner, footer, title), not the whole page: the
  places differ by rights by design (FR25).
- **No keyboard case was added.** The logo is not a stop, and no stop changed.
- **The 2-second bound on the read is not tested.** A Conduit that hangs is tested only as "unreachable".
- The Playwright keyboard and scripts-off specs were not run for this part. Its change adds no stop, but GF1's and AD4b's specs, run
  inside the merged tree, were not re-run here either.
- AD4c2 (the sign-in half) is not built; see the split above.

## Catch-up, 29 November 2026

(Run on 30 November 2026 by the THM2 away review session, branch `catchup/themes2`.)

- **Level with `origin/main` at `06ed4e316`** (the merge of GRAPH2). Merged in: `away/AD4e` (which holds this part and `catchup/frame`),
  then `catchup/inspect`, then this part's own last four commits (`a2a77e8a4`, its report and MP20's plant), then `origin/main`.
- **Tests run** (through `~/osprey-d246/d246_ns.sh`, nice 19, from `OspreyFlow_Core`):
  - `npm test --workspace apps/pages`: 2062 of 2063 passed. GW9 (`live-graph.test.ts`) failed once under load and passed alone, 13 of 13.
    It is not this part's.
  - `frame-appearance.test.ts`, `admin-themes.test.ts`, `frame.test.ts`, `forward.test.ts`: all inside that run, all green.
  - `tests/glass_trees` whole, with the appearance, place-route, reference-render, Keycloak-theme, words and citation tests: 3600
    passed, 3 failed, all three fixed (below) and re-run green (188 passed).
  - `npm run typecheck`, `npm run lint`, `no_react_check.mjs`, `ruff check .`: clean. Playwright `keyboard/admin-themes.spec.ts` and
    `admin-index.spec.ts`: 5 passed.
- **Fixed** (none of it this part's code):
  - `server/admin/sections.ts`: the union merge kept `roles` twice, so the page service did not build (`dabb662ab`).
  - `placesByRole.json` again gives `administer_system` alone Admin and not the Glass. INS1's catch-up had regenerated it before this
    part's `/v1/appearance` rule was there (`84a81d0e4`).
  - Inspect's page pins take the frame's reads and stops, and the golden Conduit leaves the shell's reads out of its misses
    (`c6ca91e3a`).
- **AD4c2 was not built.** No branch or commit of it exists. See the unit report's "What 0.7.0 lacks without AD4c2".
