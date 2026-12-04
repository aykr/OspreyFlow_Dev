/**
 * Defining a new link type, a page of its own that works with scripts off (batch 2, 0.7.5: the owner's ruling of 1 December 2026, build
 * the four functions that had no page; backlog B11; ruling R9: the form asks for its name and its "from" and "to" entity types; FUNCTIONS
 * row `inspector-define-link-type`, ADR-090):
 *
 *   GET  /cases/link-types?case=<id>                     the case's link types (`GET .../link-types`), in plain words, and the way to
 *                                                        define one, offered to an Editor or Author holding `propose_types`
 *   GET  /cases/link-types?case=<id>&new=1[&link=<id>]   the form: its name in plain words, its from and to entity types (the ontology's,
 *                                                        `GET /v1/ontology`) and why no type fits. Opened from a link, its ends' types
 *                                                        are chosen already, from the one read of the link's ends (see below)
 *   POST /cases/link-types?case=<id>                     `label`, `from`, `to`, `reason` and the anti-forgery token: checked here, then
 *                                                        one `POST .../link-types` with the route's own fields, then a 303 to the list,
 *                                                        which says what was done once (REQ-020)
 *
 * Every read is the person's, each once (rules 3 and 4): the case's gate first (`GET /v1/investigations/{id}`; refused is the 404 page of
 * a path nothing serves and nothing more is asked), then `GET /v1/me/rights` and the reader's case list (their level). The page offers the
 * form only to an Editor or Author holding `propose_types`, as the route takes it (`InvestigationEditorDep`, `require_right`), and tells
 * anyone else which they lack (REQ-044); the route refuses them all the same, and its 403 is said the same way.
 *
 * **The read of one link's ends** does not exist in the Conduit: `views/linkTypesWords.ts` writes its answer's shape (`LinkEnds`), and
 * this page is built to it against a recorded answer. Until the security batch builds the route with its access-control test (and
 * ADR-152 decision 11 gains its row), the Conduit answers it 404, and the page says what it says for a link it may not read: the ends
 * could not be filled in, and the form stands. The link's id is used for that one read and never put in the form.
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ConduitUnreachable, conduitFor, v1 } from "./conduit.js";
import type { Call, Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseNameOf } from "./views/liveGraphWords.js";
import { editsIn } from "./views/matchStrictnessWords.js";
import { LINK_TYPES_WORDS as W, MAX_REASON_CHARS, caseTypesOf, entityTypeNamesOf, linkEndsOf, refusalOf, storedNameOf } from "./views/linkTypesWords.js";
import { NOT_FOUND } from "./views/notFoundWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** Batch 2: what the last proposal did, said once by the list of the case it was made in. */
    linkTypeSaid?: { caseId: string; says: string };
  }
}

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

export const PATH = "/cases/link-types";
const plain = (value: unknown): value is string => typeof value === "string" && value !== "" && value !== "." && value !== ".." && !value.includes("/") && value.length <= 200;
const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const newHref = (caseId: string): string => `${listHref(caseId)}&new=1`;
const graphHref = (caseId: string): string => `/cases/graph?case=${encodeURIComponent(caseId)}`;

/** Whether a reader may define a link type here: `propose_types` and an Editor's or Author's level; `undefined` when unread. */
export type May = "yes" | "no-right" | "no-level";

async function readAs(conduit: Conduit, call: Call): Promise<Reply | "unreachable"> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return "unreachable";
    throw error;
  }
}

type Outcome = { kind: "not-found" } | { kind: "ended" } | { kind: "unreadable" };
const isOutcome = (value: unknown): value is Outcome => typeof value === "object" && value !== null && "kind" in value && typeof (value as Outcome).kind === "string" && !("reply" in value);

/** A read's reply, or how the page ends: a 401 is sign in again, a 403 or 404 the 404 page, anything else could not be read. */
function settled(reply: Reply | "unreachable"): { reply: Reply } | Outcome {
  if (reply === "unreachable") return { kind: "unreadable" };
  if (reply.status === 401) return { kind: "ended" };
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status !== 200) return { kind: "unreadable" };
  return { reply };
}

/** What a reader may do here, from their rights and their level on the case, each read once; and whether they hold the right to
 * investigate, which the case's list of link types needs (its route's gate; the sweep, B8S1). */
