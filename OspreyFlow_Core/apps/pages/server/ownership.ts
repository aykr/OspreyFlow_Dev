/**
 * Who ultimately owns or controls an entity, and its due diligence, read-only, a page of the GOV.UK tree (slice GG4h; ADR-109 phases C
 * and F; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row `ownership`; scenario OW):
 *
 *   GET /cases/ownership?case=<id>                               the find form: `GET /v1/me/rights`, then the case's read (its gate)
 *   GET /cases/ownership?case=<id>&q=<words>                     a find: `GET /v1/me/rights`, then one `POST .../suggest`
 *   GET /cases/ownership?case=<id>&node=<id>&type=<type>         one entity: a Person's `GET .../kyc/{id}`; an Organisation's KYC, then
 *       [&threshold=<n>]                                         `GET .../ownership/{id}?threshold=<n>`; an Account's trace alone
 *
 * One page with the case in its query, GR1a's form: a page's path is a plain path and one page is one row in a tree (`pages.ts`,
 * decision 6). Its two forms are `GET` forms, so a find and a threshold are addresses a reader can reload and keep, and nothing here is
 * a write: *Show the structure on the canvas* (`POST .../ownership/{id}/canvas`, Editor, a write of the working set) is GG2f's, and this
 * page never asks it. Neighbourhood risk is the inspector's (GG3d's).
 *
 * It reads through the same door a script's call takes (`conduit.ts`), as the person, with their bearer and nothing of the browser's.
 * The Conduit authorises every read (rules 3 and 4): the trace is walked as the reader reads the graph, so a party they may not see is
 * not in it at all; this page filters nothing after an answer, sorts nothing and works out no share (decision 5). **Which reads it asks
 * is decided by the address**, as the React place decides by the entity it found: a Person gets its due diligence and no trace, an
 * Organisation both, an Account the trace alone, so `kyc_not_applicable` is never asked for. The entity's type is in its address for that
 * reason (one of the three the find offers): a reload has no other way to know it without a read the draft does not name.
 *
 * **Offered to whom** (the brief's question 3 (a)): the case's page links here only when `GET /v1/me/rights` holds `trace_ownership`, the
 * routes' own right; the find form and a find read the rights first and are the 404 page without it (the suggestion asks only
 * `investigate`, which a Data Engineer holds, so without this they would find what the place would then refuse them). The rights are
 * not a gate: every route still checks its own.
 *
 * What the page answers (the brief's questions, every one (a)):
 *  - a `case` (or a `node`) missing, empty, repeated, a dot segment or holding a slash, a `type` that is not one the find offers, a
 *    `q` with a `node`, any value given twice and any name the page has no use for: the page of a path nothing serves (a 404), and
 *    nothing is asked;
 *  - the rights without `trace_ownership`, or a route's 403 `right_required`: a 403 naming the right and saying to ask an administrator
 *    (0.7.5, REQ-044), true of the person whatever the case;
 *  - a route's other 403, or its 404 (no level, another unit, no such case, an entity the reader may not see or that does not exist):
 *    the page of a path nothing serves (a 404), with none of the Conduit's words;
 *  - a find of fewer than 2 characters, or a threshold that is not above 0 and at most 100: the form again (a 422) with the GOV.UK error
 *    summary, the value kept, and nothing sent for it (a find's rights and the case's gate are still read, as for the form);
 *  - the trace's 409 `ownership_too_complex` (or the assessment's, which traces an organisation's owners): its own words (a 409), with no
 *    table, no due diligence and no part of the structure (rule 2);
 *  - a 401 from any call: the Studio's words, to sign in again (a 401);
 *  - the Conduit failing, not answering, any other 4xx, or an answer the page cannot draw from (the strict reader,
 *    `views/ownershipWords.ts`): could not be read (a 502), with no table, no line and no part of one.
 *
 * It is the GOV.UK tree's alone: a service started for the Default tree answers `/cases/ownership` as a path nothing serves. GET is the
 * only method it answers, and it has no script. Its id is the `ownership` row's, whose route stays empty until the function is whole (the
 * canvas action is GG2f's).
 */
import type { Request, Response } from "express";

