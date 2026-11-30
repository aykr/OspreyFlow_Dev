# The Studio's GOV.UK briefs: index (away drafting session, 28 November 2026)

Written on the owner's rulings D295 and D297 (28 November 2026: every screen is a GOV.UK page for 0.7.0), in worktree
`~/away-d-studio`, branch `drafts/studio`, read at `fa7861f67`. The source is `GOVUK_GAP.md` §7 (from
`drafts/gap-2026-11-28`; it is not on main yet), for streams F1, S1, S3 and S4. **S2 (Pipelines) is left for later**, as
the brief asked. Every brief is a draft with no row. Each proposes its `slices.tsv` row in full, and `slices.tsv` is not
edited. Every brief builds the GOV.UK page only, scripts off and by keyboard. Every read has its access-control case
(rule 4), and every planted fault is at the real call site (rule 15).

## The briefs, in order, and what each waits for

| Stream | Brief | What | After | Closes the row |
| --- | --- | --- | --- | --- |
| F | [F1](F1.md) | A page names its own Studio place (and Admin section); `PLACES` keeps ids and labels | nothing | — |
| S1 | [GS0](GS0.md) | The Studio frame on the GOV.UK tree, the first page both trees serve | F1 | — (`studio-frame` closes when its places are pages: see note 1) |
| S1 | [GS3](GS3.md) | Releases on the GOV.UK tree | GS0 | `studio-releases` |
| S1 | [GS2](GS2.md) | The dataset map on the GOV.UK tree | GS0, GS3 | `studio-dataset-map` |
| S1 | [GS1](GS1.md) | The Model step on the GOV.UK tree | GS2 | `studio-model-text` |
| S1 | [IS2d](IS2d.md) | Proposed link types, accept and decline by form, at `/studio/model/proposals` | GS1 | `studio-model-proposals` |
| S3 | [IS5b1](IS5b1.md) | Sources: the registered sources table | GS0, F1 | — |
| S3 | [IS5b2](IS5b2.md) | One source's page: profile, lineage, Re-profile, refresh by form | IS5b1 | — |
| S3 | [IS5b3](IS5b3.md) | A source's governance and default marking by form (SE2's rule) | IS5b2, **GG4d** | — |
| S3 | [IS5b4](IS5b4.md) | Register a source as steps; *Add files* linked to GG3e's form | IS5b3, **GG3e** | `studio-sources` |
| S3 | [IS5c1](IS5c1.md) | Screening lists as this dataset sees them; subscribe by form | IS5b4 | — |
| S3 | [IS5c2](IS5c2.md) | Screening lists managed: import from the ingest folder, refresh, schedule, own rows | IS5c1 | `studio-screening-lists` |
| S3 | [IS5f1](IS5f1.md) | Connect: a draft's connector, source, marking and legal basis, with the rights tip; round 2 the upload | IS5c2, **GG4d**, **GG3e** | — |
| S3 | [IS5f2](IS5f2.md) | Profile | IS5f1 | — |
| S3 | [IS5f3](IS5f3.md) | Deduplicate: the key on Connect's form (no route of its own) | IS5f2 | `studio-connect` |
| S4 | [CK1](CK1.md) | Load rules (the Checks step) | GS0, F1 | `studio-checks` |
| S4 | [IS5e1](IS5e1.md) | Publish: Deploy as vN, Deploy and run now, Run now | CK1 | — |
| S4 | [IS5e2](IS5e2.md) | A deployed pipeline's schedule | IS5e1, **GG4d** | — |
| S4 | [IS5e3](IS5e3.md) | *Reopen for editing* | IS5e2 | `studio-publish` |
| S4 | [IS5d1](IS5d1.md) | The Runs place: runs by day as a table | IS5e3, F1 | — |
| S4 | [IS5d2](IS5d2.md) | A load's revert: the operator's command shown, to whoever may revert | IS5d1 | `studio-runs` |
| S4 | [IS5d3a](IS5d3a.md) | Analyst promotions: list, details, decide | IS5d2 | — |
| S4 | [IS5d4](IS5d4.md) | Merge a drawn dataset, with the rights check | IS5d3a | `studio-runs-drawn-merge` |
| S4 | [IS5d3b](IS5d3b.md) | A removed case's layer: merge (a grant by a button press) or delete | IS5d4 | `studio-runs-promotions` |
| S4 | [IS5d5](IS5d5.md) | External orchestration: owned externally and the quota; **the job file is O1** | IS5d4, IS5e2 | `studio-runs-external-orchestration`, only under O1 (a) |
| S4 | [IS5g1](IS5g1.md) | Verify as tables (the scripts-off half) | IS5d5 | — |
| S4 | [IS5g2](IS5g2.md) | Verify's graph, Sigma through GG2a's module; **merges after WS4b** | IS5g1, **GG2b**, **WS4b** | `studio-verify` |

