// The live graph's selection on the GOV.UK page, with no browser in it (slice GG2g1; scenario GW63 to GW73; `spec/02` §3.1d and the
// selection bar, ADR-078 Amendment 1): the selection's actions in the bar's words and order, which the bar and the menu both read. FC1
// (the owner's R96; the conductor's ruling C-0154): a case has no saved views, so there is no Save as a view; Remove from the case takes
// the selection off the case (`DELETE …/nodes`, `liveArrange.ts`), never the dataset.
const COUNT = new Intl.NumberFormat("en-GB");

/** The selection bar's words, the workspace's (`selectionActions.ts`'s `SELECTION_WORDS`), in its order. */
export const SELECTION_WORDS = {
  expand: "Expand",
  linksAmong: "Show links",
  remove: "Remove from the case",
  clear: "Clear",
  // GG3h: offered in the bar and the menu while the selection is what Select what is lit chose.
  undoLit: "Undo select what is lit",
  // GG2h3: offered with exactly two selected, to a reader who may resolve entities (`liveResolution.ts`); it asks why first. Its
  // *Link as the same* went to the board as *Same as…* (C-2309).
  manualSplit: "Mark as not the same",
  // FC2 (R97): offered with 2 to 25 chosen, to a holder of the right to investigate: the Analyse panel on those chosen.
  connectChosen: "How are these connected?",
} as const;

export const SELECT_WORDS = {
  selected: (n: number): string => `${COUNT.format(n)} selected`,
  showHidden: "Show hidden links",
} as const;

/** FE4 (R97): how many items Shift-click chooses at most, for How are these connected (FC2): 2 to 25. */
export const MAX_CHOSEN = 25;

/** FC2 (R97): the Analyse panel's address on 2 to 25 chosen items, as the case's search hands them over (`server/searchConnect.ts`). */
export function connectChosenHref(caseId: string, ids: readonly string[]): string {
  return `/cases/graph?case=${encodeURIComponent(caseId)}&analyse=connected&${ids.map((id) => `choose=${encodeURIComponent(id)}`).join("&")}#analyse`;
}

export const SHIFT_WORDS = {
  atMost: `You can choose at most ${MAX_CHOSEN} items.`,
} as const;

/** A Shift-click on `node` (FE4, R97): it is added to what is chosen, or taken out if it was; a 26th is refused in words and the choice
 * stays as it was, never cut. Ctrl-click and Space (GG2g1) are unchanged. */
export function shiftChoice(ring: readonly string[], node: string): { ring: string[]; refused?: string } {
  if (ring.includes(node)) return { ring: ring.filter((id) => id !== node) };
  if (ring.length >= MAX_CHOSEN) return { ring: [...ring], refused: SHIFT_WORDS.atMost };
  return { ring: [...ring, node] };
}

/** FE5 (R97): the words for what the case's search chose for How are these connected?, said once as the graph arrives. */
export const CHOOSE_WORDS = {
  chosen: (n: number): string => `${n} chosen from your search.`,
  notOnGraph: (n: number): string => (n === 1 ? "1 of them is not on the graph." : `${n} of them are not on the graph.`),
  noneOnGraph: (n: number): string => `None of the ${n} chosen from your search is on the graph.`,
} as const;

/** FE5 (R97): the selection made from the search's choice (`choose=` in the address, `server/searchConnect.ts`): those the graph holds,
 * in the order chosen, and how many it does not, said. An id the person cannot read is not on their graph, as one that does not exist. */
export function chosenFromSearch(chosen: readonly string[], holds: (id: string) => boolean): { ring: string[]; says: string } {
  const ring = chosen.filter(holds);
  const missing = chosen.length - ring.length;
  if (ring.length === 0) return { ring, says: CHOOSE_WORDS.noneOnGraph(chosen.length) };
  return { ring, says: missing === 0 ? CHOOSE_WORDS.chosen(ring.length) : `${CHOOSE_WORDS.chosen(ring.length)} ${CHOOSE_WORDS.notOnGraph(missing)}` };
}

export type SelectionAction = keyof typeof SELECTION_WORDS;

/** The actions the bar offers, in its order and on its conditions: Expand for one item and Show links for two or more, each to an Editor;
 * Remove from the case (GG2g2; FC1) to an Editor while the selection holds an item that was not drawn on a board (`removable`); Clear to
 * anyone who may read the case. */
export function selectionActionsOf(count: number, canChange: boolean, removable = 0): SelectionAction[] {
  if (count === 0) return [];
  return [
    ...(canChange && count === 1 ? (["expand"] as const) : []),
    ...(canChange && count > 1 ? (["linksAmong"] as const) : []),
    ...(canChange && removable > 0 ? (["remove"] as const) : []),
    "clear",
  ];
}
