/**
 * The Analyse panel on the case's graph (FC2; R96: "One Analyse panel: How are these two connected? (paths and connections merged),
 * Query, Metrics"; R97; the governing prototype's `graph` screen), drawn by the server in the side column's `connections` slot, where
 * Find connections stood, and complete with no script.
 *
 *   GET /cases/graph?case=<id>&analyse=connected|query|metrics[&source=<item>&target=<item>&steps=<n>]
 *
 * Its three tabs are links on the graph's own address; How are these connected? is a GET form of the items on the case's graph (its
 * working set as this reader may see it: `GET …/working-set/members`, which the page already reads for the strip), From, To and Up to
 * 3, 4, 5, 6 or 8 steps. A search asks one `POST …/paths` (`k` 1), whose route reads only what this reader may see (rule 3), and draws
 * the route as the prototype says it: the steps in order, each item by name, its link's type before it. The route's ids go to the
 * module to light on the graph (`analyseLit`), never as text; an item the route holds that the graph does not is counted. A choice the
 * form does not offer is said in words, and nothing is asked. Metrics counts each item's links on the case's graph from what the page
 * already read: no route, and nothing the reader is not sent. Query opens the query builder (`/cases/patterns`).
 *
 * Offered to a holder of `investigate`, the one right the paths route and the members route take (`app.py`: `require_right(Right.
 * INVESTIGATE)`, and `CASE_GRAPH_READS`, R103; the review of FC2, M2): anyone else is told which right, and a reader whose rights could
 * not be read is told so (S1). The graph's items past the working-set cap (the members route's typed 409) are said in the cap's own
 * words, and items that could not be read are said so: neither is an empty graph (M3; rules 2 and 3). A refusal of the paths route is
 * said for what it is (S2).
 */
import { createHmac } from "node:crypto";

import { v1 } from "./conduit.js";
import type { Call, Reply } from "./conduit.js";
import { ANALYSE_WORDS } from "./views/analyseWords.js";
import { CONNECT_MOST } from "./searchConnect.js";
import { capOf } from "./views/batchWords.js";

/** FC1 part 3 (the review's M1): the check of the route the panel showed, so Add them to the case adds that route or nothing: HMAC-SHA256,
 * under the page's derived key (`app.locals["routeCheckKey"]`), of the reader (the session's subject), the case and the route's node and
 * link ids, each sorted, base64url. It names no id (rule 7). */
export function routeCheck(key: Buffer, reader: string, caseId: string, nodeIds: readonly string[], linkIds: readonly string[]): string {
  return createHmac("sha256", key).update(`route:${reader}\n${caseId}\n${[...nodeIds].sort().join(",")}\n${[...linkIds].sort().join(",")}`).digest("base64url");
}

/** The `ANALYSE_ACTIONS` ids the panel offers, each proved by a case in `keyboard/analyse.spec.ts`. */
export const OFFERED_ANALYSE_ACTIONS = [
  "find-how-two-items-are-connected-by-keyboard",
  "open-the-analyse-tabs-by-keyboard",
  // R97: Analyse on 2 to 25 chosen items, from the graph's selection bar.
  "connect-the-chosen-from-the-selection-bar-by-keyboard",
  // And from the selection's menu (\\, the ContextMenu key or Shift+F10), its item activated by Enter.
  "connect-the-chosen-from-the-selection-menu-by-keyboard",
  // FC1 (R96, C-0154): Add them to the case, under a found route with items off the graph.
  "add-a-found-routes-items-to-the-case-by-keyboard",
] as const;

export type AnalyseTab = "connected" | "query" | "metrics";
const TABS: readonly AnalyseTab[] = ["connected", "query", "metrics"];

/** The tab asked for: `null` for none (the first, How are these connected?), `undefined` for a value the panel has none of (a 404). */
export function analyseTabOf(query: Record<string, unknown>): AnalyseTab | null | undefined {
  const asked = query["analyse"];
  if (asked === undefined) return null;
  return typeof asked === "string" && (TABS as readonly string[]).includes(asked) ? (asked as AnalyseTab) : undefined;
}

interface Item {
  id: string;
  label: string;
}

interface Step {
  link: string | null;
  label: string;
}

