# 09 — The Ingest Studio

The capability that turns a file, a feed or a seized device into graph. It has a visual harness
because the mapping problem is genuinely visual, and because the people who know what a source
means are analysts and data officers, not the platform team.

Read `01_DOMAIN_MODEL.md` §1.1 first for POLE, and §7 for the Knowledge Adapters. This document
specifies the studio; `03_CONDUIT_MIDDLEWARE.md` §5 specifies the pipeline it drives.

## 0. The redesign under way (ADR-140, 5 November 2026)

The Studio is being rebuilt as a four-step studio — **Model**, **Sources**, **Pipelines**, **Runs** —
opened on a dataset, never a case, with a guided (no-code) and an expert (low-code) mode over one
pipeline. The decision is **ADR-140** (the owner's rulings R1–R9 and R12 of 4 November 2026 and R13,
R15–R17 of 5 November); operations and external orchestration are **ADR-141** (R10, R11, R14). The
design reference is the pack the owner accepted on 16 November 2026, with its revision of 18 November,
in `spec/ingest_studio_design_2026-11-16/` (start with its `README.md`; ruling R1 of 1 December 2026).
Where a picture and a ruling disagree, the ruling wins; where the pack and ADR-140 differ, the ADR
governs. The 5 November brief and prototype in `spec/ingest_studio_redesign/` are older and are not
the design.

**Where it is built (ADR-152, ADR-140 Amendment 22).** The Studio is rebuilt as server-rendered pages
from the `pages` service, in both themes, with the dataset map and the pipeline canvas as plain
TypeScript modules. There is one view, not a guided and an expert mode: what a person may do depends on
their rights. The staging container is dropped. A dataset can be loaded as a whole, in the order set on
its map (ADR-141 Amendment 2). Today's React Studio (`apps/workspace/src/ingest/`) stays until the owner
says it goes. Sections below that describe a screen describe today's React screen.

**How to read this document meanwhile.** §9 already states the rules as ADR-140 changed them. Every
other section describes the Studio **as built** and is rewritten in slices as each redesign phase
lands, as ADR-108's sections were. Where a section below conflicts with ADR-140 — the Studio working
within a case (§1), the domain-model node (§1, §1.1), the Connect gate on the first source (§2),
Verify and Publish as buttons (§5, §6), the schedule on Publish (§6) — it describes what runs today,
and ADR-140 describes what is being built.

## 1. The principle: the studio edits a recipe

The studio is an editor for a declarative **ingest recipe** — a YAML file. It is not a UI that
accumulates hidden state.

**It works within a case** (ADR-099 Amendment 4 decision 5): with no case open it says so rather than
calling routes that belong to one. A recipe or source file belongs to the first dataset of the case
it was made in, and is listed, verified, published and run only in cases reading that dataset
(Amendment 3 decision 3). The connector and transform catalogues stay global; they describe the
system, not a dataset's data.

This is the design decision everything else follows from. A recipe can be reviewed in a pull
request, diffed, copied between deployments, written by hand when that is faster, and produced
by the studio when it is not. An ingest configuration that exists only inside an application
database is one that nobody can audit and nobody can move.

```
            ┌─ source ─ profile ─ map ─┬─ load
domain model┤                          ├─ extract ─ load
            └─ source ─ profile ─ map ─┴─ enrich ─ load
```

**The recipe carries a pipeline graph — ADR-108.** Since phase B the Studio *is* a canvas: a typed,
acyclic graph of declared stages, not a wizard. Its node vocabulary is closed (rule 8 — every
transform remains a Knowledge Adapter with golden files, never an expression language):

- **domain model** — exactly one, the pipeline's root: the POLE core, or the core plus one domain
  pack (§1.1).
  - **Separate from the case's packs.** A pipeline's domain model is not a case's domain packs
    (ADR-126): a case can read several pipelines' data, and its packs are chosen by an Author. A
    pipeline's choice sets neither.
- **source** — a connector profile and a location. A pipeline may hold several; each runs as its
  own branch under its own `load_id`, so each stays independently revertible (§9.1 discipline).
  Every branch runs the recipe's one committed row template — per-branch templates are future work,
  disclosed in the run report by each branch naming the same recipe version. The **first** source
  carries the draft itself: its panel opens the Connect gate whole (§2 — file, connector, handling
  marking, legal basis). A further source's panel sets only its connector profile and location; it
  is read under the first source's marking and legal basis.
- **profile**, **map** — the stage editors of old (§3, §4). Choosing the node shows a short panel
  whose button ("Open profile", "Open map editor") replaces the canvas with the full editor;
  "← Back to the pipeline" returns to the canvas. Their routes, rules and tests are unchanged.
- **extract** — unstructured extraction over the Documents its upstream branches created, fed by a
  map and never by raw bytes. Its config declares the library (`stanza`, `spacy` or `transformers`
  run today; `model`/`whisper`/`vision` are refused at publish until the runner runs them), the
  media kind (text today), and where findings go — the **review queue** (the default; §7) or
  **inferred graph elements** written directly, both `inferred`, never asserted (rule 5; ruling Q1).
  Findings inherit the source document's handling and legal basis; marking **below** the source
  needs a mandatory written reason, is Author-gated at publish, and is counted loudly in the run
  report (ruling Q2).
- **enrich** — geocoding of the places its upstream branches created: the local gazetteer first
  (a scored, `inferred` `SAME_AS` edge — rule 6, never a merge), and online only through the
  deployment's configured allow-list (`OSPREY_ONLINE_GEOCODER`), every online call disclosed in the
  run report (ruling Q5). An online point lands in the analytics geometry partition and the node is
  superseded with its `geometry_ref` — a new revision, never an in-place edit.
- **load** — where a branch's rows become graph, through the engine unchanged. Its panel has no
  settings: it names the case dataset the rows are written into.

**Verify and Publish are not nodes.** They are the canvas header's two buttons, beside the
pipeline's name, version and status: Verify (§5) dry-runs the whole recipe, Publish (§6) commits it,
schedules it and runs it.

### 1.0 Working in the Studio (as built, 6 November 2026; ADR-140 Amendment 2)

The Studio (`apps/workspace/src/ingest/IngestStudio.tsx`) is **four places with one method**, in the
method's order — **1 Model**, **2 Sources**, **3 Pipelines**, **4 Runs** — under a **readiness strip**
(the target model, the number of registered sources with any file a pipeline reads that no source
registers named beside it (ADR-140 Amendment 6), the pipelines with how many drafts have not passed Test,
and the last run). It opens on **3 Pipelines**; the person picks the entry point (ruling R7).

- **The dataset switcher**, at the top, names the dataset the Studio works on. Until one dataset per case gives
  the Studio routes of its own (ADR-140 Amendment 7, ADR-143 decision 1), every Studio route is still a case's (ADR-099 Amendment 4 decision 5), so the
  switcher works *through a case* (ADR-140 Amendment 2, the owner's ruling "Dataset label, case behind"):
  it offers each dataset one of the person's cases **loads into** (its first, ADR-099 decision 6), and
  choosing one opens the case that loads into it — the current case when it does, else the case of the
  higher level first (`packages/glass-shared/src/ingest/studio/datasets.ts`). A dataset a case only reads is not offered: through
  that case a load would go into another dataset than the label names. The line beside the switcher names
  the case the Studio is working through. Nothing is widened: the routes, roles and access checks are the
  case's, as before.
- **1 Model** shows the target model in words — the POLE core and the case's packs (ADR-126) — until
  the target model per dataset makes it the dataset's own (ADR-140 Amendment 7).
- **2 Sources** (ADR-140 Amendments 4 and 5) lists the dataset's **registered sources** — each a file
  registered once, with its marking, units, legal basis and refresh — and *Register a source* (Connection,
  File, Governance and refresh, then Register, after which its profile shows). A source's page has its
  profile (computed for the reader, never stored), its governance with an audited *Edit governance*
  (deployed pipelines reading it then need attention; drafts follow and must be tested again), its
  lineage, *Re-profile* and *Open in a pipeline*. The page's profile is masked by the source's own
marking: a pipeline that marks rows higher describes its elements, not the file, and a file holding
data above its source's marking is remedied by raising the source's (Amendment 6, the owner's ruling). Below, the unstructured path (*Add files*, ADR-094
  step 3). A pipeline's first source node chooses a registered source (*Use this source*), so no marking
  is asked in the pipeline; *The draft's own settings* keeps the deduplication key until the canvas becomes the editor (ADR-140).
- **3 Pipelines** is the pipelines home and canvas below: name a pipeline, open one, edit it beside its
  drawer (below; ADR-140 Amendment 8). The pipeline header's buttons are **Guided** and **Expert** (the mode),
  **Load rules** (§5a), **Test** (§5) and **Deploy** (§6), each opening in the drawer.
- **4 Runs** (`ingest/runs/RunsTab.tsx`) is the grid of deployed pipelines by day, read from the run
  ledger (ADR-110 decision 6): a cell per day — succeeded; *needs a person* (rows held, or a run failed,
  was refused or was blocked); scheduled, not yet run (today, with a schedule or watch set); skipped or
  missed; or no run — each named in words for a screen reader and coloured from the tokens. A cell opens
  that day's run reports; a run that held rows opens the held rows (Monitoring's panel, the same rights);
  a holder of `revert_loads` is shown each load's revert **as the operator's command**, never a button,
  since a revert runs with the Conduit stopped (ADR-127 Amendment 9; ADR-140 Amendment 2). *Pipeline to
  run or schedule* with **Run now or schedule** opens a deployed pipeline's run controls — **Run now**,
  the schedule editor and folder watch (ADR-110 decisions 5 and 7), pause and resume, and its runs — and
  *Schedules and folder watches* lists every deployed pipeline's.

**The words a person reads** (ADR-140 decision 2; `ingest/studio/vocabulary.ts`): a recipe is a
*pipeline*; Verify is **Test**; Publish is **Deploy as vN**, which commits a version and **neither runs
nor schedules it** (it carries whatever schedule the draft holds), with **Deploy and run now** beside it;
checks on load are **load rules**; *published* reads *deployed*, *flagged* reads *needs attention*,
*superseded* reads *previous version*. The Admin area's *Schedules and runs* is **Operations** (ADR-141).
Routes, YAML keys and stored statuses keep their names.

The pipelines home and canvas are as built on 11 October 2026:

- **Name a pipeline** and press *New pipeline*: a draft is created on the generic CSV connector with
  the canonical chain drawn, and opens on its canvas.
- **The list** is the case's recipe registry (`GET …/ingest/recipe-registry`) at every status but
  a previous version — each row "label · vN · status" with *Open*. A deployed pipeline stays here to be
  reopened; one needing attention (§6, ontology moved) to be deployed again. Listing drafts only lost a
  pipeline from the Studio the moment it was deployed (found live, 11 October 2026;
  `PipelineStudio.test.tsx` "keeps a published pipeline listed, and opens a recipe from before pipelines
  at Publish").
- **Open** puts a draft, or any recipe with a pipeline, on its canvas. A deployed recipe written before
  pipelines has no canvas of its own: it opens at Deploy, whose back returns home.

On the **canvas**, the *Pipeline stages* toolbar holds **+ Source** (a whole source → profile → map →
load branch), **+ Extract** and **+ Enrich** (each after the last map) and **Remove selected** (never
the domain root). Every edit is saved as it is made (`PUT …/ingest/recipes/{id}/pipeline`); the save
gate's refusals are shown above the canvas in its own words.

**The drawer and the two modes (as built 7 November 2026; ADR-140 Amendment 8, ADR-108 Amendment 6, ADR-140
decisions 3 and 14).** Choosing a step opens its editor in the **drawer** beside the pipeline
(`ingest/dag/NodeDrawer.tsx`); nothing replaces the pipeline, and no hosted screen has a "Back to the
pipeline" (the drawer's **Close** goes back to the step, or lets it go).

- **The drawer of a step** has two views. **Settings** is the step's editor: the domain pack (§1.1), the
  first source's registered source and *The draft's own settings* (the Connect gate whole, §2), a
  further source's connector and location, *Open profile*, *Open map editor*, the extract's library,
  media and where findings go, the enrich's geocoder, and the load's *Open load rules*. **Preview** is
  today's dry run up to that step, at the person's own clearance, writing nothing
  (`ingest/dag/NodePreview.tsx`): a source or profile step shows the rows it reads, from the Map sample
  rows, row 1 on until the last or ten rows, and says it is a sample of how many and whether the source
  has more; a Map or Load step shows the graph it would make, with its counts and rejected rows, from
  `POST …/ingest/recipes/{id}/preview-graph`: the dry run Test runs (§5), which **marks nothing**. The
  draft is not marked verified, no file is recorded for *Run now*, and the audit row is
  `preview_studio_recipe_graph`, never Test's. So a Preview never counts as Test and never satisfies
  Deploy (`tests/services/api/test_studio_preview_routes.py`; the first build called `verify` itself,
  found by the review of L1.2). An Extract or Enrich step says it has no preview yet. **Who may preview:**
  the table Preview reads the sample rows, so it needs `edit_pipelines` and viewer level on the case;
  the graph Preview needs what Test needs, `verify_pipelines` and editor level, and a person without
  the right is told so in words. The server's own masking is the Preview's, so a row the person may not
  read shows only its shape (ADR-140 rule 3; `tests/ingest/test_node_preview_access.py`). Until phase
  7's staging steps, nothing lies between a source and Map, so "up to that step" is the source's rows.
- **The pipeline's own screens** (*Load rules*, *Test*, *Deploy*, the profile and the draft's own
  settings) open in the same drawer, wider, each the existing screen hosted whole.
