/**
 * The case's live working set, a page of the GOV.UK tree (slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; FUNCTIONS row `working-set`;
 * scenario GW), with its *Match strictness* section (slice GG4i3; scenario RS):
 *
 *   GET  /cases/graph?case=<id>
 *       the case (`GET /v1/investigations/{id}`, its own gate) and the person's rights (`GET /v1/me/rights`, R103's gate: the right to
 *       investigate), read once each per render, as the person: the case's name, a sentence that the live graph needs scripts and that the
 *       case's map lists its items without them (FC1, the owner's R96, the conductor's ruling C-0154 Q1: a case has no saved views),
 *       and *History and restore*, a link to the case's history page (slice GR1e2, `caseHistory.ts`), drawn here so it is there with scripts off.
 *       Then the case's match strictness (`GET .../resolution/threshold`) and, when it is read, the reader's level on it from their case
 *       list (`GET /v1/investigations`), once each: the setting in words and, for an Editor or Author, the form that changes it.
 *       With scripts on, the graph module (`modules/graph/live-graph.page.ts`) opens the case's stream through the page service's own proxy
 *       (`stream.ts`), applies the snapshot and the deltas to the shared store and draws it.
 *   POST /cases/graph?case=<id>   `strictness=strict|balanced|broad` (slice GG4i3)
 *       the setting read again, then one `PUT .../resolution/threshold` with the stop's number, as the person, and a `303` back to the
 *       page, whose banner says the change once, in the figures of the route's own answer (the actor's own: ADR-124 decision 1), held in
 *       the person's session for that page. The stop already set sends nothing, and says so. No stop chosen is the page's 422.
 *
 * The Conduit authorises every call (rules 3 and 4): this page checks no level of its own and filters nothing; the form is offered from
 * the reader's level, and the route refuses anyone else's change all the same, which the page says. What it answers:
 *  - the case's gate refusing (a 404 or a 403: a case the reader holds no level on, another unit's, none at all), and a `case` that is
 *    missing, empty, repeated, a dot segment or holds a slash: the 404 page of a path nothing serves; nothing more is asked, and no module
 *    is loaded, so the stream is never opened for a case the reader may not open; a post that is not the page's form (any other name in
 *    its address, a stop it does not offer, a field it does not make): the same 404 page, nothing sent;
 *  - a 401: the Studio's words, to sign in again;
 *  - the Conduit failing, not answering, or answering what the page cannot read: could not be read (a 502). The strictness read alone
 *    failing leaves the page drawn, its section saying so and offering no change, never a stop it did not read (rule 2);
 *  - after an Ask & Chat answer's *Show all on graph* (slice GA1e): its banner, said once, how many of the answer's items are on the graph
 *    and how many could not be shown, never which; the answer named in the address (`answer=`) is read by the module alone;
 *  - a change refused for the level (a Viewer's, a 403): the page's words, a 403; one that fails, or is answered with what the page cannot
 *    read: that nothing was changed, a 502.
 * GET, and POST: a post to a link's address (`&link=`) is the inspector's note forms' (slice GG3d2, `notesPost` below); any other is the
 * Match strictness form's (slice GG4i3, `strictnessPost`). The GOV.UK tree's alone. Its id is the `working-set` row's, whose route stays
 * empty until I8.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { defineHref } from "./linkTypes.js";
import { historyHref } from "./views/caseHistoryWords.js";
import { graphChoice } from "./searchConnect.js";
import { analysePanel, analyseTabOf, membersRead, routeCheck } from "./analyse.js";
import { timingSafeEqual } from "node:crypto";
import { ANALYSE_WORDS } from "./views/analyseWords.js";
import { capSentence } from "@ospreyflow/glass-shared";
import { askTries, graphNames } from "./askTry.js";
import { GRAPH_MAP_WORDS, graphMapHref, playOnGraphMapHref } from "./views/batch7GraphMapWords.js";
import { caseHref } from "./views/casesWords.js";
import { provenanceHref } from "./views/itemProvenanceWords.js";
import { LIVE_MODULE_WORDS, LIVE_WORDS, caseNameOf } from "./views/liveGraphWords.js";
import { ASK_BESIDE_WORDS, ASK_FORM_WORDS, ASK_WORDS, askView, offers } from "./views/askWords.js";
import { MATCH_WORDS, editsIn, outcomeOf, stopAt, stopNamed, strictnessView, thresholdOf } from "./views/matchStrictnessWords.js";
import type { Strictness } from "./views/matchStrictnessWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { OVER_CAP_WORDS } from "./views/viewOverCapWords.js";
import { dateWords } from "./views/timelineWords.js";
import { readGraphTimeline } from "./graphTimeline.js";
import { timelineAskOf } from "./views/graphTimelineWords.js";
import type { TimelineAsk } from "./views/graphTimelineWords.js";
import { refusalWords } from "./views/studioWords.js";
import { markingsDrawn } from "./markingStrip.js";
import { seedPost } from "./graphSeed.js";
import { EXPLORE_WORDS, rankedNodesOf } from "./views/exploreWords.js";
import {
  CONTACTS_FIRST,
  CONTACTS_MAX,
  INSPECTOR_WORDS,
  eventsNounOfPage,
  inspectorAnswerOf,
  linkEventsOf,
  linkHistoryOf,
  linkInspection,
  linkNotesOf,
  nodeInspection,
  sharedContactsOf,
  NOTE_WORDS,
  noteRefusalOf,
} from "./views/inspectorWords.js";
import type { InspectorAnswer, InspectorView } from "./views/inspectorWords.js";
import { LIVE_FRAME, LIVE_PANEL_WORDS, PANEL_FILLERS, slotsOf } from "./views/livePanels.js";

declare module "express-session" {
  interface SessionData {
    /** What the live graph page says once after a change of its match strictness (slice GG4i3): to the person who made it alone. */
    strictnessSaid?: { caseId: string; says: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const graphHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

/** Batch 2 (0.7.5): the graph's own pages as links, each with the case, in the order a person reaches for them. The R54 fixes'
 * review (N1) and the sweep (B8S1): every tool whose page reads, or whose one action sends, a route that needs the right to investigate
 * (Where to start, the query builder, Explore, Find connections, Find paths, Add many items, Connection strength, History and restore)
 * is offered only when the rights read shows the right held (`investigates`); several of their pages answer anyone else with the 404
 * page (CS7). The risk and Define a new link type are answered on their own right alone. FC1 (R96, C-0154 Q1): no saved views. */
export function graphTools(caseId: string, may: { mayTrace: boolean; mayDefine?: boolean; investigates?: boolean }): Tool[] {
  const q = `?case=${encodeURIComponent(caseId)}`;
  const t = LIVE_WORDS.tools;
  const holder = may.investigates === true;
  return withShort([
    // REQ-035 (the owner's R24): Where to start, first, on every case (to a holder of the right).
    ...(holder ? [{ text: t.whereToStart, href: `/cases/explore${q}#starters` }, { text: t.patterns, href: `/cases/patterns${q}` }, { text: t.explore, href: `/cases/explore${q}` }] : []),
    ...(holder ? [{ text: t.connections, href: `/cases/connections${q}` }, { text: t.paths, href: `/cases/paths${q}` }, { text: t.add, href: `/cases/graph/add${q}` }] : []),
    ...(may.mayTrace ? [{ text: t.risk, href: `/cases/risk${q}` }] : []),
    ...(holder ? [{ text: t.strength, href: `/connection-strength${q}` }] : []),
    ...(holder ? [{ text: t.history, href: historyHref(caseId) }] : []),
    ...(may.mayDefine ? [{ text: t.define, href: defineHref(caseId) }] : []),
  ]);
}

/** A tool's link: its whole words, and, for the four on the title row's line (G4 GRAPH d, A; wave2f screen 2), the words shown there, the
 * rest said to a screen reader alone, so the link's name is still its whole words (the shown ones first: WCAG 2.5.3). */
export type Tool = { text: string; href: string; short?: string; rest?: string };

function withShort(tools: { text: string; href: string }[]): Tool[] {
  const shorts = LIVE_WORDS.toolsShort;
  return tools.map((tool) => {
    const short = shorts.find((s) => tool.text.startsWith(s) && tool.text !== s);
    return short === undefined ? tool : { ...tool, short, rest: tool.text.slice(short.length) };
  });
}

/** What the address asks the inspector to draw (GG3d1 question 3 (a)): a link with its events' page, or an item with one link type's
 * shared contacts; nothing; or a malformed ask, which is the one 404 and opens nothing. */
type Inspect = { link: string; events: number; editing?: string; removing?: string } | { node: string; contacts?: { edgeType: string; limit: number } } | null | "refused";
const INSPECT_KEYS = ["link", "node", "events", "contacts", "limit", "change-note", "remove-note"] as const;
const COUNT_TEXT = /^(0|[1-9]\d{0,8})$/;

function inspectOf(query: Request["query"]): Inspect {
  if (INSPECT_KEYS.some((key) => Array.isArray(query[key]))) return "refused";
  const { link, node, events, contacts, limit } = query as Record<string, unknown>;
  // GG3d2: a note's change form or its remove confirmation, on a link's address alone, one at a time.
  const editing = query["change-note"];
  const removing = query["remove-note"];
  if (link !== undefined && node !== undefined) return "refused";
  if (link !== undefined) {
    if (!plain(link) || contacts !== undefined || limit !== undefined) return "refused";
    if (events !== undefined && !(typeof events === "string" && COUNT_TEXT.test(events))) return "refused";
    if ((editing !== undefined && !plain(editing)) || (removing !== undefined && !plain(removing)) || (editing !== undefined && removing !== undefined)) return "refused";
    return { link, events: events === undefined ? 0 : Number(events), ...(plain(editing) ? { editing } : {}), ...(plain(removing) ? { removing } : {}) };
  }
  if (editing !== undefined || removing !== undefined) return "refused";
  if (node !== undefined) {
    if (!plain(node) || events !== undefined) return "refused";
    if (contacts === undefined) return limit === undefined ? { node } : "refused";
    if (!plain(contacts)) return "refused";
    if (limit !== undefined && !(typeof limit === "string" && COUNT_TEXT.test(limit) && Number(limit) >= 1 && Number(limit) <= CONTACTS_MAX)) return "refused";
    return { node, contacts: { edgeType: contacts, limit: limit === undefined ? CONTACTS_FIRST : Number(limit) } };
  }
  return events !== undefined || contacts !== undefined || limit !== undefined ? "refused" : null;
}

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "live-graph", words: LIVE_WORDS, matchWords: MATCH_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** What a refused note post gives the page it draws again (GG3d2): its status, the sentence, the text kept and which form. */
interface Refused {
  status: number;
  error: string;
  kept?: string;
  editing?: string;
}

/** Whether the reader may write notes here: an Editor or Author of the case (`GET /v1/investigations`' `level`) holding `edit_graph`
 * (`GET /v1/me/rights`), as GG4c's page offers its forms. A read that fails offers nothing; the route decides all the same. */
function mayWrite(caseId: string, listed: Reply | undefined, rights: Reply | undefined): boolean {
  const row = listed?.status === 200 && Array.isArray(listed.json) ? (listed.json as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) : undefined;
  const level = (row as Record<string, unknown> | undefined)?.["level"];
  const held = rights?.status === 200 ? (rights.json as { rights?: unknown } | null)?.rights : undefined;
  return (level === "editor" || level === "author") && Array.isArray(held) && held.includes("edit_graph");
}

declare module "express-session" {
  interface SessionData {
    /** GG3d2: what a note's write did, said once by the inspector of the link it was done on. */
    inspectorSaid?: { link: string; words: string };
  }
}

// The sweep (B8S1): the rights are not known here, so the way on is the graph again, which every reader of the case may open, never
// About this case, which answers a reader without the right to investigate with the 404 page.
const unreadable = (res: Response, caseId: string, status = 502): void =>
  void res.status(status).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "unreadable", retry: graphHref(caseId) }));
