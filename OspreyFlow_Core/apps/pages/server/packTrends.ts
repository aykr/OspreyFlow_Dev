/**
 * Trends shown together, a page of the GOV.UK tree (slices GR4a and GR4b; ADR-152 decisions 5, 6, 7, 10 and 12, invariant I21;
 * FUNCTIONS row `reports-trends-shown-together`; scenario TS; the owner's rulings of 25 November 2026 for GR4a and his (a) of 26
 * November 2026 on GR4b's eight questions):
 *
 *   GET  /packs/trends?case={case id}&pack={pack id}   one pack's trend items, in the pack's stored order, each as its figures drawn
 *   POST /packs/trends?case={case id}&pack={pack id}   one trend moved up or down, the pack's new order sent to the order route
 *
 * The address is the owner's to keep (his answer of 25 November 2026, which replaces `/packs/{pack_id}/trends`): a page's path is a plain
 * path (`pages.ts`) and the pack routes need the case as well as the pack, so the two go in the query, as the dataset map's do. A move
 * posts to the page's own address (GR4b, Q7 (a)).
 *
 * Decision 10 says this page is "a pack of trend items shown together on one page" with no new Conduit route, so it reads the pack
 * through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's, and shows
 * **the pack's own snapshots**, frozen when each was added: it never asks a trend route for live figures (the owner's ruling 2(a)).
 *
 * Who may see it (the owner's ruling 3(a): "whoever may read the pack now"): the Conduit decides, on every read (rules 3 and 4). The
 * working pack first, `GET /v1/investigations/{id}/packs/{pack_id}` (the right to record assessments); when that route refuses for the
 * right (its 403), the newest published version, `GET /v1/investigations/{id}/packs/{pack_id}/published` (the right to read reports).
 * This page adds no access rule of its own, checks no right, filters nothing after the answer and counts nothing (decision 5). What the
 * page answers:
 *  - any other refusal (a case the reader cannot see, a pack not in the case, a pack never published, a 403 from the second read): a 404
 *    with the page of a path nothing serves, drawn from the same words and template, with none of the Conduit's words and no right named
 *    (the owner's ruling of 24 November 2026, "a non-viewer gets 404, the same as a missing thing"); an address with no case or no pack
 *    is the same 404 and asks nothing;
 *  - the Conduit's 401 (the session has outlived the person's token): the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, or answering what the strict reader cannot read (`views/packTrendsWords.ts`): the trends could
 *    not be read (a 502), with no chart, no table and no part of either (rule 2).
 *
 * **Arranging (GR4b).** On the working pack alone (Q3 (a): a published version is frozen), each trend has "Move up" and "Move down"
 * (Q1 (a)), the first no "Move up" and the last no "Move down", each a form of this session's anti-forgery token, the trend's item id
 * and the trends' ids in the order the person saw. A post reads the working pack again, as the person, and:
 *  - if the trends' order is not the order the person saw (another person's change), sends nothing and says so with the pack as it is
 *    now (Q4 (a)); the gap between that read and the write is a known limit, said in the scenario, not a guarantee;
 *  - otherwise swaps the trend with the next trend in that direction and sends **every item it was sent, of every kind**, in that
 *    order, to `PUT …/packs/{pack_id}/order` (Q2 (a)): never an id it was not sent, so each withheld item's place is the store's;
 *  - the route's 422, for its own set check or the store's, is the same sentence as a change seen (Q6 (a)), never the Conduit's words;
 *    its 403 (a Viewer of the case: the route is the Editor's) is "Only an editor of this case can change the order." (Q5 (a)); a 404,
 *    a refusal of the read again, an item that is not one of the pack's trends, or a move with no trend to swap with, is the unknown
 *    path's page, and nothing is sent.
 * A move that is made, and a change seen, are answered `303` to the page (the moved trend's heading as the fragment), so a reload sends
 * nothing again; a failure is drawn on the post.
 *
 * It is the GOV.UK tree's alone: a GOV.UK page may exist before its Default twin (the owner, 24 November 2026). It has no script. Its id
 * is its own row's, `reports-trends-shown-together` (one id is one page in a tree, and `reports-figures` is the alert monitoring page's),
 * whose route is this page's path now the function is whole (GR4b).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { PACK_TRENDS_WORDS, movedOrder, readDraft, readPublished, seenOf } from "./views/packTrendsWords.js";
import type { PackTrendsView } from "./views/packTrendsWords.js";
import { refusalWords } from "./views/studioWords.js";
import { publishedHref } from "./views/publishedWords.js";
import { RIGHT_HELP, placesFor, rightsOf } from "./views/reportsNav.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";

declare module "express-session" {
  interface SessionData {
    /** The page (`case pack`) whose move found the order changed: it says so once, at its next view (slice GR4b). */
    packOrderChanged?: string;
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function context(view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: PACK_TRENDS_WORDS.title, page: "pack-trends", words: PACK_TRENDS_WORDS, view, ...extra };
}

