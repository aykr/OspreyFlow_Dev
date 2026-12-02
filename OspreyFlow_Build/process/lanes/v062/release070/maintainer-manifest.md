# Maintainer's manifest of the product tree

Ref: 16f8c632334c11a0e728ce02708e748b5cc8226d
Commit: 16f8c632334c11a0e728ce02708e748b5cc8226d
Layout: developer repository (the product tree is the `OspreyFlow_Core` folder, whose prefix is taken off; nothing
beside it is read)
Rules: `manifest_areas.toml`, sha256 c46f72cd57d19507e08d4ee15aa05279579e3756406fa0677a15b36408b3594e

Generated from the tracked files at that commit and nothing from a working tree, by `scripts/maintainer_manifest.py`.
The same commit gives the same bytes. `maintainer-manifest.csv` has one row per file.

The Python tests are kept in the developer repository and are not part of this tree.

## Counts

- Files: 4205
- Lines (text files; a binary file has none): 840843
- Binary files: 77
- Files with an unknown language (`unknown`): 3
- Files whose `release_images` has `not determined`: 1386
- Files whose `is_generated` is `no evidence in this tree`: 6
- Files in no area (`unassigned`): 0
- Files in more than one area: 0 (the areas check fails on each; the first area in the rules' order is used)

## Areas

| Area | Files | Lines |
| --- | --- | --- |
| Conduit | 189 | 101715 |
| GOV.UK tree | 118 | 9031 |
| React workspace | 1185 | 173982 |
| adapters | 60 | 13668 |
| default tree | 10 | 478 |
| deploy | 64 | 7438 |
| design | 6 | 1574 |
| domain libraries | 96 | 16883 |
| drawing modules | 49 | 9096 |
| ingest | 44 | 12428 |
| install page | 46 | 5443 |
| knowledge adapters | 17 | 1852 |
| operations | 168 | 62758 |
| other | 87 | 23759 |
| other service | 50 | 9001 |
| page service server | 1114 | 301888 |
| schemas | 697 | 60529 |
| shared Conduit libraries | 15 | 3483 |
| shared TypeScript | 190 | 25837 |

## Folders

One row for each folder that holds files of its own (a folder's own files, not those of folders inside it).

| Folder | Area | Files | Lines | Binary files |
| --- | --- | --- | --- | --- |
| . | other | 20 | 16186 | 0 |
| .github/workflows | deploy | 1 | 191 | 0 |
| apps | other | 3 | 219 | 0 |
| apps/harness | install page | 4 | 83 | 0 |
| apps/harness/a11y | install page | 4 | 252 | 0 |
| apps/harness/keyboard | install page | 10 | 1383 | 0 |
| apps/harness/scripts | install page | 1 | 53 | 0 |
| apps/harness/src | install page | 8 | 529 | 0 |
| apps/harness/src/api | install page | 2 | 495 | 0 |
| apps/harness/src/screens | install page | 17 | 2648 | 0 |
| apps/pages | page service server | 9 | 962 | 0 |
| apps/pages/identity-govuk | GOV.UK tree | 2 | 21 | 0 |
| apps/pages/keyboard | page service server | 8 | 2300 | 0 |
| apps/pages/modules | drawing modules | 7 | 1138 | 0 |
| apps/pages/modules/board | drawing modules | 1 | 143 | 0 |
| apps/pages/modules/graph | drawing modules | 35 | 6893 | 0 |
| apps/pages/modules/map | drawing modules | 5 | 819 | 0 |
| apps/pages/modules/matrix | drawing modules | 1 | 103 | 0 |
| apps/pages/scripts | page service server | 7 | 646 | 0 |
| apps/pages/server | page service server | 112 | 29261 | 0 |
| apps/pages/server/admin | page service server | 19 | 4744 | 0 |
| apps/pages/server/types | page service server | 1 | 1032 | 0 |
| apps/pages/server/views | page service server | 101 | 22545 | 0 |
| apps/pages/test | page service server | 1 | 115 | 0 |
| apps/pages/test/csp | page service server | 10 | 2320 | 0 |
| apps/pages/test/csp/page | page service server | 3 | 74 | 0 |
| apps/pages/test/default | page service server | 12 | 4354 | 0 |
| apps/pages/test/fixtures | page service server | 1 | 23 | 0 |
| apps/pages/test/fixtures/appearance_logos | page service server | 7 | 36 | 4 |
| apps/pages/test/fixtures/appearance_wider | page service server | 1 | 398 | 0 |
| apps/pages/test/fixtures/modules | page service server | 1 | 12 | 0 |
| apps/pages/test/fixtures/views | page service server | 2 | 25 | 0 |
| apps/pages/test/goldens/admin-people | page service server | 4 | 301 | 0 |
| apps/pages/test/goldens/admin-roles | page service server | 4 | 622 | 0 |
| apps/pages/test/goldens/admin-sign-in | page service server | 4 | 85 | 0 |
| apps/pages/test/goldens/alert-address-route | page service server | 6 | 1236 | 0 |
| apps/pages/test/goldens/alert-explain-route | page service server | 2 | 1139 | 0 |
| apps/pages/test/goldens/alert-queue | page service server | 23 | 4280 | 0 |
| apps/pages/test/goldens/alert-queue-route | page service server | 12 | 10337 | 0 |
| apps/pages/test/goldens/alert-work-route | page service server | 10 | 15319 | 0 |
| apps/pages/test/goldens/case-list-route | page service server | 8 | 348 | 0 |
| apps/pages/test/goldens/data-feeds | page service server | 6 | 407 | 0 |
| apps/pages/test/goldens/export-routes | page service server | 20 | 1249 | 0 |
| apps/pages/test/goldens/held-routes | page service server | 8 | 3110 | 0 |
| apps/pages/test/goldens/hotlists-routes | page service server | 5 | 991 | 0 |
| apps/pages/test/goldens/me-rights | page service server | 8 | 276 | 0 |
| apps/pages/test/goldens/me-route | page service server | 17 | 1111 | 0 |
| apps/pages/test/goldens/pack-routes | page service server | 61 | 11182 | 0 |
| apps/pages/test/goldens/report-feed | page service server | 8 | 285 | 0 |
| apps/pages/test/goldens/report-route | page service server | 29 | 5588 | 0 |
| apps/pages/test/goldens/rule-draft-routes | page service server | 9 | 1768 | 0 |
| apps/pages/test/goldens/rule-routes | page service server | 7 | 7538 | 0 |
| apps/pages/test/goldens/rules-routes | page service server | 6 | 569 | 0 |
| apps/pages/test/goldens/strength-routes | page service server | 17 | 8437 | 0 |
| apps/pages/test/goldens/trend-routes | page service server | 27 | 3054 | 0 |
| apps/pages/test/goldens/watches-routes | page service server | 7 | 1042 | 0 |
| apps/pages/test/govuk | page service server | 313 | 121625 | 0 |
| apps/pages/test/govuk/keyboard | page service server | 72 | 9505 | 0 |
| apps/pages/test/govuk/scripts-off | page service server | 58 | 4310 | 0 |
| apps/pages/test/perf | page service server | 5 | 595 | 0 |
| apps/pages/test/server | page service server | 40 | 11915 | 0 |
| apps/pages/test/support | page service server | 23 | 4817 | 0 |
| apps/pages/tree-default | default tree | 4 | 114 | 0 |
| apps/pages/tree-default/studio | default tree | 6 | 364 | 0 |
| apps/pages/tree-govuk | GOV.UK tree | 55 | 5069 | 0 |
| apps/pages/tree-govuk/admin | GOV.UK tree | 19 | 1480 | 0 |
| apps/pages/tree-govuk/macros | GOV.UK tree | 3 | 38 | 0 |
| apps/pages/tree-govuk/studio | GOV.UK tree | 36 | 2226 | 0 |
| apps/workspace | React workspace | 9 | 604 | 0 |
| apps/workspace/a11y | React workspace | 9 | 2155 | 0 |
| apps/workspace/a11y/plants | React workspace | 5 | 492 | 0 |
| apps/workspace/compute-tier1 | React workspace | 3 | 446 | 0 |
| apps/workspace/deck-capture | React workspace | 11 | 937 | 0 |
| apps/workspace/export-capture | React workspace | 4 | 279 | 0 |
| apps/workspace/keyboard | React workspace | 276 | 37702 | 0 |
| apps/workspace/keyboard/canvas-compare | React workspace | 13 | 109 | 10 |
| apps/workspace/keyboard/fixtures | React workspace | 4 | 1063 | 1 |
| apps/workspace/live | React workspace | 16 | 3725 | 0 |
| apps/workspace/map-build | React workspace | 3 | 55 | 0 |
| apps/workspace/map-verify | React workspace | 4 | 216 | 0 |
| apps/workspace/map-verify/contrast.spec.ts-snapshots | React workspace | 3 | 0 | 3 |
| apps/workspace/perf | React workspace | 5 | 434 | 0 |
| apps/workspace/public | React workspace | 2 | 24 | 0 |
| apps/workspace/scripts | React workspace | 2 | 158 | 0 |
| apps/workspace/src | React workspace | 17 | 7953 | 0 |
| apps/workspace/src/admin | React workspace | 22 | 4474 | 0 |
| apps/workspace/src/admin/needsYou | React workspace | 4 | 566 | 0 |
| apps/workspace/src/admin/sections | React workspace | 24 | 8411 | 0 |
| apps/workspace/src/alerts | React workspace | 27 | 6287 | 0 |
| apps/workspace/src/alerts/ruleStandards | React workspace | 4 | 465 | 0 |
| apps/workspace/src/alerts/ruleStandards/fixtures | React workspace | 1 | 2 | 0 |
| apps/workspace/src/analytics | React workspace | 1 | 45 | 0 |
| apps/workspace/src/assessment | React workspace | 7 | 842 | 0 |
| apps/workspace/src/auth | React workspace | 28 | 3324 | 0 |
| apps/workspace/src/boards | React workspace | 12 | 2640 | 0 |
| apps/workspace/src/brand | React workspace | 5 | 721 | 0 |
| apps/workspace/src/brand/govuk | React workspace | 10 | 783 | 0 |
| apps/workspace/src/canvas | React workspace | 108 | 14195 | 0 |
| apps/workspace/src/color | React workspace | 6 | 1081 | 0 |
| apps/workspace/src/connections | React workspace | 3 | 652 | 0 |
| apps/workspace/src/content | React workspace | 2 | 258 | 0 |
| apps/workspace/src/crossfilter | React workspace | 10 | 864 | 0 |
| apps/workspace/src/design | React workspace | 16 | 931 | 0 |
| apps/workspace/src/design/primitives | React workspace | 30 | 2045 | 0 |
| apps/workspace/src/dossier | React workspace | 4 | 319 | 0 |
| apps/workspace/src/explore | React workspace | 6 | 1346 | 0 |
| apps/workspace/src/export | React workspace | 12 | 1349 | 0 |
| apps/workspace/src/help | React workspace | 4 | 269 | 0 |
| apps/workspace/src/history | React workspace | 4 | 199 | 0 |
| apps/workspace/src/home | React workspace | 12 | 1870 | 0 |
| apps/workspace/src/ingest | React workspace | 18 | 3024 | 0 |
| apps/workspace/src/ingest/checks | React workspace | 2 | 293 | 0 |
| apps/workspace/src/ingest/dag | React workspace | 19 | 3521 | 0 |
| apps/workspace/src/ingest/map | React workspace | 34 | 4683 | 0 |
| apps/workspace/src/ingest/publish | React workspace | 9 | 1543 | 0 |
| apps/workspace/src/ingest/releases | React workspace | 2 | 703 | 0 |
| apps/workspace/src/ingest/runs | React workspace | 13 | 2486 | 0 |
| apps/workspace/src/ingest/sources | React workspace | 7 | 1871 | 0 |
| apps/workspace/src/ingest/studio | React workspace | 9 | 778 | 0 |
| apps/workspace/src/ingest/verify | React workspace | 5 | 519 | 0 |
| apps/workspace/src/inspector | React workspace | 40 | 5608 | 0 |
| apps/workspace/src/investigation | React workspace | 28 | 3775 | 0 |
| apps/workspace/src/layout | React workspace | 11 | 1461 | 0 |
| apps/workspace/src/linktypes | React workspace | 8 | 1409 | 0 |
| apps/workspace/src/map | React workspace | 33 | 3504 | 0 |
| apps/workspace/src/matrix | React workspace | 3 | 970 | 0 |
| apps/workspace/src/metrics | React workspace | 6 | 942 | 0 |
| apps/workspace/src/models | React workspace | 3 | 479 | 0 |
| apps/workspace/src/motion | React workspace | 1 | 6 | 0 |
| apps/workspace/src/ontology | React workspace | 1 | 74 | 0 |
| apps/workspace/src/ownership | React workspace | 2 | 386 | 0 |
| apps/workspace/src/patterns | React workspace | 3 | 1347 | 0 |
| apps/workspace/src/playback | React workspace | 3 | 224 | 0 |
| apps/workspace/src/questions | React workspace | 9 | 2244 | 0 |
| apps/workspace/src/reader | React workspace | 7 | 1339 | 0 |
| apps/workspace/src/reports | React workspace | 33 | 4403 | 0 |
| apps/workspace/src/resolution | React workspace | 2 | 338 | 0 |
| apps/workspace/src/rights | React workspace | 2 | 247 | 0 |
| apps/workspace/src/search | React workspace | 18 | 2959 | 0 |
| apps/workspace/src/shell | React workspace | 25 | 2372 | 0 |
| apps/workspace/src/site | React workspace | 4 | 800 | 0 |
| apps/workspace/src/statusbar | React workspace | 3 | 156 | 0 |
| apps/workspace/src/strength | React workspace | 5 | 1073 | 0 |
| apps/workspace/src/testing | React workspace | 7 | 471 | 0 |
| apps/workspace/src/theme | React workspace | 4 | 459 | 0 |
| apps/workspace/src/time | React workspace | 1 | 15 | 0 |
| apps/workspace/src/timeline | React workspace | 12 | 1675 | 0 |
| apps/workspace/src/views | React workspace | 10 | 1148 | 0 |
| apps/workspace/src/watches | React workspace | 7 | 799 | 0 |
| apps/workspace/src/welcome | React workspace | 8 | 1067 | 0 |
| apps/workspace/src/welcome/assets | React workspace | 7 | 0 | 7 |
| apps/workspace/src/workingset | React workspace | 12 | 2304 | 0 |
| apps/workspace/test | React workspace | 1 | 217 | 0 |
| cli | operations | 1 | 16 | 0 |
| cli/ospreyflow | operations | 16 | 6148 | 0 |
| config | other | 1 | 22 | 0 |
| connectors | ingest | 5 | 113 | 0 |
| connectors/screening | ingest | 1 | 3 | 0 |
| deploy | deploy | 1 | 487 | 0 |
| deploy/backups | deploy | 2 | 162 | 0 |
| deploy/cluster | deploy | 1 | 0 | 0 |
| deploy/compose | deploy | 3 | 424 | 0 |
| deploy/helm/ospreyflow | deploy | 3 | 71 | 0 |
| deploy/helm/ospreyflow/templates | deploy | 12 | 1208 | 0 |
| deploy/litellm | deploy | 6 | 509 | 0 |
| deploy/litellm/docker | deploy | 2 | 26 | 0 |
| deploy/opentofu | deploy | 1 | 5 | 0 |
| deploy/opentofu/cluster/aws | deploy | 4 | 805 | 0 |
| deploy/opentofu/cluster/aws/tests | deploy | 1 | 237 | 0 |
| deploy/opentofu/cluster/azure | deploy | 4 | 633 | 0 |
| deploy/opentofu/cluster/azure/tests | deploy | 1 | 218 | 0 |
| deploy/opentofu/small | deploy | 1 | 92 | 0 |
| deploy/opentofu/small/aws | deploy | 4 | 577 | 0 |
| deploy/opentofu/small/aws/tests | deploy | 1 | 187 | 0 |
| deploy/opentofu/small/azure | deploy | 4 | 551 | 0 |
| deploy/opentofu/small/azure/tests | deploy | 1 | 227 | 0 |
| deploy/superset | deploy | 7 | 783 | 0 |
| deploy/superset/brand | deploy | 4 | 45 | 1 |
| docs | other | 4 | 6735 | 0 |
| docs/images/admin | other | 7 | 0 | 7 |
| docs/images/architecture | other | 2 | 290 | 0 |
| docs/images/developer | other | 14 | 0 | 14 |
| docs/images/user | other | 26 | 0 | 26 |
| docs/pdf | other | 5 | 86 | 4 |
| harness | operations | 52 | 21705 | 0 |
| harness/cloud_platform | operations | 10 | 4856 | 0 |
| harness/cloud_platform/platforms | operations | 1 | 55 | 0 |
| harness/preflight | operations | 17 | 1758 | 0 |
| notices | other | 1 | 54 | 0 |
| packages/adapters | adapters | 1 | 3 | 0 |
| packages/adapters/analytics_clickhouse | adapters | 5 | 1554 | 0 |
| packages/adapters/analytics_duckdb | adapters | 6 | 1637 | 0 |
| packages/adapters/compute_graphology_tier1 | adapters | 3 | 142 | 0 |
| packages/adapters/compute_rustworkx | adapters | 6 | 477 | 0 |
| packages/adapters/extract_laurium | adapters | 4 | 425 | 0 |
| packages/adapters/graph_arcadedb | adapters | 14 | 6781 | 0 |
| packages/adapters/media_blob | adapters | 2 | 184 | 0 |
| packages/adapters/media_objectstore | adapters | 2 | 172 | 0 |
| packages/adapters/model_litellm | adapters | 8 | 2051 | 0 |
| packages/adapters/recognise_spacy | adapters | 3 | 70 | 0 |
| packages/adapters/recognise_stanza | adapters | 3 | 78 | 0 |
| packages/adapters/recognise_transformers | adapters | 3 | 94 | 0 |
| packages/conduit_common | shared Conduit libraries | 6 | 198 | 0 |
| packages/demo_fixtures | domain libraries | 56 | 12049 | 0 |
| packages/demo_fixtures/licences/enron | domain libraries | 2 | 36 | 0 |
| packages/demo_fixtures/licences/paysim | domain libraries | 2 | 452 | 0 |
| packages/demo_fixtures/public_datasets | domain libraries | 4 | 179 | 0 |
| packages/demo_fixtures/screening_lists | domain libraries | 6 | 256 | 0 |
| packages/design | design | 6 | 1574 | 0 |
| packages/geo | domain libraries | 4 | 227 | 0 |
| packages/glass-shared | shared TypeScript | 3 | 53 | 0 |
| packages/glass-shared/src | shared TypeScript | 3 | 547 | 0 |
| packages/glass-shared/src/admin | shared TypeScript | 16 | 934 | 0 |
| packages/glass-shared/src/admin/needsYou | shared TypeScript | 2 | 166 | 0 |
| packages/glass-shared/src/admin/sections | shared TypeScript | 2 | 200 | 0 |
| packages/glass-shared/src/alerts | shared TypeScript | 3 | 448 | 0 |
| packages/glass-shared/src/analytics | shared TypeScript | 4 | 229 | 0 |
| packages/glass-shared/src/assessment | shared TypeScript | 1 | 194 | 0 |
| packages/glass-shared/src/auth | shared TypeScript | 1 | 29 | 0 |
| packages/glass-shared/src/boards | shared TypeScript | 2 | 365 | 0 |
| packages/glass-shared/src/brand | shared TypeScript | 1 | 144 | 0 |
| packages/glass-shared/src/canvas | shared TypeScript | 33 | 2835 | 0 |
| packages/glass-shared/src/color | shared TypeScript | 6 | 1165 | 0 |
| packages/glass-shared/src/connections | shared TypeScript | 1 | 132 | 0 |
| packages/glass-shared/src/crossfilter | shared TypeScript | 1 | 97 | 0 |
| packages/glass-shared/src/dossier | shared TypeScript | 2 | 45 | 0 |
| packages/glass-shared/src/explore | shared TypeScript | 1 | 206 | 0 |
| packages/glass-shared/src/export | shared TypeScript | 8 | 681 | 0 |
| packages/glass-shared/src/help | shared TypeScript | 1 | 162 | 0 |
| packages/glass-shared/src/home | shared TypeScript | 2 | 461 | 0 |
| packages/glass-shared/src/ingest | shared TypeScript | 7 | 1704 | 0 |
| packages/glass-shared/src/ingest/releases | shared TypeScript | 1 | 105 | 0 |
| packages/glass-shared/src/ingest/runs | shared TypeScript | 1 | 74 | 0 |
| packages/glass-shared/src/ingest/sources | shared TypeScript | 1 | 163 | 0 |
| packages/glass-shared/src/ingest/studio | shared TypeScript | 2 | 60 | 0 |
| packages/glass-shared/src/inspector | shared TypeScript | 12 | 1699 | 0 |
| packages/glass-shared/src/investigation | shared TypeScript | 1 | 293 | 0 |
| packages/glass-shared/src/keyboard | shared TypeScript | 1 | 1397 | 0 |
| packages/glass-shared/src/layout | shared TypeScript | 11 | 4399 | 0 |
| packages/glass-shared/src/linktypes | shared TypeScript | 3 | 283 | 0 |
| packages/glass-shared/src/map | shared TypeScript | 5 | 226 | 0 |
| packages/glass-shared/src/marking | shared TypeScript | 1 | 29 | 0 |
| packages/glass-shared/src/matrix | shared TypeScript | 2 | 490 | 0 |
| packages/glass-shared/src/metrics | shared TypeScript | 3 | 284 | 0 |
| packages/glass-shared/src/models | shared TypeScript | 1 | 22 | 0 |
| packages/glass-shared/src/ontology | shared TypeScript | 1 | 81 | 0 |
| packages/glass-shared/src/ownership | shared TypeScript | 2 | 89 | 0 |
| packages/glass-shared/src/patterns | shared TypeScript | 3 | 673 | 0 |
| packages/glass-shared/src/perf | shared TypeScript | 2 | 134 | 0 |
| packages/glass-shared/src/playback | shared TypeScript | 1 | 82 | 0 |
| packages/glass-shared/src/questions | shared TypeScript | 4 | 386 | 0 |
| packages/glass-shared/src/reader | shared TypeScript | 1 | 191 | 0 |
| packages/glass-shared/src/reports | shared TypeScript | 7 | 498 | 0 |
| packages/glass-shared/src/resolution | shared TypeScript | 2 | 193 | 0 |
| packages/glass-shared/src/search | shared TypeScript | 1 | 172 | 0 |
| packages/glass-shared/src/shell | shared TypeScript | 3 | 885 | 0 |
| packages/glass-shared/src/site | shared TypeScript | 3 | 344 | 0 |
| packages/glass-shared/src/strength | shared TypeScript | 3 | 398 | 0 |
| packages/glass-shared/src/theme | shared TypeScript | 1 | 115 | 0 |
| packages/glass-shared/src/time | shared TypeScript | 1 | 19 | 0 |
| packages/glass-shared/src/views | shared TypeScript | 1 | 165 | 0 |
| packages/glass-shared/src/watches | shared TypeScript | 1 | 156 | 0 |
| packages/glass-shared/src/welcome | shared TypeScript | 1 | 24 | 0 |
| packages/glass-shared/src/workingset | shared TypeScript | 7 | 911 | 0 |
| packages/knowledge_adapters | knowledge adapters | 17 | 1852 | 0 |
| packages/ontology | domain libraries | 12 | 2373 | 0 |
| packages/ontology/handling | domain libraries | 2 | 39 | 0 |
| packages/ontology/packs | domain libraries | 3 | 324 | 0 |
| packages/ontology/schema | domain libraries | 1 | 130 | 0 |
| packages/ontology/weights | domain libraries | 1 | 136 | 0 |
| packages/ontology/yardstick | domain libraries | 1 | 9 | 0 |
| packages/ports | shared Conduit libraries | 8 | 1564 | 0 |
| packages/principal_auth | shared Conduit libraries | 1 | 1721 | 0 |
| packages/rule_standards | domain libraries | 2 | 673 | 0 |
| packages/schemas | schemas | 45 | 16769 | 0 |
| packages/schemas/generated | schemas | 652 | 43760 | 0 |
| packages/themes/govuk | GOV.UK tree | 3 | 197 | 0 |
| providers | other | 2 | 78 | 0 |
| recipes | other | 2 | 89 | 0 |
| scripts | operations | 70 | 28063 | 0 |
| scripts/lib | operations | 1 | 157 | 0 |
| services/api | Conduit | 183 | 97436 | 0 |
| services/api/working_set | Conduit | 6 | 4279 | 0 |
| services/compute | other service | 1 | 1 | 0 |
| services/extract | other service | 5 | 676 | 0 |
| services/geocoder | other service | 2 | 140 | 0 |
| services/ingest | ingest | 26 | 9897 | 0 |
| services/ingest/connectors | ingest | 7 | 2036 | 0 |
| services/ingest/connectors/geo | ingest | 5 | 379 | 0 |
| services/laurium | other service | 13 | 4567 | 0 |
| services/ner | other service | 5 | 293 | 0 |
| services/report_sync | other service | 5 | 712 | 0 |
| services/resolve | other service | 8 | 1114 | 0 |
| services/search_index | other service | 10 | 1458 | 0 |
| services/worker | other service | 1 | 40 | 0 |

## The page service and the shared TypeScript

The two trees that import no React (ADR-152 invariant I1). `scripts/no_react_check.mjs` is run on an extracted archive
of this commit; if `node` or the product's bundler is not there it says `not run`, never a pass.

| Tree | Files | Lines | no_react_check |
| --- | --- | --- | --- |
| apps/pages | 1288 | 320296 | exit status 0 |
| packages/glass-shared | 190 | 25837 | exit status 0 |

no_react_check: exit status 0; last line: PASS (333 resolved packages, 1009 source files, 175 modules reached, 0 bundle files)

## What the columns say

- `area`: where the file lives, by the rules file's folders in its order; a test stays in the area of its folder.
- `is_test`: `yes` for the rules file's test names and folders, else `no`.
- `is_generated`: from the repository's own evidence, never a folder's name. `yes`: a header in the file's first lines
  (`AUTO-GENERATED`, `@generated`, `DO NOT EDIT`), or a rule naming the file and a generator script that is in this tree.
  `no`: no such evidence. `no evidence in this tree`: a rule says the file is generated and the script that makes it is
  not in this tree (it is kept in the developer repository, or none writes it): that is not `yes`.
- `release_images`: the released images (read from the release workflow's matrix) whose final stage carries the file,
  read from each Dockerfile's COPY lines, its build context and the `.dockerignore` that applies to it. A file is in
  several images when whole folders are copied, and then the cell is a list, sorted, joined with `;`. Other values:
  `builder only` (copied into a build stage and not carried to the final image),
  `not determined` (the file is an input of built output the final image carries, or a COPY could not be read
  statically; alone or after a list, it means "and possibly more"),
  `none (not released)` (it lives in the folder of a Dockerfile the release does not build, and no released image carries it),
  `none` (no released image carries it). Files fetched or installed during a build are not tracked and have no row.

## Released images

| Image | Dockerfile | Context | Files carried exactly | Files not determined | Why |
| --- | --- | --- | --- | --- | --- |
| api | services/api/Dockerfile | . | 1432 | 2 | the final image copies built output from the stage "builder" |
| ingest | services/ingest/Dockerfile | . | 1348 | 2 | the final image copies built output from the stage "builder" |
| litellm | deploy/litellm/Dockerfile | deploy/litellm | 3 | 3 | the final image copies built output from the stage "builder" |
| ner | services/ner/Dockerfile | . | 4 | 0 | - |
| report-sync | services/report_sync/Dockerfile | . | 1348 | 2 | the final image copies built output from the stage "builder" |
| superset | deploy/superset/Dockerfile | deploy/superset | 9 | 0 | - |
| worker | services/worker/Dockerfile | . | 1348 | 2 | the final image copies built output from the stage "builder" |
| workspace | apps/workspace/Dockerfile | . | 1 | 1381 | the final image copies built output from the stage "builder" |

