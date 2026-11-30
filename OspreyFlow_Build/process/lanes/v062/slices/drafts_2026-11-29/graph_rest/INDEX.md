# Away drafting session of 29 November 2026 (graph_rest): the rest of streams G, G2, C, D, A, X and P of the GOV.UK gap paper

**Status: done.** Every named part is briefed or answered in writing: **20 briefs in 20 files**, with GR1g and GG3f each
split in two (GR1g1 and GR1g2, GG3f1 and GG3f2). **GG2d2 gets no brief**, because its condition does not hold (below).
I7a gets a brief because it is neither built nor merged under another name (below).

Written by an away drafting session on the server's build account, on the owner's word of 29 November 2026, in
`~/away-dgraph`, branch `drafts/graph-rest`, cut from `origin/main` at `cb78fbec1` (the merge of SE4c). The parts and their
order are from the gap paper (`drafts/gap-2026-11-28`, `GOVUK_GAP.md` §3.1, §3.3, §3.4 and §7). Facts about work built
away were read on the away branches with `git show` and from read-only snapshots of them:
- `away/GG2g4`, the graph spine GG2b to GG2g4;
- `away/GG2f1` and `away/GG2f1a`;
- `away/GG3c`, `away/GG3e`, `away/GG4f2`, `away/GR1f3`, `away/GR3b1` and `away/AD3e2`.

Nothing was pushed, merged or rebased, and main was not touched. No row was added to `slices.tsv`; each brief ends with
its proposed row. No product code was written, no test was run and no container was started. All data named is
synthetic, and the client is not named.

Not edited: the Makefiles, `ci.yml`, `spec/06_DECISIONS.md`, `ADR_RESERVATIONS.md` and `PARITY_EXCEPTIONS.yaml`. **No
part, as recommended, needs a decision record or a parity-line diff.** The two that could (P1 (b) and F2 (b)) say so,
and no diff is written unless the owner chooses that option.

## Answered first

- **I7a: not built, and not merged under another name.**
  - No `registryCoverage.test.ts`, `assertedNamesIn` or `ALL_REGISTRIES` import exists under `apps/pages` on main or on
    any `away/*` branch.
  - No pages Playwright config names a `globalSetup` on main.
  - The nearest thing is inside **GG4e2's cut row** (`slices.tsv` row 166, not built), which makes
    `test/govuk/keyboard/registryCoverage.test.ts` for `BOARD_ACTIONS` alone.
  - So I7a is briefed, to merge first. GG4e2 then adds its row to I7a's table instead of making the file (a conductor's
    edit to GG4e2's words at cutting).
- **GG2f3: the condition holds, so it is briefed.** GG2b says a saved view past the cap only in words, ending "None of
  these has a page in this service yet." (`away/GG2b`'s `savedViewWords.ts:63`). GG2e1 does the same on the live page.
  Neither offers the workspace's two working ways out (*Save as a view* by types and window; *Try again*).
- **GG2d2: the condition does not hold, so there is no brief.** GG2e2, built on the spine, already draws GG2d's Matrix
  over the live store: `modules/graph/liveMatrix.ts`, with selection both ways and the strength and rarity sort
  (`away/GG2e2`'s report, items 20 to 28; spec/08 GW's GG2e2 paragraph on `away/GG2g4`). One caveat comes from GG2e2's
  own report: the 50,000-item redraw is not measured. That is GG2e2's to show on the Mac, not a new part.

## The parts in build order by stream

**Size:** S is one round, M one or two. **"After WS4b"** means the row may be built meanwhile but merges only after
WS4b (decision 9, or through an `after` that does).

