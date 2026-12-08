// The live graph page's read-only canvas actions with no browser in them (slice GG2e2; scenario GW15 to GW17): which `CANVAS_ACTIONS` ids
// the page offers and which slice offers each of the others, the legend's state (folded, the link types left out, where it sits), the L
// key's step through the focused item's links, and what is said of an item or a link. The page module wires these to the DOM; the
// pages' Vitest suite runs them as they are (`test/govuk/live-graph-actions.test.ts`).
import { linkTypeName, namedLabel } from "@ospreyflow/glass-shared";

export const LIVE_ACTION_WORDS = {
  link: "link",
  links: "links",
  noName: (type: string): string => `${/^[AEIOU]/i.test(type) ? "An" : "A"} ${type} with no name`,
  noFigure: "No figure",
  sortRefused: "You cannot sort links by connection strength or rarity in this case, so they are not sorted.",
  caseGone: "This case is no longer there, so its links cannot be sorted.",
  sortFailed: "The links could not be sorted just now. Try again in a few minutes.",
  legend: "Legend",
  moveLegend: "Move the legend",
  shown: "shown",
  leftOut: "left out",
} as const;

/** GG2e2's read-only `CANVAS_ACTIONS` ids (its brief's item 4), each with its case in `keyboard/live-graph.spec.ts`. */
export const READ_ONLY_LIVE_ACTIONS = [
  "zoom-in-and-out-by-keyboard",
  "fit-to-view-by-keyboard",
  "legend-folds-by-keyboard",
  "legend-leaves-out-a-link-type-by-keyboard",
  "legend-moves-by-keyboard",
  "focus-establishes-ring",
  "tab-leaves-the-canvas",
  "ctrl-arrow-cycles-ring",
  "ctrl-shift-arrow-walks-every-node",
  "arrow-walk-forward",
  "arrow-walk-backward",
  "focused-node-is-announced",
  "l-steps-through-the-focused-nodes-links",
] as const;

/** GG2f1a's expansion ids, each with its case in `keyboard/live-graph.spec.ts` (LX1 to LX9): writes, offered to an Editor. */
export const EXPANSION_LIVE_ACTIONS = [
  "enter-expand",
  "backslash-open-menu",
  "menu-item-expand-by-edge-type",
  "show-links-among-all-by-keyboard",
  "overlay-dismiss-large-expansion",
  "expand-with-nothing-new-says-so",
  "large-expansion-add-all-by-keyboard",
  "an-expansion-leaves-the-view-and-the-settled-nodes-where-they-were",
  "overlay-dismiss-action-error",
] as const;

/** GG2g1's selection ids, each with its case in `keyboard/live-graph.spec.ts` (LS1 to LS8). */
export const SELECTION_LIVE_ACTIONS = [
  "space-toggle-ring-membership",
  "menu-opens-on-the-context-menu-key",
  "menu-opens-on-shift-f10",
  "menu-arrows-home-and-end-move-through-it",
  "menu-offers-the-selections-actions-in-the-bars-words",
  "menu-folds-types-with-no-links-and-opens-them-in-place",
  "delete-hides-selected-link",
  "show-hidden-links-by-keyboard",
  "remove-selected-from-the-case-from-the-selection-bar",
  "remove-selected-from-the-case-from-a-selected-nodes-menu",
] as const;

/** GG2g2's arranging ids, each with its case in `keyboard/live-graph.spec.ts` (LA1 to LA8). Clustered bubbles and what they group by
 * waits for GG2g3, whose communities are its second grouping. */
export const ARRANGE_LIVE_ACTIONS = [
  "move-the-selection-with-shift-and-arrows",
  "show-previous-positions-by-keyboard",
  "grid-toggles-by-keyboard",
  "layout-menu-chooses-layout",
  "layout-menu-chooses-force-directed-tree",
  "delete-removes-selected-nodes",
  "clear-view-by-keyboard",
  // The owner's look at 17:08, item 4: the toolbar's less-used tools under More, opened by Enter, closed by Escape (LA8).
  "open-and-close-the-toolbars-more-by-keyboard",
] as const;

/** GG2g3's group ids, each with its case in `keyboard/live-graph.spec.ts` (LG1 to LG5). */
export const GROUP_LIVE_ACTIONS = [
  "communities-button-by-keyboard",
  "g-folds-and-opens-the-focused-nodes-group",
  "box-fold-button-by-keyboard",
  "collapse-all-and-expand-all-by-keyboard",
  "layout-menu-chooses-clustered-bubbles-and-what-they-group-by",
] as const;

/** GG2g4's suppression mark, with its case in `keyboard/live-graph.spec.ts` (LM5). */
export const SUPPRESSION_LIVE_ACTIONS = ["menu-item-mark-for-suppression"] as const;

