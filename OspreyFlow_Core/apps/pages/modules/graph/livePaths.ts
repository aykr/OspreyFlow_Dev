// The pathfinder on the live graph (slice GG4g2; ADR-033; B21; scenario EX33 to EX35), with no DOM in it: the one route read through the
// `/v1` forwarder as the person (`POST /v1/investigations/{case}/paths`, the page's anti-forgery token in its header), read strictly;
// which of a route's items the graph holds, lit, and every other item drawn quiet, with a way to put the drawing back as it was; moving
// through the routes that one answer sent, with no second read; and what is said of a route, and of its items the graph does not hold,
// which are said, never drawn or added. The page module wires these to the canvas; the pages' Vitest suite runs them as they are
// (`test/govuk/live-paths.test.ts`).
import { linkTypeName, namedLabel } from "@ospreyflow/glass-shared";

/** The route's `max_hops` and `k` the live page asks: the paths page's default reach, and three routes to move through. */
export const PATH_HOPS = 6;
export const PATH_ROUTES = 3;

export const PATH_WORDS = {
  find: "Find paths…",
  title: "Find paths",
  from: (label: string): string => `From ${label}`,
  to: "To",
  send: "Find paths",
  cancel: "Cancel",
  routesTitle: "Routes",
  next: "Next route",
  previous: "Previous route",
  close: "Close",
  asTable: "See the route as a table",
  route: (at: number, of: number, links: number, words: string): string => `Route ${at} of ${of}: ${links} ${links === 1 ? "link" : "links"}. ${words}`,
  notHeld: (n: number): string => (n === 1 ? "1 of this route's items is not on the graph." : `${n} of this route's items are not on the graph.`),
  none: (links: number): string => `No route of at most ${links} links between them.`,
  noOther: "There is no other item on the graph to find a route to.",
  failed: "The routes could not be found just now. Nothing is lit.",
  refused: "Finding routes needs the right to investigate in this case. Nothing is lit.",
  errorTitle: "The routes could not be found",
  unnamed: (type: string): string => `${/^[AEIOU]/i.test(type) ? "An" : "A"} ${type} with no name`,
} as const;

export interface LiveRoute {
  nodes: { id: string; type: string; label: string }[];
  edges: { id: string; type: string }[];
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** One route read strictly: its items in order from `source` to `target`, each link joining the two either side of it. */
function routeOf(value: unknown, source: string, target: string): LiveRoute | undefined {
  if (!isObject(value) || !Array.isArray(value["nodes"]) || !Array.isArray(value["edges"]) || value["length"] !== value["edges"].length) return undefined;
  const nodes: LiveRoute["nodes"] = [];
  for (const n of value["nodes"] as unknown[]) {
    if (!isObject(n) || typeof n["id"] !== "string" || typeof n["type"] !== "string" || !isObject(n["properties"])) return undefined;
    nodes.push({ id: n["id"], type: n["type"], label: namedLabel({ type: n["type"], properties: n["properties"] } as never) ?? PATH_WORDS.unnamed(n["type"]) });
  }
  const edges: LiveRoute["edges"] = [];
  for (const [i, e] of (value["edges"] as unknown[]).entries()) {
    if (!isObject(e) || typeof e["id"] !== "string" || typeof e["type"] !== "string") return undefined;
    const a = nodes[i]?.id;
    const b = nodes[i + 1]?.id;
    if (!((e["source"] === a && e["target"] === b) || (e["source"] === b && e["target"] === a))) return undefined;
    edges.push({ id: e["id"], type: e["type"] });
  }
  if (nodes.length !== edges.length + 1 || nodes[0]?.id !== source || nodes[nodes.length - 1]?.id !== target) return undefined;
  return { nodes, edges };
}

/** The routes from `source` to `target`, or what is said instead. One read, as the person; nothing else is asked. */
export async function findPaths(caseId: string, csrf: string, source: string, target: string, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<{ routes: LiveRoute[] } | { says: string }> {
  let answer: Response;
  try {
    answer = await fetcher(`/v1/investigations/${encodeURIComponent(caseId)}/paths`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ source, target, max_hops: PATH_HOPS, k: PATH_ROUTES }),
    });
  } catch {
    return { says: PATH_WORDS.failed };
  }
  if (answer.status === 403) return { says: PATH_WORDS.refused };
  if (!answer.ok) return { says: PATH_WORDS.failed };
  let body: unknown;
  try {
    body = await answer.json();
  } catch {
    return { says: PATH_WORDS.failed };
  }
  if (!Array.isArray(body) || body.length > PATH_ROUTES) return { says: PATH_WORDS.failed };
  const routes: LiveRoute[] = [];
  for (const one of body) {
    const route = routeOf(one, source, target);
    if (!route || route.edges.length > PATH_HOPS || (routes.length > 0 && route.edges.length < (routes[routes.length - 1] as LiveRoute).edges.length)) return { says: PATH_WORDS.failed };
    routes.push(route);
  }
  return routes.length === 0 ? { says: PATH_WORDS.none(PATH_HOPS) } : { routes };
}

