// The live Matrix with no browser in it (slice GG2e2; `spec/02_GLASS_FRONTEND.md` §6; scenario GW18 to GW25): GG2d's rows (the shared
// package's `entityRows`, `linkRows`, `sortRows` and `pageOf`) over the store's own graph, so the Matrix changes as the deltas arrive and
// asks nothing of its own; the selection, carried by each item's id (never its row's place, which a delta moves); and the sort's figures,
// asked once when a sort is asked, never on a delta. The page module draws the rows into GG2d's grid markup.
import { entityRows, linkRows, pageOf, sortRows } from "@ospreyflow/glass-shared";
import type { EntityRow, LinkRow, LinkValues, SortDirection, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { MATRIX_WORDS, provenanceWords } from "../../server/views/matrixWords.js";
import { LIVE_ACTION_WORDS, itemLabel } from "./liveActions.js";
import { askSort } from "./sortClient.js";
import type { SortAnswer, SortKind } from "./sortClient.js";

const COUNT = new Intl.NumberFormat("en-GB");
const FIGURE = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

export interface LiveQuery {
  entitySort: "name" | "type" | "marking" | "provenance" | "links";
  entityOrder: SortDirection;
  linkSort: "type" | "from" | "to" | "marking" | "provenance" | "strength" | "rarity";
  linkOrder: SortDirection;
  entityPage: number;
  linkPage: number;
}

export const DEFAULT_LIVE_QUERY: LiveQuery = { entitySort: "name", entityOrder: "ascending", linkSort: "type", linkOrder: "ascending", entityPage: 1, linkPage: 1 };

const HEADERS: Record<string, string> = { name: "Name", type: "Type", marking: "Marking", provenance: MATRIX_WORDS.provenance, links: "Links in view", from: "From", to: "To", strength: "Strength", rarity: "Rarity" };

export interface LiveTable {
  total: number;
  pages: number;
  caption: string;
  headers: string[];
  /** Each row: its item's or link's id, for the selection and for showing it on the graph (never written into the markup), and its cells. */
  rows: { id: string; cells: string[] }[];
}

const sortWords = (numeric: boolean, direction: SortDirection): string =>
  numeric ? (direction === "ascending" ? "fewest first" : "most first") : direction === "ascending" ? "A to Z" : "Z to A";

/** Sorted by `key`; a row with no figure for a figure column last, whichever way (GW22: "No figure" is never a zero). */
function sorted<R extends { id: string }>(rows: readonly R[], key: keyof R & string, order: SortDirection, figure: boolean): R[] {
  const all = sortRows(rows, key, order);
  if (!figure) return all;
  return [...all.filter((r) => r[key] !== null), ...all.filter((r) => r[key] === null)];
}

function table<R extends { id: string }>(title: string, rows: readonly R[], key: keyof R & string, order: SortDirection, page: number, header: string, numeric: boolean, figure: boolean, cells: (row: R) => string[], headers: string[]): LiveTable {
  const shown = pageOf(sorted(rows, key, order, figure), page - 1);
  return {
    total: shown.total,
    pages: shown.pages,
    caption: MATRIX_WORDS.caption(title, shown.total, header, sortWords(numeric, order), shown.first, shown.last),
    headers,
    rows: shown.rows.map((row) => ({ id: row.id, cells: cells(row) })),
  };
}

/** The live Matrix over the store's graph now, with the sort's figures where they were asked for. */
export function matrixOf(graph: WorkingSetGraph, query: Partial<LiveQuery> = {}, values: LinkValues = {}): { entities: LiveTable; links: LiveTable } {
  const q = { ...DEFAULT_LIVE_QUERY, ...query };
  const label = (node: { type: string; properties?: Record<string, unknown> }): string => itemLabel(node);
  const entities = entityRows(graph, label);
  const links = linkRows(graph, [], label, new Set(), values);
  const figures = (["strength", "rarity"] as const).filter((kind) => values[kind] !== undefined);
  const figure = (value: number | null): string => (value === null ? LIVE_ACTION_WORDS.noFigure : FIGURE.format(value));
  const entityHeaders = ["name", "type", "marking", "provenance", "links"].map((k) => HEADERS[k] as string);
  const linkHeaders = ["Link", "From", "To", "Marking", MATRIX_WORDS.provenance, ...figures.map((k) => HEADERS[k] as string)];
  return {
    entities: table<EntityRow>(MATRIX_WORDS.entities, entities, q.entitySort, q.entityOrder, q.entityPage, HEADERS[q.entitySort] as string, q.entitySort === "links", false,
      (r) => [r.name, r.type, r.marking ?? "", provenanceWords(r.provenance), COUNT.format(r.links)], entityHeaders),
    links: table<LinkRow>(MATRIX_WORDS.links, links, q.linkSort, q.linkOrder, q.linkPage, q.linkSort === "type" ? "Link" : (HEADERS[q.linkSort] as string), q.linkSort === "strength" || q.linkSort === "rarity", q.linkSort === "strength" || q.linkSort === "rarity",
      (r) => [r.type, r.from, r.to, r.marking ?? "", provenanceWords(r.provenance), ...figures.map((k) => figure(r[k]))], linkHeaders),
  };
}

/** The selection, by item id: from a row (alone, or added and taken out), and from the canvas. */
export function selectionOf() {
  let chosen = new Set<string>();
  return {
    fromRow(id: string, add: boolean): void {
      if (!add) chosen = new Set([id]);
      else if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
    },
    fromCanvas(ids: readonly string[]): void {
      chosen = new Set(ids);
    },
    has: (id: string): boolean => chosen.has(id),
    ids: (): string[] => [...chosen],
  };
}

/** The sort's figures for one page: asked once each time a sort is asked; a refusal takes that kind's figures away and is kept to say. */
export function sortController(caseId: string, deps: { csrf: string }) {
  let values: LinkValues = {};
  let refused: string | null = null;
  return {
    async ask(kind: SortKind, graph: WorkingSetGraph): Promise<SortAnswer> {
      const answer = await askSort(kind, caseId, graph, deps);
      if ("values" in answer) {
        values = { ...values, ...answer.values };
        refused = null;
      } else {
        const { [kind]: _dropped, ...rest } = values;
        values = rest;
        refused = answer.refused;
      }
      return answer;
    },
    values: (): LinkValues => values,
    refused: (): string | null => refused,
  };
}
