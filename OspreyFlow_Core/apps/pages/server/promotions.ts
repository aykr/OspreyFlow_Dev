/**
 * Analyst promotions, as a page of the GOV.UK tree (slice IS5d3a; ADR-143 decision 10, C9, Amendment 2 decision 1; ADR-152 decisions 6,
 * 7 and 12; FUNCTIONS row `studio-runs-promotions`; scenario RP). The route, and what it draws:
 *
 *   GET  /studio/runs/promotions?case=<case>                           every promotion into the dataset, as a table
 *   GET  /studio/runs/promotions?case=<case>&promotion=<id>            a promotion's details, and its decision where the reader may make it
 *   GET  /studio/runs/promotions?case=<case>&promotion=<id>&reject=yes the same, with the reason's form
 *   POST /studio/runs/promotions                                       a decision: `case`, `promotion`, `action` (approve or reject), `reason`
 *
 * In the Studio's frame with Runs as the open place; it names no place of its own (the Runs place is IS5d1's page, which links here).
 * Every read and write is made as the person and the Conduit authorises each (rules 3 and 4): the page draws what the route sends this
 * reader and decides nothing, and a decision is always posted, never skipped on a guess. Approve sends exactly `{"approve": true}`; a
 * rejection `{"approve": false, "reason": …}`, with a blank reason said in React's words and nothing sent. An outcome is said once in a
 * banner held in the session, never in the address. A promotion that is not there for this reader (another dataset's, none, or one
 * above their clearance) is one sentence; a refusal by the right or the dataset is one sentence; a refusal the route words is said in
 * its words.
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import {
  PROMOTIONS_WORDS,
  STATUS_TAG,
  STATUS_WORDS,
  addsInWords,
  isNotFound,
  itemInWords,
  matchInWords,
  promotionRefusalOf,
  proposedOn,
  readDetails,
  readPromotion,
} from "./views/promotionsWords.js";
import type { PromotionRow } from "./views/promotionsWords.js";
import { refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** A decision just made: the list says so once, at its next view for that case (slice IS5d3a). */
    promotionSaid?: { caseId: string; lines: string[] };
  }
}

const PATH = "/studio/runs/promotions";
const MAX_ID_CHARS = 200;
const MAX_REASON = 2000;

interface RowView {
  load: string;
  layer: boolean;
  adds: string;
  who: string;
  caseName: string;
  status: string;
  tag: string;
  by: string;
  because: string;
  action: string;
  href: string;
  whyNot: string | null;
  revert: string | null;
}

interface DetailsView {
  id: string;
  heading: string;
  withheld: boolean;
  items: { label: string; line: string }[];
  matches: string[];
  leftOut: { label: string; why: string }[];
  mayReview: boolean;
  whyNot: string | null;
  rejecting: boolean;
  reason: string;
  reasonError: boolean;
  rejectHref: string;
  keepHref: string;
}

interface View {
  kind: "none" | "refused" | "unreadable" | "list" | "details";
  problem: string | null;
  banner: string[] | null;
  rows: RowView[];
  details: DetailsView | null;
  back: string;
  runs: string;
  action: string;
}

const listHref = (caseId: string): string => `${PATH}?${new URLSearchParams({ case: caseId }).toString()}`;
const oneHref = (caseId: string, id: string, extra: Record<string, string> = {}): string =>
  `${PATH}?${new URLSearchParams({ case: caseId, promotion: id, ...extra }).toString()}`;
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) ? value : null;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function bare(frame: Frame, kind: View["kind"], problem: string | null = null): View {
  const caseId = frame.caseId ?? "";
  return {
    kind,
    problem,
    banner: null,
    rows: [],
    details: null,
    back: listHref(caseId),
    runs: `/studio/runs?${new URLSearchParams({ case: caseId }).toString()}`,
    action: PATH,
  };
}

function render(req: Request, res: Response, frame: Frame, view: View, status = 200): void {
  res.status(status).render("studio/promotions", context(req, frame, { title: PROMOTIONS_WORDS.title, pv: view, pw: PROMOTIONS_WORDS }));
}

