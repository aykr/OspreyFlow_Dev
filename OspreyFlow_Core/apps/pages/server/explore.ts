/**
 * A case's Explore figures, read-only, a page of the GOV.UK tree (slice GG4g; ADR-100; ADR-152 decisions 1, 5, 6, 7, 8 and 12; FUNCTIONS
 * row `graph-extras`, its first page; scenario EX):
 *
 *   GET /cases/explore?case=<case id>[&type=<entity type>][&more=top|type|links|days&offset=<n>]
 *
 * One page with the case in its query, GR1a's form (a page's path is a plain path and one page is one row: `pages.ts`, decision 6).
 * It reads each of the case's Explore figures once a render, in this order, each the Conduit's own audited read:
 * `GET …/explore/counts`; `…/most-connected` (10 a page); `…/most-connected?entity_type=…` (5 a page) for an opened type;
 * `…/busiest-links` and `…/busiest-days` (10 a page); `…/groups`; `…/whats-new`. One block is paged at a time (`more` and `offset`,
 * the route's own offset); every other block keeps its first page (the owner's word of 29 November 2026 on GG4g's brief, question 3 (a)).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's:
 * the routes gate the case at Viewer and the right to investigate, and count, rank and group only what the reader may see within the
 * case's datasets (rules 3 and 4). This page checks no level or right of its own and filters nothing after the answer (decision 5).
 *
 * What the page answers:
 *  - a read refused (a 404: no level on the case, another unit's, no such case; a 403: the right to investigate), at any of its reads:
 *    a 404 with the page of a path nothing serves, with none of the Conduit's words;
 *  - a `case` missing, empty, repeated, a dot segment or not a plain value; a `type` empty or repeated; a `more` that is not a block, an
 *    `offset` that is not a whole number, or either without the other; `more=type` with no type; any other query key: the same 404,
 *    and nothing is asked;
 *  - a 401: the Studio's words, to sign in again (a 401);
 *  - the groups' 409 `limit_exceeded`: said in the groups' block with both figures, no option offered (question 6 (a)); the rest drawn;
 *  - any other answer, the Conduit failing or not answering, or a body the strict reader refuses (`views/exploreWords.ts`): could not
 *    be read (a 502), with no figure (rule 2).
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/explore` as a path nothing serves. GET is the
 * only method it answers. Starter questions, *Add…* and every action that puts something on the graph are later parts' (GG2f's).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";
import { BLOCKS, EXPLORE_WORDS, RANKING_PAGE, TYPE_PAGE, busiestDaysOf, caseHref, exploreHref, exploreView, formatNumber, startersOf, groupsOf, holdsOf, newsOf, rankedLinksOf, rankedNodesOf } from "./views/exploreWords.js";
import type { Block, ExploreState, GroupsRead, NodeRow, Ranking } from "./views/exploreWords.js";
import { riskLink } from "./views/riskWords.js";
import { editsIn } from "./views/matchStrictnessWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const KEYS = new Set(["case", "type", "more", "offset", "item"]);

/** Where the page is, from its query; `undefined` for a query the page does not take. */
export function stateOf(query: Request["query"]): ExploreState | undefined {
  if (Object.keys(query).some((key) => !KEYS.has(key))) return undefined;
  const { case: caseId, type, more, offset, item } = query;
  if (!plain(caseId)) return undefined;
  // REQ-065: an item's own id, once, plain (no slash, at most 200 characters); anything else is not an address the page takes.
  if (item !== undefined && (!plain(item) || item.includes("/") || item.length > 200)) return undefined;
  // A type the route would refuse (`Query(max_length=100)`) is not one the page takes, so it is never asked.
  if (type !== undefined && (!plain(type) || type.length > 100)) return undefined;
  if ((more === undefined) !== (offset === undefined)) return undefined;
  if (more !== undefined && !BLOCKS.includes(more as Block)) return undefined;
  if (offset !== undefined && (typeof offset !== "string" || !/^\d{1,9}$/.test(offset))) return undefined;
  if (more === "type" && type === undefined) return undefined;
  return { caseId, type: type ?? null, more: (more as Block | undefined) ?? null, offset: offset === undefined ? 0 : Number(offset), item: (item as string | undefined) ?? null };
}

type Outcome = { status: number; body: unknown } | "refused" | "ended" | "unreadable";

async function readOne(conduit: Conduit, call: Call, also: number[] = []): Promise<Outcome> {
  let reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreadable";
    throw error;
  }
  if (reply.status === 401) return "ended";
  if (reply.status === 403 || reply.status === 404) return "refused";
  return reply.status === 200 || also.includes(reply.status) ? { status: reply.status, body: reply.json } : "unreadable";
}

const explore = (caseId: string, what: string, query?: Record<string, string | number>): Call => ({ path: v1("investigations", caseId, "explore", what), ...(query ? { query } : {}) });

