/**
 * One item's documents, the dossier, a page of the GOV.UK tree (0.7.5 batch 3, slice DS; the F1 look of 2 December 2026: "the dossier
 * has no page"; scenario DS, proposed in `2026-12-02_batch3-scenario-DS.diff`):
 *
 *   GET  /cases/dossier?case=<case id>&node=<item id>    `GET /v1/investigations/{case}/nodes/{node}/documents`, once
 *
 * The read path is new and not yet in the Conduit: its shape is `views/dossierWords.ts`'s, and it is listed for the security batch with
 * A12 (the dossier document route returns a document's text whatever the case or clearance). The page is built against recorded
 * answers in that shape (`test/govuk/dossier.test.ts`).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person. The Conduit authorises the read (rules 3 and 4):
 * the page checks no level or right of its own, filters nothing after the answer and counts nothing it was not sent. Reached from each
 * result of the case's search (an item's "Documents that mention it"), and named in `views/casePartsWords.ts` as a page of one thing.
 *
 * What the page answers:
 *  - a `case` or a `node` missing, empty, repeated or a dot segment: the page of a path nothing serves, and nothing is asked;
 *  - the read's 404 (an item or a case the person may not see, or one that is not there) and a 403 that names no right (a level too
 *    low): the page of a path nothing serves, so a refusal says nothing of whether the item exists;
 *  - a 403 naming a right (`right_required`): which right, and to ask an administrator (REQ-044), a 403 — never "Page not found";
 *  - a 401: to sign in again (a 401);
 *  - anything else, no answer, or an answer the page cannot read: could not be read, try again (a 502), and nothing of the item.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { DOSSIER_PATH, DOSSIER_WORDS, caseHrefOf, dossierView, rightRequired, searchHrefOf } from "./views/dossierWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** A value named once, as a plain value: not a dot segment, which the address's own parser would fold away. */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function dossierGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const nodeId = req.query["node"];
  if (!plain(caseId) || !plain(nodeId)) return notFound(res);
  const links = { caseHref: caseHrefOf(caseId), searchHref: searchHrefOf(caseId) };
  const draw = (status: number, title: string, view: unknown): void =>
    void res.status(status).render("dossier", { title, page: "dossier", words: DOSSIER_WORDS, view, ...links });
  const unreadable = (status = 502): void => draw(status, DOSSIER_WORDS.unreadableTitle, { kind: "unreadable" });

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: dossier: the person's access could not be prepared (502)");
    return unreadable();
  }

  const reply = await ask(conduit, v1("investigations", caseId, "nodes", nodeId, "documents"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return draw(401, DOSSIER_WORDS.about, { kind: "ended", said: refusalWords(401, reply.json, "") });
  if (reply.status === 403) {
    const right = rightRequired(reply.json);
    if (right !== undefined) return draw(403, DOSSIER_WORDS.rightTitle, { kind: "right", said: DOSSIER_WORDS.rightNeeded(right) });
    return notFound(res);
  }
  if (reply.status === 404) return notFound(res);
  const view = reply.status === 200 ? dossierView(caseId, reply.json) : undefined;
  if (view === undefined) return unreadable();
  draw(200, DOSSIER_WORDS.title(view.label), { kind: "item", ...view });
}

export const dossierPage: PageModule = {
  id: "dossier",
  path: DOSSIER_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    dossierGet(req, res).catch(next);
  },
};
