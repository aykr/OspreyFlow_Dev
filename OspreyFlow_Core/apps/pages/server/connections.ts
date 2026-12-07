/**
 * Find connections, read-only, a page of the GOV.UK tree (slice GG4g; ADR-116; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS row
 * `find-connections`; scenario EX). One `GET` form, in steps, with no script (the owner's word of 29 November 2026 on GG4g's brief,
 * questions 7 to 10 (a)):
 *
 *   GET /cases/connections?case=<id>[&from_name=<text>]                  the form: a name for From and for To (From filled in from the Inspector)
 *   GET …&from_name=<text>&to_name=<text>&step=match                     each name matched by the case's suggest; the matches as radios
 *   GET …&step=find&from=<node>&to=<node>[&upto=<n>]                     the routes: the fewest degrees first, then each degree to `upto`
 *
 * The first render asks only `GET /v1/investigations/{case}`, for the case's own gate (Viewer), and draws nothing of what it answers.
 * Matching asks `POST …/suggest` once a name (`contains`, ignoring case, at most 10), as the person; the names go nowhere else. Finding
 * asks `POST …/connections` with exactly `{"source", "target"}`: the route looks for the fewest degrees from 1 to 6. Widened (`upto`),
 * the page asks again for each further degree to `upto` (at most 8), `{"source", "target", "degree"}` each, so each degree keeps its
 * own group and a longer route never hides a shorter one; one `POST` a degree, at most eight a render. Node ids travel only as a
 * radio's value and a link's query, never as text (rule 7).
 *
 * The routes gate the case at Viewer and the right to investigate, and the graph store walks only what the reader may see (rules 3 and
 * 4); a hidden end and an unknown one answer alike. This page checks no level or right of its own and filters nothing (decision 5).
 *
 * What the page answers: a read refused (404 or 403) is the page of a path nothing serves; a query the page does not take is the same,
 * and nothing is asked; a 401 says to sign in again; a name too short is said in the error summary and nothing is asked (a 400); no end
 * chosen re-asks the matches and says which (a 400); the same node twice is the route's own words (its 422, a 400); any other answer,
 * a failure or a body the strict reader refuses is could not be read (a 502), with nothing drawn.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";
import { CONNECTIONS_CEILING, CONNECTIONS_WORDS, SUGGEST_LIMIT, SUGGEST_MIN_CHARS, connectionsHref, foundOf, matchesOf, pathsPageHref } from "./views/exploreWords.js";
import { caseGraphHref } from "./views/casesWords.js";
import type { Found, Matches } from "./views/exploreWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const KEYS = new Set(["case", "from_name", "to_name", "step", "from", "to", "upto"]);
/** The words the route answers the same node twice with (`ConnectionsRequest._two_ends`), after FastAPI's own "Value error, ". */
const SAME_NODE = "From and To are the same node; choose two different ones";

export interface ConnectionsQuery {
  caseId: string;
  fromName: string;
  toName: string;
  step: "form" | "match" | "find";
  from: string | null;
  to: string | null;
  upto: number | null;
}

/** The page's query, or `undefined` for one it does not take. */
export function queryOf(query: Request["query"]): ConnectionsQuery | undefined {
  if (Object.keys(query).some((key) => !KEYS.has(key))) return undefined;
  const { case: caseId, from_name: fromName, to_name: toName, step, from, to, upto } = query;
  if (!plain(caseId)) return undefined;
  for (const name of [fromName, toName]) if (name !== undefined && typeof name !== "string") return undefined;
  if (step !== undefined && step !== "match" && step !== "find") return undefined;
  for (const end of [from, to]) if (end !== undefined && !plain(end)) return undefined;
  if (upto !== undefined && (typeof upto !== "string" || !/^[1-8]$/.test(upto))) return undefined;
  // PV-GRAPH item 5: the form with From filled in (the Inspector's Relationships) is `from_name` alone; nothing else comes without a step.
  if (step === undefined && (toName !== undefined || from !== undefined || to !== undefined)) return undefined;
  if (step !== "find" && (from !== undefined || to !== undefined || upto !== undefined)) return undefined;
  return {
    caseId,
    fromName: (fromName as string | undefined) ?? "",
    toName: (toName as string | undefined) ?? "",
    step: step ?? "form",
    from: (from as string | undefined) ?? null,
    to: (to as string | undefined) ?? null,
    upto: upto === undefined ? null : Number(upto),
  };
}

