/**
 * The proposed link types of the Studio's Model step, as a page of the GOV.UK tree (slice IS2d; ADR-143 decision 9, ADR-090
 * Amendment 4; ADR-152 decisions 6, 7 and 12; FUNCTIONS row `studio-model-proposals`; scenario MP). The route, and what it draws:
 *
 *   GET  /studio/model/proposals?case=<case>                                 the dataset's proposals, a summary card each
 *   GET  /studio/model/proposals?case=<case>&proposal=<id>&decide=<accept|decline>   the same, with that proposal's decision form
 *   POST /studio/model/proposals                                              a decision: `case`, `proposal`, `decide`, `basis`, `reason`
 *
 * In the Studio's frame, with Model as the open place. Every read and write is made as the person (`conduit.ts`) and the Conduit
 * authorises each (rules 3 and 4): the list is read behind the right to accept types and the dataset's gate, and a decision is
 * always posted, never skipped on a guess of the person's rights, so the Conduit refuses what it refuses. A refusal of the list or of
 * a decision by the right or the dataset's gate is the one sentence (`refusalWords`), alike for both, with nothing of the list drawn.
 *
 * A decision sends exactly `{basis, reason}` (accept) or `{reason}` (decline), never the anti-forgery token or the case. No basis is
 * chosen for the person (rule 5: accepting is their act). A decision missing its basis or its reason is said, with what was typed
 * kept, and nothing is sent. A decision carried out is said once in a banner held in the session for the list's next view, never in
 * the address, so no link can make the page say something was decided. A list the page cannot read whole is said in words and never
 * drawn in part (rule 2).
 */
import type { Request, Response } from "express";

import { ConduitUnreachable, v1 } from "./conduit.js";
import type { Conduit, Reply } from "./conduit.js";
import type { PageModule } from "./pages.js";
import { context, loadFrame, one } from "./studio.js";
import type { Frame } from "./studio.js";
import { PROPOSAL_WORDS, decidable, endsOf, offered, readProposals, statusOf, titleOf } from "./views/modelProposalsWords.js";
import type { Basis, Decision, Proposal } from "./views/modelProposalsWords.js";
import { PLACES, refusalWords } from "./views/studioWords.js";

declare module "express-session" {
  interface SessionData {
    /** A decision just carried out: the list says so once, at its next view of that dataset (slice IS2d). */
    proposalDecided?: { datasetId: string; words: string };
  }
}

const PATH = "/studio/model/proposals";
const MAX_ID_CHARS = 200;
const MAX_REASON_CHARS = 2000;

/** The decision form open on one card: what was typed is kept, and which field the problem is about. */
interface OpenForm {
  id: string;
  decision: Decision;
  reason: string;
  basis: Basis | "";
  wrong: "basis" | "reason" | null;
}

interface CardView {
  anchor: string | null;
  title: string;
  name: string | null;
  status: { words: string; tag: string } | null;
  lines: string[];
  actions: { text: string; href: string }[];
  form: (OpenForm & { verb: string; cancel: string }) | null;
}

interface PageView {
  kind: "none" | "refused" | "unreadable" | "list";
  heading: string;
  intro: string;
  cards: CardView[];
  empty: boolean;
  banner: string | null;
  problem: string | null;
  /** The field the problem is about, for the error summary's link. */
  problemHref: string | null;
  back: string;
}

const listHref = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;

async function ask(conduit: Conduit, call: Parameters<Conduit>[0]): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

function cardsOf(list: Proposal[], caseId: string, form: OpenForm | null, readOnly: boolean): CardView[] {
  return list.map((p) => {
    if (p.withheld) {
      // That it exists and is above the reader's clearance, and nothing else: no id, no word, no action.
      return { anchor: null, title: PROPOSAL_WORDS.withheldTitle, name: null, status: null, lines: [PROPOSAL_WORDS.withheldWhy], actions: [], form: null };
    }
    const title = titleOf(p);
    const href = (decision: Decision): string =>
      `${PATH}?${new URLSearchParams({ case: caseId, proposal: p.id, decide: decision }).toString()}`;
    const lines = [PROPOSAL_WORDS.means(p.reason), PROPOSAL_WORDS.proposed(endsOf(p), p.proposed_by, (p.proposed_at ?? "").slice(0, 10))];
    if (p.decision_reason && p.status !== "pending") lines.push(PROPOSAL_WORDS.decided(p.decided_by, p.decision_reason));
    const open = form !== null && form.id === p.id && !readOnly ? form : null;
    const actions: CardView["actions"] = [];
    if (!readOnly && open === null && decidable(p)) {
      actions.push({ text: PROPOSAL_WORDS.addLink(title, p.status === "accepted"), href: href("accept") });
      if (offered(p, "decline")) actions.push({ text: PROPOSAL_WORDS.declineLink(title), href: href("decline") });
    }
    return {
      anchor: `proposal-${p.id}`,
      title,
      name: p.name,
      status: statusOf(p),
      lines,
      actions,
      form: open === null ? null : { ...open, verb: PROPOSAL_WORDS.verb[open.decision], cancel: `${listHref(caseId)}#proposal-${p.id}` },
    };
  });
}