async function mayOf(conduit: Conduit, caseId: string): Promise<{ may: May; investigates: boolean } | Outcome> {
  const rights = settled(await readAs(conduit, { path: v1("me", "rights") }));
  if (isOutcome(rights)) return rights.kind === "not-found" ? { kind: "unreadable" } : rights;
  const held = (rights.reply.json as { rights?: unknown } | null)?.rights;
  if (!Array.isArray(held)) return { kind: "unreadable" };
  const investigates = held.includes("investigate");
  if (!held.includes("propose_types")) return { may: "no-right", investigates };
  const listed = settled(await readAs(conduit, { path: v1("investigations") }));
  if (isOutcome(listed)) return listed.kind === "not-found" ? { kind: "unreadable" } : listed;
  const edits = editsIn(listed.reply.json, caseId);
  if (edits === undefined) return { kind: "unreadable" };
  return { may: edits ? "yes" : "no-level", investigates };
}

interface Typed {
  label: string;
  from: string[];
  to: string[];
  reason: string;
}
const EMPTY: Typed = { label: "", from: [], to: [], reason: "" };

interface Problems {
  label?: string;
  from?: string;
  to?: string;
  reason?: string;
  page?: string;
}

function render(res: Response, status: number, title: string, view: Record<string, unknown>): void {
  res.status(status).render("link-types", { title, page: "link-types", words: W, view });
}

async function conduitAs(req: Request): Promise<Conduit | undefined> {
  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return undefined;
  try {
    return await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    return undefined;
  }
}

function ending(res: Response, caseId: string, outcome: Outcome): void {
  if (outcome.kind === "not-found") return void res.status(404).render("error", { ...NOT_FOUND });
  if (outcome.kind === "ended") return render(res, 401, W.unreadable, { kind: "ended", ended: refusalWords(401, undefined, ""), toGraph: graphHref(caseId) });
  render(res, 502, W.unreadable, { kind: "unreadable", toGraph: graphHref(caseId) });
}

/** The case's list of link types, offered when the reader's rights are read to hold the right to investigate (its route's gate; the
 * sweep, B8S1); not offered when they cannot be read. One read, made only when a post's form is drawn again. */
async function listFor(conduit: Conduit, caseId: string): Promise<string | undefined> {
  const rights = settled(await readAs(conduit, { path: v1("me", "rights") }));
  if (isOutcome(rights)) return undefined;
  const held = (rights.reply.json as { rights?: unknown } | null)?.rights;
  return Array.isArray(held) && held.includes("investigate") ? listHref(caseId) : undefined;
}

/** The form drawn, from the ontology's entity types; `typed` and `problems` when it is drawn again after a post. */
async function drawForm(res: Response, conduit: Conduit, caseId: string, caseName: string, status: number, typed: Typed, problems: Problems, said?: string, toList?: string): Promise<void> {
  const ontology = settled(await readAs(conduit, { path: v1("ontology") }));
  if (isOutcome(ontology)) return ending(res, caseId, ontology.kind === "not-found" ? { kind: "unreadable" } : ontology);
  const types = entityTypeNamesOf(ontology.reply.json);
  if (types === undefined) return ending(res, caseId, { kind: "unreadable" });
  const items = (chosen: string[]) => types.map((t) => ({ value: t, text: t, checked: chosen.includes(t) }));
  const errors = (["label", "from", "to", "reason"] as const).filter((f) => problems[f]).map((f) => ({ text: problems[f] as string, href: f === "from" || f === "to" ? `#${f}` : `#${f}` }));
  const hasError = errors.length > 0 || problems.page !== undefined;
  render(res, status, `${hasError ? `${W.errorPrefix} ` : ""}${W.newTitle}`, {
    kind: "form",
    caseName,
    action: listHref(caseId),
    typed,
    from: items(typed.from),
    to: items(typed.to),
    problems,
    errors,
    said,
    // The case's list of link types needs the right to investigate: offered only when the reader's rights were read to hold it.
    toList,
    toGraph: graphHref(caseId),
  });
}

