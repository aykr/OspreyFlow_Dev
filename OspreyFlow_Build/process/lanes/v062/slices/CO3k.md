# Slice CO3k · CO3 · The functions-file test accepts the scripts-off-live-working-set class, proved by its own acceptance file (replaces CO3j)

- **Build id:** CO3 (slice id CO3k; CO3j is retired in its favour).
- **Kind:** test-only, on the owner's standing (a), as CO3j's brief (`slices/CO3j.md`): read it whole, because the What is the same.
- **Why CO3j is replaced:** its acceptance was a case inside `test_functions_yaml.py`, the same file it changes. The merge's "red before" step runs the slice's acceptance file on main's code, so the new case and its new check travelled together and passed: "the acceptance test passes without the slice's code: it was never red" (merge refused 29 November 2026, about 03:45). The check must be in the file under test and the proof in a separate one.
- **After:** nothing.

## What

1. **The change is CO3j's.** Take it from `lane/slice-CO3j` (`72019a1781`, verified):
   - `SCRIPTS_OFF_CLASS` holds the four allowed classes;
   - the scripts-off check is a subset check, the owner's earlier three still required.
   Cherry-pick it or copy it, and keep its comment.
   - **The checking itself must live in a function `test_functions_yaml.py` exposes**, for example `scripts_off_problems(lines)`, which its own case calls.
2. **The acceptance is a separate new file**, `OspreyFlow_Build/tests/glass_trees/test_functions_yaml_accepts_live_working_set.py`.
   - It imports that function from `test_functions_yaml`.
   - It feeds it the real `PARITY_EXCEPTIONS.yaml` lines plus the GG2e1 line's own added text, taken from `slices/drafts_2026-11-28/GG2e1_PARITY_LINE.diff`, and asserts no problem.
   - On main it must be red: either the import fails (main has no such function), or main's equality check refuses the fourth class. Prefer the second, by naming the function what main's check would be, if there is one.
   - With your change it is green.
   - Plants: an unknown class is red; one of the three earlier lines removed is red.
3. **Both states, as CO3j's brief item 4:** green on your tip, and green with the GG2e1 diff applied in a scratch copy. Give both counts.
4. **The scan map:** the new file reads `PARITY_EXCEPTIONS.yaml` and the diff file by name, and walks no folder. Say so in your report.
5. **Not in scope:** as CO3j's.

## Acceptance test

`OspreyFlow_Build/tests/glass_trees/test_functions_yaml_accepts_live_working_set.py` (new, red on main).

## Checks

- `test_functions_yaml.py`, `test_tree_parity.py` and `test_page_lists_merge.py`.
- Ruff.
