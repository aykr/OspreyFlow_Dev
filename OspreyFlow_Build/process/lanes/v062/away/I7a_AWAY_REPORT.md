# I7a · away report: the page service's keyboard coverage test and its append-only table

Built 29 November 2026 by an away build session on the server's build account, working alone, in `~/away-graph3`, branch
`away/I7a` from `origin/main` at `cb78fbec1`. Brief: `drafts/graph-rest`,
`OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-29/graph_rest/I7a.md`. Nothing pushed, merged or rebased; main not
touched; no container started. May merge before WS4b (the brief and INDEX: "merge first").

## What was built

1. **`OspreyFlow_Core/apps/registryScan.ts`** (new): the text scan both coverage tests use.
   - `assertedNamesIn` moved here from `apps/workspace/keyboard/registryCoverage.test.ts`, which now imports it (question 2 (a)).
     One widening, in the shared `const` reader only: a `const`'s string value may now hold a hyphen (`[\w-]+`, was `\w+`), which an
     action id needs. A registry name never has one, so the workspace's results are unchanged; its 74 cases pass.
   - `coveredIdsIn` (new): the `(registry, id)` pairs a spec proves with `registerCovered`. Each argument is a literal or a string
     `const` declared once. Anything else is returned as unread, never read as unproved.
2. **`apps/pages/test/govuk/keyboard/pageRegistries.ts`** (new, append-only, one entry to a line): `PAGE_REGISTRIES` (the registry
   names a GOV.UK page offers any id of) and `NOT_YET_OFFERED` (`{ registry, id, by }`, `by` a `slices.tsv` id or `unowned`).
   **Empty on main**, as the brief says: no GOV.UK keyboard spec on main names a registry id.
3. **`apps/pages/test/govuk/keyboard/registryCoverage.test.ts`** (new, vitest). One function, `checkPageRegistries`, holds (i) to
   (iv), plus three more faults: an id listed twice, an id listed or proved that the registry does not declare, and a registry tabled
   but not declared. The planted cases and the real-folder case both call it, so each fault is planted at the real call site. It also
   checks that `slices.tsv` is really read (more than 50 ids, `GG2b` among them). Without that check, a moved path would make every
   owner fail and not say why.
4. **`globalSetup: "../../../provedActions.ts"`** in `apps/pages/test/govuk/playwright.config.ts`, with a comment that is true on
   main. The spine's line is the same, but its comment names GG2b. Whichever merges second keeps one comment.

## Red, then green

All commands run from `OspreyFlow_Core`, through `REPO=~/away-graph3 bash ~/osprey-d246/d246_ns.sh …`, at nice 19.

- **Red before anything existed:** `npm exec --workspace apps/pages -- vitest run test/govuk/keyboard/registryCoverage.test.ts`.
  The file failed to import (`registryScan.js` and `pageRegistries.js` absent): `1 failed`, no tests.
- **Red on case 8 alone, with the scan and table in place but no `globalSetup`:** `1 failed | 11 passed (12)`, with
  `AssertionError: test/govuk/playwright.config.ts names no globalSetup, so assertAllCovered there refuses to run`.
- **Green:** `12 passed (12)`. The real case says `test/govuk/keyboard: 0 registries held in pageRegistries.ts`.
- **Workspace unchanged:** `npm exec --workspace apps/workspace -- vitest run keyboard/registryCoverage.test.ts`: `74 passed (74)`.
- **The config still runs:** `npm exec --workspace apps/pages -- playwright test --config test/govuk/playwright.config.ts
  keyboard/help.spec.ts`: `4 passed`.
- `npx tsc --noEmit` passed with no output. ESLint ignores these four paths ("no matching configuration"); that was already so for
  `apps/pages/test` and `apps/*.ts`.

**Planted faults (rule 15).** Each was applied to the real code with `perl`, run, and the file restored from a copy (`cmp` confirmed
the restore):

| # | Fault planted | What went red |
| --- | --- | --- |
| 1 | the scan reads comment text (`withoutComments` skipped) | case 1 |
| 2 | the scan reads literals only | case 2, and 8 more cases that use the spine's `const` shape |
| 3 | only "listed" is checked (no both-ways check) | case 3 |
| 4 | the listed ids are walked, not the registry's | case 4, and the cross-registry case |
| 5 | the owner's name is not checked | case 5 |
| 6 | unread `assertAllCovered` arguments are dropped | case 6 |
| 8 | the `globalSetup` line is removed | case 8 |

## Files touched

- New: `OspreyFlow_Core/apps/registryScan.ts`, `apps/pages/test/govuk/keyboard/registryCoverage.test.ts`,
  `apps/pages/test/govuk/keyboard/pageRegistries.ts`.
- In place: `apps/pages/test/govuk/playwright.config.ts` (one setting and its comment) and
  `apps/workspace/keyboard/registryCoverage.test.ts` (the function replaced by an import).
- No spec edit. `spec/02_GLASS_FRONTEND.md` does not restate I7 for the page service: neither `registryCoverage` nor
  `assertAllCovered` appears in it. The brief says no edit in that case.

## Shared lists added to

**`pageRegistries.ts` is a new append-only list** (its two arrays, one entry to a line). The brief proposes it for
`test_page_lists_merge.py`'s union-merged lists and `.gitattributes`. That is the conductor's word, so **neither was edited**.

## Built to (a), for the owner to confirm

1. The test holds only the registries a GOV.UK page offers (question 1 (a)).
2. The scan was moved to `apps/registryScan.ts` (question 2 (a)).
3. The spine's `NOT_OFFERED_LIVE_ACTIONS` is left where it is (question 3 (a)). Its rows are added to the table when the spine merges.

## Review as a stranger: gaps and what was not checked

- **"Offered" means proved by some spec in the folder, not per page.** If one page proves an id and another page with the same
  registry does not offer it, the table cannot list it. The spine's live page and saved view both offer `CANVAS_ACTIONS` subsets, so
  the part that first tables `CANVAS_ACTIONS` must list only the ids no GOV.UK page proves.
- **Case (iii) accepts only `slices.tsv` ids.** The 29 November drafts (GG2h3, GG3h and others) are not rows yet, so a part listing
  an id for one of them must wait for the row to be cut, or list it `unowned`. This is built as the brief says. **For the
  conductor:** cut the draft rows before the graph parts add table rows.
- The full `npm test --workspace apps/pages` and the brief's pytest list were not run. The brief says to run only the part's own
  files while building.
- Nothing of the owner's kind.

## Catch-up, 29 November 2026

Reviewed in unit GRAPH2 (`catchup/graph2`), level with `origin/main` at `7a256e323` (nothing to merge from it), with the reviewed
spine `catchup/graph` (`4f9e3c677`) and every GRAPH2 tip merged in: `away/GG3i` (which carries GG2f3 and GG3h), `away/SE9l`,
`away/I7a` and `away/GG2h2`. Every command was run from `OspreyFlow_Core` through `d246_ns.sh` at nice 19.

- Its own tests: `apps/pages` `test/govuk/keyboard/registryCoverage.test.ts`, 12 passed. The workspace's
  `keyboard/registryCoverage.test.ts`, 74 passed. Both also pass on `origin/main` with only I7a and SE9l merged in, so it can merge
  on its own.
- The `globalSetup` comment is I7a's, and is kept once after the merge with the spine.
- Fixed: nothing in this part.