export interface AnalyseView {
  tab: AnalyseTab;
  /** The address asked for the panel (`&analyse=`): it opens unfolded (`data-open-asked`). */
  asked: boolean;
  tabs: { text: string; href: string | null; current: boolean }[];
  needsRight?: string;
  /** The panel cannot analyse: the rights or the graph's items unread, or the items past the cap; said in place of the tab. */
  blocked?: string;
  items: Item[];
  form: { source: string; target: string; steps: number };
  stepChoices: readonly number[];
  said?: string;
  /** For 2 to 25 chosen: the items not joined to the first within the steps, by name. */
  unjoined?: string;
  steps?: Step[];
  offGraph?: string;
  /** FC1 (R96, C-0154): under a found route with items off the graph, to an Editor or Author: the search to add and the shown route's
   * check (the review's M1), never an id. */
  addPath?: { source: string; target: string; steps: number; route: string };
  /** FC1: what Add them to the case did, said once on the way back. */
  added?: string;
  problem?: string;
  /** FC3 (C-2108): over the tool's own answer to a question Ask AI's Try link put (`&via=ai`); never over a check or a refusal. */
  via?: { lead: string; rest: string };
  most?: string[];
  /** Metrics: items on the graph, but no link between any two of them (S4). */
  noLinks?: boolean;
  queryHref: string;
  words: typeof ANALYSE_WORDS;
}

export interface Lit {
  nodes: string[];
  edges: string[];
}

const NAME_KEYS = ["name", "family_name", "value_normalised", "value_raw", "account_number", "title"] as const;

/** An item's name, by the boards' rule (`itemLabel`) on what the members route sends: its name, else its type. */
export function labelOf(node: { type?: unknown; properties?: unknown }): string {
  const properties = (typeof node.properties === "object" && node.properties !== null ? node.properties : {}) as Record<string, unknown>;
  for (const key of NAME_KEYS) {
    const value = properties[key];
    if (typeof value === "string" && value.trim()) {
      const given = properties["given_names"];
      if (key === "family_name" && typeof given === "string" && given.trim()) return `${value}, ${given}`;
      return value;
    }
  }
  return `Unnamed ${typeof node.type === "string" ? node.type : "item"}`;
}

const listOf = (body: unknown, key: string): Record<string, unknown>[] => {
  const list = (body as Record<string, unknown> | null)?.[key];
  return Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : [];
};

const href = (caseId: string, tab: AnalyseTab): string => `/cases/graph?case=${encodeURIComponent(caseId)}&analyse=${tab}#analyse`;

/** The graph's items as the members route answered this reader: read, past the cap (its typed 409), or unread. */
export type MembersRead = { kind: "read"; json: unknown } | { kind: "over"; body: unknown } | { kind: "unread" };

/** What the members route's reply is to the panel: a 200 read, a 409 the cap's own refusal, anything else unread. */
export function membersRead(reply: Reply | undefined): MembersRead {
  if (reply?.status === 200) return { kind: "read", json: reply.json };
  if (reply?.status === 409 && capOf(reply.json) !== undefined) return { kind: "over", body: reply.json };
  return { kind: "unread" };
}

/** A refusal of the paths route in words (S2), as `paths.ts` tells them apart: the right, the case, a request it could not take. */
function pathsRefused(status: number | undefined): string {
  const words = ANALYSE_WORDS;
  if (status === 403) return words.needsRight;
  if (status === 404) return words.caseGone;
  if (status === 422) return words.notAsked;
  return words.unreadable;
}

