/**
 * The fake Conduit's answer to registering a source (slice IS5b4; scenario SN, rows SN33 to SN46), and the two reads its steps offer
 * from, as `services/api/app.py` answers them:
 *
 *   GET  /v1/ingest/connections               `list_ingest_connections`
 *   GET  /v1/datasets/{d}/source-files         `list_dataset_source_files`
 *   POST /v1/datasets/{d}/sources              `register_dataset_source` (and `_register_through_connection`)
 *
 * It refuses as the real routes do, in their order (rule 15), which FastAPI fixes: the route's own `dependencies` first, in the order
 * listed, then the handler's dependency parameters in the order they are declared, then the body, then the handler:
 *
 *  1. the right, `add_ingest_files`: 403 `{"detail": "Missing right: add_ingest_files"}`;
 *  2. for the registration, `NoLoadingAComposite`: the dataset's gate (404 `not_found`, alike for a dataset not theirs and one that
 *     does not exist), then a composite (409 `composite_read_only`) or a drawn dataset (409 `drawn_not_loaded`), with their words;
 *  3. the dataset's gate (`StudioDatasetDep`; the files' read and the registration), then the Source author role (`SourceAuthorDep`,
 *     the right to edit pipelines): 403 with `studio_role_refusal`'s words;
 *  4. the body, `RegisterSourceInput`: `name` of 1 to 200 characters, `location` not empty, each read of its kind with no field it does
 *     not declare (`extra="forbid"`), FastAPI's own 422 with a list otherwise;
 *  5. the handler. The marking (422 `source_marking_refused`, `{error, problems}`: batch 1 of 0.7.5), then the connection (404 `{"error": "not_found", "detail": "There is no such connection."}`), and another dataset's
 *     connection answered the same way. Then, for a file: the location offered (422 `source_not_offered`), a refresh that needs a key
 *     (422 `refresh_needs_a_key`), already registered (409 `source_already_registered`). For a connection: its read of its kind (422
 *     `read_needed`), the source's name as a file name (422 `source_name_refused`), a file of that name already there (409
 *     `source_already_registered`), a refresh that needs a key, then the read (422 `read_refused` or `read_over_cap`: the read's own
 *     words to an administrator, fixed words to anyone else).
 *
 * The brief gives the order "the location offered, then already registered" and "the read" last; the route's own order, above, puts the
 * refresh's key between the two for a file, and every check before the read for a connection. Everything is synthetic (rule 9).
 */
import type { ServerResponse } from "node:http";

import type { Person } from "../support/fakeConduit.js";
import { SCHEME, markingProblems } from "./sourceGovernanceConduit.js";

/** `READ_REFUSED_FOR_AUTHORS` and `READ_OVER_CAP_FOR_AUTHORS`, as `services/api/app.py` words them. */
export const READ_REFUSED_FOR_AUTHORS =
  "The read through this connection was refused, and nothing was read. An administrator can see why: Test connection in Admin › Connections, or the audit log.";
export const READ_OVER_CAP_FOR_AUTHORS =
  "The read was refused whole: it holds more than one read may take (500,000 rows, 256 MiB, or 1,000 pages or objects). Nothing was written, and nothing was cut short.";
export const NO_SUCH_CONNECTION = "There is no such connection.";
export const NOT_OFFERED_WORDS = "That file is not one of this dataset's files in the ingest folder. Choose it from the dataset's files, or upload it.";
export const ALREADY_WORDS = "This dataset already has a source reading that file.";
export const ROLE_WORDS =
  "You may not edit pipelines here. It is held by the Data Engineer role, or by a custom role an administrator gives it to; ask an administrator in Admin › Roles.";
/** `refresh_needs_a_key`'s words, as `services/api/app.py` builds them. */
export const keyWords = (labels: string[]): string =>
  `This source is read again by its refresh policy, and ${[...labels].sort().join(", ")} has no deduplication key, so each refresh would load its rows again. Give the pipeline a deduplication key, or set the source's refresh to by hand.`;

