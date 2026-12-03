# Ingest Studio specification: revision of 18 November 2026

Owner: the project owner. Written by the adviser from the owner's decisions of 18 November 2026
(`../ospreyflow_build_plan_2026-11-17/DECISIONS_2026-11-18.md`, D1 to D9) and the slice A answers
(`../ospreyflow_evidence_2026-11-18/STUDIO_ANSWERS.md`, read from the code on main at `528d475`; no stack was run).

This revises `SPEC_INGEST_STUDIO.md` of 16 November. That document stands except where this one changes it. Read
both. It is a specification for planning, not a build order and not a decision record. No client is named.

Where it is built is settled by the parallel front end specification
(`../ospreyflow_revised_architecture_2026-11-17/SPEC_PARALLEL_FRONT_END.md`, ruling F3): server-rendered pages
with plain TypeScript modules, for both themes.

---

## 1. New rulings (continuing the 16 November numbering)

| # | Ruling |
|---|---|
| S10 | A new entity type belongs to its dataset. It is layered on the shared core and the packs. It does not change what any other dataset sees. |
| S11 | A type record carries its class (one of the five existing classes), its identifiers, and the rule for when two records are the same. How it is shown in the Glass is chosen automatically by default. |
| S12 | When a pipeline row refers to an existing item ("use it only") and none is found, the row is held for a person to review. Nothing is created. |
| S13 | "Load now" is "Deploy and run now". There is no load of a pipeline that has not been deployed. |
| S14 | There is no staging container. Complex multi-stage transformation is expected to be done outside OspreyFlow, before the data arrives. |
| S15 | "Runs after" is set by a person on the dataset map, where all a dataset's pipelines are shown together. |
| S16 | A dataset can be loaded as a whole, in that order: one load, started inside OspreyFlow or by an outside scheduler. The whole dataset is the unit an outside tool starts. The Studio exports a job file that starts it and waits for its result. |
| S17 | In a whole-dataset load, when a pipeline fails, the pipelines set to run after it are not run. The rest carry on. The load reports which ran, which failed and which were not run. |
| S18 | A single pipeline can still be deployed and run on its own inside the Studio. |

Not offered, by the owner's choice: a job that loads data without OspreyFlow. Matching, markings, access
control, held rows and the audit all live in the engine.

## 2. What changes in the 16 November document

| Section | Change |
|---|---|
| 3, S1 | Add: a dataset can also be loaded as a whole (S16). "Each pipeline is tested, loaded and deployed on its own" still holds inside the Studio (S18). |
| 3, S4 | Remove "and staging containers" (S14). |
| 3, assumed points | All three are confirmed: by S11, S19 and S20. |
| 5.1 Model | The entity type form asks for the class, the identifiers and the matching rule (S11). The step also needs a list of versions, which no route serves today, and the owner step of Make live on screen. |
| 5.3 Dataset map | "Runs after" becomes something a person sets here (S15), with a suggestion worked out from which pipelines create the types another refers to. Add two actions for the dataset: "Load the dataset" and "Export job file" (S16). A pipeline's "Load now" is Deploy and run now (S13). After a load, the map shows which pipelines ran, failed and were not run (S17). |
| 5.4 Pipeline editor | Remove the staging container from the list and from the canvas (S14). A target item set to "use it only" says that unmatched rows will be held (S12). |
| 5.5 Preview | Remove the staging container row. The target item's preview says, for each row, whether an item was found, would be created, or the row would be held (S12). |
| 9 Acceptance | See section 4 below. The steps are done on both themes, not only the GOV.UK look. |
| 10 Not in this specification | "Operations and external orchestration" comes back in, for the whole-dataset load and its job file only (S16). |
| 11 Slices | See section 5 below. |

## 3. What the code says today (from the slice A answers)

Each is the reason a slice is larger or smaller than the 16 November document assumed. File and line are in
`STUDIO_ANSWERS.md`.

| Point | Today |
|---|---|
| A new type | Stored as a bare name and kind. It never reaches the ontology, so it fails in mapping, matching, resolution, search, the legend, rules and reports. Some type lists are hard-coded. |
| The Model step | A 20-line placeholder. The draft, impact and make-live routes exist in the Conduit and nothing on screen calls them. |
| The model draft | Saving, replacing and deleting a draft check neither the owner nor an expected version. A second person can write into an open draft (backlog C186). |
| "Use it only" | Does not exist. A reference that finds nothing creates a new item, and only a count shows it. |
| Load | A run needs a deployed pipeline. The only route is Deploy and run now. |
| Order between pipelines | Neither recorded nor enforced. It lives in comments and a seed script. |
| Starting from outside | `POST /v1/runs` starts one deployed pipeline (ADR-141). Nothing starts a whole dataset. |
| The pipeline canvas | 356 lines, read-only, with no dragging. The drag-and-join canvas is new work. |
| Preview | Exists per source and per staging step. None per target item or link. Every source file is read in full on every click. |
| Reference lists | Creating one takes a Make live, because the import is refused unless the live model already names the list. |

