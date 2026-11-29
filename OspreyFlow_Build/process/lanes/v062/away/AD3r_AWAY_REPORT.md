# AD3r: away report (29 November 2026, away build session)

Branch `away/AD3r`, made from `away/AD3q` (no merge needed). Built to `drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3r.md`.
Nothing pushed, merged or rebased. **Read-only: no key is set or removed here, and none passes through the page service.** Map data is
synthetic; no provider is reached (rule 9).

## What was built

- **Scenario MG, written first**, directly after Scenario MO (the brief's place). Its rows are MG1 to MG8. The `admin` row in
  `FUNCTIONS.yaml` carries MG1 to MG8 after MO42.
- **The section `maps`** (`server/admin/maps.ts`): label "Maps", group Running, order 4, right `manage_geospatial`, one line in
  `sections.ts`, and no write.
  - It reads `GET /v1/admin/maps`, then `…/history`. A refusal of either is the 404 page, with nothing more asked.
  - It draws, in React's order:
    - the providers: the label and id, the tier in React's words, the attribution and licence, where the key is in React's words ("Key
      set", "Key from the installer's settings", "No key", or "No key needed"), and the state. The default is marked "The map opens on
      this one";
    - the local basemap and its place-name fonts, and the builder's state;
    - the prefetch areas as boxes and zooms, with their tiles and last run;
    - the schedule in words, and the next run;
    - the history.
- **The key rules.** A provider is read from its named fields alone.
  - Neither its address (`source`, `endpoint`) nor its `credential` reference reaches the page. React does not show them in its table
    either.
  - MG4 plants a key in every provider and finds it nowhere: not on the page, not in the session, not in a log line. The address and the
    installer's variable name are found nowhere either.
  - The scenario test refuses any read of `key`, `source`, `endpoint` or `credential` in the words module, and any walk of a provider's
    properties (two plants).
- **Q1 and Q2 (a).** Who set a key, and who made a change, are left out; the dates are shown. No map is drawn.
- **Convention 5.** `KEY_WORDS`, `TIER_WORDS` and `SCHEDULES` moved byte for byte from React's `Maps.tsx` to
  `packages/glass-shared/src/admin/mapsWords.ts`, as `MAP_KEY_WORDS`, `MAP_TIER_WORDS` and `MAP_SCHEDULES` (renamed, because the package
  already exports Models' `KEY_WORDS`). React imports them back under its old names. The stub `server/types/glassShared.d.ts` declares
  them, and the page test holds the stub to the package's types.
- **Fixture** `test/govuk/adminMapsConduit.ts`: the two reads behind `manage_geospatial`, refusing in the router's order. It records
  every call. Its providers are tiers 1, 3 and 4, with keys `none`, `set` and `env`. It holds no key.

## Red, then green

- **Red** (`07006a671`), `AD3r-red.log`: the page test does not load (no words module). The scenario test: 16 failed.
- **Green** (`7fcfb538b`):
  - `admin-maps.test.ts` with `admin-index.test.ts`: 23 of 23;
  - `keyboard/` and `scripts-off/admin-maps.spec.ts`: 2 of 2;
  - the scenario test: 16 of 16.
  - One of my own plants first anchored on the prose rather than the citation, so the check found nothing to fail. I fixed the anchor
    before the commit.
- **Planted faults** (`plants-AD3r.json`, `AD3r-plants.log`): **9 of 9 red:**
  - MG1: a key's state given as its identifier;
  - MG2: the history asked first;
  - MG3: the view drawn alone after the history's refusal;
  - MG4: a provider drawn by a generic property list;
  - MG5: an area dropped;
  - MG6: who made a change printed;
  - MG7: a control drawn;
  - MG8: a stop out of order, with scripts on and with scripts off.
- **The checks:**
  - pages: 1407 passed, 3 failed (`AD3r-pages-full.log`). Two are the known traversal probes. The third, `case-views.test.ts` CS61, is
    "Test timed out in 5000ms" under machine load from other sessions. Alone it passes 23 of 23. It also failed this way on AD3q, and I
    did not touch it;
  - the workspace unit run (convention 5): **4005 of 4005** (`AD3r-workspace.log`);
  - `no_react_check` and ruff: clean;
  - typecheck and lint: clean;
  - pytest: the brief's list, plus the Maps and Models scenario tests and two `glass-shared` tests: 957 passed.

## Files touched

- `server/admin/maps.ts` (new)
- `server/views/adminMapsWords.ts` (new)
- `tree-govuk/admin/maps.njk` (new)
- `server/admin/sections.ts`
- `server/types/glassShared.d.ts`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-maps.test.ts` (new);
  - `adminMapsConduit.ts` (new);
  - `keyboard/admin-maps.spec.ts` (new);
  - `scripts-off/admin-maps.spec.ts` (new).
- `packages/glass-shared/src/admin/mapsWords.ts` (new) and `packages/glass-shared/src/index.ts`
- `apps/workspace/src/admin/sections/Maps.tsx`
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_maps_scenario.py` (new)

## Shared lists added to

- `sections.ts`: one import and one entry;
- the `admin` row's ids (MG1 to MG8);
- `glass-shared`'s index.

## Built to (a), for the owner to confirm

1. **Q1:** who is left out.
2. **Q2:** no map; areas as numbers.
3. **Not in the brief: a provider's address and credential reference are not drawn.** React does not draw them in its table. A map
   provider's address can carry a key (`{credential}` in a template), so leaving it out is the narrower choice.

## Of the owner's kind

None new. O-A8 (map keys held in plain text in `map-keys.yaml`) is recorded for the release after 0.7.0 (backlog row 55), as the owner
ruled, and nothing here touches it.

## What I could not check

No real Conduit was run. The fixture's provider records carry only the fields the page and React read, not every `MapProvider` field.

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
