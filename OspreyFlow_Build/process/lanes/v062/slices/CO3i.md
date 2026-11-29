# Slice CO3i · CO3 · The functions-file test knows the scripts-off-live-working-set parity class

- **Build id:** CO3 (reds on main; slice id CO3i).
- **Kind:** test-only, on the owner's standing (a). **It merges first:** main is red, and every merge's gate fails until it lands.
- **After:** nothing.
- **Status of this brief:** written by the conductor on 28 November 2026 about 22:05, from GR1d's refused merge and a run on main.

## Why

The owner applied GG2e1's parity line in tonight's gap (`e60d5f9`, the diff `slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, sha256 `a89bb71e…b357`). It adds the class `scripts-off-live-working-set` to `OspreyFlow_Core/apps/pages/PARITY_EXCEPTIONS.yaml`.

`OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py:67` pins `SCRIPTS_OFF_CLASS = ("scripts-off-resize", "scripts-off-reorder", "scripts-off-drawn-canvas")`. On main five of its 18 cases are red:
- `test_the_real_files_have_no_problem`;
- `test_the_owners_rulings_of_20_november_are_in_the_files` (:237, "Extra items in the left set: 'scripts-off-live-working-set'");
- `test_a_row_removed_is_caught[search]`;
- `test_a_row_removed_is_caught[panel-frames]`;
- `test_a_row_with_a_route_has_a_scenario`.

Adding the class to the tuple makes all 18 green (the conductor's check in a scratch tree).

## What

1. **Add `"scripts-off-live-working-set"` to `SCRIPTS_OFF_CLASS`**, with a comment naming the owner's ruling: O3 (a), 28 November 2026, GG2e1, applied as `e60d5f9`.
2. **If the test has a sentence or a list of the owner's rulings that names the scripts-off lines** (about line 230 onward: "the scripts-off lines: resize, reorder and the drawn canvas"), bring its words up to date in the same way. Change nothing else.
3. **Red first:** the file is red on main today, which is this part's acceptance. Say in your report that you saw it red before your change, and give the five failing ids.
4. **Not in scope:** `PARITY_EXCEPTIONS.yaml` (the owner's file), `FUNCTIONS.yaml`, any page or route.

Binding: process/CLAUDE.md rule 15; British English.

## Acceptance test

`OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py`, red on main.

## Checks

- `test_functions_yaml.py`, `test_tree_parity.py` and `test_page_lists_merge.py`.
- Ruff.
