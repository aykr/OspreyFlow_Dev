/**
 * The fake Conduit's answer to a dataset's removed cases' layers (slice IS5d3b; scenario RP, rows RP13 to RP23), as `services/api/app.py`
 * and `promotions.py` answer them:
 *
 *   GET    /v1/datasets/{d}/removed-cases                             `removed_case_layers` (counts only)
 *   POST   /v1/datasets/{d}/removed-cases/{case}/merge-sheet          `open_layer_merge`: opening it grants a read of that one layer
 *   GET    /v1/datasets/{d}/layer-merges/{grant}                      `read_layer_merge`, through the grant
 *   POST   /v1/datasets/{d}/layer-merges/{grant}                      `merge_removed_case_layer` (201), closing the grant
 *   DELETE /v1/datasets/{d}/layer-merges/{grant}                      `cancel_layer_merge` (204), closing the grant
 *   POST   /v1/datasets/{d}/removed-cases/{case}/delete/dry-run       `dry_run_delete_removed_case_layer`
 *   DELETE /v1/datasets/{d}/removed-cases/{case}/layer                `delete_removed_case_layer`
 *
 * It refuses as the real routes do, in their order (rule 15): the right to investigate (`_LAYER_WRITES`) on every write; the dataset's
 * gate; the body (`LayerMergeInput`, `extra="forbid"`, `item_ids` 1 to 5,000); then `_an_author` (403 `not_an_author`); then
 * `_removed_case` (404 `case_not_linked` for an open case or none alike, 404 `no_layer`); a composite's layer is never merged (409);
 * through a grant, one not open or not the holder's is 403 `no_open_grant`; a merge re-checks every item (422 `check_failed`). Every
 * grant opened is recorded, so a test can show no grant is opened without a press. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";
import type { FakeItem } from "./drawnMergeConduit.js";

export interface FakeRemovedCase {
  investigation_id: string;
  name: string;
  items: number;
  links: number;
  size_bytes: number;
  mergeable: boolean;
  why_not: string | null;
  /** False for a case that holds no layer. */
  layer: boolean;
}

export interface RemovedLayersSeed {
  author: boolean;
  datasetName: string;
  policy: "author_promotes" | "second_person_reviews";
  cases: FakeRemovedCase[];
  items: Record<string, FakeItem[]>;
  /** Grants opened, in order: the case each was opened for, and whether it is still open. */
  grants: { id: string; caseId: string; open: boolean }[];
  deleted: string[];
}

const HELD = new WeakMap<Person, RemovedLayersSeed>();
export function seedRemovedLayers(person: Person, seed: RemovedLayersSeed): void {
  HELD.set(person, seed);
}
export const removedSeedOf = (person: Person): RemovedLayersSeed | undefined => HELD.get(person);

export const NOT_AN_AUTHOR_LAYER_WORDS = "Only one of the dataset's Authors may merge or delete a removed case's layer.";
export const NO_LAYER_WORDS = "That case holds no layer.";
export const DELETED_WORDS = "The layer was deleted: its items are withdrawn and kept in the audit. Promoted items were not touched.";

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

export interface RemovedAsked {
  method: string;
  datasetId: string;
  /** "list", "open", "dry-run", "delete" or "grant". */
  route: string;
  caseId: string;
  grantId: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
}

