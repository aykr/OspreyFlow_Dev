# RM2b1 — a new rule's frame by GOV.UK form, saved and reopened as a draft: away report

An away build session on the server's build account, 29 November 2026, on the owner's word of that morning (the session that resumed
RM2a2 after a restart). Branch `away/RM2b1`, cut from `away/RM6`. Brief:
`drafts/reports-alerts:…/drafts_2026-11-28/reports_alerts/RM2b1.md`, both questions (a).

## What was built

On `/rules` (one row, one page module, `GET` and `POST`), two new views (`server/ruleDraft.ts`, `server/views/ruleDraftWords.ts`,
`tree-govuk/rule-draft.njk`):

1. **`&new=1`**: the dataset is chosen first, by a GET form of radios, from `GET …/rules/datasets`. That route needs `author_rules`, the
   place and an Author's level; any refusal of it is the unknown path's page, so a person who may not write a rule is drawn no form. Each
   offer whose *Make live* waits for a second person says so beside it.
2. **`&new=1&dataset=<id>`**: the frame of the sentence, as closed choices (rule 8):
   - the name;
   - the subject, from the dataset's model;
   - the severity;
   - who its alerts reach: the case's team, or each named team from `GET …/alert-teams`. Each team's member count is said beside it
     before anything is saved: "Its alerts will appear in Alerts, seen by the 2 members of Wing team and the home case's Authors."
     (Q1 (a));
   - how it runs: after commit, before commit, or on a schedule;
   - what a hit does before commit;
   - whose rule: this case or just me;
   - a schedule's frequency, hour and day.
   The dataset is said, and is never a choice.
3. **Save**: the frame's own checks come first, in an error summary with each message beside its blank: a name, an hour for a schedule, a
   day for a weekly one, and a hold only before commit. The page then sends exactly `SentenceRuleInput` with the blanks chosen and no
   condition (`POST …/rules/drafts`). A 303 opens the draft, which says "Saved as a draft. A draft never runs."
4. **`&draft=<id>`**: the draft reopened from the rules list (for its dataset) and `GET …/rules/{id}/draft`, drawn as saved, and saved
   again by `PUT …/rules/{id}/draft`, **always on the rule's own dataset**, whatever is posted.
5. **Refusals of a save** are the page's own sentences, matched on the route's code: a team gone (`unknown_team`), the whole deployment
   (`sentence_refused`), a dataset changed (`rule_dataset_fixed`), a change refused (`rule_change_refused`), and any other 422. The
   level's or the right's 403 is "Only an Author of this case who may write rules can save a rule." Any other refusal is the unknown
   path's page.

Goldens: `page_goldens/rule_draft_routes.py` (route id `rule-draft-routes`). Every route above runs for real, including the whole of
`_save_rule_draft` and the real BPMN/DMN codec, over a new **`page_goldens/rule_store.py`**. That store is an in-memory
`TypologyRuleStore` modelling the real one's reach, case and refusals (retired, dataset fixed, waiting for a second person) in its own
order and words. It is the base the later RM2b parts extend. Each refused save is a world of its own, because a refused write still
moves its golden file's sequence on.

## Red, then green

- Page test, red (`d246_ns.sh npx vitest run --root apps/pages test/govuk/rule-draft.test.ts`): **10 failed, 1 passed**. RU48 (no
  token) passed already, through the service's own check.
- Scenario test: red on the row ids until they were moved.
- The draft goldens' checks, each red at its call site:
  - the dataset store answering every case's datasets as this case's (`InMemoryDatasetStore.chosen_of_case`): a dataset outside the case
    is offered;
  - the rule store reading across cases (`MemoryRules.get_listed`): another case's draft is read through this one;
  - a store that forgets a rule's dataset: the 409 `rule_dataset_fixed` goes, and the refusal check finds it.
  A first plant for that last check, removing the store's own dataset check, did not go red, because the route checks the dataset itself
  before the store (`_save_rule_draft`: "Refused before anything is written"). That proved the route, not the check, so it was replanted
  where the dataset comes from.
