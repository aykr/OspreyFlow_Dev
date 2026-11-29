/**
 * The fake Conduit's answer to a pipeline's draft read, its deploy and its run (slice IS5e1; scenario PB), as `services/api/app.py`
 * answers them:
 *
 *   GET  /v1/investigations/{id}/ingest/recipes/{rid}            `get_studio_recipe_draft` (the highest version)
 *   POST /v1/investigations/{id}/ingest/recipes/{rid}/publish    `publish_studio_recipe` (Deploy)
 *   POST /v1/investigations/{id}/ingest/recipes/{rid}/run        `run_studio_recipe` (Run now)
 *   POST /v1/investigations/{id}/ingest/recipes/{rid}/versions   `create_studio_recipe_version` (Reopen for editing, slice IS5e3)
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes: the route's own `dependencies` in the order
 * listed, then the handler's parameters as declared, then the body, then the handler:
 *
 *  1. the right: `edit_pipelines` for the read and the reopening, `publish_pipelines` for the deploy, `run_pipelines` for the run: 403
 *     `{"detail": "Missing right: …"}`;
 *  2. the case's gate (`InvestigationViewerDep` for the read, `InvestigationEditorDep` for the writes): 404
 *     `{"error": "investigation_not_found"}`, or 403 with words for a viewer on a write. For the writes it runs inside
 *     `NoLoadingInACompositeCase`, which then refuses a composite's case or a drawn dataset's (409);
 *  3. the recipe's gate (`AuthorizedStudioRecipeDep`): 404 `{"error": "studio_recipe_not_found"}`, alike for none and another
 *     unit's. The Source approver and Loader roles come next; each is the route's own right (`_STUDIO_ROLE_RIGHT`), so it refuses
 *     nothing the right has not. A run then refuses a source marked above the reader's clearance (403 `source_above_clearance`);
 *  4. the body (`PublishRecipeInput`, `RunRecipeInput`: optional fields; FastAPI's 422 for a body that is not an object);
 *  5. the handler. A deploy's 422s (`pipeline_invalid`, `pipeline_not_runnable`, `recipe_not_mapped`, `pack_not_composed`, a
 *     refresh needing a key) come before the store's 409s, `studio_recipe_not_a_draft` then `studio_recipe_not_verified`. A run of
 *     a pipeline that is not deployed is 409 `recipe_not_runnable`; a file changed since Test is 409 `source_changed_since_verify`.
 *
 * A reopening takes no body. Its handler (`studio_recipes.py` `create_new_version`) refuses a pipeline that is neither deployed nor
 * flagged (409 `studio_recipe_cannot_version`), else supersedes the deployed version and answers 201 with a new draft one version
 * ahead, in the same dataset, holding no schedule, no watch and no Test (the new row's INSERT names none of them). Who owns it
 * externally is kept by recipe, not by version (`studio_external_owners`), so it stays.
 *
 * The brief gave the role before the case; the roles are the routes' own rights, so the order changes nothing. Synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { CaseRow, Person } from "../support/fakeConduit.js";

/** A pipeline as `StudioRecipeDraft` serialises it: the fields the page and the fake read, and enough beside them. */
export interface FakeDraft {
  recipe_id: string;
  label: string;
  version: number;
  status: "draft" | "published" | "flagged" | "superseded";
  dataset_id: string | null;
  schedule_cron: string | null;
  schedule_watch: string | null;
  schedule_timezone: string | null;
  verified_at: string | null;
  published_by: string | null;
  published_at: string | null;
  git_path: string | null;
  /** The schedule's state (slice IS5e2): paused and why, who set it, and who owns it externally. */
  schedule_paused?: boolean;
  schedule_paused_reason?: string | null;
  schedule_owner?: string | null;
  owned_externally_by?: string | null;
}

export interface PublishSeed {
  drafts: FakeDraft[];
  /** A deploy's handler-level refusal (a 422 the real route answers before the store's 409s), by recipe. */
  refuseDeploy?: Record<string, { status: number; body: unknown }>;
  /** A run's refusal after the gates (a file changed since Test), by recipe. */
  refuseRun?: Record<string, { status: number; body: unknown }>;
  /** Recipes whose source is marked above the person's clearance. */
  aboveClearance?: string[];
  /** What a run answers, by recipe. */
  reports?: Record<string, unknown>;
}

const HELD = new WeakMap<Person, PublishSeed>();

export function seedPublish(person: Person, seed: PublishSeed): void {
  HELD.set(person, seed);
}

/** The person's seed, for the schedule's routes (slice IS5e2, `scheduleConduit.ts`), which act on the same drafts. */
export function seedOf(person: Person): PublishSeed {
  return HELD.get(person) ?? { drafts: [] };
}

export function draft(over: Partial<FakeDraft> = {}): FakeDraft {
  return {
    recipe_id: "r1",
    label: "Calls into events",
    version: 3,
    status: "draft",
    dataset_id: "harbour-extract",
    schedule_cron: null,
    schedule_watch: null,
    schedule_timezone: null,
    verified_at: "2026-11-27T10:00:00Z",
    published_by: null,
    published_at: null,
    git_path: null,
    schedule_paused: false,
    schedule_paused_reason: null,
    schedule_owner: null,
    owned_externally_by: null,
    ...over,
  };
}

/** A run's report as `LoadReportView` serialises it, every count given. */
export function report(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    load_id: "load-7",
    recipe_id: "r1",
    recipe_version: 3,
    rows_read: 120,
    rows_deduplicated: 0,
    rows_already_loaded: 0,
    nodes_created: 40,
    nodes_referenced: 12,
    edges_created: 75,
    rejections: [{ row_number: 9, reason: "a date it could not read" }],
    rows_held: 2,
    rule_notes: ["Repeated caller held 2 rows for review."],
    drawn_watch_alerts: 0,
    resolution_jobs: [],
    expert_steps: [],
    refresh_notes: [],
    withheld: false,
    ...over,
  };
}