Waits from outside these streams are in bold. GG4d brings `PATCH` to `apps/pages/server/conduit.ts:28`. GG3e brings the
page-side upload streaming. GG2b and WS4b bring the graph module and decision 9. S1, S3 and S4 run beside each other
after F1 and GS0. The Studio's shared files (`server/studio.ts`, `views/studioWords.ts`, the frame templates) are edited
only by S1 and by one additive `Frame` field in IS5d1, after S1.

**Note 1, for the conductor: the `studio-frame` row.** It closes when every place is a page of the GOV.UK tree:
- Model (GS1) and Releases (GS3);
- Sources (IS5b1) and Runs (IS5d1);
- Pipelines (IS4a, stream S2).

Proposed: whichever of IS4a and IS5d1 merges last writes `/studio` as the row's route. Neither brief can know which that
will be, so the conductor adds the step to the later one's round.

**Splits and changes from the paper, each read against the code.**
- **IS5d3** is split into IS5d3a and IS5d3b, because React's file holds a removed case's layer too.
- **IS5b4** is registration, not an upload: React's *Add files* is GG3e's documents upload.
- **IS5c2's** import names a file in the ingest folder; it is not an upload.
- **IS5e3** is *Reopen for editing*: the paper's "load rules" are CK1's screen.
- **IS5d2** needs no route: React shows the operator's command, not a button.
- **IS5f3** needs no route: the key is a field of the Connect draft.
- **IS5g1** waits on no node drawer (IS4b): React's Test is pipeline-level.

## Scenario sections in `spec/08`: where each goes

None goes at the end of the file:
- GS0, GS3, GS2 and GS1 edit Scenarios S, DM and MS in place;
- MP goes after MS;
- SN goes after B, SL after SN, and CN after SL;
- CH goes after C, PB after CH, RN after PB, RP after RN, DW after RP, XO after DW, and VF after XO.

IS4a (cut) puts its section after DM. GA1a and GG3a are ruled to go after TS and BD. The conductor confirms no other part
in flight names B, C or MS.

## Default twins owed for 0.7.5 (for `DEFAULT_TWINS_0.7.5.md`; the conductor's to add)

IS2d, IS5b1, IS5b2, IS5b3, IS5b4, IS5c1, IS5c2, IS5f1, IS5f2, IS5f3, CK1, IS5e1, IS5e2, IS5e3, IS5d1, IS5d2, IS5d3a,
IS5d3b, IS5d4, IS5d5, IS5g1 and IS5g2.

GS0 to GS3 owe none: their Default pages exist. F1 owes none: it builds no page.

## For the owner

