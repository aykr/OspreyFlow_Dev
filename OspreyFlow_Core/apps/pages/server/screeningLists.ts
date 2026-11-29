/**
 * The Studio's screening lists, as a page of the GOV.UK tree (slice IS5c1; ADR-140 Amendments 9 and 13; `spec/09_INGEST_STUDIO.md`'s
 * deployment-wide lists; FUNCTIONS row `studio-screening-lists`; scenario SL). The route, and what it draws:
 *
 *   GET  /studio/screening-lists?case=<case>    the deployment's lists as this dataset sees them, and whether it reads each
 *   POST /studio/screening-lists                `case`, `list` and `action` (subscribe or unsubscribe): the `PUT` or the `DELETE`
 *   GET  …&import=1, …&schedule=<id>, …&own=1  and the actions import, refresh, schedule, schedule-off and own-import: managing the
 *                                                lists (slice IS5c2, `screeningManage.ts`)
 *
 * In the Studio's frame, with Sources as the open place (it is a part of Sources, linked from its page). Every read and write is made
 * as the person (`conduit.ts`) and the Conduit authorises each (rules 3 and 4). The table is drawn from the dataset's subscriptions
 * (`GET /v1/datasets/{d}/screening-subscriptions`: the right to add ingest files, the dataset's gate, the Source author role), which
 * never carry a list's file or its failure's words. The Manage column, and a failed import's own words, are drawn only when the
 * deployment read (`GET /v1/studio/screening-lists`, the right to load screening lists) answered this person 200: the read decides,
 * never a guess at the right. A refusal of the subscriptions is one sentence (`refusalWords`), with no list named and no count. A
 * subscription is changed by a form posted whatever the page guesses, with the anti-forgery token; its outcome is React's sentence in a
 * banner held in the session for the page's next view, never in the address. An unknown list is the route's own words, alike for one
 * posted by hand; a composite's refusal is its words, with no button after it.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { SCREENING_WORDS, lastImport, readManaged, readSubscriptions, templateLabel } from "./views/screeningListsWords.js";
import { MANAGE_WORDS } from "./views/screeningManageWords.js";
import { manageGet, managePost } from "./screeningManage.js";
import { refusalWords, whyNot } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** A subscription just changed: the page says so once, at its next view of that dataset (slice IS5c1). */
    screeningChanged?: { datasetId: string; words: string; problem?: true };
  }
}

const PATH = "/studio/screening-lists";
const MAX_ID_CHARS = 200;
/** The route's rights: `add_ingest_files`, and the Source author role, which is the right to edit pipelines. */
const CHANGE_NEEDS = ["add_ingest_files", "edit_pipelines"] as const;

interface Row {
  id: string;
  name: string;
  cells: string[];
  subscribed: boolean;
}

interface View {
  kind: "none" | "refused" | "unreadable" | "stopped" | "lists";
  problem: string | null;
  banner: string | null;
  note: string | null;
  rows: Row[];
  manage: boolean;
  why: string | null;
  sourcesHref: string;
  /** Import a list (for whoever's deployment read answered 200) and a dataset's own rows (slice IS5c2). */
  importHref: string;
  ownHref: string;
  scheduleHref: string;
}

const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;
const pageHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/screening-lists", context(req, frame, { title: SCREENING_WORDS.title, lv: view, lw: SCREENING_WORDS, mw: MANAGE_WORDS }));
}

function bare(frame: Frame, kind: View["kind"], problem: string | null): View {
  const caseId = frame.caseId ?? "";
  return {
    kind,
    problem,
    banner: null,
    note: null,
    rows: [],
    manage: false,
    why: null,
    sourcesHref: `/studio/sources?case=${encodeURIComponent(caseId)}`,
    importHref: `${PATH}?${new URLSearchParams({ case: caseId, import: "1" }).toString()}`,
    ownHref: `${PATH}?${new URLSearchParams({ case: caseId, own: "1" }).toString()}`,
    scheduleHref: `${PATH}?${new URLSearchParams({ case: caseId }).toString()}&schedule=`,
  };
}

/** Reads the subscriptions and the deployment's lists (side by side) and draws the table; `over` is a problem said above it. */
async function show(req: Request, res: Response, frame: Frame, over: { problem?: string; status?: number } = {}): Promise<void> {
  if (frame.caseId === null || frame.datasetId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none", null));
    return;
  }
  const [subsReply, managedReply] = await Promise.all([
    ask(frame.conduit, { path: v1("datasets", frame.datasetId, "screening-subscriptions") }),
    ask(frame.conduit, { path: "/v1/studio/screening-lists" }),
  ]);
  if (subsReply?.status === 401 || subsReply?.status === 403 || subsReply?.status === 404) {
    render(req, res, frame, bare(frame, "refused", refusalWords(subsReply.status, undefined, SCREENING_WORDS.refusedWhat)), subsReply.status);
    return;
  }
  const subs = subsReply?.status === 200 ? readSubscriptions(subsReply.json) : undefined;
  if (subs === undefined) {
    render(req, res, frame, bare(frame, "unreadable", SCREENING_WORDS.unreadable), 502);
    return;
  }
  // The deployment read decides the Manage column: answered 200 and whole, or not drawn. A refusal is no news; a failure is said.
  const managed = managedReply?.status === 200 ? readManaged(managedReply.json) : undefined;
  const refusedManaged = managedReply?.status === 401 || managedReply?.status === 403;
  const held = req.session.screeningChanged;
  if (held !== undefined) delete req.session.screeningChanged;
  const subscribed = new Set(subs.subscribed);
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "lists", over.problem ?? (held !== undefined && held.problem === true && held.datasetId === frame.datasetId ? held.words : null)),
      banner: held !== undefined && held.problem !== true && held.datasetId === frame.datasetId ? held.words : null,
      note: managed === undefined && !refusedManaged ? SCREENING_WORDS.managedUnreadable : null,
      manage: managed !== undefined,
      rows: subs.lists.map((l) => {
        const failure = managed?.find((m) => m.id === l.id)?.failure ?? null;
        return {
          id: l.id,
          name: l.name,
          cells: [templateLabel(l.template), l.version ? String(l.version) : SCREENING_WORDS.noVersion, String(l.entries), lastImport(l, failure), l.schedule_words ?? SCREENING_WORDS.byHand],
          subscribed: subscribed.has(l.id),
        };
      }),
      why: whyNot(frame.rights, CHANGE_NEEDS),
    },
    over.status ?? 200,
  );
}

