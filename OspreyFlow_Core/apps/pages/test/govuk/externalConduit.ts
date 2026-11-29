/**
 * The fake Conduit's answer to a deployed pipeline's external orchestration and quota (slice IS5d5; scenario XO), as
 * `services/api/app.py` answers it:
 *
 *   GET    /v1/investigations/{id}/ingest/recipes/{rid}/owned-externally   `read_pipeline_owned_externally`
 *   PUT    /v1/investigations/{id}/ingest/recipes/{rid}/owned-externally   `mark_pipeline_owned_externally`
 *   DELETE /v1/investigations/{id}/ingest/recipes/{rid}/owned-externally   `clear_pipeline_owned_externally` (204)
 *   GET    /v1/investigations/{id}/ingest/recipes/{rid}/quota              `read_pipeline_quota`
 *
 * It refuses as the real routes do, in their order (rule 15): the right (`schedule_pipelines` for owned externally, `run_pipelines` for
 * the quota); then the case's gate (the viewer's level for a read, the editor's for a write, then the composite refusal); then the recipe's
 * gate (404, alike for none and another unit's); for a write, the Source approver role (its right `publish_pipelines`); then the body
 * (`ExternallyOwnedInput`, `extra="forbid"`, `client_id` matching `_CLIENT_ID`); then the handler: not deployed (409), a schedule of its
 * own (409), a deployment's own client (422). The quota's day count goes only to a holder of `administer_system`; a case that does not
 * read the recipe's dataset is told the quota is withheld (422). The drafts are `publishConduit.ts`'s. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { CaseRow, Person } from "../support/fakeConduit.js";
import { COMPOSITE_CASE_WORDS, seedOf } from "./publishConduit.js";
import { SOURCE_APPROVER_WORDS } from "./scheduleConduit.js";

export const DEPLOYMENT_CLIENT_WORDS = "that client is one of the deployment's own (osprey-…): name the orchestrator's own client";
export const QUOTA_WITHHELD_WORDS = "The quota is withheld: it counts this dataset's runs, which only a case that reads the dataset may read.";
const CLIENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** A dataset's quota and today's runs into it, by dataset. */
const QUOTAS = new WeakMap<Person, Record<string, { limit: number | null; today: number }>>();
export function seedQuotas(person: Person, quotas: Record<string, { limit: number | null; today: number }>): void {
  QUOTAS.set(person, quotas);
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

export interface ExternalAsked {
  method: string;
  caseId: string;
  recipeId: string;
  /** "owned-externally" or "quota". */
  route: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => CaseRow | undefined;
}

export function answerExternal(res: ServerResponse, asked: ExternalAsked): boolean {
  const { method, route, person } = asked;
  const isOwned = route === "owned-externally";
  if (isOwned ? !["GET", "PUT", "DELETE"].includes(method) : method !== "GET") return false;
  const write = method !== "GET";
  const right = isOwned ? "schedule_pipelines" : "run_pipelines";
  if (!asked.has(right)) return json(res, 403, { detail: `Missing right: ${right}` });
  const opened = asked.visibleCase(asked.caseId);
  if (opened === undefined || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { error: "investigation_not_found" });
  if (write) {
    if (opened.level === "viewer") return json(res, 403, { detail: "editor access is needed on this case; this account has viewer" });
    if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_CASE_WORDS });
  }
  const found = seedOf(person).drafts.find((d) => d.recipe_id === asked.recipeId);
  if (found === undefined) return json(res, 404, { error: "studio_recipe_not_found" });
  if (!isOwned) {
    if (found.dataset_id !== null && !(opened.dataset_ids ?? []).includes(found.dataset_id)) {
      return json(res, 422, { error: "recipe_rule", problems: [QUOTA_WITHHELD_WORDS] });
    }
    const q = QUOTAS.get(person)?.[found.dataset_id ?? ""] ?? { limit: null, today: 0 };
    return json(res, 200, {
      quota: q.limit === null ? null : { scope: "dataset", key: found.dataset_id, runs_per_day: q.limit, alert_at_share: 0.8 },
      runs_today: asked.has("administer_system") ? q.today : null,
      used: q.limit !== null && q.today >= q.limit,
    });
  }
  if (method === "GET") return json(res, 200, found.owned_externally_by ? { client_id: found.owned_externally_by } : null);
  if (!asked.has("publish_pipelines")) return json(res, 403, { detail: SOURCE_APPROVER_WORDS });
  if (method === "DELETE") {
    found.owned_externally_by = null;
    res.writeHead(204);
    res.end();
    return true;
  }
  let sent: Record<string, unknown>;
  try {
    sent = JSON.parse(asked.body) as Record<string, unknown>;
  } catch {
    return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
  }
  if (Object.keys(sent).some((k) => k !== "client_id")) return json(res, 422, { detail: [{ type: "extra_forbidden", loc: ["body"], msg: "Extra inputs are not permitted" }] });
  if (typeof sent["client_id"] !== "string" || !CLIENT_ID.test(sent["client_id"])) {
    return json(res, 422, { detail: [{ type: "string_pattern_mismatch", loc: ["body", "client_id"], msg: "String should match pattern" }] });
  }
  if (found.status !== "published") return json(res, 409, { detail: "only a deployed pipeline can be owned externally" });
  if (found.schedule_cron || found.schedule_watch) return json(res, 409, { detail: "the pipeline has a schedule of its own: clear it first, so nobody sets both" });
  if (sent["client_id"].toLowerCase().startsWith("osprey-")) return json(res, 422, { detail: DEPLOYMENT_CLIENT_WORDS });
  found.owned_externally_by = sent["client_id"];
  return json(res, 200, { client_id: sent["client_id"] });
}
