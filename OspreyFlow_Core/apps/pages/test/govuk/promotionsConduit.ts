/**
 * The fake Conduit's answer to a dataset's analyst promotions (slice IS5d3a; scenario RP), as `services/api/app.py` answers them:
 *
 *   GET  /v1/datasets/{d}/promotions                          `list_dataset_promotions`
 *   GET  /v1/datasets/{d}/promotions/{pid}                    `promotion_details`
 *   POST /v1/datasets/{d}/promotions/{pid}/decision           `decide_promotion`
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes:
 *
 *  1. the right, `review_promotions` (`_REVIEWS`): 403 `{"detail": "Missing right: review_promotions"}`;
 *  2. the dataset's gate (`require_studio_dataset`): 404 `{"detail": "not_found"}` for a dataset none of the person's cases reads;
 *  3. the body (`PromotionDecision`, `extra="forbid"`: `approve`, and `reason`, at most 2,000 characters, required to reject): 422;
 *  4. `_reviewable`: the record of this dataset, and cleared for the reader, else 404 `promotion_not_found` (another dataset's, none,
 *     and one above the reader's clearance alike); then an Author, else 403 `not_an_author` in its words;
 *  5. the handler (`promotions.decide`): `already_decided` (409), then `own_promotion` (403), then a seeded refusal (a recheck's).
 *
 * The list is what the route answers this reader: the seed holds each promotion as the route's `view` makes it for them (the case
 * named or not, `may_review`, `why_not`, `revert_command`), and the ones above their clearance, which the store's query leaves out.
 * Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";

export interface FakePromotion {
  id: string;
  load_id: string;
  trigger: "promotion" | "layer_merge" | "drawn_merge";
  dataset_id: string;
  dataset_name: string;
  case_id: string;
  case_name: string;
  board_id: string | null;
  proposed_by: string;
  proposed_by_name: string;
  proposed_at: string;
  status: "awaiting_review" | "committed" | "rejected" | "reverted";
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  reason: string | null;
  nodes: number;
  links: number;
  left_out: { item_id: string; label: string; why: string }[];
  revert_command: string | null;
  may_review: boolean;
  why_not: string | null;
}

export interface PromotionsSeed {
  promotions: FakePromotion[];
  /** Promotions marked above the reader's clearance: never listed, and 404 to Details and a decision. */
  aboveClearance?: FakePromotion[];
  /** Whether the reader is one of the dataset's Authors (`is_author_of`). */
  author: boolean;
  /** A promotion's items, by id, as `PromotionDetails` gives them. */
  details?: Record<string, { items: unknown[]; withheld?: boolean; matches?: unknown[] }>;
  /** A decision's refusal after the store's own checks (a recheck), by id. */
  refuseDecision?: Record<string, { status: number; body: unknown }>;
}

const HELD = new WeakMap<Person, PromotionsSeed>();
export function seedPromotions(person: Person, seed: PromotionsSeed): void {
  HELD.set(person, seed);
}

export function promotion(over: Partial<FakePromotion> = {}): FakePromotion {
  return {
    id: "p-1",
    load_id: "promotion-wing-1",
    trigger: "promotion",
    dataset_id: "harbour-extract",
    dataset_name: "Harbour prison extract (synthetic)",
    case_id: "case-harbour",
    case_name: "Harbour review",
    board_id: null,
    proposed_by: "alice-1",
    proposed_by_name: "Alice Example",
    proposed_at: "2026-11-27T10:00:00Z",
    status: "awaiting_review",
    reviewed_by: null,
    reviewed_by_name: null,
    reviewed_at: null,
    reason: null,
    nodes: 2,
    links: 1,
    left_out: [],
    revert_command: null,
    may_review: true,
    why_not: null,
    ...over,
  };
}

export const NOT_AN_AUTHOR_WORDS = "Only one of the dataset's Authors who may review promotions can read or decide this.";
export const OWN_WORDS = "You sent this promotion: a second person must review it.";

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

export interface PromotionsAsked {
  method: string;
  datasetId: string;
  /** "" for the list. */
  promotionId: string;
  /** "" or "decision". */
  action: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
}

/** Answers the three routes in their order; false for a method none of them takes. */
export function answerPromotions(res: ServerResponse, asked: PromotionsAsked): boolean {
  const { method, promotionId, action, person } = asked;
  const route = promotionId === "" ? (method === "GET" ? "list" : null) : action === "" ? (method === "GET" ? "details" : null) : method === "POST" ? "decide" : null;
  if (route === null) return false;
  // 1. the right.
  if (!asked.has("review_promotions")) return json(res, 403, { detail: "Missing right: review_promotions" });
  // 2. the dataset's gate.
  if (!asked.visibleDataset(asked.datasetId)) return json(res, 404, { detail: "not_found" });
  const seed = HELD.get(person) ?? { promotions: [], author: false };
  if (route === "list") return json(res, 200, { promotions: seed.promotions.filter((p) => p.dataset_id === asked.datasetId) });
  // 3. the body.
  let sent: Record<string, unknown> = {};
  if (route === "decide") {
    try {
      const parsed: unknown = JSON.parse(asked.body);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
      sent = parsed as Record<string, unknown>;
    } catch {
      return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
    }
    const extra = Object.keys(sent).filter((k) => k !== "approve" && k !== "reason");
    if (extra.length > 0) return json(res, 422, { detail: [{ type: "extra_forbidden", loc: ["body", extra[0]], msg: "Extra inputs are not permitted" }] });
    if (typeof sent["approve"] !== "boolean") return json(res, 422, { detail: [{ type: "bool_type", loc: ["body", "approve"], msg: "Input should be a valid boolean" }] });
    const reason = sent["reason"];
    if (!(reason === undefined || reason === null || typeof reason === "string")) return json(res, 422, { detail: [{ type: "string_type", loc: ["body", "reason"], msg: "Input should be a valid string" }] });
    if (typeof reason === "string" && reason.length > 2000) return json(res, 422, { detail: [{ type: "string_too_long", loc: ["body", "reason"], msg: "String should have at most 2000 characters" }] });
    if (!sent["approve"] && !(typeof reason === "string" && reason.trim() !== "")) {
      return json(res, 422, { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, a rejection needs a reason" }] });
    }
  }
  // 4. `_reviewable`: this dataset's, and cleared for the reader, else not found; then an Author.
  const found = seed.promotions.find((p) => p.id === promotionId && p.dataset_id === asked.datasetId);
  if (found === undefined) return json(res, 404, { error: "promotion_not_found" });
  if (!seed.author) return json(res, 403, { error: "not_an_author", detail: NOT_AN_AUTHOR_WORDS });
  if (route === "details") {
    const d = seed.details?.[found.id] ?? { items: [] };
    return json(res, 200, { promotion: found, items: d.items, withheld: d.withheld ?? false, matches: d.matches ?? [] });
  }
  // 5. the handler.
  if (found.status !== "awaiting_review") return json(res, 409, { error: "already_decided", detail: "This promotion has already been decided." });
  if (found.proposed_by === (person.id ?? "analyst-1")) return json(res, 403, { error: "own_promotion", detail: OWN_WORDS });
  const refused = seed.refuseDecision?.[found.id];
  if (refused) return json(res, refused.status, refused.body);
  found.status = sent["approve"] ? "committed" : "rejected";
  found.reviewed_by = person.id ?? "analyst-1";
  found.reviewed_by_name = "Robin Reviewer";
  found.reviewed_at = "2026-11-28T09:00:00Z";
  found.reason = sent["approve"] ? null : String(sent["reason"]).trim();
  found.may_review = false;
  return json(res, 200, found);
}