- Green: `rule-draft.test.ts` **11/11**; keyboard and scripts off **11/11** (RUK7, RUO4 new); the draft goldens' checks **6/6**.
- The fuller run:
  - pages suite **1,464 of 1,467**: the two pre-existing traversal probes, and `case-views.test.ts` CS61, which fails only under the
    whole suite's load and passes alone;
  - lint, typecheck, the build's own typecheck, no-React and ruff: clean;
  - pytest **864 passed**;
  - `design-check` exit 0.

## Review against the brief (as the line's verifier would)

| Point | Finding |
| --- | --- |
| Each acceptance case has a test | 1 → RU39 (its plant: the token never in the body); 2 → RU40 (its plant: the dataset never offered, a posted one never sent); 3 → RU41; 4 → RU42; 5 → RU43; 6 → RU44; 7 → RU45; 8 → RU46; 9 → RU47; 10 → RU48; 11 → RU49 with RUK7 and RUO4. |
| A test proves the real call site | The save's checks, the deployment refusal, the team refusal, the dataset check and the codec are the app's own. The case's datasets are the real `InMemoryDatasetStore`'s. The rule store is a stand-in modelling the real one's refusals; its plants are at its own reads. |
| Every read and write has an access-control case | Datasets: RU44, RU47. Teams: RU45. Draft read: RU46. Writes: RU47, RU48. |
| A refused read is the 404 page byte for byte | RU46 and RU47 compare with `/nothing-is-served-here`. |
| A hidden item and a missing item answer alike | Another case's draft and one not there: the same page (RU46) and the same route answer (`reading` golden). |
| Citations moved | `app.py`: datasets :16836 → **:16881**; drafts :16947 → **:16992**; `PUT` :16977 → **:17022**; `GET …/draft` :17007 → **:17052**; the save's refusals :16876-16912 → **:16920-16956**; the 409s :3297-3309 → **:3329-3341**; the deployment-scope check :16336-16343 → **`_authorize_sentence_scope`, :17222**. `sentences.py`: `RuleSentence` is still :284; `dataset_id` "chosen first and never changed. Required to save a draft" is at **:381-383**; `SentenceTeam` etc. are at :245-262. `domain.py`: `AlertTeam.member_count`'s words at **:1927**. |
| New folder-walking test | None. The scenario file's row is proposed again (`scan_rows/RM2b1.tsv`). |
| Fixed port | None. |
| Scenario placement | RU39–RU49 are inside RU, after RM6's rows. |

**Findings (the brief against the routes):**
1. **Case 6, "a reader offered one dataset of two", cannot hold.** `GET …/rules/datasets` offers **the case's** datasets
   (`chosen_of_case`) to every Author of the case alike; the gate is the level, not the reader. The test proves what the route does
   instead: only the case's own sources and composites, never a drawn one or another case's. Written into the scenario.
2. **Case 7, "a reader in no team: no named team offered", cannot hold as written.** The teams route offers every team to whoever holds
   `author_rules` or `deploy_rules`, member or not; it shows no team only to a reader who does neither and leads none. The test proves
   that the teams offered are the route's alone.