function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

async function screeningGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, { path: PATH, place: "sources", caseId: one(req.query["case"]) });
  if (frame === "sent") return;
  if (frame.caseId !== null && frame.datasetId !== null && frame.conduit !== undefined) {
    const query: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(req.query)) if (typeof value === "string") query[key] = value;
    if (await manageGet(req, res, frame, query, (over) => show(req, res, frame, over))) return;
  }
  await show(req, res, frame);
}

async function screeningPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "sources", caseId: fields["case"] });
  if (frame === "sent") return;
  if (frame.caseId === null || frame.datasetId === null || frame.conduit === undefined) {
    await show(req, res, frame);
    return;
  }
  // Managing the lists (slice IS5c2): posted whatever the page guesses, and said.
  if (await managePost(req, res, frame, fields, (over) => show(req, res, frame, over))) return;
  const action = fields["action"];
  const listId = plainId(fields["list"]);
  if (action !== "subscribe" && action !== "unsubscribe") {
    await show(req, res, frame, { problem: refusalWords(400, { detail: "That was not understood: nothing was changed." }, SCREENING_WORDS.changeWhat), status: 400 });
    return;
  }
  if (listId === null) {
    // An id the page cannot use is a list that is not there: the route's words for one, and nothing asked.
    await show(req, res, frame, { problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  const reply = await ask(frame.conduit, { method: action === "subscribe" ? "PUT" : "DELETE", path: v1("datasets", frame.datasetId, "screening-subscriptions", listId) });
  const now = reply?.status === 200 ? readSubscriptions(reply.json) : undefined;
  if (now !== undefined && !now.lists.some((l) => l.id === listId)) {
    // The DELETE checks no list and answers 200 whatever the id; the answer names every list, so one it does not name is not there.
    await show(req, res, frame, { problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  if (now !== undefined) {
    const name = now.lists.find((l) => l.id === listId)?.name ?? listId;
    req.session.screeningChanged = { datasetId: frame.datasetId, words: action === "subscribe" ? SCREENING_WORDS.nowReads(name) : SCREENING_WORDS.noLongerReads(name) };
    res.redirect(303, pageHref(frame.caseId));
    return;
  }
  const said = reply?.json as { error?: unknown; detail?: unknown } | undefined;
  const coded = typeof said?.detail === "object" && said.detail !== null && !Array.isArray(said.detail) ? (said.detail as { error?: unknown; detail?: unknown }) : null;
  if (reply?.status === 404 && coded?.error === "not_found") {
    // An unknown list: the route's own words, the same for a list posted by hand; never the id.
    await show(req, res, frame, { problem: SCREENING_WORDS.noSuchList, status: 404 });
    return;
  }
  if (reply?.status === 401 || reply?.status === 403 || reply?.status === 404) {
    // The right, the dataset's gate or the role: one sentence, and nothing of the lists.
    render(req, res, frame, bare(frame, "refused", refusalWords(reply.status, undefined, SCREENING_WORDS.changeWhat)), reply.status);
    return;
  }
  if (reply?.status === 409 && (said?.error === "composite_read_only" || said?.error === "drawn_not_loaded")) {
    // A composite or a drawn dataset: its words, and no button after them.
    render(req, res, frame, bare(frame, "stopped", typeof said.detail === "string" ? said.detail : refusalWords(409, reply.json, SCREENING_WORDS.changeWhat)), 409);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const words = typeof coded?.detail === "string" ? coded.detail : refusalWords(reply.status, reply.json, SCREENING_WORDS.changeWhat);
    await show(req, res, frame, { problem: words, status: reply.status });
    return;
  }
  await show(req, res, frame, { problem: refusalWords(502, undefined, SCREENING_WORDS.changeWhat), status: 502 });
}

export const screeningLists: PageModule = {
  id: "studio-screening-lists",
  path: "/studio/screening-lists",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5c1; the Default twin is owed for 0.7.5).
  trees: ["govuk"],
  // No place of its own: Sources is the place (`studioSources.ts`'s), and this page opens with it marked (`loadFrame`'s `place`).
  handler: async (req, res) => {
    if (req.method === "POST") await screeningPost(req, res);
    else await screeningGet(req, res);
  },
};
