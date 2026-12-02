# Ingest Studio design pack for release 0.7.5

| | |
|---|---|
| **Made** | 1 December 2026, by the owner's adviser, at the owner's request |
| **Why** | An earlier comparison used the wrong design. This pack puts the accepted design, its sketches and a picture of every step in one place, so that an adviser or a builder cannot pick up an older one |
| **Rule** | This is the design for batch 1 of release 0.7.5. The 5 November prototype in the repository (`spec/ingest_studio_redesign/`) is older and is not the design |

## 1. What is in the pack

| File | What it is |
|---|---|
| `SPEC_INGEST_STUDIO.md` | The specification the owner accepted on 16 November 2026. Rulings S1 to S9 |
| `SPEC_INGEST_STUDIO_REVISION_2026-11-18.md` | Its revision. Rulings S10 to S21. Read both; the revision wins where they differ |
| `ingest_studio_end_to_end_simulation.html` | The clickable sketch of the whole journey: domain model, sources, dataset map, pipeline editor |
| `model_tab_simulation.html` | The clickable sketch of the Model step in full |
| `screens/S1` to `S11` | A picture of every step of the journey sketch, captured on 1 December |
| `screens/M1` | A picture of the Model step sketch |
| `screens/R1`, `R2` | The owner's own two screenshots of 1 December, sent when he pointed out that the dataset map and pipeline editor had been missed |

The four documents are copies. The originals are in `Claude outputs/ospreyflow_studio_spec_2026-11-16/` and are unchanged.

Beside this pack, in `Claude outputs/release_0.7.5_plan_2026-12-01/`: `STUDIO_GAPS_2026-12-01` (version 3) lists where the pages built in 0.7.0 differ from this design, and `RELEASE_PLAN_0.7.5` is the plan.

## 2. Read the sketches with these rulings in mind

The sketches are of 16 November. The owner ruled on these points afterwards. Where a picture and a ruling disagree, the ruling wins.

| The sketch shows | The ruling |
|---|---|
| A staging container in the list and on the canvas (screens S10, S11) | There is no staging container (S14, 18 November) |
| "Load now" on a pipeline | It is "Deploy and run now". Nothing loads a pipeline that is not deployed (S13) |
| "Use the suggested mapping" as one press | Suggestions are confirmed one at a time, with no "accept all" (29 November) |
| Nothing about the order pipelines run in | "Runs after" is set by a person on the dataset map (S15). No order is suggested (21 November). No line is drawn between two pipelines |
| Nothing about loading the whole dataset | "Load the dataset" is on the dataset map (S16, S17). The job file and a start from an outside scheduler come after 0.7.0 |
| "Do this step for me" buttons and the blue guide banner | A device of the sketch for walking the journey. Not part of the product |
| On the Model sketch: "Add a property or identifier", "Add a link type", "Add a list from CSV" and "Show YAML" are not drawn | They are in the specification (section 5.1, S9, S11, S20) |

What the sketches do not decide: sizes, fonts and colours. The design system decides those.

## 3. The journey, picture by picture

### Step 1: declare the domain model

![S1](screens/S1_step1_domain_model.png)

Entity types under their class, link types, reference lists. A draft beside what is live. A form to add an entity type and one to add a link type.

![M1](screens/M1_model_step.png)

The Model step in full: live and draft, See the impact, Make live, Discard draft, Show YAML; the starting point with packs as tick boxes; types by class; reference lists; versions.

### Step 2: declare the sources

![S2](screens/S2_step2_sources_none_registered.png)

One table: each source with its columns, marking and refresh, and whether it is registered.

### Step 3: the dataset map, before any pipeline

![S3](screens/S3_step3_dataset_map_no_pipelines.png)

Sources on the left, the whole domain model on the right, every type "not mapped yet". The middle holds "Add a pipeline".

### Step 5: the dataset map fills as pipelines are finished

![S4](screens/S4_step3_dataset_map_one_pipeline_selected.png)

One pipeline finished and selected. Its lines run from its source to the types it writes; those types read "mapped"; the count at the top reads "3 of 8". The window on the right holds its actions and its tabs.

![S5](screens/S5_step3_dataset_map_all_mapped.png)

All four pipelines. Lines not belonging to the selected box are faded.

![S6](screens/S6_step3_pipeline_detail_checks_tab.png)

The pipeline's Checks tab.

![S7](screens/S7_step3_pipeline_detail_database_commands_hidden.png)

Database commands: hidden by default, opened for debugging, never edited (S3).

![S8](screens/S8_step3_type_selected.png)

A type selected: which pipelines write it.

![S9](screens/S9_step3_source_selected.png)

A source selected: file, columns, marking, refresh, what it feeds, and "Add a pipeline from this source".

### Step 4: the pipeline editor

![S10](screens/S10_step4_pipeline_editor.png)

The list on the left in four collapsible groups. The canvas in the middle, left to right: source, transformations, targets. The window on the right. "Finish and return to the dataset map" at the foot, with the reason in words when it is not ready.

![S11](screens/S11_step4_box_selected_with_preview.png)

A box selected: its setting, what is joined into it with "Remove join", and a preview at that step.

### The owner's own screenshots, 1 December

![R1](screens/R1_owner_review_dataset_map.png)

![R2](screens/R2_owner_review_pipeline_editor.png)