export const ABOVE_CLEARANCE_WORDS =
  "This source is marked above your clearance, so you cannot load it. A loader cleared for its marking must run it.";
export const COMPOSITE_CASE_WORDS =
  "This case reads the composite “Harbour prison extract (synthetic)”, which is read-only for now: do this in a case that reads that dataset.";

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

export interface PublishAsked {
  method: string;
  caseId: string;
  recipeId: string;
  /** "" for the draft, "publish", "run" or "versions". */
  action: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => CaseRow | undefined;
}

/** Answers the three routes in their order; false for a path or a method none of them takes. */
export function answerPublish(res: ServerResponse, asked: PublishAsked): boolean {
  const { method, action, person } = asked;
  const route =
    method === "GET" && action === "" ? "read" : method === "POST" && (action === "publish" || action === "run" || action === "versions") ? action : null;
  if (route === null) return false;
  // The draft read is Connect's too (IS5f1's fake, `connectConduit.ts`): a person this fake was not seeded for is passed on to it
  // (STU2's merge of the two streams, 29 November 2026).
  if (route === "read" && !HELD.has(person)) return false;
  const right = route === "read" || route === "versions" ? "edit_pipelines" : route === "publish" ? "publish_pipelines" : "run_pipelines";
  // 1. the right.
  if (!asked.has(right)) return json(res, 403, { detail: `Missing right: ${right}` });
  // 2. the case's gate, at the viewer's level for the read and the editor's for a write; then the composite and drawn refusals.
  const opened = asked.visibleCase(asked.caseId);
  if (opened === undefined || (person.casesDenied ?? []).includes(opened.id)) return json(res, 404, { error: "investigation_not_found" });
  if (route !== "read") {
    if (opened.level === "viewer") return json(res, 403, { detail: "editor access is needed on this case; this account has viewer" });
    if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: COMPOSITE_CASE_WORDS });
    if (person.datasetKind === "drawn") {
      return json(res, 409, { error: "drawn_not_loaded", detail: "a drawn dataset is drawn on its board, not loaded: nothing is loaded or run into it, and it reaches another dataset by being merged into it" });
    }
  }
  // 3. the recipe's gate: one of the person's unit's, else not found, alike for none and another unit's.
  const seed = HELD.get(person) ?? { drafts: [] };
  const found = seed.drafts.find((d) => d.recipe_id === asked.recipeId);
  if (found === undefined) return json(res, 404, { error: "studio_recipe_not_found" });
  // The real draft read (`_row_to_draft`) never fills `owned_externally_by`: the marker lives in `studio_external_owners`, read
  // through `GET …/owned-externally` (IS5d5), and only an external run sees it applied. So the read answers it as null; the 409
  // below still judges by the fake's own marker (catch-up, 29 November 2026).
  if (route === "read") return json(res, 200, { ...found, owned_externally_by: null });
  if (route === "versions") {
    // No body; the Source author role is the route's own right. The store keeps the deployed version as superseded (the fake keeps
    // only the highest, which is what the draft read answers).
    if (found.status !== "published" && found.status !== "flagged") return json(res, 409, { error: "studio_recipe_cannot_version" });
    Object.assign(found, {
      version: found.version + 1,
      status: "draft",
      schedule_cron: null,
      schedule_watch: null,
      schedule_timezone: null,
      schedule_paused: false,
      schedule_paused_reason: null,
      schedule_owner: null,
      verified_at: null,
      published_by: null,
      published_at: null,
      git_path: null,
    });
    return json(res, 201, found);
  }
  if (route === "run" && (seed.aboveClearance ?? []).includes(found.recipe_id)) {
    return json(res, 403, { error: "source_above_clearance", detail: ABOVE_CLEARANCE_WORDS });
  }
  // 4. the body: an object of optional fields.
  let parsed: unknown = {};
  if (asked.body !== "") {
    try {
      parsed = JSON.parse(asked.body);
    } catch {
      return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    }
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
  }
  // 5. the handler.
  if (route === "publish") {
    const refused = seed.refuseDeploy?.[found.recipe_id];
    if (refused) return json(res, refused.status, refused.body);
    if (found.status !== "draft") return json(res, 409, { error: "studio_recipe_not_a_draft" });
    if (found.verified_at === null) return json(res, 409, { error: "studio_recipe_not_verified" });
    const sent = parsed as { schedule_cron?: string | null; schedule_watch?: string | null; schedule_timezone?: string | null };
    found.status = "published";
    found.schedule_cron = sent.schedule_cron ?? null;
    found.schedule_watch = sent.schedule_watch ?? null;
    found.schedule_timezone = sent.schedule_timezone ?? null;
    found.published_by = person.id ?? "analyst-1";
    found.published_at = "2026-11-28T12:00:00Z";
    found.git_path = `recipes/${found.recipe_id}/v${found.version}.yaml`;
    return json(res, 200, found);
  }
  if (found.status !== "published") {
    return json(res, 409, { error: "recipe_not_runnable", detail: `pipeline '${found.recipe_id}' is '${found.status}', not published — only a published pipeline can be run` });
  }
  const refused = seed.refuseRun?.[found.recipe_id];
  if (refused) return json(res, refused.status, refused.body);
  return json(res, 200, seed.reports?.[found.recipe_id] ?? report({ recipe_id: found.recipe_id, recipe_version: found.version }));
}