## 4. Acceptance, added to section 9

On synthetic data, on each theme, by keyboard alone and again by mouse:

9. Add an entity type with a class, an identifier and a matching rule. Make it live. Map a source column to it,
   match on it, and find an item of that type in the Glass by search. Open another dataset and see that the type
   is not there.
10. Set a target item to "use it only". Load a source in which one row refers to an item that does not exist.
    See that row held, with its reason in words, and nothing created for it.
11. On the dataset map, set one pipeline to run after another. Load the dataset. See them run in that order.
12. Make the first of the two fail. Load the dataset. See the second reported as not run, and an unrelated
    pipeline run.
13. Export the dataset's job file. Start the load with it from outside OspreyFlow, and see the same result on
    the dataset map.
14. Deploy and run one pipeline on its own.

And when, by test:

- a second person cannot save into, replace or delete another person's open model draft;
- the job file holds no credential, and a load it starts acts only with the rights the deployment gives it;
- a held row shows nothing its reader may not read;
- a whole-dataset load that is not the caller's to start gives the same answer as one that does not exist.

## 5. Slices, revised

| Slice | Contents | Change from 16 November |
|---|---|---|
| A | Answers, with evidence | Done, 18 November. Five answers still need a run on a test stack. |
| (before B) | The model draft's owner and version checks (C186) | New. Part of the security slice, SE1 on the dashboard. |
| B | The Model step, without the entity type form | Larger: a route for versions, the owner step on screen, reference lists that can be created without a Make live. |
| C | The entity type form, and whatever a new type needs to work everywhere | Much larger: the fuller type record (S11), the ontology composed per dataset (S10) wherever it is read, the hard-coded type lists, and a refresh in the Glass. |
| D | The dataset map, read-only | Unchanged. |
| E | The pipeline editor as a canvas | No staging container (S14). The required root node removed on the server. "Use it only" with held rows (S12) is engine work and belongs here. |
| F | Preview on every box | Larger: previews for target items and links, and sampling at the source so a click does not read every file in full. |
| G | Sources tidy-up; "runs after" set on the map (S15); Load now as Deploy and run now (S13) | "Runs after" is now a setting, not a label. |
| H | The screens already built, as server-rendered pages | From the parallel front end specification. |
| I | The whole-dataset load, its failure rule and its job file (S16, S17) | New. IS6 on the dashboard. Depends on D and G. |

Sizes come from the build session, not from this document.

## 6. Questions this revision leaves for the decision record

Answer each from the code, with file and line.

1. Where a dataset's run order is stored, and whether it is part of a release.
2. The route that starts a whole-dataset load, and what it shares with `POST /v1/runs`. ADR-141 will need an
   amendment.
3. Where a held row goes: the place that already holds rows a rule held, or a new one. Who may release it, and
   whether releasing it re-runs the row.
4. What "depends on" means in S17: only the order a person set, or also what the Studio works out from the types.
5. What the job file is: its language, what it needs installed, how it is given its identity without holding a
   credential, and which schedulers it is written for.
6. How the ontology is composed per dataset at each place it is read, and what it costs at client size.
7. What happens to items of a type when its dataset's model is rolled back.

## 7. Settled by the owner later on 18 November

| # | Ruling |
|---|---|
| S19 | Adding an entity type needs "Edit domain model" and no further right. |
| S20 | Reference lists are managed on the Model step and only shown on the dataset map. Creating one must not need a Make live. |
| S21 | A scheduled whole-dataset load keeps running when its owner is away, under a named cover. The detail is decided with slice I. |

Homes for the Studio functions that no slice named:

| Function | Slice |
|---|---|
| The Map step (row template, drag-to-bind) | E: it becomes the right-hand side of the pipeline canvas |
| The Pipelines place apart from the canvas | E: the canvas and its right-hand window replace it. SQL stays behind the right to write it. |
| Analyst promotions, merging a drawn dataset, screening lists | H: rebuilt as pages, working as they do today |
| External orchestration | I |
| Profile and Deduplicate | G |
| The Studio's frame | With the Model step, the first Studio page built |

With S19 and S20, all three points the 16 November document left assumed are confirmed.
