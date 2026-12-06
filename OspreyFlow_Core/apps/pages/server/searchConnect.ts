/**
 * FE5 (R97; the final prototype's search screen): "How are these connected?" from a case's search.
 *
 *   GET /cases/search?case=<id>&q=…[the search's own fields]&connect=1&choose=<node>&choose=<node>…
 *
 * Each result of the search has a Choose box (`ui/choose.njk`); the boxes join a GET form of their own, `search-connect`, by their
 * `form` attribute, since each result's row also holds the add's own POST form (GG2f1b) and forms do not nest. That form carries the
 * search's fields as hidden ones, so the search can be drawn again, and its secondary button sends `connect=1`.
 *
 *  - 2 to 25 distinct items chosen: a 303 to the case's live graph with each in the address, in the order chosen
 *    (`/cases/graph?case=<id>&choose=<node>…`). No search is asked on the way. The graph's module selects those it holds (FE4's choice of
 *    2 to 25, `liveSelection.ts`'s `MAX_CHOSEN`), and FC2's analysis takes them from there (landing C2).
 *  - fewer or more: the search drawn again, a 422, with "Choose between 2 and 25 results" in the error summary, linked to the first box,
 *    and each box as it was sent.
 *  - a choice that is not text (a field given as an object): the page of a path nothing serves, as the search's other fields are read.
 *
 * Nothing here reads or checks the items: the address goes to the graph, whose own reads are the person's, so an id the person cannot
 * read is "not on the graph" exactly as one that does not exist (rule 3). The redirect is the same whatever case is named.
 */
import type { Chosen } from "./views/searchWords.js";
import { datePartNames } from "./views/searchWords.js";

export const CONNECT_LEAST = 2;
/** The graph's own limit for choosing (FE4, `MAX_CHOSEN`); CN6 holds the two together. */
export const CONNECT_MOST = 25;
/** An item's id as the address may carry it: longer than this is no id the graph could hold. */
const ID_MOST = 200;

export const CONNECT_WORDS = {
  button: "How are these connected?",
  hint: "Choose 2 to 25 results.",
  error: "Choose between 2 and 25 results",
  column: "Choose",
  choose: (name: string): string => `Choose ${name}`,
} as const;

/** The form's id, which each box names in its `form` attribute, and the first box's, which the error summary links to. */
export const CONNECT_FORM = "search-connect";
export const chooseId = (index: number): string => `choose-${index}`;

/** The `choose` values as given: none is an empty list; any that is not text is `undefined`. */
function choicesIn(value: unknown): string[] | undefined {
  if (value === undefined) return [];
  const all: unknown[] = Array.isArray(value) ? (value as unknown[]) : [value];
  return all.every((each): each is string => typeof each === "string") ? all : undefined;
}

/** The items the graph is asked to select (FE5): 2 to 25 distinct ids, none empty or too long to be one; anything else, `undefined`. */
export function graphChoice(query: Record<string, unknown>): string[] | undefined {
  const ids = choicesIn(query["choose"]);
  if (ids === undefined || ids.length < CONNECT_LEAST || ids.length > CONNECT_MOST) return undefined;
  if (ids.some((id) => id === "" || id.length > ID_MOST) || new Set(ids).size !== ids.length) return undefined;
  return ids;
}

export type ConnectAnswer = { kind: "none" } | { kind: "notText" } | { kind: "go"; href: string } | { kind: "wrong"; kept: string[] };

/** What the search's address asks of How are these connected?: nothing, the graph's address, or the search again with the choices kept. */
export function connectOf(query: Record<string, unknown>, caseId: string): ConnectAnswer {
  if (query["connect"] === undefined) return { kind: "none" };
  const given = choicesIn(query["choose"]);
  if (given === undefined) return { kind: "notText" };
  const ids = graphChoice(query);
  if (ids === undefined) return { kind: "wrong", kept: given };
  // FC2 (R97): the graph opens on its Analyse panel, How are these connected? for those chosen (`server/analyse.ts`).
  return { kind: "go", href: `/cases/graph?case=${encodeURIComponent(caseId)}&analyse=connected&${ids.map((id) => `choose=${encodeURIComponent(id)}`).join("&")}#analyse` };
}

/** The search's own fields as the connect form carries them, hidden, so a refused choice draws the same search again. */
export function connectKeep(caseId: string, chosen: Chosen): [string, string][] {
  const kept: [string, string][] = [["case", caseId], ["q", chosen.q]];
  if (chosen.group !== "") kept.push(["group", chosen.group]);
  for (const dataset of chosen.datasets) kept.push(["dataset", dataset]);
  for (const end of ["from", "to"] as const) {
    const names = datePartNames(end);
    for (const part of ["day", "month", "year"] as const) if (chosen[end][part] !== "") kept.push([names[part], chosen[end][part]]);
  }
  if (chosen.page !== "") kept.push(["page", chosen.page]);
  return kept;
}
