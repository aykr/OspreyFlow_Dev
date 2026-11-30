# AD3t: away report (29 November 2026, away build session)

Branch `away/AD3t`, made from `away/AD3s` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3t.md`.
Nothing pushed, merged or rebased. No Conduit change. No key and no drawn map. Nothing reaches a tile server (rule 9).

## What was built

- **Scenario MG, rows MG21 to MG32, written first.** The prose names two things: the whole-list write, and the basemap's build as the
  server's command. The `admin` row in `FUNCTIONS.yaml` carries MG21 to MG32.
- **Add a prefetch area** (`&area=new`, linked from the section when a provider can have one).
  - The form is React's: a name; a provider, as radios of those the Conduit fetches and keeps (React's `fetchable`); west, south, east,
    north; and the lowest and highest zoom (10 and 14, as React defaults them).
  - The page checks what `PrefetchArea` checks before anything is sent: the name's pattern, at most 80, with no leading space; a provider
    on the list; each bound in range; west below east and south below north; zooms 0 to 22, the lowest not above the highest.
  - **The write is the whole list** (question 1 (a)). The view the page has just read, as the person, is the fresh read. The list is
    its areas plus the new one, in one `PUT /v1/admin/maps/areas`, then a `303` and "The area {name} is added.". The form says that
    every area is sent together.
- **Remove an area.** Each area has a link "Remove the area {name}" to a question page. Its form (`confirm=yes`) sends the whole list
  without that area, matched by name. An area the view does not hold is the 404 page.
- **The schedule** (`&schedule=1`): radios of React's four choices, the current one checked. One `PUT /v1/admin/maps/schedule`.
  **By hand only is `null`, never `0`.** A value that is not one of the four is refused on the page.
- **Fetch every area now** (`&prefetch=1`, offered when there are areas): a one-button form. One `POST /v1/admin/maps/prefetch`,
  answered by its own page (a 200; question 2 (a)), with each area's counts in React's words. "Prefetch is already running." (409) is
  said in the Conduit's words.
- **Verify the providers** (`&verify=1`): a one-button form. One `POST /v1/admin/geospatial/verify`, answered by its own page: "Verify
  passed…" or "Verify found issues.", with each issue as its provider and the check in words.
  - An attribution issue's words are shown: they are `scripts/verify_map.py`'s own fixed strings.
  - **A projection check's detail is not shown.** It is an exception's text, which can name the service's address, so the page says
    instead "its service's projection or zooms are not ones the map can use; the Conduit's log has the reason". This is an extension of
    O-A6 (a), and is for the owner.
- **The local basemap's build is not offered as a control.** The section says the server's command for each region the view lists,
  `ospreyflow map build <region> --unit <unit>`, as text. The page never asks the Conduit to build (MG28). **This differs from the brief
  (its case 8) and is the owner's** (below).
- **Refusals** are said in the Conduit's words. A detail that is not words becomes a fixed sentence. The 422s (over 5,000 tiles, two of
  one name) are never the 502 page. 403 is the 404 page.
- **Fixture.**
  - The hosted provider now has a cache, so it can have areas, as a real one must.
  - It serves the areas (the whole list, refused as `PrefetchArea`, `PrefetchAreasInput` and `set_areas` refuse, the tiles counted as
    `area_tiles` counts them), the schedule, prefetch and verify.
  - It never serves the build.

## Red, then green

- **Red** (`d71fca4fd`), `AD3t-red.log`: 11 of the 12 new cases failed. MG31 already held: the anti-forgery check is the service's. The
  scenario test passed red, since its rows and titles agree; the plants below show it can fail.
- **Green** (`43b4dc7b8`):
  - the three Maps tests: 32 of 32;
  - the scenario test: 24 of 24;
  - `keyboard/` and `scripts-off/admin-maps.spec.ts`: 6 of 6. MG32 walks an area added and removed, the schedule, prefetch and verify by
    keyboard alone, and MG8 gained the new stops.
  - Two faults of my own were fixed before the commit:
    - a union type that TypeScript could not narrow;
    - the 5,000-tile case's box, which I first made too small to cross the bound.
- **Planted faults** (`plants-AD3t.json`, `AD3t-plants.log`): **15 of 15 red:**
  - MG21: the area form drawn for a refused person;
  - MG22: the old areas dropped;
  - MG23: the box not checked on the page;
  - MG24: the 422 drawn as the 502 page;
  - MG25: the wrong area removed; an area removed on the first press;
  - MG26: `0` sent for by hand only;
  - MG27: a `303` losing the counts;
  - MG28: a control that starts the build;
  - MG29: verify's raw text shown;
  - MG30: the schedule sent for a refused person;
  - MG31: the anti-forgery check skipped;
  - MG32: a control needing a script, in the unit test and in a browser with scripts off;
  - MG8: a stop removed.

  I read the failure text of the two plants that load the fixture at run time. Each failed on its assertion, not on a crash.
- **The checks** (`AD3t-checks.log`):
  - pages: 1431 passed, 3 failed. Two are the known traversal probes. The third, `boards.test.ts` BD10, is in a file this part does not
    touch. Run alone straight after, it passed 26 of 26. I read it as a timing failure under load, like CS61 in the AD3q and AD3r
    reports;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - the brief's pytest list: 859 passed.

## Files touched

- `server/admin/maps.ts`
- `server/views/adminMapsWords.ts`
- `tree-govuk/admin/maps.njk`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-maps-areas.test.ts` (new);
  - `adminMapsConduit.ts`;
  - `keyboard/admin-maps.spec.ts`;
  - `scripts-off/admin-maps.spec.ts`.
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_maps_scenario.py`

## Shared lists added to

The `admin` row's ids (MG21 to MG32).

## Built to (a), for the owner to confirm

1. **Q1:** the whole list, from the view read fresh. A list changed meanwhile by another administrator is overwritten, as React's is,
   and the form says the whole list is sent.
2. **Q2:** prefetch answered by its own page with the counts. A reload asks again, and the Conduit refuses a second run while one runs.
3. **Q3, the regions:** the source exists. The view's `basemap.regions` is what the route accepts (`GEOFABRIK_REGIONS`), so the regions
   are read from there. They appear in the command text, not as radios (see the next section).
4. **Each write is a page of its own** (`&schedule=1`, `&prefetch=1`, `&verify=1`), not a form on the section's page. This keeps MG7
   ("no form or control" on the section's page) true.

## Of the owner's kind

1. **The basemap's build cannot be followed by a page without scripts.**
   - `POST /v1/admin/geospatial/build-basemap` answers with a long event stream. The build runs for a long while; React reads the stream.
   - The page service's Conduit client reads a whole answer under a short timeout. On timeout it would abandon the stream, and whether
     the build then goes on is not something to rely on: the route's task is not cancelled, but nothing holds it either.
   - So the page offers no control, and says the command `ospreyflow map build <region> --unit <unit>`, which exists.
   - The options are:
     - (a) the command as text (built);
     - (b) a page-service reader that answers "started" and follows the stream on the server (a new long-lived connection per build, and
       where to show its progress);
     - (c) a Conduit part that starts the build as a job and lets a page poll its state.
   - A GOV.UK-only deployment cannot build from Admin without (b) or (c).
2. **Verify's projection detail is withheld**, by extension of O-A6 (a), as AD3o withheld the usage 502's text.

## What I could not check

- No real Conduit or tile server was run.
- The tiles count is the fixture's own copy of the slippy-map arithmetic, not `area_tiles` itself.
- An unreachable Conduit on these writes is untested.

## Catch-up, 29 November 2026

- **Level with** origin/main at `7a256e323`, on branch `catchup/admin2`. `catchup/admin` (`673720426`), `away/AD3w`,
  `away/AD3k2` and `away/AD3g` are merged in. Reviewed in `ADM2_UNIT_REPORT.md`.
- **Tests run** through `d246_ns.sh` at nice 19, from `OspreyFlow_Core`:
  - `npm test --workspace apps/pages`: 86 of 90 files passed. The four failures are the two known traversal probes and
    two 5-second timeouts under the full suite (AQ1, CS61). Both of those files pass alone (40 of 40);
  - `npm test --workspace packages/glass-shared`: 7 of 7 files;
  - `npm run typecheck`: green. `npm run build --workspace apps/pages`: green;
  - `pytest OspreyFlow_Build/tests/glass_trees`: 2081 passed, 24 skipped;
  - the admin keyboard and scripts-off specs (`test/govuk/playwright.config.ts`, `keyboard/admin-`,
    `scripts-off/admin-`): 95 passed after the fix in `2a09d70ee`, 4 failed before it.
- **Fixed:** nothing in this part.
