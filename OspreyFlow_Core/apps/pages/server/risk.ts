/**
 * A node's neighbourhood risk, a page of the GOV.UK tree (slice GG3d3; ADR-109 phase E; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `inspector`, whose page it is; scenario IN, rows IN34 to IN45):
 *
 *   GET /cases/risk?case=<id>&node=<id>[&name=<the name the linking page showed>]
 *       one `GET /v1/investigations/{case}/risk/{node}`, as the person: the score, the rule in the answer's own words, and a table of
 *       the contributions by name, never by id. "Score again" is a reload: the route works the figure out at each read and never keeps it.
 *
 * The Conduit decides, as the person, on every read (rules 3 and 4; the owner's R1 (a)): `trace_ownership` and a Viewer's level on the
 * case, each reader's figure from their own visible graph. This page checks no right of its own and filters nothing; the links to it are
 * offered only to a holder of the right, and a reader who types the address without it is told so. What it answers:
 *  - the route's 403 `right_required` naming `trace_ownership`: "You need the right to trace ownership to see a neighbourhood's risk."
 *    (a 403);
 *  - a case the reader holds no level on, another unit's, none at all, a node the reader may not see, none at all, any other 403: the same
 *    404 page, words and status, as a path nothing serves, never a sentence that it is hidden; and a malformed address the same, with
 *    nothing asked;
 *  - a neighbourhood too large (409 `neighbourhood_too_large`): "Not scored: ‹the route's sentence›." and no figure (rule 2; a 409);
 *  - a 401: sign in again; the Conduit failing, or an answer the strict reader refuses: could not be read (a 502), never a part.
 * The name in the address is said only as "the item you chose", escaped, and never trusted beyond that line.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { RISK_WORDS, riskReadOf } from "./views/riskWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const KEYS = new Set(["case", "node", "name"]);
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

async function riskGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const nodeId = req.query["node"];
  const name = req.query["name"];
  if (!plain(caseId) || !plain(nodeId) || Object.keys(req.query).some((key) => !KEYS.has(key))) return notFound(res);
  if (name !== undefined && !(typeof name === "string" && [...name].length <= 200)) return notFound(res);
  const back = `/cases/graph?case=${encodeURIComponent(caseId)}&node=${encodeURIComponent(nodeId)}`;
  const page = (status: number, view: Record<string, unknown>): void => void res.status(status).render("risk", { title: RISK_WORDS.title, page: "risk", words: RISK_WORDS, view: { back, again: req.originalUrl, ...view } });
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return page(503, { kind: "unreadable" });
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return page(502, { kind: "unreadable" });
  }
  let reply: Reply;
  try {
    reply = await conduit({ path: v1("investigations", caseId, "risk", nodeId) });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return page(502, { kind: "unreadable" });
    throw error;
  }
  const body = (typeof reply.json === "object" && reply.json !== null ? reply.json : {}) as { error?: unknown; detail?: unknown };
  if (reply.status === 401) return page(401, { kind: "ended", ended: refusalWords(401, undefined, "") });
  if (reply.status === 403) {
    const detail = body.detail as { error?: unknown; right?: unknown } | undefined;
    if (detail?.error === "right_required" && detail.right === "trace_ownership") return page(403, { kind: "needs-right" });
    return notFound(res);
  }
  if (reply.status === 404) return notFound(res);
  if (reply.status === 409 && body.error === "neighbourhood_too_large" && typeof body.detail === "string") return page(409, { kind: "too-large", said: RISK_WORDS.tooLarge(body.detail) });
  const read = reply.status === 200 ? riskReadOf(reply.json) : undefined;
  if (read === undefined) return page(502, { kind: "unreadable" });
  page(200, { kind: "scored", of: RISK_WORDS.of(typeof name === "string" && name.trim() !== "" ? name : undefined), ...read });
}

export const riskPage: PageModule = {
  id: "inspector",
  path: "/cases/risk",
  methods: ["GET"],
  trees: ["govuk"],
  handler: (req, res, next) => void riskGet(req, res).catch(next),
};