const ended = (res: Response): void => void res.status(401).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));

async function conduitAs(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: live graph: the person's access could not be prepared (502)");
    return undefined;
  }
}

/** Whether a 403 is the route's want of the right (`right_required`), not the case's level. */
function rightRefused(reply: Reply): boolean {
  const body = reply.json as { detail?: { error?: unknown } } | undefined;
  return typeof body === "object" && body !== null && typeof body.detail === "object" && body.detail !== null && body.detail.error === "right_required";
}

/** The case's match strictness, as the reader may read it: the setting, then their level, once each. `"ended"` on a 401. */
async function strictnessOf(conduit: Conduit, caseId: string): Promise<Strictness | "ended"> {
  const read = await ask(conduit, { path: v1("investigations", caseId, "resolution", "threshold") });
  if (read?.status === 401) return "ended";
  if (read?.status === 403 && rightRefused(read)) return { kind: "noRight" };
  const value = read?.status === 200 ? thresholdOf(read.json) : undefined;
  if (value === undefined) return { kind: "unreadable" };
  const listed = await ask(conduit, { path: v1("investigations") });
  if (listed?.status === 401) return "ended";
  return { kind: "read", value, edits: listed?.status === 200 ? editsIn(listed.json, caseId) : undefined };
}

/** The timeline as a post's page draws it: nothing asked of it. */
const NO_TIMELINE: TimelineAsk = { view: "time", asked: false, window: null, cells: null, compare: null, typed: { from: "", to: "", days: [], hourFrom: "", hourTo: "", compare: "" } };
const timelineProblemTitle = "There is a problem with the timeline";

