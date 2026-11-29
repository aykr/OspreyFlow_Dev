# AD3s: away report (29 November 2026, away build session)

Branch `away/AD3s`, made from `away/AD3r` (no merge needed; AD3p1's key path is already in this chain). Built to
`drafts/admin-frame:…/drafts_2026-11-28/admin_frame/AD3s.md`, under the owner's O-A7 (a), his key rules, and O-A8 (recorded only).
Nothing pushed, merged or rebased. No Conduit change. Only synthetic keys and providers were used.

## The owner's key rules, checked before building

| Rule | How it is met here |
| --- | --- |
| Write-only: a key is sent once and never shown back | AD3p1's path exactly: one password field never filled; one `PUT …/key` with `{"key": …}` alone; the key in no answer, session record, log line or other call (MG14, with planted faults) |
| Replace and remove, never reveal | *Rotate the key* replaces it; *Remove the key* removes it after a question (MG16); nothing shows a key, and React's own fields are words only |
| Audited without the key | The Conduit's (`map_admin.py` `_record`, `{"key": {"old": …, "new": "set"}}`); the page adds no audit and no store |
| Only a holder of the right | The view is read first, as the person; a person without `manage_geospatial` gets the 404 page and nothing is sent (MG18) |
| The server command stays as a second route | **There is no `ospreyflow map key` verb**, today or before this part. The server-side route for a map key is the installer's `credential: env:VARIABLE` in `osprey.yaml`, applied by `ospreyflow apply`. The page never shows it, an edit keeps it as held, and the Conduit refuses any change to it (`admissible`). **For the owner:** if "the server command" means a command line verb for map keys, none exists, and adding one is a CLI part, not this one. |

## What was built

- **Scenario MG, rows MG9 to MG20, written first.**
  - The prose adds "How a map key crosses the page service": **by AD3p1's path exactly**, an edit never carries a key, the second route
    stays, and O-A8 is recorded.
  - The `admin` row in `FUNCTIONS.yaml` carries MG9 to MG20.
- **A provider's own page** (`&provider=<id>`, linked from each provider's name in the section's table). The view is read first. It shows
  the tier, the attribution and licence, where the key is, and the state. Then:
  - the key's form, for a provider that takes a key here. That means it needs one, the Conduit fetches it, and it is not a ready-made
    profile;
  - *Remove the key* (a link to a question), for a key set here;
  - *Make the default* (a one-button form) and *Remove the provider* (a link to a question), for any provider but the default;
  - *Edit the provider*.
- **Add a provider** (`&add=1`, linked from the section) and **edit** (`&edit=1`).
  - The form has React's fields. The WMTS fields are always drawn, under "For a WMTS service only:", since scripts off cannot show them on
    a choice. The edit form is drawn from what the Conduit holds; the add form from React's `EMPTY`.
  - The body is React's `providerOf`, and the edit keeps what the form does not show of the provider held (an installer's credential
    reference, the zooms, the prefetch areas named in its cache).
  - The edit form says first: "Changing the address removes the key; set it again after saving." (question 3 (a)). The edit sends no
    key, and its banner says when the key went, in React's words.
- **Remove the provider** and **remove the key**: each has a question page, whose form (`confirm=yes`) sends one `DELETE`. The default is
  offered no removal. A key from the installer's settings is not removable here.
- **Make the default**: one `PUT /v1/admin/maps/default` with `{"default": id}`. It is not offered on the default.
- **The key path**:
  - an empty key, a key over 4,096 code points, or a key for a provider that takes none here: refused on the page, nothing sent;
  - otherwise one `PUT …/providers/{id}/key`, then a `303` and React's banner;
  - a refusal is the Conduit's words, or the echo guard's fixed sentence;
  - this module logs nothing.
- **Refusals.** The Conduit's `map_admin_refused` words are said. A detail that is not words is a fixed sentence. 403 and 404 are the
  404 page. A refused form is drawn again from what is held, never from what was typed.
- **Fixture.** It now serves the seven writes, refusing as `app.py` and `map_admin.py` do, in their order:
  - 401, then 403;
  - the body read by hand, in fixed words;
  - the service's own 409s: a provider already there; an id changed; a credential named or changed; an installer's provider's address
    changed; a key-taking provider fetched by the browser; the default or one an area uses removed; a key for a provider that takes none
    or is browser-fetched;
  - 404 for no such provider, and for no key set.

  An address change removes the key, as `edit_provider` does. It records every body. `adminMapsWorld.ts` is the Valkey-double world for
  the test.
