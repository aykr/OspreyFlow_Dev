/**
 * The Submitted data tab, a page of the GOV.UK tree (FC11 step 3b; R94; the final prototype's `submitted` screen; ADR-152 decisions 6, 7
 * and 12; FUNCTIONS row `submitted-data`; scenario SD):
 *
 *   GET  /cases/submitted?case=<id>[&state=<added|verified|merged>][&verified=<item>]   the case's submitted items and where each stands
 *   GET  /cases/submitted?case=<id>&verify=<item>                                       the page that asks for the verifier's reason
 *   POST /cases/submitted                                                               (`case`, `item`, `comment`, `content`, with the
 *                                                                                       anti-forgery token) one *Verify*, then a 303
 *
 * Every read and write is made as the person and the Conduit authorises each (rules 3 and 4): the page draws what the routes send this
 * reader and decides nothing. In order, each once: the case (`GET /v1/investigations/{id}`, its own gate, first), the reader's list (their
 * level on it), the case's submitted list, who they are (`GET /v1/me`, to tell their own items) and their rights (`GET /v1/me/rights`).
 * *Verify* is offered where its route would take it, as words only (a hand post is refused all the same, and said): another person's
 * Added item, to a holder of `verify_submitted` at Editor or above. The adder's own is said, "Another analyst verifies it"; the right not
 * held is said once (REQ-044). What the page answers:
 *  - the case's read or the list refused (any 4xx but a 401), a query not the page's, a state not one of the three, an item not in the
 *    list (hidden, missing or another case's: the route's reader filter decides), and a post not exactly its four fields: the 404 page;
 *  - a 401: the Studio's words, to sign in again;
 *  - the Conduit failing, not answering, or answering what the strict reader refuses: could not be read (a 502), never an empty list
 *    (rule 2);
 *  - a post the route refuses: said in the page's words with nothing done (no comment or too long, the box kept with the words typed; the
 *    item changed, the reader's own, no longer Added, the right, the level).
 * GET and POST only; the GOV.UK tree's alone.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { investigationOf, listingsOf } from "./views/casesWords.js";
import { caseHref } from "./views/casesWords.js";
import { rightsOf } from "./views/reportsNav.js";
import { refusalWords } from "./views/studioWords.js";
import { STATES, SUBMITTED_WORDS as W, accountOf, rowsOf, submittedHref, whenOf } from "./views/submittedWords.js";
import type { SubmittedRow, SubmittedState } from "./views/submittedWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

const VIEW = "submitted";
const COMMENT_MOST = 2000;

function ended(res: Response): void {
  res.status(401).render(VIEW, { title: W.unreadable, words: W, view: { kind: "ended" }, ended: refusalWords(401, undefined, "") });
}

function unreadable(res: Response, caseId: string, status = 502): void {
  res.status(status).render(VIEW, { title: W.unreadable, words: W, view: { kind: "unreadable", toCase: caseHref(caseId) } });
}

async function conduitAs(req: Request, failed: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    failed(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: submitted data: the person's access could not be prepared (502)");
    failed();
    return undefined;
  }
}

/** A query value named once, as a plain value; `undefined` when absent, `false` when it is there and not plain. */
function once(value: unknown): string | undefined | false {
  if (value === undefined) return undefined;
  return plain(value) ? value : false;
}

interface Read {
  name: string;
  rows: SubmittedRow[];
  me: string;
  mayVerify: boolean;
  holdsRight: boolean;
}

/** The page's five reads, in order, each once; `undefined` once the page has answered. */
async function readAll(res: Response, conduit: Conduit, caseId: string): Promise<Read | undefined> {
  const bodies: unknown[] = [];
  for (const [path, refusalIs] of [
    [v1("investigations", caseId), "not-found"],
    [v1("investigations"), "unreadable"],
    [v1("investigations", caseId, "submissions"), "not-found"],
    [v1("me"), "unreadable"],
    [v1("me", "rights"), "unreadable"],
  ] as const) {
    const reply = await ask(conduit, { path });
    if (reply?.status === 401) return void ended(res);
    if (reply !== undefined && refusalIs === "not-found" && refused(reply)) return void notFound(res);
    if (reply === undefined || reply.status !== 200) return void unreadable(res, caseId);
    bodies.push(reply.json);
  }
  const [investigation, list, submissions, me, rights] = bodies;
  const found = investigationOf(investigation);
  const listed = listingsOf(list)?.find((row) => row.id === caseId);
  const rows = rowsOf(submissions);
  const account = accountOf(me);
  const held = rightsOf(rights);
  if (found === undefined || found.id !== caseId || listed === undefined || rows === undefined || account === undefined || held === undefined) {
    return void unreadable(res, caseId);
  }
  const holdsRight = held.has("verify_submitted");
  return { name: found.name, rows, me: account, holdsRight, mayVerify: holdsRight && listed.level !== "viewer" };
}