import { SessionEnded } from "./accessToken.js";
import { ask, notFound, plain } from "./cases.js";
import { conduitFor, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { ForwardSettings } from "./config.js";
import type { PageModule } from "./pages.js";
import { caseGraphHref } from "./views/casesWords.js";
import {
  ENTITY_TYPES,
  OWNERSHIP_WORDS,
  TRACE_OWNERSHIP,
  findView,
  isTheCase,
  kycView,
  mayTrace,
  ownershipHref,
  queryOf,
  suggestBody,
  thresholdOf,
  tooComplexOf,
  traceView,
} from "./views/ownershipWords.js";
import type { EntityType, FindView, KycView, TraceView } from "./views/ownershipWords.js";
import { RIGHT_NEEDED_WORDS, rightNeeded, rightRequired } from "./views/rightNeededWords.js";
import { refusalWords } from "./views/studioWords.js";

interface Settings {
  forward: ForwardSettings | undefined;
  log: (message: string) => void;
}

/** The names the page's addresses use, and the ways they may be put together: any other address is a page that is not there. */
const FORM = ["case"];
const FIND = ["case", "q"];
const ENTITY = ["case", "node", "type"];
const ENTITY_AT = ["case", "node", "type", "threshold"];
const SHAPES = [FORM, FIND, ENTITY, ENTITY_AT];

/** The reads' refusals that are this reader's: 403 (the right) and 404 (the case's gate, or the entity). Any other 4xx says nothing of
 * the reader or the entity: it is "could not be read", never "not found". */
const refusedHere = (reply: Reply): boolean => reply.status === 403 || reply.status === 404;

interface Draw {
  status?: number;
  title: string;
  view: Record<string, unknown>;
}

function draw(res: Response, caseId: string, d: Draw): void {
  res.status(d.status ?? 200).render("ownership", {
    title: d.title,
    page: "ownership",
    words: OWNERSHIP_WORDS,
    caseId,
    findHref: ownershipHref(caseId),
    caseHref: caseGraphHref(caseId),
    // REQ-040: the next step for a find that matches nothing.
    searchHref: `/cases/search?case=${encodeURIComponent(caseId)}`,
    ...d.view,
  });
}

/** REQ-044: a refusal for want of a right, naming it; true of the person whatever the case, so it says nothing of the case. */
function needsRight(res: Response, caseId: string, right: string): void {
  draw(res, caseId, { status: 403, title: RIGHT_NEEDED_WORDS.title, view: { kind: "right", needed: rightNeeded(right, OWNERSHIP_WORDS.rightDoing, { text: OWNERSHIP_WORDS.toCase, href: caseGraphHref(caseId) }) } });
}

/** A read's refusal: the right named when it is one (REQ-044), otherwise the page of a path nothing serves. */
function refuse(res: Response, caseId: string, reply: Reply): void {
  const right = rightRequired(reply.status, reply.json);
  return right === undefined ? notFound(res) : needsRight(res, caseId, right);
}

/** The values of the address, each a string named once, in one of the page's shapes; `undefined` when it is not one. */
function addressOf(req: Request): Record<string, string> | undefined {
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.query)) {
    if (typeof value !== "string") return undefined;
    values[name] = value;
  }
  const names = Object.keys(values);
  return SHAPES.some((shape) => shape.length === names.length && shape.every((name) => names.includes(name))) ? values : undefined;
}