/** GG2h2's *Labels* menu and the legend's value icons, each with its case in `keyboard/live-graph.spec.ts` (LL1 and LL2). */
export const LABEL_LIVE_ACTIONS = ["labels-menu-by-keyboard", "legend-says-which-value-icon-means-what-by-keyboard"] as const;

/** GG3h's select-what-is-lit ids, each with its case in `keyboard/live-graph.spec.ts` (LT1 to LT3). */
export const LIT_LIVE_ACTIONS = ["select-what-is-lit-then-remove-from-the-case-by-keyboard", "undo-select-what-is-lit-by-keyboard", "undo-select-what-is-lit-from-the-selections-menu"] as const;

/** GG4g2's pathfinder ids, each with its case in `keyboard/live-graph.spec.ts` (LF1 to LF4). */
export const PATH_LIVE_ACTIONS = ["menu-item-find-paths", "path-selector-cycles-highlighted-path", "overlay-dismiss-pathfinder-result", "overlay-dismiss-pathfinder-error"] as const;
/** GG2h1's entity picture and Icons menu, each with its case in `keyboard/live-graph.spec.ts` (LI1 to LI3). */
export const PICTURE_LIVE_ACTIONS = ["menu-item-set-picture", "icons-menu-by-keyboard", "icon-picture-from-file"] as const;

/** GG4i3's match strictness and its explanation, each with its case in `keyboard/live-graph.spec.ts` (RS16a to RS16c). */
export const RESOLUTION_LIVE_ACTIONS = ["match-strictness-by-keyboard", "menu-item-explain-cluster", "overlay-dismiss-cluster-explain"] as const;

/** GG2h3's manual split of two selected items, with its case in `keyboard/live-graph.spec.ts` (LR2). Its manual link went to the board as
 * *Same as…* (C-2309), and LR1 with it. */
export const RESOLVE_LIVE_ACTIONS = ["menu-item-manual-split"] as const;

/** The `LINK_MENU_ACTIONS` ids the live page offers (GG2h3: a same-as link's menu and its reason box), each with its case in
 * `keyboard/live-graph.spec.ts` (LR3 to LR8). */
export const OFFERED_LINK_MENU_ACTIONS = [
  "backslash-opens-the-menu-of-a-selected-same-as-link",
  "context-menu-key-and-shift-f10-open-a-selected-links-menu",
  "confirm-asks-why-and-sends-the-reason",
  "mark-not-same-asks-why-and-sends-the-reason",
  "reason-is-required-before-confirming",
  "escape-cancels-the-reason-box-and-sends-nothing",
] as const;

/** Every other `LINK_MENU_ACTIONS` id, with the part each brief gives it to; `unowned` where none does (I7a's table reads this as it is). */
export const NOT_OFFERED_LINK_MENU_ACTIONS: Readonly<Record<string, string>> = {
  "collapse-folds-the-matched-nodes-into-one": "GG2g3",
  "group-node-menu-expands-the-group": "GG2g3",
  "explain-this-link-shows-the-cluster": "GG4i3",
  "hide-link-from-the-menu": "GG2g1",
  "add-a-note-hands-over-to-the-inspector": "GG3d2",
  "other-links-offer-change-and-history-and-hand-over": "GG3d2",
  "moving-the-resolution-slider-opens-a-same-as-fold": "GG4i3",
  "show-events-hands-over-to-the-inspector": "GG3d1",
  "show-emails-puts-the-windows-emails-on-the-canvas-as-documents": "unowned",
  "put-the-emails-on-the-canvas-from-the-link-menu": "unowned",
};

/** FC4's Provenance in an item's menu (C-2135), with its case in `keyboard/live-graph.spec.ts` (LF0). */
export const PROVENANCE_LIVE_ACTIONS = ["menu-item-provenance"] as const;

/** FC9's ways to a board from an item's menu (R94 (2)), to a holder of Submit data, each with its case in `keyboard/live-graph.spec.ts`
 * (LB1, LB2). */
export const BOARD_LIVE_ACTIONS = ["menu-item-add-to-a-board", "menu-item-attach-evidence"] as const;

/** Every `CANVAS_ACTIONS` id the live page offers. */
export const OFFERED_LIVE_ACTIONS = [...BOARD_LIVE_ACTIONS, ...READ_ONLY_LIVE_ACTIONS, ...EXPANSION_LIVE_ACTIONS, ...SELECTION_LIVE_ACTIONS, ...ARRANGE_LIVE_ACTIONS, ...GROUP_LIVE_ACTIONS, ...SUPPRESSION_LIVE_ACTIONS, ...LABEL_LIVE_ACTIONS, ...LIT_LIVE_ACTIONS, ...PATH_LIVE_ACTIONS, ...PICTURE_LIVE_ACTIONS, ...RESOLUTION_LIVE_ACTIONS, ...RESOLVE_LIVE_ACTIONS, ...PROVENANCE_LIVE_ACTIONS] as const;

