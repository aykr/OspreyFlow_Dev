/**
 * The fake Conduit's answer to Connect (slice IS5f1; scenario CN), as `services/api/app.py` answers it:
 *
 *   GET   /v1/ingest/connectors                                   `list_connectors` (any signed-in person)
 *   GET   /v1/ingest/transforms                                   `list_transforms` (any signed-in person; IS5f3)
 *   GET   /v1/investigations/{c}/ingest/source-files              `list_ingest_source_files`
 *   POST  /v1/investigations/{c}/ingest/recipes                   `create_studio_recipe_draft`
 *   GET   /v1/investigations/{c}/ingest/recipes/{r}               `get_studio_recipe_draft`
 *   PATCH /v1/investigations/{c}/ingest/recipes/{r}               `update_studio_recipe_draft`
 *   GET   /v1/investigations/{c}/ingest/recipes/{r}/profile       `get_studio_recipe_profile` (IS5f2): the right, the case's gate, the
 *         draft (alike for another unit's and none), then 409 `recipe_not_ready_for_profile`, then the profiler's own refusals as their
 *         handlers answer them (422 `connector_not_available` and `source_unreadable`, 409 `source_handling_incomplete`, each with
 *         `detail`); else the seeded `SourceProfile`, its values already masked as the route masks them
 *   POST  /v1/investigations/{c}/ingest/source-files?name=        `upload_ingest_source_file` (round 2): the right, the case's gate and
 *         the composite, the role, then the file in `save_upload`'s order: its name (400) and type (415), a name already there (409),
 *         its size as it streams (413), then empty (400), each a `detail` sentence with no `error` code (`_UPLOAD_REFUSAL_STATUS`), in
 *         `services/api/ingest_sources.py`'s words; kept, it is offered in the listing as uploaded
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes:
 *
 *  1. the right: `add_ingest_files` for the listing, `edit_pipelines` for the drafts: 403 `{"detail": {"error": "right_required", …}}`;
 *  2. the case's gate (`InvestigationViewerDep`, or `InvestigationEditorDep` inside `NoLoadingInACompositeCase` for a write): 404,
 *     alike for a case not theirs and one that does not exist; then, for a write, a composite (409 `composite_read_only`);
 *  3. the draft (`AuthorizedStudioRecipeDep`): 404 `{"error": "studio_recipe_not_found"}`, alike for another unit's and none;
 *  4. the Source author role (`require_studio_role(SOURCE_AUTHOR)`, the right to edit pipelines): 403 with its words;
 *  5. the body, `ConnectDraftInput` and `check_source_declarations` (`units` non-empty names; a unit column needs a unit): FastAPI's
 *     own 422 with a list;
 *  6. the handler: a file not one of the dataset's (`_refuse_a_file_not_offered`): 422 `source_not_offered`; then `deduplicate`
 *     (`_check_deduplicate`, IS5f3): judged by shape at create, against the source's columns at PATCH, 422 `recipe_rule` with
 *     `deduplicate_problems`' words; absent it leaves the draft's key, an empty `key` clears it; a blank classification
 *     recorded as the scheme's lowest (ADR-068); `ready_for_profile` when the location, a marking and the legal basis are all given.
 *
 * Everything here is synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";
import { SCHEME } from "./sourceGovernanceConduit.js";

export const NOT_OFFERED_WORDS = "That file is not one of this dataset's files in the ingest folder. Choose it from the dataset's files, or upload it.";
export const ROLE_WORDS =
  "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";

/** A synthetic Knowledge Adapter catalogue (`TransformDescriptor`): one structured, one of two fields, two plain. */
export const TRANSFORMS = [
  { name: "uk_phone", arity: 1, parts: [] },
  { name: "uk_datetime", arity: 1, parts: [] },
  { name: "person_name", arity: 1, parts: ["given", "family"] },
  { name: "bng", arity: 2, parts: [] },
];

/** A synthetic catalogue: two connectors built, one not. */
export const CATALOGUE = [
  { id: "comms-cdr-ipdr", label: "CDR and IPDR from carriers", group: "Communications", structured: true, available: true },
  { id: "generic-csv", label: "CSV or spreadsheet", group: "General", structured: true, available: true },
  { id: "generic-xml", label: "XML", group: "General", structured: true, available: false },
];