/**
 * A refused page says nothing of what waits in the dataset: the frame's count of proposals (the Model tab's label, the opening note)
 * is taken off, whatever Needs you answered (the real route counts only for a holder of the right, but the page does not lean on it).
 */
function withoutCounts(frame: Frame): Frame {
  return {
    ...frame,
    proposed: 0,
    openingNote: null,
    reminder: null,
    tabs: frame.tabs.map((tab) => ({ ...tab, label: PLACES.find((place) => place.id === tab.id)?.label ?? tab.label })),
  };
}

function render(req: Request, res: Response, frame: Frame, view: PageView, status = 200): void {
  if (view.kind === "refused") frame = withoutCounts(frame);
  res.status(status).render("studio/model-proposals", context(req, frame, { title: PROPOSAL_WORDS.title, pv: view, pw: PROPOSAL_WORDS }));
}

function bare(frame: Frame, kind: PageView["kind"], problem: string | null = null): PageView {
  return {
    kind,
    heading: PROPOSAL_WORDS.heading(0),
    intro: PROPOSAL_WORDS.intro(frame.datasetName),
    cards: [],
    empty: false,
    banner: null,
    problem,
    problemHref: null,
    back: `/studio/model?case=${encodeURIComponent(frame.caseId ?? "")}`,
  };
}

/**
 * Reads the list once and draws the page: the cards, a form open on one of them, a problem above them, the banner of a decision just
 * made. A refused or unreadable list draws none of it.
 */
async function show(
  req: Request,
  res: Response,
  frame: Frame,
  over: { form?: OpenForm | null; problem?: string | null; readOnly?: boolean; status?: number; problemHref?: string | null } = {},
): Promise<void> {
  if (frame.caseId === null || frame.datasetId === null || frame.conduit === undefined) {
    render(req, res, frame, bare(frame, "none"));
    return;
  }
  const reply = await ask(frame.conduit, { path: v1("datasets", frame.datasetId, "model", "proposals") });
  if (reply?.status === 401 || reply?.status === 403 || reply?.status === 404) {
    const words = refusalWords(reply.status, undefined, PROPOSAL_WORDS.refusedWhat);
    render(req, res, frame, bare(frame, "refused", words), reply.status);
    return;
  }
  const list = reply?.status === 200 ? readProposals(reply.json) : undefined;
  if (list === undefined) {
    render(req, res, frame, bare(frame, "unreadable", PROPOSAL_WORDS.unreadable), 502);
    return;
  }
  // The banner is the session's, once, and only for the dataset it was decided in.
  const held = req.session.proposalDecided;
  if (held !== undefined) delete req.session.proposalDecided;
  const banner = held !== undefined && held.datasetId === frame.datasetId ? held.words : null;
  let form = over.form ?? null;
  let problem = over.problem ?? null;
  if (form !== null && !list.some((p) => p.id === form?.id && offered(p, form.decision))) {
    // A form asked for a proposal the list does not offer for that decision: there is nothing to decide.
    form = null;
    problem = problem ?? PROPOSAL_WORDS.gone;
  }
  render(
    req,
    res,
    frame,
    {
      kind: "list",
      heading: PROPOSAL_WORDS.heading(list.filter(decidable).length),
      intro: PROPOSAL_WORDS.intro(frame.datasetName),
      cards: cardsOf(list, frame.caseId, form, over.readOnly === true),
      empty: list.length === 0,
      banner,
      problem,
      problemHref: problem !== null && form !== null ? (over.problemHref ?? null) : null,
      back: `/studio/model?case=${encodeURIComponent(frame.caseId)}`,
    },
    over.status ?? 200,
  );
}

const asDecision = (value: string | undefined): Decision | null => (value === "accept" || value === "decline" ? value : null);
const asBasis = (value: string | undefined): Basis | "" => (value === "direct" || value === "probabilistic" ? value : "");
const plainId = (value: string | undefined): string | null =>
  value !== undefined && value !== "" && value.length <= MAX_ID_CHARS && /^[A-Za-z0-9._:-]+$/.test(value) && !/^\.+$/.test(value) ? value : null;