/**
 * Batch 8 (R50 B, F): Ask beside the graph. The case's own conversation (`GET .../questions`, as the Ask page reads it, through its strict
 * reader `askView`), its latest answer drawn with its label, and what the person may do (`offers`, the Ask page's own: the question's
 * form for `ask_model` at Editor or Author, else the right or level it needs; *Show on the graph* as the Ask page offers it). The posts are
 * the Ask page's own forms, sent to its address; the question's carries `back=graph`, so the answer comes back here. `"ended"` on a 401.
 */
async function askBeside(conduit: Conduit, caseId: string, rights: Reply | undefined, members: Reply | undefined): Promise<"ended" | Record<string, unknown>> {
  const formAction = `/cases/ask?case=${encodeURIComponent(caseId)}`;
  const base = { formAction, conversationHref: formAction, words: { ...ASK_WORDS, form: ASK_FORM_WORDS, beside: ASK_BESIDE_WORDS } };
  const read = await ask(conduit, { path: v1("investigations", caseId, "questions") });
  if (read?.status === 401) return "ended";
  const conversation = read?.status === 200 ? askView(read.json) : undefined;
  const cases = await ask(conduit, { path: v1("investigations") });
  if (cases?.status === 401) return "ended";
  const may = rights?.status === 200 && cases?.status === 200 ? offers(rights.json, cases.json, caseId) : undefined;
  // PV-ASK (the owner, 6 December): where the form is not offered, why, in words; never nothing. Whether a model may answer is the
  // case's engines (ADR-136 decision 3), read only where the person may ask.
  const model = may?.ask === true ? await modelFor(conduit, caseId) : undefined;
  if (model === "ended") return "ended";
  const said = { may, mayUnread: may === undefined, model };
  if (conversation === undefined) return { ...base, unread: true, ...said };
  const latest = conversation.kind === "conversation" ? conversation.entries[conversation.entries.length - 1] : undefined;
  // FC3 (C-2108): Try: How is A connected to B?, from the latest answer's own cited items on the reader's graph.
  const raw = conversation.kind === "conversation" && Array.isArray(read?.json) ? (read.json as unknown[])[(read.json as unknown[]).length - 1] : undefined;
  const tries = latest === undefined ? [] : askTries(caseId, raw, graphNames(members));
  return { ...base, latest, tries, ...said };
}

/** Whether an engine may answer Ask for this case: one offered for `extraction` and available to the case's data. */
async function modelFor(conduit: Conduit, caseId: string): Promise<"ended" | "ready" | "none" | "unread"> {
  const read = await ask(conduit, { path: v1("investigations", caseId, "models", "engines") });
  if (read?.status === 401) return "ended";
  if (read?.status !== 200 || typeof read.json !== "object" || read.json === null || !Array.isArray((read.json as { engines?: unknown }).engines)) return "unread";
  const engines = (read.json as { engines: unknown[] }).engines;
  const answers = engines.some((e) => typeof e === "object" && e !== null && (e as { available?: unknown }).available === true && Array.isArray((e as { roles?: unknown }).roles) && ((e as { roles: unknown[] }).roles).includes("extraction"));
  return answers ? "ready" : "none";
}

interface Drawn {
  status?: number;
  error?: string;
  /** The setting as the post found it, so it is not read twice. */
  strictness?: Strictness;
  /** GG3h: the timeline's window from the page's address. */
  window?: { from: string; to: string };
  /** GG3d1: what the address asks the inspector to draw. */
  inspect?: Exclude<Inspect, "refused">;
  /** GG3d2: a refused note post, drawn again in the inspector with its text kept. */
  refusedPost?: Refused;
  /** Batch 8 (R50 D): what the address asks of the timeline (its view, window, cells, compared case); none for a post's page. */
  timeline?: TimelineAsk;
  /** Batch 8 (R50 B): Ask open beside the graph (`&ask=open`). */
  askOpen?: boolean;
  /** Batch 8 (R50 E): the sections under the graph hidden (`&below=hidden`), and the page's address without `below`, for both ways. */
  below?: { hidden: boolean; query: URLSearchParams };
}

/** Batch 8 (R50 E): the two addresses of the sections under the graph: hidden, and shown; each keeps the rest of the page's address. */
export function belowHrefs(caseId: string, query?: URLSearchParams): { hide: string; show: string } {
  const kept = new URLSearchParams(query ?? `case=${encodeURIComponent(caseId)}`);
  kept.delete("below");
  const shown = `/cases/graph?${kept.toString()}`;
  kept.append("below", "hidden");
  return { hide: `/cases/graph?${kept.toString()}#graph-below`, show: `${shown}#graph-below` };
}