export interface ConnectWorld {
  /** The case's files on the server, as the listing gives them. */
  files: { name: string; source_location: string; size_bytes: number; uploaded?: boolean }[];
  /** Drafts by id, each with its owning unit; another unit's is refused as none. */
  drafts: Record<string, Record<string, unknown>>;
  /** The upload's cap in bytes (`max_upload_bytes()`); 512 MiB when not given. */
  cap?: number;
  /** Each upload's bytes as the route received them. */
  received?: string[];
  /** The source's columns, as a PATCH's `deduplicate` is judged against them (IS5f3). */
  columns?: string[];
  /** A draft's profile as the route answers it, or the refusal it answers instead (IS5f2). */
  profiles?: Record<string, { status: number; body: unknown }>;
}
const WORLDS = new WeakMap<Person, ConnectWorld>();
export function seedConnect(person: Person, world: ConnectWorld): void {
  WORLDS.set(person, world);
}
export const connectWorldOf = (person: Person): ConnectWorld => {
  let world = WORLDS.get(person);
  if (world === undefined) {
    world = { files: [], drafts: {} };
    WORLDS.set(person, world);
  }
  return world;
};

/** A profile of three synthetic columns as `SourceProfile` serialises it. */
export function sourceProfile(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    rows_sampled: 240,
    sample_is_whole_source: true,
    values_masked: false,
    columns: [
      { name: "caller", sample_size: 240, null_count: 0, distinct_count: 41, inferred_type: "string", type_confidence: 1, sample_values: ["07700 900123", "07700 900456"], pattern_matches: [{ adapter: "uk_phone", match_rate: 0.9958 }] },
      { name: "called_at", sample_size: 240, null_count: 3, distinct_count: 237, inferred_type: "datetime", type_confidence: 0.98, sample_values: ["2026-01-04T10:00:00Z"], pattern_matches: [] },
      { name: "duration_s", sample_size: 240, null_count: 0, distinct_count: 120, inferred_type: "integer", type_confidence: 1, sample_values: ["62", "15"], pattern_matches: [] },
    ],
    anomalies: [
      { kind: "mixed_datetime_formats", column: "called_at", count: 4, sample: "04/01/2026 10:00" },
      { kind: "duplicate_row", column: null, count: 2, sample: "07700 900123,2026-01-04T10:00:00Z,62" },
    ],
    ...over,
  };
}

/** A draft as `StudioRecipeDraft` serialises it. */
export function draft(over: Record<string, unknown> = {}): Record<string, unknown> {
  const made: Record<string, unknown> = {
    recipe_id: "rcp-calls",
    version: 1,
    status: "draft",
    label: "Carrier A calls",
    connector_profile: "comms-cdr-ipdr",
    source_location: "ingest/calls_2026.csv",
    handling: { classification: "OFFICIAL" },
    legal_basis: "Synthetic test basis",
    owning_unit: "unit-1",
    created_by: "analyst-1",
    created_by_name: null,
    created_at: "2026-11-20T09:00:00Z",
    ...over,
  };
  made["ready_for_profile"] = ready(made);
  return made;
}

function ready(d: Record<string, unknown>): boolean {
  const h = (d["handling"] ?? {}) as Record<string, unknown>;
  return typeof d["source_location"] === "string" && d["source_location"] !== "" && typeof h["classification"] === "string" && typeof d["legal_basis"] === "string" && d["legal_basis"] !== "";
}

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const rightRequired = (right: string): unknown => ({ detail: { error: "right_required", right } });
const pydantic = (res: ServerResponse, loc: (string | number)[], msg: string, type = "value_error"): true => json(res, 422, { detail: [{ type, loc, msg }] });

export interface ConnectAsked {
  method: string;
  path: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleCase: (id: string) => boolean;
  compositeWords: string;
  /** The call's query (the upload's `name`). */
  query?: URLSearchParams;
}

/** `validate_upload_name`'s and `save_upload`'s refusals, word for word (`services/api/ingest_sources.py`). */
export const UPLOAD_REFUSALS = {
  /** The route's own, for a declared length over the cap, before a byte is read. */
  declaredTooLarge: "That file is larger than the upload limit.",
  /** `save_upload`'s, as the file streams past a cap under 1 MiB. */
  tooLarge: (cap: number) => `That file is larger than the limit of ${cap} bytes.`,
  badName: "That file name cannot be used. Use a plain name of up to 200 characters, with no folders, and not starting with a dot.",
  type: "That type of file cannot be uploaded.",
  empty: "That file is empty.",
  exists: "A file with that name is already in the ingest folder.",
};
/** `UPLOAD_EXTENSIONS` (`services/api/ingest_sources.py`), the studio's source formats. */
const UPLOAD_EXTENSIONS = [".csv", ".tsv", ".txt", ".json", ".xml", ".xlsx", ".pdf", ".docx", ".rtf", ".eml", ".msg", ".html", ".htm", ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".heic", ".wav", ".mp3", ".m4a", ".mp4", ".zip", ".tar", ".gz", ".tgz"];