async function linkTypesGet(req: Request, res: Response): Promise<void> {
  const { case: caseId, new: asked, link } = req.query as Record<string, unknown>;
  if (!plain(caseId) || Object.keys(req.query).some((k) => !["case", "new", "link"].includes(k))) return void res.status(404).render("error", { ...NOT_FOUND });
  if (asked !== undefined && asked !== "1") return void res.status(404).render("error", { ...NOT_FOUND });
  if (link !== undefined && (asked !== "1" || !plain(link))) return void res.status(404).render("error", { ...NOT_FOUND });
  const conduit = await conduitAs(req);
  if (conduit === undefined) return render(res, 503, W.unreadable, { kind: "unreadable", toGraph: graphHref(caseId) });
  const gate = settled(await readAs(conduit, { path: v1("investigations", caseId) }));
  if (isOutcome(gate)) return ending(res, caseId, gate);
  const caseName = caseNameOf(caseId, gate.reply.json);
  if (caseName === undefined) return ending(res, caseId, { kind: "unreadable" });
  const read = await mayOf(conduit, caseId);
  if (isOutcome(read)) return ending(res, caseId, read);
  const { may, investigates } = read;
  // The case's list of link types is offered only to a holder of the right to investigate (the sweep, B8S1).
  const toList = investigates ? listHref(caseId) : undefined;

  if (asked === "1") {
    if (may === "no-right") return render(res, 403, W.newTitle, { kind: "refused", happened: W.needsRight, todo: W.needsRightTodo, toList, toGraph: graphHref(caseId) });
    if (may === "no-level") return render(res, 403, W.newTitle, { kind: "refused", happened: W.needsEditor, todo: W.needsEditorTodo, toList, toGraph: graphHref(caseId) });
    let typed = EMPTY;
    let said: string | undefined;
    if (typeof link === "string") {
      // The one read of the link's ends (B11; the shape is `LinkEnds`, `views/linkTypesWords.ts`). Missing, hidden or not yet served:
      // the same words, and the form stands with nothing chosen (rule 3: nothing says which).
      const read = await readAs(conduit, { path: v1("investigations", caseId, "links", link, "ends") });
      if (read !== "unreachable" && read.status === 401) return ending(res, caseId, { kind: "ended" });
      const ends = read !== "unreachable" && read.status === 200 ? linkEndsOf(link, read.json) : undefined;
      if (ends !== undefined) {
        typed = { ...EMPTY, from: [ends.from], to: [ends.to] };
        said = W.forLink(ends.from, ends.to);
      } else said = W.linkUnread;
    }
    return drawForm(res, conduit, caseId, caseName, 200, typed, {}, said, toList);
  }

  const held = req.session.linkTypeSaid;
  const done = held !== undefined && held.caseId === caseId ? held.says : undefined;
  if (!investigates) {
    // Without the right the list is not read: which right is said, and what a proposal just did is still said once (a proposal goes
    // back to the list), never the 404 page (REQ-044; the sweep, B8S1).
    if (done !== undefined) delete req.session.linkTypeSaid;
    return render(res, 403, W.listTitle, { kind: "refused", heading: W.listTitle, happened: W.listNeedsRight, todo: "", done, toGraph: graphHref(caseId) });
  }
  const listed = settled(await readAs(conduit, { path: v1("investigations", caseId, "link-types") }));
  if (isOutcome(listed)) return ending(res, caseId, listed);
  const rows = caseTypesOf(listed.reply.json);
  if (rows === undefined) return ending(res, caseId, { kind: "unreadable" });
  if (done !== undefined) delete req.session.linkTypeSaid;
  render(res, 200, W.title(caseName), { kind: "list", heading: W.title(caseName), rows, done, define: may === "yes" ? newHref(caseId) : undefined, toGraph: graphHref(caseId) });
}

/** The form's fields, each in the shape the form sends; `undefined` for any other name or shape. */
function typedOf(body: unknown): Typed | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const posted = body as Record<string, unknown>;
  if (Object.keys(posted).some((k) => !["_csrf", "label", "from", "to", "reason"].includes(k))) return undefined;
  const text = (v: unknown): string | undefined => (v === undefined ? "" : typeof v === "string" ? v : undefined);
  const list = (v: unknown): string[] | undefined => (v === undefined ? [] : typeof v === "string" ? [v] : Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : undefined);
  const label = text(posted["label"]);
  const reason = text(posted["reason"]);
  const from = list(posted["from"]);
  const to = list(posted["to"]);
  if (label === undefined || reason === undefined || from === undefined || to === undefined) return undefined;
  return { label: label.trim(), from, to, reason: reason.trim() };
}