- **Guided and expert mode** (ADR-140 decision 3; Amendment 1.3). **Guided**, every person's default,
  shows the steps as a **numbered list** in the order they run, each opening the same drawer, beside a
  picture of the pipeline with nothing to press. **Expert** shows the canvas as the editor. A step
  guided mode does not offer (an expert step: a SQL transform or a fuzzy match, ADR-140 decisions 12 and 13; Amendment 14) is listed, labelled "Expert step, read-only here"
  and opened read-only, never hidden, and guided mode's *Remove selected* refuses it. The mode is a per-person preference **kept in the person's browser**,
  keyed by their user name (`ingest/dag/studioMode.ts`; the owner's ruling Q1 a, 7 November 2026): with
  no preference store on the server, a second browser starts in guided mode again, and a browser that
  refuses storage stays guided. Everyone may switch to expert mode (the owner's ruling Q3 a); the right
  `write_sql_transforms` (ADR-112 Amendment 8, held by no built-in role and granted singly by an
  administrator) gates the expert steps: *+ Step* offers SQL transform and Fuzzy match only in expert
  mode and only to its holder, whose drawer edits them; everyone else reads an expert step whole,
  read-only, with its summary and SQL or its comparisons and threshold. The Conduit refuses, 403 in
  words, any save (canvas or YAML) that adds, edits or removes an expert step, or a line into one, for
  a person without the right; the pipeline's other steps stay editable by anyone who may edit it.
  **Show YAML** (header button) shows the pipeline as YAML (`GET …/pipeline/yaml`): its nodes with their
  settings and its lines. In expert mode it is editable and saved (`PUT …/pipeline/yaml`) through the
  canvas save's own gates, read with `yaml.safe_load` and never run; in guided mode it reads only.
- **Map** opens the **Map editor** (`ingest/map/MapEditor.tsx`, §4): the pipeline collapses to a
  **strip** across the top, each other step a button, Map said as where the person is (not a button);
  a step on the strip goes back to the pipeline with that step chosen in its drawer.

**Two gates, both in words (rule 2).** Saving a pipeline refuses a graph that breaks the rules
(a cycle, a second domain root, a source reaching no load, an extract not fed by a map, an unknown
pack — `pipeline_rule_violations`); deploying refuses stage *configuration* the runner cannot run
(`pipeline_run_violations`): an unrunnable library or media kind, an unknown geocoder, a handling
override with no reason. Nothing is deployed and silently part-run.

**A v1 recipe is read as its canonical chain** — `domain model → source → profile → map → load` —
derived at read time and never stored back, so a recipe written by the old wizard is byte-for-byte
what it always was. The deployed YAML carries the pipeline, so a run is provably against exactly
what was deployed. The run of a pipeline answers a `PipelineRunReport`: every branch's own
`LoadReport`, every extract and enrich stage's own account, refusals included.

**Tests:** `IngestStudio.test.tsx` (the four places, the strip, the switcher, Sources),
`dag/PipelineStudio.test.tsx` (the drawer beside the pipeline, the two modes, an expert step read-only),
`dag/NodePreview.test.tsx` and `dag/studioMode.test.ts`, `tests/ingest/test_node_preview_access.py` (a
Preview never shows a row the reader may not read, shown red on both read paths),
`runs/RunsTab.test.tsx` and `runs/runsGrid.test.ts` (the grid, a report, held rows, the revert command
only for `revert_loads`), `studio/datasets.test.ts`, `publish/PublishScreen.test.tsx` "Deploy" (deploys
without running or scheduling; deploys and runs); keyboard `keyboard/ingest-studio.spec.ts` with
`INGEST_STUDIO_ACTIONS` (rule 13); the axe scan of `keyboard/ingest-studio-harness.html` in both themes
and GOV.UK, with Model, Sources, Runs, a report and its held rows, and, since ADR-140 Amendment 8, a step's drawer
in each mode, both Previews, Test, Deploy, an expert step and the Map editor with a column chosen.

### 1.1 Domain packs (ADR-108 phase D)

The domain-model node names the ontology overlay the pipeline is built against: the POLE core
(`pole`), or the core plus one pack — financial fraud and AML (`fibo`), justice and public safety
roles (`niem`, role-edges with validity intervals per ruling Q4, since ADR-117 incidents and
the custody links: shared cell, co-defendant, conflict and visit, and since ADR-120, pack version
3, establishments, the place links held at, part of, adjoins, used by and occurred at, the
throw-over incident category, and passes items to, which is Probabilistic and so never written by a
recipe), or cyber threat analytics (`stix`). A pack only ever *adds* entity and edge types or
widens an existing edge's ends (`extends: true`); a collision with the core is refused at load. The
catalogue is served by `GET /v1/ingest/packs` and offered in the Studio's domain panel.

A published recipe pins the version of every pack its pipeline names or that defines (not merely
widens) a type its row template writes (`pack_versions`, ADR-120 D10 and Amendment 1), beside
`ontology_version`. A pack bump flags every published recipe pinning that pack, as a core bump
flags every recipe; a recipe that names and writes no pack is unaffected. A recipe published
before ADR-120 is not flagged blind: it is stamped once with each pack's last version before that
record (NIEM 2, FIBO 1, STIX 1), so the NIEM bump to version 3 flags exactly the recipes naming
NIEM or writing its types.

### 1.2 The dataset map (slice IS3, 22 November 2026; slice IS6a, 24 November 2026; slice IS6b1, 29 November 2026; ADR-140 Amendment 22 items 1, 7 and 8; ADR-141 Amendment 2; ADR-141 Amendment 4, approved by the owner on 29 November 2026 and not yet applied)

The dataset map is the Studio page that shows one dataset and the pipelines that load it, and where a person sets the order they run in. It
is a server-rendered page of the `pages` service (`/studio/dataset-map`, in the Studio's frame: its dataset switch, readiness strip and
five places), built first for the Default tree. **There is no React dataset map to copy**, so its scenario (`08_ACCEPTANCE_SCENARIOS.md`,
Scenario DM) is written from the ADR text, the prototype's Pipelines list and the owner's rulings of 21 and 24 November 2026, not from a
screen.

- **What it shows.** A table with a caption ("Pipelines loading" and the dataset's name) and four columns: Pipeline, Status, Version
  and Stages, with one row for each pipeline that loads the dataset, the pipeline's name as the row's header. The status and the
  stage names are the Studio's own words (a published pipeline is "deployed", a flagged one "needs attention"; a stage is its kind
  in words: Domain model, Source, Map, Load and the rest). The stages are listed in the order the pipeline canvas would lay them
  out (by the longest path from a stage nothing feeds), so the table reads as the canvas does from left to right. Rows are sorted by
  pipeline name, and the page says so. A previous version of a pipeline is not listed. A dataset no pipeline loads says "No pipeline
  loads this dataset yet."
- **The order pipelines run in** (IS6a; ADR-140 Amendment 22 item 8; ADR-141 Amendment 2 point 6; the owner's rulings of 24 November
  2026). The order is stored with the dataset as "runs after" links: for each pipeline, the pipelines it runs after. A fifth column,
  "Runs after", follows Stages **only when an order is stored** (one that says something about these pipelines). With no order stored the
  table is the four columns above: no "runs after" column, no empty column, no hint of an order, no suggestion and no line between
  pipelines (the owner's ruling of 21 November 2026). The column names, for each pipeline, the pipelines it runs after, by name in the
  Studio's words, or "Nothing"; **a pipeline that is not deployed may be in the order** and is named "(not deployed)" wherever the order
  names it. A line under the table says which version of the order is shown, who saved it and when. A stored order that could not be
  read is said in an alert and is never drawn as none stored. A suggestion of an order, worked out from the types, is not part of this
  page (rule 5: a model-derived suggestion stays inferred and is not stored as the order).
- **The drawing** (*as built, DM1*; ADR-140 Amendment 23 point 8; Scenario DM, rows DM25 to DM38). **The owner's word of 29 November
  2026 is that the map is drawn in 0.7.0, which reverses his ruling of 20 November that its lines are an enhancement.** On the GOV.UK
  tree, after the table and the order form, the page draws the dataset as plain SVG on the server (`server/views/datasetMapDrawing.ts`)
  in three columns: the sources (each file a pipeline reads, one box a file, however many pipelines read it), the pipelines (each with
  its status in the Studio's words), and the domain model (each item type a pipeline's row template writes, under its class, then each
  link type, one box a type). A line runs from each source to each pipeline that reads it, and from each pipeline to each type it
  writes. **No line joins two pipelines**, whether or not an order is stored (the owner's O12 (a)): the order stays the table's column.
  Each box is a link to the map with it chosen (`&chosen=<kind>:<id>`, DM2's detail) and a tab stop, column by column. A table beside
  it, "What each pipeline reads and writes", holds every line drawn, so nothing is only drawn. **Who sees what** (the owner's O13 (a)):
  the files are named as the reader's own pipelines name them; a reader who holds `add_ingest_files`, the right the dataset's sources
  read asks, also sees each registered source's name beside its file, from the Studio frame's own read of the sources (the map makes
  no read of its own). A pipeline the reader may not see is no box and adds no line, a type only it writes is not drawn, and nothing is
  counted. Past 150 boxes (the owner's ruling R7, 1 December 2026; the seeded dataset draws 65) the drawing is not drawn, the page says so, and the table shows every pipeline (rule 2). The drawing is drawn
  only with the table: every refusal is the one sentence above, and a read that failed the alert. Colours are the tokens' by class;
  no script, style attribute or handler. The Default tree's twin is owed for 0.7.5.
- **The detail panel** (*as built, DM2*; Amendment 23 point 8; Amendment 22 item 7; Scenario DM, rows DM39 to DM49). A box chosen on the
  drawing (`&chosen=<kind>:<id>`) opens an `<aside>` beside it, a summary card titled with its name, from what the map read and
  nothing more: for a pipeline, its status, version and stages, what it reads and writes, what it runs after (drawn as the
  table's column is, from a stored order), and its last run (the frame's own runs read), with *Open in the editor*; for a source, the pipelines that read it, and
  *Open the source* for a holder of `add_ingest_files` where that page is; for a type, its class and the pipelines that write it,
  with *Open the domain model*. *Close* goes back to the box. A box the map does not draw, or one it holds hidden from the person, is
  the same one notice and no panel. **A pipeline's actions on the map** are the editor's (IS4e): Test, Deploy as v{n}, and **Deploy
  and run now**, which is Load now (Amendment 22 item 7: there is no load of an undeployed pipeline; a whole dataset's load is X3,
  not this). Each is a POST form of the map with the anti-forgery token, offered by its right alone and never for a pipeline that
  writes nothing, and the page calls IS4e's own action, the Test and Deploy pages' functions, never a copy; the outcome is drawn in
  the panel. **Uses the saved pipeline**: unsaved changes in the editor are the editor's. A post the Conduit refuses (no right, a
  viewer, a composite case, a pipeline not the person's) is sent and its refusal said; a refused deploy in *Deploy and run now*
  sends no run.
- **It is edited here.** The order is edited on this page, by a plain form of tick boxes (a group for each pipeline: what it runs after)
  that needs no script. It posts the order as ticked with **the number of the order it read** (0 when none is stored), the case, the
  dataset and the anti-forgery token. A save is a new version of the order (a number per save, with who saved it and when), and **the
  expected number is required on save**: a save made over an order that has moved on is refused, said, and the page shows the order as it
  now is with what was ticked kept, never a silent overwrite. **A cycle among the pipelines the saver can see is refused on save**,
  in the Conduit's words naming the pipelines in it (a pipeline that must run after itself, directly or through others). **A cycle that
  closes only through a pipeline hidden from the saver is stored, and the saver is told nothing of it**: no refusal, no other wording,
  count or timing, because refusing it would tell them that a hidden pipeline and a path through it exist (access rule 3); the save's
  answer is the one they would have had with no such path (the owner's ruling of 25 November 2026, option (a), which amends his ruling 3
  of 24 November, "a cycle is refused on save, naming its pipelines", for that case only). **A stored order whose links make a cycle is
  not run** (ADR-141 Amendment 4 item 6, which corrects the sentence that stood here). A cycle among the pipelines the starter can see is
  refused at the start in the save's words naming them. A cycle that runs through a pipeline the starter cannot see is refused as every
  order through such a pipeline is (the whole-dataset load, below): in one sentence that names nothing, so the starter is told that the
  load is refused and nothing of the hidden pipeline or of any path through it (rule 3). Saving the order runs nothing: it is not the
  run, which is the whole-dataset load below; the scheduler's job file is decided with the scheduler slice, and the cover for a scheduled
  load is the owner's with options before its own slice (ADR-141 Amendment 2 point 5).
- **The whole-dataset load** (slice IS6b1; the owner's word of 29 November 2026, "the whole-dataset load is in 0.7.0 … One action on the
  dataset map loads a dataset: every one of its pipelines run in the stored order, with a report of what ran, what failed and where it
  stopped", which reverses the ruling S-O3 (a) of 28 November 2026 for X3 alone; ADR-141 Amendment 2 points 1 and 2 and Amendment 4). In
  0.7.0 a load is **started by a person**, from a case; the start by an outside scheduler, the job file and the cover for a scheduled load
  come after 0.7.0 (the ruling S-O1 (a) stands). What the load does:
  - **As whom.** It acts as the person who started it, with Run now's rights: Run pipelines, the Loader role and the case at editor
    level, and no load in a case that reads a composite. Each pipeline in it runs as Run now runs one (the trigger "dataset load"), under
    the same refusals: its source at or below the starter's clearance, Run now's check that it reads the files Test read, and the
    quotas. The starter is recorded on the load and on every run in it.
  - **What it runs.** The dataset's pipelines the starter can see, read through their own listing as the dataset map reads it, each at its
    deployed version (a pipeline whose latest version is a draft runs the version that is deployed); the versions are fixed when the load
    starts, with the number of the order. The start names the order's number the person read, and a start from a number that has moved on
    is refused in the run-order words, with nothing run. A pipeline that is not deployed is not run ("not run: not deployed"). A pipeline
    the starter cannot see is never run by their load, and is never named or counted in its answer, its record or its audit.
  - **In what order.** One pipeline at a time. A pipeline starts only when every pipeline it runs after has run and succeeded. Among the
    pipelines that are ready, the first by name as the Studio shows it (case ignored), then by identifier. With no order stored, every
    pipeline runs after nothing, by name, and the load records that no order is stored.
  - **What a failure stops.** A pipeline that fails, one refused at its own start (a quota, a source above the starter's clearance,
    files changed since Test) and one that is not deployed each stop only the pipelines set to run after it, directly or through
    another. Each of those is "not run", with the reason in words naming the pipeline it waited for ("not run: runs after Orders, which
    failed"; "… which is not deployed"; "… which was not run"), and the rest carry on. That is "where it stopped", pipeline by pipeline.
  - **An order through a pipeline the starter cannot see is refused** at the start, before any pipeline runs: any order in which a
    pipeline the load would run runs after one the starter cannot see, directly or through others. It is refused in one sentence, the
    same whatever the hidden part is (how many, which, whether it closes a cycle, whether it exists at all now), naming no pipeline and
    counting none: "This dataset cannot be loaded as a whole by you. Its run order depends on work you cannot start. Ask the people who
    manage the dataset." It is judged on the stored links before any pipeline is read for its version, so its timing does not depend on
    the hidden part. A hidden pipeline that only runs after the starter's does not stop the load. A link to a pipeline that no longer
    exists is refused in the same words, since telling the two apart would say which hidden pipelines exist.
  - **One load at a time** of the pipelines one unit holds in a dataset. A second start while one is running is refused in words naming
    who started the running one and when. A load of another unit's pipelines in the same dataset neither stops it nor is told of it. A
    load whose Conduit stopped part way is never counted as running: the load records a heartbeat while it runs, and one whose heartbeat
    is older than its bound is read as "did not finish".
  - **The record.** Every load is kept with the dataset (the table `dataset_loads`): who started it and when, the order's number, and its
    steps in order, each with its pipeline, version, outcome, reason and the run it made. A step is written before its run starts and
    again when it ends, so a load that stops part way shows where. A refused start leaves no load, only its audit entry.
  - **The audit.** The start, a refusal (with its reason) and the finish (with how many ran, failed and were not run, all of them the
    starter's) are recorded under Admin › Audit's *Datasets* kind, whose words only a holder of Administer system reads: a unit's
    administrator sees that a start was refused, never why. Each pipeline's run is audited as Run now's is.
  - **The report** (slice IS6b2; ADR-141 Amendment 2 point 2 and Amendment 4 item 8). Every load is read back through the dataset's
    own routes: the dataset's loads, newest first, paged, 50 at most a page with a cursor for the next (never a bare slice: rule 2), and
    one load's report. Both are read through the dataset's own gate with Edit pipelines, the dataset map's right, and **a load is shown
    only to a reader who can see every pipeline the load ran** (read through their own listing, as the map reads it); to any other
    reader it is as a load that does not exist: not in the list, not counted, not moving a cursor, and its identifier answered 404 in
    the words for one that does not exist. A load with no step is shown only to readers of its starter's unit. The report says who
    started the load and when, the order's number (or that no order was stored, and the pipelines ran by name), its state (running,
    finished, or "did not finish" for a running load whose heartbeat is past its bound, never shown as running), a summary of how many
    ran, failed and were not run (all of them pipelines the reader can see), "Where it stopped" (each failure or refusal and the
    pipelines it stopped), and each step in the order it ran or was planned: its name in the reader's listing, its version, its outcome
    in words, with the step under way said as running, and in a load that did not finish as "stopped part way". A step's counts are its
    run's, withheld as the ledger withholds them (never drawn as 0) where the run wrote at a marking the reader may not view; a step
    whose run cannot be read says its counts could not be read. A step not run because its files changed since Test is said in Run
    now's words, which name the files, to the load's starter alone; to any other reader it says only "not run: its files have changed
    since Test checked them. Nothing of it was loaded.", since the ledger gives a run's file only to a reader who may view its source
    (the catch-up review of 29 November 2026). The words are the Studio's words, never recipe or job.
  - **The page** (slice IS6b3; GOV.UK tree only, its Default twin owed for 0.7.5). On the dataset map, under the order, a section headed
    "Load this dataset" says: "This runs each deployed Pipeline in the order above, one at a time, as you. A Pipeline that fails stops
    the Pipelines that run after it. The rest carry on." It holds one form that needs no script, posting to the map's own path (`/studio/dataset-map`, with
    `action=load`) the anti-forgery token, the case, the dataset and the number of the order the page drew (0 when none is stored), and one button, "Load
    the dataset" (never "Load now", which is one Pipeline's Deploy and run now). The form is offered only to a person whose rights say
    they may run pipelines; with no deployed Pipeline it is a sentence instead, "No Pipeline in this dataset is deployed, so there is
    nothing to load." No count of what will run is drawn: the page cannot know what it cannot see, and the Conduit decides. A link,
    "Loads of this dataset", is there for every reader of the map. The start goes to the Conduit as the person; once started, the
    report's page opens on the map's path (`/studio/dataset-map?case=…&dataset=…&load=…`; the loads' list is `…&view=loads`: the load
    is the map's own action, and a page's id is its row of the owner's inventory `apps/pages/FUNCTIONS.yaml`, so it takes no path or row
    of its own), and a refused start draws the map again with the Conduit's
    own words in an error summary, the page adding no name or count of its own. The report page shows who started the load, when, its
    state and the order's version as a summary list, "Where it stopped" as an inset when anything failed or was not run, and a table
    captioned "What ran" with the columns Pipeline, Version, Outcome and Counts, withheld counts said in the Conduit's words. A running
    load has a "Check again" link to the same address and no automatic refresh. Without a load named, the page lists the dataset's
    loads, newest first, with "Older loads" only when the Conduit says there are more. A load or dataset the reader may not see, one
    that does not exist, and a reader without the right all read one sentence, with no name, count or time. A read that failed is said
    in an alert, never drawn as no loads. Every action is reached by Tab and taken by Enter, with scripts on and off.
  - **A demo seed's load** (the owner's R208, B5 option (a), 9 December 2026; the visual sweep's F09b, where Load data said "0 sources ·
    0 pipelines · no run yet" over a dataset the demo seed had loaded). The HMP and Ledger seeds write the graph directly, with no
    pipeline; each now records its load in the dataset's loads, through the store's own start (the call a Studio load's record goes
    through): one finished load with no steps, started by the seed's principal at the seed's time, carrying `seed` (the seed by its
    dataset's name, the distinct items and links that run wrote, counted from the ids the store gave its writes, and the distinct
    markings it wrote them at). **A run that added nothing records nothing**, as the seed's own "already here" says: HMP's graph
    already held writes nothing, and Ledger, whose graph merges on every run, records only when a transaction was not already loaded.
    The loads' list and report carry `seed` (`null` for a person's load); the report of a seed's load says "Loaded by the demo seed,
    not by a pipeline." in place of the order. As a load with no step it is shown only to readers of the seeder's unit, behind the
    same gate and right. **Its counts are withheld exactly as a person's load's are** (the review of 21e545aea, S1; rules 3 and 7;
    `load_records.may_see_counts`, as a run's are judged beside its markings): a count includes every element the seed wrote, so a
    reader who may not view every marking it wrote at (the HMP seed writes one SECRET link among OFFICIAL elements) is given the
    load with its counts `null` and `withheld` true, never a number that counts what they may not see; a record with counts and no
    marking is withheld too. The markings are never sent. **Load data** reads the dataset's loads, every page of them (rule 2), for a
    holder of Edit pipelines, and says beside the state line "Loaded by the demo seed on 9 December 2026: 1,203 items and 2,210
    links."; with the counts withheld, "Loaded by the demo seed on 9 December 2026." and no number. With more than one record it gives
    the times and **the last record's own counts, never a sum** (the review's S5: a seed run into a second case writes the same items
    again): "Loaded by the demo seed 2 times, last on 9 December 2026: 1,203 items and 2,210 links." A reader without Edit pipelines
    is asked nothing of the loads and sees the page as before; a loads read that fails says nothing of a seed (never "no seed").
    `apps/pages/test/govuk/studio-seeded.test.ts` LS1 to LS6, `tests/services/api/test_dataset_load_seed.py` SD1 to SD8 and the
    live store's `tests/services/api/test_recipe_runs.py` SD9 hold it.
  - **Not in 0.7.0:** stopping a running load, resuming one, re-running only what failed, running pipelines side by side, a schedule, and
    the suggestion of an order (rule 5). The page's action is slice IS6b3's.
- **The release carries it.** A dataset's release export carries the order among the pipelines the release carries (a link to a pipeline it
  does not carry, such as one not deployed or marked above the exporter's view, is left out and never named) with its number, and an
  import writes it as a new version of the receiving dataset's order, its pipelines being the drafts the import makes, joined to the links
  the dataset already holds (ADR-141 Amendment 2 point 6).
- **Access.** The page reads the case's pipelines as the person, through the Conduit, which reads them through the case's datasets
  and refuses a person without Edit pipelines. The right to read and to set the order is that same right, Edit pipelines, within the
  dataset (the owner's ruling of 24 November 2026, item 1): there is no lesser right to read the map. The table holds only the pipelines
  of the dataset it is open on: a pipeline of another dataset, or one placed in none, is not a row, and no count of what is left out is
  drawn. A person without the right, a case the Conduit no longer opens, a dataset none of their cases loads into and a dataset that does
  not exist all read the same words, with no row, no count and no pipeline's name anywhere in the page (rules 3 and 7); a save by any of
  them is refused in the same words and writes nothing. The stored order is read through the dataset's own route, which names no
  pipeline the person may not see and counts none. A read that failed says so and is never drawn as an empty table (rule 2).
- **The model.** The page says that every pipeline that loads the dataset maps into its domain model, on 1 Model. The Model place is
  not yet a page of this service, so it is named and not linked; when it is, the name becomes a link.
- **Keyboard (rule 13).** The page's one action beyond links is the order form: each tick box and the button are native controls, reached
  by Tab, set by Space and sent by Enter; nothing needs a handler, no tab stop is above 0, and every control (the frame's switch, each
  tick box, the button) has its label. Scenario DM's DM12 proves it for the controls, and `keyboard/studio-dataset-map.spec.ts` has a
  case that sets a link and saves it from the keyboard, end to end.
- **The GOV.UK tree's page** is its own later build. This section is the Default tree's.

### 1.3 The Model step (slice IS2a, 23 November 2026; ADR-140 Amendment 22 items 1, 3 and 4; ADR-152 decisions 6, 7, 12 and 13; X5 and X7)

The Model step is the Studio page that shows one dataset's domain model and lets a person open, save and discard its draft. It is a
server-rendered page of the `pages` service (`/studio/model`, in the Studio's frame: its dataset switch, readiness strip and five
places, the first of which now links to it), built first for the Default tree. **There is no React Model step to copy**
(`ModelTab.tsx` is a sentence and a placeholder), so its scenario (`08_ACCEPTANCE_SCENARIOS.md`, Scenario MS) is written from the
decision records, the prototype's Model step and the owner's rulings of 21 and 23 November 2026, not from a screen.

- **What a type record carries.** An entity type the dataset's model adds carries its class (one of the five POLE classes), its
  identifiers and its matching rule: the rule for when two records are the same, which lives on the type record and not on each
  pipeline's element (ADR-140 Amendment 22 item 3; the owner, 21 November). The matching rule names a field and what to do on a
  match, `reference` (use the record held) or `create` (make a new one each time), the two values the matching code knows; the
  field must be one of the type's identifiers or one of its indexed properties, because a lookup finds a record by those and no
  others, and the Conduit refuses any other. A property record names its type, its value type and whether it is indexed. The
  class, identifiers and properties are the ontology's own (`EntityTypeDef`, `PropertyDef`); the matching rule is new, and is
  carried by the draft's entity-type extension (`ModelExtension`).
- **What it shows.** The dataset's name; the draft's types as a table, and the live version's as another beside it, each with a
  caption and the columns Type, Class, Identifiers, Matching rule and Properties, one row for each type with its name as the row's
  header, and each property drawn in its type's row with whether it is indexed, in words. The POLE core and the packs are named
  in a sentence, since they are the ontology's. Who holds the draft and since when is said in a sentence. A version with no types
  of its own, no draft and no live model are each said in words, with no table.
- **What it does.** A draft is opened, saved and discarded by native forms with a button each, carrying the anti-forgery token, the
  case and, for a save and a discard, the **expected version** and the **expected revision**: the version and the revision the person's
  copy was read at, in hidden fields. The version alone cannot tell two copies of one draft apart (a save keeps it, and a draft
  discarded and opened again at the same live version takes it again), so the draft also carries a revision, a token the store makes
  when the draft is opened and changes on every save and never repeats. The page hands the Conduit those very values, the Conduit's
  store refuses a draft that is no longer that copy, and **a stale one is refused**, whether the draft was made live and opened again,
  saved again, or discarded and opened again: the page says the copy was out of date and what the draft is now, shows the draft as it
  now is and keeps what the person typed (in the save form, or listed where there is no draft, or the draft is another person's, to
  hold it). A save from a copy of a draft that is gone is sent like any other and refused by the Conduit. Save edits the starter packs' pinned versions; the type form's editing, reference lists and Make live are later
  slices of this build.
- **Who may act.** A draft is saved into, replaced and discarded by **only its creator** (C186; ADR-152 X5): the page offers the forms to
  the creator and says who holds the draft to anyone else, and the Conduit refuses anyone else's request all the same, in words
  that name who holds it and none of what is in it. The check is the store's and comes before the version check.
- **Access.** The page reads and writes as the person, through the Conduit, which refuses a person without `edit_target_model` and
  a dataset their cases do not read. A person without the right, a dataset no case of theirs loads into, one the Conduit no
  longer opens and one that does not exist all read the same words, with no table, no form, no count, no type's name and no
  dataset's id anywhere in the page (rules 3 and 7). Only the store's own words are shown for a refusal of a write; any other
  answer is the page's own sentence.
- **Failures.** A read or a write that failed is said in an alert (`role="alert"`), with the words from the page's own words module,
  and is never drawn as an empty model (rule 2): what was typed is kept and nothing is said to have changed.
- **Scripts off, and keyboard (rule 13).** The page works with scripts off: the lists are tables and the actions are forms. It adds
  no action beyond links and forms, and each control is a native tab stop with its label; nothing needs a handler, and no tab stop
  is above 0. Scenario MS's MS14 and MS17 prove it.
- **The word is Pipeline.** The page says Pipeline and never "recipe" (ADR-140 Amendment 9 decision 1), and domain model and never
  "target model".
- **The GOV.UK tree's page** is its own later build. This section is the Default tree's.

### 1.4 The Pipelines page (slice IS4a, 28 November 2026; ADR-140 Amendment 22 items 1 and 2; ADR-152 decisions 6, 7 and 12)

The Pipelines page is the first part of the Studio's Pipelines place as a server-rendered page of the `pages` service
(`/studio/pipelines`), **read-only**, in **both trees**. Its scenario is `08_ACCEPTANCE_SCENARIOS.md`, Scenario PP. On the
Default tree it stands in the Studio's frame, whose **3 Pipelines** place now links to it. The GOV.UK tree has no Studio frame
yet, so its page stands on its own, as that tree's other pages do: with no case asked it lists the person's cases as links, and
a case's pipelines are those of the dataset the case loads into.

- **The list.** The pipelines that load the dataset, as a table with a caption and the columns Pipeline, Status and Version,
  sorted by name, each name the row's header and a link to that pipeline's page. A previous version is not listed, and nothing
  is counted.
- **One pipeline's page.** Its name, status and version, and its steps in order from **left to right**, in the order the
  pipeline canvas lays them out (by the longest path from a step nothing feeds). Each step shows its number, its kind in the
  Studio's words and its name, and nothing it is set up with. The steps are an ordered list in one row, which scrolls and does
  not wrap. Each join the pipeline has is one line, drawn above the row in plain SVG from the step to the step it feeds, with
  **no graph library** (and no script and no inline style); the same is said in words under each step ("Fed by: step 1, …"),
  which is what a screen reader reads, the drawing being hidden from it. A pipeline kept without a graph is drawn as the chain
  of stages the Conduit reads it as. A pipeline with no step says so.
- **Keyboard (rule 13) and scripts off.** Each step is a link to its own place on the page, so each is a native tab stop in the
  order drawn; the step an address names is shown with a heavier edge. Every action is a link. The page needs no script.
- **Access.** Both reads are the Conduit's, made as the person: the case's list of pipelines and one pipeline's own read, each of
  which needs **Edit pipelines** and gives only the person's unit's pipelines in the case's datasets. A pipeline is asked for
  only when the list holds it as one of this dataset's, and an identifier that is not a plain name is never sent on. A pipeline
  that is not there and one the person may not see get **the same words** and status (on the Default tree one sentence in the
  frame; on the GOV.UK tree the page of a path nothing serves), with no name, step or count of what is hidden (rules 3 and 7).
- **Failures.** A read that fails, or an answer that is not a pipeline, is said, and is never drawn as an empty list or a
  pipeline with no steps (rule 2).
- **What is not in this slice.** The page changes nothing: it links to the Studio in the workspace, which stays where a pipeline
  is made and edited. IS4a built **no drawer** and no preview of a step; the editing steps, "use it only" with its hold, Test,
  Deploy and Show YAML are later slices of IS4, and the Map editor is IS4m. The editor that grows out of this page on the GOV.UK
  tree, a step's drawer first (slice IS4b), is §1.5; the Default tree's page keeps none of it until its twin (0.7.5).

### 1.5 The pipeline editor (slices IS4b to PV2, DM1 and DM2; ADR-140 Amendment 22 items 1, 2, 5 and 6, and Amendment 23; the owner's word of 29 November 2026)

The owner's word of 29 November 2026: the whole pipeline editor is built in one go, as one chain of parts, on the GOV.UK tree of
the `pages` service, at IS4a's page (`/studio/pipelines`). This section states the whole editor as the owner described it. Each
item names the part that builds it and says **as built** or **to be built by** that part; a part changes only its own items, from
the second to the first. The decision record is ADR-140 Amendment 23 (applied 29 November 2026); its point is named beside each
item it carries. The scenarios are `08_ACCEPTANCE_SCENARIOS.md`'s PD (a step's drawer and preview), PE (editing by form), PC (the
drawn canvas), MF (the Map step) and Scenario DM's rows from DM25 (the drawn dataset map). The Default tree's twin of every part is
owed for 0.7.5.

**The editor, item by item.**

1. **A palette** of sources, transformations, and the domain model's items and links (Amendment 23 point 1). *As built
   (IS4g2a)*, below; an item dropped as a target and a link drawn on the canvas: *as built (IS4g2c)*, below.
2. **Boxes dragged onto a canvas, left to right** (point 1), the canvas drawn by the server as plain SVG, each box a link, so the
   drawing works with scripts off (point 9). The drawing, read-only: *as built (IS4g1)*, below; boxes dragged on, or added by
   keyboard: *as built (IS4g2a)*, below.
3. **Boxes joined by their dots, by pointer, and by keyboard: press one dot, then the other** (point 1). *As built (IS4g2b)*, below;
   the line form that does the same job with scripts off: *as built (IS4c2)*, below.
4. **The join-two-sources step** (the Join of `schemas/staging.py`, two tables on a declared key). *As built (IS4c2)*, below.
5. **The staging container is not in the graph** (Amendment 22 item 5): each step is a box, and nothing groups them. *As built
   (IS4a)*: the page draws each node the pipeline holds as its own step, and no node stands for the staging steps together.
6. **Target items**, each with one of three choices, worded "use it, or create" (`reference`), "use it only" (`reference_only`)
   and "create" (`create`), with none chosen for the person (point 5). "Use it only" in the engine: *as built (IS4f)*. Chosen by
   form: *as built (IS4c3)*; dropped on the canvas: *as built (IS4g2c)*, below.
7. **Target links**, each joined from two items (point 2): the recipe's one row template, an item a template entity and a link a
   template edge, drawn as the pipeline's last columns. By form: *as built (IS4c3)*; drawn on the canvas: *as built
   (IS4g2c)*, below.
8. **The rule that a pipeline must finish in at least one target item or link, said in words** (point 4): while it writes
   nothing, the page says so and offers neither Test nor Deploy, and the draft may still be saved. The page's words: *as built (IS4c3)*; the Conduit's own refusal at Test and Deploy (`pipeline_writes_nothing`, row X10): *as built (IS4e)*.
9. **A preview of up to ten rows at every step**, as a table. *As built (PV1)*: the drawer's Preview, described below; the graph
   preview drawn with Sigma: *as built (PV2)*, below.
10. **The definition**, read, and edited by form, by whoever the Conduit lets save the pipeline (`edit_pipelines`), expert steps
    needing `write_sql_transforms` (the owner's O6). *As built (IS4d)*: described below.
11. **Edit as SQL**, offered only to holders of `write_sql_transforms`: the SQL step's editor; on any other box it adds an SQL
    step reading that box; it never writes SQL for the person and never translates a guided step (point 6). With the fuzzy
    match's editor: *as built (IS4h)*, below.
12. **The suggested mapping**, worked out by the page from the profile's recognised patterns, shown as suggestions, each
    confirmed one at a time, never stored, with no "accept all" (point 7). With the Map step's bindings by form: *the bindings as built (IS4m1a)*, below; the
    suggestions *as built (IS4m1b)*, below; the row template drawn with Sigma and a column dragged onto an element, or bound by keyboard: *to be built by IS4m2a
    and IS4m2b*.
13. **Test, Load now and Deploy** from the editor (Load now is the pipeline's "Deploy and run now"), *as built (IS4e)*; and
    the same three from the dataset map, *to be built by DM2*. The dataset map drawn with lines from the sources through the
    pipelines to the domain model, with no line between two pipelines (point 8; the owner's O12): *to be built by DM1*.
14. **Every drawn canvas has a scripts-off form or table beside it that does the same job, and a keyboard way to every action**
    (point 1; ADR-152 decision 1; the standing rule that an action is reachable by keyboard only once a keyboard case proves it end to end). Each part holds its own action to it, with a keyboard case and a
    scripts-off case of its own.

**A step's drawer, read** (*as built, IS4b*; Scenario PD). On a pipeline's GOV.UK page each step is a link to the same page with
the step named (`?case=…&pipeline=…&step=<step id>`), and each item and link the pipeline makes is a link of its own
(`&item=<n>`, `&link=<n>`, counted from 1 in the row template's order). With one chosen, a drawer beside the steps (an `<aside>`
holding a summary card titled with the step's name and kind) says that step's settings in words, in the Studio's words for each
key and choice, and changes nothing:

- a source, its connector profile, the file as stored and the registered source it was made from, when it names one;
- a staging step, the tables it reads (each by its step's name where it is a step or source of the pipeline, else as stored) and
  each of its own keys, by the React drawer's label; a Join, its two tables, its two keys, how it keeps rows and the columns it
  brings across;
- an SQL step, its summary and its SELECT; a fuzzy match, its tables, its comparisons, its blocking keys, its threshold and the
  SAME_AS it writes; each read-only;
- a target item, its type, its class, what it is matched on and its choice in words; a target link, its type and its two items;
- the load, the dataset it writes into by name, with a link to that pipeline's load rules where this tree serves the load rules
  page, and plain words where it does not;
- a kind this build does not know, its kind as stored and "shown as stored", never a blank drawer.

The drawer has **Close**, a link back to the pipeline at the step's own place (`#step-<n>`), from which the next Tab is the step
itself, and **Preview** (below). A step, item or link the pipeline does not hold, or one the reader may not
see, reads as the pipeline with no drawer and one notice that it is not in this pipeline, the same words for every reason. The
drawer reads nothing more than the pipeline's own read: one read of it a page, never one a step. An answer that is not a whole
pipeline (any of `StudioRecipeDraft`'s required fields missing) is said in an alert, never drawn as a drawer with blanks (rule 2).

**A step's preview** (*as built, PV1*; Scenario PD, rows PD15 to PD26). The drawer's Preview (`&view=preview`) takes the settings'
place, with a link back to Settings, and says that a preview is not Test: it marks nothing, writes nothing, and offers no Test or
Deploy. What it shows:

- **the pipeline's own source, and its profile:** the sample's rows, one read a row (`GET …/map/sample-rows/{i}`) from row 0 until
  the sample's last row or ten rows, as a table whose caption says "The first 10 rows of the sample" or "All 4 rows of the
  sample". The staging preview refuses a source's table (it previews steps only), so these reads are the source's only way.
  Another source of the pipeline has no reads of its own: it is previewed in the steps that read it;
- **a staging step:** the staging preview of that step (`POST …/staging-preview`, with the pipeline as the page read it), its rows
  said as from the first ten rows of each source, and the save gate's refusals listed above the table in their own words;
- **a target item, a target link, the map and the load:** what the targets would make, from Test's dry run, which marks nothing
  (`POST …/preview-graph`), as the Test page's tables (items by type, created and used; links by type; rejected rows by cause).
  It needs the right to test pipelines: for a reader without it, the right's words are said and the dry run is never asked for.

**The graph preview** (*as built, PV2*; Scenario PD, rows PD39 to PD46): with scripts on, a target's Preview gains "The graph the
first rows would make", above its tables, drawn read-only by the graph module's page entry (`apps/pages/modules/graph/preview-graph.page.ts`,
Sigma through `mountGraph`) from the page's data block (`server/pipelinePreview.ts`'s `previewGraphOf`): the dry run's own nodes and
links, **type by type no more than its tables count**, and none of a type they do not list, each re-keyed and labelled by its type and
its place among its type's ("Organisation 1"), so no identifier of a node reaches the page. Rejected rows are in their table alone.
The drawing is one tab stop; the arrow keys reach every node, then every link, each said by its label and type. Without
`verify_pipelines` there is no region and no data block. With scripts off the region says "The graph needs scripts; the tables below
show the same rows." The preview's own address is `/studio/pipelines/preview?case=…&pipeline=…&step=<id>` (or `&item=<n>`,
`&link=<n>`; `FUNCTIONS.yaml` `studio-preview`), which reads nothing and sends the person on. It is a page that mounts Sigma, so the
window gate (ADR-152 I20, whose planted fault names the Studio's graph preview) holds it until WS4b closes the version window.
A value the Conduit shape-masked is shown as sent and the masking said. A refusal of any kind (the right, the case, its level, a
pipeline gone since the page read it) is one sentence, with no row, count or column; an expert step the saved pipeline does not
hold, previewed by a reader without `write_sql_transforms`, is that refusal's words. A failure is an alert, never an empty table.

**The definition** (*as built, IS4d*; Scenario PD, rows PD27 to PD37). A pipeline's page links to its **Definition**
(`&view=definition`): the text the Conduit writes of its steps, each with its settings, and its lines (`GET …/pipeline/yaml`),
headed "The definition of *name*, version *n*". The word is "definition", never "YAML": where the Conduit's own refusal says
"YAML", the page says "definition". **Who may edit it** is whoever the Conduit lets save the pipeline (the owner's O6 (a)): for a
draft whose case the person holds at the editor's level or above, the text is in a labelled field with **Save the definition**, a
POST of the page that sends exactly `{"text": …}` with `PUT …/pipeline/yaml` and goes back to the definition with a banner. A
viewer, and a deployed pipeline, read the text in a block of its own with the words for why. The page never refuses a save from its
own guess of a right: the gate's refusals (a cycle, a text that is not a pipeline), an expert step changed without
`write_sql_transforms`, and a composite case are the Conduit's, said in its words in an error summary, with what was typed kept and
nothing saved. A save carries the text the person began from, and the page reads the stored definition again just before the save: if it is no longer that text, someone changed the pipeline meanwhile, and the save is refused in words before anything is sent, the typed text kept (the owner's O7 (a); the PUT carries no expected version, so this check is not atomic). A composite case is known only from that refusal: no read tells the page a case is composite before a save. The text
is a declaration, read by the Conduit and never run (rule 8); nothing on the view runs.

**Editing by form** (*as built, IS4c1*; Scenario PE). A pipeline's page links to **Edit the pipeline** (`&view=edit`) for a
person the Conduit would let save it (the editor's level on the case, a draft); a viewer, and a deployed pipeline, are told why
there is none. The editor's forms are the scripts-off twin of the palette and the drag (items 1 to 3), and IS4g2a's drawn
gestures will submit the same forms:

- **The working copy.** The graph being edited is carried in the page as one hidden field (`working`, a `PipelineGraph`), with
  the stored graph it began from (`base`) and how many changes it holds. Nothing is kept on the server between two forms. Every
  form re-reads the copy and never trusts it (a size cap, its JSON, every node a kind the Studio knows with a unique id, every line
  between two of its nodes); a copy that fails is refused in words and nothing is sent. "Not saved yet: 2 changes" says what it holds.
- **Each edit** is one of `packages/glass-shared/src/ingest/pipelineEdit.ts`'s pure functions, ported with React's own tests from
  `apps/workspace/src/ingest/dag/` (whose files are unchanged): **Add to the pipeline** adds a registered source's whole branch
  (source, profile, map and load, wired to the domain root, so the gate's rules hold), or a one-input step (Lookup, Filter, Derive,
  Dedupe) reading the box chosen, Map then reading the new last step; a step's **settings** are a form whose every choice is from a
  catalogue (a Lookup's list from the dataset's offered lists, a key's normalising from the text adapters, a Derive's operation from
  Derive's catalogue with that operation's typed settings, a Filter condition's test from its four), with no expression (rule 8);
  **Remove selected** removes a step and redraws the lines, and refuses, in words, the domain root and a source a step still reads.
  Without the right to add files the Sources group is not drawn, a sentence says why, and nothing is counted.
- **The save gate's words, live.** After each edit the gate is asked what it would refuse in the copy (`POST …/staging-preview`,
  which judges the pipeline it is sent and writes nothing) and its words are listed above the steps. That route previews a step, so
  for a copy with no transformation the gate is not asked, and the page says so; a gate that could not be asked is an alert, never
  "nothing to refuse".
- **Save the pipeline** sends the copy with `PUT …/pipeline` and goes back to the pipeline with a banner; **Discard changes** is a
  link back to the stored pipeline. Before the save the page reads the stored pipeline again just before the save, and refuses in
  words, the copy kept, if it is no longer `base` (the owner's O7 (a); the PUT carries no expected version, so this is not atomic).
  Every refusal of the save is the Conduit's, in its words, the copy kept: the gate's, a viewer's, a composite case's, an expert
  step changed without `write_sql_transforms`. The page never refuses a save on its own guess of a right.
- **Join and Union** (*as built, IS4c2*). Add to the pipeline offers a Join and a Union, each reading the box chosen in Reads and a
  second, different box. A Join's drawer sets its two tables, its two key columns (each chosen from its side's columns, read as the
  person may read them: a step's from its staging preview, the pipeline's own source's from its sample; a box whose columns are
  withheld from the person lists none and says so; one whose columns are not known until it is profiled is typed), a key's
  normalising from the text adapters, which rows it keeps ("Keep only rows that match" or "Keep every left row", none chosen for the
  person) and the right side's columns to bring across. A Join with no key, or no choice of rows, is refused in words. A Union's
  tables are tick boxes, two or more. The gate's own words say the rest (the marking guard of ADR-140 Amendment 19, tables of
  different columns).
- **The line form, the twin of the dots** (*as built, IS4c2*): **Join two boxes** takes a From box (a source or a step) and a To step,
  with a side for a Join, and **Add the line** sets what the To step reads: a one-input step's input is replaced, and the page says
  what it read before; a Join's chosen side is filled; a Union gains the table. A line into anything but a step, one that would make
  a cycle, and one into a Join with no side are refused in words naming both boxes. Each step's drawer lists its lines in, each with
  **Remove this line**. Nothing groups steps (no container: ADR-140 Amendment 22 item 5).
- **Target items and links** (*as built, IS4c3*; Amendment 23 points 2 to 5). The working copy carries the pipeline's one row
  template beside its graph, re-read and never trusted as the graph is. Add to the pipeline's **Domain model** groups offer an item
  of each type the domain model holds, grouped by its POLE class (`GET /v1/ontology`, read as the person), and a link between two
  items: once its From and To items are chosen, the link types the model allows between their two types are offered (a system or
  probabilistic type, `SAME_AS` and `NOT_SAME_AS` never), or React's sentence when none does. An item's drawer sets its name (a name
  another item holds is refused; a rename carries its links' ends), **When a record matches** as three radios, "Use it, or create",
  "Use it only" and "Create", each with what a miss does and none chosen for the person, and **Match on**, the type's identifiers and
  indexed properties alone, needed by the first two. Every item and link reads one table, named above them ("Every item and link
  reads the table of …"), and a line into them from any other box is refused in words naming it. While the template holds no item
  and no link, a warning above the pipeline says "This pipeline writes nothing yet. A pipeline must finish in at least one item or
  link of the domain model.", and the draft may still be saved. **Save the pipeline** sends the graph, then the template when it
  changed; the stale check of O7 (a) holds the template to the one the editing began from too. If the second is refused, the page says
  "The pipeline's steps were saved; its items and links were not.", with the Conduit's words, and never that both saved.
- **Edit as SQL** (*as built, IS4h*; Amendment 23 point 6; the owner's O5 (a)), offered to holders of `write_sql_transforms`
  alone, the right read from `GET /v1/me/rights`: on an SQL step's drawer it opens that step's form; on any other box's drawer it
  adds an SQL step reading that box, its SELECT and summary left empty for the person to write. It never writes SQL for the person
  and never translates a guided step. The SQL step's form holds the tables it reads (tick boxes), its SELECT (the one field of the
  editor that holds a declaration in a language: ADR-140 decision 12, the expert-mode exception to the guided mode's no-expression rule), and a required summary in
  plain words; **Check SQL** applies the form to the copy and asks the sandbox's gate (`POST …/sql-check`), in its words, saving
  nothing. A **fuzzy match** is in Add to the pipeline for a holder alone: its two tables, its comparisons and blocking keys (each a
  pair of columns and a method from the catalogue), its threshold (a number strictly between 0 and 1), the columns it brings
  across and the two items its SAME_AS joins; the page says what it writes, a scored SAME_AS marked inferred until a person
  confirms it, never a merge. Everyone else reads an expert step whole and read-only, its SQL in a block of code, with a sentence on
  the right it needs and no Remove. A forged post of either is sent and its refusal said in the Conduit's words.
- **Test, Load now and Deploy** (*as built, IS4e*; Amendment 22 item 7; ADR-152 X10). The editor offers **Test**, **Deploy as
  v*n*** and **Deploy and run now** (the scenario's Load now: there is no load of an undeployed pipeline), each by its right
  (`verify_pipelines`; `publish_pipelines`; both of those and `run_pipelines`), a sentence naming the right where it is not held.
  Each is the Test and Deploy pages' own action (`testPipeline`, `deployPipeline`), so the same press sends the same calls from
  either place, and a run is never sent after a refused deploy; the outcome (Test's report as tables, or the deploy's and the run's
  words) is shown on the pipeline's page. They act on what is saved: while the editor holds unsaved changes they are not offered
  and the page says to save first, saving nothing for the person; while the pipeline writes nothing they are not offered and the
  finish rule's warning stands in their place. The Conduit refuses such a pipeline at Test and Deploy too (`pipeline_writes_nothing`,
  `03_CONDUIT_MIDDLEWARE.md`).

**The canvas, drawn by the server** (*as built, IS4g1*; Amendment 23 points 1, 2 and 9; Scenario PC). A pipeline's GOV.UK page
draws the pipeline above IS4a's list of steps, as plain SVG in a `<figure>`, left to right as the owner drew it. The layout is
`packages/glass-shared/src/ingest/pipelineLayout.ts`: React's `pipelineLayout` ported with React's own cases (columns by the longest
path that feeds a box), and `canvasLayout`, which folds out the stored nodes the drawing does not show (the domain root, each
source's profile, the map; a line through one runs past it), stands the row template's items in a column after the last step and its
links in a column after the items (each link drawn from its two items; the one table every item reads is the line from the last
step into each), and draws the load as the end box, "Loads into *dataset*". Each box is an SVG link to its drawer, the list's own
address, with a title of its kind and name; an expert step's edge is dashed and its title says it is an expert step; the chosen box
is outlined. Each line is a path with an arrowhead, said once in the figure's own words ("Orders feeds Orders with suppliers.").
While the pipeline writes nothing, the finish rule's words stand where its items would. **The list beside it stays the canvas's
twin and the keyboard's way**: the drawing's links take `tabindex="-1"`, so the drawing adds no tab stop, and every box it draws is
one of the list's steps, items or links (the list also keeps the stored nodes the drawing folds out). Colours are the stylesheet's
classes alone, from the design tokens; no script, style attribute or handler; with scripts off the drawing shows and each box still
opens its drawer. A pipeline of more than 60 boxes is not drawn, said in words, and the list shows it whole; never a part of it.

**Editing on the canvas** (*as built, IS4g2a*; Amendment 23 points 1 and 9; Scenario PC, rows PC14 to PC24). In the editor
(`&view=edit`) the canvas draws the **working copy**, not what is stored, and each box's link goes to its entry in the editor's list
(a link to the read-only drawer would leave the working copy behind). `apps/pages/modules/pipeline-canvas.ts`, a plain TypeScript
module loaded in the editor alone (so never for a viewer, nor on the read-only page), adds:

- **the palette** beside the canvas, drawn from the editor's own *Add to the pipeline* form: its groups and items, in its order, as
  the rights allow (no Sources without `add_ingest_files`), each item a button that may be dragged;
- **an item dragged onto a box** adds it reading that box (a Join or a Union reads the chosen box too); dropped on empty canvas it
  reads the chosen box, or nothing, and a step that reads nothing is the form's own refusal; never a box the person did not name;
- **an item pressed** (Enter) adds it reading the chosen box, its words saying so before it is pressed ("Adds a Filter reading
  Orders with suppliers");
- **the choice**: one box of the drawing is a tab stop in the editor, the chosen one, and the arrow keys move it along the boxes in
  the list's order; Enter opens its drawer by the list's own button; Delete removes it by the editor's own Remove, with Remove's
  refusals (the root, a source a step reads) in words, and a box Remove is not offered for (an expert step, to a person without
  `write_sql_transforms`; the load) said so.

**The module sends no request of its own**: each gesture fills the editor's form and submits it as a person pressing that form's
button would, so the gate, the rights, the working copy's checks and the access tests are the forms'. The page is drawn again by the
server, which says what an add or a remove did in the editor's status region ("Added a Filter reading Orders with suppliers.",
"Removed Filter.") and names the box to focus, the step just added or opened. The module's words are the server's, written into the
figure's data. Nothing is saved until *Save the pipeline*, so *Discard changes* brings back anything a gesture did. With scripts off
there is no palette and the drawing adds no stop: the editor's forms do every action.

**The dots** (*as built, IS4g2b*; Scenario PC, rows PC25 to PC34). In the editor the module draws each box's dots, each a labelled
SVG button and a tab stop of its own: an output on the right of a source or a step ("Output of Orders"), an input on the left of a
step ("Input of Depot names"; a Join and a fuzzy match have two, "Left input of …" and "Right input of …"), and an input on each
target item (into the one table every target reads). A source has no input dot. **Press one dot, then the other**: by pointer,
drag from one to the other, or press each; by keyboard, Enter on each. The first press holds the dot and the canvas's status says
so ("Output of Suppliers chosen: now choose an input, or press Escape."); Escape, or the held dot pressed again, lets it go and
nothing is sent; an input may be pressed first. The second press sends *Join two boxes* (IS4c2's line form) with From, To and the
input's side, never a side guessed; a drag released anywhere but a dot sends nothing. **A line removed by keyboard**: with a box
chosen, *L* says each line into it in turn ("Line 1 of 2 into Orders with suppliers, from Orders. …") and Delete removes the line
said, by its drawer's *Remove this line*. The refusals are the line form's, naming both boxes (a cycle, a line into a source, a
line into the targets from any box but the one table), and the server says each line joined or removed in the editor's status
region, the box the line goes into given the focus. With scripts off there are no dots, and *Join two boxes* does the same.

**Items and links on the canvas** (*as built, IS4g2c*; Amendment 23 points 2 and 5; Scenario PC, rows PC35 to PC44). A type of the
palette's *Domain model* group, dragged onto the canvas or pressed, sends the editor's Add form with that type, and the page comes
back with the new item's drawer open, **because its choice is still to be made**: until it is, the item is drawn saying "Choose its
match" (its title: "Choose: use it, or create; use it only; create"), and *Save the pipeline* is refused in words naming the item,
with nothing sent. Nothing is chosen for the person. Each item has a link dot ("Link dot of org"): pressed, then another item's (by
keyboard or pointer, Escape to let go), it links the two, from the first to the second, by the link types the domain model allows
between their types: with **one**, the link form is sent with it; with **several**, the link form opens with its two items set and
the type for the person to choose, **none is taken for them** (React's Map step takes the first that fits; the pages do not); with
**none**, React's sentence is said and nothing is sent. The first item or link added to a pipeline that writes nothing takes the
drawn finish warning away, and the status region says it now finishes in an item. With scripts off there is no palette and no dot,
and the editor's forms add the item and the link. **The canvas's own address** is `/studio/pipelines/canvas?case=…&pipeline=…`
(`FUNCTIONS.yaml` `studio-pipeline-canvas`; two rows may not share a route, and the Pipelines page's is
`studio-pipelines-place`'s): it reads nothing and sends the person on to the pipeline's editor, where every check is the editor's.

**The Map step, by form** (*as built, IS4m1a*; §4; Scenario MF). An item's drawer and a link's have *Map its fields*, which opens the
Map step in the editor (and `&view=map&item=<ref>`, or `&link=<n>` counted from 1, opens it from an address). It binds the item's
fields, its type's identifiers then its properties, each once, to columns of the one table every target reads, **through a Knowledge
Adapter of the Conduit's catalogue (`GET /v1/ingest/transforms`) and never an expression** (rule 8). A field is bound in three
choices, each from a list: **the adapter first** (or none, the column as it is), because it says how many columns it reads; then
that many columns, leaving out any column the profile tried that adapter on and found none of its sampled values parse; then, for a
structured adapter, its part (`person_name(part=family)`), never the bare transform. Each refusal is in words and changes nothing:
too few columns, a column the adapter does not fit, a part missing, an adapter not in the catalogue. A link's time is *Not
recorded* or *From a column*, and only a column chosen there is saved; set with neither chosen, it is refused. The columns, each
with what the profile recognised it as (at 0.6 or more, `PATTERN_MATCH_THRESHOLD`) and its value in the current row of the sample,
are listed with what reads each; the columns no binding reads and nobody ignored are counted and named at the top ("3 columns not
mapped: …"), and each may be ignored with a note, which the save sends in `unmapped_fields`. The sample is read one row at a time
(`GET …/map/sample-rows/{i}`), "Row 5 of the sample", with no ▸ on the last; a shape-masked row is shown as the Conduit sent it,
and said to be masked. Its reads are the person's (the profile, the row, the catalogue): a read refused is one sentence for the whole
step, with no column's name, value or count and no binding of the stored template drawn; a read that failed is an alert, never an
empty list. Every change goes into the editor's working copy (the template, and the ignored columns, carried in every form as
`unmapped`); *Save the pipeline* sends them, and its refusals are the Conduit's (a Document's `object_ref`, which the engine alone
sets; a viewer; a composite case). The drawn template is IS4m2a's.

**The suggested mapping, by form** (*as built, IS4m1b*; Amendment 23 point 7; the owner's O10 (a); Scenario MF, rows MF10 to MF12).
Each time the Map step is drawn, the page works out suggestions from the profile's recognised patterns
(`packages/glass-shared/src/ingest/suggestMapping.ts`, with golden cases) and draws each beside the field it fits: "Suggested:
contact_number (msisdn, 98%)", with *Use this suggestion*. **The rule**, since the domain model names no adapter for a field: a
column is suggested for a field when the profile recognised it as an adapter at 0.6 or more (`PATTERN_MATCH_THRESHOLD`) and either
that adapter is the field's name (`msisdn` from `contact_number`, recognised as msisdn) or the column is the field's name
(`delivered_at`, through what it was recognised as); only an adapter of the catalogue that takes one column and no part; never a
column already read or ignored, nor one column for two fields (the earlier field has it), nor a field already bound; the best rate
wins, the profile's order breaking a tie. **Nothing is bound until the person uses that one suggestion**, which binds that one
field as their own binding would, through the same checks; a suggestion is **never stored**, never saved as a binding, and there
is **no accept all**. **Preview handling** asks the Conduit what the open item's or link's handling and provenance resolve to for
the current sample row (`POST …/map/handling-preview`, with the element's own override) and says them in words ("For row 1 of the
sample, this item is marked OFFICIAL-SENSITIVE, handling code H1, owned by unit-1; its provenance is asserted."); a preview refused
is one sentence. An override looser than the source's marking is the Conduit's refusal at the save, in its words
(`handling_loosened`). Setting a per-element override by form is not built: it needs the handling scheme's own reads.

**The row template, drawn** (*as built, IS4m2a*; Amendment 23 point 9; Scenario MF, rows MF19 to MF27). With scripts on, the Map
step gains a region, "What one row becomes", above its forms: the template's items and links for the current sample row, drawn by
the graph module's page entry (`apps/pages/modules/graph/map-template.page.ts`, Sigma through `mountGraph`, the one bundle the
drawing gate lets import Sigma) from the page's data block (`server/mapStep.ts`'s `drawnData`). **The block holds what the forms
show and nothing else**: each item's type, class and bound fields' values for this row, as the Conduit sent them (masked as sent),
each link, and each SAME_AS a fuzzy match of the working copy writes between two of its items, drawn as inferred. Each item is a
node coloured by its class's channel and labelled by its class, name and type; each link an arrow labelled by its type; an
inferred link is in the muted colour and its label says it is inferred. The drawing is one tab stop; the arrow keys move between
its elements, each said in the region's live text; Enter on one, or a click, sends the Map step's own action for it, so its
fields open in the forms (there is no second editor). ◂ ▸ redraw it for the row read. With scripts off the region says "The drawing
needs scripts; the forms below do the same job." A Map step whose reads are refused writes no data block. **Shapes by class
(circle, diamond, hexagon, pin) and dashed inferred links are not drawn**: they need Sigma's node and edge programs of `@sigma/*`,
which the drawing gate does not allow (`DRAWING_MODULES`); the class is the node's colour and its label's first word instead.

**Binding by drag, and by keyboard** (*as built, IS4m2b*; §4; Scenario MF, rows MF28 to MF37). A column is bound to a field in one
of two ways, both through the Map step's own bind and its checks. **By keyboard (React's path, kept):** *Choose* on a column holds
it ("delivered_at chosen: choose the field it binds, or let it go."), each field it fits offers *Bind delivered_at here*, Enter binds,
and *Let go* lets it go; each is a form, so with scripts off it works the same. **By drag** (with scripts on, the drawn template's
module makes the Columns table's rows draggable): a row dropped on a drawn item binds the one free field it fits, through the
adapter the profile recognised the column as; where several fit, the item's fields open with the column held for the person to
choose, and nothing is bound; where none is free, it is said and nothing changes. **What fits:** an item's free fields (none bound)
whose name is the column's or the adapter the profile recognised it as (at 0.6 or more); where none is named so, every free field.
A bound column's row is outlined and reads "Bound", never faded. A column forged that is not in the table is refused in words. **The
Map step's own address** is `/studio/pipelines/map?case=…&pipeline=…&item=<ref>` (or `&link=<n>`; `FUNCTIONS.yaml`
`studio-map-step`): it reads nothing and sends the person on to the pipeline's Map step, where every check is the editor's.

## 2. Stage 1 — Connect

Connectors are **profiles**, following the same pattern as map providers (ADR-016): a validated
YAML file in `connectors/`, so adding a new carrier's CDR layout is a file rather than a release.

**A source file is read only from inside the ingest folder** (`OSPREY_INGEST_ROOT`), wherever its
location came from — the picker, an upload, the folder watch, or a location a client sends on a
draft or a run. The location is resolved (a `..` walk, a link to elsewhere) before it is judged,
and one outside the folder is refused before anything is opened, in words that neither name the
path nor depend on whether it exists (the security review, 18 October 2026: a pipeline author could
read any file the server could; `tests/services/api/test_source_confinement.py`). **And only one of
the recipe's own dataset's files** (ADR-099 Amendment 3): one directly in the folder or its
`uploaded/` folder (placed before that amendment, offered to every case), or in the dataset's own
folder under either, exactly the files the dataset's listing offers. Another dataset's file is refused
at Connect and at the pipeline's save, in words, and every read of a source (Profile, Map, a step's
sample, Test, Preview, a run and the hash *Run now* is held to) passes the same check for the
recipe's dataset, so a pipeline saved before the check cannot read one either (ADR-140 Amendment 12,
the orchestrator's review; `tests/services/api/test_studio_staging_routes.py`).

### Structured connector catalogue

| Group | Sources | Notes |
| --- | --- | --- |
| Communications | CDR and IPDR from carriers; subscriber and toll reports | One profile per carrier layout. Header and column variance is the norm, not the exception |
| Mobile device | Cellebrite UFDR, XRY, generic forensic report exports | Prefer CASE/UCO where a tool emits it — it is the interchange standard and saves a profile per tool version |
| Financial | Card transactions, bank statements, ISO 20022 (`camt`, `pain`), SWIFT MT, crypto exchange exports | |
| Vehicle and movement | ANPR, telematics, travel and border records | High volume; almost always the largest event table |
| Records | Custody, incident, intelligence and case management exports | Usually CSV or XML out of a records management system |
| Generic | CSV, TSV, JSON, JSONL, XML, Parquet, Excel, SQL table or view | The fallback that always works |

### Connections beyond files (ADR-140 Amendment 13, as built 8 November 2026)

An administrator names a **SQL**, **API** or **JSON** connection (*Admin › Connections*; `POST
/v1/admin/connections`). A connection holds its settings and **the name of its secret, never its
value**: the value is the deployment's, `OSPREY_CONNECTION_SECRET_<NAME>` in `deployment.env`, declared
by name in `osprey.yaml`'s `connectors.secrets` so that only the Conduit is given it (ADR-140 Amendment
15), read only when a read needs it and never stored, audited or answered. A source author whose read
is refused is told so in fixed words; why (a host, a schema, a setting) is the administrator's.

- **SQL** (PostgreSQL): host, port, database, a login and its secret, the schemas its sources may
  read (never the server's catalogue), and TLS (`verify-full` by default, or `require`; a server
  without TLS is refused), with the client's own CA certificate if an internal CA signed the server's
  (ADR-140 Amendment 15). Each session is read-only from its first statement, and each statement is
  bounded at 60 seconds. The login must be **read-only**: *Test connection* and every read
  refuse a superuser, a login owning a table, or one with a write privilege on any table it can see,
  and the read runs in a `READ ONLY` transaction. A source names a table or view and, optionally, its
  columns; never an expression (a sandboxed SELECT is expert mode's, L1.5).
- **API**: an HTTPS base URL, no sign-in or a bearer secret, and paging by `page` or by a next link
  named at a dotted path (which must keep the base URL's scheme, host and port). Its host must be on the deployment's
  egress allow-list, `OSPREY_CONNECTOR_EGRESS`, which only an operator sets; a client's own CA
  certificate may be named as for SQL.
- **Private networks.** No SQL or API connection reaches inside the deployment or its network unless
  the operator admits the host by name or network in `osprey.yaml`'s `connectors.private_hosts`
  (ADR-140 Amendment 15); this machine, a cloud's metadata services and the deployment's own networks
  are never admitted, whatever is listed.
- **JSON**: files in the dataset's folder whose names match a pattern, their records at a dotted path.

**No connection reaches inside the deployment:** not this machine, the deployment's own services
(a dotless name), a cloud's metadata service or any private address, written in any form or resolved
to now. This is checked when the connection is named and again before every connection or request.

**Each read lands as the source's one file**, `uploaded/<dataset>/<source>.csv`, written to a
temporary name and renamed into place. Registration checks everything first, then reads once into a
new file (a name whose file exists is refused, never overwritten) and registers the source on it; a
refused registration takes the file back. From there it is a file source like any other: its folder
watch runs its deployed pipelines on each new read, a run keeps what it read as its load's raw rows,
and the watermark, the confinement and the rule gate apply as built. An incremental SQL source reads
only rows past its **cursor** (the highest watermark value it has read) and adds them to its file,
whose earlier rows may not have been loaded yet; a read that finds nothing leaves the file. Each run's
own watermark then reads only what that pipeline has not loaded. A read holding more than 500,000 rows or 256 MiB, or an API giving more than
1,000 pages, is refused whole (rule 2). *Refresh now* on the source page reads again; a scheduled poll
of a SQL or API source waits on the poll floor (R17) and is not built.

### Amazon S3 and Amazon Athena (L1.9 part 1, as built 11 November 2026; ADR-148 decisions 4 and 7)

Two more connection kinds an administrator names in *Admin › Connections*, bound to datasets as the others
are, each read **read-only** and landing as the source's one file exactly as above.

- **No key, no secret.** Neither kind has a field a credential could be put in: each read signs in as the
  deployment's own cloud identity (pyarrow's S3 filesystem and botocore, each given no key, so the SDK's
  own chain finds it; on the `cloud-platform` profile, the namespace's IAM role for service accounts,
  wired in part 2). The schemas refuse any other field (`test_neither_cloud_connection_takes_a_key_or_a_secret`).
- **No typed host.** The host is made from the region (and the bucket): `<bucket>.s3.<region>.amazonaws.com`
  and `athena.<region>.amazonaws.com`, and must be on the operator's egress allow-list before anything is
  read or tested, as an API's host must. A bucket name with a dot is refused (its own host name cannot be
  verified over TLS).
- **S3**: a connection names its region, bucket and the folder its sources may read under; a source names
  a folder under that and a format, CSV or Parquet, and reads every object of that format there and in
  the folders below, in key order, a hidden object (a `.`- or `_`-name anywhere below the folder: a
  part-file, a job's `_temporary/` or `_SUCCESS`) never. A folder is a name, never a pattern: it cannot
  climb out of the connection's. A listing answers a missing bucket as empty, so an empty folder is
  checked against the bucket and a missing one told so, at a read and at *Test connection* alike; the
  bucket is asked for only then, since asking needs `s3:ListBucket` on all of it, which a role limited
  to a prefix may not hold. A store's refusal is judged by its AWS error code, never by words in a key;
  a bucket in another region than the connection names (`PermanentRedirect`, `AuthorizationHeaderMalformed`)
  is told so, never followed there. The endpoint is named (`s3.<region>.amazonaws.com`, virtual-hosted),
  never taken from the environment. The folder is listed a page at a time by botocore (`ListObjectsV2`),
  whose client sends no request to any host but the one the egress allow-list names, and the listing
  **stops at 1,001 objects** (a folder marker counting as one), never taken whole. pyarrow's S3
  filesystem opens the objects and, for an empty listing, asks for the bucket: it is held to that host by
  its own arguments alone (the named endpoint, virtual-hosted), not by a guard on each request, and whether
  it would follow a region redirect is part 2's check. The Athena client is held as the listing client is. Rows of
  several objects are put together by column name; a header naming a column twice is refused. A Parquet
  date or time is written in ISO 8601, a decimal as written, a list as compact JSON; a binary column is
  refused.
- **Athena**: a connection names its region, workgroup, catalog, the databases its sources may read and,
  for a workgroup that names none, where Athena writes results. A source reads **a table**
  (`database.table`, made into `SELECT * FROM "database"."table"` from the two checked names: never an
  expression, rule 8) or **a named query** saved in Athena, run only if it is saved in the connection's
  workgroup, against one of its databases, and is one SELECT (or WITH … SELECT), **reading only the
  connection's databases**: every relation in every FROM list, at every depth (each WITH, subquery,
  LATERAL, UNNEST, set operation and join, and each relation after a comma, whatever came before it),
  unqualified (the query's own database), `database.table` or `catalog.database.table` within the
  connection's. Anything else, a second statement, a table function or a table of another database or
  catalog, is refused **before it is sent**; the check **fails closed**: a shape it does not follow (a
  comma it cannot attribute, a word after a relation it does not know, a join with no condition) is
  refused too, which may refuse a legitimate query the client then saves more plainly (the role's IAM
  policy is the second line, not the first). A string value is a string wherever a comment's marker is
  in it, a `--` comment ends at a carriage return as at a newline (as Athena's own SQL reads it), and a
  quoted name is never a keyword. Results are paged a thousand rows at a time; a query
  running past 300 seconds is stopped and refused. A result naming a column twice (`SELECT a.id, b.id`),
  or a row with more or fewer values than its columns, is refused, never written with one value in two
  cells or a value dropped. A query that does not parse or names a missing catalog, database or table,
  and a role Athena or Lake Formation does not grant, are refused in words, never read as no rows;
  Athena's own words lose any ARN or access key id before they are audited or shown to an
  administrator.
- **The caps are the same and refused whole** (rule 2): S3's objects are listed and their sizes summed
  before any is opened, more than 1,000 objects under the folder (of any format, hidden or not) is
  refused from a listing stopped at the 1,001st, a Parquet object's rows are counted from its
  footer before any is read and its values measured decoded, a row group at a time, before any becomes a
  row, and each object is read only as far as the room left; Athena's rows, bytes and pages are counted
  as they come and paging stops at the cap. A read past any cap is answered with its own type,
  `read_over_cap`, and fixed words for a source author; other refusals stay `read_refused`.
- **Test connection** lists the S3 folder one level (nothing opened) or asks Athena for the workgroup.
- **Proved against stand-ins** (part 1): SeaweedFS for S3 (`tests/connectors/test_s3_connector_live.py`,
  the same golden files, and the server's own access-denied and missing-bucket answers), and for Athena a
  recorded fixture behind botocore's real client that refuses what Athena refuses
  (`tests/connectors/athena_fixture.py`), and a recorded S3 behind the deployment's own listing client
  (`tests/connectors/s3_fixture.py`, `test_cloud_clients.py`). The fixtures' answers follow AWS's API
  reference and were not captured from AWS itself; `test_athena_connector_live.py`, run only on the
  client's platform, confirms Athena's. Every read path has its access-control test
  (`tests/services/api/test_cloud_connector_access.py`).
- **Part 2** (after P7): the namespace's IAM role in the `cloud-platform` render, and each enabled
  source's host added to the profile's egress allow policy (ADR-148 decision 7). **Checked there, against
  AWS itself**, because no stand-in here can: whether Athena fails a query that does not parse, or a
  catalog it does not hold, as an execution (modelled) or refuses it at the request; and S3's answers to
  a bucket in another region (`PermanentRedirect`, `AuthorizationHeaderMalformed`), which SeaweedFS, having
  no regions, never gives.

### Unstructured sources

| Group | Formats |
| --- | --- |
| Documents | PDF, DOCX, RTF, TXT, EML and MSG, HTML |
| Images | JPEG, PNG, TIFF, HEIC, and scanned document images |
| Audio and video | WAV, MP3, M4A, MP4, and interview recordings |
| Archives | ZIP and tarballs, unpacked one level with each member treated on its own merits |

Connect asks three things regardless of source: where the data is, what the handling marking on
it is, and what the legal basis for processing it is. None can be answered later — a source loaded
without a handling marking cannot be safely exported, and a source loaded without a legal basis
cannot be defended. **The classification within the handling marking is the one part that may be
left blank (ADR-068, owner ruling of 3 October 2026): a blank classification is recorded as the
scheme's lowest level, `PUBLIC` for the UK scheme, and Connect says so beside the box.** The
server makes this true on both the create and the edit route, so a draft never carries an empty
marking whichever client wrote it. A blank marking is therefore the *least* protective one; that
was the owner's choice and is why Connect shows "Left blank: recorded as PUBLIC" rather than
saying nothing.

### Where the data is, for a rendered deployment — the ingest root

**Owner ruling R6, 27 September 2026.** "Where the data is" was, until this ruling, a path the
analyst had to already know and type, and in a rendered deployment there was no path that worked:
`POST /v1/ingest/recipes` (now `/v1/datasets/{id}/ingest/recipes`) takes a `source_location` the
*Conduit's own container* must be able to read, and nothing was mounted there — making eight acceptance rows (B1–B3, B6–B8, B13–B18)
unperformable through the analyst's own door, not because they were hard but because there was no
door.

The deployment therefore has a fourth storage root, `components.storage.ingest`
(`05_DEPLOYMENT.md` §2.1's Components screen, beside data, staging and backups), **bind-mounted
read-only into the Conduit for every profile**. Connect's "where the data is" is then a
*selection*, not a typed path:

```
GET /v1/datasets/{id}/ingest/source-files
```

- **Datasets (ADR-099 Amendment 3):** asked of a dataset (ADR-140 Amendment 25: never a case).
  Besides the root and `uploaded/`, it lists the flat folder of that dataset, under the root (`<root>/<dataset>/`, an operator's
  drop) and under `uploaded/` (where an upload made in the case lands), each file marked with its
  dataset. The root's and `uploaded/`'s own files are those placed before the amendment, in no
  dataset; they are offered to every case, marked so, until an operator moves one into a dataset's
  folder (a raw file is not yet any dataset's data: what a load writes from it is stamped with the
  case's dataset). A dataset id that is not a plain folder name is never joined onto the root.
- **Authorisation:** `StudioRole.SOURCE_AUTHOR` — the same role that gates creating the draft the
  file will be attached to. Listing what you are about to point a draft at is that action one step
  earlier, so a principal who cannot create the draft has no use for the list.
- **Returns:** the files directly in the root, in `uploaded/`, and in each of the case's dataset
  folders (`<root>/<dataset>/`, `uploaded/<dataset>/`) — name, `source_location` (the container
  path), size and modified time, most recent first, each marked with its dataset or as in none.
- **Refuses:** anything outside the root (each entry is resolved *before* being compared against
  the resolved root, so a symlink pointing out of the mount is refused rather than offered),
  subdirectories, and dotfiles. A missing root is an empty list, not an error — Docker creates a
  bind-mount source that does not exist, so "the operator has not staged anything yet" is a normal
  state.

The analyst picks one and continues to Profile → Map on the existing canvas;
`ConnectDraftInput.source_location` is the chosen file's container path, so nothing about the rest
of the Studio changes. The mount of the root itself stays read-only: whatever puts evidence on the
host owns its contents.

**Upload from the analyst's computer (ADR-067, which amends R6; owner ruling of 3 October 2026,
"I need a file picker, not just the bar saying file path").** R6 deferred a browser upload past the
milestone. The owner has since asked for it, so Connect now has a **Choose file…** button that opens
the system's own file picker and uploads the chosen file:

```
POST /v1/datasets/{id}/ingest/source-files
```

- **Request:** the file's bytes as the raw request body (`application/octet-stream`), its name in the
  query string (`?name=`). Nothing is parsed as a form.
- **Authorisation:** `StudioRole.SOURCE_AUTHOR`, as for the listing, checked before a byte is read.
- **Where it lands:** `<ingest root>/uploaded/<dataset>/<name>`, the dataset being the case's first
  (ADR-099 Amendment 4 decision 4), under the one sub-folder the Conduit may write to.
  The renderer mounts it writable *over* the read-only root, so operator-placed evidence is still
  not writable. The listing shows both, the uploaded ones marked `uploaded`, and offers a file only
  under a name an upload would be accepted under (below): a file the operating system or a sync
  tool leaves in the folder, such as macOS's `Icon\r`, is not offered (found 9 October 2026).
- **Refuses (each with a sentence the Glass shows as it is):** a name with a folder part, a leading
  dot, a control character or more than 200 characters (400); an extension outside the list the
  connectors read (415); a name already present in the root or in `uploaded` — nothing is ever
  overwritten (409); an empty file (400); a file over `OSPREY_INGEST_MAX_UPLOAD_BYTES`, default
  512 MiB (413); an ingest folder the server cannot write, which is a deployment without the writable
  `uploaded/` mount (503, saying an operator must make it writable, not a bare server error). The size is counted as the body streams, so the limit stops the read; the declared
  length is checked first so an honest oversized upload is refused unread.
- **Written safely:** to a hidden part-file first, then linked into place only when complete, so a
  half-written file is never offered. A refused upload leaves nothing behind.
- **Audited:** `upload_ingest_source_file` with the name and the size, never the contents.

Typing a path or address stays available behind "Or type a path or address", for what a file
cannot cover (an `s3://` address, a developer's local path). Map's two recorded gaps (keyboard
binding, proposed templates) remain post-milestone.

## 3. Stage 2 — Profile

Automatic, and the studio does not let you map until it has run. For a structured source it
reads a sample — 10,000 rows or the whole file, whichever is smaller — and reports per column:

- Inferred type, and the confidence in that inference
- Null rate and distinct count
- Five sample values, **shape-masked** when the source's handling marking requires it
- **Pattern recognition against the Knowledge Adapters**: a column that looks like E.164 or a UK
  national number, an IMEI passing its check digit, an IBAN, a timestamp and its apparent
  timezone, a postcode, a British National Grid reference, an easting/northing pair
- Each share (a type's confidence, a pattern's match rate) is shown so that it never claims all or
  none when that is not so: 239 of 240 is "99.6%", not "100%", since the missing row is the one
  Verify will reject (found 9 October 2026)
- **Pattern matches are ranked by the evidence they carry, not the raw rate.** Each adapter
  declares a coincidence rate — of values with the right character shape, roughly how many it
  would accept anyway (`imsi` accepts any 15 digits: 1.0; a Luhn-checked adapter: 0.1) — and the
  order is by `match rate × (1 − coincidence rate)`. The displayed rate is never adjusted. Raw
  rate alone ranked `imsi 100%` above `imei 92%` on a column of IMEIs, so the first suggestion
  was the wrong identifier exactly when the data was good (found 9 October 2026; the test is
  `test_profiler.py::test_a_checksum_backed_match_outranks_a_shape_only_match`)

**What shape-masking means, since "redacted" was never defined.** At profiling time there is no
column-to-property mapping yet, so per-property sensitivity cannot apply — the only marking
available is the one set on the source at Connect. The rule is therefore source-level: a
principal cleared for the source's marking sees sample values in full; anyone else sees a mask.

The mask preserves **character class and position, never content**:

| Input character | Rendered as |
| --- | --- |
| Letter (Unicode-aware, not ASCII-only) | `A` |
| Digit (Unicode-aware) | `#` |
| Anything else | itself, literally |

`+44 7700 900461` → `+## #### ######` · `WILSON` → `AAAAAA` · `A2435AB` → `A####AA` ·
`2021-03-10` → `####-##-##`

Class preservation is the part that does the work. Masking every alphanumeric to a single symbol
renders `AB1234` and `123456` identically, which means the sample no longer shows a type
mismatch and the "spot a malformed column" claim quietly transfers onto the separate
`pattern_matches` field. Keeping letters and digits distinct puts that signal back in the sample
itself, where an analyst scanning a column will actually see it, and discloses nothing: `A####AA`
tells you the shape of a prison number without telling you whose.

Two limits, because a positional mask over free text leaks more than it looks:

- **Cap the mask at 32 characters** and append an ellipsis with the true length. A masked
  paragraph otherwise discloses word lengths and every punctuation mark in order, which for a
  short free-text field can be close to reading it.
- **For a column the profiler classes as free text**, show a character-class summary and a
  length distribution instead of a positional mask. Structure is the point of the mask, and free
  text has none worth showing.

Values are never simply hidden. A profiler that shows nothing cannot be checked, and an
unchecked mapping is how a source silently fragments the graph.

**Source-level masking and per-node access control are independent minimums.** This masking is
computed once, at profiling time, against the source's own handling marking set at Connect — it
is not the same check as the `AccessFilter` gate applied to a written node's own
`handling_classification`/`handling_code` once elements exist (§8, `01_DOMAIN_MODEL.md` §2.2). A
looser per-element `handling` override set later in Map never loosens what Profile already masked
here for a principal who could not clear the source: the sample was computed once, against the
source-level marking, and is not retroactively recomputed because one element ends up less
restrictive than the source default.

Pattern recognition is what makes the mapping stage fast. A CDR from an unfamiliar carrier
arrives and the profiler has already worked out that column 3 is an A-party MSISDN, column 7 is a
duration in seconds, and column 11 is a cell identifier. The analyst confirms rather than
constructs.

The profile also flags what will hurt later: mixed timestamp formats in one column, a timezone
that cannot be determined, an encoding that is not UTF-8, rows whose column count varies, and
apparent duplicate records. Each is shown with a count and a sample, and each becomes a decision
in the mapping stage rather than a silent default.

## 4. Stage 3 — Map

### The central problem

One source row rarely becomes one entity. A single CDR row produces two `Endpoint` nodes, an
`Event`, a `COMMUNICATED_WITH` edge and often two `Location` nodes for the cell sites. A form
that maps columns to fields cannot express that, and this is where most ingestion tooling fails.

So the mapping surface is a **row template**: a small graph that the analyst draws, describing
what one record becomes. The studio renders it with the same Sigma canvas used everywhere else,
so the template looks like the thing it will produce.

```
┌───────────────────────┬──────────────────────────────────────────┬──────────────────────┐
│ SOURCE FIELDS         │  ROW TEMPLATE — what one record becomes  │ INSPECTOR            │
│                       │                                          │                      │
│ ▸ a_party    MSISDN   │                                          │ Endpoint · A-party   │
│   07960112334  (98%)  │      ⬡ Endpoint ──COMMUNICATED_WITH──▶ ⬡  │ ──────────────────── │
│ ▸ b_party    MSISDN   │      A-party          ◆ Event          B  │ POLE class  Object   │
│   07468555891  (97%)  │         │              │                  │ Type        Endpoint │
│ ▸ start_time  datetime│         │              │                  │ Kind        msisdn   │
│   2014-03-11 19:42:01 │         └──USES?───┐   └──AT──▶ 📍        │                      │
│ ▸ duration    integer │                    │        Location      │ value_raw            │
│ ▸ direction   enum    │              (unmapped)     (cell site)   │   ← a_party          │
│ ▸ cell_id     string  │                                           │ value_normalised     │
│ ▸ imei        IMEI ⚠  │  [+ entity]  [+ link]                     │   msisdn(a_party)    │
│                       │                                           │                      │
│ ⚠ 3 fields unmapped   │                                           │ Match on             │
│                       │                                           │  ● value_normalised  │
│                       │                                           │ On match             │
│                       │                                           │  ● reference ○ create│
└───────────────────────┴──────────────────────────────────────────┴──────────────────────┘
      Row 1 of 10,000 sample    ◂ ▸                            [Save draft]
```

### Interaction

- **Drag a source field onto a template element** to bind it, **or choose both** (built under ADR-140 Amendment 8,
  7 November 2026, closing the gap this bullet disclosed). Each column in the source fields pane has a
  **Choose** button; a chosen column is outlined, says so, and stays chosen until it is bound or let go
  (**Let go**). While a column is chosen, every field binding in the inspector (a property's, a link's
  property, a link's *When it occurred*) offers **Bind ‹column› here**, named with what it binds
  ("Bind caller here: name"); **Enter** on it, or a click, binds the column through the same path a drop
  takes, and lets the column go. "Select both, Enter" is therefore: Enter on the column's *Choose*, then
  Enter on the binding's *Bind here*. A literal binding offers no *Bind here*. Bound columns are outlined
  and read "bound", never faded (an opacity put their words below 4.5:1, found by the first axe scan of Map with a column bound, ADR-140 Amendment 8).
  `keyboard/ingest-studio.spec.ts` "a column is bound in the Map editor by choosing it and the binding,
  then Enter" and `map/FieldBindingEditor.bind.test.tsx` prove it.
- **The profiler proposes a starting template** — *not built* (§2 records both as post-milestone).
  When built, every proposal is visibly a proposal until confirmed.
- **Map saves; it does not verify.** The editor's one action is *Save draft*; Test is the pipeline
  header's (§1.0), reached from the strip across the top (ADR-108 Amendment 6.1; ADR-140 Amendment 8).
- **A SAME_AS link's score** (brief §6.5) is not in the inspector: only a fuzzy match makes one, and
  Map does not draw it. The fuzzy step itself names the two elements of the row template its SAME_AS
  joins (`same_as: {left, right}`), and the engine writes it on each matched row with the row's
  `match_score`, inferred (ADR-140 decision 13; the owner's ruling Q2 a, 7 November 2026; ADR-140
  Amendment 14).
- **A link's time is chosen, never assumed.** *When it occurred* is **Not recorded** or **From a
  column**, and only a column chosen there is saved; the editor once displayed a default binding it
  never saved (found live, 11 October 2026; `ElementInspector.content.test.tsx`).
- **An entity offers its type's identifiers as well as its properties** (identifiers first, each once):
  a Device's IMEI is declared only as an identifier, and Map offered a Device nothing to set until
  9 October 2026.
- **An element's ref is its name in the recipe and can be changed.** Renaming an entity carries its
  links' ends with it; a ref another entity already holds is refused, since a link's end would
  then be ambiguous (a rename was silently dropped until 9 October 2026).
- **The Map canvas paints from the themed palette (ADR-070)** and redraws when the theme changes, so
  every element, label and link stands out from the canvas in either theme (a link's chosen start
  was painted the dark theme's text colour, and vanished in the light theme, until 9 October 2026).
- **The source fields pane names the registered source** the pipeline reads, and its version (ADR-140
  Amendment 6), or says that none reads the file. Its fields are the pipeline's own profile, never the
  source's: a pipeline may mark rows above its source (ADR-127 decision 3), and only its own profile
  masks for that (`MapEditor.source.test.tsx`, migrated from `MapScreen.source.test.tsx` under ADR-140 Amendment 8).
- **Unmapped fields are shown, always.** A field nobody mapped is either unimportant or the most
  important thing in the file, and silence is how the second case gets missed. Mark it
  `ignore` deliberately, with an optional note, or map it.
- **Scroll the sample.** The template is always shown bound to a real row, and the analyst can
  page through. Abstract mappings hide the case where row 4,000 has a null where row 1 did not.

### Per-element settings that carry the weight

**POLE first, then narrow.** Adding an element asks for the POLE class — Person, Object,
Location, Event, Organisation — then offers the concrete types under it. This is what makes the
studio usable by someone who knows policing data and not this schema.

**Match on, and on match.** Every entity template declares the identifier it matches on and what
to do when it matches: `reference` an existing node or `create` a new one. This is the single
most consequential setting in the studio and it is why entity resolution behaves. An `Endpoint`
matches on `value_normalised` and references; a `Person` from a witness statement matches on
nothing deterministic and creates, leaving Splink to link it later (`01_DOMAIN_MODEL.md` §4).

**Three choices, worded for the person** (ADR-152 decision 11 row X4; ADR-140 Amendment 22 item 6;
IS4f). `on_match` takes one of three values, shown as:

- `reference`, *use it, or create*: an item found by `match_on` is used, and a miss makes a new one
  (match-or-create, as above);
- `reference_only`, *use it only*: an item found by `match_on` is used, and **a miss creates
  nothing**. The row is held for a person: nothing of it is written (none of its other items, no
  link naming the item), and it goes to the held rows (ADR-133's store, the one a rule's hold uses),
  with its reason ("No Organisation with org_ref AAA-#### was found; this pipeline uses it only":
  the type, the field and the value shape-masked as §3 masks it), its own row's marking, the
  pipeline and the version it was held under, and the load. The run report counts it in
  `rows_held` and by item in `held_by_item`, withheld with every other count from a reader who may
  not view the load's markings. **A miss only because the run's principal may not read the node is
  a miss** (rule 3): its reason, its marking and the counts are a true miss's. Test (the dry run)
  holds nothing and says what a load would hold, by item (`would_hold`). A run with no store to
  hold in is refused before it commits, in words, and writes nothing (rule 2);
- `create`: always a new item.

`reference_only` needs a `match_on`, and is held to `match_on`'s rules as `reference` is (an
identifier or an indexed property the entity writes): refused in words at Map save, publish and
run. **Release** of such a row (`POST …/held-rows/release`, the same right and role as any
release) runs it again, against the version it was held under, **as the principal the held run ran
as** (the owner's O4 (a), 29 November 2026; resolved afresh, never the releasing person), so a
release never finds an item the run could not see. A row whose item is found now is written and
its hold closed; one still not found stays held, said in words in the answer (`release_notes`),
the same whether the item is missing or one only the releaser may see. A release whose run is not
on record, or whose principal cannot be resolved, is refused and loads nothing. Rule holds and
use-it-only holds are released separately. Rejection is as for any held row, with a reason.

**A binding may take more than one column.** Some transforms are inherently multi-column — a
coordinate pair, an easting and northing, a separated date and time, a given name and family name
in two fields. A `FieldBinding` therefore accepts a list of source fields, and each adapter
declares the arity it expects; the studio offers only the columns that arity needs. Do not cap
the list at two: a British National Grid reference split across a letter pair and two numeric
columns is three, and the next format will be four.

**Transforms are Knowledge Adapters, not free expressions.** A field binding may pass through
`msisdn()`, `imei()`, `datetime(tz=...)`, `person_name()`, `address()`, `iban()` and the rest. A transform whose result is structured
is bound one part at a time, `person_name(part=family)` (ADR-104); Map offers each part, never the bare
transform, and a recipe naming none is refused when saved.
There is no scripting language in the studio. The moment you allow arbitrary expressions you have
created an unreviewable, untestable transformation layer that nobody can audit, and the usual
result is the same normalisation logic implemented four slightly different ways. If a source
needs a transform that does not exist, that is a new adapter with a golden test file, written
once and available to everyone.

The staging steps (§9) obey the same rule (ADR-140 Amendment 11). A Join's or a Lookup's
`normalise` names an adapter from the same registry, one that reads one column into one value of
text (`derive.text_adapters`: `msisdn`, `postcode`, `account_ref`…). It is never `split`, which gives
a list; nor a many-column adapter such as `grid_ref`; nor one whose result is structured
(`datetime`, `person_name`, `address`, `card`), which Map binds one part at a time. A Derive names
an operation from **Derive's catalogue** (`knowledge_adapters/derive.py`):

- `concat`;
- `split`: one part, by position, of what the `split` adapter gives, so Derive and Map never
  disagree about a cell;
- `substring`;
- `date_parse`: date order and zone declared;
- `arithmetic`: add, subtract, multiply or divide two columns, or a column and a constant. A sum,
  difference or product is exact or refused, never rounded. A quotient is given to 28 significant
  figures. A result past 1E±100 is refused;
- `case_when`: declared values to declared results;
- `normalise`: a text adapter, as above.

Each operation's settings are typed, and a key it does not read is refused, as is a wrong number of
columns. Each operation has a golden file under `tests/knowledge_adapters/golden/derive/` that shows
its refusals as well as its values. A refusal names the cause, never the cell's value. A setting or
a cell an operation cannot read rejects that row; it never stops the run. An operation outside the
catalogue is refused by the recipe's schema and by the adapter alike.

**Provenance and handling.** Set per source in stage 1 and overridable per element; a column can carry
the handling — a records-management export often has its own classification column — but not the
provenance, which is refused at Map save. Stage 1 declares which column carries each handling part
(`handling_columns`), so Profile masks a row by its own marking before Map exists; a Map binding
must name the declared column, and every entity and link the recipe writes, one matched by reference
included, must bind it. A column binds a
marking per element, part by part (classification, handling, action and sanitisation codes,
originator, owning unit). A row whose bound marking is looser than the element's default in any part,
names a code the scheme does not define, or names a unit the recipe does not declare (`units`) is
rejected with its cause; an empty cell takes the default (ADR-127 decision 3, Amendment 2;
`tests/ingest/test_handling_from_columns.py`). Everything loaded structurally is `asserted`;
everything derived by a model is `inferred`.

The engine's `_handling()`/`_provenance()` (`services/ingest/engine.py`) are pure — recipe
defaults and a row index in, a `Handling`/`Provenance` out, no open transaction required — which
is exactly what lets Map (and Verify, §5) show what an element's handling and provenance *would*
be before any write happens: `services/ingest/engine.preview_handling_and_provenance()` wraps
them for this purpose and is the one path both this stage's live preview and Verify's dry run
call, rather than each re-deriving it. The per-element override is built: `RecipeEntity` and
`RecipeEdge` carry `handling`/`provenance` overrides (`packages/schemas/ingest.py`), the write path
and the preview merge an element's override over `recipe.defaults` before validating
(`engine._merge_override`), and Map's element panel shows the override with its live preview
(`ElementInspector.tsx`). An override may only tighten the source's marking, never loosen it —
refused at save (`studio_map.validate_handling_tightens`).

**Conditional elements.** An element can be conditional on a field value, which is how one
recipe handles a file whose rows are not homogeneous — a device extraction where a row is a call,
a message or a contact depending on a type column.

### Content the model can read (ADR-094)

A link with a time can name the column holding its text: *Text the model can read* (none,
**message text** or **document text**) and *Column holding the text*, in the link's panel in Map.
The recipe records `content: {kind, field}` on the link. Each row's text is kept on that link's
event, never on the graph link, as the `excerpt` an Enron email carries: the whole text (ADR-095
decision 5; `truncated` stays on the event and is false), with `content_kind`. A link with no time has no events, so marking its
text is refused (`recipe_rule`). The marked column counts as mapped. The synthetic SMS export
(`carrier-a-sms.csv`, written by `scripts.seed_ingest_folder`) and its recipe
(`tests/scenarios/fixtures/sms_recipe.yaml`) are the demo of it. Tests:
`tests/ingest/test_message_content.py`, `ElementInspector.content.test.tsx`, `rowTemplate.test.ts`.

### Content an entity holds (ADR-094 step 2)

An entity row can name a column as *Content this holds*: **document text**, an **image file** or a
**video file**, the file named by a path relative to the export's own folder. A path that is absolute
or steps outside that folder, or a file of the wrong kind for what it is marked as, rejects the row;
a file that is not there is reported in the load report and the entity is loaded without it. The
text or file is kept in the deployment's media store (`ports/media.py`, `adapters/media_objectstore`),
never in the graph; a `Document` is written naming it (`media_kind`, `object_ref`, a title: the file's
name or the text's first words), one per file however many entities hold it, and each holder is
linked to it by `HOLDS`. A recipe that marks held content is refused at run if the run has no media
store. Tests: `tests/ingest/test_held_content.py`, `tests/conformance/media_store`.

**A `Document` holds its own text (ADR-127 decisions 1 and 2).** A `Document` entity row may name a
column as its own *document text*. The text goes to the media store and the `Document` itself carries
`object_ref` and `media_kind: text`: no second node and no `HOLDS`. Its title is a bound `title` if
there is one, otherwise the text's first words. Because the `Document` is the row's own entity, every
link in the row can name it, so one report row gives the report and its `MENTIONED_IN` links from the
people, number and areas it names. A row whose text cell is empty is rejected, naming the field. A
`Document` holds only its own text: an image or video file on a `Document` entity is refused at Map
save. A `Document` matched by reference is not rewritten by the row. Every link must name an entity the
row declares: one naming an undeclared reference is refused at Map save and at run, while a declared
entity skipped on a row by its `when` condition simply has no links on that row. Tests:
`tests/ingest/test_document_holds_its_own_text.py`, `test_document_holds_its_own_text_live.py`.

**Only the engine sets a `Document`'s file** (the owner, 26 November 2026). No recipe may set
`object_ref` or `media_kind` on any `Document`, with or without content, from a column or as a fixed
value. A media reference is content-addressed and nothing records which dataset stored a file, so a
bound one could name another dataset's file, which would then be served to whoever may read the new
`Document`, at the loader's marking. A file this dataset itself stored is refused the same way. The
recipe rules refuse the binding at Map save, publish, release, the seed and at run; the load asks
again of each row, in Test as in a run, so a binding the rules missed writes nothing of its row. Both
name the recipe's entity and the property, never a file, its dataset or its marking. What the engine
writes itself (a `Document`'s own text, held content) is unchanged. Test:
`tests/ingest/test_document_object_ref_same_dataset.py`.

### Files: the unstructured path, built for images, videos and text (ADR-094 step 3)

The studio's **Files** tab (beside *Pipelines*, shown once the studio has a case to load into) adds images, videos
and text files straight to that case, each a Document in the media store, read and extracted from
by its kind; the same dialog is reached from the canvas, standing alone (*Add files* under the strip
over the canvas) or held by a node (*Add files held by this…* in the menu of a node `HOLDS` allows).
Each upload needs a handling marking, offered from the deployment's own scheme and one the uploader
could read, and a legal basis, kept on the Document and in the audit (§2: neither can be answered
later; ADR-094 Amendment 2, `01_DOMAIN_MODEL.md` §2.2, says who may read it and that it never
changes; nothing read out of the Document takes it). A file of
another kind, a holder `HOLDS` does not allow and a holder not in the view are refused before
anything is kept. `POST /v1/investigations/{id}/documents`. **Not built from §7's description:** the
extraction profile (which POLE classes, confidence floors, audio options) — extraction runs the fast
recogniser by default and the deployment's extraction model on request (ADR-098), over every
non-Document type — and PDF, DOCX and the other document formats,
which need a text reader this build does not have. Tests: `test_document_content.py`,
`test_document_upload_route.py`, `AddFiles.test.tsx`, `IngestStudioFiles.test.tsx`,
`keyboard/add-files.spec.ts`. The synthetic phone extraction (`demo_fixtures/phone_extraction.py`,
written by `scripts.seed_ingest_folder` with pictures drawn by ffmpeg and speech by macOS `say`) and
its recipe (`tests/scenarios/fixtures/phone_extraction_recipe.yaml`) are the demo of held content.

### A run stores its events

A recipe run from the studio writes its nodes and links to the graph and, once that commits, its
events (each timed link's occurrence, with any text it carries) to the analytics store, as every
seed's do. Until 5 October 2026 the run dropped them, so nothing loaded through the studio reached
the timeline, *Show messages* or extraction. Test: `tests/ingest/test_studio_run_events.py`.

Its places go to the analytics store the same way. A `Location` holds a `geometry_ref`, never its
coordinates (`03_CONDUIT_MIDDLEWARE.md` §5.1); after the run commits, each point a `geometry_ref`
binding gives is loaded into the geometry partition under that ref (version 1, the site grid's),
unless the ref is already there, marked with its entity's handling
(`services/ingest/geometries.py`). Until 9 October 2026 nothing wrote them, so a place loaded
through the studio carried a ref that resolved to nothing and was never on the map. A coordinate
pair needs its source's coordinate system, which the studio takes only from the connector
profile; `connectors/cell-site-csv.yaml` (`EPSG:4326`) is the first layout to declare one. Test:
`tests/ingest/test_studio_run_geometries.py`. Open: the existing refs are read back as the loader,
so a ref already loaded at a marking the loader cannot read is not seen, and its insert would
collide on the partition's key after the graph has committed.

### Which relationship types a recipe may write (ADR-081 step D)

A relationship the studio writes from the source's own records is **Direct**: a loaded record
stands behind it. Map refuses to save a recipe whose link names a Probabilistic type, `SAME_AS`
(the resolution engine's alone), `NOT_SAME_AS` (an analyst's judgement) or a type the ontology does
not have, with `422 recipe_rule` naming each problem, which Map shows in those words; the engine
refuses the same recipe again when it runs, before anything is written
(`services/ingest/recipe_rules.py`). A type an analyst proposed (ADR-090) may be named only once it
was promoted as Direct; one promoted as Probabilistic is refused, and a pending, rejected, withdrawn
or retired type is never accepted, checked at save and again at run (ADR-090 Amendment 1 decision 2,
ADR-081 Amendment 3). Tests: `tests/ingest/test_recipe_rules.py` and the Map save case
in `test_studio_map_routes.py`.

### The unstructured path is a different screen

Column mapping makes no sense for a PDF. For unstructured sources, stage 3 is an **extraction
profile**:

- Which POLE classes and concrete types to extract, as a checklist over the ontology.
- The schema handed to the model for constrained decoding, generated from that selection.
- Per-type confidence floor below which a candidate is discarded rather than queued.
- Which Knowledge Adapters run over extracted values — an extracted phone number normalises
  exactly like a structured one.
- For audio: language, whether to diarise, and whether speaker turns become candidate `Person`
  entities. They are always `unresolved` — a diarised speaker is a voice, not an identity.
- For images: OCR, scene description and object detection.

**Face matching and biometric identification are out of scope and are not a configuration
option.** They carry a legal basis, a governance regime and a public-confidence cost entirely
different from text extraction, and they are not something to inherit by default because a vision
model happens to be present. If a deployment needs them, that is a separate capability with its
own authorisation, not a checkbox in an extraction profile.

## 5. Stage 4 — Verify

A dry run over the sample that produces no persistent writes and three outputs.

**How the clearance scoping in §8 is actually enforced.** An `on_match: reference` lookup during
the dry run goes through the same `GraphPort.find_node` call the real write path uses
(`services/ingest/engine.py`'s `_write_entity`), passing the author's own `Principal` — never a
privileged or bypassing lookup. The lookup is also limited to the case's datasets, so a value held only by another dataset is
not found and a new node is made for it in this one (ADR-099 Amendment 1 decision 5). `GraphPort` is
where `AccessFilter` is injected — access control lives in the adapter, never
applied after retrieval, and an unauthorised principal must not be able to detect a filtered
node's existence via path length, degree count or histogram bucket — so this is what makes "an author cannot use a dry run to see material they could not
otherwise see" (§8) mechanically true rather than a convention someone could get wrong: the
author sees exactly what `AccessFilter` would return them on any other read, existence-leak
protections included. An element the recipe would `create` never touches `AccessFilter` at all —
it doesn't exist yet — and its previewed handling/provenance come from
`preview_handling_and_provenance()` (§4), not from a graph read.

**The graph it would make**, rendered in the ordinary canvas. This is the highest-value screen in
the studio: a wrong mapping is usually obvious at a glance and almost never obvious in a table.
Five hundred rows producing a thousand disconnected pairs means the `Endpoint` match setting is
wrong. A hairball around one node means a service number needs excluding.

**Counts.** Nodes and edges by type, how many referenced an existing node and how many created
one, how many rows were deduplicated, how many were rejected.

**The rejection report**, grouped by cause with samples: undeterminable timezone, a normaliser
failure, a required property absent, a value failing its ontology constraint. Rows are rejected,
never silently coerced. A run with rejections can be published — but the count is recorded
against the load and shown in the source's history, because an analyst looking at this data in
six months needs to know 4% of it never arrived.

**A value the ontology refuses rejects its row.** Each entity's and link's values are checked
against the types the ontology declares while the row is resolved, before the dry run simulates it
or the load writes it, so Verify and the load reject the same rows: *Person.date_of_birth is not a
valid date*, naming the property and its type, never the value. Until 9 October 2026 such a value
raised from deep in the dry run (Verify answered 500) or part-way through the load's transaction.
Whether a required property is present is not checked here, since an entity that references a
stored one may leave it out. Test: `tests/ingest/test_wrong_type_rejects_the_row.py`.

A cause names the adapter, the field and why ("msisdn: cannot normalise field 'a_party' — a phone
number has no letters in it"), never the value: the value is in the row's sample. So one cause is
one group however many values fail it, and for a principal not cleared for the source the samples
are shape-masked like every other value the run would create, column names kept (both found 9
October 2026, when the report quoted each bad value and listed rejected rows in full under a note
that values were masked).

**Verify must pass before publish.** Not "verify is recommended".

**Verify and Run read the same file (ADR-127 Amendment 47, build order step 30).** Verify reads the
files a run reads — each source branch's, a source node's own file before the recipe's
(`services/api/run_source.files_a_run_reads`, which the runner uses too) — and records each with the
SHA-256 of its bytes. *Run now* is held to that record: before anything is read into a store, a run
whose files are not those files byte for byte, or which names a file Verify did not check, is refused
(409 `source_changed_since_verify`) in words naming the files by their file names and asking for
Verify again; nothing is loaded. A version no Verify recorded (published before the rule, or by a
seed) runs as before; scheduled and watched runs read each new export by design (§6) and are not held
to it. Test: `tests/services/api/test_verify_and_run_read_one_file.py`.

**The alerts the sample would raise (ADR-133 decision 6, stage (d)).** Beside the rejection report,
Verify judges the sample with the pipeline's checks on load (§5a), each rule as its own author, as
the load would — and writes nothing: its alert store, quarantine and signature set refuse every call
(`services/api/load_checks.py`). It judges only the rows the person verifying may read in full, and
names only entities the sample shows them (rule 3). A check a dry run cannot judge — one reading
money movements or counting events, which a dry run does not make, or one reading links in the
stored graph — is listed with why, never left out. Test: `tests/services/api/test_load_checks.py`.

### 5a. Checks on load (ADR-133 decision 6, as built 1 November 2026)

Each pipeline has a "Checks on load" step. The data engineer chooses which load-time rules — the
case's, and the whole deployment's — apply to this source, and what a hit does here: **load with an
alert**, or **hold the rows** for a reviewer (before commit only; ADR-109 ruling 1). Engineers attach
rules; they do not write them: the step names rules by id, and writing a rule needs the analyst's
`keep_watches` right as well as `deploy_rules`. A whole-deployment rule applies to every pipeline and
cannot be left off one (the step may make it hold, never loosen one its author wrote to hold); a rule
just for its author is their own watch and is not offered. Until an engineer chooses, every case rule
judges the pipeline's loads, as before the step existed. The choice is kept per pipeline
(`recipe_load_checks`), audited, and read at each run, scheduled or not, and at a release of held rows.

## 6. Stage 5 — Publish

The recipe is written, versioned, and optionally scheduled.

```yaml
# recipes/cdr-carrier-a.yaml
id: cdr-carrier-a
version: 4
label: "Carrier A — call detail records"
connector: {profile: cdr-generic-csv, delimiter: ",", encoding: utf-8, header_rows: 1}
ontology_version: 18

defaults:
  provenance: {state: asserted}
  handling: {classification: OFFICIAL-SENSITIVE, handling_code: P, originator: unit-42}
  legal_basis: "RIPA s22 acquisition — authorisation 2026/0114"

deduplicate:
  key: [a_party, b_party, start_time_sec, duration, direction]

row_template:
  entities:
    - ref: a
      pole_class: object
      type: Endpoint
      match_on: value_normalised
      on_match: reference
      properties:
        value_raw: {field: a_party}
        value_normalised: {field: a_party, transform: msisdn}
        endpoint_kind: {literal: msisdn}
    - ref: b
      pole_class: object
      type: Endpoint
      match_on: value_normalised
      on_match: reference
      properties:
        value_raw: {field: b_party}
        value_normalised: {field: b_party, transform: msisdn}
        endpoint_kind: {literal: msisdn}
    - ref: cell
      pole_class: location
      type: Location
      match_on: cell_identifier
      on_match: reference
      when: {field: cell_id, is: not_null}
      properties:
        cell_identifier: {field: cell_id}
  edges:
    - type: COMMUNICATED_WITH
      from: a
      to: b
      temporal: {at: {field: start_time, transform: "datetime(tz=Europe/London)"}}
      properties:
        duration_s: {field: duration}
        direction: {field: direction, map: {I: inbound, O: outbound}}
    - type: PRESENT_AT
      from: a
      to: cell
      when: {field: cell_id, is: not_null}

unmapped_fields:
  - {field: imei, action: ignore, note: "Handset identifier not reliable in this feed"}

schedule: {cron: "0 6 * * *", watch: "s3://ingest/carrier-a/*.csv"}
```

Publishing writes the recipe to version control, not only to the database. The studio is the
editor; the repository is the record.

### After publish

- **Staged before it is graph.** Every resolved row is written to Parquet in object storage and
  read back before a single node or edge is written (`03_CONDUIT_MIDDLEWARE.md` §5.1). This is
  what makes a failed graph write retryable with no data loss, and what makes re-resolution
  possible without re-uploading the source file.
- **Re-runnable.** The same recipe against a new file, or the same file again — the deduplication
  key makes a re-run idempotent. A new file is loaded by a schedule or a folder watch, or by *Run now*
  once Verify has checked it (§5, "Verify and Run read the same file").
  A load's report counts what it made: *edges created* is the links it created, so a second call
  between the same two parties (merged into the first link) is not counted again, and a re-run of
  the same file reports none. It agrees with Verify's *would create* and with the store (the
  report once counted every edge write, 236 for 141 links, until 9 October 2026).
  **The run's events too, for a recipe with `deduplicate`** (ADR-109 Amendment 8): a re-run of the
  same file into the same case skips every row whose key the case kept (ADR-127 decision 5), so no
  event reaches the analytics store again and the timeline does not double
  (`tests/ingest/test_rerun_events.py`). A recipe **without** `deduplicate` loads every row every
  time: its links gain an occurrence and its events load again, together, so the timeline and the
  occurrence counts agree; it is not idempotent and says nothing otherwise.
- **Judged by the rules of every case reading its dataset (ADR-109 ruling 1; ADR-140 Amendment
  26).** A run has no case (Amendment 25): it is judged, at the point each declares, by every active
  typology rule of every case that reads the run's dataset, directly or through a composite holding
  it (`DatasetStore.cases_reading`; `TypologyRuleStore.list_active_for_dataset`), and by every
  whole-deployment rule (`03_CONDUIT_MIDDLEWARE.md` §3.8a, §5.1). Each rule runs as its author
  (ADR-036), within its declared dataset, and is audited and raises its alerts **in its own case**,
  whose queue alone shows them; never in another case, and never in the dataset's scope. A rule of a
  case that does not read the dataset is not run. A held-row release asks the same rules. The run
  report names a case's rule, and counts its alerts, only to a loader who may open that case
  (rule 7); a whole-deployment rule to every loader, as before. A row held by a case's rule names
  that rule only to a reviewer who may open the case; to any other it reads "a rule of a case you
  cannot open held it" (Amendment 26 ruling (c)). The run report carries
  `rows_held` and `rule_notes`: what each rule raised, and any rows a failing pre-commit rule held
  for review — they reached no store, their places included. Publish's *Load result* shows both:
  "Rows held for review: N" and *What the case's rules did*, in the rules' own words (a fully held
  load once read as a load that made nothing; `PublishScreen.test.tsx`).
  **Held rows are decided in the Glass, not the Studio:** the Alerts place's *Held rows* tab
  (`02_GLASS_FRONTEND.md` §3.3) lists them, Editor and above, only rows whose marking the reader can
  read, each with the rule that could not judge it and why. **Release and load** needs the case
  Author level and the studio role Loader; released rows are loaded under a new load id with their
  provenance as it would have been, judged again by the rules, and never held again (the release is
  the human judgement a failing rule waited for — `fail_closed=False`). **Reject** needs the Author
  level and a written reason. Worked example, 11 October 2026: the onboarding pipeline's two rows
  were held because the run route never gave the rules the screening list; released after the fix
  (`364ba2e`), they were judged again and raised the three alerts the rules exist for.
- **Versioned, with loads attributed.** Every loaded element records which recipe version
  produced it (`load_id`/`recipe_id`/`recipe_version` on its audit stub — `01_DOMAIN_MODEL.md`
  §2.4). When a mapping error is found in month six, the affected elements are identifiable by
  query rather than by guesswork.
- **Ontology-aware.** An ontology change that invalidates a recipe flags it and blocks scheduled
  runs until someone opens it. Recipes never silently adapt.
- **Revertible.** A load is a unit. Revert is a function in `services/ingest` (`revert_load`),
  tested directly against a live `GraphPort`, not a CLI command — this build has no `osprey`
  unified CLI. It supersedes everything the load created, leaving the audit trail intact.
  Reverting a load is not yet reachable from the Admin area; it is a function call today, and gets
  its own screen there (the `revert_loads` right, ADR-112, already names who may).
- **Written once per link (ADR-058 Amendment 11; ADR-127 Amendment 19).** A run combines its rows' writes in
  the engine, one per link, and writes them through `upsert_edges` inside the run's one graph transaction, so
  ADR-109's pre-commit rules can still judge the load whole and roll it back. ADR-058 D2's bulk-load capability,
  which commits per chunk, stays the seeds' path (ADR-058 Amendment 10). A run without a handling scheme writes
  each link as it is held.

### The recipe registry, and how "flags the affected recipes" (above) actually happens

"Publishing writes the recipe to version control, not only to the database" already implies a
database record; this section gives it a shape. A Postgres-backed `studio_recipes` table (the
same Postgres instance the Conduit's audit stream already uses) tracks one row per recipe
version: `recipe_id`, `version`, `ontology_version`, `pack_versions` (ADR-120 D10), `label`, `status`
(`draft`/`published`/`flagged`/`superseded`), `content` (the in-progress recipe as JSON, populated
while `draft`), `git_path` (set once published), `owning_unit`, `created_by`, `published_by`,
`schedule_cron`/`schedule_watch`, `created_at`/`published_at`, and `dataset_id` (ADR-099 Amendment 3:
the first dataset of the case it was made in, kept by every new version; null for a recipe made
before, which stays readable in every case of its owner, Amendment 5).

- **A draft is a row, not client state.** Stage 3's "create and edit draft recipes" (§8) spans
  sessions and sometimes people — an author drafts, an approver publishes later — so a draft
  lives in `content` on a `status='draft'` row with no `git_path`, not only in the Glass's own
  working state. Publish serialises `content` to YAML, commits it to `recipes/<id>.yaml`, and
  flips the row to `status='published'`.
- **The reverse index this section's opening paragraph promises** — an ontology edit "flags the
  affected recipes and blocks their scheduled runs" — is a routine that runs whenever the ontology
  is reloaded: `UPDATE studio_recipes SET status='flagged' WHERE status='published' AND
  ontology_version != :current` (until ADR-120, the whole routine; the pack condition below now
  joins it in the same statement). This is what makes the flagging proactive (at the moment the
  ontology changes) rather than scanning every recipe file in the repository on every reload.
  Since ADR-120 D10 and its Amendment 1 the row also holds `pack_versions` (`JSONB`: the version of
  every pack the recipe names or that defines (not merely widens) a type it writes, stamped at
  publish, never an extra pin; an empty map for a recipe that names and writes none), and the same
  routine also flags a published recipe any of whose pinned pack versions differs from the loaded
  pack's. A row published before ADR-120 is stamped once at start-up (`reconcile_recipe_pins`,
  before the flagging) with the last version before that record of each pack it names or writes.
- **`StaleRecipeError`** (`services/ingest/engine.py`) is the separate, reactive last-line guard at
  actual run time — the registry is what surfaces the problem before someone tries to run a flagged
  recipe, not a replacement for the run-time check. A flagged Studio recipe is refused before it
  reaches the engine by `RecipeNotRunnableError` on every run path; the release of held rows checks
  clearance, not status, so there the engine's own checks are the guard (ADR-120 Amendment 2). Since
  ADR-120 D10 `StaleRecipeError` also refuses a recipe that names or writes a pack and is not
  pinned, pins it at a version other than the loaded pack's (an empty map, or a map without that
  pack, included), or names or writes a pack the ontology it is handed does not carry; any other pin
  is ignored. Only a real run is checked (`check_recipe_pins`): the dry run and the Verify and Map
  previews of an unpinned draft are not.
- **A re-commit carries the pins it was published with, and a run falls back to the row's.** A
  schedule change (the Publish screen's or the administrator's) re-commits a published recipe's YAML
  with the row's stored `pack_versions`, never recomputed against a newer pack, and with none if the
  row has none (for example one flagged before ADR-120); on a row with a mapping and no
  `ontology_version` it saves the schedule and does not re-commit. A run of a published recipe loads
  its committed file through `load_published_recipe`, which takes the row's pins when the file
  carries none (a file committed before ADR-120); pins in the file always win (ADR-120 Amendment 2).

### Scheduled runs (ADR-110, as built 13 October 2026)

**A source's refresh** (ADR-110 Amendments 6 and 7). A registered source with a
folder watch runs every deployed pipeline that reads it. Each pipeline takes each arriving file once,
recorded under the trigger `source_refresh`:
- it runs as the policy's owner, through the pipeline's case when that case loads into the dataset,
  else through a case of the owner's that does;
- it has the checks below, and its own watch is set aside;
- a pipeline needing attention is recorded *blocked*, and a keyless one *refused* in words;
- three refusals in a row pause the source's policy, not the pipeline.

**A full snapshot with *withdraw*** (ADR-110 Amendments 8, 9 and 15). Each kept row key records
what its row wrote, its events by id among it. The keys a snapshot no longer carries are its dropped
rows. **Only their own events** (their timeline and analytics rows) are withdrawn, by the ids their
keys record, and never another row's on the same link (Amendment 15, the owner's ruling "Only the
rows' events"). **The graph is never touched**: a dropped row's nodes and links stay, whether or not
another row still holds them, until its load is reverted. Whether a link or a node could go depended on other
cases' rows and loads, which the loader may not read, so whether it stayed or went would tell them
so (rule 3's hidden degree). The withdrawal asks only which of this pipeline's kept keys in the case
the snapshot no longer carries. The run says in words how many rows it withdrew, and how many
dropped rows were loaded before rows recorded the events they wrote and were left in place, their
events too; there is no fallback to their links' events. The run's metering counts no withdrawal.
What the withdrawal changes never depends on anything the loader may not read
(`tests/services/api/test_snapshot_withdrawal_tells_nothing_live.py`). A row that comes back matches
its nodes and merges into its own link, so it creates nothing. Reverting the refresh restores the
rows' events and their keys, and is refused while a row it withdrew has been loaded again; a refresh
recorded before Amendment 15, whose record lists withdrawn nodes and links, restores those too. A
pipeline reading more than one source cannot withdraw until the canvas becomes the editor (ADR-140).

A row that comes back merges into its own link, and that merge is the row's own (Amendment 16): its
load keeps the link as it was stored and its revert puts it back exactly, refused in words once the
link was written since. So the returning row's load, the refresh that withdrew it and the load that
first kept it revert in that order. Two limits stand (Amendment 15). A row dropped again after coming
back is left in place, its events too, in words, until the owner rules. And a failure to set the events aside after the record is in fails the run in words; the keys are
already aside, so the refresh's revert reconciles them. That path is not tested. A cross-case link
merge was examined in Part A2 and is not real on main, by its tests. A Studio load is stamped with
its dataset and its loader confined to it (since ADR-140 Amendment 25, through no case: its run's scope is the dataset),
through *Run now* and through the scheduler's slots
and its run now, so two cases each reading one dataset never share a link. A source refresh's run takes the same
path but is not driven by those tests. Two cases loading into one dataset share it by design
(ADR-102 Amendment 3), and read it alike. Until Part C, the stamp is the case's first dataset, not
the pipeline's own (Amendment 17).

**An incremental refresh** (ADR-110 Amendment 10). The source names a watermark column. Each load
records the highest value it read, and the next refresh by the same pipeline into the same case
reads only rows past the latest such value from a succeeded run that has not been reverted. Values
compare as numbers, as instants, or as text, settled by the first read; a later value that cannot be
compared that way refuses the run, naming its row. Rows at or below the watermark are not read and
are counted; rows with no value are read, counted, and kept from loading twice by their key. A load
is not reverted while a later refresh has read past it. A pipeline reading more than one source
cannot refresh incrementally until the canvas becomes the editor (ADR-140).

**On the source's page** (ADR-110 Amendment 13) the policy is said in words: when it reads, how each
file is read, whom it runs as, and whether it is paused and why. A person holding `schedule_pipelines`
pauses it, with a reason, and resumes it; neither is an edit of the source. **Moving the watches**
(Amendment 11): `scripts.migrate_sources` moves each pipeline's own folder watch onto the source it
reads, with its owner, its time and its pause, and leaves its cron on the pipeline; a source watched
under different patterns or for different owners, or read by a keyless pipeline, is left and named.

**What a run cost** (Amendment 12): every run records its wall time, the rows it read, the bytes it
put to the object store and the elements it wrote to the graph, on its report and in the ledger.
Rows staged and bytes to Parquet are *not measured* for a run without staging steps, and are said
so, never shown as 0. A staged load counts both (§9); they reach the run report when the Studio's
run route runs a staged pipeline. The run report, the Runs tab and Admin's run rows show them after
the counts, and withhold them where the counts are withheld.

A published recipe may run on a schedule. **The editor** (the Publish screen's *Schedule* panel)
offers every hour, every day, every weekday or every week at a time, in a named time zone (Europe/
London by default), or an advanced cron expression; before anything is saved the Conduit explains it
in words with its next five runs (`POST /v1/ingest/schedule-preview`), and a schedule it could not keep
— not five fields, an unknown zone, more often than every 15 minutes — is refused in words. **The
owner** is whoever last set the schedule (holding `schedule_pipelines`), and **the dataset** is the
pipeline's own (ADR-140 Amendment 25: a schedule keeps no case): a scheduled run acts as that person, in
that dataset, with the deployment's checks, exactly as their *Run now* there would (`run_recipe_as`, the one run path). **The executor** ticks each minute on
every replica; the replica that claims a slot runs it; after downtime only the latest due slot runs and
the others are recorded *missed*; a flagged recipe's slot is *blocked*; an owner who can no longer
sign in, no longer holds `schedule_pipelines`, no longer reaches the pipeline's dataset (ADR-140 Amendment 25: the
schedule keeps no case), or is cleared below
the source is *refused* in words, and three refusals in a row pause the schedule with the reason; a
slot due while the last run is still going is *skipped*. **Daylight saving**: a schedule naming its
hours runs a repeated October wall-clock time once; an hourly one runs both real hours; a missing March
time runs once at the end of the gap. **The run ledger** (`recipe_runs`) records every run, manual or
scheduled, and every slot that did not run, with the counts and the failure in words; the Publish
screen lists the recipe's runs, the Admin area's *Schedules and runs* every schedule, and the Reports
view's *Data feeds* the pipelines feeding the case — a run's counts withheld wherever the reader may not
view the source. **A folder watch** (ADR-110 decision 5, Amendment 4) runs the recipe on each new
file in its own dataset's folder whose name matches a pattern (`*.csv`): once the file has settled
for a minute, once per file (by name, size and modification time), one at a time, as the owner, with
the same checks; the run's trigger is `watch`. A refused or failed scheduled or watched run tells
its owner in words, on their alerts (decision 10).

### What a run counts (FC15; ADR-110 Amendment 21)

Each run's record in the ledger counts, for Load data's provenance report (step 5):

| Count | Column | What it is |
| --- | --- | --- |
| Added | `nodes_created` | Items the run created. |
| Matched | `nodes_referenced` | Existing items a row was matched to by reference. A run never rewrites a matched item's fields. |
| Links added | `edges_created` | Links the run wrote new. |
| Links updated | `links_merged` | Links already there that the run merged into (`merged_edge_ids`). |
| Rows withdrawn | `rows_withdrawn` | Rows a full snapshot no longer found. Their timeline events are taken back; their items and links stay until their load is reverted. Withdrawn is not deleted. |

A pipeline's run counts its branches' loads together. A finished run recorded before Links updated and Rows withdrawn were kept says
**Not recorded** for those two, never 0. Every count is withheld where the reader may not view the run's source (rule 3).

## 7. The review queue — where unstructured material actually lands

Extraction produces candidates, not graph. The review queue is where a human turns one into the
other, and it is a first-class screen rather than an administrative afterthought.

```
┌────────────────────────────────────┬──────────────────────────────────────────────┐
│ SOURCE DOCUMENT                    │  CANDIDATES                                  │
│                                    │                                              │
│ …at approximately 03:20 on         │  ⬤ Person   "Owen WILSON"        0.94  [✓][✗]│
│ ⟦23/03/21⟧, ⟦I⟧ received a call    │  ⬤ Person   caller (unnamed)     0.61  [✓][✗]│
│ from the communications department │  ⬡ Endpoint (none extracted)                 │
│ stating that a male had phoned     │  ◆ Event    call to prison       0.88  [✓][✗]│
│ the prison to inform them that he  │  ◆ Event    alleged threat       0.72  [✓][✗]│
│ was being harassed by resident     │                                              │
│ ⟦Owen WILSON⟧ who was allegedly    │  Proposed links                              │
│ ringing the male constantly and    │  Owen WILSON ──ALLEGED_THREAT──▶ caller  0.70 │
│ threatening him to convey drugs    │                                              │
│ into the prison by throwing        │  ⚠ "caller" is unidentified. Accepting will  │
│ parcels over the wall.             │    create an unresolved Person node.         │
│                                    │                                              │
│ ⟦…⟧ = extracted span               │  [Accept selected]  [Reject all]  [Edit]     │
└────────────────────────────────────┴──────────────────────────────────────────────┘
```

The figures in the mock-up are a model's. Extraction runs the fast recogniser (Stanza) by default and
the deployment's extraction model only when asked (ADR-098 decisions 2 and 3); a recogniser finding
carries no confidence and reads *found by Stanza* in its place (Amendment 1 decision 3). Both kinds are
inferred until a person accepts them (rule 5), in the same list.

Rules, all of which follow from `01_DOMAIN_MODEL.md` §2.1:

- **No bulk accept above a confidence threshold.** Not as a default, not as a setting. The whole
  point of `inferred` is that a person decided. A queue of two thousand candidates is a resourcing
  problem, and the honest answer is a higher extraction confidence floor or a narrower extraction
  profile — not automatic promotion. **ADR-108 ruling Q1 adds one multi-id surface without touching
  this rule:** *Accept all pending* takes the explicit, enumerated ids a person reviewed on screen,
  as one decision — never a filter, a document-wide flag or a threshold — each finding still
  written `inferred`, each refusal answered per item, in words.
- **Accept, reject and edit are all recorded**, with the principal and the timestamp. Rejections
  are as informative as acceptances and feed the golden set.
- **Every candidate shows its span.** Clicking a candidate scrolls and highlights the supporting
  text, audio position or image region. A candidate with no locatable support is a defect in the
  extractor, not a judgement call for the analyst.
- **Rejected candidates are retained**, not deleted, so that a later re-extraction with a better
  model can be compared against what a human already declined.

### 7.1 Review submitted data — analysts' verified items, merged as a load (R94; FC11)

What analysts add on a case's board is submitted data. Each item is *Added* by its adder and *Verified* by another analyst,
with a comment. A holder of `merge_submitted` (a Data engineer by default) then merges it, at
`/studio/review-submitted?dataset=…`. This screen is a Load data screen, and it is distinct from the extraction queue above.
At the merge it joins Load data's fourth step, "From analysts' cases". Until then the frame adds no tab or link, because
the layout is frozen. The page's acceptance is scenario RV (`08_ACCEPTANCE_SCENARIOS.md`). The route is
`POST /v1/submissions/merge` (`03_CONDUIT_MIDDLEWARE.md`). The decision is ADR-143 Amendment 10, decisions 6 and 7,
still a draft for the owner.

- **The queue** shows the *Verified* items of the merger's own cases for the open dataset, grouped by case, with new
  types first. The rows are only those the store's query and the graph read as the merger allow (rule 3). A queue that
  fails to load is said as a failure, never as an empty list.
- **No one merges what they added or verified.** Such a row says "You added or verified it" in place of a box. A link
  whose end is not yet verified says "Waits for <end> to be verified".
- **Reject** asks for a reason, which the analysts see, and returns the item to *Added*.
- **Dry run the chosen items** writes nothing. It gives the counts, the new types with the model version they make, and
  that a revert takes back the load, not the type. **Merge N into the dataset** posts the same items and tokens, and is
  one load: in Runs, and reverted as one. An item that has changed since it was read is refused in words.
- **A merge takes at most 500 items.** For more, the page names the limit and sends nothing. It never cuts the list
  silently (rule 2; RV16).
- **A merge confirms nothing.** An `inferred` element stays `inferred` (rule 5).

## 8. Access control in the studio

Three roles, because the person who can define a mapping is usually not the person who should be
able to load material at any classification.

| Role | Can |
| --- | --- |
| Source author | Create and edit draft recipes, run verify against a sample |
| Source approver | Publish a recipe, schedule it, approve a mapping that changes an existing recipe's semantics |
| Loader | Run a published recipe against a file at or below their own clearance |

Verify runs against the sample under the author's own clearance, so an author cannot use a dry
run to see material they could not otherwise see (mechanism: §5). Every recipe publish, edit and
load is audited like any other action.

**A load is refused when the source is marked above the loader's clearance** (403
`source_above_clearance`, before anything is read or written). Verify may run below the source's
marking, masked; a load may not, because its `on_match: reference` lookups run at the loader's
clearance: a loader who cannot see an earlier load's elements cannot find them, and writes them
again (found 9 October 2026, when an OFFICIAL loader ran an OFFICIAL-SENSITIVE recipe twice and every
number was made twice).

**Rights, since ADR-112 (11 October 2026).** Studio routes now declare the *right* they need —
`edit_pipelines`, `verify_pipelines`, `publish_pipelines`, `schedule_pipelines`, `run_pipelines`,
`add_ingest_files`, `revert_loads`, `load_screening_lists` — through `require_right`, and
`require_studio_role` maps each Studio role to its right. The Data Engineer role holds all of them;
the Analyst role holds `add_ingest_files`; one right may be granted alone as the role
`right:<name>`. The three roles below are kept, each to the rights it already conferred
(`source_author` → edit, verify and add files; `source_approver` → publish and schedule; `loader` →
run), so no deployment loses access in the transition (`packages/schemas/rights.py`,
`LEGACY_ROLE_RIGHTS`). The Glass shows the Ingest Studio's rail entry only to an account holding
`edit_pipelines`. The paragraph below describes the mechanism as first built and still holds for
the legacy roles.

**Role vocabulary and enforcement.** The three roles are `StudioRole` values
(`packages/schemas/ingest.py`): `source_author`, `source_approver`, `loader`. They arrive the same
way `clearance`/`org_unit`/`receivable_handling_codes` already do — as a claim
(`services/api/auth.py`'s `CLAIM_ROLES = "roles"`) a deployment's IdP maps onto `Principal.roles`,
a plain list, so a principal may hold more than one role; nothing here implies exclusivity. Publish,
schedule and semantics-changing-edit routes are gated by a `require_studio_role(role)` FastAPI
dependency (`services/api/app.py`), following the same shape as the existing
`get_authorized_investigation`/`AuthorizedInvestigationDep` pair: it takes the resolved
`Principal`, raises `403` if the required role isn't in `principal.roles`, and is attached
per-route, e.g. `Depends(require_studio_role(StudioRole.SOURCE_APPROVER))` on publish. This is
role-based *action* authorisation, a different axis from `AccessFilter`'s per-record
clearance/handling gate (§5, which lives in the adapter and is never applied after retrieval) —
a source approver role does not itself grant
visibility into any material; it only permits the publish/schedule/approve action once the
recipe's own dry run has already passed under the author's clearance.

### 8.1 A retraction record — owner ruling R7, TENTATIVE, and not built

**R7 (27 September 2026, tentative — the owner is revisiting it after a usability walkthrough)
makes retraction two steps**: an analyst marks a node for suppression in the Glass
(`02_GLASS_FRONTEND.md` §9.5, built), and the suppression takes effect only when its evidence
arrives here — "a retraction record ingested and mapped to the node like any other source, so
every suppression is evidence-backed and auditable".

**This half is not built**, and it is worth saying why in this document rather than only in the
decision log, because the two obstacles are both *this section's* concerns:

1. **A recipe cannot currently change an existing record.** `services/ingest/engine.py` calls
   `upsert_nodes`, `upsert_edges` and `find_node` and nothing else — checked, not assumed. A
   publish that applies a suppression would be the first time ingest mutates what is already
   stored. §9 below does not forbid it, but its own "joining at ingest bakes a decision into
   storage" reasoning is close enough that this needs deciding rather than assuming.
2. **There is no retraction entity type.** R7 describes "an Event of a retraction type carrying
   the target node's identifier and the reason", and `packages/ontology/default.yaml` declares no
   such type, so this needs an ontology addition and an `ontology_version` bump — which every
   recipe, `apply_schema` call, conformance fixture and generated TypeScript type moves with.

**Until that decision is taken**, a suppression takes effect through
`POST /v1/investigations/{id}/nodes/{node_id}/retract` as it always has, and a mark is a proposal sitting beside it —
nothing in this section is wired to anything yet.

## 9. What the studio deliberately does not do

Rewritten 5 November 2026 for ADR-140 (rulings R4, R5, R13 and R15). **The guided staging steps'
engine is built** (ADR-140 Amendment 11), **and so are their drawers** (Amendment 12), **and so are
the SQL transform and the fuzzy match** (Amendment 14). Until a pipeline declares staging
steps, its sources are separate branches mapped row by row, as §1 describes.

**The expert steps as built** (Amendment 14). `kind: sql` takes `inputs` (the tables it reads),
`select` and a mandatory `summary` in plain words. It runs in a private DuckDB connection, locked:
external access off (no file, URL, extension, `COPY` or `ATTACH`), no Python variable scanned, no
spill to disk, one thread, a memory limit and a time limit. The gate (`sql_transform.sql_gate_problems`,
asked at save, a drawer's sample, *Check SQL* (`POST …/sql-check`, `write_sql_transforms`), Test,
publish and the run) refuses anything but one SELECT; any table function (`read_csv`, `query`,
`range`…); a qualified name or a table the step does not read; and a SELECT that drops `_ref`, or
carries one row's `_ref` for many (`any_value(_ref)`, a constant). Every input table is given a
`_ref` column (an opaque token per row), and every output column named `_ref` or `_ref_…`, a token or
a list of them, is read back as the output row's refs, so the element Map writes names every input
row behind it; a SELECT that gives a row no input row's `_ref`, or drops a whole input's, is refused at
the run. An input row no output row names is counted as `filtered_out`. At the run the step's tables
hold only the rows the runner may read (`studio_staging.row_reader`); absent rows are counted
`rows_withheld`, withheld with every count. `kind: fuzzy_match` takes `left`, `right`, `compare` (each
a left and a right column and a method: `exact`, `jaro_winkler` or `levenshtein`, the ontology's
registry through Splink's untrained comparison library), optional `block_on` (`exact`, `soundex`,
`year`), a `threshold` strictly between 0 and 1, `add` (the right columns brought across) and `same_as`
(the row template's two elements). It is the last step. Every left row is kept; a row whose best right
row scores at least the threshold takes the added columns and `match_score` and names both rows; one
below keeps them empty and is counted `unmatched` (with `matched` and `threshold` on its counts). The
prior that a pair matches is one in the right table's rows. Without a blocking key more than a million
pairs are refused in words, never cut short. Map's elements written from a matched column (or
conditional on one), and the links joining them, are written `inferred` with the score as their
confidence; the SAME_AS between `same_as`'s two elements is written on each matched row, inferred,
scored, between two nodes, never one. Both steps are **disclosed** on every run report and its view
(`expert_steps`, the pipeline's settings, given even when the counts are withheld), on Test, and on
the Runs tab.

**In the Studio** (Amendment 12). A step is a node of the pipeline: its id the step's, its config the
step's record. The recipe's `staging:` is built from the step nodes in run order when the pipeline is
saved and published, and the lines follow what the steps read (a line from each table a step reads,
and from the last step to Map, which no source then feeds). *+ Step* adds a step of the chosen kind,
reading the step or source chosen, and opens its drawer beside the pipeline: its record's own fields,
applied with *Apply step settings*, and beneath them a **live sample**, the steps up to that one over
the first ten rows of each source, at the reader's own clearance, writing nothing, with the save
gate's refusals in the gate's own words. A source table is named by its source node's id. The Map
editor of a staged pipeline maps the last step's table, its columns the profile of that table.

**A dataset's reference lists.** A Lookup reads the lists kept for its dataset whose ids the dataset's
live domain model names, or that the dataset created without a *Make live*, each at the highest
version kept, read from the list's version file below; a list with no rows kept is refused in words.
**A list is created without a Make live** (ADR-152 decision 11 row X6, S20; ADR-140 Amendment 22
item 4; IS2c2): `POST /v1/datasets/{dataset_id}/reference-lists` with its name and key column,
behind `edit_target_model`, the dataset's gate and the composite refusal, makes no new model
version; the record is kept with the dataset (`dataset_own_lists`), one name once in a dataset, and
from then on the list is one of the dataset's own, for its imports' check, its rules' lists and its
Lookups alike (`list_connector.own_list_ids`). Its rows come from one of the dataset's own files in
the ingest folder, by the import route, never an upload (the owner's O9 (a), 29 November 2026); its
first import takes its name and key column from the record. Until L1.6 builds import, rows are put there by
`python -m services.ingest.reference_list_import` from a synthetic test fixture only.

**The staging steps in the recipe** (`schemas/staging.py`). A recipe's `staging:` is a list of steps.
Each step has an `id` that later steps read it by, a `kind`, an optional `label`, and its own keys:

- `lookup`: `input`, `list`, `on`, `normalise` (optional) and `add`;
- `join`: `left`, `right`, `left_key`, `right_key`, `normalise` (optional), `how` (`inner` or
  `left`) and `add`;
- `filter`: `input` and `keep`, a list of conditions, each naming a `field` and exactly one of
  `is` (`null` or `not_null`), `equals` or `in`;
- `derive`: `input`, `column`, `operation`, `columns` and `settings` (each operation's own, §4);
- `union`: `inputs`, two or more;
- `dedupe`: `input` and `on`.

`add` lists the columns brought across, each `{column, as}`, with `as` optional. A step reads a
pipeline's source table by its name, or an earlier step by its `id`. **The last step is the table
Map reads.** Any other key is refused, so no step can carry an expression under a name of its own.
A recipe without `staging` is written exactly as before; `staging: []` is refused. YAML reads a bare
`on` as true, so `on:` is written quoted (`"on": estab_id`).

**What the save gate refuses** (`staging_rule_violations`):

- a step that reads a later step, or a table the pipeline does not have;
- a step that feeds nothing (every step but the last must feed a later one);
- a step whose `id` is a source's name;
- a key, or a Derive's `normalise`, read by anything but a text adapter (§4);
- a Lookup of a list the dataset cannot read. A dataset reads its own lists, and a
  **deployment-wide** screening list (one imported once for the deployment, whose own `dataset_id`
  is `deployment`) that it subscribes to **by the list's id** (Studio › Sources' *Screening lists*,
  ADR-140 Amendment 13; the lists a rule or Lookup is offered are exactly those this rule reads). Only the list's own record makes it
  deployment-wide. Another dataset's list is never readable, whatever its kind or name. A
  refusal uses the same words as for a list that does not exist, and a name two readable lists
  share is refused too.

A join must name both keys, and a Derive's settings and columns must be its operation's; the schema
refuses both. The gate runs before every staged run and every Test, which refuse the whole run if
it fails; a list handed to a run under a name that is not its own is refused there too. The
pipeline's save, a step's sample and publish ask it too (`studio_staging.staging_gate`), in the same
words, so nothing with steps is saved or published unjudged. Running a recipe with steps over a
single source's rows (`run_recipe` or `dry_run_recipe` without its staged rows) is refused. Only a
staged run may tell `run_recipe` not to stage raw rows.

**What a run does with rows.** Nothing is dropped silently:

- A Lookup keeps every row. A row with no match keeps empty cells and is counted.
- A Join gives one row per match. A left Join keeps an unmatched row; an inner Join counts it. A
  right-hand row that meets no left row (a blank key, or a key no left row holds) is counted. A key
  the adapter refuses is a rejection on either side, named by its side and its own source's row.
- A Filter counts what it leaves out. Its declared values are read trimmed, as the cells are.
- A Derive rejects a row its operation refuses, with the cause.
- A Union requires the same columns in its inputs.
- A Dedupe's first row stands for its repeats, carries their refs and counts them. A row with an
  empty key part has no key, as the engine's deduplicate reads it, so it stands alone and is
  never folded.

**A run reads each source by a load of its own**, `<the run's load>:<the source node's id>`, new for
every run, so no two runs share a raw file. Each step's table is written to staged Parquet, `<bucket>/loads/<load_id>/staged/<step>.parquet`,
with its refs as a `_refs` column; this is the only place a row's key is kept. Map reads the last
table back from what was written. Each source's rows, with a blank cell empty, are the raw rows of
**the load that read them**, `<bucket>/loads/<that load_id>/raw.parquet`. Each list a Lookup read
is kept at its version, `<bucket>/reference_lists/<the list's dataset>/<name>@v<version>.parquet`.
An element's ref, a source row's (source, `row <n>`, `load_id`) or a list row's, therefore names a
row of a file that exists. Both files are written once and never replaced: the same rows again
are no change, other rows are refused in words before anything is written, and a run refused by
its own checks writes neither. A staging rejection is listed in the load report as *staging step
<id> (<side> side, <source> row <n>): <cause>*, and a row Map refused as *staged table <table> row
<n>: <cause>*. Test and the load reject the same rows
(`services/ingest/staged_run.py`). A staged load reports as *rows read* the rows its sources gave.
It also counts the rows its steps staged and the bytes their Parquet took, for the run's metering
(`RunMetering.rows_staged`, `parquet_bytes`), and reports each step's counts (`staging_steps`, withheld
with the other counts) and each rejection's rows by table, row, load and side (`refs`), never by key.

- **No scripting in guided mode; a sandboxed SELECT in expert mode** (ADR-140: guided mode holds no expression or scripting language; expert mode may declare a sandboxed SELECT; built as above).
  Guided mode offers a closed catalogue of staging steps (Lookup, Join, Filter, Derive, Union,
  Dedupe), each declared in the recipe's YAML, and every operation in it is a Knowledge Adapter with
  golden tests (§4). Expert mode, for a person holding `write_sql_transforms`, may declare an SQL
  transform: a single SELECT over its upstream nodes, run by the Vault's DuckDB over the staged rows in
  a sandbox (read-only, no file or network functions, no other dataset's rows, a time and memory limit,
  the person's own principal), refused at publish if it is anything but one SELECT or if it drops the
  `_ref` columns, and listed in the run report with its rows in and out (ADR-140 decision 12).
  As built (Amendment 14, decision 11): no window function, subquery in an expression, `COLUMNS(…)`,
  grouping by more than one set, or table read twice, and `_ref` read only as itself, so no row
  holds another row's values or `_ref`; and where the pipeline binds
  a marking to a column, the step runs row by row and passes each marked column through as its own
  row has it, so no marking is lowered. Its output is bounded (rows and bytes), refused past the
  bound and never cut short, and a refusal names its kind and line, never a value.
- **Joins on declared keys in guided mode; SQL and fuzzy match in expert mode, with provenance,
  disclosure and safeguards.** A Join takes two upstream tables on an exact or normalised key, declared
  and never guessed. Every staged row carries `source_refs` — which input rows it came from, and
  their loads — into the element Map writes, so every link still shows where it came from (ADR-140
  decision 11).
  As built (Amendment 11), the refs are the element's `provenance.sources`, one `SourceRef` per input
  row: the source's name, `row <n>` and its `load_id`, which that load's `raw.parquet` resolves on
  the server. **No row key, raw or hashed, is carried** (rule 7: a key is low-entropy, so a hash of it
  is reversible); keys stay in the staged Parquet. A Join's element names both sides. A Lookup's
  names the list row it took values from, as `reference_list:<name>@v<version>` with no load id,
  which the list's rows kept at that version resolve. A **fuzzy match** decides a match at ingest
  only as a scored `SAME_AS` link marked
  `inferred`, never a merge; its threshold is part of the version; below-threshold rows are kept,
  unmatched and counted; a value Map binds from a matched column is `inferred`, with the match's score,
  until an analyst confirms the link (ADR-006 Amendment 1). Elements still meet existing nodes only
  through *match on* and *reference*; nothing is merged in storage (rule 6).
- **No aggregation at ingest, except an expert-mode SQL transform that carries its inputs' refs.**
  Load records at source fidelity, and aggregation is otherwise a query. An expert SQL transform may
  aggregate only when each output row carries the `_ref` of every input row it was computed from, so
  the element it becomes still names all of its sources (ruling R15); the publish gate refuses one that
  does not.
- **No enrichment from external services, except a geocoder the deployment allows.** No hosted
  lookup and no third-party enrichment API — with the one exception ADR-108 ruling Q5 made: an
  enrich node may geocode online, only through the deployment's configured allow-list
  (`OSPREY_ONLINE_GEOCODER`), the local gazetteer first, every online call disclosed in the run
  report (§1). Otherwise what goes in is what came in, plus locally computed normalisation.