function rowView(caseId: string, row: SubmittedRow, read: Read): Record<string, unknown> {
  const kind = W.kinds[row.kind] ?? W.kinds["node"] ?? "Item";
  const rejected = row.state === "added" && row.rejectedReason !== null;
  const mine = row.addedBy === read.me;
  return {
    label: row.label,
    what: W.kindAndType(kind, row.type),
    addedBy: W.addedBy(row.addedByName, whenOf(row.addedAt)),
    state: rejected ? W.states.rejected : W.states[row.state],
    notes: [
      ...(row.verifiedByName && row.verifiedComment ? [W.verifiedBy(row.verifiedByName, row.verifiedComment)] : []),
      ...(rejected && row.rejectedByName && row.rejectedReason ? [W.rejectedBy(row.rejectedByName, row.rejectedReason)] : []),
      ...(row.state === "merged" && row.mergedByName ? [W.mergedBy(row.mergedByName)] : []),
    ],
    verifyHref: row.state === "added" && !mine && read.mayVerify ? submittedHref(caseId, `&verify=${encodeURIComponent(row.itemId)}`) : undefined,
    another: row.state === "added" && mine ? W.anotherVerifies : undefined,
  };
}

async function submittedGet(req: Request, res: Response): Promise<void> {
  const keys = Object.keys(req.query);
  const caseId = once(req.query["case"]);
  const state = once(req.query["state"]);
  const verify = once(req.query["verify"]);
  const done = once(req.query["verified"]);
  const allowed = new Set(["case", "state", "verify", "verified"]);
  if (typeof caseId !== "string" || state === false || verify === false || done === false || keys.some((k) => !allowed.has(k))) return notFound(res);
  if (state !== undefined && !(STATES as readonly string[]).includes(state)) return notFound(res);
  const conduit = await conduitAs(req, (status) => unreadable(res, caseId, status));
  if (conduit === undefined) return;
  const read = await readAll(res, conduit, caseId);
  if (read === undefined) return;
  if (verify !== undefined) {
    const row = read.rows.find((r) => r.itemId === verify);
    if (row === undefined) return notFound(res);
    return askPage(res, caseId, row, 200);
  }
  const shown = state === undefined ? read.rows : read.rows.filter((r) => r.state === (state as SubmittedState));
  const verifiedNow = done !== undefined ? read.rows.find((r) => r.itemId === done && r.state === "verified") : undefined;
  res.render(VIEW, {
    title: W.title(read.name),
    words: W,
    view: {
      kind: "list",
      done: verifiedNow ? W.verified(verifiedNow.label) : undefined,
      needsRight: !read.holdsRight,
      filters: [
        { text: W.all(read.rows.length), href: submittedHref(caseId), current: state === undefined },
        ...STATES.map((s) => ({ text: W.filter(s, read.rows.filter((r) => r.state === s).length), href: submittedHref(caseId, `&state=${s}`), current: state === s })),
      ],
      rows: shown.map((r) => rowView(caseId, r, read)),
      empty: read.rows.length === 0 ? W.none : shown.length === 0 ? W.noneInState : undefined,
      toCase: caseHref(caseId),
    },
  });
}

/** The asking page: what is verified, the reason's box, the token kept; with a problem said where a post was refused for its words. */
function askPage(res: Response, caseId: string, row: SubmittedRow, status: number, problem?: string, typed = ""): void {
  res.status(status).render(VIEW, {
    title: problem ? `Error: ${W.askTitle}` : W.askTitle,
    words: W,
    view: {
      kind: "ask",
      heading: W.askHeading(row.label),
      hint: W.commentHint(row.addedByName),
      caseId,
      itemId: row.itemId,
      content: row.content,
      typed,
      problem,
      toList: submittedHref(caseId),
    },
  });
}

