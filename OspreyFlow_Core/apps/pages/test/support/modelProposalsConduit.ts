/**
 * The fake Conduit's proposed link types (slice IS2d): `GET /v1/datasets/{id}/model/proposals` and `POST …/{proposal_id}/accept`
 * and `…/decline`, as `services/api/app.py` (:12135-12221) and `services/api/link_types.py` answer them. It refuses what the real
 * routes refuse, in the order they refuse it (rule 15):
 *
 *  1. the right (`require_right(ACCEPT_TYPES)`): 403 `{"detail": {"error": "right_required", "right": "accept_types"}}`;
 *  2. the dataset's gate (`require_studio_dataset`): 404 `{"detail": "not_found"}`, alike for one the person is not for and one
 *     that does not exist;
 *  3. on a decision, the composite (`refuse_changing_a_composites_model`): 409 `composite_read_only` with its words;
 *  4. the body (`AcceptLinkTypeRequest`: `basis` direct or probabilistic, no default, and `reason`; `LinkTypeDecisionRequest`:
 *     `reason`): 422 with the validation's `detail` list;
 *  5. the reason (`_check_reason`), then the clearance (`_refuse_unread`), then the proposal: 404 `proposal_not_found` alike for
 *     none and another unit's, 422 `proposal_refused` for one already decided;
 *  6. the proposer (`accept` only): 422 `proposal_refused`, "You proposed this type, …".
 *
 * A proposal above the reader's clearance is listed without its words (`without_words`: `withheld: true`, empty name and ends).
 * Synthetic throughout (rule 9).
 */
import type { ServerResponse } from "node:http";

export interface FakeProposal {
  id: string;
  name: string;
  label?: string | null;
  from_types: string[];
  to_types: string[];
  directed: boolean;
  proposed_by: string;
  proposed_at?: string | null;
  reason: string;
  status?: "pending" | "accepted" | "rejected" | "withdrawn" | "merged";
  decided_by?: string | null;
  decided_at?: string | null;
  decision_reason?: string | null;
  basis?: "direct" | "probabilistic" | null;
  in_model?: "live" | "draft" | null;
  /** Proposed in a case marked above the reader's clearance: listed without its words, and not to be decided by them. */
  aboveClearance?: boolean;
  /** Of another unit: the real store answers it as one that does not exist. */
  otherUnit?: boolean;
}

export const PROPOSER_WORDS = "You proposed this type, so another data engineer of the dataset decides it.";
export const MAX_REASON_CHARS = 2000;

interface Ask {
  path: string;
  method: string;
  body: string;
  personId: string | undefined;
  has: (right: string) => boolean;
  visibleDataset: (id: string) => boolean;
  composite: boolean;
  compositeWords: string;
  proposals: Map<string, FakeProposal[]>;
  json: (res: ServerResponse, status: number, body: unknown) => void;
}

const STATUS_WORDS: Record<string, string> = { rejected: "declined", accepted: "accepted" };

function view(p: FakeProposal): Record<string, unknown> {
  if (p.aboveClearance) {
    return { id: p.id, name: "", label: null, from_types: [], to_types: [], directed: false, proposed_by: "", proposed_at: null, reason: "", status: null, decided_by: null, decided_at: null, decision_reason: null, basis: null, in_model: null, withheld: true };
  }
  return {
    id: p.id,
    name: p.name,
    label: p.label ?? null,
    from_types: p.from_types,
    to_types: p.to_types,
    directed: p.directed,
    proposed_by: p.proposed_by,
    proposed_at: p.proposed_at ?? null,
    reason: p.reason,
    status: p.status ?? "pending",
    decided_by: p.decided_by ?? null,
    decided_at: p.decided_at ?? null,
    decision_reason: p.decision_reason ?? null,
    basis: p.basis ?? null,
    in_model: p.in_model ?? null,
    withheld: false,
  };
}

/** Answers a proposals route and says so; anything else is left to the rest of the fake. */
export function answerProposals(res: ServerResponse, ask: Ask): boolean {
  const list = /^\/v1\/datasets\/([^/]+)\/model\/proposals$/.exec(ask.path);
  const decide = /^\/v1\/datasets\/([^/]+)\/model\/proposals\/([^/]+)\/(accept|decline)$/.exec(ask.path);
  if (!(list && ask.method === "GET") && !(decide && ask.method === "POST")) return false;
  const { json } = ask;
  if (!ask.has("accept_types")) {
    json(res, 403, { detail: { error: "right_required", right: "accept_types" } });
    return true;
  }
  const dataset = decodeURIComponent(((list ?? decide) as RegExpExecArray)[1] as string);
  if (!ask.visibleDataset(dataset)) {
    json(res, 404, { detail: "not_found" });
    return true;
  }
  const held = ask.proposals.get(dataset) ?? [];
  if (list) {
    json(res, 200, { proposals: held.filter((p) => !p.otherUnit).map(view) });
    return true;
  }
  if (ask.composite) {
    json(res, 409, { error: "composite_read_only", detail: ask.compositeWords });
    return true;
  }
  const [, , rawId, verb] = decide as RegExpExecArray;
  let body: unknown;
  try {
    body = JSON.parse(ask.body);
  } catch {
    json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    return true;
  }
  const given = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const invalid: unknown[] = [];
  if (typeof given["reason"] !== "string") invalid.push({ type: "missing", loc: ["body", "reason"], msg: "Field required" });
  if (verb === "accept" && given["basis"] !== "direct" && given["basis"] !== "probabilistic") {
    invalid.push({ type: given["basis"] === undefined ? "missing" : "literal_error", loc: ["body", "basis"], msg: "Input should be 'direct' or 'probabilistic'" });
  }
  if (invalid.length > 0) {
    json(res, 422, { detail: invalid });
    return true;
  }
  const reason = String(given["reason"]).trim();
  if (reason === "" || reason.length > MAX_REASON_CHARS) {
    json(res, 422, { error: "proposal_refused", detail: `Say why: a reason of at most ${MAX_REASON_CHARS} characters is required.` });
    return true;
  }
  const found = held.find((p) => p.id === decodeURIComponent(rawId as string));
  if (found?.aboveClearance) {
    json(res, 422, { error: "proposal_refused", detail: "This proposal is above your clearance: a data engineer of the dataset cleared for it decides it." });
    return true;
  }
  if (!found || found.otherUnit) {
    json(res, 404, { error: "proposal_not_found" });
    return true;
  }
  const status = found.status ?? "pending";
  const decidable = status === "pending" || (verb === "accept" && status === "accepted" && !found.in_model);
  if (!decidable) {
    json(res, 422, { error: "proposal_refused", detail: `This proposal is already ${STATUS_WORDS[status] ?? status}.` });
    return true;
  }
  if (verb === "accept" && found.proposed_by === ask.personId) {
    json(res, 422, { error: "proposal_refused", detail: PROPOSER_WORDS });
    return true;
  }
  found.status = verb === "accept" ? "accepted" : "rejected";
  found.in_model = verb === "accept" ? "draft" : null;
  found.basis = verb === "accept" ? (given["basis"] as "direct" | "probabilistic") : null;
  found.decided_by = ask.personId ?? null;
  found.decided_at = "2026-11-28T10:00:00Z";
  found.decision_reason = reason;
  json(res, 200, view(found));
  return true;
}
