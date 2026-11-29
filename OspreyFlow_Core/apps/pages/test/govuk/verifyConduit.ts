/**
 * The fake Conduit's answer to a pipeline's Test (slice IS5g1; scenario VF), as `services/api/app.py` answers it:
 *
 *   POST /v1/investigations/{id}/ingest/recipes/{rid}/verify    `verify_studio_recipe`
 *
 * It refuses as the real route does, in its order (rule 15): the right, `verify_pipelines`; the case's gate at the editor's level
 * (`InvestigationEditorDep`: 404 for a case not theirs, 403 in words for a viewer); the recipe's gate (404, alike for none and another
 * unit's); then the handler's refusals by their codes (409 `row_template_missing` and `recipe_not_ready_for_profile` with no detail; 422
 * `ontology_violation`, `connector_not_available`, `source_unreadable` and `source_handling_incomplete` with one). A Test that runs
 * **writes one thing**, `mark_verified`, which Deploy gates on: the fake sets the draft's `verified_at`, so a test can show that only a
 * POST runs it. The drafts are `publishConduit.ts`'s. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { CaseRow, Person } from "../support/fakeConduit.js";
import { seedOf } from "./publishConduit.js";

const REPORTS = new WeakMap<Person, { reports: Record<string, unknown>; refuse?: Record<string, { status: number; body: unknown }> }>();
export function seedVerify(person: Person, seed: { reports: Record<string, unknown>; refuse?: Record<string, { status: number; body: unknown }> }): void {
  REPORTS.set(person, seed);
}

/** A report as `VerifyReport` serialises it, every field given. */
export function verifyReport(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    rows_read: 120,
    rows_deduplicated: 4,
    rows_already_loaded: 0,
    sample_is_whole_source: true,
    values_masked: false,
    entities_by_type: { Person: { created: 30, referenced: 5 }, Vehicle: { created: 12, referenced: 0 } },
    edges_by_type: { DROVE: { created: 18 } },
    rejections: [],
    nodes: [{ id: "node-secret-7", type: "Person", properties: { name: "Sam Example" } }],
    edges: [{ id: "edge-secret-9", type: "DROVE", source: "node-secret-7", target: "node-secret-8" }],
    would_raise: [],
    checks_not_judged: [],
    checks_judged: 0,
    model_version: 3,
    expert_steps: [],
    ...over,
  };
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

export interface VerifyAsked {
  method: string;
  caseId: string;
  recipeId: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => CaseRow | undefined;
}

export function answerVerify(res: ServerResponse, asked: VerifyAsked): boolean {
  if (asked.method !== "POST") return false;
  if (!asked.has("verify_pipelines")) return json(res, 403, { detail: "Missing right: verify_pipelines" });
  const opened = asked.visibleCase(asked.caseId);
  if (opened === undefined || (asked.person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { error: "investigation_not_found" });
  if (opened.level === "viewer") return json(res, 403, { detail: "editor access is needed on this case; this account has viewer" });
  const found = seedOf(asked.person).drafts.find((d) => d.recipe_id === asked.recipeId);
  if (found === undefined) return json(res, 404, { error: "studio_recipe_not_found" });
  const seed = REPORTS.get(asked.person) ?? { reports: {} };
  const refused = seed.refuse?.[found.recipe_id];
  if (refused) return json(res, refused.status, refused.body);
  found.verified_at = "2026-11-29T10:00:00Z";
  return json(res, 200, seed.reports[found.recipe_id] ?? verifyReport());
}