/** A refusal by the right or the dataset's gate (no code of the route's own), as one sentence; null for any other answer. */
function gateRefusal(reply: Reply | undefined, what: string): { words: string; status: number } | null {
  if (reply === undefined || reply.status < 400 || reply.status >= 500) return null;
  if (reply.status === 401) return { words: refusalWords(401, undefined, what), status: 401 };
  if (isNotFound(reply.json)) return { words: PROMOTIONS_WORDS.gone, status: 404 };
  if (promotionRefusalOf(reply.json) !== null) return null;
  return reply.status === 403 || reply.status === 404 ? { words: refusalWords(reply.status, undefined, what), status: reply.status } : null;
}

function rowOf(caseId: string, p: PromotionRow, mayRevert: boolean): RowView {
  return {
    load: p.load_id,
    layer: p.trigger === "layer_merge",
    adds: addsInWords(p),
    who: `${p.proposed_by_name}, ${proposedOn(p.proposed_at)}`,
    caseName: p.case_name,
    status: STATUS_WORDS[p.status],
    tag: STATUS_TAG[p.status],
    by: p.reviewed_by_name ? PROMOTIONS_WORDS.by(p.reviewed_by_name) : "",
    because: p.reason ? PROMOTIONS_WORDS.because(p.reason) : "",
    action: p.may_review ? PROMOTIONS_WORDS.review : PROMOTIONS_WORDS.details,
    href: oneHref(caseId, p.id),
    whyNot: p.status === "awaiting_review" && !p.may_review ? p.why_not : null,
    // The route sends the command only to a holder of `revert_loads`; the page builds none of its own.
    revert: mayRevert && p.revert_command ? p.revert_command : null,
  };
}

async function showList(req: Request, res: Response, frame: Frame): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", PROMOTIONS_WORDS.noDataset));
    return;
  }
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "promotions") });
  if (reply?.status === 403 && promotionRefusalOf(reply.json) === null) {
    // React's words for the right this list needs.
    render(req, res, frame, bare(frame, "refused", PROMOTIONS_WORDS.needRight), 403);
    return;
  }
  const gate = gateRefusal(reply, PROMOTIONS_WORDS.readWhat);
  if (gate !== null) {
    render(req, res, frame, bare(frame, "refused", gate.words), gate.status);
    return;
  }
  const raw = reply?.status === 200 ? (reply.json as { promotions?: unknown } | undefined)?.promotions : undefined;
  const list = Array.isArray(raw) ? raw.map(readPromotion) : undefined;
  if (list === undefined || list.some((p) => p === undefined)) {
    render(req, res, frame, bare(frame, "unreadable", PROMOTIONS_WORDS.unreadable), 502);
    return;
  }
  const caseId = frame.caseId;
  const held = req.session.promotionSaid;
  if (held !== undefined) delete req.session.promotionSaid;
  const mayRevert = frame.rights !== null && frame.rights.has("revert_loads");
  render(req, res, frame, {
    ...bare(frame, "list"),
    banner: held !== undefined && held.caseId === caseId ? held.lines : null,
    rows: (list as PromotionRow[]).map((p) => rowOf(caseId, p, mayRevert)),
  });
}

/** Reads a promotion's details as the person and draws them, with the reason's form when asked for. */
async function showDetails(
  req: Request,
  res: Response,
  frame: Frame,
  id: string | null,
  over: { rejecting?: boolean; reason?: string; problem?: string | null; reasonError?: boolean; status?: number } = {},
): Promise<void> {
  if (frame.caseId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  if (frame.datasetId === null) {
    render(req, res, frame, bare(frame, "none", PROMOTIONS_WORDS.noDataset));
    return;
  }
  if (id === null) {
    render(req, res, frame, bare(frame, "refused", PROMOTIONS_WORDS.gone), 404);
    return;
  }
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "promotions", id) });
  const gate = gateRefusal(reply, PROMOTIONS_WORDS.readWhat);
  if (gate !== null) {
    render(req, res, frame, bare(frame, "refused", gate.words), gate.status);
    return;
  }
  const routeWords = reply !== undefined && reply.status >= 400 && reply.status < 500 ? promotionRefusalOf(reply.json) : null;
  if (routeWords !== null) {
    // Not one of the dataset's Authors: the route's words, and nothing of the promotion.
    render(req, res, frame, bare(frame, "refused", routeWords), (reply as Reply).status);
    return;
  }
  const d = reply?.status === 200 ? readDetails(reply.json) : undefined;
  if (d === undefined) {
    render(req, res, frame, bare(frame, "unreadable", PROMOTIONS_WORDS.detailsUnreadable), 502);
    return;
  }
  const caseId = frame.caseId;
  const p = d.promotion;
  render(
    req,
    res,
    frame,
    {
      ...bare(frame, "details", over.problem ?? null),
      details: {
        id: p.id,
        heading: PROMOTIONS_WORDS.detailsHeading(p.load_id, addsInWords(p), p.case_name),
        withheld: d.withheld,
        items: d.items.map((i) => ({ label: i.label, line: itemInWords(i) })),
        matches: d.matches.map(matchInWords),
        leftOut: p.left_out.map((l) => ({ label: l.label, why: l.why })),
        mayReview: p.may_review,
        whyNot: p.status === "awaiting_review" && !p.may_review ? p.why_not : null,
        rejecting: p.may_review && (over.rejecting ?? false),
        reason: over.reason ?? "",
        reasonError: over.reasonError ?? false,
        rejectHref: oneHref(caseId, p.id, { reject: "yes" }),
        keepHref: oneHref(caseId, p.id),
      },
    },
    over.status ?? 200,
  );
}