/** The panel for this request, or `ended` when the paths route said the session has ended. `lit` is what the module lights. */
export async function analysePanel(input: {
  caseId: string;
  query: Record<string, unknown>;
  tab: AnalyseTab | null;
  held: unknown;
  members: MembersRead;
  ask: (call: Call) => Promise<Reply | undefined>;
  /** FC3 (the review's S2): whether this pair is among the latest Ask answer's own Try pairs for this reader and case; asked only for
   * `via=ai` past every check, so the label is never the address's alone. `ended` when the read said the session has ended. */
  aiNamed?: (source: string, target: string) => Promise<boolean | "ended">;
  /** FC1 (R96): whether the reader may add to the case (an Editor or Author: `add-by-ids`' own level), asked only under a found route
   * with items off the graph. The route decides all the same (rule 4). */
  mayAdd?: () => Promise<boolean | "ended">;
  /** FC1 part 3 (the review's M1): the shown route's check for this reader and case (`routeCheck`), carried in the add's form. */
  routeKey?: (nodeIds: readonly string[], linkIds: readonly string[]) => string;
}): Promise<{ view: AnalyseView; lit?: Lit } | "ended"> {
  const { caseId, query } = input;
  const tab = input.tab ?? "connected";
  const words = ANALYSE_WORDS;
  const graph = input.members.kind === "read" ? input.members.json : undefined;
  const nodes = listOf(graph, "nodes").filter((n) => typeof n["id"] === "string");
  const items: Item[] = nodes.map((n) => ({ id: n["id"] as string, label: labelOf(n) })).sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
  const labels = new Map(items.map((i) => [i.id, i.label]));
  const view: AnalyseView = {
    tab,
    asked: input.tab !== null,
    tabs: TABS.map((t) => ({ text: words.tabs[t], href: t === tab ? null : href(caseId, t), current: t === tab })),
    items,
    form: { source: "", target: "", steps: words.stepsDefault },
    stepChoices: words.stepChoices,
    queryHref: `/cases/patterns?case=${encodeURIComponent(caseId)}`,
    words,
  };
  if (!Array.isArray(input.held)) return { view: { ...view, blocked: words.rightsUnread } };
  if (!(input.held as unknown[]).includes("investigate")) return { view: { ...view, needsRight: words.needsRight } };
  if (input.members.kind === "over") return { view: { ...view, blocked: `${capOf(input.members.body) ?? ""} ${words.overCap}` } };
  if (input.members.kind === "unread") return { view: { ...view, blocked: words.itemsUnread } };
  if (tab === "metrics") {
    const counts = new Map<string, number>();
    for (const e of listOf(graph, "edges")) {
      for (const end of [e["source"], e["target"]]) if (typeof end === "string" && labels.has(end)) counts.set(end, (counts.get(end) ?? 0) + 1);
    }
    const most = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || (labels.get(a[0]) ?? "").localeCompare(labels.get(b[0]) ?? "", "en-GB"))
      .slice(0, 3)
      .map(([id, n]) => `${labels.get(id) ?? ""} (${words.links(n)})`);
    return { view: { ...view, most, ...(most.length === 0 && items.length > 0 ? { noLinks: true } : {}) } };
  }
  if (tab !== "connected") return { view };
  // R97: 2 to 25 items chosen (Shift-click on the graph, or the case's search), as `choose=`.
  if (query["choose"] !== undefined) return chosenPanel(input, view, labels);
  const source = query["source"];
  const target = query["target"];
  const stepsAsked = query["steps"];
  if (source === undefined && target === undefined && stepsAsked === undefined) return { view };
  const steps = typeof stepsAsked === "string" && /^\d{1,2}$/.test(stepsAsked) ? Number(stepsAsked) : Number.NaN;
  const kept = { source: typeof source === "string" ? source : "", target: typeof target === "string" ? target : "", steps: Number.isNaN(steps) ? words.stepsDefault : steps };
  const asked = { ...view, form: kept };
  if (typeof source !== "string" || typeof target !== "string" || source === target) return { view: { ...asked, problem: words.sameItem } };
  if (!labels.has(source) || !labels.has(target)) return { view: { ...asked, problem: words.notOnGraph } };
  if (!(words.stepChoices as readonly number[]).includes(steps)) return { view: { ...asked, problem: words.stepsNotOffered } };
  const reply = await input.ask({ method: "POST", path: v1("investigations", caseId, "paths"), json: { source, target, max_hops: steps, k: 1 } });
  if (reply?.status === 401) return "ended";
  if (reply?.status !== 200 || !Array.isArray(reply.json)) return { view: { ...asked, problem: pathsRefused(reply?.status) } };
  const route = reply.json[0] as Record<string, unknown> | undefined;
  // FC3 (C-2108): `via=ai` changes only this label, given here, past every check and the route's own answer: never the cap or a check.
  // The review's S2: and only where the pair is among the latest answer's own Try pairs, so no hand-made address can claim it.
  const named = query["via"] === "ai" && input.aiNamed ? await input.aiNamed(source, target) : false;
  if (named === "ended") return "ended";
  const via = named ? { via: words.viaAi } : {};
  if (route === undefined) return { view: { ...asked, ...via, said: words.none(steps, labels.get(source) ?? "", labels.get(target) ?? "") } };
  const routeNodes = listOf(route, "nodes");
  const routeEdges = listOf(route, "edges");
  const stepsOf: Step[] = routeNodes.map((n, i) => ({ link: i === 0 ? null : typeof routeEdges[i - 1]?.["type"] === "string" ? (routeEdges[i - 1]?.["type"] as string) : null, label: labelOf(n) }));
  const off = routeNodes.filter((n) => !labels.has(n["id"] as string)).length;
  const may = off > 0 && input.mayAdd ? await input.mayAdd() : false;
  if (may === "ended") return "ended";
  const nodeIds = routeNodes.map((n) => n["id"]).filter((id): id is string => typeof id === "string");
  const linkIds = routeEdges.map((e) => e["id"]).filter((id): id is string => typeof id === "string");
  const addPath = may && input.routeKey ? { addPath: { source, target, steps, route: input.routeKey(nodeIds, linkIds) } } : {};
  return {
    view: { ...asked, ...via, said: words.found(routeEdges.length), steps: stepsOf, ...(off > 0 ? { offGraph: words.offGraph(off) } : {}), ...addPath },
    lit: { nodes: routeNodes.map((n) => n["id"] as string), edges: routeEdges.map((e) => e["id"] as string) },
  };
}

