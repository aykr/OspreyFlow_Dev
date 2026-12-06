/**
 * A case's brief written by form, a part of the cases page of the GOV.UK tree (slice GR1g1; ADR-128; ADR-152 decisions 1, 4, 5, 6 and 12;
 * FUNCTIONS row `cases-and-views`; scenario CS's rows CS86 to CS100):
 *
 *   GET  /cases?case=<id>&brief=1                the brief's page: the case, its brief, the list (the reader's level) and the rights, once
 *                                                each; the forms for the case's Author holding `work_cases`
 *   GET  /cases?case=<id>&brief=1&change=<req>   one requirement's change form
 *   GET  /cases?case=<id>&brief=1&remove=<req>   the page that asks before a requirement is removed
 *   POST /cases (`action` brief-priority, brief-add, brief-change, brief-remove or brief-status, with `case`, and `requirement` for one)
 *                                                one call, then a `303` back to the brief's page
 *
 * **In the case's own row's query**, as the settings page is (`&settings=1`, slice GR1f1), not a path of its own: `FUNCTIONS.yaml` holds
 * the inventory's fifty rows, and a tree serves one page for each (`pages.ts`), so a page at `/cases/brief` would need a row the inventory
 * does not have. `cases.ts` hands the address and the posts to this module and draws nothing of it.
 *
 * It reads and writes as the person (`conduit.ts`), with their bearer and nothing of the browser's. **The forms are an offer, never the
 * control**: they are drawn for the case's Author holding `work_cases` (R90) (the list's level, `GET /v1/me/rights`); every write asks the
 * route, whose right (`WORK_CASES`) and Author gate decide. **The status is the person's own act** (rule 5): the page suggests none.
 * **A write is post, then `303` to a `GET`**; the call's body is built field by field (`briefCallOf`): `{text}` or `{status}`, never the
 * anti-forgery token, which the route's `extra="forbid"` would refuse. What was done is held in the session for the page to say once.
 *
 * What it answers: an address or a post that is none of the page's: the 404 page of a path nothing serves, and nothing is asked; a
 * refused read of the case or the brief, and a write refused for the case: the same 404 page; a write's 403 (the right, or below
 * Author): "Only the case's Authors can change its brief." (a 403); a text empty (for a requirement) or over 2,000 characters: said in
 * the route's own sentence before anything is sent, the text kept; the route's own refusals (`requirement_not_found`,
 * `too_many_requirements`, `invalid_brief_text`): their sentence as given, the text kept; a 401: sign in again; a write that fails or is
 * not answered: nothing has changed (a 502); a read that fails or cannot be read: could not be read (a 502).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain, refused } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import { caseLabel } from "@ospreyflow/glass-shared";

import { briefOf, caseBriefHref, caseHref } from "./views/casesWords.js";
import type { RequirementRow } from "./views/casesWords.js";
import {
  ATTACH_KINDS,
  BRIEF_WORDS,
  MAX_ATTACHMENTS,
  MAX_REQUIREMENTS,
  attachedOf,
  briefCallOf,
  briefPostOf,
  caseNameOf,
  choicesOf,
  levelOf,
  listPath,
  mayShare,
  routeSentence,
  textProblem,
} from "./views/caseBriefWords.js";
import type { AttachKind, BriefPost, Choice, Done } from "./views/caseBriefWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** The brief's last write done, for the case it was done in (slice GR1g1): said once, then forgotten. */
    briefDone?: { caseId: string; done: Done };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The brief's page drawn again after a post: its status, the field the problem is about, its sentence, and what was typed. */
interface Over {
  status: number;
  problem: string;
  /** The field's id, which the error summary links to and the problem is said beside. */
  field: string;
  typed: string;
}

const context = (caseId: string, view: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: BRIEF_WORDS.title,
  page: "cases",
  words: BRIEF_WORDS,
  caseHref: caseHref(caseId),
  briefHref: caseBriefHref(caseId),
  view,
  ...extra,
});

const ended = (res: Response, caseId: string): void => void res.status(401).render("case-brief", context(caseId, { kind: "ended" }, { ended: refusalWords(401, undefined, "") }));
const unreadable = (res: Response, caseId: string, status = 502): void => void res.status(status).render("case-brief", context(caseId, { kind: "unreadable" }));
const writeFailed = (res: Response, caseId: string, status = 502): void =>
  void res.status(status).render("case-brief", context(caseId, { kind: "write-failed" }, { title: BRIEF_WORDS.writeFailedTitle }));
const notAuthor = (res: Response, caseId: string): void => void res.status(403).render("case-brief", context(caseId, { kind: "not-author" }));

async function conduitAs(req: Request, unable: (status?: number) => void): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) {
    unable(503);
    return undefined;
  }
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: brief: the person's access could not be prepared (502)");
    unable();
    return undefined;
  }
}

type Mode =
  | { kind: "page" }
  | { kind: "change"; requirement: string }
  | { kind: "remove"; requirement: string }
  /** A requirement's attach page (slice GR1g2): the kind first, then one thing of it from that kind's own list. */
  | { kind: "attach"; requirement: string; attachKind: AttachKind | undefined };

