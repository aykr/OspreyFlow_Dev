/**
 * The fake Conduit's answer to a drawn dataset's merge (slice IS5d4; scenario DW), as `services/api/app.py` and `drawn_merge.py` answer
 * it:
 *
 *   GET  /v1/datasets/{d}/merge-targets                       `drawn_merge_targets`
 *   GET  /v1/datasets/{d}/merge-sheet?target=&mapping=        `drawn_merge_sheet`
 *   POST /v1/datasets/{d}/merges/dry-run                      `drawn_merge_dry_run`
 *   POST /v1/datasets/{d}/merges                              `merge_drawn_dataset` (201)
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes:
 *
 *  1. the right, `merge_datasets` (`_MERGES`): 403 `{"detail": "Missing right: merge_datasets"}`;
 *  2. the dataset's gate (`require_studio_dataset`): 404 `{"detail": "not_found"}`;
 *  3. the body (`DrawnMergeInput`, `extra="forbid"`: `target_dataset_id`, `item_ids` 1 to 5,000, `matches`, `mapping`), or the sheet's
 *     `mapping` query (`_merge_mapping`: 422 `not_a_mapping`);
 *  4. `merges.drawn`: a dataset that is not drawn, 409 `not_drawn`;
 *  5. `merges.target`: a dataset this reader may not merge into (none of that id, another unit's, one they are no Author of: an
 *     administrator is no Author by being one), 404 `not_a_target`, alike for all;
 *  6. the handler: the mapping's types (`not_a_type`), a merge already waiting (`merge_waiting`, the merge alone), each chosen match
 *     offered now (`not_a_match`), each item one of the drawing's the reader may see (404 `item_not_found`), and **every check again**:
 *     a ticked item that fails one is refused, 422 `check_failed`, "{label} cannot be promoted: {its first problem}".
 *
 * The targets are what `targets` answers the reader: the seed lists only the datasets they are an Author of. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";

export interface FakeItem {
  item_id: string;
  element_id: string;
  kind: "node" | "link" | "picture" | "match";
  type: string;
  label: string;
  marking: string;
  follows: boolean;
  source: string | null;
  target: string | null;
  problems: string[];
}

export interface FakeTarget {
  dataset_id: string;
  name: string;
  highest_marking: string;
  policy: "author_promotes" | "second_person_reviews";
}

export interface FakeMatch {
  drawn: string;
  drawn_label: string;
  loaded: string;
  loaded_label: string;
  loaded_type: string;
  score: number;
  why: string;
}

export interface DrawnMergeSeed {
  /** The dataset is drawn (else `not_drawn`). */
  drawn: boolean;
  drawnName: string;
  /** The datasets this reader is an Author of, of the drawing's unit. */
  targets: FakeTarget[];
  mapping: { kind: "node" | "link"; drawn_type: string; target_type: string | null; items: number; why_not: string | null; choices: string[]; drawn_properties: string[] }[];
  targetTypes: { kind: "node" | "link"; name: string; properties: string[]; required: string[] }[];
  items: FakeItem[];
  /** The matches offered under no mapping chosen; a node mapped to another type is matched as that type (here: no match). */
  matches: FakeMatch[];
  moreMatches?: boolean;
  checks: { name: string; passed: boolean; words: string }[];
  /** A merge of this drawing already waiting for review. */
  waiting?: boolean;
}

const HELD = new WeakMap<Person, DrawnMergeSeed>();
export function seedDrawnMerge(person: Person, seed: DrawnMergeSeed): void {
  HELD.set(person, seed);
}

export const NOT_A_TARGET_WORDS = "No dataset of that id may take this drawing from you.";
export const NOT_DRAWN_WORDS = "Only a drawn dataset is merged into another from here.";

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const pydantic = (res: ServerResponse, loc: (string | number)[], type: string, msg: string): true => json(res, 422, { detail: [{ type, loc, msg }] });

interface Choice {
  kind: "node" | "link";
  drawn_type: string;
  target_type: string | null;
  properties: { drawn_property: string; target_property: string | null }[];
}

function readChoices(value: unknown): Choice[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const out: Choice[] = [];
  for (const raw of value) {
    const c = raw as Record<string, unknown> | null;
    if (!c || (c["kind"] !== "node" && c["kind"] !== "link") || typeof c["drawn_type"] !== "string") return null;
    if (!(c["target_type"] === null || typeof c["target_type"] === "string")) return null;
    if (Object.keys(c).some((k) => !["kind", "drawn_type", "target_type", "properties"].includes(k))) return null;
    const props = c["properties"] ?? [];
    if (!Array.isArray(props)) return null;
    out.push({ kind: c["kind"], drawn_type: c["drawn_type"], target_type: c["target_type"] as string | null, properties: props as Choice["properties"] });
  }
  return out;
}

