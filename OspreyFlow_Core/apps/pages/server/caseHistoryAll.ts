/**
 * The case's History, a page of the GOV.UK tree (FS7; the owner's ruling R96: "Case settings > History: case steps restorable, dossier
 * versions, data events never undone"; the final prototype's `casesettings` screen, History):
 *
 *   GET /cases/case-history?case=<id>[&kind=case_step|dossier|data|case]
 *
 * It reads, as the person: the case (its gate, first), the case's History (`GET …/case-history`), and the reader's case list (their
 * level, for whether "Restore to before this" is offered). The Conduit decides what each reader is shown (rules 3 and 7): the page draws
 * the entries and the counts it was sent and counts nothing else. A case step's "Restore to before this" leads to the history's own
 * asking page (`/cases/history?case=…&step=…`, slice GR1e2), whose form restores; it is offered to an Editor or Author only, and the
 * route decides. A dossier entry's "Open" opens that version; a data event says "Never undone". The filters are plain links.
 *
 * What it answers: an address none of the page's (a `case` missing or not plain, a `kind` none of the four, any other key): the 404
 * page, and nothing is asked; a read's 404, or a 403 naming no right: the 404 page; a 403 naming a right: which (REQ-044), a 403; a 401:
 * sign in again; anything else or no answer: could not be read (a 502), never an empty history (rule 2).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { CASE_HISTORY_PATH, CASE_HISTORY_WORDS, KINDS, historyOf } from "./views/caseHistoryAllWords.js";
import type { Kind } from "./views/caseHistoryAllWords.js";
import { rightRequired } from "./views/dossiersWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const W = CASE_HISTORY_WORDS;
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });

async function ask(conduit: Conduit, path: string): Promise<Reply | undefined> {
  try {
    return await conduit({ path });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function draw(res: Response, caseId: string, status: number, view: Record<string, unknown>, title: string = W.title): void {
  res.status(status).render("case-history-all", {
    title,
    page: "case-history-all",
    here: W.title,
    words: W,
    caseHref: `/cases/graph?case=${encodeURIComponent(caseId)}`,
    view,
  });
}

async function historyAllGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const kind = req.query["kind"];
  const extra = Object.keys(req.query).filter((k) => k !== "case" && k !== "kind");
  if (!plain(caseId) || extra.length > 0) return notFound(res);
  if (kind !== undefined && !KINDS.some((k) => k === kind)) return notFound(res);
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return draw(res, caseId, 503, { kind: "unreadable" });
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: case history: the person's access could not be prepared (502)");
    return draw(res, caseId, 502, { kind: "unreadable" });
  }
  const bodies: unknown[] = [];
  for (const path of [v1("investigations", caseId), v1("investigations", caseId, "case-history"), v1("investigations")]) {
    const reply = await ask(conduit, path);
    if (reply === undefined) return draw(res, caseId, 502, { kind: "unreadable" });
    if (reply.status === 401) return draw(res, caseId, 401, { kind: "ended" });
    if (reply.status === 403) {
      const right = rightRequired(reply.json);
      if (right !== undefined) return draw(res, caseId, 403, { kind: "right", said: W.rightNeeded(right) }, W.rightTitle);
      return notFound(res);
    }
    if (reply.status === 404) return notFound(res);
    if (reply.status !== 200) return draw(res, caseId, 502, { kind: "unreadable" });
    bodies.push(reply.json);
  }
  const [named, history, list] = bodies;
  const name = typeof named === "object" && named !== null ? (named as Record<string, unknown>)["name"] : undefined;
  const row = Array.isArray(list) ? (list as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) : undefined;
  const level = typeof row === "object" && row !== null ? (row as Record<string, unknown>)["level"] : undefined;
  const read = historyOf(caseId, history, level === "editor" || level === "author");
  if (typeof name !== "string" || read === undefined) return draw(res, caseId, 502, { kind: "unreadable" });
  const chosen = kind as Kind | undefined;
  const total = KINDS.reduce((n, k) => n + read.counts[k], 0);
  const base = `${CASE_HISTORY_PATH}?case=${encodeURIComponent(caseId)}`;
  draw(res, caseId, 200, {
    kind: "history",
    name,
    rows: chosen === undefined ? read.rows : read.rows.filter((r) => r.kind === chosen),
    chosen,
    filters: [
      { text: W.all(total), href: base, current: chosen === undefined },
      ...KINDS.map((k) => ({ text: `${W.kindFilter[k]} (${read.counts[k]})`, href: `${base}&kind=${k}`, current: chosen === k })),
    ],
  });
}

export const caseHistoryAllPage: PageModule = {
  id: "case-history-all",
  path: CASE_HISTORY_PATH,
  methods: ["GET"],
  trees: ["govuk"],
  handler: (req, res, next) => {
    historyAllGet(req, res).catch(next);
  },
};
