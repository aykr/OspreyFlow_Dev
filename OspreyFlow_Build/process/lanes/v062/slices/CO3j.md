# Slice CO3j · CO3 · The functions-file test accepts the scripts-off-live-working-set class, with the parity line or without it (replaces CO3i)

- **Build id:** CO3 (slice id CO3j; CO3i is retired in its favour).
- **Kind:** test-only, on the owner's standing (a). The owner's word of 28 November 2026, about 22:10 UTC. He reverted the GG2e1 parity line (`df53237`, a revert of `e60d5f9`), so main is green again. He re-applies the same diff (sha256 `a89bb71e…b357`) in a morning gap, **after this part is on main.**
- **After:** nothing.

## Why

`OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py:67` pins `SCRIPTS_OFF_CLASS` to three classes, and the check at about :235 compares the file's scripts-off lines with that tuple **for equality** (`assert scripts_off == set(SCRIPTS_OFF_CLASS)`).
- Adding the GG2e1 line made the file hold a fourth class, and five cases went red (tonight, `e60d5f9`).
- Adding the class to the tuple alone would make the test red on today's main, which lacks the line. So the check itself has to change.

## What

1. **`SCRIPTS_OFF_CLASS` holds the four allowed classes**, `scripts-off-live-working-set` added, with a comment naming the owner's ruling: GG2e1, O3 (a), approved 28 November 2026.
2. **The check is no longer equality.**
   - Every scripts-off line in `PARITY_EXCEPTIONS.yaml` must use an allowed class; a line with any other class is red.
   - The owner's three earlier lines (resize, reorder, the drawn canvas) must still be present.
   - The fourth may be present or absent, so the test is green on today's main and green after the owner re-applies the line.
3. **Red first, at the real shape (rule 15).**
   - The new case, `test_the_live_working_set_scripts_off_class_is_accepted`, feeds the real file's lines plus the GG2e1 line's own text (the diff's added lines) through the check and asserts no problem. It is red on main, where the equality check refuses it.
   - Also keep, or add, a plant: an unknown scripts-off class is red.
   - A plant with one of the three earlier lines removed is red.
4. **Prove both states:**
   - run the whole file on your tip as it is: green;
   - apply `OspreyFlow_Build/process/lanes/v062/slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff` in a scratch copy and run it again: green;
   - give both counts, then remove the scratch copy. Do not commit the parity line: it is the owner's.
5. **Not in scope:** `PARITY_EXCEPTIONS.yaml` itself, `FUNCTIONS.yaml`, any page.

Binding: process/CLAUDE.md rules 12 and 15; British English.

## Acceptance test

`OspreyFlow_Build/tests/glass_trees/test_functions_yaml.py::test_the_live_working_set_scripts_off_class_is_accepted` (new, red on main).

## Checks

- `test_tree_parity.py` and `test_page_lists_merge.py`.
- Ruff.

The whole of `test_functions_yaml.py` is run by the merge's full gate.
