/**
 * Published packs, a page of the GOV.UK tree (slice GR6a1; ADR-152 decisions 5, 6, 7, 10 and 12; FUNCTIONS row `reports-published`;
 * scenario PB; the reports and alerts briefs of 28 November 2026, every question answered (a)):
 *
 *   GET /reports/published?case={case id}                  each pack's newest published version, a link in React's words
 *   GET /reports/published?case={case id}&pack={pack id}   one published version, read as a reader, read-only
 *
 * Its own row, `reports-published` (Q1 (a): one id is one page), under `/reports`, which the front proxy already sends here. It reads
 * through the same door a script's call takes (`conduit.ts`), as the person, and adds no access rule (decision 5): the list is
 * `GET /v1/investigations/{id}/published` and a version `GET …/packs/{pack_id}/published` (Q2 (a): the newest the route sends), each
 * asking the right to read reports and a Viewer's level. Any refusal is the unknown path's page, with none of the Conduit's words; a 401
 * the Studio's words to sign in again; a failure or a body the strict reader cannot read: "could not be read" (502). No form: `GET` is
 * the only method it answers. The Reports places' navigation (GR3c) is drawn above. The row's route stays empty until GR6a2 (export)
 * makes the function whole.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { identifier } from "./plainName.js";
import type { Place } from "./views/alertMonitoringWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { PUBLISHED_WORDS, publishedHref, readPublishedList, readPublishedPack } from "./views/publishedWords.js";
import { placesFor, rightsOf } from "./views/reportsNav.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

function draw(res: Response, status: number, view: Record<string, unknown>, title: string = PUBLISHED_WORDS.title): void {
  res.status(status).render("published", { title, page: "published", words: PUBLISHED_WORDS, view });
}

const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const unreadable = (res: Response, status = 502): void => draw(res, status, { kind: "unreadable" });

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

const servedPaths = (req: Request): ReadonlySet<string> => (req.app.locals["pagePaths"] as ReadonlySet<string> | undefined) ?? new Set();

async function placesOf(req: Request, conduit: Conduit, caseId: string): Promise<Place[]> {
  const reply = await ask(conduit, v1("me", "rights"));
  return placesFor(servedPaths(req), reply?.status === 200 ? rightsOf(reply.json) : undefined, caseId, "published");
}

async function publishedGet(req: Request, res: Response): Promise<void> {
  const caseId = identifier(req.query["case"]);
  const packId = req.query["pack"] === undefined ? undefined : identifier(req.query["pack"]);
  if (caseId === undefined || (req.query["pack"] !== undefined && packId === undefined)) return notFound(res);
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(res, 503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: published: the person's access could not be prepared (502)");
    return unreadable(res);
  }
  const path = packId === undefined ? v1("investigations", caseId, "published") : v1("investigations", caseId, "packs", packId, "published");
  const reply = await ask(conduit, path);
  if (reply === undefined || reply.status >= 500) return unreadable(res);
  if (reply.status === 401) return draw(res, 401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (reply.status >= 400) return notFound(res);
  if (reply.status !== 200) return unreadable(res);
  if (packId === undefined) {
    const links = readPublishedList(caseId, reply.json);
    if (links === undefined) return unreadable(res);
    return draw(res, 200, { kind: "list", links, places: await placesOf(req, conduit, caseId) });
  }
  const version = readPublishedPack(reply.json);
  if (version === undefined) return unreadable(res);
  draw(res, 200, { kind: "version", ...version, toList: publishedHref(caseId), places: await placesOf(req, conduit, caseId) }, version.title);
}

export const publishedPage: PageModule = {
  id: "reports-published",
  path: "/reports/published",
  methods: ["GET"],
  trees: ["govuk"],
  handler: publishedGet,
};