/** A connection as the store holds it: its kind, its name and the datasets it is bound to (never answered to the page). */
export interface FakeConnection {
  id: string;
  kind: "files" | "sql" | "api" | "json" | "s3" | "athena";
  name: string;
  datasets: string[];
}

/** The built-in files connection (`FILES_CONNECTION_ID`, `FILES_CONNECTION_NAME`, `services/api/sources.py`). */
export const FILES_CONNECTION: FakeConnection = { id: "files", kind: "files", name: "Files: the ingest root", datasets: [] };

/** What a registration meets beyond the person's own: the connections, the folder's files, and what each read or refresh answers. */
export interface RegisterWorld {
  connections: FakeConnection[];
  /** The dataset's folder, by dataset: each file's own name and location. */
  files: Record<string, { name: string; source_location: string }[]>;
  /** The deployed pipelines with no deduplication key reading a location: a refreshing policy is refused for them. */
  keyless?: Record<string, string[]>;
  /** A read refused by the connection: the read's own words (an administrator's), and whether it was over a cap. */
  readRefused?: { words: string; overCap?: boolean };
  /** Files already in the dataset's folder by name, for a connection's read (`target.exists()`). */
  present?: string[];
}
const WORLDS = new WeakMap<Person, RegisterWorld>();
export function seedRegister(person: Person, world: RegisterWorld): void {
  WORLDS.set(person, world);
}
const worldOf = (person: Person): RegisterWorld => WORLDS.get(person) ?? { connections: [FILES_CONNECTION], files: {} };

const json = (res: ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
};
const pydantic = (res: ServerResponse, loc: (string | number)[], msg: string, type = "value_error"): true => json(res, 422, { detail: [{ type, loc, msg }] });

export interface RegisterAsked {
  method: string;
  path: string;
  body: string;
  person: Person;
  has: (...rights: string[]) => boolean;
  visibleDataset: (id: string) => boolean;
  compositeWords: string;
  drawnWords: string;
}

const READ_FIELDS: Record<string, string[]> = {
  sql: ["kind", "table", "columns"],
  api: ["kind", "path", "records_at"],
  json: ["kind", "pattern", "records_at"],
  s3: ["kind", "folder", "format"],
  athena: ["kind", "table", "named_query"],
};
const BODY_FIELDS = ["connection_id", "name", "location", "connector_profile", "handling", "legal_basis", "refresh", "read"];

/** The read's own checks (`SqlRead` and its siblings): a list of problems, empty when the read is one the model takes. */
function readProblems(read: Record<string, unknown>): string[] {
  const kind = read["kind"];
  if (typeof kind !== "string" || READ_FIELDS[kind] === undefined) return ["Input tag does not match any of the expected tags"];
  const extra = Object.keys(read).filter((k) => !(READ_FIELDS[kind] as string[]).includes(k));
  if (extra.length > 0) return extra.map(() => "Extra inputs are not permitted");
  if (kind === "sql") {
    if (typeof read["table"] !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(read["table"] as string)) return ["String should match pattern"];
    if (read["columns"] !== undefined && (!Array.isArray(read["columns"]) || (read["columns"] as unknown[]).some((c) => typeof c !== "string"))) return ["Input should be a valid list"];
  }
  if (kind === "api" && (typeof read["path"] !== "string" || !(read["path"] as string).startsWith("/"))) return ["String should match pattern"];
  if (kind === "json" && (typeof read["pattern"] !== "string" || (read["pattern"] as string) === "")) return ["String should have at least 1 character"];
  if (kind === "athena" && ((read["table"] ?? null) === null) === ((read["named_query"] ?? null) === null)) {
    return ["Value error, an Athena source reads a table or a named query, one of the two"];
  }
  return [];
}

/** `fileNameOf`'s rule as `source_file` holds it: lower case, digits, '-' and '_', at most 63. */
const plainName = (name: string): boolean => /^[a-z0-9][a-z0-9_-]{0,62}$/.test(name);

