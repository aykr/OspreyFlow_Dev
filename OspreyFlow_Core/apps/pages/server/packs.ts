/**
 * Packs, a page of the GOV.UK tree (slice GR5a1; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS row `reports-packs`; scenario PK; the
 * reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET  /packs?case={case id}                  the case's packs, in the order sent, each a link to its pack; Create pack
 *   POST /packs?case={case id}                  a pack made, with the title alone, then `303` to it
 *   GET  /packs?case={case id}&pack={pack id}   a working pack: its marking, the withheld sentence, and each item by its kind, in order
 *
 * One page with the pack in the query (Q1 (a)), as `/cases` holds a case: one row, one id (`pages.ts`). The page reads and writes
 * through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule of its own (decision 5): the
 * Conduit decides every read and write (rules 3 and 4).
 *  - The list: `GET /v1/investigations/{id}/packs` (the right to record assessments, a Viewer of the case).
 *  - The make: `POST /v1/investigations/{id}/packs` with `{"title"}` and nothing else (an Editor). A title of no characters, of spaces
 *    alone or over 120 is refused here, with the GOV.UK error summary, before any call; the route's own 422 is said the same way. Its
 *    403 (a Viewer) is "Only an editor of this case can make a pack." (Q3 (a)). "Create pack" is offered to a holder of the right
 *    (`GET /v1/me/rights`: presentation, never a gate).
 *  - A pack: `GET /v1/investigations/{id}/packs/{pack_id}`; `PackDraft.marking` as sent and each item's own (Q2 (a)); no id drawn
 *    (Q4 (a)); the items drawn by `views/packItemWords.ts`, one reader with trends shown together's.
 *  - Any refusal of a read (the right, the case, the pack): the unknown path's page (404), with none of the Conduit's words; a 401 the
 *    Studio's words to sign in again; a failure or a body the strict reader cannot read: "could not be read" (502), no part of a page.
 * The Reports places' navigation (GR3c) is drawn above, from the same rights.
 *
 * It is the GOV.UK tree's alone. Its row's route stays empty until GR5b closes the function.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { readPackDraft } from "./views/packItemWords.js";
import { PACKS_WORDS, madeId, packHref, packsHref, readList, titleFits, trendsHref } from "./views/packsWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const RECORD_ASSESSMENT = "record_assessment";

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = PACKS_WORDS.title): void {
  res.status(status).render("packs", { title, page: "packs", words: PACKS_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });
const ended = (res: Response): void => draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });

/** One call, as the person: the reply, or `undefined` when the Conduit could not be reached. */
async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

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
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: packs: the person's access could not be prepared (502)");
    unreadable(res);
    return undefined;
  }
}

/** The person's rights, once a render: `undefined` (no place but Figures, and no make offered) when they cannot be read. */
async function rightsFor(conduit: Conduit): Promise<ReadonlySet<string> | undefined> {
  const reply = await ask(conduit, { path: v1("me", "rights") });
  return reply?.status === 200 ? rightsOf(reply.json) : undefined;
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();
const placesOf = (req: Request, rights: ReadonlySet<string> | undefined, caseId: string): Place[] => placesFor(servedPaths(req), rights, caseId, "packs");

/** A read's refusal or failure, said as the page says it; `true` when the page has answered. */
function refused(res: Response, reply: Reply | undefined): boolean {
  if (reply === undefined || reply.status >= 500) return (unreadable(res), true);
  if (reply.status === 401) return (ended(res), true);
  if (reply.status >= 400) return (notFound(res), true);
  if (reply.status !== 200) return (unreadable(res), true);
  return false;
}

/** The list, with the make offered to a holder of the right: on its own, or again under the error summary with the title kept. */
async function drawList(req: Request, res: Response, conduit: Conduit, caseId: string, status = 200, error?: { kept: string }): Promise<void> {
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs") });
  if (refused(res, reply)) return;
  const view = readList(caseId, (reply as Reply).json);
  if (view === undefined) return unreadable(res);
  const rights = await rightsFor(conduit);
  const make = rights?.has(RECORD_ASSESSMENT) === true ? { action: packsHref(caseId), kept: error?.kept ?? "", wrong: error !== undefined } : undefined;
  draw(res, status, { ...view, make, places: placesOf(req, rights, caseId) }, error ? `${PACKS_WORDS.errorPrefix} ${PACKS_WORDS.title}` : PACKS_WORDS.title);
}

async function packsGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = req.query["pack"] === undefined ? undefined : identifier(req.query["pack"]);
  if (caseId === undefined || (req.query["pack"] !== undefined && packId === undefined)) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (packId === undefined) return drawList(req, res, conduit, caseId);
  // The pack first, then the rights: the pack's refusal is answered before anything else is asked.
  const reply = await ask(conduit, { path: v1("investigations", caseId, "packs", packId) });
  if (refused(res, reply)) return;
  const pack = readPackDraft((reply as Reply).json);
  if (pack === undefined) return unreadable(res);
  const rights = await rightsFor(conduit);
  draw(res, 200, { kind: "pack", ...pack, trends: trendsHref(caseId, packId), toPacks: packsHref(caseId), places: placesOf(req, rights, caseId) }, pack.title);
}

/** A field of the posted form, when it was sent once. */
function field(body: unknown, name: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

async function packsPost(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  if (caseId === undefined || req.query["pack"] !== undefined) return notFound(res);
  const title = field(req.body, "title");
  if (title === undefined) return notFound(res);
  const conduit = await conduitAs(req, res);
  if (conduit === undefined) return;
  if (!titleFits(title)) return drawList(req, res, conduit, caseId, 422, { kept: title });
  // Of the form, only the title goes on.
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "packs"), json: { title } });
  if (reply === undefined || reply.status >= 500) return draw(res, 502, { kind: "make-failed", toPacks: packsHref(caseId) });
  if (reply.status === 401) return ended(res);
  if (reply.status === 403) return draw(res, 403, { kind: "editor-only", toPacks: packsHref(caseId) });
  if (reply.status === 422) return drawList(req, res, conduit, caseId, 422, { kept: title });
  if (reply.status !== 201) return notFound(res);
  const made = madeId(reply.json);
  res.redirect(303, made === undefined ? packsHref(caseId) : packHref(caseId, made));
}

export const packsPage: PageModule = {
  id: "reports-packs",
  path: "/packs",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await packsPost(req, res);
    else await packsGet(req, res);
  },
};