/** The page, read and drawn: the case, the person's rights, the inspector's reads, its match strictness; the banner said once. */
async function drawPage(req: Request, res: Response, conduit: Conduit, caseId: string, drawn: Drawn = {}): Promise<void> {
  // FC2 (R96, R97): the Analyse panel's tab, from the graph's own address; a value it has none of is the one 404, before anything is read.
  const analyseTab = req.method === "GET" ? analyseTabOf(req.query as Record<string, unknown>) : null;
  if (analyseTab === undefined) return notFound(res);
  const toCase = caseHref(caseId);
  const found = await ask(conduit, { path: v1("investigations", caseId) });
  if (found === undefined) return unreadable(res, caseId);
  if (found.status === 401) return ended(res);
  if (refused(found)) return notFound(res);
  const name = found.status === 200 ? caseNameOf(caseId, found.json) : undefined;
  if (name === undefined) return unreadable(res, caseId);
  // R151 (the owner, 7 December 2026, superseding R103 here): the graph's reads take the right to investigate (`CASE_GRAPH_READS`, a role
  // right, `require_right(Right.INVESTIGATE)`), and a reader whose rights are read without it (a Reports viewer among them) is answered
  // with the case's own 404 page, the same page and status as a case they cannot see, and no word of the right (rule 3: no tell between
  // "no right" and "no case"). Rights that cannot be read are never taken as a missing right: the graph is drawn as before, its tools
  // saying the rights are unread (R54's N1), and the stream and members routes refuse all the same (rule 4). Read once; the tools below
  // use the same answer.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res);
  const held = rights?.status === 200 ? (rights.json as { rights?: unknown } | null)?.rights : undefined;
  if (Array.isArray(held) && !held.includes("investigate")) return notFound(res);
  const asked = drawn.window;
  // GG3d1: the inspector's id reads, as the person, each once, nothing kept between renders or readers (rule 4). A 403 (no
  // `INVESTIGATE`) is the case's own 404 page, as every refusal of the case is; a link the reader may not see, or one not in the case's
  // graph, is said in its parts ("This link is not in the case's graph."), never drawn as empty.
  const inspect = drawn.inspect ?? null;
  const refusedPost = drawn.refusedPost;
  let inspector: InspectorView | undefined;
  // FC4 (C-2135): an item open in the inspector offers its Provenance page, with no script as with one.
  let inspectorLead: { provenance: string } | undefined;
  if (inspect !== null) {
    const place = { caseId, ...(asked ? { window: { from: asked.from, to: asked.to } } : {}) };
    const paths =
      "link" in inspect
        ? [`${v1("investigations", caseId, "links", inspect.link, "history")}`, `${v1("investigations", caseId, "links", inspect.link, "events")}?offset=${inspect.events}&limit=50`, `${v1("investigations", caseId, "links", inspect.link, "notes")}`]
        : inspect.contacts
          ? [`${v1("investigations", caseId, "nodes", inspect.node, "shared-contacts")}?edge_type=${encodeURIComponent(inspect.contacts.edgeType)}&limit=${inspect.contacts.limit}`]
          : [];
    // GG3d2: whether the notes' forms are offered, read beside the link's own reads (the case list's level, the person's rights).
    // GG3d3: an item's view reads the rights too, for the link to its neighbourhood risk.
    const offer = "link" in inspect ? [v1("investigations"), v1("me", "rights")] : [v1("me", "rights")];
    const [replies, offered] = await Promise.all([Promise.all(paths.map((path) => ask(conduit, { path }))), Promise.all(offer.map((path) => ask(conduit, { path })))]);
    if (replies.some((reply) => reply === undefined)) return unreadable(res, caseId);
    if (replies.some((reply) => reply?.status === 401)) return ended(res);
    if (replies.some((reply) => reply?.status === 403)) return notFound(res);
    const answer = <T,>(reply: Reply | undefined, parse: (body: unknown) => T | undefined): InspectorAnswer<T> => inspectorAnswerOf(reply?.status ?? 502, reply?.json, parse);
    if ("link" in inspect) {
      const events = answer(replies[1], linkEventsOf);
      const key = `${caseId}\n${inspect.link}`;
      const said = req.session.inspectorSaid?.link === key ? req.session.inspectorSaid.words : undefined;
      if (said !== undefined) delete req.session.inspectorSaid;
      const may = mayWrite(caseId, offered[0], offered[1]);
      inspector = linkInspection({
        place,
        linkId: inspect.link,
        notesWrite: {
          may,
          ...(inspect.editing ? { editing: inspect.editing } : {}),
          ...(inspect.removing ? { removing: inspect.removing } : {}),
          ...(refusedPost ? { error: refusedPost.error, kept: refusedPost.kept ?? "", ...(refusedPost.editing ? { editing: refusedPost.editing, editingKept: true } : {}) } : {}),
          ...(said ? { said } : {}),
        },
        noun: events.kind === "ok" ? eventsNounOfPage(events.body) : "events",
        history: answer(replies[0], linkHistoryOf),
        events,
        notes: answer(replies[2], linkNotesOf),
      });
    } else {
      const rights = offered[0];
      const held = rights?.status === 200 ? (rights.json as { rights?: unknown } | null)?.rights : undefined;
      inspector = nodeInspection({
        place,
        nodeId: inspect.node,
        asks: inspect.contacts ? [{ ...inspect.contacts, answer: answer(replies[0], sharedContactsOf) }] : [],
        risk: Array.isArray(held) ? { may: held.includes("trace_ownership") } : { unread: true },
        // PV-GRAPH item 5: the row's first two links with no script: the graph's map, and Find connections (this page holds no item's
        // type or name, so neither is played or filled in).
        jumps: { map: graphMapHref(caseId), relationships: `/cases/connections?case=${encodeURIComponent(caseId)}` },
      });
      inspectorLead = { provenance: provenanceHref(caseId, inspect.node) };
    }
  }
  const strictness = drawn.strictness ?? (await strictnessOf(conduit, caseId));
  if (strictness === "ended") return ended(res);
  // Batch 8 (R50 D): the timeline, under the canvas: the whole case's strip and grid, the choices the address makes, said in words.
  const timelineAsk = drawn.timeline ?? NO_TIMELINE;
  const timeline = await readGraphTimeline(conduit, caseId, timelineAsk, drawn.below?.hidden === true);
  if (timeline === "ended") return ended(res);
  const timelineProblem = timeline["problem"] as { text: string; href: string } | undefined;
  const said = req.session.strictnessSaid;
  const banner = said !== undefined && said.caseId === caseId ? said.says : undefined;
  if (banner !== undefined) delete req.session.strictnessSaid;
  // GG3h: the timeline's window, as the address gave it, for the module's lit read.
  const lit = asked === undefined ? undefined : { from: asked.from, to: asked.to, fromWords: dateWords(asked.from), toWords: dateWords(asked.to) };
  // An Ask & Chat answer's items put on the graph (slice GA1e, `ask.ts`'s *Show all on graph*), said once, on this case's page alone; the
  // answer named in the address is the module's to select, and nothing of it is read here.
  const shown = req.session.answerShown;
  const shownSays = req.method === "GET" && shown !== undefined && shown.caseId === caseId ? shown.says : undefined;
  if (shownSays !== undefined) delete req.session.answerShown;
  // PL8c: the side column's four panels (PL8b's frame), each a named slot, filled through `livePanels.ts`'s list alone; the Inspector's
  // slot is GG3d1's, drawn by the template from `inspector`. Named `panelLayout`, never `frame`: `frame` is the page frame's own
  // (`res.locals.frame`: the header's names, the footer's links), and a render key of that name was drawn in its place, so the graph
  // page's header named no service (0.7.5 group 4 FRAME; the design-gap table's row 2).
  const panels = { panelLayout: LIVE_FRAME, slots: slotsOf(PANEL_FILLERS), panelWords: LIVE_PANEL_WORDS };
  const title = `${drawn.error ? `${MATCH_WORDS.errorPrefix} ` : ""}${LIVE_WORDS.title(name)}`;
  const section = strictnessView(strictness);
  // The error's link: the first stop when the form is drawn, else the section itself.
  const errorHref = section["edits"] === true ? "#strictness-strict" : "#match-strictness";
  // REQ-035: a starter question's run, said once, on this case's page alone.
  const started = req.session.starterSaid;
  const startedSays = req.method === "GET" && started !== undefined && started.caseId === caseId ? started.says : undefined;
  if (startedSays !== undefined) delete req.session.starterSaid;
  const spoken = [banner, shownSays, startedSays].filter((part): part is string => part !== undefined).join(" ");
  // Batch 2 (0.7.5): the graph's own pages, each with the case. Neighbourhood risk is offered only to a holder of `trace_ownership`
  // (`GET /v1/me/rights`, as the person; a read that fails offers it to no one): the route refuses anyone else all the same.
  // 0.7.5 group 4 (f): the strip says the highest marking of what the graph draws for this person (ADR-115 decision 2), read as they
  // read it: the working set's members (R69 (b), the stream's own projection), so an item they are not sent moves nothing (rule 3).
  // Past the cap (409), or on a read that fails, what the graph draws is unread, and the strip is never the floor (the owner, 5 December
  // 2026): `markingsUnread`, which `markingInFrame` answers with the person's clearance, else the scheme's highest.
  const members = await ask(conduit, { path: v1("investigations", caseId, "working-set", "members") });
  if (members?.status === 401) return ended(res);
  const markings = members?.status === 200 ? markingsDrawn(members.json) : [];
  const markingsUnread = members?.status !== 200;
  // R201: a graph that holds nothing draws the reader's own top five, read as them from Where to start's route (rule 3: exactly what
  // that read answers, and no count but each row's own), with Put on graph for an Editor or Author (the search add's own level).
  const startHere = await topFive(conduit, caseId, members, async () => {
    if (strictness.kind === "read" && strictness.edits !== undefined) return strictness.edits;
    const listed = await ask(conduit, { path: v1("investigations") });
    if (listed?.status === 401) return "ended";
    return listed?.status === 200 && editsIn(listed.json, caseId) === true;
  });
  if (startHere === "ended") return ended(res);
  // FC2: the Analyse panel, from what the page has read (the rights, the graph's members) and, for a search, one paths call.
  const analysed = await analysePanel({
    caseId,
    query: req.method === "GET" ? (req.query as Record<string, unknown>) : {},
    tab: analyseTab,
    held,
    members: membersRead(members),
    ask: (call) => ask(conduit, call),
    // FC3 (the review's S2): the label is true only for a pair the latest answer's own Try offered this reader: read again here.
    aiNamed: async (source, target) => {
      const read = await ask(conduit, { path: v1("investigations", caseId, "questions") });
      if (read?.status === 401) return "ended";
      if (read?.status !== 200 || !Array.isArray(read.json) || askView(read.json) === undefined) return false;
      const latest = (read.json as unknown[])[(read.json as unknown[]).length - 1];
      return askTries(caseId, latest, graphNames(members)).some((t) => t.source === source && t.target === target);
    },
    // FC1 (R96, C-0154): Add them to the case is offered to an Editor or Author (`add-by-ids`' own level), read from the case list once,
    // only when a found route holds items off the graph; the strictness section's read is used when it made one.
    mayAdd: async () => {
      if (strictness.kind === "read" && strictness.edits !== undefined) return strictness.edits;
      const listed = await ask(conduit, { path: v1("investigations") });
      if (listed?.status === 401) return "ended";
      return listed?.status === 200 && editsIn(listed.json, caseId) === true;
    },
    // The review of FC1 part 3, M1: the shown route's check, for this reader (the session's subject) and case.
    routeKey: (nodeIds, linkIds) => routeCheck(req.app.locals["routeCheckKey"] as Buffer, readerOf(req), caseId, nodeIds, linkIds),
  });
  if (analysed === "ended") return ended(res);
  // FC1: what Add them to the case did, said once, on the Analyse address it was asked from.
  const addSaid = req.session.analyseAdded;
  if (req.method === "GET" && addSaid !== undefined && addSaid.caseId === caseId && addSaid.address === req.originalUrl) {
    analysed.view.added = addSaid.says;
    delete req.session.analyseAdded;
  }
  // Defining a link type is offered to an Editor or Author holding `propose_types`, as its route takes it: their level read once, from
  // the case list, only for a holder of the right.
  // The level is the strictness section's when it read one (the case list, read once); else the list is read here, once.
  const proposes = Array.isArray(held) && held.includes("propose_types");
  let edits = strictness.kind === "read" ? strictness.edits : undefined;
  if (proposes && edits === undefined) {
    const caseList = await ask(conduit, { path: v1("investigations") });
    if (caseList?.status === 401) return ended(res);
    edits = caseList?.status === 200 ? editsIn(caseList.json, caseId) : undefined;
  }
  const mayDefine = proposes && edits === true;
  // With a link open in the inspector (scripts off), the way to define a type for that link: its ends are then chosen on the form.
  const defineForLink = mayDefine && inspect !== null && "link" in inspect ? `${defineHref(caseId)}&link=${encodeURIComponent(inspect.link)}` : undefined;
  // Batch 8 (R50 B): Ask beside the graph, read only when it is open: the case's conversation, and what the person may do with it.
  const askPanel = drawn.askOpen === true ? await askBeside(conduit, caseId, rights, members) : undefined;
  if (askPanel === "ended") return ended(res);
  // The R54 review's M1 and its fixes' review's N1: the graph's gate is the case's level alone, but About this case (the case bar's link,
  // and "Back to this case" below) and four of the tools read routes that need `investigate`: offered only to a holder of it; the bar
  // and the tools say why not to anyone else.
  const investigates = Array.isArray(held) ? held.includes("investigate") : undefined;
  const tools = graphTools(caseId, { mayTrace: Array.isArray(held) && held.includes("trace_ownership"), mayDefine, investigates });
  const toolsSay = investigates === true ? undefined : investigates === false ? LIVE_WORDS.toolsNeedRight : LIVE_WORDS.toolsUnread;
  // N2: the module is told whether the reader holds the right, which the expansion's routes need (absent when it could not be read).
  // FE5 (R97): what was chosen on the case's search for How are these connected?, 2 to 25 ids, for the module to select those it holds.
  const choose = graphChoice(req.query as Record<string, unknown>);
  const pageData = JSON.stringify({ page: "live-graph", case: caseId, words: LIVE_MODULE_WORDS, ...(choose ? { choose } : {}), ...(analysed.lit ? { analyseLit: analysed.lit } : {}), ...(lit ? { window: lit } : {}), ...(timeline["pageData"] as object), ...(investigates === undefined ? {} : { investigates }) }).replace(/</g, "\\u003c");
  const below = { hidden: drawn.below?.hidden === true, ...belowHrefs(caseId, drawn.below?.query) };
  // Batch 7 (R68): the Graph | Map switch; (R32, R62) an item open in the inspector offers to play it on the graph's map. The page does
  // not read the item's type here: the map says when it is not one of the graph's vehicles or people.
  const playOnMap = inspect !== null && "node" in inspect ? { text: GRAPH_MAP_WORDS.playOnMap, href: playOnGraphMapHref(caseId, inspect.node) } : undefined;
  // A timeline choice the page could not take is the page's one problem when nothing else is (REQ-008): a 400, its field linked.
  const problemOf = drawn.error === undefined && timelineProblem !== undefined ? timelineProblem : undefined;
  const view = { kind: "live", markings, markingsUnread, below, timeline, ask: askPanel, error: drawn.error, errorHref, ...(problemOf ? { error: problemOf.text, errorHref: problemOf.href, errorTitle: timelineProblemTitle } : {}), heading: LIVE_WORDS.title(name), playOnMap, name, toCase: investigates === true ? toCase : undefined, caseId, history: historyHref(caseId), action: graphHref(caseId), banner: spoken === "" ? undefined : spoken, strictness: section, tools, toolsSay, defineForLink, drawHref: `/cases/boards?case=${encodeURIComponent(caseId)}`, mapHref: graphMapHref(caseId) };
  const status = drawn.status ?? refusedPost?.status ?? (problemOf ? 400 : 200);
  // Opening a case opens its graph (R54): the graph drawn for the person is the case they last opened, for the list's mark and Home's
  // Continue, as the case's own page has been since slice C3.
  if (req.method === "GET" && status === 200) req.session.lastCaseId = caseId;
  res.status(status).render("live-graph", context(title, view, { caseBar: { askHref: `${graphHref(caseId)}&ask=open`, investigates, moreTools: tools.map((t) => ({ text: t.text, href: t.href })) }, pageData, draws: true, overCap: OVER_CAP_WORDS, inspector, inspectorLead, inspectorWords: INSPECTOR_WORDS, marksAfterLoad: true, caseHeading: true, analyse: analysed.view, startHere, exploreWords: EXPLORE_WORDS, whereToStart: `/cases/explore?case=${encodeURIComponent(caseId)}#starters`, ...panels }));
}

