# IS5b1, away build report (28 November 2026)

An away build session on the server's build account, branch `away/IS5b1`, cut from `origin/main` (`f9d29fb81`). `away/IS2d`'s
report was there, so `away/IS2d` was merged first (`git merge --no-edit away/IS2d`), the owner's exception for this stream (F1, GS0
and the Studio's shared files as the first stream left them). Built to `drafts/studio:…/drafts_2026-11-28/studio/IS5b1.md` and its
`INDEX.md`. Nothing pushed, nothing merged into main. **No row is closed: `studio-sources`' route stays empty until IS5b4. A
Default twin is owed for 0.7.5.**

## What was built

### The page

`server/studioSources.ts` (new) is the module `studioSources`: id `studio-sources`, path `/studio/sources`, GET, `trees: ["govuk"]`,
`place: { area: "studio", id: "sources" }`. Its import and its module are each on a line of their own in `pageList.ts`, last, as
hand-back 66 has it. It draws in GS0's frame, with Sources as the open place. The template is `tree-govuk/studio/sources.njk` (new).

- **GET** reads `GET /v1/datasets/{id}/sources` once, as the person.
  - A GOV.UK table, captioned "Source tables", with React's five columns: Source, File, Marking, Legal basis and Version.
  - Each source's name is its row's header (`<th scope="row">`). It is plain text, since a source's page is IS5b2's.
  - File is the location's last part, as React's `sourceName`.
  - Marking is the handling's `classification`, else "not marked". Legal basis is the source's own, else "not given". Version is the
    number.
  - React's intro line is kept: "Each source is registered once, with its marking, legal basis and refresh; …".
