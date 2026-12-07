/**
 * The fake Conduit's answer to a dataset's registered sources (slices IS5b1 and IS5b2; scenario SN), as `services/api/app.py`
 * answers them:
 *
 *   GET  /v1/datasets/{d}/sources                         `list_dataset_sources`
 *   GET  /v1/datasets/{d}/sources/{s}                     `get_dataset_source`
 *   GET  /v1/datasets/{d}/sources/{s}/profile             `get_dataset_source_profile`
 *   GET  /v1/datasets/{d}/sources/{s}/lineage             `get_dataset_source_lineage`
 *   POST /v1/datasets/{d}/sources/{s}/read                `read_connector_source` (*Refresh now*)
 *   POST /v1/datasets/{d}/sources/{s}/refresh/pause       `pause_source_refresh`
 *   POST /v1/datasets/{d}/sources/{s}/refresh/resume      `resume_source_refresh`
 *
 * It refuses as the real routes do, in the real routes' order (rule 15), which FastAPI fixes: the route's own `dependencies` first,
 * in the order listed, then the handler's parameters in the order they are declared, then the handler's body:
 *
 *  1. the right: `add_ingest_files` for the reads and *Refresh now*, `schedule_pipelines` for pause and resume: 403
 *     `{"detail": "Missing right: …"}`;
 *  2. the dataset's gate (`StudioDatasetDep`): 404 `{"detail": "not_found"}`, the same for a dataset no case of the person's loads
 *     into and one that does not exist. For the three writes it runs inside `NoLoadingAComposite`, which then refuses a composite
 *     (409 `composite_read_only`) or a drawn dataset (409 `drawn_not_loaded`), with their words;
 *  3. the Source author role (`SourceAuthorDep`, which is the right to edit pipelines): 403 with `studio_role_refusal`'s words;
 *  4. the source (`_source_of`): 404 `{"detail": "not_found"}`, the same for one of another dataset and one that does not exist;
 *  5. then each route's own: *Refresh now* on a file source is 422 `{"detail": {"error": "read_refused", "detail": …}}`; a pause's
 *     body is `PauseRefreshInput` (`reason` text of at most 500 characters, or none), FastAPI's own 422 with a list otherwise.
 *
 * The brief (IS5b1) gave the role before the dataset's gate; a probe of FastAPI's order on the route's shape gave the order above.
 * Everything here is synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import { DATASET } from "../support/studioWorld.js";

/** `studio_role_refusal(StudioRole.SOURCE_AUTHOR)` as `services/api/app.py` words it for the built-in roles. */
export const ROLE_WORDS =
  "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";

/** `read_connector_source`'s refusal of a file source, as `services/api/app.py` words it. */
export const FILE_READ_WORDS = "A file source is read from its file: upload the new file instead.";

/** One registered source as `SourceTable` (`packages/schemas/sources.py`) serialises it, every field present. */
export function source(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "src-calls",
    dataset_id: DATASET,
    connection_id: "conn-ingest-files",
    name: "Call records 2026",
    location: "ingest/calls_2026.csv",
    connector_profile: "generic-csv",
    handling: { classification: "OFFICIAL" },
    legal_basis: "Synthetic test basis",
    refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null, owner: null, paused: false, paused_reason: null },
    read: null,
    version: 2,
    created_by: "alice-1",
    created_at: "2026-11-20T09:00:00Z",
    updated_by: "alice-1",
    updated_at: "2026-11-21T09:00:00Z",
    default_marking: null,
    default_marking_set_by: null,
    default_marking_set_at: null,
    ...over,
  };
}

/** Two synthetic sources: one marked, with a legal basis, at its second version; one with neither. */
export function SOURCES(): Record<string, unknown>[] {
  return [
    source(),
    source({
      id: "src-subscribers",
      name: "Subscribers",
      location: "ingest/subscribers.csv",
      handling: {},
      legal_basis: null,
      version: 1,
      updated_by: null,
      updated_at: null,
    }),
  ];
}

/** What a seeded source's profile, lineage and read answer: the fake's own, never in the source's body. */
export interface SourceExtras {
  profile?: unknown;
  lineage?: unknown;
  /** *Refresh now*'s answer for a source read through a connection. */
  read?: { file: string | null; rows: number; cursor: string | null; words: string };
  /** A refusal *Refresh now* answers instead (a read refused or over a cap), status and body as the real route sends them. */
  readRefused?: { status: number; body: unknown };
}
const EXTRAS = new WeakMap<object, SourceExtras>();

/** Seeds a source's profile, lineage or read; returns the source, so a test can write `seed(source(...), {...})`. */
export function seed(made: Record<string, unknown>, extras: SourceExtras): Record<string, unknown> {
  EXTRAS.set(made, extras);
  return made;
}

/** A profile as `SourceProfile` (`packages/schemas/profile.py`) serialises it, two columns sampled. */
export function profile(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    rows_sampled: 120,
    sample_is_whole_source: true,
    values_masked: false,
    columns: [
      { name: "caller", sample_size: 120, null_count: 0, distinct_count: 41, inferred_type: "string", type_confidence: 1, sample_values: ["07700 900123", "07700 900456"], pattern_matches: [] },
      { name: "started_at", sample_size: 120, null_count: 3, distinct_count: 117, inferred_type: "datetime", type_confidence: 0.98, sample_values: ["2026-01-04T10:00:00Z"], pattern_matches: [] },
    ],
    anomalies: [],
    ...over,
  };
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};