/** Answers the five routes in their order; false for any other path or method. */
export function answerConnect(res: ServerResponse, asked: ConnectAsked): boolean {
  const { method, path, person } = asked;
  const world = connectWorldOf(person);
  if (path === "/v1/ingest/connectors" && method === "GET") return json(res, 200, CATALOGUE);
  if (path === "/v1/ingest/transforms" && method === "GET") return json(res, 200, TRANSFORMS);
  let found = /^\/v1\/investigations\/([^/]+)\/ingest\/source-files$/.exec(path);
  if (found && method === "POST") {
    if (!asked.has("add_ingest_files")) return json(res, 403, rightRequired("add_ingest_files"));
    if (!asked.visibleCase(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
    if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
    if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
    const name = asked.query?.get("name") ?? null;
    if (name === null) return pydantic(res, ["query", "name"], "Field required", "missing");
    const cap = world.cap ?? 512 * 1024 * 1024;
    if (name.trim() === "") return json(res, 400, { detail: "The file needs a name." });
    if (name.length > 200 || name.startsWith(".") || name.includes("/") || name.includes("\\")) return json(res, 400, { detail: UPLOAD_REFUSALS.badName });
    if (!UPLOAD_EXTENSIONS.some((x) => name.toLowerCase().endsWith(x))) return json(res, 415, { detail: UPLOAD_REFUSALS.type });
    const location = `ingest/uploaded/${name}`;
    if (world.files.some((f) => f.name === name)) return json(res, 409, { detail: UPLOAD_REFUSALS.exists });
    if (Buffer.byteLength(asked.body) > cap) return json(res, 413, { detail: UPLOAD_REFUSALS.tooLarge(cap) });
    if (asked.body.length === 0) return json(res, 400, { detail: UPLOAD_REFUSALS.empty });
    const kept = { name, source_location: location, size_bytes: Buffer.byteLength(asked.body), uploaded: true };
    world.files.push(kept);
    world.received = [...(world.received ?? []), asked.body];
    return json(res, 201, { ...kept, modified_at: 1_764_000_000, dataset_id: null });
  }
  if (found && method === "GET") {
    if (!asked.has("add_ingest_files")) return json(res, 403, rightRequired("add_ingest_files"));
    if (!asked.visibleCase(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
    if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
    return json(res, 200, { root: "/var/lib/osprey/ingest", files: world.files.map((f) => ({ uploaded: false, modified_at: 1_764_000_000, dataset_id: null, ...f })) });
  }
  found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes\/([^/]+)\/profile$/.exec(path);
  if (found && method === "GET") {
    if (!asked.has("edit_pipelines")) return json(res, 403, rightRequired("edit_pipelines"));
    if (!asked.visibleCase(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
    const held = world.drafts[decodeURIComponent(found[2] as string)];
    if (held === undefined || held["owning_unit"] !== "unit-1") return json(res, 404, { error: "studio_recipe_not_found" });
    if (held["ready_for_profile"] !== true) return json(res, 409, { error: "recipe_not_ready_for_profile" });
    const seeded = world.profiles?.[held["recipe_id"] as string];
    return json(res, seeded?.status ?? 200, seeded?.body ?? sourceProfile());
  }
  found = /^\/v1\/investigations\/([^/]+)\/ingest\/recipes(?:\/([^/]+))?$/.exec(path);
  if (!found) return false;
  const recipeId = found[2] === undefined ? null : decodeURIComponent(found[2]);
  const route = recipeId === null ? (method === "POST" ? "create" : null) : method === "GET" ? "get" : method === "PATCH" ? "update" : null;
  if (route === null) return false;
  if (!asked.has("edit_pipelines")) return json(res, 403, rightRequired("edit_pipelines"));
  if (!asked.visibleCase(decodeURIComponent(found[1] as string))) return json(res, 404, { detail: "Not Found" });
  if (route !== "get" && person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
  const unit = "unit-1";
  const stored = recipeId === null ? undefined : world.drafts[recipeId];
  if (route !== "create" && (stored === undefined || stored["owning_unit"] !== unit)) return json(res, 404, { error: "studio_recipe_not_found" });
  if (route === "get") return json(res, 200, stored);
  // The role, then the body.
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
  let sent: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(asked.body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    sent = parsed as Record<string, unknown>;
  } catch {
    return pydantic(res, ["body"], "Input should be a valid dictionary", "model_attributes_type");
  }
  if (typeof sent["label"] !== "string") return pydantic(res, ["body", "label"], "Field required", "missing");
  if (typeof sent["connector_profile"] !== "string") return pydantic(res, ["body", "connector_profile"], "Field required", "missing");
  const handling = (sent["handling"] ?? {}) as Record<string, unknown>;
  const units = handling["units"];
  if (units !== undefined && (!Array.isArray(units) || units.some((u) => typeof u !== "string" || u.trim() === ""))) {
    return pydantic(res, ["body", "handling"], "Value error, handling units must be a list of non-empty unit names");
  }
  const columns = (handling["handling_columns"] ?? {}) as Record<string, unknown>;
  const unitParts = ["originator", "owning_unit"].filter((p) => p in columns);
  if (unitParts.length > 0 && !(Array.isArray(units) && units.length > 0)) {
    return pydantic(res, ["body", "handling"], `Value error, handling_columns declares a column for ${unitParts.join(" and ")} but the source lists no units: a cell may name only a unit the source declares in units`);
  }
  const location = sent["source_location"];
  if (typeof location === "string" && location !== "" && !world.files.some((f) => f.source_location === location)) {
    return json(res, 422, { detail: { error: "source_not_offered", detail: NOT_OFFERED_WORDS } });
  }
  // `_check_deduplicate`: by shape at create (no draft to read the source through), against the source's columns at PATCH.
  const dedup = sent["deduplicate"] as { key?: unknown } | null | undefined;
  if (dedup !== undefined && dedup !== null) {
    if (!Array.isArray(dedup.key)) return pydantic(res, ["body", "deduplicate", "key"], "Input should be a valid list", "list_type");
    const problems: string[] = [];
    (dedup.key as Record<string, unknown>[]).forEach((b, i) => {
      const position = i + 1;
      const fields = b["fields"];
      if (Array.isArray(fields) && fields.length > 0 && !b["transform"]) problems.push(`deduplicate key ${position}: a \`fields\` binding must declare a \`transform\``);
      const columns = typeof b["field"] === "string" ? [b["field"]] : Array.isArray(fields) ? (fields as string[]) : [];
      if (columns.length === 0) problems.push(`deduplicate key ${position} names no source column`);
      if (route === "update" && world.columns !== undefined) {
        for (const column of columns) if (!world.columns.includes(column)) problems.push(`deduplicate key ${position} names '${column}', which is not a column of the source`);
      }
    });
    if (problems.length > 0) return json(res, 422, { error: "recipe_rule", problems });
  }
  // ADR-068: a blank classification is recorded as the scheme's lowest.
  const recorded = { ...handling, ...(typeof handling["classification"] === "string" ? {} : { classification: SCHEME.classification[0] }) };
  if (route === "create") {
    const id = `rcp-${Object.keys(world.drafts).length + 1}`;
    const made = draft({ recipe_id: id, version: 1, label: sent["label"], connector_profile: sent["connector_profile"], source_location: location ?? null, handling: recorded, legal_basis: sent["legal_basis"] ?? null, created_by: person.id ?? "analyst-1", ...(dedup && Array.isArray(dedup.key) && dedup.key.length > 0 ? { deduplicate: { key: dedup.key } } : {}) });
    world.drafts[id] = made;
    return json(res, 201, made);
  }
  const merged: Record<string, unknown> = {
    ...(stored as Record<string, unknown>),
    label: sent["label"],
    connector_profile: sent["connector_profile"],
    source_location: location ?? null,
    handling: { ...((stored as Record<string, unknown>)["handling"] as Record<string, unknown>), ...recorded },
    legal_basis: sent["legal_basis"] ?? null,
    version: ((stored as Record<string, unknown>)["version"] as number) + 1,
  };
  // Absent, the draft keeps its own key; an empty `key` clears it; a key replaces it.
  if (dedup !== undefined && dedup !== null && Array.isArray(dedup.key)) {
    if (dedup.key.length === 0) delete merged["deduplicate"];
    else merged["deduplicate"] = { key: dedup.key };
  }
  merged["ready_for_profile"] = ready(merged);
  world.drafts[recipeId as string] = merged;
  return json(res, 200, merged);
}