async function liveGraphGet(req: Request, res: Response): Promise<void> {
  const query = req.query;
  const caseId = query["case"];
  if (!plain(caseId)) return notFound(res);
  // GG3h: a window from the timeline, as two plain dates, both or neither, each once (GG3h question 2 (a)); anything else is the one 404,
  // and nothing is opened.
  // Batch 8 (R50 D): a wrong date is no longer the 404: typed on the page, it is said at its field. A malformed address still is.
  const timelineAsk = timelineAskOf(query);
  if (timelineAsk === "refused") return notFound(res);
  const asked = timelineAsk.window;
  const inspect = inspectOf(query);
  if (inspect === "refused") return notFound(res);
  // Batch 8 (R50 E): the sections under the graph hidden, `&below=hidden`, once; anything else asked of them is the one 404.
  const belowAsked = query["below"];
  if (belowAsked !== undefined && belowAsked !== "hidden") return notFound(res);
  // Batch 8 (R50 B): Ask beside the graph, `&ask=open`, once; anything else asked of it is the one 404.
  const askAsked = query["ask"];
  if (askAsked !== undefined && askAsked !== "open") return notFound(res);
  const below = { hidden: belowAsked === "hidden", query: new URLSearchParams(req.url.slice(req.url.indexOf("?") + 1)) };
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId, 503);
  return drawPage(req, res, conduit, caseId, { ...(asked === null ? {} : { window: { from: asked.from, to: asked.to } }), inspect, below, timeline: timelineAsk, askOpen: askAsked === "open" });
}

