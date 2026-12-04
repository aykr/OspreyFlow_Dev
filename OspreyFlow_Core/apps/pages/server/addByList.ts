/**
 * Add many to the case's graph from a pasted list, scripts off (slice GG2f2; ADR-128 decision 1; ADR-152 decisions 1, 5 and 6; FUNCTIONS
 * row `working-set-add`; scenario GW):
 *
 *   GET  /cases/graph/add?case=<id>
 *       the case (`GET /v1/investigations/{id}`, its own gate) read once, then the form: a text box, *Also add the links among them*
 *       (off by default) and *Count them*. Reached afresh, it forgets any list counted before (the copy is dropped when the form is left).
 *   GET  /cases/graph/add?case=<id>&counted=1
 *       after a count: the counts in `countSentence`'s words exactly, and *Add ‹records› to the graph*. The list itself is in the person's
 *       session, never in the page: nothing typed is echoed into a field.
 *   POST /cases/graph/add?case=<id>    `step=count`: one `POST …/working-set/add-by-identifiers` with `confirm: false`, then a `303` to
 *       the counted page. `step=add`: the same identifiers, the session's copy exactly, with `confirm: true`, then a `303` to the live page.
 *
 * Bounded (rule 2, never cut): a list of more than 5,000 identifiers, split at line breaks and commas as `split_identifiers` first splits
 * them, is refused on the page with the figure before any call, and nothing is kept; the route's own 413 is said the same way. A list the
 * page's form reader will not take (its 32 kB limit, `app.ts`) is refused before this handler (see the slice's report). The copy is dropped
 * after the add, after any refusal, and when the form is reached afresh. The cap's 409 is the canvas's refusal, in its words, with *Save a
 * smaller view…*; the route's 403 is said in the page's words; a case the reader may not open is the 404 page of a path nothing serves.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { ADD_WORDS, capOf, countsOf, countsSaid, piecesOf, recordsOf } from "./views/batchWords.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The list counted on the add-by-list page, for the add that follows (slice GG2f2): its case, what was typed and the counts said. */
    addList?: { caseId: string; identifiers: string[]; withLinks: boolean; said: string; records: number };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const PATH = "/cases/graph/add";
const MAX = 5_000;
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/");
const notFound = (res: Response): void => void res.status(404).render("error", { ...NOT_FOUND });
const liveHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;
const addHref = (caseId: string, counted = false): string => `${PATH}?case=${encodeURIComponent(caseId)}${counted ? "&counted=1" : ""}`;

function context(title: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title, page: "add-by-list", words: ADD_WORDS, view, ...extra };
}

async function ask(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

async function conduitAs(req: Request, failed: () => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    failed();
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: add by list: the person's access could not be prepared (502)");
    failed();
    return undefined;
  }
}

const ended = (res: Response): void => void res.status(401).render("add-by-list", context(ADD_WORDS.unreadable, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));

/** The case's name through its own gate; the page has answered when it is `undefined`. */
async function caseName(res: Response, conduit: Conduit, caseId: string, unreadable: () => void): Promise<string | undefined> {
  const found = await ask(conduit, { path: v1("investigations", caseId) });
  if (found === undefined || found.status >= 500) return void unreadable();
  if (found.status === 401) return void ended(res);
  if (found.status >= 400) return void notFound(res);
  const name = found.status === 200 ? caseNameOf(caseId, found.json) : undefined;
  if (name === undefined) return void unreadable();
  return name;
}

