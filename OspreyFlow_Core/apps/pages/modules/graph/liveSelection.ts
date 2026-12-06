// The live graph's selection on the GOV.UK page, with no browser in it (slice GG2g1; scenario GW63 to GW73; `spec/02` §3.1d and the
// selection bar, ADR-078 Amendment 1, ADR-144 decision 4): the selection's actions in the bar's words and order (the workspace's own,
// `apps/workspace/src/canvas/selectionActions.ts`), which the bar and the menu both read, and saving the selection as a view: one
// `POST …/views` through the `/v1` forwarder with the selected items and their places, refused on the page above the route's 10,000
// (`CaseViewInput.node_ids`, never cut: rule 2). A view's id is only ever in its link.
const COUNT = new Intl.NumberFormat("en-GB");

/** The selection bar's words, the workspace's (`selectionActions.ts`'s `SELECTION_WORDS`), in its order. */
export const SELECTION_WORDS = {
  expand: "Expand",
  linksAmong: "Show links",
  saveView: "Save as a view",
  remove: "Remove from view",
  clear: "Clear",
  // GG3h: offered in the bar and the menu while the selection is what Select what is lit chose.
  undoLit: "Undo select what is lit",
  // GG2h3: offered with exactly two selected, to a reader who may resolve entities (`liveResolution.ts`); each asks why first.
  manualLink: "Link as the same",
  manualSplit: "Mark as not the same",
  // FC2 (R97): offered with 2 to 25 chosen, to a holder of the right to investigate: the Analyse panel on those chosen.
  connectChosen: "How are these connected?",
} as const;

export const SELECT_WORDS = {
  selected: (n: number): string => `${COUNT.format(n)} selected`,
  showHidden: "Show hidden links",
  saveTitle: "Save as a view",
  nameLabel: "Name of the view",
  save: "Save the view",
  cancel: "Cancel",
  defaultName: (n: number): string => `Selection of ${COUNT.format(n)} node${n === 1 ? "" : "s"}`,
  saved: (name: string): string => `Saved as a view: ${name}`,
  open: "Open the view",
  tooMany: (n: number): string => `You have ${COUNT.format(n)} selected; a view holds at most 10,000. Select 10,000 or fewer. Nothing was saved.`,
  noName: "Give the view a name of 1 to 200 characters. Nothing was saved.",
  refused: "You cannot save a view in this case. Nothing was saved.",
  gone: "This case is no longer there, so nothing was saved.",
  failed: "The view could not be saved just now. Nothing was saved. Try again in a few minutes.",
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

/** `CaseViewInput.node_ids`' own limit. */
export const MAX_VIEW_NODES = 10_000;

export type SelectionAction = keyof typeof SELECTION_WORDS;

/** The actions the bar offers, in its order and on its conditions: Expand for one item and Show links for two or more, each to an Editor;
 * Save as a view and Clear to anyone who may read the case (the views route is Viewer); Remove from view (GG2g2) to an Editor while the
 * selection holds an item that was not drawn on a board (`removable`). */
export function selectionActionsOf(count: number, canChange: boolean, removable = 0): SelectionAction[] {
  if (count === 0) return [];
  return [
    ...(canChange && count === 1 ? (["expand"] as const) : []),
    ...(canChange && count > 1 ? (["linksAmong"] as const) : []),
    "saveView",
    ...(canChange && removable > 0 ? (["remove"] as const) : []),
    "clear",
  ];
}

export interface SaveBody {
  name: string;
  node_ids: string[];
  layout: Record<string, { x: number; y: number }>;
}

/** The view's request, or the refusal said on the page: more than 10,000 is never sent in part. */
export function saveRequestOf(name: string, ids: readonly string[], placeOf: (id: string) => { x: number; y: number } | undefined): { body: SaveBody } | { refused: string } {
  if (ids.length > MAX_VIEW_NODES) return { refused: SELECT_WORDS.tooMany(ids.length) };
  const trimmed = name.trim();
  if ([...trimmed].length < 1 || [...trimmed].length > 200) return { refused: SELECT_WORDS.noName };
  const layout: Record<string, { x: number; y: number }> = {};
  for (const id of ids) {
    const at = placeOf(id);
    if (at) layout[id] = { x: at.x, y: at.y };
  }
  return { body: { name: trimmed, node_ids: [...ids], layout } };
}

/** One `POST …/views`: the saved view's link, or what to say. */
export async function saveView(caseId: string, csrf: string, body: SaveBody, fetcher: (url: string, init: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): Promise<{ saved: string; href: string } | { refused: string }> {
  try {
    const answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/views`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body),
    });
    if (answer.status === 403) return { refused: SELECT_WORDS.refused };
    if (answer.status === 404) return { refused: SELECT_WORDS.gone };
    if (answer.status === 422) return { refused: SELECT_WORDS.noName };
    const made = answer.ok ? ((await answer.json().catch(() => undefined)) as { id?: unknown; name?: unknown } | undefined) : undefined;
    if (typeof made?.id !== "string" || made.id === "") return { refused: SELECT_WORDS.failed };
    return { saved: SELECT_WORDS.saved(typeof made.name === "string" ? made.name : body.name), href: `/cases/views?case=${encodeURIComponent(caseId)}&view=${encodeURIComponent(made.id)}` };
  } catch {
    return { refused: SELECT_WORDS.failed };
  }
}
