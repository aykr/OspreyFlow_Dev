/**
 * A case's Ask & Chat, read-only, a page of the GOV.UK tree (slice GA1a; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row
 * `ask-chat`, its first part; scenario AC):
 *
 *   GET  /cases/ask?case=<id>    the case's own conversation (`GET /v1/investigations/{id}/questions`), oldest first, as sent
 *
 * The address is the cases page's query form (`cases.ts`; the owner's ruling of 26 November 2026), not `/cases/{case_id}/ask`: a
 * page's path is a plain path and one page is one row in a tree (`pages.ts`, decision 6).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's,
 * and it reads that one route once. The Conduit authorises the read and chooses what the reader is shown (rules 3 and 4): an answer
 * that read a Document they may not see, or drawn from graph facts outside their view, is left out by the route without a word, as in
 * the workspace (the owner's question 2 (b): the page has no working set of its own, and needs none for that). This page checks no
 * level or right, filters nothing after the answer, counts nothing, and names no view: a view's conversation is not this page's.
 *
 * What it answers:
 *  - no `case`, or one that is not a plain value named once (`plain`, the cases page's own check): the 404 page of a path nothing serves, and nothing is asked;
 *  - any 4xx but a 401 (no level, another unit and no such case are the route's one 404; its 403 for want of the right to investigate):
 *    the same 404 page, with none of the Conduit's words;
 *  - a 401: the Studio's words, to sign in again;
 *  - the Conduit failing, not answering, or answering what the page cannot draw from (the strict reader, `views/askWords.ts`): could
 *    not be read (a 502), never as an empty conversation (rule 2).
 *
 * It is the GOV.UK tree's alone for now, answers GET alone, and has no form, control or script: asking, and accepting or rejecting a
 * proposal, are later slices'. Its id is the `ask-chat` row's, whose route stays empty until the function is whole.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ASK_WORDS, askView } from "./views/askWords.js";
import { caseHref } from "./views/casesWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

async function askGet(req: Request, res: Response): Promise<void> {
  const wanted = req.query["case"];
  if (!plain(wanted)) return notFound(res);
  const context = (view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    title: ASK_WORDS.title,
    page: "ask",
    words: ASK_WORDS,
    caseHref: caseHref(wanted),
    view,
    ...extra,
  });
  const unreadable = (status = 502): void => void res.status(status).render("ask", context({ kind: "unreadable" }));

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: ask: the person's access could not be prepared (502)");
    return unreadable();
  }

  const reply = await ask(conduit, { path: v1("investigations", wanted, "questions") });
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return void res.status(401).render("ask", context({ kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
  if (refused(reply)) return notFound(res);
  const view = reply.status === 200 ? askView(reply.json) : undefined;
  if (view === undefined) return unreadable();
  res.render("ask", context(view));
}

export const askPage: PageModule = {
  id: "ask-chat",
  path: "/cases/ask",
  methods: ["GET"],
  trees: ["govuk"],
  handler: askGet,
};