function refusal(res: Response, caseId: string, status: number, text: string): void {
  res.status(status).render(VIEW, { title: W.failed, words: W, view: { kind: "refused", text, toList: submittedHref(caseId), toCase: caseHref(caseId) } });
}

/** The post's fields: exactly `case`, `item`, `comment` and `content` (the anti-forgery token aside), the first two plain. */
function verifyFields(body: unknown): { caseId: string; itemId: string; comment: string; content: string } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const fields = body as Record<string, unknown>;
  const names = Object.keys(fields).filter((k) => k !== "_csrf").sort();
  if (names.join(",") !== "case,comment,content,item") return undefined;
  const { case: caseId, item: itemId, comment, content } = fields;
  if (!plain(caseId) || !plain(itemId) || typeof comment !== "string" || typeof content !== "string") return undefined;
  return { caseId, itemId, comment, content };
}

/** The route's refusal code, from `{"detail": {"error": …}}`. */
function codeOf(reply: Reply): string | undefined {
  const detail = typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>)["detail"] : undefined;
  const code = typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>)["error"] : undefined;
  return typeof code === "string" ? code : undefined;
}

async function submittedPost(req: Request, res: Response): Promise<void> {
  const fields = Object.keys(req.query).length === 0 ? verifyFields(req.body) : undefined;
  if (fields === undefined) return notFound(res);
  const { caseId, itemId, comment, content } = fields;
  const conduit = await conduitAs(req, (status = 502) => refusal(res, caseId, status, W.failed));
  if (conduit === undefined) return;
  const reply = await ask(conduit, {
    method: "POST",
    path: v1("investigations", caseId, "submissions", itemId, "verify"),
    json: { comment, content },
  });
  if (reply === undefined) return refusal(res, caseId, 502, W.failed);
  if (reply.status === 401) return ended(res);
  if (reply.status === 200) {
    res.redirect(303, submittedHref(caseId, `&verified=${encodeURIComponent(itemId)}`));
    return;
  }
  const code = codeOf(reply);
  const detail = (reply.json as { detail?: unknown } | undefined)?.detail;
  // The verify right, named; the case's Editor gate (`_authorize`: its 403 carries words, not a code), said as the level, as the
  // pack pages say it, since the reader may already see the case. Any other 403 (investigate missing, a code none of the routes
  // gives) and a 404: the page that is not there (the FC11 clearance's S1).
  if (reply.status === 403 && code === "right_required" && (detail as { right?: unknown }).right === "verify_submitted") {
    return refusal(res, caseId, 403, W.needsVerifyRight);
  }
  if (reply.status === 403 && typeof detail === "string") return refusal(res, caseId, 403, W.needsEditor);
  if (reply.status === 404 || reply.status === 403) return notFound(res);
  if (reply.status === 422 && (code === "words_required" || code === "too_long")) {
    // The box kept, with the words typed: the row is read again for its label and its adder, as the person.
    const again = await ask(conduit, { path: v1("investigations", caseId, "submissions") });
    const row = again?.status === 200 ? rowsOf(again.json)?.find((r) => r.itemId === itemId) : undefined;
    if (row === undefined) return refusal(res, caseId, 422, code === "words_required" ? W.commentRequired : W.commentTooLong);
    return askPage(res, caseId, row, 422, code === "words_required" ? W.commentRequired : W.commentTooLong, comment.slice(0, COMMENT_MOST + 1));
  }
  if (reply.status === 409 && code === "changed_since_read") return refusal(res, caseId, 409, W.changed);
  if (reply.status === 409 && code === "own_item") return refusal(res, caseId, 409, W.ownItem);
  if (reply.status === 409 && code === "wrong_state") return refusal(res, caseId, 409, W.notWaiting);
  if (refused(reply)) return refusal(res, caseId, reply.status, W.failed);
  return refusal(res, caseId, 502, W.failed);
}

export const submittedPage: PageModule = {
  id: "submitted-data",
  path: "/cases/submitted",
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await submittedPost(req, res);
    else await submittedGet(req, res);
  },
};
