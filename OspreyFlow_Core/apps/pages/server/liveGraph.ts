/**
 * The case's live working set, a page of the GOV.UK tree (slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; FUNCTIONS row `working-set`;
 * scenario GW):
 *
 *   GET /cases/graph?case=<id>
 *       the case (`GET /v1/investigations/{id}`, its own gate) and its saved views (`GET /v1/investigations/{id}/views`), read once each per
 *       render, as the person: the case's name, a sentence that the live graph needs scripts, and each saved view as a link to its own page.
 *       With scripts on, the graph module (`modules/graph/live-graph.page.ts`) opens the case's stream through the page service's own proxy
 *       (`stream.ts`), applies the snapshot and the deltas to the shared store and draws it.
 *
 * The Conduit authorises every call (rules 3 and 4): this page checks no level of its own and filters nothing. What it answers:
 *  - the case's gate refusing (a 404 or a 403: a case the reader holds no level on, another unit's, none at all), and a `case` that is
 *    missing, empty, repeated, a dot segment or holds a slash: the 404 page of a path nothing serves; nothing more is asked, and no module
 *    is loaded, so the stream is never opened for a case the reader may not open;
 *  - a 401: the Studio's words, to sign in again;
 *  - the Conduit failing, not answering, or answering what the page cannot read: could not be read (a 502).
 * GET only; the GOV.UK tree's alone. Its id is the `working-set` row's, whose route stays empty until I8.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseHref } from "./views/casesWords.js";
import { LIVE_MODULE_WORDS, LIVE_WORDS, caseNameOf, viewLinksOf } from "./views/liveGraphWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { OVER_CAP_WORDS } from "./views/viewOverCapWords.js";
import { dateWords, windowOf } from "./views/timelineWords.js";
import { refusalWords } from "./views/studioWords.js";
import { LIVE_FRAME, LIVE_PANEL_WORDS, PANEL_FILLERS, slotsOf } from "./views/livePanels.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const refused = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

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

async function liveGraphGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId)) return notFound(res);
  // GG3h: a window from the timeline, as two plain dates, both or neither, each once (GG3h question 2 (a)); anything else is the one 404,
  // and nothing is opened.
  const asked = Array.isArray(req.query["from"]) || Array.isArray(req.query["to"]) ? { refused: "" } : windowOf(req.query["from"], req.query["to"]);
  if (asked !== null && "refused" in asked) return notFound(res);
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
  const lit = asked === null ? undefined : { from: asked.from, to: asked.to, fromWords: dateWords(asked.from), toWords: dateWords(asked.to) };
  const pageData = JSON.stringify({ page: "live-graph", case: caseId, words: LIVE_MODULE_WORDS, ...(lit ? { window: lit } : {}) }).replace(/</g, "\\u003c");
  // PL8c: the side column's four panels (PL8b's frame), each a named slot, filled through `livePanels.ts`'s list alone.
  const frame = { frame: LIVE_FRAME, slots: slotsOf(PANEL_FILLERS), panelWords: LIVE_PANEL_WORDS };
  res.render("live-graph", context(LIVE_WORDS.title(name), { kind: "live", name, views, toCase, caseId }, { pageData, draws: true, overCap: OVER_CAP_WORDS, ...frame }));
}

export const liveGraphPage: PageModule = {
  id: "working-set",
  path: "/cases/graph",
  methods: ["GET"],
  trees: ["govuk"],
  handler: liveGraphGet,
};
