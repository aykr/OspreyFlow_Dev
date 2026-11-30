/**
 * The case's live working set, a page of the GOV.UK tree (slice GG2e1; ADR-152 decisions 1, 5, 6, 9 and 12; FUNCTIONS row `working-set`;
 * scenario GW), with its *Match strictness* section (slice GG4i3; scenario RS):
 *
 *   GET  /cases/graph?case=<id>
 *       the case (`GET /v1/investigations/{id}`, its own gate) and its saved views (`GET /v1/investigations/{id}/views`), read once each per
 *       render, as the person: the case's name, a sentence that the live graph needs scripts, and each saved view as a link to its own page.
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
 * The GOV.UK tree's alone. Its id is the `working-set` row's, whose route stays empty until I8.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseHref } from "./views/casesWords.js";
import { LIVE_MODULE_WORDS, LIVE_WORDS, caseNameOf, viewLinksOf } from "./views/liveGraphWords.js";
import { MATCH_WORDS, editsIn, outcomeOf, stopAt, stopNamed, strictnessView, thresholdOf } from "./views/matchStrictnessWords.js";
import type { Strictness } from "./views/matchStrictnessWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { OVER_CAP_WORDS } from "./views/viewOverCapWords.js";
import { dateWords, windowOf } from "./views/timelineWords.js";
import { refusalWords } from "./views/studioWords.js";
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

const unreadable = (res: Response, caseId: string, status = 502): void =>
  void res.status(status).render("live-graph", context(LIVE_WORDS.unreadable, { kind: "unreadable", toCase: caseHref(caseId) }));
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

interface Drawn {
  status?: number;
  error?: string;
  /** The setting as the post found it, so it is not read twice. */
  strictness?: Strictness;
  /** GG3h: the timeline's window from the page's address. */
  window?: { from: string; to: string };
}

/** The page, read and drawn: the case, its views, its match strictness; the banner said once. */
async function drawPage(req: Request, res: Response, conduit: Conduit, caseId: string, drawn: Drawn = {}): Promise<void> {
  const toCase = caseHref(caseId);
  const found = await ask(conduit, { path: v1("investigations", caseId) });
  if (found === undefined) return unreadable(res, caseId);
  if (found.status === 401) return ended(res);
  if (refused(found)) return notFound(res);
  const name = found.status === 200 ? caseNameOf(caseId, found.json) : undefined;
  if (name === undefined) return unreadable(res, caseId);
  const listed = await ask(conduit, { path: v1("investigations", caseId, "views") });
  if (listed === undefined) return unreadable(res, caseId);
  if (listed.status === 401) return ended(res);
  const views = listed.status === 200 ? viewLinksOf(caseId, listed.json) : undefined;
  if (views === undefined) return unreadable(res, caseId);
  const strictness = drawn.strictness ?? (await strictnessOf(conduit, caseId));
  if (strictness === "ended") return ended(res);
  const said = req.session.strictnessSaid;
  const banner = said !== undefined && said.caseId === caseId ? said.says : undefined;
  if (banner !== undefined) delete req.session.strictnessSaid;
  // GG3h: the timeline's window, as the address gave it, for the module's lit read.
  const asked = drawn.window;
  const lit = asked === undefined ? undefined : { from: asked.from, to: asked.to, fromWords: dateWords(asked.from), toWords: dateWords(asked.to) };
  // An Ask & Chat answer's items put on the graph (slice GA1e, `ask.ts`'s *Show all on graph*), said once, on this case's page alone; the
  // answer named in the address is the module's to select, and nothing of it is read here.
  const shown = req.session.answerShown;
  const shownSays = req.method === "GET" && shown !== undefined && shown.caseId === caseId ? shown.says : undefined;
  if (shownSays !== undefined) delete req.session.answerShown;
  const pageData = JSON.stringify({ page: "live-graph", case: caseId, words: LIVE_MODULE_WORDS, ...(lit ? { window: lit } : {}) }).replace(/</g, "\\u003c");
  // PL8c: the side column's four panels (PL8b's frame), each a named slot, filled through `livePanels.ts`'s list alone.
  const frame = { frame: LIVE_FRAME, slots: slotsOf(PANEL_FILLERS), panelWords: LIVE_PANEL_WORDS };
  const title = `${drawn.error ? `${MATCH_WORDS.errorPrefix} ` : ""}${LIVE_WORDS.title(name)}`;
  const section = strictnessView(strictness);
  // The error's link: the first stop when the form is drawn, else the section itself.
  const errorHref = section["edits"] === true ? "#strictness-strict" : "#match-strictness";
  const spoken = [banner, shownSays].filter((part): part is string => part !== undefined).join(" ");
  const view = { kind: "live", heading: LIVE_WORDS.title(name), name, views, toCase, caseId, action: graphHref(caseId), banner: spoken === "" ? undefined : spoken, error: drawn.error, errorHref, strictness: section };
  res.status(drawn.status ?? 200).render("live-graph", context(title, view, { pageData, draws: true, overCap: OVER_CAP_WORDS, ...frame }));
}

async function liveGraphGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId)) return notFound(res);
  // GG3h: a window from the timeline, as two plain dates, both or neither, each once (GG3h question 2 (a)); anything else is the one 404,
  // and nothing is opened.
  const asked = Array.isArray(req.query["from"]) || Array.isArray(req.query["to"]) ? { refused: "" } : windowOf(req.query["from"], req.query["to"]);
  if (asked !== null && "refused" in asked) return notFound(res);
  const conduit = await conduitAs(req);
  if (conduit === undefined) return unreadable(res, caseId, 503);
  return drawPage(req, res, conduit, caseId, asked === null ? {} : { window: { from: asked.from, to: asked.to } });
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

async function liveGraphPost(req: Request, res: Response): Promise<void> {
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

export const liveGraphPage: PageModule = {
  id: "working-set",
  path: "/cases/graph",
  // GG4i3: the post is the Match strictness form's alone.
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await liveGraphPost(req, res);
    else await liveGraphGet(req, res);
  },
};