/** The `MATRIX_ACTIONS` ids the live Matrix offers (the brief's item 8 and 9); `expand-from-a-row-by-keyboard` is a write, GG2f1's. */
export const OFFERED_LIVE_MATRIX_ACTIONS = ["selection-carried-to-the-canvas", "canvas-selection-carried-to-the-matrix", "show-a-row-on-the-graph-by-keyboard", "sort-links-by-strength-and-rarity-by-keyboard"] as const;

/** Every other canvas action, with the slice that will offer it on a page (as their briefs name them); `unowned` where no brief does yet,
 * which the backlog takes (I7a's table, `test/govuk/keyboard/pageRegistries.ts`, reads this list as it is). */
export const NOT_OFFERED_LIVE_ACTIONS: Readonly<Record<string, string>> = {
  "menu-item-view-messages": "GG3d1",
  "hide-and-show-the-toolbar-by-keyboard": "unowned",
  "t-on-the-canvas-hides-and-shows-the-toolbar": "unowned",
};

interface ItemLike {
  type: string;
  properties?: Record<string, unknown>;
}
interface LinkLike {
  id: string;
  type: string;
  source: string;
  target: string;
}

// The reader's label choice (GG2h2's *Labels*, `liveLabels.ts`): the page module gives it once; with none given, nothing is chosen.
let chosenLabel: (node: ItemLike) => string | null = () => null;

/** Names items by the reader's label choice from now on (`chosenLabelFrom` over the page's own store). */
export function useChosenLabels(chosen: (node: ItemLike) => string | null): void {
  chosenLabel = chosen;
}

/** What an item is called on this page: the label the reader chose for its type, else the default label, else its type, never its id. */
export function itemLabel(node: ItemLike): string {
  return chosenLabel(node) ?? namedLabel(node as never) ?? LIVE_ACTION_WORDS.noName(node.type);
}

/** What the live region says of the focused item: its label, its type and its links on the canvas, as the workspace canvas says it. */
export function nodeSaid(node: ItemLike, links: number, words: { link: string; links: string }): string {
  return `${itemLabel(node)}, ${node.type}, ${links} ${links === 1 ? words.link : words.links}`;
}

/** What the live region says of the link L has reached: its type's label and its two ends' labels. */
export function linkSaid(link: LinkLike, from: string, to: string): string {
  return `${linkTypeName(link.type, [])}, from ${from} to ${to}`;
}

/** The L key: the focused item's next link after `current`, in the order the links arrived, round the end; `null` when it has none. */
export function linkStep(edges: readonly LinkLike[], focused: string, current: string | null): string | null {
  const own = edges.filter((edge) => edge.source === focused || edge.target === focused).map((edge) => edge.id);
  if (own.length === 0) return null;
  const at = current === null ? -1 : own.indexOf(current);
  return own[(at + 1) % own.length] ?? null;
}

export type LegendPosition = "top-right" | "bottom-right" | "bottom-left" | "top-left";
const POSITIONS: readonly LegendPosition[] = ["top-right", "bottom-right", "bottom-left", "top-left"];

export interface Legend {
  readonly types: readonly { type: string; label: string; shown: boolean; count: number }[];
  readonly folded: boolean;
  readonly position: LegendPosition;
  fold(): Legend;
  toggle(type: string): Legend;
  move(): Legend;
  hidden(): string[];
}

/** The legend's state over the link types drawn: each type once, by its label, shown until left out. */
export function legendOf(types: readonly string[], folded = false, position: LegendPosition = "top-right", leftOut: readonly string[] = []): Legend {
  const distinct = [...new Set(types)].sort((a, b) => linkTypeName(a, []).localeCompare(linkTypeName(b, []), "en-GB"));
  // G4 GRAPH (d, row 7): each type with how many of its links are on the graph, as the design's legend shows it.
  const rows = distinct.map((type) => ({ type, label: linkTypeName(type, []), shown: !leftOut.includes(type), count: types.filter((t) => t === type).length }));
  return {
    types: rows,
    folded,
    position,
    fold: () => legendOf(types, !folded, position, leftOut),
    toggle: (type) => legendOf(types, folded, position, leftOut.includes(type) ? leftOut.filter((t) => t !== type) : [...leftOut, type]),
    move: () => legendOf(types, folded, POSITIONS[(POSITIONS.indexOf(position) + 1) % POSITIONS.length] as LegendPosition, leftOut),
    hidden: () => rows.filter((row) => !row.shown).map((row) => row.type),
  };
}
