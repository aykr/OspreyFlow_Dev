/**
 * The case map's words for drawing a boundary on the map with the pointer (0.7.5 batch 7, piece 4; R31; the owner's ruling of 3 December,
 * item 4: "The boundary can be drawn on the map with the pointer. The typed form stays."). A file of the piece's own, so no other piece
 * edits it. The module's words (`{n}` stands for a count) go to the map module in the data block, under the part's key `draw`.
 *
 * Drawing ends in the typed form of batch 6 (`BOUNDARY_WORDS`): finishing writes the corners into its field and sends that same form, so
 * the server counts a drawn boundary exactly as a typed one.
 */
import { BOUNDARY_MAX_POINTS } from "./batch6MapWords.js";

export const DRAW_WORDS = {
  groupLabel: "Draw a boundary on the map",
  start: "Draw on the map",
  addCentre: "Add a corner at the centre",
  undo: "Undo the last corner",
  finish: "Finish",
  cancel: "Cancel",
  hint: "Press the map to add each corner. By keyboard, move the map with the arrow keys and press Space, or Add a corner at the centre, to add a corner at the map's centre. Enter or a double press finishes; Esc cancels.",
  near: "Who was read inside this boundary near an incident",
  nearHint: "Inferred from time and place: a reason to look, not evidence.",
} as const;

/** The module's own words, with `{n}` for the corners so far. */
export const DRAW_MODULE_WORDS = {
  drawing: "Press the map to add each corner ({n} so far). At least three.",
  tooFew: "A boundary needs at least three different corners. {n} so far: add more, or cancel.",
  tooMany: `A boundary can have at most ${BOUNDARY_MAX_POINTS} corners. Finish, or undo a corner.`,
  undone: "The last corner is removed ({n} so far).",
  cancelled: "Drawing cancelled. No boundary was drawn.",
  finished: "The boundary has {n} corners. Counting the places inside it.",
  max: String(BOUNDARY_MAX_POINTS),
} as const;

/**
 * The drawing actions this page offers by keyboard (rule 13), each proved end to end by a case of
 * `test/govuk/keyboard/case-map-draw.spec.ts` registered under `CASE_MAP_DRAW_ACTIONS`, and a last case that checks every id was proved.
 */
export const OFFERED_MAP_DRAW_ACTIONS = [
  "start-drawing-by-button",
  "add-a-corner-by-keyboard",
  "add-a-corner-by-button",
  "undo-a-corner-by-button",
  "finish-drawing-by-keyboard",
  "finish-drawing-by-button",
  "cancel-drawing-by-keyboard",
  "cancel-drawing-by-button",
] as const;