/** The brief's page, read afresh: the case and its brief (each refused is the 404 page), the list and the rights. */
async function drawBrief(req: Request, res: Response, conduit: Conduit, caseId: string, mode: Mode, over?: Over): Promise<void> {
  const bodies: unknown[] = [];
  for (const [path, gate] of [
    [v1("investigations", caseId), true],
    [v1("investigations", caseId, "brief"), true],
    [v1("investigations"), false],
  ] as [string, boolean][]) {
    const reply = await ask(conduit, { path });
    if (reply?.status === 401) return ended(res, caseId);
    if (reply !== undefined && gate && refused(reply)) return notFound(res);
    if (reply?.status !== 200) return unreadable(res, caseId);
    bodies.push(reply.json);
  }
  const named = caseNameOf(bodies[0]);
  const brief = briefOf(bodies[1]);
  const level = levelOf(caseId, bodies[2]);
  if (named === undefined || brief === undefined || level === undefined) return unreadable(res, caseId);
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights?.status === 401) return ended(res, caseId);
  const share = rights?.status === 200 ? mayShare(rights.json) : undefined;
  const author = level === "author" && share === true;
  const requirements: RequirementRow[] = brief.kind === "brief" ? brief.requirements : [];
  const attached = attachedOf(bodies[1]);
  const priority = brief.kind === "brief" ? (brief.priority ?? "") : "";

  // A requirement's own page for one this brief does not hold: the route's own sentence, on the brief's page (a 404).
  let target: RequirementRow | undefined;
  let problem = over;
  if (mode.kind !== "page") {
    const wanted = mode.requirement;
    target = requirements.find((r) => r.id === wanted);
    if (target === undefined) {
      problem ??= { status: 404, problem: BRIEF_WORDS.notInBrief, field: "brief-requirements", typed: "" };
      mode = { kind: "page" };
    }
  }
  const done = req.session.briefDone;
  let said: string | undefined;
  if (done !== undefined && done.caseId === caseId && over === undefined) {
    said = BRIEF_WORDS.done[done.done];
    delete req.session.briefDone;
  }
  // The attach page: at ten (counting what this reader may read, as the route counts) nothing is offered; with a kind chosen, that kind's
  // own list is read, as the person, and no other.
  let attach: { kind: AttachKind | undefined; kinds: (Choice & { id: string; checked: boolean })[]; choices: (Choice & { id: string })[] | undefined; unread: boolean; full: boolean } | undefined;
  if (mode.kind === "attach" && target !== undefined) {
    const chosen = mode.attachKind;
    const full = (attached.get(target.id) ?? []).length >= MAX_ATTACHMENTS;
    let choices: (Choice & { id: string })[] | undefined;
    let unread = false;
    if (chosen !== undefined && author && !full) {
      const listed = await ask(conduit, { path: v1(...listPath(chosen, caseId)) });
      if (listed?.status === 401) return ended(res, caseId);
      const read = listed?.status === 200 ? choicesOf(chosen, listed.json) : undefined;
      if (read === undefined) unread = true;
      else choices = read.map((c, i) => ({ ...c, id: `attach-thing-${i + 1}` }));
    }
    attach = {
      kind: chosen,
      kinds: ATTACH_KINDS.map((k, i) => ({ value: k, label: BRIEF_WORDS.kindWords[k], id: `attach-kind-${i + 1}`, checked: k === chosen })),
      choices,
      unread,
      full,
    };
  }
  // At twenty there is no add box to link to or keep the text in: the summary links to the section that says why.
  if (problem?.field === "brief-add" && requirements.length >= MAX_REQUIREMENTS) problem = { ...problem, field: "add" };
  const typedFor = (field: string, kept: string): string => (problem !== undefined && problem.field === field ? problem.typed : kept);
  res.status(problem?.status ?? 200).render(
    "case-brief",
    context(
      caseId,
      {
        kind: mode.kind,
        name: caseLabel(named),
        author,
        rightsUnread: level === "author" && share === undefined,
        priority,
        priorityTyped: typedFor("brief-priority", priority),
        requirements: requirements.map((r, i) => {
          const things = attached.get(r.id) ?? [];
          return {
            ...r,
            number: i + 1,
            changeHref: `${caseBriefHref(caseId)}&change=${encodeURIComponent(r.id)}`,
            removeHref: `${caseBriefHref(caseId)}&remove=${encodeURIComponent(r.id)}`,
            attachHref: `${caseBriefHref(caseId)}&attach=${encodeURIComponent(r.id)}`,
            things: things.map((t) => ({ ...t, said: BRIEF_WORDS.attachedItem(BRIEF_WORDS.kindWords[t.kind], t.title) })),
            thingsFull: things.length >= MAX_ATTACHMENTS,
          };
        }),
        full: requirements.length >= MAX_REQUIREMENTS,
        addTyped: typedFor("brief-add", ""),
        target: target === undefined ? undefined : { ...target, typed: typedFor("brief-change", target.text) },
        attach,
        attachPlural: attach?.kind === undefined ? undefined : BRIEF_WORDS.kindPlural[attach.kind],
      },
      {
        caseId,
        said,
        problem,
        title:
          problem !== undefined
            ? `${BRIEF_WORDS.errorPrefix} ${BRIEF_WORDS.title}`
            : mode.kind === "remove"
              ? BRIEF_WORDS.removeTitle
              : mode.kind === "change"
                ? BRIEF_WORDS.changeTitle
                : mode.kind === "attach"
                  ? BRIEF_WORDS.attachTitle
                  : BRIEF_WORDS.title,
      },
    ),
  );
}