- **Words when there is no table:**
  - No source: "No source is registered for this dataset yet." (React's).
  - A case that loads into no dataset: "This case loads into no dataset, so it has no sources." (React's). Nothing is read.
- **Refusals:** a 401, a 403 (the right, or the Source author role) or a 404 (the dataset's gate) gives the one sentence,
  `refusalWords(status, undefined, "Reading the sources")`. Nothing of a source is drawn. The `detail` the Conduit sent (the right's
  id, the role's words) is never shown.
- **A failed read** (5xx, or the Conduit unreachable) is an error summary (`role="alert"`), "The sources could not be read. Try again
  in a few minutes.", with status 502. It is never "none".
- **An answer that is not a list of sources whole** (`readSources`: `id`, `name` and `location` as text; `legal_basis` present, text
  or null; `handling` an object; `version` a whole number) gets the same words and 502, and no row.
- ***Register a source* is not drawn**, as the brief says: its form is IS5b4's.

The words are in `server/views/studioSourcesWords.ts` (new), all React's except "Ingest Studio · Sources" (the title), "Reading the
sources" (the refusal's subject) and the unreadable sentence.

### The lists

- `/studio/sources` is at the end of `tree-govuk/routes.yaml`.
- The FUNCTIONS row `studio-sources` names SN1 to SN10 after Scenario B's B1, B2, B3 and B13, which are kept. Its route stays `""`
  (the brief: it waits for IS5b4).

### Scenario SN

Scenario SN is **directly after Scenario B, before "Cross-cutting assertions"**, as INDEX.md places it. It has ten rows, each citing
words in today's source. SN10 is the page's own duty (scripts off).

`tests/glass_trees/test_govuk_studio_sources_scenario.py` (new) holds these in step, with eleven plants of its own:
- SN's rows, the page tests and the cited words;
- the row's ids, and the route still empty;
- the module's id, path, tree and place;
- the page on its own line, and the route listed once;
- no "recipe" or "target model".

It is in `test_route_pins.py`'s `SCENARIO_TESTS` (one line).

### The fake Conduit

`test/govuk/studioSourcesConduit.ts` (new, at the brief's path) answers the sources route. It is hooked into `fakeConduit.ts` with
one call, in place of the old three-line handler, which had no role check.

**It refuses in the real route's order, which is not the brief's.** The brief says "the right, then the Studio role, then the
dataset's gate". FastAPI runs the route's `dependencies=[…]` first, then the handler's parameters in the order they are declared:
`dataset_id: StudioDatasetDep` before `principal: SourceAuthorDep` (`services/api/app.py:12603-12617`). So the real order is:
1. the right;
2. the dataset's gate (404 `not_found`);
3. the Source author role (403, `studio_role_refusal`'s words).

I checked this with a probe: a FastAPI app with the route's exact shape (scratch file, not committed) gave
`404 ['principal', 'right', 'gate']`, so the gate ran and refused before the role was looked at. The page says one sentence for all
three, so the order changes no page. The fake models the real order for the next part that might tell them apart.

### Other tests changed (fallout, each one shown red by the real change first)

- **`test/govuk/studio-frame.test.ts` SF6 and `test/server/places.test.ts` P3:** on the GOV.UK tree the Sources tab now goes to
  `/studio/sources`, not the workspace. The Default tree's expectations (P1, P2) are unchanged.
- **`tests/glass_trees/test_studio_frame_scenarios.py`:** it found Scenario S with `spec.find("## Scenario S")`, which matched
  `## Scenario SN` first. That made 19 of its cases red. It now finds `"## Scenario S —"`, its own heading. The 19 reds were the
  demonstration that the old lookup could not tell the sections apart.
- **`tests/glass_trees/test_page_lists_merge.py`:** its side-by-side places fixture named a made-up page `studioSources`, now a real
  page, so the merged list held the name twice (2 red). The fixture's page is now `fixtureSourcesPlace`.

## Acceptance tests

- `OspreyFlow_Core/apps/pages/test/govuk/studio-sources.test.ts` (new): SN1 to SN8.
- `test/govuk/keyboard/studio-sources.spec.ts` (SN9) and `test/govuk/scripts-off/studio-sources.spec.ts` (SN10). Both run the walk
  `test/govuk/studioSourcesWalk.ts`: from `/studio`, Tab to "2 Sources", press Enter, then check the table, its row headers, its
  column headers, `aria-current`, and the page's whole tab order. It uses no mouse.
- `OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py` (new).

### Red

Committed as `a62880b25`, with no page, no route and no row ids. The log is `~/osprey-d246/studio/IS5b1-red.log`.

```
cd ~ && REPO=$HOME/away-studio2 nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'npm exec --workspace apps/pages -- vitest run test/govuk/studio-sources.test.ts; uv run --frozen pytest -c ../OspreyFlow_Build/pytest.ini -q ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_route_pins.py'
```

- vitest: **8 failed** (SN1 to SN8: the path is a 404).
- pytest: **5 failed, 37 passed**:
  - the real inputs;
  - the route listed once;
  - the forbidden-words plant (no template yet);
  - the two route-pin cases.

### Green

Commits `840f21fa4` (the page) and `4a75355ad` (the fallout).

- `studio-sources.test.ts`: **8 passed**. With `studio-frame.test.ts` and `places.test.ts`: **36 passed**.
- Keyboard runner: Default **21 passed**, GOV.UK **85 passed** (the SN9 and SN10 walks are among them).

### Planted faults (rule 15)

Run with `PLANT_WT=away-studio2 python3 ~/osprey-d246/studio_tools/plants_wt.py plants_is5b1`. It plants each fault, runs, and
restores. The output is in `~/osprey-d246/studio/IS5b1-plants.log`.

| Plant | Red |
| --- | --- |
| a column dropped | SN1 |
| an empty table drawn for none | SN2 |
| the read made with a null dataset | SN3 |
| the Conduit's refusal body (right, role) put in the page | SN4 |
| the failure drawn as empty | SN5 |
| the reader taking a source with no `id`/`name`/`location` | SN6 |
| … with no `legal_basis` | SN6 |
| … with no `handling` | SN6 |
| … with no `version` | SN6 |
| a read per row | SN7 |
| the module on the Default tree too (the Default tab changed) | SN8 |
| names drawn as plain cells, not row headers | both walks (2 failed) |

The plant that renamed the section's heading did not go red, and could not: a rename does not move the section, and the prefix still
matches. The real fault, the section moved to the end, is planted in the scenario test itself
(`test_the_section_moved_to_the_end_is_caught`), which passes.

### Checks

```
REPO=$HOME/away-studio2 nice -n 19 bash ~/osprey-d246/d246_ns.sh sh -c 'sh ~/osprey-d246/studio_tools/checks.sh ../OspreyFlow_Build/tests/glass_trees/test_govuk_studio_sources_scenario.py ../OspreyFlow_Build/tests/glass_trees/test_govuk_model_proposals_scenario.py'
```

| Check | Result |
| --- | --- |
| `npm test --workspace apps/pages` | **1312 passed** (61 files) |
| lint, typecheck, `no_react_check` | clean |
| pytest (first run) | **21 failed**, 882 passed: the two fallout files above |
| pytest (after the fallout) | **903 passed** |
| ruff | clean |
| keyboard | Default **21 passed**, GOV.UK **85 passed** |

## What was not done

- A source's page, governance, registering, *Add files* and screening lists: IS5b2, IS5b3, IS5b4 and IS5c1, as the brief scopes.
- **The Default twin** (owed for 0.7.5).
- The row's route (IS5b4's, by the brief).
- React's "Files added to the dataset" section (*Add files*, GOV.UK's GG3e upload) is not on this page. The brief names only the
  table, and INDEX.md gives *Add files* to IS5b4.
- **"The marking in the scheme's words":** the page shows the handling's `classification`, which is the handling scheme's own word
  (as React shows it). It does not read `GET /v1/handling-scheme`, because no label beyond the classification itself exists to show.
  If a later scheme gives a classification a separate label, this is the place to read it.
- The shared Studio files (`server/studio.ts`, `views/studioWords.ts`, the frame templates) are untouched. SN7's "the strip's read may
  be shared" is not taken up: sharing it would need a `Frame` field. The page makes one read beyond the frame's, as SN7 allows.

## Questions

INDEX.md names no owner's question for IS5b1. Both of the brief's were built as (a):
1. **One module for the list and, from IS5b2, a source's page** (`/studio/sources?source=`).
2. **SN is written from the React screen by this part** (decision 12).

**For the conductor (not the owner's):**
1. **The brief's refusal order is wrong** (see the fake above). IS5b2's brief already gives its routes the right then the dataset's
   gate, which is the real order. A fake should model FastAPI's own order: route `dependencies`, then the parameters as declared.
2. **The row keeps B1, B2, B3 and B13 beside SN's ids.** IS2d replaced MS's ids with MP's. Here the brief gives no word to drop the B
   ids, so they stay. The conductor may drop them when IS5b4 writes the route.
3. **The spec/08 place:** INDEX.md says SN goes after B and SL after SN. SN is there.

## What the Mac's verifier should look at first

1. `answerSources` in `test/govuk/studioSourcesConduit.ts` against `app.py:12603-12617`, `:2831-2848` and `:10612-10622`: the order,
   and the role check being `edit_pipelines` (`_STUDIO_ROLE_RIGHT[SOURCE_AUTHOR]`).
2. `readSources` in `views/studioSourcesWords.ts`: every field the table draws, and none read as a default.
3. The `test_studio_frame_scenarios.py` lookup change (`"## Scenario S —"`).

## Catch-up, 29 November 2026

A catch-up and self-review session on the server's build account (the owner's word of 29 November). Nothing pushed, nothing
merged into main.

- **Level with main at `ac0fb1d5e`**, through `away/IS2d` (level, with its catch-up and GS1's pin fix): `git merge
  --no-edit away/IS2d`, merge commit `69f95eb18`. **No conflicts.** Scenario SN sits directly after B, as the index says.
- **Tests and checks**, through `d246_ns.sh` at nice 19 from `~/away-cu-studio`:
  - GOV.UK Sources, GOV.UK frame, F1's places, HP: **64 passed**.
  - GOV.UK walks (Sources keyboard and scripts off, frame keyboard): **6 passed**.
  - `npm test --workspace apps/pages` (plain `TMPDIR`): **1362 passed, 3 failed**: BD26 (`boards-write.test.ts`), CS61
    (`case-views.test.ts`) and one `renewal.test.ts` case, none of them this part's, under load (other sessions were
    running on the machine). Alone, straight after: **74 of 74**.
  - lint, typecheck, `no_react_check`, ruff: clean. The brief's 15 pytest files with the SN and MP scenario files: **923 passed**.
  - `citation-check` (3457 files), `ui-words-check` and its test (8 passed), `design-check` and `colour_drift_check`,
    `route-coverage-check` (435, no drift), `test-file-coverage-check` (1325, no drift): all exit 0.
- **Review against the brief.** SN1 to SN10 each have a test. SN4 holds the four refusals to one sentence, and a dataset not
  the person's and one that does not exist byte for byte but for the nonce. The fake's refusal order was checked against the
  real route (`services/api/app.py`, `list_dataset_sources`): the right (route `dependencies`), then the dataset's gate
  (`StudioDatasetDep`, the first parameter), then the Source author role. The fake models that order; the brief's order
  (role before dataset) was wrong, as the report says. SN9's "table's links and *Register a source*": the brief itself defers
  both (the links are IS5b2's, the button IS5b4's), so the walk reaches the tab and the table. No "recipe" on screen; no
  folder walk; no fixed port.
- **Findings:** none needing a change.
- **Still open (the conductor's, as the report says):** the B ids on the row beside SN's, and the brief's refusal order.