async function ownershipGet(req: Request, res: Response): Promise<void> {
  const address = addressOf(req);
  const caseId = address?.["case"];
  if (address === undefined || !plain(caseId)) return notFound(res);
  const node = address["node"];
  const type = address["type"];
  if (node !== undefined && (!plain(node) || !ENTITY_TYPES.some((t) => t === type))) return notFound(res);

  const unreadable = (status = 502): void => draw(res, caseId, { status, title: OWNERSHIP_WORDS.title, view: { kind: "unreadable" } });
  const ended = (): void => draw(res, caseId, { status: 401, title: OWNERSHIP_WORDS.title, view: { kind: "ended", ended: refusalWords(401, undefined, "") } });

  // A threshold out of bounds is refused before anything is asked (the brief's question 5 (a)): the form again, the value kept.
  const threshold = node === undefined ? undefined : thresholdOf(address["threshold"]);
  if (threshold !== undefined && "problem" in threshold) {
    return draw(res, caseId, {
      status: 422,
      title: `${OWNERSHIP_WORDS.errorPrefix} ${OWNERSHIP_WORDS.title}`,
      view: { kind: "threshold-refused", problem_: threshold.problem, node, type, threshold: address["threshold"] },
    });
  }

  const settings = req.app.locals["studio"] as Settings;
  const auth = req.session.auth;
  if (!auth || !settings.forward) return unreadable(503);
  let conduit: Conduit;
  try {
    conduit = await conduitFor(settings.forward, auth, settings.log);
  } catch (error) {
    if (error instanceof SessionEnded) throw error;
    settings.log("pages: ownership: the person's access could not be prepared (502)");
    return unreadable();
  }

  if (node !== undefined && threshold !== undefined && "value" in threshold) {
    return drawEntity(res, conduit, caseId, node, type as EntityType, threshold.value, { unreadable, ended });
  }

  // The find form and a find: the rights first. The place is offered for `trace_ownership`; without it, it is not there.
  const rights = await ask(conduit, { path: v1("me", "rights") });
  if (rights === undefined) return unreadable();
  if (rights.status === 401) return ended();
  const may = rights.status === 200 ? mayTrace(rights.json) : undefined;
  if (may === undefined) return unreadable();
  if (!may) return needsRight(res, caseId, TRACE_OWNERSHIP);

  const raw = address["q"];
  const query = raw === undefined ? undefined : queryOf(raw);
  if (query === undefined || "problem" in query) {
    // The form, alone or with a find too short to send: the case's own read is its gate, so a case the reader may not see is not there.
    const read = await ask(conduit, { path: v1("investigations", caseId) });
    if (read === undefined) return unreadable();
    if (read.status === 401) return ended();
    if (refusedHere(read)) return refuse(res, caseId, read);
    if (read.status !== 200 || !isTheCase(caseId, read.json)) return unreadable();
    if (query === undefined) return draw(res, caseId, { title: OWNERSHIP_WORDS.title, view: { kind: "find", q: "" } });
    return draw(res, caseId, { status: 422, title: `${OWNERSHIP_WORDS.errorPrefix} ${OWNERSHIP_WORDS.title}`, view: { kind: "find", q: raw, problem_: query.problem } });
  }

  const found = await ask(conduit, { method: "POST", path: v1("investigations", caseId, "suggest"), json: suggestBody(query.query) });
  if (found === undefined) return unreadable();
  if (found.status === 401) return ended();
  if (refusedHere(found)) return refuse(res, caseId, found);
  // A 422 the page's own check did not foresee (a query the index cannot ask): said in the page's words, the query kept.
  if (found.status === 422) {
    return draw(res, caseId, { status: 422, title: `${OWNERSHIP_WORDS.errorPrefix} ${OWNERSHIP_WORDS.title}`, view: { kind: "find", q: raw, problem_: OWNERSHIP_WORDS.queryRefused } });
  }
  const view: FindView | undefined = found.status === 200 ? findView(caseId, found.json) : undefined;
  if (view === undefined) return unreadable();
  draw(res, caseId, { title: OWNERSHIP_WORDS.title, view: { kind: "find", q: raw, found: view } });
}

interface Answers {
  unreadable: (status?: number) => void;
  ended: () => void;
}

/** One entity: its due diligence for a Person or an Organisation, then its trace for anything but a Person, each read once. */
async function drawEntity(res: Response, conduit: Conduit, caseId: string, node: string, type: EntityType, threshold: number, a: Answers): Promise<void> {
  let kyc: KycView | undefined;
  let tooComplex: string | undefined;
  if (type === "Person" || type === "Organisation") {
    const reply = await ask(conduit, { path: v1("investigations", caseId, "kyc", node) });
    if (reply === undefined) return a.unreadable();
    if (reply.status === 401) return a.ended();
    if (refusedHere(reply)) return refuse(res, caseId, reply);
    // An organisation's assessment traces its owners (`kyc.assess`), so a structure too large to trace refuses it too, in the trace's
    // words: said once, and the trace, which would be refused the same, is not asked.
    if (reply.status === 409) {
      tooComplex = tooComplexOf(reply.json);
      if (tooComplex === undefined) return a.unreadable();
    } else {
      kyc = reply.status === 200 ? kycView(node, type, reply.json) : undefined;
      if (kyc === undefined) return a.unreadable();
    }
  }
  let trace: TraceView | undefined;
  if (type !== "Person" && tooComplex === undefined) {
    const reply = await ask(conduit, { path: v1("investigations", caseId, "ownership", node), query: { threshold } });
    if (reply === undefined) return a.unreadable();
    if (reply.status === 401) return a.ended();
    if (refusedHere(reply)) return refuse(res, caseId, reply);
    if (reply.status === 409) {
      tooComplex = tooComplexOf(reply.json);
      if (tooComplex === undefined) return a.unreadable();
    } else {
      trace = reply.status === 200 ? traceView(node, threshold, reply.json) : undefined;
      if (trace === undefined) return a.unreadable();
    }
  }
  const name = trace?.name ?? kyc?.name ?? OWNERSHIP_WORDS.title;
  draw(res, caseId, {
    status: tooComplex === undefined ? 200 : 409,
    title: name,
    view: { kind: "entity", name, node, type, threshold: String(threshold), kyc, trace, tooComplex },
  });
}

export const ownershipPage: PageModule = {
  id: "ownership",
  path: "/cases/ownership",
  methods: ["GET"],
  trees: ["govuk"],
  handler: ownershipGet,
};