/** `GET /cases?case=<id>&brief=1` and its two requirement pages: `cases.ts` has checked the case and `brief`; this checks the rest. */
export async function briefGet(req: Request, res: Response, caseId: string): Promise<void> {
  const change = req.query["change"];
  const remove = req.query["remove"];
  const attach = req.query["attach"];
  const kind = req.query["kind"];
  const extra = Object.keys(req.query).filter((key) => !["case", "brief", "change", "remove", "attach", "kind"].includes(key));
  const named = [change, remove, attach].filter((value) => value !== undefined);
  if (extra.length > 0 || named.length > 1 || named.some((value) => !plain(value))) return notFound(res);
  // A kind, once, one of the route's four, and only on a requirement's attach page.
  if (kind !== undefined && (attach === undefined || !ATTACH_KINDS.some((k) => k === kind))) return notFound(res);
  const conduit = await conduitAs(req, (status) => unreadable(res, caseId, status));
  if (conduit === undefined) return;
  const mode: Mode = plain(change)
    ? { kind: "change", requirement: change }
    : plain(remove)
      ? { kind: "remove", requirement: remove }
      : plain(attach)
        ? { kind: "attach", requirement: attach, attachKind: kind as AttachKind | undefined }
        : { kind: "page" };
  await drawBrief(req, res, conduit, caseId, mode);
}

/** Whether a post to `/cases` is one of the brief's forms (its `action`), for `cases.ts` to hand it here. */
export const isBriefPost = (body: unknown): boolean =>
  typeof body === "object" && body !== null && typeof (body as Record<string, unknown>)["action"] === "string" && ((body as Record<string, unknown>)["action"] as string).startsWith("brief-");

const fieldOf = (post: BriefPost): string =>
  post.action === "brief-priority" ? "brief-priority" : post.action === "brief-add" ? "brief-add" : post.action === "brief-change" ? "brief-change" : post.action === "brief-attach" ? "attach" : "brief-requirements";
const modeOf = (post: BriefPost): Mode =>
  post.action === "brief-change"
    ? { kind: "change", requirement: post.requirement as string }
    : post.action === "brief-attach"
      ? { kind: "attach", requirement: post.requirement as string, attachKind: post.kind }
      : { kind: "page" };

/** One of the brief's forms: one call, then a `303` back to the brief's page. */
export async function briefPost(req: Request, res: Response): Promise<void> {
  const post = briefPostOf(req.body);
  if (post === undefined) return notFound(res);
  const { caseId } = post;
  const conduit = await conduitAs(req, (status) => writeFailed(res, caseId, status));
  if (conduit === undefined) return;
  // What was typed is wrong: the page again, the route's own sentence, the text kept, and nothing sent (never cut: rule 2).
  const problem = textProblem(post);
  if (problem !== undefined) return drawBrief(req, res, conduit, caseId, modeOf(post), { status: 422, problem, field: fieldOf(post), typed: post.text });
  // An attach with nothing chosen: its page again, said, and nothing sent.
  if (post.action === "brief-attach" && post.attachment === undefined) return drawBrief(req, res, conduit, caseId, modeOf(post), { status: 422, problem: BRIEF_WORDS.chooseOne, field: "attach", typed: "" });

  const call = briefCallOf(post);
  const reply = await ask(conduit, { method: call.method, path: v1("investigations", caseId, ...call.segments), ...(call.json === undefined ? {} : { json: call.json }) });
  if (reply === undefined || reply.status >= 500) return writeFailed(res, caseId);
  if (reply.status === 401) return ended(res, caseId);
  if (reply.status >= 200 && reply.status < 300) {
    req.session.briefDone = { caseId, done: call.done };
    res.redirect(303, caseBriefHref(caseId));
    return;
  }
  if (reply.status === 403) return notAuthor(res, caseId);
  const sentence = routeSentence(reply.json);
  // No level, another unit, no such case: a page that is not there.
  // A thing that does not exist and one the Author may not read are the route's one sentence, on the attach page.
  if (reply.status === 404 && sentence?.error !== "requirement_not_found" && sentence?.error !== "attachment_not_found") return notFound(res);
  const over = { status: reply.status, field: fieldOf(post), typed: post.text };
  if (sentence !== undefined) return drawBrief(req, res, conduit, caseId, sentence.error === "requirement_not_found" ? { kind: "page" } : modeOf(post), { ...over, problem: sentence.detail });
  // A refusal with no sentence of the route's (FastAPI's own 422): the page's words.
  return drawBrief(req, res, conduit, caseId, modeOf(post), { ...over, problem: BRIEF_WORDS.refused });
}