function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

const NOTE_ACTIONS = ["add-note", "change-note", "remove-note"] as const;

/**
 * GG3d2: a link's note added, changed or removed, posted to the live page's own address for that link (`&link=<id>` and nothing else),
 * then a `303` to it, so a reload sends nothing again. The anti-forgery check (`csrf.ts`) runs before this handler; of the form, only the
 * note's text goes on (`LinkNoteBody` takes `body` alone), so the token never reaches the Conduit. One write is one call. What it answers:
 *  - a post that names no write of this page, or the wrong address for one: the 404 page, and nothing is sent;
 *  - the route's 422 `invalid_note`: the page again (a 422) with the route's sentence above the box and the text kept;
 *  - its 403 `note_not_yours`: the page again (a 403) with "Only the person who wrote a note can change or remove it.";
 *  - a write's 403 for the level or the right, a link or a note not there: the 404 page, as for a path nothing serves;
 *  - a 401: sign in again; the Conduit failing or not answering: could not be read (a 502).
 */
async function notesPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const linkId = req.query["link"];
  const action = field(req.body, "action");
  if (!plain(caseId) || !plain(linkId) || Object.keys(req.query).some((key) => key !== "case" && key !== "link")) return notFound(res);
  if (!NOTE_ACTIONS.includes(action as (typeof NOTE_ACTIONS)[number])) return notFound(res);
  const noteId = field(req.body, "note");
  if (action !== "add-note" && !plain(noteId)) return notFound(res);
  const text = field(req.body, "body") ?? "";
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId);
  const notes = v1("investigations", caseId, "links", linkId, "notes");
  // Each write's call is built here: of the form, only the note's text goes on.
  const call: Call =
    action === "add-note"
      ? { method: "POST", path: notes, json: { body: text } }
      : action === "change-note"
        ? { method: "PUT", path: `${notes}/${encodeURIComponent(noteId as string)}`, json: { body: text } }
        : { method: "DELETE", path: `${notes}/${encodeURIComponent(noteId as string)}` };
  const reply = await ask(conduit, call);
  if (reply === undefined) return unreadable(res, caseId);
  if (reply.status === 401) return ended(res);
  const done = action === "add-note" ? reply.status === 201 : action === "change-note" ? reply.status === 200 : reply.status === 204;
  if (done) {
    req.session.inspectorSaid = { link: `${caseId}\n${linkId}`, words: action === "add-note" ? NOTE_WORDS.added : action === "change-note" ? NOTE_WORDS.changed : NOTE_WORDS.removed };
    res.redirect(303, `${graphHref(caseId)}&link=${encodeURIComponent(linkId)}`);
    return;
  }
  const refusal = noteRefusalOf(reply.status, reply.json);
  // A write's 403 for the level or the right, and a link or a note not there: told what they are told of a path nothing serves.
  if (refusal.kind === "not-found" || refusal.kind === "refused") return notFound(res);
  if (refusal.kind === "failed") return unreadable(res, caseId);
  const again: Refused = { status: reply.status, error: refusal.says, kept: action === "remove-note" ? "" : text, ...(action === "change-note" ? { editing: noteId as string } : {}) };
  // The remove's refusal (another's note) is said on the page itself, with no form to keep.
  return drawPage(req, res, conduit, caseId, { inspect: { link: linkId, events: 0 }, refusedPost: again });
}