/** Answers the seven routes in their order; false for a method none of them takes. */
export function answerRemovedLayers(res: ServerResponse, asked: RemovedAsked): boolean {
  const { method, route } = asked;
  const ok =
    (route === "list" && method === "GET") ||
    (route === "open" && method === "POST") ||
    (route === "dry-run" && method === "POST") ||
    (route === "delete" && method === "DELETE") ||
    (route === "grant" && (method === "GET" || method === "POST" || method === "DELETE"));
  if (!ok) return false;
  const write = !(method === "GET");
  if (write && !asked.has("investigate")) return json(res, 403, { detail: "Missing right: investigate" });
  if (!asked.visibleDataset(asked.datasetId)) return json(res, 404, { detail: "not_found" });
  const seed = HELD.get(asked.person);
  let itemIds: string[] = [];
  if (route === "grant" && method === "POST") {
    let sent: Record<string, unknown>;
    try {
      sent = JSON.parse(asked.body) as Record<string, unknown>;
    } catch {
      return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
    }
    if (Object.keys(sent).some((k) => k !== "item_ids")) return json(res, 422, { detail: [{ type: "extra_forbidden", loc: ["body"], msg: "Extra inputs are not permitted" }] });
    const ids = sent["item_ids"];
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 5000) return json(res, 422, { detail: [{ type: "too_short", loc: ["body", "item_ids"], msg: "List should have at least 1 item after validation, not 0" }] });
    itemIds = ids as string[];
  }
  if (seed === undefined || !seed.author) return json(res, 403, { error: "not_an_author", detail: NOT_AN_AUTHOR_LAYER_WORDS });
  if (route === "list") {
    return json(res, 200, {
      dataset_id: asked.datasetId,
      cases: seed.cases.filter((c) => !seed.deleted.includes(c.investigation_id)).map((c) => ({ investigation_id: c.investigation_id, name: c.name, items: c.items + c.links, mergeable: c.mergeable, why_not: c.why_not })),
    });
  }
  const sheetOf = (grantId: string, caseId: string) => {
    const c = seed.cases.find((x) => x.investigation_id === caseId) as FakeRemovedCase;
    return {
      grant_id: grantId,
      investigation_id: caseId,
      case_name: c.name,
      dataset_id: asked.datasetId,
      dataset_name: seed.datasetName,
      highest_marking: "OFFICIAL-SENSITIVE",
      policy: seed.policy,
      items: seed.items[caseId] ?? [],
      checks: [{ name: "ceiling", passed: true, words: "Every item is at or below the dataset's highest allowed marking." }],
      warnings: [],
      recorded_as: `One load into ${seed.datasetName} (trigger layer_merge).`,
    };
  };
  if (route === "grant") {
    const grant = seed.grants.find((g) => g.id === asked.grantId);
    if (grant === undefined || !grant.open) return json(res, 403, { error: "no_open_grant", detail: "This merge is closed: open Merge into the dataset again to read the layer." });
    if (method === "GET") return json(res, 200, sheetOf(grant.id, grant.caseId));
    if (method === "DELETE") {
      grant.open = false;
      res.writeHead(204);
      res.end();
      return true;
    }
    const items = seed.items[grant.caseId] ?? [];
    for (const id of itemIds) {
      const item = items.find((i) => i.item_id === id);
      if (item === undefined) return json(res, 404, { error: "item_not_found" });
      if (item.problems.length > 0) return json(res, 422, { error: "check_failed", detail: `${item.label} cannot be promoted: ${item.problems[0] as string}` });
    }
    grant.open = false;
    return json(res, 201, {
      id: `p-layer-${grant.id}`,
      load_id: `layer-merge-${grant.caseId}`,
      trigger: "layer_merge",
      dataset_id: asked.datasetId,
      dataset_name: seed.datasetName,
      case_id: grant.caseId,
      case_name: (seed.cases.find((c) => c.investigation_id === grant.caseId) as FakeRemovedCase).name,
      board_id: null,
      proposed_by: "analyst-1",
      proposed_by_name: "Analyst One",
      proposed_at: "2026-11-29T09:00:00Z",
      status: seed.policy === "author_promotes" ? "committed" : "awaiting_review",
      reviewed_by: null,
      reviewed_by_name: null,
      reviewed_at: null,
      reason: null,
      nodes: itemIds.length,
      links: 0,
      left_out: [],
      revert_command: null,
      may_review: false,
      why_not: null,
    });
  }
  // `_removed_case`: a removed case reading this dataset, holding a layer.
  const c = seed.cases.find((x) => x.investigation_id === asked.caseId && !seed.deleted.includes(x.investigation_id));
  if (c === undefined) return json(res, 404, { error: "case_not_linked", detail: "No removed case of that id reads this dataset." });
  if (!c.layer) return json(res, 404, { error: "no_layer", detail: NO_LAYER_WORDS });
  if (route === "open") {
    if (!c.mergeable) return json(res, 409, { error: "composite_never_merged", detail: c.why_not ?? "A composite's case's layer is never merged." });
    const id = `grant-${seed.grants.length + 1}`;
    seed.grants.push({ id, caseId: c.investigation_id, open: true });
    return json(res, 200, sheetOf(id, c.investigation_id));
  }
  if (route === "dry-run") {
    return json(res, 200, {
      investigation_id: c.investigation_id,
      action: "delete",
      items: c.items,
      links: c.links,
      size_bytes: c.size_bytes,
      would: `${c.name}'s layer holds ${c.items} items and ${c.links} links (${c.size_bytes} bytes). Deleting it withdraws those not promoted; promoted items are never touched. Nothing has been written.`,
    });
  }
  seed.deleted.push(c.investigation_id);
  return json(res, 200, { investigation_id: c.investigation_id, words: DELETED_WORDS });
}