**O1. The orchestrator's job file (IS5d5): a decision record's requirement that would be deferred, and scope a user
sees.** React's Runs screen downloads a generated Airflow job per pipeline
(`apps/workspace/src/ingest/runs/ExternalOrchestration.tsx:44-62`, :116-122). Your ruling of 20 November ("becomes the one
neutral job file", RULINGS.md:885-886) is ADR-141 Amendment 2 point 3 (`spec/06_DECISIONS.md:41429-41436`):
- one neutral YAML file for the **whole dataset**, naming the run route;
- "No generated Airflow job";
- "Outside tools are given only the whole-dataset job".

That run route is the whole-dataset load, **X3, accepted and unbuilt**. So a GOV.UK page cannot offer the decided file
until X3 is built, and offering React's file would go against the decision.

- **(a) Recommended.** IS5d5 builds the quota and *owned externally*, and offers no job file. X3 is ruled after 0.7.0.
  The row closes through a part-of-function parity line, drafted in
  [IS5d5_PARITY_LINE.diff](IS5d5_PARITY_LINE.diff) (it applies to this tree), after which IS5d5 writes the row's route.
  The neutral file is built with X3.
- **(b)** X3 joins 0.7.0 (IS6b, the whole-dataset load with its Conduit run route and the file's schema), and IS5d5's
  job file follows it. This adds a Conduit part and its stream.
- **(c)** An interim file per pipeline, naming `POST /v1/runs`. It needs an amendment to ADR-141 Amendment 2 point 3,
  whose test is red on a file that names a pipeline. Not recommended.

**O2. The upload through the page service (IS5f1, round 2): already with you as GG3e's question 3** (security: it moves
the anti-forgery boundary for an upload path). IS5f1 adds `ingest/source-files` to whatever function you rule for GG3e. No
new question. Recommended: GG3e's own (a). Until it is answered, IS5f1 round 2 stops, and round 1 does not wait.

**O3. Plan scope beyond parity: not drafted, as the brief asked.** None of these is in the React Studio today
(`GOVUK_GAP.md` §3.2), so none is needed for `govuk_tree_state()` to read `complete`.
- **X3, the whole-dataset load** (IS6b: started in the Studio and by an outside scheduler, its report, the neutral job
  file). It is tied to O1.
- **X4, "use it only" with the hold** (IS4f, stream S2's).
- **X6, the model's make-live, versions and revert, and reference lists** (IS2c1, IS2c2). Model's GS1 leaves them out.
- **X7, types per dataset** (and whether IS2b1, the inspector's *Define a link type*, falls under it).

Options for each: (a) after 0.7.0, (b) in 0.7.0 as its own parts. **Recommended: (a) for all four**, with X3 decided
together with O1. Each, if wanted in 0.7.0, gets its brief from a later drafting session.

No other question in these briefs is of the owner's kind. No security finding was found that needs his word (see below:
one was checked and set aside).

## Every other question, answered (a), and why

- **F1:**
  - a place is said on the page's module, riding on the union-merged `pageList.ts`, so there is no new list to drift;
  - the Admin half is the field alone, so that AD3c edits no shared file.
- **GS0:**
  - one module serves both trees, so its reads and refusals are written once;
  - `/studio/*` reaches `pages` on a GOV.UK deployment once `/studio` is listed, and is answered as unserved, with no
    GOV.UK link pointing there;
  - the enhancement module is loaded for the select, and nothing needs it.
- **GS3:** `webkitdirectory` is kept, as the Default page proves it with scripts off.
- **IS2d:**
  - its own path, because two rows may not share one;
  - the decision form is its own confirmation, as React's is.
- **IS5b1:**
  - one module for the list and a source, because one id may not be two pages;
  - SN is written from React (decision 12), because the row's B ids speak of ingest.
- **IS5b2:** no confirmation to pause, since Resume undoes it.
- **IS5b3:**
  - the markings offered are at or below the reader's clearance; this narrows what is offered, never what is allowed;
  - the rights words are the route's, all of them.
- **IS5b4:**
  - registration, not an upload, read from the code;
  - the steps' answers go in hidden fields, being small and re-judged.
- **IS5c1:**
  - SL is written from React. The paper's C2 is Scenario C's KYC row, which would not give this screen one;
  - it has its own path.
- **IS5c2:**
  - no upload, as React has none;
  - `dataset` and `use` are never sent, as React does, which keeps real data (rule 9) off the form.
- **IS5f1:** "add another" is a submit button that redraws and saves nothing.
- **CK1:**
  - CH is written from React. C1 and C3 are an AML journey's, not this screen's;
  - the build is IS5.
- **IS5e1:**
  - a long run is waited for, as React waits for it;
  - no confirmation, as React.
- **IS5e2:** Advanced (cron) is kept: a schedule's notation, not an expression language over data (rule 8).
- **IS5e3:**
  - Reopen, since the load rules are CK1's;
  - the banner says that the deployed version keeps running.
- **IS5d1:**
  - cells are links;
  - the runs are one additive `Frame` field, not a second read.
- **IS5d2:**
  - React's "<your username>", because `/v1/me` has no username and the page reads no token claim;
  - no command when the rights are unknown, as React.
- **IS5d3a:** RP is written from React. Rule 5 does not arise, since approving is the human act.
- **IS5d4:**
  - the rights check is the sheet's own `checks`, said beside each item, and the target list is the route's;
  - the dry run is held in `staging.ts`.
- **IS5d3b:**
  - it follows IS5d4, to reuse the sheet;
  - a grant left open is the Conduit's to time out, and Cancel is on every step.
- **IS5d5:** XO is written from React, less the download.
- **IS5g1:**
  - not after IS4b;
  - the report is rendered in the POST's response, since nothing keeps it.
- **IS5g2:** read-only, as React's dry-run picture is.

**The paper lists the screening, checks and Runs sub-row scenarios as the owner's to rule** (§1 item 9). These briefs
answer (a) instead: each part writes its scenario first from the React screen, as decision 12 asks and as IS5a, IS3 and
IS2a did. None of these is a security, permission or decision-record question. The owner may still rule C1, C2 and C3
for Scenario C, and nothing here depends on that.

## Findings for the conductor (not the owner's)

1. **The gap paper's line numbers have moved:**
   - the proposals routes are at `app.py:12135-12221`, not :12083 to :12152;
   - Checks' GET is :14109 and PUT :14133. The paper's :14058 is Verify's preview;
   - the sources routes are :12603 to :13179. The paper's :12552 and :12569 are inside the release import.
2. **A scout's possible existence oracle, checked and set aside.** A non-Author's 403 `not_an_author` on a promotion
   (`app.py:11468-11480`) does tell them a promotion exists. But the list route (:11422-11455) already shows every
   promotion within their clearance to anyone holding `review_promotions`, so it reveals nothing new (rule 3 holds).
3. **The Verify route's docstring contradicts its body.** It says "No persistent write of any kind happens here"
   (`app.py:14021`), yet calls `mark_verified` (:14042-14044), which Publish gates on. Proposed as a backlog row, a Conduit
   doc fix. IS5g1 treats Test as a POST because of it.
4. **React's rights mismatches on a source's page**, for a React backlog row:
   - *Edit governance* is gated on `edit_pipelines` alone, where the route also needs `add_ingest_files`
     (`SourcePage.tsx:237`; `app.py:12965-12968`);
   - the default marking is gated on `publish_pipelines` alone, where the route also needs `add_ingest_files` and the Source
     author role (`edit_pipelines`).

   The pages word all the route's rights (IS5b3).
5. **`ExternallyOwnedInput`'s docstring** says "and the version it runs", and the schema holds only `client_id`
   (`packages/schemas/operations.py:57-64`). A doc fix.
6. **No React keyboard case** presses Connect's "Create draft" or "Continue to Profile", or Publish's "Reopen for editing"
   (rule 13). The GOV.UK parts add them. A React backlog row could add them there.
7. **Pins the twins change:**
   - `test/govuk/help.test.ts:466-472` (HP7) pins each page to one tree;
   - `test_studio_frame_scenarios.py`, `test_dataset_map_scenario.py` and `test_model_step_scenario.py` pin their rows to the
     Default tree and an empty route.

   GS0, GS3, GS2 and GS1 change these, each with its planted fault.
8. **Every GOV.UK Studio part after F1 lists its page in `pageList.ts` and `routes.yaml` (both union) and edits its own
   FUNCTIONS row.** No part edits `studioWords.ts`' `PLACES` again (F1's check).

## Left for later

- **Stream S2 (Pipelines):** IS4a (cut), IS4b, PV1, IS4d, IS4c, IS4h, IS4e, IS4g1, IS4g2, IS4m1, IS4m2 and PV2. IS4a is the
  one that names the Pipelines place under F1.
- **IS2b1** (stream G2's: *Define a link type* from the inspector).