/** The strictness form: `strictness` one of the three stops (or none chosen), and the anti-forgery token; `undefined` for anything else. */
function formOf(body: unknown): { stop: ReturnType<typeof stopNamed> | null } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const posted = body as Record<string, unknown>;
  if (Object.keys(posted).some((k) => k !== "_csrf" && k !== "strictness")) return undefined;
  if (posted["strictness"] === undefined) return { stop: null };
  const stop = stopNamed(posted["strictness"]);
  return stop === undefined ? undefined : { stop };
}

async function strictnessPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return notFound(res);
  const form = formOf(req.body);
  if (form === undefined) return notFound(res);
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId, 503);
  if (form.stop === null || form.stop === undefined) return drawPage(req, res, conduit, caseId, { status: 422, error: MATCH_WORDS.choose });
  const stop = form.stop;
  // The setting first: the stop already set sends nothing (the brief's question 2 (a)).
  const now = await strictnessOf(conduit, caseId);
  if (now === "ended") return ended(res);
  if (now.kind !== "read") return drawPage(req, res, conduit, caseId, { status: now.kind === "noRight" ? 403 : 502, error: now.kind === "noRight" ? MATCH_WORDS.noRight : MATCH_WORDS.failed, strictness: now });
  if (stopAt(now.value)?.stop === stop.stop) {
    req.session.strictnessSaid = { caseId, says: MATCH_WORDS.already(stop.label) };
    return void res.redirect(303, graphHref(caseId));
  }
  const reply = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "resolution", "threshold"), json: { threshold: stop.threshold } });
  if (reply?.status === 401) return ended(res);
  if (reply?.status === 404) return notFound(res);
  const figures = reply?.status === 200 ? outcomeOf(reply.json) : undefined;
  if (figures !== undefined) {
    req.session.strictnessSaid = { caseId, says: MATCH_WORDS.changed({ label: stop.label, ...figures }) };
    return void res.redirect(303, graphHref(caseId));
  }
  // A 403 for the right is a reader the setting is not shown to; for the level, a Viewer's change, said in words. Nothing was changed.
  if (reply?.status === 403) return drawPage(req, res, conduit, caseId, { status: 403, error: rightRefused(reply) ? MATCH_WORDS.noRight : MATCH_WORDS.editorNeeded });
  return drawPage(req, res, conduit, caseId, { status: 502, error: MATCH_WORDS.failed });
}

/** One POST, two forms: a post to a link's address is a note's (GG3d2), any other the strictness form's (GG4i3). */
declare module "express-session" {
  interface SessionData {
    /** REQ-035: what a starter question's run did, said once by the graph page of the case it was run in. */
    starterSaid?: { caseId: string; says: string };
    /** FC1 (R96): what Analyse's Add them to the case did, said once on the Analyse address it was asked from. */
    analyseAdded?: { caseId: string; address: string; says: string };
  }
}

/**
 * REQ-035 (batch 2; the owner's R24): a starter question's answer put on the graph, posted by Explore's form (`starter` and the
 * anti-forgery token): one `POST …/explore/starter-questions/{id}/run`, with no body, as the person, then a `303` to the graph page,
 * which says once what was put on it or why nothing was. The route is the gate (an Editor, `investigate`); the page decides nothing.
 */
async function starterPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const body = req.body as Record<string, unknown>;
  const starter = body["starter"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1 || !plain(starter) || Object.keys(body).some((k) => k !== "_csrf" && k !== "starter")) return notFound(res);
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId, 503);
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "explore", "starter-questions", starter, "run") });
  if (reply?.status === 401) return ended(res);
  const json = (typeof reply?.json === "object" && reply.json !== null ? reply.json : {}) as Record<string, unknown>;
  const count = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);
  let says: string;
  if (reply?.status === 200 && count(json["added_nodes"]) !== undefined && count(json["added_links"]) !== undefined) says = LIVE_WORDS.starterPut(count(json["added_nodes"]) as number, count(json["added_links"]) as number);
  else if (reply?.status === 409 && json["error"] === "too_many_matches" && count(json["at_least"]) !== undefined) says = LIVE_WORDS.starterTooMany(count(json["at_least"]) as number);
  else if (reply?.status === 409 && json["error"] === "limit_exceeded") says = LIVE_WORDS.starterCap;
  else if (reply?.status === 404 && json["error"] === "not_offered") says = LIVE_WORDS.starterGone;
  else if (reply?.status === 404) return notFound(res);
  else if (reply?.status === 403) says = LIVE_WORDS.starterEditor;
  else says = LIVE_WORDS.starterFailed;
  req.session.starterSaid = { caseId, says };
  res.redirect(303, graphHref(caseId));
}

/**
 * FC1 (the owner's R96; the conductor's ruling C-0154; the prototype's "Add them to the case" under a found path): a plain post from the
 * Analyse panel of exactly `_csrf`, `add_path`, `source`, `target` and `steps`, the search the panel's address already holds, never an
 * item's id. The page asks `POST …/paths` again as the person, with the same body the panel asked, and sends that route's items and
 * links to `POST …/working-set/add-by-ids` (an Editor, `investigate`; the route reads each id for the reader and counts, never names,
 * what it could not add: rule 3). Then a `303` to the same Analyse address, where what was done is said once. A refusal is said as what it
 * is (the level, the right, the cap in its own words, a failure), never as an add. A post that is not this form's is the 404 page and
 * nothing is asked.
 */