async function promotionsGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "runs",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  const asked = req.query["promotion"];
  if (asked === undefined) {
    await showList(req, res, frame);
    return;
  }
  await showDetails(req, res, frame, plainId(one(asked)), { rejecting: one(req.query["reject"]) === "yes" });
}

function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

async function promotionsPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "runs", caseId: fields["case"] });
  if (frame === "sent") return;
  const id = plainId(fields["promotion"]);
  const action = fields["action"];
  if (frame.caseId === null || frame.conduit === undefined || frame.datasetId === null || id === null) {
    await showDetails(req, res, frame, id);
    return;
  }
  if (action !== "approve" && action !== "reject") {
    await showDetails(req, res, frame, id, { problem: PROMOTIONS_WORDS.notUnderstood, status: 400 });
    return;
  }
  const reason = (fields["reason"] ?? "").trim();
  if (action === "reject" && reason === "") {
    await showDetails(req, res, frame, id, { rejecting: true, reason: fields["reason"] ?? "", problem: PROMOTIONS_WORDS.noReason, reasonError: true, status: 400 });
    return;
  }
  if (action === "reject" && reason.length > MAX_REASON) {
    await showDetails(req, res, frame, id, { rejecting: true, reason: fields["reason"] ?? "", problem: PROMOTIONS_WORDS.tooLong, reasonError: true, status: 400 });
    return;
  }
  const caseId = frame.caseId;
  const body = action === "approve" ? { approve: true } : { approve: false, reason };
  const reply = await ask(frame.conduit, { method: "POST", path: v1("datasets", frame.datasetId, "promotions", id, "decision"), json: body });
  const decided = reply?.status === 200 ? readPromotion(reply.json) : undefined;
  if (decided !== undefined) {
    req.session.promotionSaid = { caseId, lines: [action === "approve" ? PROMOTIONS_WORDS.approved(decided.load_id) : PROMOTIONS_WORDS.rejected(decided.load_id)] };
    res.redirect(303, listHref(caseId));
    return;
  }
  const gate = gateRefusal(reply, PROMOTIONS_WORDS.decideWhat);
  if (gate !== null) {
    render(req, res, frame, bare(frame, "refused", gate.words), gate.status);
    return;
  }
  if (reply !== undefined && reply.status >= 400 && reply.status < 500) {
    const words = promotionRefusalOf(reply.json) ?? refusalWords(reply.status, reply.json, PROMOTIONS_WORDS.decideWhat);
    // Not one of the dataset's Authors: the route's words, and nothing of the promotion (its details are refused them too).
    if ((reply.json as { error?: unknown } | undefined)?.error === "not_an_author") {
      render(req, res, frame, bare(frame, "refused", words), reply.status);
      return;
    }
    await showDetails(req, res, frame, id, { problem: words, status: reply.status, rejecting: action === "reject", reason: fields["reason"] ?? "" });
    return;
  }
  await showDetails(req, res, frame, id, { problem: refusalWords(502, undefined, PROMOTIONS_WORDS.decideFailed), status: 502 });
}

export const studioPromotions: PageModule = {
  id: "studio-runs-promotions",
  path: "/studio/runs/promotions",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS5d3a; the Default twin is owed for 0.7.5). Opened with Runs as the open place, it names no place of
  // its own: the Runs place is IS5d1's page.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await promotionsPost(req, res);
    else await promotionsGet(req, res);
  },
};