const unreadable = (res: Response, status = 502): void => void res.status(status).render("pack-trends", context({ kind: "unreadable" }));
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const ended = (res: Response, body?: unknown): void => void res.status(401).render("pack-trends", context({ kind: "ended" }, { ended: refusalWords(401, body, "") }));

const here = (caseId: string, packId: string): string => `/packs/trends?case=${encodeURIComponent(caseId)}&pack=${encodeURIComponent(packId)}`;
/** The Packs page's own addresses (0.7.5 batch 4): the case's packs, and one working pack. Written here, not imported, so this page keeps
 * to its own words module (`packs.test.ts` PK14). */
const packsHref = (caseId: string): string => `/packs?case=${encodeURIComponent(caseId)}`;
const packHref = (caseId: string, packId: string): string => `${packsHref(caseId)}&pack=${encodeURIComponent(packId)}`;

/** One call, as the person: the reply, or `undefined` when the Conduit could not be reached. */
async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** What a read's answer is: a view, or how the page says it has none. */
type Outcome =
  | { view: PackTrendsView }
  | { said: "unreadable" | "not-found" }
  | { said: "ended"; body: unknown }
  | { said: "right"; right: string }
  | { refusedForTheRight: true };

function outcomeOf(reply: Reply | undefined, read: (body: unknown) => PackTrendsView | undefined, mayFallThrough: boolean): Outcome {
  if (reply === undefined || reply.status >= 500) return { said: "unreadable" };
  if (reply.status === 401) return { said: "ended", body: reply.json };
  if (mayFallThrough && reply.status === 403) return { refusedForTheRight: true };
  // 0.7.5 batch 4 (REQ-044): a refusal for want of a right, which the pack routes check before the case, is said with the right named.
  const right = rightRequired(reply.status, reply.json);
  if (right !== undefined) return { said: "right", right };
  if (reply.status >= 400) return { said: "not-found" };
  if (reply.status !== 200) return { said: "unreadable" };
  const view = read(reply.json);
  return view === undefined ? { said: "unreadable" } : { view };
}

/** The person's Conduit, or `undefined` once the page has answered that it has none. */
async function conduitAs(req: Request, res: Response): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unreadable(res, 503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    // The provider would not renew the token and the session is ended: the app answers with the sign-in redirect (`app.ts`).
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: trends: the person's access could not be prepared (502)");
    unreadable(res);
    return undefined;
  }
}

const said = (res: Response, outcome: Outcome): void => {
  if ("said" in outcome && outcome.said === "ended") return ended(res, outcome.body);
  if ("said" in outcome && outcome.said === "right") {
    const needed = rightNeeded(outcome.right, PACK_TRENDS_WORDS.rightDoing, RIGHT_HELP);
    return void res.status(403).render("pack-trends", context({ kind: "right", title: RIGHT_NEEDED_WORDS.title, needed }, { title: RIGHT_NEEDED_WORDS.title }));
  }
  if ("said" in outcome && outcome.said === "not-found") return notFound(res);
  return unreadable(res);
};