async function exploreGet(req: Request, res: Response): Promise<void> {
  const state = stateOf(req.query);
  if (!state) return notFound(res);
  const { caseId } = state;
  const context = (view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ title: EXPLORE_WORDS.title, page: "explore", words: EXPLORE_WORDS, view, ...extra });
  const unreadable = (status = 502): void => void res.status(status).render("explore", context({ kind: "unreadable", caseHref: caseHref(caseId) }));

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: explore: the person's access could not be prepared (502)");
    return unreadable();
  }

  const offsetOf = (block: Block): number => (state.more === block ? state.offset : 0);
  const page = (limit: number, block: Block): { limit: number; offset: number } => ({ limit, offset: offsetOf(block) });
  // Each read in turn; the first that is refused, ends the session or fails answers the page, and nothing more is asked.
  const asks: [string, Call, number[]][] = [
    ["holds", explore(caseId, "counts"), []],
    ["top", explore(caseId, "most-connected", page(RANKING_PAGE, "top")), []],
    ...(state.type === null ? [] : ([["type", explore(caseId, "most-connected", { entity_type: state.type, ...page(TYPE_PAGE, "type") }), []]] as [string, Call, number[]][])),
    ["links", explore(caseId, "busiest-links", page(RANKING_PAGE, "links")), []],
    ["days", explore(caseId, "busiest-days", page(RANKING_PAGE, "days")), []],
    ["groups", explore(caseId, "groups"), [409]],
    ["news", explore(caseId, "whats-new"), []],
    // Batch 2 (REQ-035): Where to start's starter questions.
    ["starters", explore(caseId, "starter-questions"), []],
  ];
  const got: Record<string, { status: number; body: unknown }> = {};
  for (const [name, call, also] of asks) {
    const outcome = await readOne(conduit, call, also);
    if (outcome === "refused") return notFound(res);
    if (outcome === "ended") return void res.status(401).render("explore", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
    if (outcome === "unreadable") return unreadable();
    got[name] = outcome;
  }
  const body = (name: string): unknown => got[name]?.body;
  const holds = holdsOf(body("holds"));
  const top = rankedNodesOf(body("top"), offsetOf("top"));
  const type: Ranking<NodeRow> | null | undefined = state.type === null ? null : rankedNodesOf(body("type"), offsetOf("type"));
  const links = rankedLinksOf(body("links"), offsetOf("links"));
  const days = busiestDaysOf(body("days"), offsetOf("days"));
  const groups: GroupsRead | undefined = groupsOf(got["groups"]?.status ?? 0, body("groups"));
  const news = newsOf(body("news"));
  const starters = startersOf(body("starters"));
  if (!holds || !top || type === undefined || !links || !days || !groups || !news || !starters) return unreadable();
  // A question's answer is put on the graph by an Editor or Author (the run route's own gate); their level read once, from their case
  // list, only when there is a question to offer. A read that fails offers the form to no one; the route decides all the same.
  let mayRun = false;
  if (starters.questions.length > 0) {
    const listed = await readOne(conduit, { path: v1("investigations") });
    if (listed === "ended") return void res.status(401).render("explore", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
    mayRun = typeof listed === "object" && editsIn(listed.body, caseId) === true;
  }
  const startersView = {
    said: starters.total === 0 ? null : EXPLORE_WORDS.startersSaid(starters.questions.length, starters.total),
    questions: starters.questions,
    mayRun,
    action: `/cases/graph?case=${encodeURIComponent(caseId)}`,
    patterns: `/cases/patterns?case=${encodeURIComponent(caseId)}`,
  };
  // REQ-065 (batch 2; the owner's R24): the item asked for, found among the items this read gave the reader, never asked for by id. An
  // item the reader may not see is in no answer, so it is the same words as an id that is no item: never named, never counted.
  let inspector: Record<string, unknown> | null = null;
  if (state.item) {
    const close = exploreHref({ caseId, type: state.type, more: state.more, offset: state.offset }, "top");
    const found = [...top.rows, ...(type?.rows ?? [])].find((row) => row.node.id === state.item);
    if (!found) inspector = { found: null, close };
    else {
      // Neighbourhood risk is offered to a holder of `trace_ownership` alone (`GET /v1/me/rights`, as the person; a failed read offers it
      // to no one): the route refuses anyone else all the same.
      const rights = await readOne(conduit, { path: v1("me", "rights") });
      if (rights === "ended") return void res.status(401).render("explore", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
      const held = typeof rights === "object" ? (rights.body as { rights?: unknown } | null)?.rights : undefined;
      const mayTrace = Array.isArray(held) && held.includes("trace_ownership");
      inspector = {
        found: { name: found.node.label, type: found.node.type, marking: found.marking, links: formatNumber(found.degree), risk: mayTrace ? riskLink(caseId, found.node.id, found.node.label).href : null },
        close,
      };
    }
  }
  res.render("explore", context(exploreView(state, { holds, top, type, links, days, groups, news }), { inspector, starters: startersView }));
}

export const explorePage: PageModule = {
  id: "graph-extras",
  path: "/cases/explore",
  methods: ["GET"],
  trees: ["govuk"],
  handler: exploreGet,
};
