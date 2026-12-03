# Ingest Studio: specification for the next build

Owner: the project owner. Accepted by the owner on 16 November 2026.
Status: a specification of what to build and the rules it must keep. It is not yet a build order:
the delivery approach and its place in the backlog are being settled separately, and nothing here
starts until the owner says.

Comes with two clickable sketches. They show order of work, layout, wording and behaviour. They are
not a specification of sizes, fonts or colours: the product's tokens and GOV.UK Frontend's components
decide those.

| File | Shows |
|---|---|
| `ingest_studio_end_to_end_simulation.html` | The whole journey: domain model, sources, the dataset map, the pipeline editor. Each step has a "Do this step for me" button. |
| `model_tab_simulation.html` | The Model step in full: draft beside live, the summary by class, the entity type form, impact, Make live, versions. |

---

## 1. Why

The Studio's engine is largely built and its screens are hard to use. On the GOV.UK demo:

- The Model step shows two sentences and no controls. Entity types cannot be created on screen.
- Every pipeline looks like the same five boxes in a line ("Profile / Profile", "Map / Map"). The
  step that matters, what a row becomes, is hidden inside one box.
- Nothing shows the dataset as a whole: which sources feed which types, and how much of the domain
  model is mapped.
- A Guided and Expert switch hides controls without saying so.

## 2. The journey the owner accepted

1. **Declare the domain model.** Entity types, link types, reference lists. Draft beside live.
2. **Declare the sources.** Each with its columns, marking and refresh.
3. **Open the dataset map.** Sources on the left, the domain model on the right, every type marked
   "not mapped yet", and no pipelines. Choose "Add a pipeline".
4. **Develop the pipeline on its own canvas**, left to right: sources, transformations, targets.
5. **Finish.** The pipeline appears on the dataset map with its lines, and the types it writes
   become "mapped". The map builds up as pipelines are finished.

## 3. The owner's rulings (16 November 2026)

| # | Ruling |
|---|---|
| S1 | The dataset is the group; pipelines are the units inside it. One map for the dataset. Each pipeline is tested, loaded and deployed on its own. |
| S2 | No Guided and Expert switch, on the Model step or in the pipeline editor. One view. What a person may do depends on their rights. "Edit as SQL" is offered to people who hold the right to write SQL steps. |
| S3 | Database commands are hidden by default and can be opened for debugging. They are written by OspreyFlow and are not edited on screen. The pipeline's own definition file is always available. |
| S4 | Every pipeline must finish in at least one target item or link from the domain model. Transformations and staging containers alone cannot be finished. Every target must be joined. |
| S5 | The pipeline editor is a canvas. Sources, transformations and targets are chosen from a list and dragged in, then joined. The list is in collapsible groups, and each item has a tooltip. |
| S6 | Transformations include a join of two sources on a stated condition. |
| S7 | A preview of the data is available at every step. |
| S8 | On the dataset map, the detail of whatever is selected is shown in a window on the right. |
| S9 | The Model step is one view: live and draft side by side; starting point, entity and link types by class, reference lists; a form to add an entity type; See the impact, Make live, Discard draft, Show YAML; versions. |

Assumed by the adviser and not yet confirmed by the owner. Treat as open until he says:

- Adding an entity type needs "Edit domain model" and no further right.
- Reference lists are managed on the Model step and only shown on the dataset map.
- The entity type form asks: name; which class it sits under; an identifier and its pattern; when
  two records are the same thing; how it is shown in the Glass (chosen automatically by default).

S2 changes the words of the 4 November ruling R2 ("in expert mode, an entity type") and of ADR-140
where it describes the two modes. Draft the amendments and bring them to the owner. This document
is not the amendment.

## 4. What exists today (checked on main, 16 November; check again before building)

| Part | State | Where |
|---|---|---|
| The 5 November design and rulings R1 to R12 | Agreed | `OspreyFlow_Build/spec/ingest_studio_redesign/` (brief v2, build plan, prototype, wireframes) |
| Domain model per dataset: read, open, save and discard a draft, impact, make live, proposals | Built in the Conduit | routes under `/v1/datasets/{dataset_id}/model` in `services/api/app.py`; `services/api/target_models.py` |
| The Model tab | A 20-line placeholder | `apps/workspace/src/ingest/studio/ModelTab.tsx` |
| Why it is missing | Handed from the case lane to the Studio lane and not picked up | `process/lanes/case/REPORT_L3.1b.md`, "Studio's share" |
| Sources: register a source, governance, refresh, profile | Built | `apps/workspace/src/ingest/sources/`, `studio/SourcesTab.tsx` |
| Pipelines: canvas, numbered list, step drawers, expert SQL and fuzzy steps, Map editor | Built | `apps/workspace/src/ingest/dag/`, `ingest/map/` |
| Staging steps, including a join; a sample of any step; SQL check | Built in the Conduit | `services/ingest/staging_catalogue.py`, `services/api/studio_staging.py` |
| Preview "up to this box", writing nothing, masked by the person's own access | Built | `apps/workspace/src/ingest/dag/NodePreview.tsx` (10 rows; the graph a row would make on Map and Load) |
| How a row is loaded: a row template of items and links made together; `match_on`; `on_match: reference` or `create`; a duplicate key | Built | `packages/schemas/ingest.py` (`RecipeEntity`, about line 691) |
| Runs and Releases | Built | `apps/workspace/src/ingest/runs/`, `ingest/releases/` |