async function proposalsGet(req: Request, res: Response): Promise<void> {
  const frame = await loadFrame(req, res, {
    path: PATH,
    place: "model",
    caseId: one(req.query["case"]),
    ...(one(req.query["dataset"]) === undefined ? {} : { wantsDataset: one(req.query["dataset"]) as string }),
  });
  if (frame === "sent") return;
  const decision = asDecision(one(req.query["decide"]));
  const id = plainId(one(req.query["proposal"]));
  const form: OpenForm | null = decision !== null && id !== null ? { id, decision, reason: "", basis: "", wrong: null } : null;
  // A form asked for with a proposal id the page cannot use is a proposal not there to decide.
  const askedOdd = one(req.query["decide"]) !== undefined && form === null;
  await show(req, res, frame, { form, ...(askedOdd ? { problem: PROPOSAL_WORDS.gone } : {}) });
}

function fieldsOf(req: Request): Record<string, string> {
  const fields: Record<string, string> = {};
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null) {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

async function proposalsPost(req: Request, res: Response): Promise<void> {
  const fields = fieldsOf(req);
  const frame = await loadFrame(req, res, { path: PATH, place: "model", caseId: fields["case"] });
  if (frame === "sent") return;
  const decision = asDecision(fields["decide"]);
  const id = plainId(fields["proposal"]);
  if (decision === null || id === null) {
    res.status(400);
    await show(req, res, frame, { problem: PROPOSAL_WORDS.gone, status: 400 });
    return;
  }
  const reason = (fields["reason"] ?? "").slice(0, MAX_REASON_CHARS + 1);
  const basis = asBasis(fields["basis"]);
  const typed: OpenForm = { id, decision, reason, basis, wrong: null };
  // The page's own checks, in the screen's order: the basis, then the reason. Nothing is sent until both are there.
  if (decision === "accept" && basis === "") {
    await show(req, res, frame, { form: { ...typed, wrong: "basis" }, problem: PROPOSAL_WORDS.noBasis, problemHref: "#decision-basis-direct", status: 422 });
    return;
  }
  if (reason.trim() === "") {
    await show(req, res, frame, { form: { ...typed, wrong: "reason" }, problem: PROPOSAL_WORDS.noReason, problemHref: "#decision-reason", status: 422 });
    return;
  }
  if (frame.caseId === null || frame.datasetId === null || frame.conduit === undefined) {
    await show(req, res, frame);
    return;
  }
  const body = decision === "accept" ? { basis, reason: reason.trim() } : { reason: reason.trim() };
  const reply = await ask(frame.conduit, {
    method: "POST",
    path: v1("datasets", frame.datasetId, "model", "proposals", id, decision),
    json: body,
  });
  const said = reply?.json as { error?: unknown; detail?: unknown; name?: unknown; label?: unknown } | undefined;
  if (reply?.status === 200) {
    const title = typeof said?.label === "string" && said.label.trim() !== "" ? said.label.trim() : typeof said?.name === "string" ? said.name : "The proposed link type";
    req.session.proposalDecided = { datasetId: frame.datasetId, words: decision === "accept" ? PROPOSAL_WORDS.added(title) : PROPOSAL_WORDS.declined(title) };
    res.redirect(303, listHref(frame.caseId));
    return;
  }
  const detail = typeof said?.detail === "string" && said.detail.trim() !== "" ? said.detail : null;
  if (reply?.status === 401 || reply?.status === 403 || (reply?.status === 404 && said?.error !== "proposal_not_found")) {
    // The right, or the dataset's gate: the list's own refusal, and nothing of the list.
    const words = refusalWords(reply.status, undefined, PROPOSAL_WORDS.refusedWhat);
    render(req, res, frame, bare(frame, "refused", words), reply.status);
    return;
  }
  if (reply?.status === 404) {
    await show(req, res, frame, { problem: PROPOSAL_WORDS.gone, status: 404 });
    return;
  }
  if (reply?.status === 409 && said?.error === "composite_read_only" && detail !== null) {
    await show(req, res, frame, { problem: detail, readOnly: true, status: 409 });
    return;
  }
  if (reply?.status === 422 && said?.error === "proposal_refused" && detail !== null) {
    await show(req, res, frame, { problem: detail, status: 422 });
    return;
  }
  // A Conduit that failed, or an answer the page cannot read: nothing was decided, and what was typed is kept.
  await show(req, res, frame, { form: typed, problem: PROPOSAL_WORDS.failed, problemHref: "#decision-reason", status: reply === undefined || reply.status >= 500 ? 502 : reply.status });
}

export const modelProposals: PageModule = {
  id: "studio-model-proposals",
  path: "/studio/model/proposals",
  methods: ["GET", "POST"],
  // The GOV.UK tree's alone (slice IS2d; the Default twin is owed for 0.7.5). Under Model, and not a place of its own: Model is.
  trees: ["govuk"],
  handler: async (req, res) => {
    if (req.method === "POST") await proposalsPost(req, res);
    else await proposalsGet(req, res);
  },
};