type Outcome = { status: number; body: unknown } | "refused" | "right" | "ended" | "unreadable";

async function readOne(conduit: Conduit, call: Call, also: number[] = []): Promise<Outcome> {
  let reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreadable";
    throw error;
  }
  if (reply.status === 401) return "ended";
  // The suggest and connections routes need the right to investigate: their refusal for it is said, never the 404 page (REQ-044; the sweep, B8S1).
  if (reply.status === 403 && (reply.json as { detail?: { error?: unknown } } | undefined)?.detail?.error === "right_required") return "right";
  if (reply.status === 403 || reply.status === 404) return "refused";
  return reply.status === 200 || also.includes(reply.status) ? { status: reply.status, body: reply.json } : "unreadable";
}

/** Whether a 422 is the route's own refusal of the same node twice, and nothing else. */
function sameNode(body: unknown): boolean {
  const detail = (body as { detail?: unknown } | undefined)?.detail;
  return Array.isArray(detail) && detail.length === 1 && typeof (detail[0] as { msg?: unknown })?.msg === "string" && ((detail[0] as { msg: string }).msg === SAME_NODE || (detail[0] as { msg: string }).msg === `Value error, ${SAME_NODE}`);
}

interface EndView {
  legend: string;
  name: "from" | "to";
  typed: string;
  options: { id: string; label: string; value: string; checked: boolean }[];
  said: string | null;
}