async function addPathPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const body = req.body as Record<string, unknown>;
  const keys = Object.keys(body).sort();
  const { source, target, steps, route: shown } = body;
  const stepsOk = typeof steps === "string" && (ANALYSE_WORDS.stepChoices as readonly number[]).map(String).includes(steps);
  const checkOk = typeof shown === "string" && /^[A-Za-z0-9_-]{43}$/.test(shown);
  if (!plain(caseId) || Object.keys(req.query).length !== 1 || keys.join(",") !== "_csrf,add_path,route,source,steps,target" || body["add_path"] !== "1" || !plain(source) || !plain(target) || source === target || !stepsOk || !checkOk) return notFound(res);
  const address = `${graphHref(caseId)}&analyse=connected&source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}&steps=${steps}`;
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId, 503);
  const words = ANALYSE_WORDS;
  const say = (says: string): void => {
    req.session.analyseAdded = { caseId, address, says };
    res.redirect(303, `${address}#analyse`);
  };
  // The review's S3: both ends on the case's graph as this reader reads it, as the panel offers them; any other is not its form.
  const members = await ask(conduit, { path: v1("investigations", caseId, "working-set", "members") });
  if (members?.status === 401) return ended(res);
  if (members?.status !== 200) return say(words.addFailed);
  const onGraph = new Set((Array.isArray((members.json as { nodes?: unknown } | null)?.nodes) ? ((members.json as { nodes: unknown[] }).nodes) : []).map((n) => (n as { id?: unknown } | null)?.id));
  if (!onGraph.has(source) || !onGraph.has(target)) return notFound(res);
  const found = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "paths"), json: { source, target, max_hops: Number(steps), k: 1 } });
  if (found?.status === 401) return ended(res);
  if (found?.status === 404) return notFound(res);
  if (found?.status === 403) return say(words.addNeedsRight);
  const route = found?.status === 200 && Array.isArray(found.json) ? (found.json[0] as Record<string, unknown> | undefined) : undefined;
  if (found?.status !== 200 || !Array.isArray(found.json)) return say(words.addFailed);
  if (route === undefined) return say(words.addNoRoute);
  const ids = (key: string): string[] => (Array.isArray(route[key]) ? (route[key] as unknown[]) : []).map((x) => (x as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === "string");
  // The review's M1: the route found now must be the one shown (its check, for this reader and case), or nothing is added.
  const now = routeCheck(req.app.locals["routeCheckKey"] as Buffer, readerOf(req), caseId, ids("nodes"), ids("edges"));
  if (!timingSafeEqual(Buffer.from(now), Buffer.from(shown as string))) return say(words.addChanged);
  const added = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "working-set", "add-by-ids"), json: { node_ids: ids("nodes"), link_ids: ids("edges") } });
  if (added?.status === 401) return ended(res);
  if (added?.status === 404) return notFound(res);
  if (added?.status === 403) {
    const wanting = (added.json as { detail?: { error?: unknown } } | undefined)?.detail?.error === "right_required";
    return say(wanting ? words.addNeedsRight : words.addNeedsEditor);
  }
  const json = (typeof added?.json === "object" && added.json !== null ? added.json : {}) as Record<string, unknown>;
  const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
  if (added?.status === 409 && json["error"] === "limit_exceeded" && count(json["cap"]) && count(json["would_be"])) {
    return say(`${capSentence({ cap: json["cap"], would_be: json["would_be"], ...(typeof json["cap_kind"] === "string" ? { cap_kind: json["cap_kind"] } : {}) })} ${words.nothingAdded}`);
  }
  const delta = (json["outcome"] as { delta?: { nodes?: unknown } } | undefined)?.delta;
  if (added?.status !== 200 || !count(json["not_shown"]) || !Array.isArray(delta?.nodes)) return say(words.addFailed);
  const notShown = json["not_shown"] as number;
  return say(`${words.added((delta.nodes as unknown[]).length)}${notShown > 0 ? words.notShown(notShown) : ""}`);
}

/** The reader a check is bound to: the session's own subject (the identity provider's), never a field of the request. */
function readerOf(req: Request): string {
  const subject = (req.session as { auth?: { subject?: unknown } }).auth?.subject;
  return typeof subject === "string" ? subject : "";
}

/** The empty graph's top five (R201): the rows, each item's id for its form, and whether the reader may put one on the graph. */
interface StartHere {
  rows: { text: string; node: string; name: string }[];
  mayPut: boolean;
  /** Where each Put on graph posts: the graph page's own address. */
  action: string;
  full: string;
}

/**
 * R201: when the reader's own read of the graph's members holds nothing, their top five from `GET …/explore/most-connected` (five, from
 * the first), as Where to start's own route answers them to this reader: each row in its words. `null` when the graph holds anything,
 * when the members could not be read, or when the ranking could not be read or holds nothing (the sentence alone is then drawn).
 */
async function topFive(conduit: Conduit, caseId: string, members: Reply | undefined, mayPut: () => Promise<boolean | "ended">): Promise<StartHere | null | "ended"> {
  const held = members?.status === 200 ? (members.json as { nodes?: unknown; edges?: unknown } | null) : null;
  const empty = held !== null && Array.isArray(held.nodes) && held.nodes.length === 0 && Array.isArray(held.edges) && held.edges.length === 0;
  if (!empty) return null;
  const read = await ask(conduit, { path: `${v1("investigations", caseId, "explore", "most-connected")}?limit=5&offset=0` });
  if (read?.status === 401) return "ended";
  const ranking = read?.status === 200 ? rankedNodesOf(read.json, 0) : undefined;
  if (ranking === undefined || ranking.rows.length === 0) return null;
  const may = await mayPut();
  if (may === "ended") return "ended";
  const where = `/cases/explore?case=${encodeURIComponent(caseId)}`;
  return {
    // The read asks for five (`limit=5`), so the rows are its answer as given (the review of 246b75b2a, S5).
    rows: ranking.rows.map((row) => ({ text: row.text, node: row.node.id, name: row.node.label })),
    mayPut: may,
    action: graphHref(caseId),
    full: `${where}#top`,
  };
}

/**
 * R201: *Put on graph* from the empty graph's top five, posted with exactly `_csrf` and `node`: the search page's own add
 * (`graphSeed.ts`'s `seedPost`, called, so the two cannot drift): one `POST …/working-set/add-by-ids` of exactly that node, as the person,
 * its refusals the search add's own; then a `303` to the graph, which says once what it did. Any other post is that add's 404.
 */
async function nodePost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return notFound(res);
  await seedPost(req, res, caseId, {
    back: graphHref(caseId),
    backText: EXPLORE_WORDS.backToGraph,
    remember: (_node, added) => {
      req.session.starterSaid = { caseId, says: added ? EXPLORE_WORDS.putSaid : EXPLORE_WORDS.putNotSaid };
    },
  });
}

async function liveGraphPost(req: Request, res: Response): Promise<void> {
  if (req.query["link"] !== undefined) return notesPost(req, res);
  if (typeof req.body === "object" && req.body !== null && "node" in (req.body as Record<string, unknown>)) return nodePost(req, res);
  if (typeof req.body === "object" && req.body !== null && "add_path" in (req.body as Record<string, unknown>)) return addPathPost(req, res);
  if (typeof req.body === "object" && req.body !== null && "starter" in (req.body as Record<string, unknown>)) return starterPost(req, res);
  return strictnessPost(req, res);
}

export const liveGraphPage: PageModule = {
  id: "working-set",
  path: "/cases/graph",
  // GG3d2: the inspector's note forms, and GG4i3: the Match strictness form, post to the page's own path.
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await liveGraphPost(req, res);
    else await liveGraphGet(req, res);
  },
};
