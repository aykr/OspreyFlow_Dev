/**
 * The case's live working set, a page of the GOV.UK tree (slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; FUNCTIONS row `working-set`;
 * scenario GW):
 *
 *   GET /cases/graph?case=<id>
 *       the case (`GET /v1/investigations/{id}`, its own gate) and its saved views (`GET /v1/investigations/{id}/views`), read once each per
 *       render, as the person: the case's name, a sentence that the live graph needs scripts, and each saved view as a link to its own page,
 *       and *History and restore*, a link to the case's history page (slice GR1e2, `caseHistory.ts`), drawn here so it is there with scripts off.
 *       With scripts on, the graph module (`modules/graph/live-graph.page.ts`) opens the case's stream through the page service's own proxy
 *       (`stream.ts`), applies the snapshot and the deltas to the shared store and draws it.
 *
 * The Conduit authorises every call (rules 3 and 4): this page checks no level of its own and filters nothing. What it answers:
 *  - the case's gate refusing (a 404 or a 403: a case the reader holds no level on, another unit's, none at all), and a `case` that is
 *    missing, empty, repeated, a dot segment or holds a slash: the 404 page of a path nothing serves; nothing more is asked, and no module
 *    is loaded, so the stream is never opened for a case the reader may not open;
 *  - a 401: the Studio's words, to sign in again;
 *  - the Conduit failing, not answering, or answering what the page cannot read: could not be read (a 502).
 * GET, and POST for the inspector's note forms (slice GG3d2, `liveGraphPost` below); the GOV.UK tree's alone. Its id is the `working-set` row's, whose route stays empty until I8.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { historyHref } from "./views/caseHistoryWords.js";
import { caseHref } from "./views/casesWords.js";
import { LIVE_MODULE_WORDS, LIVE_WORDS, caseNameOf, viewLinksOf } from "./views/liveGraphWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { OVER_CAP_WORDS } from "./views/viewOverCapWords.js";
import { dateWords, windowOf } from "./views/timelineWords.js";
import { refusalWords } from "./views/studioWords.js";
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

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** PL8b's frame on this page (GG3d1 question 2 (a)): the side column holds the inspector alone, until the other panels' parts. */
const INSPECTOR_FRAME = { side: { name: "side panels", panels: [{ id: "inspector", title: "Inspector" }] } };

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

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
  return { title, page: "live-graph", words: LIVE_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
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

async function liveGraphGet(req: Request, res: Response, refusedPost?: Refused, askedQuery?: Request["query"]): Promise<void> {
  const query = askedQuery ?? req.query;
  const caseId = query["case"];
  if (!plain(caseId)) return notFound(res);
  // GG3h: a window from the timeline, as two plain dates, both or neither, each once (GG3h question 2 (a)); anything else is the one 404,
  // and nothing is opened.
  const asked = Array.isArray(query["from"]) || Array.isArray(query["to"]) ? { refused: "" } : windowOf(query["from"], query["to"]);
  if (asked !== null && "refused" in asked) return notFound(res);
  const inspect = inspectOf(query);
  if (inspect === "refused") return notFound(res);
  const toCase = caseHref(caseId);
  const unreadable = (status = 502): void => void res.status(status).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "unreadable", toCase }));
  const ended = (): void => void res.status(401).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: live graph: the person's access could not be prepared (502)");
    return unreadable();
  }
  const found = await ask(conduit, v1("investigations", caseId));
  if (found === undefined) return unreadable();
  if (found.status === 401) return ended();
  if (refused(found)) return notFound(res);
  const name = found.status === 200 ? caseNameOf(caseId, found.json) : undefined;
  if (name === undefined) return unreadable();
  const listed = await ask(conduit, v1("investigations", caseId, "views"));
  if (listed === undefined) return unreadable();
  if (listed.status === 401) return ended();
  const views = listed.status === 200 ? viewLinksOf(caseId, listed.json) : undefined;
  if (views === undefined) return unreadable();
  // GG3d1: the inspector's id reads, as the person, each once, nothing kept between renders or readers (rule 4). A 403 (no
  // `INVESTIGATE`) is the case's own 404 page, as every refusal of the case is; a link the reader may not see, or one not in the case's
  // graph, is said in its parts ("This link is not in the case's graph."), never drawn as empty.
  let inspector: InspectorView | undefined;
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
    const [replies, offered] = await Promise.all([Promise.all(paths.map((path) => ask(conduit, path))), Promise.all(offer.map((path) => ask(conduit, path)))]);
    if (replies.some((reply) => reply === undefined)) return unreadable();
    if (replies.some((reply) => reply?.status === 401)) return ended();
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
      });
    }
  }
  const lit = asked === null ? undefined : { from: asked.from, to: asked.to, fromWords: dateWords(asked.from), toWords: dateWords(asked.to) };
  const pageData = JSON.stringify({ page: "live-graph", case: caseId, words: LIVE_MODULE_WORDS, ...(lit ? { window: lit } : {}) }).replace(/</g, "\\u003c");
  res.status(refusedPost?.status ?? 200).render("live-graph", context(LIVE_WORDS.title(name), { kind: "live", name, views, toCase, caseId, history: historyHref(caseId) }, { pageData, draws: true, overCap: OVER_CAP_WORDS, inspector, inspectorWords: INSPECTOR_WORDS, frame: INSPECTOR_FRAME }));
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
async function liveGraphPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const linkId = req.query["link"];
  const action = field(req.body, "action");
  if (!plain(caseId) || !plain(linkId) || Object.keys(req.query).some((key) => key !== "case" && key !== "link")) return notFound(res);
  if (!NOTE_ACTIONS.includes(action as (typeof NOTE_ACTIONS)[number])) return notFound(res);
  const noteId = field(req.body, "note");
  if (action !== "add-note" && !plain(noteId)) return notFound(res);
  const text = field(req.body, "body") ?? "";
  const toCase = caseHref(caseId);
  const unreadable = (): void => void res.status(502).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "unreadable", toCase }));
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable();
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return unreadable();
  }
  const notes = v1("investigations", caseId, "links", linkId, "notes");
  // Each write's call is built here: of the form, only the note's text goes on.
  const call: Call =
    action === "add-note"
      ? { method: "POST", path: notes, json: { body: text } }
      : action === "change-note"
        ? { method: "PUT", path: `${notes}/${encodeURIComponent(noteId as string)}`, json: { body: text } }
        : { method: "DELETE", path: `${notes}/${encodeURIComponent(noteId as string)}` };
  let reply: Reply;
  try {
    reply = await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return unreadable();
    throw error;
  }
  if (reply.status === 401) {
    res.status(401).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
    return;
  }
  const done = action === "add-note" ? reply.status === 201 : action === "change-note" ? reply.status === 200 : reply.status === 204;
  if (done) {
    req.session.inspectorSaid = { link: `${caseId}\n${linkId}`, words: action === "add-note" ? NOTE_WORDS.added : action === "change-note" ? NOTE_WORDS.changed : NOTE_WORDS.removed };
    res.redirect(303, `/cases/graph?case=${encodeURIComponent(caseId)}&link=${encodeURIComponent(linkId)}`);
    return;
  }
  const refusal = noteRefusalOf(reply.status, reply.json);
  // A write's 403 for the level or the right, and a link or a note not there: told what they are told of a path nothing serves.
  if (refusal.kind === "not-found" || refusal.kind === "refused") return notFound(res);
  if (refusal.kind === "failed") return unreadable();
  const again: Refused = { status: reply.status, error: refusal.says, kept: action === "remove-note" ? "" : text, ...(action === "change-note" ? { editing: noteId as string } : {}) };
  // The remove's refusal (another's note) is said on the page itself, with no form to keep.
  await liveGraphGet(req, res, again, { case: caseId, link: linkId });
}

export const liveGraphPage: PageModule = {
  id: "working-set",
  path: "/cases/graph",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await liveGraphPost(req, res);
    else await liveGraphGet(req, res);
  },
};