Two things seen on the demo that the existing rulings already forbid:

- A "Domain model" box starts every pipeline. Phase 5 of the build plan removed it.
- The seeded dataset shows "0 sources · 19 files not registered" beside 19 pipelines, so step 2 looks
  empty while step 3 is full.

## 5. The screens

### 5.1 Model (step 1)

As `model_tab_simulation.html`, built against the routes that exist.

- Heading with the live version and the draft beside it; one sentence that editing never changes
  what runs until the draft is made live.
- Actions: See the impact, Make live (with its owner step, as built), Discard draft, Show YAML.
- Three panels: starting point (the core, and packs as tick boxes); entity and link types, listed
  under the class each sits in, with anything new in the draft marked in words; reference lists.
- The entity type form (section 3).
- Proposed link types, as on the tab today.
- Versions, newest first, with the draft at the top when one is open.
- Everything in the brief's §4 "Updating a model, step by step" still applies: additive only,
  retire never delete, rename is add-and-retire, rolling back is a forward step, loaded data is
  never rewritten.

### 5.2 Sources (step 2)

As built. Two changes: every source shows its columns, marking and refresh in one table, and files
that are loaded but not registered are offered for registration in one step, so a seeded or
migrated dataset never shows "0 sources".

### 5.3 The dataset map (steps 3 and 5)

- Three columns: sources; pipelines; the domain model (entity types solid, link types dashed,
  reference lists grey). Lines from each source to the pipelines that read it, and from each
  pipeline to the types it writes.
- Each type says "mapped" or "not mapped yet", in words. A count at the top: "5 of 8 types mapped".
- With no pipelines the middle holds "Add a pipeline" and one line of explanation.
- Selecting a source, a pipeline or a type highlights its lines and fills the right-hand window:
  - a source: file, columns, marking, refresh, what it feeds, "Add a pipeline from this source";
  - a type: which pipelines write it, or that none does;
  - a pipeline: its state; Open in the pipeline editor, Test, Load now, Deploy; and tabs for the row
    template, checks, definition and database commands.
- Where a pipeline uses items another pipeline loads, the map says so ("runs after").
- It must stay readable at the seeded dataset's 19 pipelines: a filter on the pipeline column, and
  fading of what is not selected.

### 5.4 The pipeline editor (step 4)

Its own screen, with "Back to the dataset map".