/** Moving through the routes one answer sent: Next and Previous wrap round; nothing is read again. */
export function routeCycle(count: number): { at(): number; next(): number; previous(): number } {
  let at = 0;
  return {
    at: () => at,
    next: () => (at = (at + 1) % count),
    previous: () => (at = (at - 1 + count) % count),
  };
}

/** What is said of a route, and of its items the graph does not hold. */
export function routeSaid(route: LiveRoute, at: number, of: number, notHeld: number): { route: string; notHeld: string | null } {
  const words: string[] = [route.nodes[0]?.label ?? ""];
  route.edges.forEach((edge, i) => words.push(linkTypeName(edge.type, []), route.nodes[i + 1]?.label ?? ""));
  return { route: PATH_WORDS.route(at + 1, of, route.edges.length, words.join(" → ")), notHeld: notHeld > 0 ? PATH_WORDS.notHeld(notHeld) : null };
}

/** The same route as a table on the paths page. */
export const tableHref = (caseId: string, source: string, target: string): string =>
  `/cases/paths?${new URLSearchParams({ case: caseId, step: "find", from: source, to: target, links: String(PATH_HOPS), routes: String(PATH_ROUTES) }).toString()}#routes`;

/** The part of the drawing this needs (Sigma's graph is one). */
export interface Drawing {
  hasNode(id: string): boolean;
  forEachNode(each: (id: string) => void): void;
  getNodeAttribute(id: string, key: string): unknown;
  setNodeAttribute(id: string, key: string, value: unknown): void;
}

/** Lights the route's items the drawing holds and draws every other item `quiet`; `restore` puts each item back as it was. An item the
 * drawing does not hold is counted, never drawn. */
export function lightRoute(drawing: Drawing, route: LiveRoute, quiet: string): { lit: string[]; quiet: number; notHeld: number; restore(): void } {
  const on = new Set(route.nodes.map((n) => n.id).filter((id) => drawing.hasNode(id)));
  const was = new Map<string, { color: unknown; highlighted: unknown }>();
  let dimmed = 0;
  drawing.forEachNode((id) => {
    was.set(id, { color: drawing.getNodeAttribute(id, "color"), highlighted: drawing.getNodeAttribute(id, "highlighted") });
    if (on.has(id)) drawing.setNodeAttribute(id, "highlighted", true);
    else {
      dimmed += 1;
      drawing.setNodeAttribute(id, "color", quiet);
    }
  });
  return {
    lit: route.nodes.map((n) => n.id).filter((id) => on.has(id)),
    quiet: dimmed,
    notHeld: route.nodes.filter((n) => !drawing.hasNode(n.id)).length,
    restore: () => {
      for (const [id, attrs] of was) {
        if (!drawing.hasNode(id)) continue;
        drawing.setNodeAttribute(id, "color", attrs.color);
        drawing.setNodeAttribute(id, "highlighted", attrs.highlighted);
      }
    },
  };
}