| Stream | Brief | What | Waits for | Size | After WS4b? |
| --- | --- | --- | --- | --- | --- |
| shared | [I7a](I7a.md) | The page service's keyboard coverage test, with an append-only table of each offered registry's not-yet-offered ids | nothing | S | no: **merge first** |
| security | [SE-PF](SE-PF.md) (row **SE9l**) | The pathfinder's audit row names its case (`app.py:9280-9285`), red first | nothing; **the owner's S1** | S | no |
| G | [GG2f1b](GG2f1b.md) | *Add to the case's graph* on a search hit, scripts on and off (the owner's split of GG2f1) | GG2f1a, GG3a | S–M | yes |
| G | [GG2f3](GG2f3.md) | The case past the cap: *Save a smaller view* (ontology types and a window) and *Try again*, working | GG2b, GG2e1, GG2c, GG2f1a | S–M | yes |
| G | [GG2h2](GG2h2.md) | *Labels* menu and value icons in the legend, kept in the browser | GG2e2, I7a | S | yes |
| G | [GG2h1](GG2h1.md) | An entity's own picture (through the forwarder's form translation) and the *Icons* menu | GG2h2, **GG3d1**, GG2f1a, I7a | M | yes |
| G | [GG2h3](GG2h3.md) | Manual link and split; *Confirm as the same* and *Mark as not the same*; a scripts-off form on a saved view | GG2g1, GG2f1a, **GG4i3**, GG2b, I7a | M | yes |
| G2 | [GG3d3](GG3d3.md) | A node's neighbourhood risk as a page, linked from the inspector and a saved view; **the owner's R1** | GG3d1, GG2b, I7a | S–M | yes |
| C | [GR1g1](GR1g1.md) | The brief by form: priority, requirements, status | **GR1f3** (the cases unit) | M | no |
| C | [GR1g2](GR1g2.md) | A requirement's attachments by form | GR1g1 | S–M | no |
| C | [GR1e2](GR1e2.md) | Restore a history step by form, then the live graph; CS25 unchanged | GG2e1, GR1g2 | S | yes |
| D | [GG3f1](GG3f1.md) | Marking words as an entity by form; **the owner's D1** | GG3e, I7a | M | no |
| D | [GG3f2](GG3f2.md) | Extraction and findings by form, accepted as inferred | GG3f1, **GA1b** | M | no |
| D | [GG3h](GG3h.md) | The timeline's window as a form; *Select what is lit* on the live graph | GG3c, GG2g1, I7a | S–M | yes (splits as GG3h1 form / GG3h2 lit if wanted) |
| D | [GG3j](GG3j.md) | A node's Messages, with no node read needed | GG3f2, GG2b, GG2f1a, I7a | M | yes |
| D | [GG3i](GG3i.md) | Playback on the live graph; a first-seen table on a saved view; **the owner's P1** | GG3h, GG2e1, GG2b, I7a | M | yes |
| A | [GA1f](GA1f.md) | Ask to search on the pattern page; nothing runs until the person runs it | GG4i1, GA1b | S–M | yes, through GG4i1 |
| X | [GG4g2](GG4g2.md) | The pathfinder (B21) as a page, and lit on the live graph | **SE9l**, GG4g, GG2f1a, I7a | M | yes (splits as GG4g2a page / GG4g2b lit if wanted) |
| P | [PL8c](PL8c.md) | The frame on the live graph's side column, four named slots, `frame-scroll`; **the owner's F1 and F2** | PL8b, GG2e1, I7a | S | yes |
| P | [AD3b](AD3b.md) | The page goldens for Admin › People (three routes) | **GR3b1**, **the admin unit (AD3c to AD3e2)** | S–M | no |

**Merge only after WS4b (13):**
- GG2f1b, GG2f3, GG2h1, GG2h2 and GG2h3;
- GG3d3;
- GR1e2;
- GG3h, GG3i and GG3j;
- GA1f (through GG4i1);
- GG4g2 and PL8c.

**Can merge before WS4b (7):**
- I7a and SE9l;
- GR1g1 and GR1g2;
- GG3f1 and GG3f2;
- AD3b.

**Ready to start on today's main:** I7a and SE9l alone. GR1g1 needs the cases unit, GG3f1 needs GG3e, and AD3b needs
GR3b1 and the admin unit, each built away and waiting to be taken in.