async function linkTypesPost(req: Request, res: Response): Promise<void> {
  const caseId = req.query["case"];
  if (!plain(caseId) || Object.keys(req.query).length !== 1) return void res.status(404).render("error", { ...NOT_FOUND });
  const typed = typedOf(req.body);
  if (typed === undefined) return void res.status(404).render("error", { ...NOT_FOUND });
  const conduit = await conduitAs(req);
  if (conduit === undefined) return render(res, 503, W.unreadable, { kind: "unreadable", toGraph: graphHref(caseId) });
  const gate = settled(await readAs(conduit, { path: v1("investigations", caseId) }));
  if (isOutcome(gate)) return ending(res, caseId, gate);
  const caseName = caseNameOf(caseId, gate.reply.json);
  if (caseName === undefined) return ending(res, caseId, { kind: "unreadable" });

  const problems: Problems = {};
  const name = storedNameOf(typed.label);
  if (typed.label === "") problems.label = W.enterLabel;
  else if (typed.label.length > 48 && name === undefined) problems.label = W.labelLong;
  else if (name === undefined) problems.label = W.labelShort;
  if (typed.from.length === 0) problems.from = W.chooseFrom;
  if (typed.to.length === 0) problems.to = W.chooseTo;
  if (typed.reason === "") problems.reason = W.enterReason;
  else if (typed.reason.length > MAX_REASON_CHARS) problems.reason = W.reasonLong;
  if (Object.keys(problems).length > 0) return drawForm(res, conduit, caseId, caseName, 422, typed, problems, undefined, await listFor(conduit, caseId));

  const sent = await readAs(conduit, {
    method: "POST",
    path: v1("investigations", caseId, "link-types"),
    json: { name, label: typed.label, from_types: typed.from, to_types: typed.to, reason: typed.reason },
  });
  if (sent === "unreachable") return drawForm(res, conduit, caseId, caseName, 502, typed, { page: W.failed }, undefined, await listFor(conduit, caseId));
  if (sent.status === 401) return ending(res, caseId, { kind: "ended" });
  if (sent.status === 200) {
    req.session.linkTypeSaid = { caseId, says: W.proposedSaid(typed.label) };
    return void res.redirect(303, listHref(caseId));
  }
  const body = (typeof sent.json === "object" && sent.json !== null ? sent.json : {}) as { error?: unknown; detail?: unknown };
  if (sent.status === 403) {
    const right = typeof body.detail === "object" && body.detail !== null && (body.detail as { error?: unknown }).error === "right_required";
    return render(res, 403, W.newTitle, { kind: "refused", happened: right ? W.needsRight : W.needsEditor, todo: right ? W.needsRightTodo : W.needsEditorTodo, toList: await listFor(conduit, caseId), toGraph: graphHref(caseId) });
  }
  if (sent.status === 404) return void res.status(404).render("error", { ...NOT_FOUND });
  if (sent.status === 422 && body.error === "proposal_refused" && typeof body.detail === "string") {
    const refusal = refusalOf(body.detail);
    return drawForm(res, conduit, caseId, caseName, 422, typed, refusal.field === "page" ? { page: `${W.notProposed} ${refusal.says}` } : { [refusal.field]: refusal.says }, undefined, await listFor(conduit, caseId));
  }
  return drawForm(res, conduit, caseId, caseName, 502, typed, { page: W.failed }, undefined, await listFor(conduit, caseId));
}

export const linkTypesPage: PageModule = {
  id: "inspector-define-link-type",
  path: PATH,
  methods: ["GET", "POST"],
  trees: ["govuk"],
  handler: (req, res, next) => void (req.method === "POST" ? linkTypesPost(req, res) : linkTypesGet(req, res)).catch(next),
};

/** Whether the graph page offers the way here (batch 2): the same test as the form's, from reads the graph page has made. */
export function offersDefine(held: unknown, listed: unknown, caseId: string): boolean {
  return Array.isArray(held) && held.includes("propose_types") && editsIn(listed, caseId) === true;
}
export const defineHref = newHref;