- **The scenario test**:
  - gains `key_path_problems` for `maps.ts`: one reader of the key field, one send of it, fixed words in the session, nothing logged, and
    a redirect only to a provider's page or the section. It has six plants;
  - narrows AD3r's address check to the section's own view (`mapsView`), since the edit form must draw the held address back, as React
    does;
  - refuses any read of a key or a credential anywhere in the words module (one plant).
- **The key-paths table** gains rows 55 to 58.

## Red, then green

- **Red** (`5e6bce493`), `AD3s-red.log`: 11 of the 12 new cases failed. MG19 already held: the anti-forgery check is the service's. The
  scenario test: 8 failed.
- **Green** (`040b380b8`):
  - the providers test with the read test: 20 of 20;
  - the scenario test: 24 of 24;
  - `keyboard/` and `scripts-off/admin-maps.spec.ts`: 4 of 4. MG20 sets a key by Tab to the button, makes the provider the default, edits
    it and removes its key, all by keyboard. MG8 gained the new stops.
  - One case was my own fault: MG13's last step posted *Make the default* for a provider that was no longer the default. I fixed the
    test.
- **Planted faults** (`plants-AD3s.json`, `AD3s-plants.log`): **18 of 18 red:**
  - MG9: the edit form drawn for a refused person;
  - MG10: `_csrf` in the body;
  - MG11: a key sent with the edit; the address sentence missing;
  - MG12: the raw detail shown; the provider removed on the first press;
  - MG13: *Make the default* offered on the default;
  - MG14: the key held in the session; the over-long key sent;
  - MG15: the echo guard removed; a key sent to a provider that takes none; the field drawn holding a value;
  - MG16: the key removed on the first press;
  - MG17: a field's refusal said as a failure;
  - MG18: the key sent and the 403 drawn;
  - MG19: the anti-forgery check skipped;
  - MG20: the key's button needing a script, in the unit test and in a browser with scripts off.

  One plant first matched two places. I re-anchored it to the add, and it went red.
- **The checks** (`AD3s-checks.log`):
  - pages: 1420 passed, 2 failed. The two are the known traversal probes;
  - lint, typecheck, `no_react_check` and ruff: clean;
  - the brief's pytest list: 859 passed.

## Files touched

- `server/admin/maps.ts`
- `server/views/adminMapsWords.ts`
- `tree-govuk/admin/maps.njk`
- `FUNCTIONS.yaml`
- tests under `test/govuk/`:
  - `admin-maps-providers.test.ts` (new);
  - `adminMapsWorld.ts` (new);
  - `adminMapsConduit.ts`;
  - `keyboard/admin-maps.spec.ts`;
  - `scripts-off/admin-maps.spec.ts`.
- `spec/08_ACCEPTANCE_SCENARIOS.md`
- `tests/glass_trees/test_govuk_admin_maps_scenario.py`
- `slices/AD1a_KEY_PATHS_TABLE.md`

## Shared lists added to

The `admin` row's ids (MG9 to MG20), and the key-paths table (rows 55 to 58).

## Built to (a), for the owner to confirm

1. **O-A7 (a)**, the owner's answer.
2. **O-A8:** recorded; nothing changed.
3. **Q3:** the edit form's sentence, and no key with an edit.
4. **Narrower than React:**
   - a key for a provider fetched by the browser, or from a profile, is refused on the page rather than sent for the Conduit's 409;
   - a refused form is drawn from what is held, never from what was typed.
5. **The edit form draws the held address back**, as React does. A provider's address can hold `{credential}`, a placeholder. The
   Conduit holds an installer's key by name only, never in the address.

## Of the owner's kind

- **The second route for a map key.** It is the installer's `credential: env:VARIABLE` in `osprey.yaml`; there is no `ospreyflow map key`
  verb. This part keeps that route as it is. The owner may read "the server command" as needing such a verb.
- **O-A8** stands as recorded: map keys are plain text in `map-keys.yaml` until the release after 0.7.0.

## What I could not check

- No real Conduit was run. The fixture checks a `MapProvider` as far as its required fields, kinds, licence and address scheme. It does
  not run `_checked_address`'s host lookups (the 502 for a host inside the network), so that refusal is not a case.
- An unreachable Conduit on these writes is untested. The words exist in the code.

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
