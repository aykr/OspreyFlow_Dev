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
import type { HistoryRow, Kind } from "./views/caseHistoryAllWords.js";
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
    whereHere: W.title,
    words: W,
    caseHref: `/cases/graph?case=${encodeURIComponent(caseId)}`,
    view,
  });
}

/** The History section as its includer draws it (`views/case-history-part.njk`), or the answer in its place, with the status. */
export type HistorySection =
  | { kind: "history"; status: 200; rows: HistoryRow[]; chosen: Kind | undefined; filters: { text: string; href: string; current: boolean }[] }
  | { kind: "right"; status: 403; said: string }
  | { kind: "ended"; status: 401 }
  | { kind: "unreadable"; status: 502 }
  | { kind: "not-found"; status: 404 };

/**
 * The seam for Case settings (B3's FE11; B5's reply of 15:41): the one `GET …/case-history`, read with `historyOf`, as the History page
 * reads it. `mayRestore` is the includer's (the reader's level on the case: Editor or Author), asked only once the History is read, so
 * the page's reads stay in their order; `hrefFor(kind)` is where each kind's tab links. The access is the route's: a refusal is
 * answered, never drawn as an empty History (rule 2).
 */
export async function readCaseHistory(
  conduit: Conduit,
  caseId: string,
  kind: Kind | undefined,
  options: { mayRestore: boolean | (() => Promise<boolean>); hrefFor: (kind: Kind | undefined) => string },
): Promise<HistorySection> {
  const reply = await ask(conduit, v1("investigations", caseId, "case-history"));
  if (reply === undefined) return { kind: "unreadable", status: 502 };
  if (reply.status === 401) return { kind: "ended", status: 401 };
  if (reply.status === 403) {
    const right = rightRequired(reply.json);
    return right !== undefined ? { kind: "right", status: 403, said: W.rightNeeded(right) } : { kind: "not-found", status: 404 };
  }
  if (reply.status === 404) return { kind: "not-found", status: 404 };
  if (reply.status !== 200) return { kind: "unreadable", status: 502 };
  const mayRestore = typeof options.mayRestore === "boolean" ? options.mayRestore : await options.mayRestore();
  const read = historyOf(caseId, reply.json, mayRestore);
  if (read === undefined) return { kind: "unreadable", status: 502 };
  const total = KINDS.reduce((n, k) => n + read.counts[k], 0);
  return {
    kind: "history",
    status: 200,
    rows: kind === undefined ? read.rows : read.rows.filter((row) => row.kind === kind),
    chosen: kind,
    filters: [
      { text: W.all(total), href: options.hrefFor(undefined), current: kind === undefined },
      ...KINDS.map((k) => ({ text: `${W.kindFilter[k]} (${read.counts[k]})`, href: options.hrefFor(k), current: kind === k })),
    ],
  };
}

/** A read the page needs before the History: the case (its gate and name) or the case list (the level). */
async function readOne(res: Response, caseId: string, conduit: Conduit, path: string): Promise<unknown> {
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
  return reply.json ?? null;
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
  const named = await readOne(res, caseId, conduit, v1("investigations", caseId));
  if (named === undefined) return;
  const name = typeof named === "object" && named !== null ? (named as Record<string, unknown>)["name"] : undefined;
  // The case list (the reader's level) is read after the History, as it always was: only once the History is theirs.
  let listAnswered = false;
  const mayRestore = async (): Promise<boolean> => {
    const list = await readOne(res, caseId, conduit, v1("investigations"));
    if (list === undefined) {
      listAnswered = true;
      return false;
    }
    const row = Array.isArray(list) ? (list as unknown[]).find((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>)["id"] === caseId) : undefined;
    const level = typeof row === "object" && row !== null ? (row as Record<string, unknown>)["level"] : undefined;
    return level === "editor" || level === "author";
  };
  const base = `${CASE_HISTORY_PATH}?case=${encodeURIComponent(caseId)}`;
  const section = await readCaseHistory(conduit, caseId, kind as Kind | undefined, { mayRestore, hrefFor: (k) => (k === undefined ? base : `${base}&kind=${k}`) });
  if (listAnswered) return;
  if (section.kind === "not-found") return notFound(res);
  if (section.kind === "right") return draw(res, caseId, 403, section, W.rightTitle);
  if (section.kind !== "history" || typeof name !== "string") return draw(res, caseId, section.kind === "ended" ? 401 : 502, { kind: section.kind === "ended" ? "ended" : "unreadable" });
  draw(res, caseId, 200, { ...section, name });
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