async function connectionsGet(req: Request, res: Response): Promise<void> {
  const q = queryOf(req.query);
  if (!q) return notFound(res);
  const { caseId } = q;
  const form = { caseId, fromName: q.fromName, toName: q.toName };
  const context = (view: Record<string, unknown>, status = 200): void =>
    void res.status(status).render("connections", { title: CONNECTIONS_WORDS.title, page: "connections", words: CONNECTIONS_WORDS, view: { caseHref: caseGraphHref(caseId), pathsHref: pathsPageHref(caseId), form, ...view } });
  const unreadable = (status = 502): void => context({ kind: "unreadable" }, status);
  const noRight = (): void => context({ kind: "no right" }, 403);
  const ended = (): void => void res.status(401).render("connections", { title: CONNECTIONS_WORDS.title, page: "connections", words: CONNECTIONS_WORDS, view: { kind: "ended" }, ended: refusalWords(401, undefined, "") });

  // A name too short to match is said, and nothing is asked.
  if (q.step !== "form") {
    const problems: { href: string; text: string }[] = [];
    if (q.fromName.trim().length < SUGGEST_MIN_CHARS) problems.push({ href: "#connections-from", text: CONNECTIONS_WORDS.tooShort("From") });
    if (q.toName.trim().length < SUGGEST_MIN_CHARS) problems.push({ href: "#connections-to", text: CONNECTIONS_WORDS.tooShort("To") });
    if (problems.length > 0) return context({ kind: "form", problems }, 400);
  }

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: connections: the person's access could not be prepared (502)");
    return unreadable();
  }

  if (q.step === "form") {
    const gate = await readOne(conduit, { path: v1("investigations", caseId) });
    if (gate === "refused" || gate === "right") return notFound(res);
    if (gate === "ended") return ended();
    if (gate === "unreadable") return unreadable();
    return context({ kind: "form", problems: [] });
  }

  const matchEnds = async (): Promise<EndView[] | Exclude<Outcome, { status: number }>> => {
    const ends: EndView[] = [];
    for (const [name, typed, legend] of [["from", q.fromName, CONNECTIONS_WORDS.whichFrom], ["to", q.toName, CONNECTIONS_WORDS.whichTo]] as const) {
      const outcome = await readOne(conduit, { method: "POST", path: v1("investigations", caseId, "suggest"), json: { query: typed.trim(), limit: SUGGEST_LIMIT, mode: "contains", ignore_case: true } });
      if (typeof outcome === "string") return outcome;
      const matches: Matches | undefined = matchesOf(outcome.body);
      if (!matches) return "unreadable";
      const chosen = name === "from" ? q.from : q.to;
      ends.push({
        legend,
        name,
        typed: typed.trim(),
        options: matches.nodes.map((node, i) => ({ id: `${name}-${i + 1}`, label: CONNECTIONS_WORDS.match(node.label, node.type), value: node.id, checked: matches.nodes.length === 1 || node.id === chosen })),
        said: matches.nodes.length === 0 ? CONNECTIONS_WORDS.noMatch(typed.trim()) : matches.more ? CONNECTIONS_WORDS.moreMatch : null,
      });
    }
    return ends;
  };

  if (q.step === "match" || q.from === null || q.to === null) {
    const ends = await matchEnds();
    if (ends === "refused") return notFound(res);
    if (ends === "right") return noRight();
    if (ends === "ended") return ended();
    if (ends === "unreadable") return unreadable();
    const problems: { href: string; text: string }[] = [];
    if (q.step === "find") {
      if (q.from === null) problems.push({ href: "#from-1", text: CONNECTIONS_WORDS.choose("From") });
      if (q.to === null) problems.push({ href: "#to-1", text: CONNECTIONS_WORDS.choose("To") });
    }
    return context({ kind: "form", problems, ends, canFind: ends.every((e) => e.options.length > 0) }, problems.length > 0 ? 400 : 200);
  }

  // Find: the fewest degrees first, then each further degree to `upto`.
  const { from, to } = q;
  const ask = (degree: number | null): Call => ({ method: "POST", path: v1("investigations", caseId, "connections"), json: degree === null ? { source: from, target: to } : { source: from, target: to, degree } });
  const first = await readOne(conduit, ask(null), [422]);
  if (first === "refused") return notFound(res);
  if (first === "right") return noRight();
  if (first === "ended") return ended();
  if (first === "unreadable") return unreadable();
  if (first.status === 422) {
    if (!sameNode(first.body)) return unreadable();
    return context({ kind: "form", problems: [{ href: "#connections-from", text: SAME_NODE }] }, 400);
  }
  const fewest = foundOf(first.body, from, to, null);
  if (!fewest) return unreadable();
  const groups: { degree: number; found: Found }[] = fewest.degree === null ? [] : [{ degree: fewest.degree, found: fewest }];
  const startAt = (fewest.degree ?? fewest.searched_to) + 1;
  for (let degree = startAt; q.upto !== null && degree <= q.upto; degree += 1) {
    const outcome = await readOne(conduit, ask(degree));
    if (outcome === "refused") return notFound(res);
    if (outcome === "right") return noRight();
    if (outcome === "ended") return ended();
    if (outcome === "unreadable") return unreadable();
    const found = foundOf(outcome.body, from, to, degree);
    if (!found) return unreadable();
    groups.push({ degree, found });
  }
  const furthest = Math.max(startAt - 1, q.upto ?? 0);
  const link = (upto: number): string => connectionsHref(caseId, { from_name: q.fromName, to_name: q.toName, step: "find", from, to, upto }, "routes");
  const ends = fewest.routes[0] ? { from: fewest.routes[0].from, to: fewest.routes[0].to } : null;
  context({
    kind: "found",
    problems: [],
    apart: ends && fewest.degree !== null ? CONNECTIONS_WORDS.apart(ends.from, ends.to, fewest.degree) : null,
    noneUpTo: fewest.degree === null ? CONNECTIONS_WORDS.noneUpTo(fewest.searched_to) : null,
    groups: groups.map(({ degree, found }) => ({
      heading: CONNECTIONS_WORDS.atDegree(degree),
      routes: found.routes.map((r) => r.words),
      more: found.more ? CONNECTIONS_WORDS.more(found.routes.length) : null,
      noRoute: found.routes.length === 0 ? CONNECTIONS_WORDS.noneAt(degree) : null,
    })),
    further:
      furthest + 1 <= CONNECTIONS_CEILING
        ? { href: link(furthest + 1), text: fewest.degree === null && groups.length === 0 ? CONNECTIONS_WORDS.lookFurther(furthest + 1) : CONNECTIONS_WORDS.widen(furthest + 1) }
        : null,
  });
}

export const connectionsPage: PageModule = {
  id: "find-connections",
  path: "/cases/connections",
  methods: ["GET"],
  trees: ["govuk"],
  handler: connectionsGet,
};