3. **Q2 (a) cannot be offered even to an administrator.** The draft save refuses the whole deployment for everyone, at every save
   (`sentence_refused`: "a rule for the whole deployment is converted per dataset"). The deployment scope is therefore offered to no one
   on this form, and a hand-posted one is refused in the page's own words. If the owner wants an administrator to save a
   whole-deployment rule as a draft, that is a Conduit change (the owner's).
4. **Case 8's "another author's draft" is readable**: `GET …/draft` is a Viewer's read of any rule of the case. Only another case's draft
   (and a missing one) is refused, and that is what RU46 proves.
5. "When a screening list refreshes" is not offered yet. It needs a screening-list relationship naming the list, which is RM2b2's blank.

## Gaps in a test (listed, not built)

- No census of `RuleDatasetOffer`, `AlertTeam` or the draft's `RuleVersion` on this page. Only the fields drawn are read; their
  strictness is tested only by the shapes the reader checks.
- No link to `&new=1` from the inventory yet: the entry point waits for the editor's closing part (RM2b4), which closes the row. Reached
  by its address, it works for an Author and is the unknown path's page for anyone else.
- A draft whose sentence already has conditions (RM2b2's) would lose them when saved again here: this form sends `conditions: []`. RM2b2
  must carry the conditions through this form, or own the save.
- The 409 `rule_change_refused` and the `invalid` sentence are matched, but no golden records them reached by the page.

## What was not done

Conditions, the preview (RM2b2), test, make live, the second person (RM2b3), retire, change, import and BPMN (RM2b4).

## Questions

None of the owner's kind beyond finding 3, which is recorded: the page offers nothing the route would refuse, and it removes nothing an
ADR requires. Q2's intent, an administrator saving for the whole deployment, would be a Conduit question.

## Diffs for the owner

None.

## Catch-up, 29 November 2026

A review session on the server's build account, on the owner's word of 29 November 2026. It worked alone, in the worktree
`~/away-rv-rules`, branch `catchup/rules`. It did not build this part, and read it as a stranger would, against its brief.
It made no push, no rebase and no change to main.

**Level with origin/main at `28979a5de`.** The session merged main, then `catchup/reports`, then the six tips (`away/RM2b4`,
`away/RM3b`, `away/RM4b2`, `away/RM1f`, `away/GR4d2`, `away/GR6a2`). Every one of the sixteen parts is in the branch. Main
moved during the session to `7a256e323` (CO3m: model administration, ten files, none of this unit's); that was not merged, so
every test below ran on one tree. The merge conflicts and how each was resolved are in `RUL_UNIT_REPORT.md`.

**Tests.** All of them ran on the unit's final tree, through `~/osprey-d246/d246_ns.sh` at nice 19, from the worktree's
`OspreyFlow_Core` with `REPO=~/away-rv-rules`:

| Run | Result |
| --- | --- |
| The page service's whole suite (`npx vitest run --root apps/pages`) | 1,662/1,665. The three reds are main's own: the traversal probe in `foundation.test.ts`, `assetsTraversal`, and `case-views` CS61. |
| Every `keyboard/` and `scripts-off/` spec (`npm run test:keyboard:govuk`) | 130/130 |
| `pytest` on all of `tests/glass_trees` and `tests/harness/test_pages_setting.py` | 2,708 passed, 24 skipped. Before the fixes, one red: RM2a2's old path. |
| `npm run typecheck`, `npx eslint apps/pages` | both exit 0 |
| The six checks (citations, UI words, design, colour drift, route coverage, test-file coverage) | each exit 0 |
| `scripts.page_goldens --check` | every route as it answers now, after RM1f's `me-route` fix |

The unit's commands, its shared files and every question are in `RUL_UNIT_REPORT.md`.

**Its own checks, after this part's fixes:** `rule-draft.test.ts` 11/11 after both fixes.

**Reads by an event's end (the analytics store's leak, fixed in the next release):** none. **Not held.**

**Findings.** Each is sorted into one of four kinds:
1. a fault in behaviour;
2. a security or access finding;
3. a gap in a test;
4. a question for the owner.

Each fix was shown red at its real call site first.

- **Kind 2, fixed:**
  - A new rule's frame posted with a dataset the route's offer did not hold (typed by hand: a drawn dataset, another case's)
    was sent to `POST …/rules/drafts` (`ruleDraft.ts:302-310`).
  - It is now the unknown path's page, and nothing is sent.
  - Red first in RU43. The page had posted `ds-drawn`.
  - Where the offer read itself is refused (a reader below an Author), the route's refusal is still the one said, as RU47
    and the brief ask.
- **Kind 1, fixed:**
  - `?problem=` and `&done=` looked up any key an object has of its own (`ruleDraft.ts:148`, `:216-217`).
  - Red first in RU40.
- **Kind 1, open:** a known `done` word in a link (for example `done=approved`) still prints its message on any rule. A
  message held once in the session would close this.
- **Kind 3:**
  - `list_required` is not matched (`problemOf`).
  - `rule_change_refused` and `dataset_required` are never reached through the page.
  - `MemoryRules.get_listed` leaves out the deployment-wide rules.
  - RUK7 moves by `.focus()`, not by Tab.
- **Kind 4:** **RUL-Q6:** where the offer read is refused, the page still sends the posted dataset and any `team:<id>`, and
  the route refuses. The options:
  - (a) keep it, as the brief's RU47 asks;
  - (b) the page stops and sends nothing.

  I recommend (a). The builder's findings 1, 2 and 4 (cases 6 to 8 as written, and the deployment scope offered to no one)
  stand as recorded.
