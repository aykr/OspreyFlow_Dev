/**
 * One item's provenance, a page of the GOV.UK tree (FC4; the conductor's ruling C-2135; ADR-112 Amendment 15):
 *
 *   GET  /cases/provenance?case=<case id>&node=<item id>    `GET /v1/investigations/{case}/nodes/{node}/provenance`, once
 *
 * The prototype's Provenance drawer as a page the server draws whole, with no script: where each fact comes from, how the item reached
 * the data, its steps in this case, the dossiers that cite it (not built yet), and the reader's other cases that hold it. Reached from the
 * Inspector's Provenance and the item's menu on the case's graph; its way back is that graph with the item open in the Inspector. The
 * words and the reading of the answer are `views/itemProvenanceWords.ts`'s.
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person. The Conduit authorises the read and narrows every
 * part of it (rules 3 and 4): the page checks no level or right of its own, filters nothing after the answer and counts nothing it was
 * not sent.
 *
 * What the page answers:
 *  - a `case` or a `node` missing, empty, repeated or a dot segment: the page of a path nothing serves, and nothing is asked;
 *  - a 403 naming a right (`right_required`): which right, and to ask an administrator (REQ-044), a 403;
 *  - the read's 404, and a 403 that names no right (a level too low): the item could not be found in this case or cannot be seen, a 404
 *    that says nothing of which;
 *  - a 401: to sign in again (a 401);
 *  - anything else, no answer, or an answer the page cannot read: could not be read just now (a 502), and nothing of the item.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ITEM_PROVENANCE_WORDS, PROVENANCE_PATH, graphItemHref, itemProvenanceView } from "./views/itemProvenanceWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** A value named once, as a plain value: not a dot segment, which the address's own parser would fold away. */
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== "..";

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function itemProvenanceGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const nodeId = req.query["node"];
  if (!plain(caseId) || !plain(nodeId)) return void res.status(404).render("error", { ...NOT_FOUND });
  const W = ITEM_PROVENANCE_WORDS;
  const graphHref = graphItemHref(caseId, nodeId);
  const draw = (status: number, title: string, view: unknown): void =>
    void res.status(status).render("item-provenance", { title, page: "item-provenance", words: W, view, graphHref });
  const unreadable = (status = 502): void => draw(status, W.unreadableTitle, { kind: "unreadable" });
  const gone = (): void => draw(404, W.goneTitle, { kind: "gone" });

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: item provenance: the person's access could not be prepared (502)");
    return unreadable();
  }

  const reply = await ask(conduit, v1("investigations", caseId, "nodes", nodeId, "provenance"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return draw(401, W.about, { kind: "ended", said: refusalWords(401, reply.json, "") });
  if (reply.status === 403) {
    const right = rightRequired(403, reply.json);
    if (right !== undefined) return draw(403, W.rightTitle, { kind: "right", said: W.rightNeeded(right) });
    return gone();
  }
  if (reply.status === 404) return gone();
  const view = reply.status === 200 ? itemProvenanceView(reply.json) : undefined;
  if (view === undefined) return unreadable();
  draw(200, W.title(view.label), { kind: "item", ...view });
}

export const itemProvenancePage: PageModule = {
  id: "item-provenance",
  path: PROVENANCE_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    itemProvenanceGet(req, res).catch(next);
  },
};
