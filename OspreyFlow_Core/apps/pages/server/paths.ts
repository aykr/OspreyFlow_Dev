/**
 * The pathfinder, read-only, a page of the GOV.UK tree (slice GG4g2; ADR-033; B21; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS
 * row `pathfinder`; scenario EX's rows EX23 to EX32). One `GET` form in steps, with no script, as Find connections' (`connections.ts`):
 *
 *   GET /cases/paths?case=<id>                                                  the form: a name for From and To, the links and routes
 *   GET …&from_name=…&to_name=…[&links=…&routes=…]&step=match                   each name matched by the case's suggest, as radios
 *   GET …&step=find&from=<node>&to=<node>[&links=<1-8>&routes=<1-10>]           one `POST …/paths`, the routes as a table
 *
 * The first render asks only `GET /v1/investigations/{case}`, for the case's own gate, and draws nothing of what it answers. Finding
 * sends exactly `{"source", "target", "max_hops", "k"}` (`PathRequest`; no link types: every type), as the person. The adapter finds no
 * route through an item the reader may not see (rule 3: `PathBuilder` injects access on the source, each step and each vertex), so the
 * page counts nothing the route did not answer and nothing on it can say a shorter route exists; an end the reader may not see answers as
 * one that does not exist. This page checks no level or right of its own and filters nothing (decision 5).
 *
 * What the page answers: a case refused (the route's 404) is the page of a path nothing serves; the right refused (its 403, which the
 * route gives before it looks at the case, so it says nothing of the case) is said in words (the brief's case 8, a 403); a query the page
 * does not take is the 404 page and nothing is asked; a figure past `PathRequest`'s ceilings, or From and To the same, is said in the
 * error summary and nothing is sent (a 400); a 401 says to sign in again; anything else is could not be read (a 502), with nothing drawn.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";
import { SUGGEST_LIMIT, SUGGEST_MIN_CHARS, matchesOf } from "./views/exploreWords.js";
import { caseGraphHref } from "./views/casesWords.js";
import { DEFAULT_LINKS, DEFAULT_ROUTES, MOST_LINKS, MOST_ROUTES, PATHS_WORDS, figureOf, routesOf } from "./views/pathsWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const KEYS = new Set(["case", "from_name", "to_name", "links", "routes", "step", "from", "to"]);

interface PathsQuery {
  caseId: string;
  fromName: string;
  toName: string;
  links: string;
  routes: string;
  step: "form" | "match" | "find";
  from: string | null;
  to: string | null;
}

function queryOf(query: Request["query"]): PathsQuery | undefined {
  if (Object.keys(query).some((key) => !KEYS.has(key))) return undefined;
  const { case: caseId, from_name: fromName, to_name: toName, links, routes, step, from, to } = query;
  if (!plain(caseId)) return undefined;
  for (const text of [fromName, toName, links, routes]) if (text !== undefined && typeof text !== "string") return undefined;
  if (step !== undefined && step !== "match" && step !== "find") return undefined;
  for (const end of [from, to]) if (end !== undefined && !plain(end)) return undefined;
  if (step === undefined && Object.keys(query).length > 1) return undefined;
  if (step !== "find" && (from !== undefined || to !== undefined)) return undefined;
  return {
    caseId,
    fromName: (fromName as string | undefined) ?? "",
    toName: (toName as string | undefined) ?? "",
    links: (links as string | undefined) ?? "",
    routes: (routes as string | undefined) ?? "",
    step: step ?? "form",
    from: (from as string | undefined) ?? null,
    to: (to as string | undefined) ?? null,
  };
}

type Outcome = { status: number; body: unknown } | "refused" | "right" | "ended" | "unreadable";

async function readOne(conduit: Conduit, call: Call): Promise<Outcome> {
  let reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreadable";
    throw error;
  }
  if (reply.status === 401) return "ended";
  if (reply.status === 403) return "right";
  if (reply.status === 404) return "refused";
  return reply.status === 200 ? { status: 200, body: reply.json } : "unreadable";
}

async function pathsGet(req: Request, res: Response): Promise<void> {
  const q = queryOf(req.query);
  if (!q) return notFound(res);
  const { caseId } = q;
  const form = { caseId, fromName: q.fromName, toName: q.toName, links: q.links, routes: q.routes };
  const render = (view: Record<string, unknown>, status = 200): void =>
    void res.status(status).render("paths", { title: PATHS_WORDS.title, page: "paths", words: PATHS_WORDS, view: { caseHref: caseGraphHref(caseId), form, problems: [], ...view } });
  const unreadable = (status = 502): void => render({ kind: "unreadable" }, status);
  const ended = (): void => void res.status(401).render("paths", { title: PATHS_WORDS.title, page: "paths", words: PATHS_WORDS, view: { kind: "ended" }, ended: refusalWords(401, undefined, "") });
  const noRight = (): void => render({ kind: "no right" }, 403);
  const answer = (outcome: Exclude<Outcome, { status: number }>): void => (outcome === "refused" ? notFound(res) : outcome === "right" ? noRight() : outcome === "ended" ? ended() : unreadable());

  // What is said and nothing sent: names too short to match, figures past the ceilings, the same item twice.
  const problems: { href: string; text: string }[] = [];
  if (q.step === "match" || (q.step === "find" && (q.from === null || q.to === null))) {
    if (q.fromName.trim().length < SUGGEST_MIN_CHARS) problems.push({ href: "#paths-from", text: PATHS_WORDS.tooShort("From") });
    if (q.toName.trim().length < SUGGEST_MIN_CHARS) problems.push({ href: "#paths-to", text: PATHS_WORDS.tooShort("To") });
  }
  const links = figureOf(q.links, MOST_LINKS, DEFAULT_LINKS);
  const routes = figureOf(q.routes, MOST_ROUTES, DEFAULT_ROUTES);
  if (q.step === "find") {
    if (links === undefined) problems.push({ href: "#paths-links", text: PATHS_WORDS.badLinks });
    if (routes === undefined) problems.push({ href: "#paths-routes", text: PATHS_WORDS.badRoutes });
    if (q.from !== null && q.from === q.to) problems.push({ href: "#paths-from", text: PATHS_WORDS.same });
  }
  if (problems.length > 0) return render({ kind: "form", problems }, 400);

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: paths: the person's access could not be prepared (502)");
    return unreadable();
  }

  if (q.step === "form") {
    const gate = await readOne(conduit, { path: v1("investigations", caseId) });
    if (typeof gate === "string") return answer(gate);
    return render({ kind: "form" });
  }

  if (q.step === "match" || q.from === null || q.to === null) {
    const ends = [];
    for (const [name, typed, legend] of [["from", q.fromName, PATHS_WORDS.whichFrom], ["to", q.toName, PATHS_WORDS.whichTo]] as const) {
      const outcome = await readOne(conduit, { method: "POST", path: v1("investigations", caseId, "suggest"), json: { query: typed.trim(), limit: SUGGEST_LIMIT, mode: "contains", ignore_case: true } });
      if (typeof outcome === "string") return answer(outcome);
      const matches = matchesOf(outcome.body);
      if (!matches) return unreadable();
      const chosen = name === "from" ? q.from : q.to;
      ends.push({
        legend,
        name,
        options: matches.nodes.map((node, i) => ({ id: `${name}-${i + 1}`, label: PATHS_WORDS.match(node.label, node.type), value: node.id, checked: matches.nodes.length === 1 || node.id === chosen })),
        said: matches.nodes.length === 0 ? PATHS_WORDS.noMatch(typed.trim()) : matches.more ? PATHS_WORDS.moreMatch : null,
      });
    }
    const chose: { href: string; text: string }[] = [];
    if (q.step === "find") {
      if (q.from === null) chose.push({ href: "#from-1", text: PATHS_WORDS.choose("From") });
      if (q.to === null) chose.push({ href: "#to-1", text: PATHS_WORDS.choose("To") });
    }
    return render({ kind: "form", problems: chose, ends, canFind: ends.every((e) => e.options.length > 0) }, chose.length > 0 ? 400 : 200);
  }

  const max_hops = links as number;
  const k = routes as number;
  const outcome = await readOne(conduit, { method: "POST", path: v1("investigations", caseId, "paths"), json: { source: q.from, target: q.to, max_hops, k } });
  if (typeof outcome === "string") return answer(outcome);
  const found = routesOf(outcome.body, q.from, q.to, max_hops, k);
  if (!found) return unreadable();
  render({
    kind: "found",
    said: found.length === 0 ? PATHS_WORDS.none(max_hops) : PATHS_WORDS.asked(k, found.length),
    caption: found[0] ? PATHS_WORDS.caption(found[0].from, found[0].to) : null,
    routes: found.map((r, i) => ({ name: PATHS_WORDS.route(i + 1), heading: PATHS_WORDS.steps(i + 1, r.links), links: String(r.links), from: r.from, to: r.to, steps: r.steps })),
  });
}

export const pathsPage: PageModule = {
  id: "pathfinder",
  path: "/cases/paths",
  methods: ["GET"],
  trees: ["govuk"],
  handler: pathsGet,
};