**Proposed changes to rows already cut or drafted** (the conductor's at cutting; this session edited no row):
- GG4e2 adds `BOARD_ACTIONS`' row to I7a's table and names I7a in `after`.
- GG3d1, GG4i2, GG4i3 and GG3d3 name PL8c in `after`, so each fills its panel slot without editing the live page.
- GG2f1's row is replaced by GG2f1a and GG2f1b, as GG2f1a's report proposes.
- **GA1f and GG4i1b are one part.** GG4i1's question 8 (a) names it GG4i1b; the gap paper names it GA1f. Keep one id and
  retire the other.

### Which part closes which row

Each closing part writes the row's route in FUNCTIONS.yaml.

| Row | Closed by | Note |
| --- | --- | --- |
| `working-set` | GG2f3 or GG2f2, whichever merges last | |
| `graph-canvas` | GG2h3 or GG2g4, whichever merges last | |
| `inspector` | GG3d3 | needs GG3d1, GG3d2, GG2h1 and IS2b1 in first |
| `cases-and-views` | GR1e2 | `/cases`, unless GR1g2 merges after it |
| `documents` | GG3j or GG3f2, whichever merges last | |
| `timeline-playback` | GG3i | |
| `graph-extras` | GG4g2 | B21 added to its scenarios |
| `ask-chat` | GA1e or GA1f, whichever merges last | |
| `panel-frames` | PL8c | only under F2 (a) |

## Files shared between parts, and with the streams being built now

The ordinary append-only lists are taken in as before (rule 5): `pageList.ts`, `tree-govuk/routes.yaml`, FUNCTIONS.yaml,
`spec/08`, the scenario tests' ids and `build.mjs`'s page-word list. **Three new append-only lists are proposed**, each
for `test_page_lists_merge.py`'s union lists (the conductor's word):
- **`apps/pages/test/govuk/keyboard/pageRegistries.ts`** (I7a). Every part that offers a keyboard id adds to it.
- **`apps/pages/modules/graph/panels.ts`** (PL8c). Each side panel registers here.
- **`page_goldens/__init__.py`'s `ROUTES`** (GR3b1's). AD3b, GR3b2 and RM1b each add to it.

**Files edited in place**, the ones that decide what may run side by side:

| File (where it lives today) | Edited by these parts | And by these streams being built now |
| --- | --- | --- |
| The live graph page: `server/liveGraph.ts`, `tree-govuk/live-graph.njk`, `views/liveGraphWords.ts`, `modules/graph/*` (on `away/GG2g4`) | GG2f3, GG2h1, GG2h2, GG2h3, GG3h, GG3i, GG3j, GG4g2, GR1e2 (one link) and PL8c; and through PL8c's slots, GG3d3 | the spine (GG2e1 to GG2g4), GG3d1, GG3d2, GG4i2, GG4i3 and GG4i4b |
| `modules/graph/liveActions.ts` (`NOT_OFFERED_LIVE_ACTIONS`) | every G part above moves its ids out | the spine |
| The saved view page: `server/savedView.ts`, its words and template (on `away/GG2b`) | GG2f3, GG2h3, GG3d3, GG3i and GG3j (each adds one thing per row or a table) | GG2d (built) |
| The document reader: `server/document.ts`, `views/documentWords.ts`, `tree-govuk/document.njk` (merged) | GG3f1, GG3f2 and GG3j | GG3e (built away) |
| The case page: `tree-govuk/cases.njk`, `views/casesWords.ts` | GR1g1 (one link) and GR1g2 (titles) | **GR1f1 to GR1f3** (the cases unit, built away) |
| The timeline: `server/timeline.ts`, `views/timelineWords.ts` (on `away/GG3c`) | GG3h | GG3c |
| The search page (GG3a's, cut) | GG2f1b | GG3a |
| The pattern page `server/patterns.ts` (GG4i1's, cut) | GA1f | GG4i1 to GG4i4b |
| The explore and connections pages (GG4g's, cut) | GG4g2 (one link each) | GG4g |
| `server/conduit.ts` (GA1b's per-call signal) | GG3f2 and GA1f use it; neither edits it | GA1b; GG4d's `PATCH` (merged) |
| `server/admin/people.ts` and the admin tests (on `away/AD3e2`) | AD3b (tests only) | **the admin unit** (AD3c to AD3e2, AD3l to AD3o) |
| `services/api/app.py` (`paths_route` only) | SE9l | any Conduit part. The change is one argument and one comment |
| `apps/workspace` files re-pointed to `glass-shared` (behaviour unchanged, I11) | GG2h2 (`labelChoices.ts`), GG2h1 (`iconChoices.ts`), GG3f1 (`reader/designation.ts`), GG3h (`crossfilter/selectLit.ts`) and GG3i (`playback/usePlayback.ts`) | **WS4b** (`apps/workspace`): each re-point is one import. They should land after WS4b, which they do |
| New plain modules in `packages/glass-shared/src/` | GG2h2 and GG2h1 (`canvas/`), GG3f1 (`reader/`), GG3h (`crossfilter/`) and GG3i (`playback/`) | GG2f1a (`canvas/capSentence.ts`) |

**What can run side by side.** I7a and SE9l can start now, beside anything. Stream C (GR1g1, GR1g2) and stream D's first
two (GG3f1, GG3f2) share no file with each other or with the graph streams, so they can run beside G once their own
dependencies land. AD3b can run beside all of them. Everything that edits the live page (G, G2, GG3h, GG3i, GG3j, GG4g2,
PL8c) runs **one after another** behind WS4b. PL8c should go first among them, so the G2 panels stop editing the page.

## Scenario anchors (spec/08)

Each part writes its rows first. Each row goes after its section's last row, never at the end of the file. The ids are
as last read.

| Scenario | Where it is | Last id read | Parts adding rows |
| --- | --- | --- | --- |
| **GW**, the live working set | on `away/GG2g4`, after GV, before Scenario S (:1163) | GW98 (:1290 there) | GG2f1b, GG2f3, GG2h1, GG2h2, GG2h3, GG3h, GG3i, PL8c (GR1e2's link is checked in CS; GG4g2's lit half in EX) |
| **GV**, a saved view | on `away/GG2g4`, after DR (:1110) | GV28 (:1157 there) | GG2f3, GG2h3, GG3i |
| **CS**, cases | main :928 | CS61 on main; CS85 on `away/GR1f3` | GR1g1, GR1g2, GR1e2 |
| **DR**, the document reader | main :1130 | DR20 (:1165) | GG3f1, GG3f2, GG3j |
| **TL**, the timeline | on `away/GG3c`, after DR (:1110) | TL16 (:1141 there) | GG3h |
| **IN**, the inspector | new in GG3d1 | — | GG3d3 |
| **PQ**, patterns | new in GG4i1 (`slices/GG4i1.md:74`) | — | GA1f, plus one row in **AC** (main :887, last AC18 :922) pointing to it |
| **EX**, Explore and Find connections | new in GG4g | — | GG4g2, with B21 (main :572, in Scenario B) run on the GOV.UK tree as its last row |
| **SP**, search | new in GG3a | — | GG2f1b (one row) |
| **AP**, Admin People | main :791 | AP11 (:815) | AD3b (one sentence in its status paragraph, no row) |

I7a and SE9l add no scenario. I7a is a test of the tests; SE9l is a Conduit audit fix with a pure test.

## For the owner

Each question below is of your kind. None stops its part starting; each stops its part's merge until you answer.

**S1 · SE-PF (SE9l): cut a security part so the pathfinder's audit row names the case it was asked under?** Today
`paths_route` writes no `investigation_id` (`app.py:9280-9285`), unlike its sibling `connections_route` (:9311). Its
comment still says "Not investigation-scoped". Access control is already in the adapter and is not touched.
- **(a) Recommended: yes**, as briefed, red first, before GG4g2.
- (b) Fold it into GG4g2. This would put a Conduit audit fix inside a page part.
- (c) Not now.

**R1 · GG3d3: who may see a node's neighbourhood risk?** The gap paper calls this an access rule (rule 3).
- **(a) Recommended: as the Conduit already decides.** That is `trace_ownership` and a Viewer's level on the case, each
  reader's figure from their own visible graph. The page only hides the link from a reader the route would refuse.
- (b) Narrower, for example Editor and above. This would be a Conduit change and a decision record, for you to write.

**D1 · GG3f1: how does a reader with scripts off say which words in a document they mean?**
- **(a) Recommended: the words are typed and the server chooses the place.** The server finds each place in its own read
  of the text and, where there is more than one, offers each with its context. Offsets are never taken from the
  browser.
- (b) The reader types a start and end number.
- (c) Scripts on only, under a new parity line in your file.

**P1 · GG3i: playback with scripts off.**
- **(a) Recommended: no new parity line.** A saved view's *First seen* table is the table that "takes the place of the
  graph" under your `scripts-off-drawn-canvas` line (20 November).
- (b) A new `scripts-off-playback` line in your words. No diff is written unless you choose this.

**F1 · PL8c: is the panel frame on the live graph's side column (with `frame-scroll` there) the third PL8 slice you
meant?** Your 20 November ruling says "PL8 in three slices" (RULINGS.md:1059), and no record describes the third.
- **(a) Recommended: yes.**
- (b) Something else. Say what, and the brief will be redrawn.

**F2 · PL8c: how does the `panel-frames` row close?** It has no page path (the gap paper's P7).
- **(a) Recommended: its route is the live graph's `/cases/graph`**, written by PL8c.
- (b) A "wiring" line in `PARITY_EXCEPTIONS.yaml`. No diff is written unless you choose this.

Two of your earlier rulings that these parts **inherit, not re-ask**:
- **GA1b's front-proxy stop** (a request cut under the Conduit's model bound is a stop and a harness change, yours).
  GG3f2's *Deep read* and GA1f's question share it.
- **The GG2e1 parity line** you re-apply when GG2e1 is near merging. Every live-page part here assumes it.

Two **security stop-conditions** are written into briefs, not asked. If the builder finds either, they stop and report it
as a security finding:
- **GG2h3, case 8:** whether a manual link can write an edge to a node the reader cannot see.
- **GG3j, case 4:** whether the dossier route answers for a document outside the case's datasets. It takes the case for
  its gate but reads the text by document id (`services/api/dossier.py:66`).

## Readings for the conductor (not the owner's kind; each answered (a), said here so it can be checked)

- **Ids handed between briefs with no owner, now owned here:**
  - neighbourhood risk: GG3d1 gives it to GG4h, and GG4h gives it back (→ GG3d3);
  - manual link and split: GG2g, GG4i3, GG3d2 and the spine's list each give them away (→ GG2h3);
  - the labels and value-icon ids (→ GG2h2);
  - `menu-item-view-messages` (→ GG3j);
  - the select-what-is-lit ids: GG3c declines them and GG2g4 did not take them (→ GG3h);
  - the pathfinder's four ids (→ GG4g2).
- **The spine's `NOT_OFFERED_LIVE_ACTIONS`** (`away/GG2g4`, `modules/graph/liveActions.ts:96` onward) names owners that
  did not build these ids: GG2g2, GG3d1, GG2f1 and GG2g4. Each part here corrects its own entries.
- **Ids no brief owns, to the backlog** (each listed `unowned` in I7a's table):
  - `overlay-another-case-reveals-its-box` and `cross-case-overlay-loads-second-track` (a second case's timeline);
  - `show-emails-puts-the-windows-emails-on-the-canvas-as-documents` and `put-the-emails-on-the-canvas-from-the-link-menu`
    (`LINK_MENU_ACTIONS`).
- **The gap paper's order for AD3b ("before AD3d") is overtaken.** The admin unit moved `adminPeople.ts` to
  `server/admin/people.ts` and rewrote its tests, so AD3b follows the unit.
- **GG2h1 needs no new upload code.** The forwarder already translates a multipart form into the entity picture's raw
  `PUT` (`apps/pages/server/forward.ts:48-52`, :110). So it does not wait for GG3e or GG4f2, contrary to the gap paper.
- **GG3j needs no node read.** A node's `provenance.sources` is in the stream's frames and a view's answer, so it does not
  need the gap paper's "possibly" decision-11 change.
- **A silent failure in the React workspace, for the backlog.** `apps/workspace/src/history/HistoryPanel.tsx:47` returns
  without a word when a restore fails. GR1e2 does not touch the workspace.
- **GR1d's sentence** "It cannot choose entity types, because no part of the service this page may read lists this
  case's types" (`views/caseViewsWords.ts:51`) can now be lifted. GG2f3 reads the types from `GET /v1/ontology`. A backlog
  line, not done here.
- **Scenario test names assumed for parts not yet built:**
  - `test_govuk_explore_scenario.py` (GG4g's) is assumed by GG4g2's row;
  - `test_govuk_patterns_scenario.py` (GG4i1's, `slices/GG4i1.md:165`) by GA1f's;
  - `test_govuk_search_scenario.py` (GG3a's) by GG2f1b's;
  - `test_govuk_inspector_scenario.py` (GG3d1's) by GG3d3's.

  Correct them at cutting if those parts name theirs otherwise.
- **The proposed rows use `$HOME/dev/osprey-acceptance/<id>`.** The 28 November rows used the Mac's absolute path. Use
  the line's own form at cutting.

## How these briefs were checked, and what was not done

- Four read-only scouts gathered facts against `cb78fbec1` and the snapshots: the graph parts; documents, timeline and
  the inspector; cases, Ask and the pathfinder; the frame, goldens and I7a. This session re-read each citation it used at
  its line. Wrong ones found on the way were corrected in their own commits (GG2f3, GR1e2, GG3i).
- **Many of the gap paper's line numbers are stale**, for example the pathfinder at `app.py:9183` (now :9268) and risk at
  :14908 (now :15004). The briefs cite today's lines.
- **No independent review of the 20 briefs was run**, and no test was run. Line numbers should be re-read at cutting, as
  every earlier session's were.
- `make client-name-check` was not run. The briefs name no client.
- Not done: nothing named in the brief is left unwritten. GG2d2 is answered here, not briefed.
