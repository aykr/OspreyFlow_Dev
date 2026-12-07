/**
 * Which keyboard spec proves each `BOARD_ACTIONS` id the board pages offer (`OFFERED_BOARD_ACTIONS`, `modules/board/move.ts`): the
 * conductor's ruling C-0414 of 7 December 2026. Each spec's own I7 check (`boards.spec.ts` BK11, `board-module.spec.ts` BM11) asserts
 * only its own list, so neither depends on the other running first in the same worker (BK11 had: it passed only because
 * `board-module.spec.ts` sorts before `boards.spec.ts` and `workers` is 1). `board-module.test.ts` BD113 holds the two lists together:
 * every offered id in exactly one of them, and each listed id proved, by its `registerCovered`, in that list's own file.
 */
export const PROVED_IN_BOARDS_SPEC = [
  "open-a-board-from-the-boards-list-by-keyboard",
  "make-a-blank-board-by-keyboard",
  "share-a-board-with-the-case-by-keyboard",
  "go-back-to-the-boards-by-keyboard",
] as const;

export const PROVED_IN_BOARD_MODULE_SPEC = [
  "move-an-item-by-the-arrow-keys",
  "draw-a-link-from-the-selected-item-by-keyboard",
  "add-an-item-beside-another-by-the-n-key",
  "arrange-the-board-by-keyboard",
  "add-a-picture-to-a-drawn-item-by-keyboard",
  "undo-the-last-arrange-or-add-by-ctrl-z",
  "withdraw-an-own-item-by-the-delete-key",
] as const;

/** Each offered id's spec, and every fault in the split: an offered id in neither list or in both, a listed id the page does not offer,
 * and a listed id its own file does not prove exactly once. Read by BD113; `texts` are the two spec files' sources. */
export function splitProblems(offered: readonly string[], lists: { boards: readonly string[]; module: readonly string[] }, texts: { boards: string; module: string }): string[] {
  const found: string[] = [];
  for (const id of offered) {
    const where = [lists.boards.includes(id), lists.module.includes(id)].filter(Boolean).length;
    if (where === 0) found.push(`${id} is offered but in neither spec's list`);
    if (where === 2) found.push(`${id} is in both specs' lists`);
  }
  for (const [name, list, text] of [["boards.spec.ts", lists.boards, texts.boards], ["board-module.spec.ts", lists.module, texts.module]] as const) {
    for (const id of list) {
      if (!offered.includes(id)) found.push(`${id} is in ${name}'s list but the page does not offer it`);
      const proofs = text.split(`registerCovered("BOARD_ACTIONS", "${id}")`).length - 1;
      if (proofs !== 1) found.push(`${id} is proved ${proofs} times in ${name}, not once`);
    }
  }
  return found;
}