/** The person's rights, once a render, for the Reports places (presentation, never a gate): `undefined` when they cannot be read. */
async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function packTrendsGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined) return notFound(res);
  // The F1 look (0.7.5 batch 4): the page shows one pack's trends, so a case with no pack named is told so and sent to the case's packs to
  // choose one, with no call made (it says nothing of the case: the link is the case's own address). A pack named but not a plain name
  // is still the unknown path's page.
  if (req.query["pack"] === undefined) return void res.render("pack-trends", context({ kind: "choose", packs: packsHref(caseId) }));
  const packId = identifier(req.query["pack"]);
  if (packId === undefined) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  // The working pack first; its refusal for the right, and only that, sends the page to the newest published version.
  let outcome = outcomeOf(await ask(conduit, { path: v1("investigations", caseId, "packs", packId) }), readDraft, true);
  if ("refusedForTheRight" in outcome) {
    outcome = outcomeOf(await ask(conduit, { path: v1("investigations", caseId, "packs", packId, "published") }), readPublished, false);
  }
  if (!("view" in outcome)) return said(res, outcome);
  const key = `${caseId} ${packId}`;
  const changed = req.session.packOrderChanged === key;
  if (changed) delete req.session.packOrderChanged;
  // Only the working pack is offered a move, and only where there are two trends to swap.
  const order = outcome.view.working && outcome.view.trends.length > 1 ? { action: here(caseId, packId), seen: seenOf(outcome.view) } : undefined;
  // 0.7.5 batch 4: the Reports places (Packs the place the page belongs to), the way back to the pack it shows, and, for a working pack
  // with no trend, the way to add one (REQ-040).
  const places = placesFor(servedPaths(req), await rightsFor(conduit), caseId, "packs");
  const backToPack = outcome.view.working ? packHref(caseId, packId) : publishedHref(caseId, packId);
  const emptyNext = outcome.view.working ? { text: PACK_TRENDS_WORDS.addTrend, href: `${packHref(caseId, packId)}&add=trend` } : undefined;
  res.render("pack-trends", context({ ...outcome.view, places }, { order, changed, backToPack, emptyNext }));
}

/** A field of the posted form, when it was sent once. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

async function packTrendsPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = identifier(req.query["pack"]);
  const trend = identifier(field(req.body, "trend"));
  const move = field(req.body, "move");
  const seen = field(req.body, "seen");
  if (caseId === undefined || packId === undefined || trend === undefined || seen === undefined || (move !== "up" && move !== "down")) {
    return notFound(res);
  }
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  // The working pack again, as the person: a move is made from what the pack holds now, never from the form alone.
  const outcome = outcomeOf(await ask(conduit, { path: v1("investigations", caseId, "packs", packId) }), readDraft, false);
  if (!("view" in outcome)) return said(res, outcome);
  const back = here(caseId, packId);
  if (seenOf(outcome.view) !== seen) {
    req.session.packOrderChanged = `${caseId} ${packId}`;
    return void res.redirect(303, back);
  }
  const moved = movedOrder(outcome.view, trend, move);
  if (moved === undefined) return notFound(res);
  const reply = await ask(conduit, { method: "PUT", path: v1("investigations", caseId, "packs", packId, "order"), json: { item_ids: moved.items } });
  if (reply?.status === 200) return void res.redirect(303, `${back}#pack-trend-${moved.landsAt + 1}`);
  if (reply?.status === 401) return ended(res, reply.json);
  if (reply?.status === 422) {
    req.session.packOrderChanged = `${caseId} ${packId}`;
    return void res.redirect(303, back);
  }
  if (reply?.status === 403) return void res.status(403).render("pack-trends", context({ kind: "refused" }, { back }));
  if (reply?.status === 404) return notFound(res);
  res.status(502).render("pack-trends", context({ kind: "order-failed" }, { back }));
}

export const packTrends: PageModule = {
  id: "reports-trends-shown-together",
  path: "/packs/trends",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await packTrendsPost(req, res);
    else await packTrendsGet(req, res);
  },
};
