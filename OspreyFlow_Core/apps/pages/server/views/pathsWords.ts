/**
 * The pathfinder page's words and the view it is drawn from (slice GG4g2; ADR-033; B21; scenario EX's rows EX23 to EX32). Nothing here
 * is a call or a right. The page chooses its ends as Find connections does (`exploreWords.ts`'s `matchesOf` and `nodeOf`), and reads the
 * route's answer, a bare list of `Path` (`packages/schemas/domain.py`), strictly: at most the `k` asked, shortest first, each route
 * running from the chosen From to the chosen To link by link, of at most the links asked, its `length` its own count of links. Anything
 * else is "could not be read", never a table of part of it (rule 2). Every route drawn is the route's, in the route's order; the page
 * counts nothing the route did not answer, so nothing on it can say a route through a hidden item exists (rule 3).
 */
import { linkTypeName } from "@ospreyflow/glass-shared";

import { nodeOf } from "./exploreWords.js";
import type { SeenNode } from "./exploreWords.js";

/** `PathRequest`'s own figures (`packages/schemas/domain.py`): `max_hops` 1 to 8, default 6; `k` 1 to 10, default 1. */
export const MOST_LINKS = 8;
export const DEFAULT_LINKS = 6;
export const MOST_ROUTES = 10;
export const DEFAULT_ROUTES = 1;

const COUNT = new Intl.NumberFormat("en-GB");
const plural = (n: number, one: string, many: string): string => `${COUNT.format(n)} ${n === 1 ? one : many}`;

export const PATHS_WORDS = {
  title: "Find paths",
  lead: "The shortest routes between two items of the case, over the case's data as you may see it.",
  formHeading: "From, To and how far to look",
  from: "From",
  to: "To",
  hint: "Type part of a name for each, then find the matches.",
  links: "At most this many links",
  linksHint: `A whole number from 1 to ${MOST_LINKS}; ${DEFAULT_LINKS} if left empty.`,
  routes: "How many routes",
  routesHint: `A whole number from 1 to ${MOST_ROUTES}; ${DEFAULT_ROUTES} if left empty.`,
  findMatches: "Find matches",
  find: "Find paths",
  whichFrom: "Which is From?",
  whichTo: "Which is To?",
  match: (label: string, type: string): string => `${label} (${type})`,
  noMatch: (typed: string): string => `Nothing you can see matches “${typed}”.`,
  moreMatch: "More match than are shown; type more of the name.",
  problem: "There is a problem",
  tooShort: (end: "From" | "To"): string => `Enter at least 2 letters of a name for ${end}.`,
  choose: (end: "From" | "To"): string => `Choose which is ${end}.`,
  badLinks: `Enter a whole number of links from 1 to ${MOST_LINKS}.`,
  badRoutes: `Enter a whole number of routes from 1 to ${MOST_ROUTES}.`,
  same: "From and To are the same item; choose two different ones.",
  noRight: "Finding routes needs the right to investigate, which you do not hold.",
  routesHeading: "Routes",
  /** "The 3 shortest routes you asked for, over the case's data as you may see it: 2 found." Never "all": `k` is the most asked for. */
  asked: (k: number, found: number): string =>
    `${k === 1 ? "The shortest route" : `The ${COUNT.format(k)} shortest routes`} you asked for, over the case's data as you may see it: ${COUNT.format(found)} found.`,
  none: (links: number): string => `No route of at most ${plural(links, "link", "links")} between them.`,
  caption: (from: string, to: string): string => `Routes from ${from} to ${to}`,
  columns: ["Route", "Links", "From", "To"],
  route: (i: number): string => `Route ${COUNT.format(i)}`,
  steps: (i: number, links: number): string => `Route ${COUNT.format(i)}: ${plural(links, "link", "links")}`,
  item: (label: string, type: string): string => `${label} (${type})`,
  unreadable: "The routes could not be read just now. Nothing is shown, and nothing has changed. Try again in a few minutes.",
  toCase: "Back to the case",
  back: "Back to Home",
} as const;

/** A figure the form takes: empty is the route's default; otherwise a whole number in range, or `undefined`. */
export function figureOf(value: string, most: number, fallback: number): number | undefined {
  const text = value.trim();
  if (text === "") return fallback;
  if (!/^\d{1,2}$/.test(text)) return undefined;
  const n = Number(text);
  return n >= 1 && n <= most ? n : undefined;
}

export interface Route {
  links: number;
  from: string;
  to: string;
  steps: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The route's answer, strictly; `undefined` for anything that is not the routes asked for. */
export function routesOf(body: unknown, source: string, target: string, links: number, k: number): Route[] | undefined {
  if (!Array.isArray(body) || body.length > k) return undefined;
  const routes: Route[] = [];
  let shortest = 0;
  for (const path of body) {
    if (!isObject(path) || !("nodes" in path) || !("edges" in path) || !isCount(path["length"])) return undefined;
    if (!Array.isArray(path["nodes"]) || !Array.isArray(path["edges"])) return undefined;
    const nodes = path["nodes"].map(nodeOf);
    if (nodes.some((n) => n === undefined)) return undefined;
    const seen = nodes as SeenNode[];
    const edges = path["edges"];
    if (seen.length !== edges.length + 1 || path["length"] !== edges.length || edges.length > links || edges.length < shortest) return undefined;
    if (seen[0]?.id !== source || seen[seen.length - 1]?.id !== target) return undefined;
    const steps: string[] = [PATHS_WORDS.item((seen[0] as SeenNode).label, (seen[0] as SeenNode).type)];
    for (let i = 0; i < edges.length; i += 1) {
      const e = edges[i] as unknown;
      if (!isObject(e) || typeof e["type"] !== "string" || typeof e["source"] !== "string" || typeof e["target"] !== "string") return undefined;
      const a = (seen[i] as SeenNode).id;
      const b = (seen[i + 1] as SeenNode).id;
      if (!((e["source"] === a && e["target"] === b) || (e["source"] === b && e["target"] === a))) return undefined;
      steps.push(linkTypeName(e["type"], []), PATHS_WORDS.item((seen[i + 1] as SeenNode).label, (seen[i + 1] as SeenNode).type));
    }
    shortest = edges.length;
    routes.push({ links: edges.length, from: (seen[0] as SeenNode).label, to: (seen[seen.length - 1] as SeenNode).label, steps });
  }
  return routes;
}

/** The pathfinder page's own address, in one order of keys. */
export function pathsHref(caseId: string, fields: { from_name?: string; to_name?: string; links?: string; routes?: string; step?: string; from?: string; to?: string } = {}, anchor = ""): string {
  const params = new URLSearchParams({ case: caseId });
  for (const key of ["from_name", "to_name", "links", "routes", "step", "from", "to"] as const) {
    const value = fields[key];
    if (value !== undefined) params.set(key, value);
  }
  return `/cases/paths?${params.toString()}${anchor === "" ? "" : `#${anchor}`}`;
}