async function addGet(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  const counted = req.query["counted"];
  if (!plain(caseId) || (counted !== undefined && counted !== "1") || Object.keys(req.query).some((key) => key !== "case" && key !== "counted")) return notFound(res);
  const unreadable = (status = 502): void => void res.status(status).render("add-by-list", context(ADD_WORDS.unreadable, { kind: "unreadable", toGraph: liveHref(caseId) }));
  const conduit = await conduitAs(req, () => unreadable(503));
  if (conduit === undefined) return;
  const name = await caseName(res, conduit, caseId, unreadable);
  if (name === undefined) return;
  const list = req.session.addList;
  const showCounts = counted === "1" && list !== undefined && list.caseId === caseId;
  // The form reached afresh: any list counted before is forgotten.
  if (!showCounts) delete req.session.addList;
  res.render(
    "add-by-list",
    context(ADD_WORDS.title(name), {
      kind: "form",
      caseId,
      action: addHref(caseId),
      counted: showCounts ? { said: list.said, records: list.records, addThem: list.records > 0 ? ADD_WORDS.addThem(list.records) : undefined } : undefined,
      startAgain: addHref(caseId),
      toGraph: liveHref(caseId),
      saveSmaller: `/cases?case=${encodeURIComponent(caseId)}#saved-views`,
    }),
  );
}

async function addPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return notFound(res);
  const body: unknown = req.body;
  const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const step = fields["step"];
  if (step !== "count" && step !== "add") return notFound(res);
  const stop = (status: number, kind: string, extra: Record<string, unknown> = {}): void => {
    delete req.session.addList;
    res.status(status).render("add-by-list", context(ADD_WORDS.title(""), { kind, caseId, toGraph: liveHref(caseId), again: addHref(caseId), saveSmaller: `/cases?case=${encodeURIComponent(caseId)}#saved-views`, ...extra }));
  };
  let identifiers: string[];
  let withLinks: boolean;
  if (step === "count") {
    const pasted = fields["identifiers"];
    if (typeof pasted !== "string" || (fields["with_links"] !== undefined && fields["with_links"] !== "yes")) return notFound(res);
    const pieces = piecesOf(pasted);
    if (pieces.length === 0) return stop(422, "said", { says: ADD_WORDS.empty });
    // More than 5,000 is refused here with its figure, before any call, and nothing is kept (never cut to the first 5,000).
    if (pieces.length > MAX) return stop(422, "said", { says: ADD_WORDS.tooMany(pieces.length) });
    identifiers = [pasted];
    withLinks = fields["with_links"] === "yes";
  } else {
    const list = req.session.addList;
    if (list === undefined || list.caseId !== caseId) return notFound(res);
    identifiers = list.identifiers;
    withLinks = list.withLinks;
  }
  const conduit = await conduitAs(req, () => stop(502, "said", { says: ADD_WORDS.failed }));
  if (conduit === undefined) return;
  const reply = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "working-set", "add-by-identifiers"), json: { identifiers, confirm: step === "add", with_links: withLinks } });
  if (reply === undefined || reply.status >= 500) return stop(502, "said", { says: ADD_WORDS.failed });
  if (reply.status === 401) {
    delete req.session.addList;
    return ended(res);
  }
  const answer = reply.json as { received?: unknown } | undefined;
  if (reply.status === 413) return stop(422, "said", { says: ADD_WORDS.tooMany(typeof answer?.received === "number" ? answer.received : MAX + 1) });
  const cap = reply.status === 409 ? capOf(reply.json) : undefined;
  if (cap !== undefined) return stop(409, "cap", { says: cap });
  // The route needs the right to investigate: that refusal is said as the right, not the Editor level (REQ-044; the N1 to N3 review, F2).
  const wantsRight = (reply.json as { detail?: { error?: unknown } } | undefined)?.detail?.error === "right_required";
  if (reply.status === 403) return stop(403, "said", { says: wantsRight ? ADD_WORDS.rightNeeded : ADD_WORDS.editorNeeded });
  if (reply.status >= 400) {
    delete req.session.addList;
    return notFound(res);
  }
  const counts = countsOf(reply.json);
  if (counts === undefined) return stop(502, "said", { says: ADD_WORDS.failed });
  if (step === "count") {
    req.session.addList = { caseId, identifiers, withLinks, said: countsSaid(counts), records: recordsOf(counts) };
    res.redirect(303, addHref(caseId, true));
    return;
  }
  delete req.session.addList;
  res.redirect(303, liveHref(caseId));
}

export const addByListPage: PageModule = {
  id: "working-set-add",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await addPost(req, res);
    else await addGet(req, res);
  },
};