const missingRight = (right: string): unknown => ({ detail: `Missing right: ${right}` });

/** The source as the route serialises it: its own fields, a copy, never the fake's extras. */
const asTable = (s: Record<string, unknown>): Record<string, unknown> => JSON.parse(JSON.stringify(s)) as Record<string, unknown>;

export interface SourcesAsked {
  method: string;
  /** The path after `/v1/datasets/{d}/sources`: "" for the list, else `/{s}`, `/{s}/profile` and so on. */
  rest: string;
  dataset: string;
  body: string;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
  datasetKind: "composite" | "drawn" | undefined;
  compositeWords: string;
  drawnWords: string;
  /** The person's own principal id, which a pause with no reason names. */
  principalId: string;
  sources: Record<string, unknown>[] | undefined;
}

/** Answers the sources routes in their order; false for a path or a method none of them takes. */
export function answerSources(res: ServerResponse, asked: SourcesAsked): boolean {
  const { method, rest } = asked;
  const parts = rest === "" ? [] : rest.slice(1).split("/").map(decodeURIComponent);
  const route =
    method === "GET" && parts.length === 0
      ? "list"
      : method === "GET" && parts.length === 1
        ? "get"
        : method === "GET" && parts.length === 2 && parts[1] === "profile"
          ? "profile"
          : method === "GET" && parts.length === 2 && parts[1] === "lineage"
            ? "lineage"
            : method === "POST" && parts.length === 2 && parts[1] === "read"
              ? "read"
              : method === "POST" && parts.length === 3 && parts[1] === "refresh" && (parts[2] === "pause" || parts[2] === "resume")
                ? parts[2]
                : null;
  if (route === null) return false;
  const right = route === "pause" || route === "resume" ? "schedule_pipelines" : "add_ingest_files";
  // 1. the route's own dependency: the right.
  if (!asked.has(right)) return json(res, 403, missingRight(right));
  // 2. the dataset's gate, and for a write the composite and drawn refusals after it.
  if (!asked.visibleDataset(asked.dataset)) return json(res, 404, { detail: "not_found" });
  if (route === "read" || route === "pause" || route === "resume") {
    if (asked.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
    if (asked.datasetKind === "drawn") return json(res, 409, { error: "drawn_not_loaded", detail: asked.drawnWords });
  }
  // 3. the Source author role.
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
  const all = asked.sources ?? [];
  // The list is the dataset's own sources, as the route lists them (`WHERE dataset_id = …`): another dataset's is never in it (rule 15). A seed naming no dataset is this one's.
  if (route === "list") return json(res, 200, all.filter((s) => (s["dataset_id"] ?? asked.dataset) === asked.dataset).map(asTable));
  // 4. the source: one of this dataset's, or not found, alike for another dataset's and none.
  const found = all.find((s) => s["id"] === parts[0] && s["dataset_id"] === asked.dataset);
  if (found === undefined) return json(res, 404, { detail: "not_found" });
  const extras = EXTRAS.get(found) ?? {};
  if (route === "get") return json(res, 200, asTable(found));
  if (route === "profile") return json(res, 200, extras.profile ?? profile());
  if (route === "lineage") return json(res, 200, extras.lineage ?? []);
  if (route === "read") {
    if (found["read"] === null || found["read"] === undefined) {
      return json(res, 422, { detail: { error: "read_refused", detail: FILE_READ_WORDS } });
    }
    if (extras.readRefused) return json(res, extras.readRefused.status, extras.readRefused.body);
    const done = extras.read ?? { file: "calls_2026.csv", rows: 4, cursor: null, words: "4 rows read into calls_2026.csv" };
    return json(res, 200, { source_id: found["id"], ...done });
  }
  // 5. a pause's body: `PauseRefreshInput | None`, `reason` of at most 500 characters.
  let reason: string | null = null;
  if (route === "pause" && asked.body !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(asked.body);
    } catch {
      return json(res, 422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    }
    if (parsed !== null) {
      if (typeof parsed !== "object" || Array.isArray(parsed)) {
        return json(res, 422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object" }] });
      }
      const given = (parsed as Record<string, unknown>)["reason"];
      if (given !== undefined && given !== null && typeof given !== "string") {
        return json(res, 422, { detail: [{ type: "string_type", loc: ["body", "reason"], msg: "Input should be a valid string" }] });
      }
      if (typeof given === "string" && given.length > 500) {
        return json(res, 422, { detail: [{ type: "string_too_long", loc: ["body", "reason"], msg: "String should have at most 500 characters" }] });
      }
      reason = typeof given === "string" ? given : null;
    }
  }
  const refresh = (found["refresh"] ?? {}) as Record<string, unknown>;
  if (route === "pause") {
    found["refresh"] = { ...refresh, paused: true, paused_reason: (reason ?? "").trim() || `paused by ${asked.principalId}` };
  } else {
    found["refresh"] = { ...refresh, paused: false, paused_reason: null };
  }
  return json(res, 200, asTable(found));
}