/** Answers the three routes in their order; false for any other path or method. */
export function answerRegister(res: ServerResponse, asked: RegisterAsked): boolean {
  const { method, path, person } = asked;
  const world = worldOf(person);
  if (path === "/v1/ingest/connections" && method === "GET") {
    if (!asked.has("add_ingest_files")) return json(res, 403, { detail: "Missing right: add_ingest_files" });
    if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
    const shown = world.connections.filter((c) => c.kind === "files" || c.datasets.some((d) => asked.visibleDataset(d)));
    return json(res, 200, shown.map((c) => ({ id: c.id, kind: c.kind, name: c.name, created_by: "admin-1", created_at: "2026-11-01T09:00:00Z", settings: null, datasets: [] })));
  }
  let found = /^\/v1\/datasets\/([^/]+)\/source-files$/.exec(path);
  if (found && method === "GET") {
    const dataset = decodeURIComponent(found[1] as string);
    if (!asked.has("add_ingest_files")) return json(res, 403, { detail: "Missing right: add_ingest_files" });
    if (!asked.visibleDataset(dataset)) return json(res, 404, { detail: "not_found" });
    if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
    const files = (world.files[dataset] ?? []).map((f) => ({ ...f, size_bytes: 2048, modified_at: 1_764_000_000, uploaded: false, dataset_id: dataset }));
    return json(res, 200, { root: "/var/lib/osprey/ingest", files });
  }
  found = /^\/v1\/datasets\/([^/]+)\/sources$/.exec(path);
  if (!(found && method === "POST")) return false;
  const dataset = decodeURIComponent(found[1] as string);
  // 1 and 2: the right, then NoLoadingAComposite (the gate, then a composite or a drawn dataset).
  if (!asked.has("add_ingest_files")) return json(res, 403, { detail: "Missing right: add_ingest_files" });
  if (!asked.visibleDataset(dataset)) return json(res, 404, { detail: "not_found" });
  if (person.datasetKind === "composite") return json(res, 409, { error: "composite_read_only", detail: asked.compositeWords });
  if (person.datasetKind === "drawn") return json(res, 409, { error: "drawn_not_loaded", detail: asked.drawnWords });
  // 3: the Source author role.
  if (!asked.has("edit_pipelines")) return json(res, 403, { detail: ROLE_WORDS });
  // 4: the body.
  let sent: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(asked.body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    sent = parsed as Record<string, unknown>;
  } catch {
    return pydantic(res, ["body"], "Input should be a valid dictionary or object to extract fields from", "model_attributes_type");
  }
  const name = sent["name"];
  if (typeof sent["connection_id"] !== "string") return pydantic(res, ["body", "connection_id"], "Field required", "missing");
  if (typeof name !== "string" || name.length < 1 || name.length > 200) return pydantic(res, ["body", "name"], "String should have between 1 and 200 characters", "string_too_short");
  if (typeof sent["location"] !== "string" || sent["location"] === "") return pydantic(res, ["body", "location"], "String should have at least 1 character", "string_too_short");
  const read = sent["read"];
  if (read !== undefined && read !== null) {
    if (typeof read !== "object" || Array.isArray(read)) return pydantic(res, ["body", "read"], "Input should be a valid dictionary");
    const problems = readProblems(read as Record<string, unknown>);
    if (problems.length > 0) return pydantic(res, ["body", "read"], problems[0] as string);
  }
  const refresh = (sent["refresh"] ?? {}) as Record<string, unknown>;
  // 5: the handler. First the marking, judged as a governance edit judges one (batch 1 of 0.7.5; `register_dataset_source`):
  // 422 `source_marking_refused` with the problems in words, before the connection is looked up or anything read.
  const marking = ((sent["handling"] ?? {}) as Record<string, unknown>)["classification"];
  if (marking !== undefined && marking !== null) {
    const problems =
      typeof marking === "string"
        ? markingProblems(marking, null, person.clearance ?? "OFFICIAL", "the marking", "", "")
        : [`the marking must be one of the ${SCHEME.name} handling scheme's classifications`];
    if (problems.length > 0) return json(res, 422, { error: "source_marking_refused", problems });
  }
  // ADR-140 Amendment 28 (the conductor's ruling Q2): a code the registrant may not receive, in the edit's words.
  const code = ((sent["handling"] ?? {}) as Record<string, unknown>)["handling_code"];
  if (typeof code === "string" && code !== "" && !(person.receivableCodes ?? []).includes(code)) {
    const words = `the handling code ${code} is not one you may receive: a source's rows are never given a code the person declaring it could not read`;
    return json(res, 422, { error: "source_marking_refused", problems: [words] });
  }
  const connection = world.connections.find((c) => c.id === sent["connection_id"]);
  if (connection === undefined) return json(res, 404, { detail: { error: "not_found", detail: NO_SUCH_CONNECTION } });
  const location = sent["location"] as string;
  const keyless = (at: string): string[] => (refresh["trigger"] === "watch" ? (world.keyless?.[at] ?? []) : []);
  const registered = (person.sources ?? []).filter((s) => s["dataset_id"] === dataset).map((s) => s["location"]);
  if (connection.kind !== "files") {
    if (!connection.datasets.includes(dataset)) return json(res, 404, { detail: { error: "not_found", detail: NO_SUCH_CONNECTION } });
    if (read === undefined || read === null || (read as Record<string, unknown>)["kind"] !== connection.kind) {
      return json(res, 422, { detail: { error: "read_needed", detail: `A source on a ${connection.kind} connection needs its own read.` } });
    }
    if (!plainName(location)) return json(res, 422, { detail: { error: "source_name_refused", detail: `'${location}' is not a name a source's file may take: use lower-case letters, digits, '-' and '_'` } });
    const target = `${location}.csv`;
    if ((world.present ?? []).includes(target) || registered.includes(target)) {
      return json(res, 409, { detail: { error: "source_already_registered", detail: `The dataset already has a file named ${target}: give the source another name.` } });
    }
    const keys = keyless(target);
    if (keys.length > 0) return json(res, 422, { detail: { error: "refresh_needs_a_key", detail: keyWords(keys) } });
    if (world.readRefused) {
      const administrator = asked.has("administer_system");
      const overCap = world.readRefused.overCap === true;
      return json(res, 422, {
        detail: { error: overCap ? "read_over_cap" : "read_refused", detail: administrator ? world.readRefused.words : overCap ? READ_OVER_CAP_FOR_AUTHORS : READ_REFUSED_FOR_AUTHORS },
      });
    }
    return json(res, 201, made(person, dataset, sent, target));
  }
  const offered = (world.files[dataset] ?? []).map((f) => f.source_location);
  if (!offered.includes(location)) return json(res, 422, { detail: { error: "source_not_offered", detail: NOT_OFFERED_WORDS } });
  const keys = keyless(location);
  if (keys.length > 0) return json(res, 422, { detail: { error: "refresh_needs_a_key", detail: keyWords(keys) } });
  if (registered.includes(location)) return json(res, 409, { detail: { error: "source_already_registered", detail: ALREADY_WORDS } });
  return json(res, 201, made(person, dataset, sent, location));
}

/** The new source, as `SourceTable` serialises it, kept in the person's sources so its page reads it. */
function made(person: Person, dataset: string, sent: Record<string, unknown>, location: string): Record<string, unknown> {
  const sources = person.sources ?? (person.sources = []);
  const refresh = (sent["refresh"] ?? {}) as Record<string, unknown>;
  const source: Record<string, unknown> = {
    id: `src-${sources.length + 1}`,
    dataset_id: dataset,
    connection_id: sent["connection_id"],
    name: sent["name"],
    location,
    connector_profile: sent["connector_profile"] ?? "generic-csv",
    handling: sent["handling"] ?? {},
    legal_basis: sent["legal_basis"] ?? null,
    refresh: { trigger: "manual", pattern: null, mode: "snapshot", dropped_rows: "keep", watermark_column: null, ...refresh, owner: null, paused: false, paused_reason: null },
    read: sent["read"] ?? null,
    version: 1,
    created_by: person.id ?? "analyst-1",
    created_at: "2026-11-29T10:00:00Z",
    updated_by: null,
    updated_at: null,
    default_marking: null,
    default_marking_set_by: null,
    default_marking_set_at: null,
  };
  sources.push(source);
  return source;
}

export { BODY_FIELDS };