- **The list, on the left**, in four collapsible groups with counts: Sources (those registered);
  Transformations (the product's own catalogue, the join, and the staging container); Domain model:
  items; Domain model: links. Each item has a tooltip saying what it is. Groups stay as the person
  left them.
- **The canvas, in the middle.** Items are dragged from the list onto it. Boxes can be moved.
  - A source box lists its columns, each with a dot to join from.
  - A transformation box shows what goes in and what it gives.
  - A join box has two dots for the two key columns. Once both are joined, the columns of both
    sources are listed on it, each with a dot. Its detail states the condition and which rows to
    keep.
  - A staging container holds the rows at that point for other pipelines. It is not in the graph.
  - A target item has a dot to be matched on, and a dot to join it to a link.
  - A target link has two dots, from and to, which take target items only.
  - Joins are made by dragging from one dot to another. One feed per dot.
- **The window on the right** shows the selected box: its settings, what is joined into it with a
  way to remove each join, a preview at that step, and "Remove from the canvas". The pipeline's
  definition is folded away beneath.
- **Finish** returns to the dataset map. It is refused in words if the pipeline ends in no target,
  or if any target is not joined (S4).
- The right-hand side of the canvas is the row template: what one row becomes.

### 5.5 Preview at every step (S7)

Select a box and see, from a sample and writing nothing:

| Box | Preview |
|---|---|
| Source | Its rows. |
| Transformation | The column going in and the result beside it. |
| Filter | The rows kept, and how many of how many. |
| Join | The joined rows, and how many. |
| Staging container | The rows as they are at that point. |
| Target item | The items it would make, the value each is matched on, and whether one was found or created. |
| Target link | The links it would make, with their two ends. |

Use the preview the Conduit already has. A preview is the person's own read: a row they may not
read is masked on the server, never on the screen.

## 6. Rules that do not change

- Loading goes through the Conduit: marking and handling, matching, the rule gate, provenance, the
  audit and undo. The Studio never writes to a store itself.
- Record matching is unchanged. `match_on` and "if one is already loaded" are the row template's
  existing settings, not a new way of deciding identity.
- Types come only from the domain model. A pipeline cannot invent one.
- Nothing on screen names a database. The database commands view (S3) is the single exception, is
  read-only, and must keep working if a store is replaced by another adapter.
- Sources carry governance: marking, who approved, refresh.
- "Domain model" and "Pipeline" are the on-screen words. "POLE" does not appear without being said
  in plain words. No roadmap talk on screen.
- Both looks in the same change: standard (dark and light) and GOV.UK, the latter with GOV.UK
  Frontend's own components and designed to meet the GDS Service Standard.

## 7. Accessibility

- **Dragging is never the only way.** Everything done by dragging has an equivalent without it:
  press an item in the list to add it; press one dot and then another to join; move a box with the
  keyboard. The sketch shows the first two.
- The canvas has a text equivalent of the same information: the row template, checks and definition
  tabs already serve as one.
- State is never shown by colour alone: "mapped", "not mapped yet", "new in draft", "not joined".
- Tooltips appear on focus as well as on pointing, and their text is available to screen readers.
- Contrast is proven with the probe in all three themes for every new control and state.
- Keyboard and every-harness suites pass in both looks.

## 8. Questions to answer before building

Answer each from the code or a run on the test stack, not from a document.

1. **Studio's share.** What happened to each item the case lane handed over: the Model tab, the
   pipeline's model node removed, Make live's owner step, the Drawn badge; and "a deployed pipeline
   pins the model version", "a Test run names the draft"?
2. **A new entity type today.** Show a draft with a new entity type saved, its impact read and made
   live. Then show whether that type works in: the row template, matching, access and marking, the
   leak test, search, the Glass's legend, filters and Inspector, Rules and Monitoring, exports and
   Reports. List what is missing.
3. **The classes.** The core has ten entity types. How does "sits under" work in the code, where
   does each of the ten sit, and what should the form offer?
4. **Matching on a type.** How does "two records are the same thing when" relate to the resolution
   settings a pipeline carries and to Match strictness in the Glass? Do not build a second,
   competing place for it.
5. **The pipeline as a graph.** Can the existing pipeline definition express what the canvas draws:
   several sources, a join, transformations feeding transformations, a staging container, and a row
   template whose items are matched on a transformation's result? What changes in the definition,
   if anything, and are existing pipelines carried forward untouched?
6. **Staging containers.** Does one exist as something another pipeline can read today?
7. **Order between pipelines.** One seeded pipeline says it must run after two others. Is that
   recorded and enforced, or left to the engineer?
8. **An item not found.** What happens to a row when "use it only" finds nothing: skipped, held or
   reported?
9. **Load now.** Can a pipeline that is not deployed be loaded once by hand?
10. **The catalogue.** The list of transformations the product supports today, with a one-line
    description of each for its tooltip. A transformation with more than one input other than the
    join: which are they?
11. **Preview.** Does the existing preview serve every box in section 5.5, at what cost per click on
    a large source, and with what limit?
12. **Reference lists.** Are they fully behind the model routes, or the screening-list machinery
    under another name?
13. **Releases.** Releases imports a model as a draft and points to "1 Model". Confirm the words and
    the flow agree with section 5.1.
14. **CARRIES row 210.** A model draft can be written into by a second person with no owner check.
    This is fixed before a screen invites two people to edit.

## 9. Acceptance

The build is accepted when a person who holds the Studio's rights can do this on the GOV.UK look
with the keyboard alone, and again with the mouse, on synthetic data:

1. Add an entity type to a dataset's domain model, read its impact, make it live.
2. Register two sources.
3. See both on the dataset map with every type "not mapped yet".
4. Add a pipeline; bring in both sources, a join, one other transformation, two target items (one
   of the new type) and a link; join them; see a preview on every box.
5. Be refused, in words, when finishing with a target not joined; then finish.
6. See the pipeline on the map, the types it writes marked "mapped", and the count updated.
7. Test it, load it, and find what it loaded in the Glass, with every link traced to its source row.
8. Open the database commands for one box, and close them again.

And when, by test:

- a person without "Edit domain model" sees the model and no edit controls;
- a person without the SQL right is not offered "Edit as SQL";
- nothing a person may not read appears in any preview;
- every existing pipeline on the seeded dataset opens on the new canvas, unchanged in what it loads;
- the leak test, the never-join check and the search timings still pass at client size.

## 10. Not in this specification

- Changing how matching, marking, access or the audit work.
- New connectors.
- The Glass, beyond showing a new entity type correctly.
- Operations and external orchestration.

## 11. Suggested slices

Each slice is usable on its own and ends in something the owner can see on the demo.

| Slice | Contents | Depends on |
|---|---|---|
| A | Answers to section 8, with evidence. No screens. | Nothing |
| B | The Model step (5.1), without the entity type form | A (1, 12, 13, 14) |
| C | The entity type form and whatever a new type needs to work everywhere | A (2, 3, 4), B |
| D | The dataset map (5.3), read-only: built from the pipelines that exist | A (5, 7) |
| E | The pipeline editor as a canvas (5.4), opening existing pipelines | A (5, 6, 10), D |
| F | Preview on every box (5.5) | A (11), E |
| G | Sources tidy-up (5.2), "runs after", Load now | A (7, 8, 9) |

Slice A is the gate. Nothing after it is estimated or started until its answers are in front of the
owner, because several of them could change the size of what follows.