const choiceList = (value: unknown): string[] | undefined => {
  const list = typeof value === "string" ? [value] : Array.isArray(value) ? value : undefined;
  return list !== undefined && list.every((v): v is string => typeof v === "string") ? list : undefined;
};

/** 2 to 25 chosen items: no route connects a set (the paths route takes two ends), so one paths call from the first to each of the
 * others (at most 24), each as this reader reads it; the links found joined, lit and counted; the items no route reached named. */
async function chosenPanel(
  input: { caseId: string; query: Record<string, unknown>; ask: (call: Call) => Promise<Reply | undefined> },
  view: AnalyseView,
  labels: Map<string, string>,
): Promise<{ view: AnalyseView; lit?: Lit } | "ended"> {
  const words = ANALYSE_WORDS;
  const ids = choiceList(input.query["choose"]);
  if (ids === undefined || ids.length < 2 || ids.length > CONNECT_MOST || new Set(ids).size !== ids.length) return { view: { ...view, problem: words.chooseSome } };
  if (!ids.every((id) => labels.has(id))) return { view: { ...view, problem: words.notOnGraph } };
  const stepsAsked = input.query["steps"];
  const steps = stepsAsked === undefined ? words.stepsDefault : typeof stepsAsked === "string" && /^\d{1,2}$/.test(stepsAsked) ? Number(stepsAsked) : Number.NaN;
  if (!(words.stepChoices as readonly number[]).includes(steps)) return { view: { ...view, problem: words.stepsNotOffered } };
  const [first, ...others] = ids as [string, ...string[]];
  const nodes: string[] = [];
  const edges: string[] = [];
  const unjoined: string[] = [];
  for (const other of others) {
    const reply = await input.ask({ method: "POST", path: v1("investigations", input.caseId, "paths"), json: { source: first, target: other, max_hops: steps, k: 1 } });
    if (reply?.status === 401) return "ended";
    if (reply?.status !== 200 || !Array.isArray(reply.json)) return { view: { ...view, problem: pathsRefused(reply?.status) } };
    const route = reply.json[0] as Record<string, unknown> | undefined;
    if (route === undefined) {
      unjoined.push(labels.get(other) ?? "");
      continue;
    }
    for (const n of listOf(route, "nodes")) if (typeof n["id"] === "string" && !nodes.includes(n["id"])) nodes.push(n["id"]);
    for (const e of listOf(route, "edges")) if (typeof e["id"] === "string" && !edges.includes(e["id"])) edges.push(e["id"]);
  }
  const joined = ids.filter((id) => nodes.includes(id)).length;
  return {
    view: {
      ...view,
      form: { ...view.form, steps },
      said: words.chosen(ids.length, edges.length, joined),
      ...(unjoined.length > 0 ? { unjoined: words.unjoined(steps, unjoined) } : {}),
    },
    ...(edges.length > 0 ? { lit: { nodes, edges } } : {}),
  };
}