const SAMPLE_PROMOTION = {
  id: "p-merge-1",
  load_id: "drawn-merge-1",
  trigger: "drawn_merge",
  dataset_id: "",
  dataset_name: "",
  case_id: "case-harbour",
  case_name: "Harbour review",
  board_id: null,
  proposed_by: "analyst-1",
  proposed_by_name: "Analyst One",
  proposed_at: "2026-11-29T09:00:00Z",
  reviewed_by: null,
  reviewed_by_name: null,
  reviewed_at: null,
  reason: null,
  left_out: [],
  revert_command: null,
  may_review: false,
  why_not: null,
};

export interface DrawnMergeAsked {
  method: string;
  datasetId: string;
  /** "merge-targets", "merge-sheet", "merges/dry-run" or "merges". */
  route: string;
  query: URLSearchParams;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
}

/** Answers the four routes in their order; false for a method none of them takes. */
export function answerDrawnMerge(res: ServerResponse, asked: DrawnMergeAsked): boolean {
  const { method, route } = asked;
  const isGet = route === "merge-targets" || route === "merge-sheet";
  if (isGet ? method !== "GET" : method !== "POST") return false;
  // 1. the right; 2. the dataset's gate.
  if (!asked.has("merge_datasets")) return json(res, 403, { detail: "Missing right: merge_datasets" });
  if (!asked.visibleDataset(asked.datasetId)) return json(res, 404, { detail: "not_found" });
  const seed = HELD.get(asked.person);
  // 3. the body, or the sheet's mapping.
  let chosen: Choice[] = [];
  let sent: Record<string, unknown> = {};
  if (route === "merge-sheet") {
    if (asked.query.get("target") === null) return pydantic(res, ["query", "target"], "missing", "Field required");
    const given = asked.query.get("mapping");
    if (given) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(given);
      } catch {
        parsed = undefined;
      }
      const read = readChoices(parsed);
      if (read === null) return json(res, 422, { error: "not_a_mapping", detail: "The mapping could not be read: choose from Map again." });
      chosen = read;
    }
  } else if (!isGet) {
    try {
      const parsed: unknown = JSON.parse(asked.body);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
      sent = parsed as Record<string, unknown>;
    } catch {
      return pydantic(res, ["body"], "model_attributes_type", "Input should be a valid dictionary");
    }
    const extra = Object.keys(sent).filter((k) => !["target_dataset_id", "item_ids", "matches", "mapping"].includes(k));
    if (extra.length > 0) return pydantic(res, ["body", extra[0] as string], "extra_forbidden", "Extra inputs are not permitted");
    if (typeof sent["target_dataset_id"] !== "string") return pydantic(res, ["body", "target_dataset_id"], "missing", "Field required");
    const ids = sent["item_ids"];
    if (!Array.isArray(ids) || ids.length < 1) return pydantic(res, ["body", "item_ids"], "too_short", "List should have at least 1 item after validation, not 0");
    if (ids.length > 5000) return pydantic(res, ["body", "item_ids"], "too_long", "List should have at most 5000 items after validation");
    const matches = sent["matches"] ?? [];
    if (!Array.isArray(matches) || matches.some((m) => typeof m !== "object" || m === null || Object.keys(m).sort().join() !== "drawn,loaded")) {
      return pydantic(res, ["body", "matches"], "list_type", "Input should be a valid list");
    }
    const read = readChoices(sent["mapping"] ?? []);
    if (read === null) return pydantic(res, ["body", "mapping"], "list_type", "Input should be a valid list");
    chosen = read;
  }
  // 4. a drawn dataset.
  if (seed === undefined || !seed.drawn) return json(res, 409, { error: "not_drawn", detail: NOT_DRAWN_WORDS });
  if (route === "merge-targets") return json(res, 200, { drawn_dataset_id: asked.datasetId, drawn_name: seed.drawnName, targets: seed.targets });
  // 5. a target this reader may merge into.
  const targetId = route === "merge-sheet" ? (asked.query.get("target") as string) : (sent["target_dataset_id"] as string);
  const target = seed.targets.find((t) => t.dataset_id === targetId);
  if (target === undefined) return json(res, 404, { error: "not_a_target", detail: NOT_A_TARGET_WORDS });
  // 6. the handler: the mapping first.
  for (const c of chosen) {
    if (c.target_type !== null && !seed.targetTypes.some((t) => t.kind === c.kind && t.name === c.target_type)) {
      return json(res, 422, { error: "not_a_type", detail: `${c.target_type} is not a ${c.kind === "link" ? "link " : ""}type of ${target.name}'s model: choose from Map again.` });
    }
  }
  const retyped = new Set(chosen.filter((c) => c.target_type !== null && c.target_type !== c.drawn_type).map((c) => c.drawn_type));
  const leftOutTypes = new Set(chosen.filter((c) => c.target_type === null).map((c) => c.drawn_type));
  // A node retyped is looked for as its new type (none here), and one left out has none.
  const offered = seed.matches.filter((m) => {
    const item = seed.items.find((i) => i.element_id === m.drawn);
    return item !== undefined && !retyped.has(item.type) && !leftOutTypes.has(item.type);
  });
  if (route === "merge-sheet") {
    const mapping = seed.mapping.map((m) => {
      const c = chosen.find((x) => x.kind === m.kind && x.drawn_type === m.drawn_type);
      return c === undefined ? m : { ...m, target_type: c.target_type };
    });
    return json(res, 200, {
      drawn_dataset_id: asked.datasetId,
      drawn_name: seed.drawnName,
      target_dataset_id: target.dataset_id,
      target_name: target.name,
      highest_marking: target.highest_marking,
      policy: target.policy,
      mapping,
      target_types: seed.targetTypes,
      matches: offered,
      more_matches: seed.moreMatches ?? false,
      items: seed.items,
      checks: seed.checks,
      recorded_as: recordedAs(target),
    });
  }
  if (route === "merges" && seed.waiting) return json(res, 409, { error: "merge_waiting", detail: "A merge of this drawing is waiting for review: it is decided first." });
  const picks = sent["matches"] as { drawn: string; loaded: string }[] | undefined;
  for (const p of picks ?? []) {
    if (!offered.some((m) => m.drawn === p.drawn && m.loaded === p.loaded)) {
      return json(res, 422, { error: "not_a_match", detail: "One of the chosen matches is not offered: choose from Match again." });
    }
  }
  const ticked = [...new Set(sent["item_ids"] as string[])].filter((id) => !seed.items.some((i) => i.item_id === id && leftOutTypes.has(i.type)));
  for (const id of ticked) if (!seed.items.some((i) => i.item_id === id)) return json(res, 404, { error: "item_not_found" });
  // Every check again: a ticked item that fails one is refused.
  for (const id of ticked) {
    const item = seed.items.find((i) => i.item_id === id) as FakeItem;
    if (item.problems.length > 0) return json(res, 422, { error: "check_failed", detail: `${item.label} cannot be promoted: ${item.problems[0] as string}` });
  }
  const goes = seed.items.filter((i) => ticked.includes(i.item_id));
  const nodes = goes.filter((i) => i.kind === "node").length;
  const links = goes.length - nodes;
  if (route === "merges/dry-run") {
    return json(res, 200, {
      target_dataset_id: target.dataset_id,
      nodes,
      links,
      matches: (picks ?? []).length,
      retyped: goes.filter((i) => i.kind === "node" && retyped.has(i.type)).length,
      not_carried: [],
      left_out: seed.items.filter((i) => leftOutTypes.has(i.type)).map((i) => ({ item_id: i.item_id, label: i.label, why: `Its type, ${i.type}, goes into no type of ${target.name} (Map): it stays on the drawing, read-only.` })),
      recorded_as: recordedAs(target),
    });
  }
  return json(res, 201, {
    ...SAMPLE_PROMOTION,
    dataset_id: target.dataset_id,
    dataset_name: target.name,
    status: target.policy === "author_promotes" ? "committed" : "awaiting_review",
    nodes,
    links,
  });
}

/** `promotions._recorded_as`, word for word, for a drawn merge. */
function recordedAs(target: FakeTarget): string {
  const how =
    target.policy === "author_promotes"
      ? "committed at once (the Author promotes)"
      : "sent for review by a second person: one of the dataset's Authors who may review promotions";
  return `One load into ${target.name} (trigger drawn_merge), ${how}. Each item stays drawn and keeps its marking and grading; it is listed in the Ingest Studio's Analyst promotions and reverted like any load.`;
}
