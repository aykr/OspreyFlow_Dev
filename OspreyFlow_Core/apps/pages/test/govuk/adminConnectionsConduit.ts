/**
 * A fixture Conduit for Admin › Connections (slice AD3k1): a real HTTP server on a free port that RECORDS every call and REFUSES what the
 * real routes refuse (rule 15). Synthetic throughout (rule 9): suppliers, orders and deliveries; every secret is only a made-up NAME, as
 * the real route only ever holds one (ADR-140 Amendment 13), and no value of any secret exists here.
 *
 * What it serves and refuses, as `services/api/app.py` does, in its order:
 *  - the router first: a path it has not is 404 `{"detail": "Not Found"}`, a method a path does not serve 405, for anyone;
 *  - every route: no bearer, or one it does not know, 401 `{"detail": "Not authenticated"}`;
 *  - `GET /v1/me/rights` takes the principal alone; every `/v1/admin/…` route here asks for `administer_system` first (`require_right`):
 *    403 `{"detail": {"error": "right_required", "right": "administer_system"}}`;
 *  - `GET /v1/admin/connections` (`list_admin_connections`): every connection, in the store's order, each `Connection` with its
 *    `created_by` (sent, as the real one sends it, and never to be drawn);
 *  - `GET /v1/admin/datasets`: every dataset, as `AdminDataset` (for the connections' datasets by name);
 *  - `POST /v1/admin/connections/{id}/test` (`test_admin_connection`): a connection it does not hold 404
 *    `{"detail": {"error": "not_found", "detail": "There is no such connection."}}`; then `ConnectionTest` (`ok`, `words`). A check that
 *    fails is a 200 with `ok: false`, as `check_connection` answers it, never an error.
 *
 * Slice AD3k2 taught it `POST /v1/admin/connections` (`add_admin_connection`), in that route's order, after the right:
 *  - `_connection_body`: the body as `ConnectionInput` and the kind's settings (`extra="forbid"`; each field's pattern and range as
 *    `schemas/sources.py` holds them). A refusal is 422 `{"detail": {"error": "connection_refused", "detail": "<loc>: <msg>; …"}}`,
 *    each sent value not shaped like a name replaced by "…" in those words (`model_admin.redacted`): what was sent is never answered;
 *  - `refuse_connection_hosts`: a host the world says is inside the deployment 422 `read_refused`, in the connector's own words;
 *  - `add_connection`: a secret's name another connection already holds 422 `secret_in_use`;
 *  - then 201 and the `Connection`, kept at the end of the list.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { Call } from "./adminPeopleConduit.js";
import { adminDataset } from "./adminDatasetsConduit.js";
import type { DatasetWorld } from "./adminDatasetsConduit.js";

export const ADMINISTER_SYSTEM = "administer_system";
export const REFUSAL = { detail: { error: "right_required", right: ADMINISTER_SYSTEM } };
/** Who the fixture says named a connection: sent, as the real route sends it, and never to be drawn (the drafts' convention 3). */
export const NAMED_BY = "namer-0000-synthetic";

export interface ConnectionsReader {
  token: string;
  rights: string[];
}

export interface ConnectionWorld {
  id: string;
  kind: "files" | "sql" | "api" | "json" | "s3" | "athena";
  name: string;
  settings?: Record<string, unknown> | null;
  datasets?: string[];
  created_by?: string;
  /** What *Test connection* answers. */
  test?: { ok: boolean; words: string };
}

export interface ConnectionsConduitOptions {
  readers: ConnectionsReader[];
  connections: ConnectionWorld[];
  datasets?: DatasetWorld[];
  /** `GET /v1/admin/datasets` answers this status (and no list) to a known reader. */
  datasets_status?: number;
  /** `POST …/test` answers 500. */
  test_fails?: boolean;
  /** The reader's right is withdrawn between the list and the test: `POST …/test` answers the right's 403. */
  test_refused?: boolean;
  /** Hosts that are, or resolve to, an address inside the deployment (`refuse_connection_hosts`). */
  inside_hosts?: string[];
  /** A Conduit whose validator quotes a refused value and answers it back unredacted: NOT the real route, for the page's own guard only. */
  unredacted?: boolean;
}

export interface ConnectionsConduit {
  url: string;
  calls: Call[];
  connections: ConnectionWorld[];
  stop(): Promise<void>;
}

export function connectionOf(c: ConnectionWorld): Record<string, unknown> {
  return {
    id: c.id,
    kind: c.kind,
    name: c.name,
    created_by: c.created_by ?? NAMED_BY,
    created_at: "2026-11-20T09:00:00Z",
    settings: c.settings ?? null,
    datasets: c.datasets ?? [],
  };
}

// ------------------------------------------------------------------------------------------------ `ConnectionInput`, as `schemas/sources.py` holds it

const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const NAME_COLUMN = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const KIND_KEYS: Record<string, string[]> = {
  sql: ["kind", "host", "port", "database", "user", "secret", "tls", "ca_certificate", "schemas"],
  api: ["kind", "base_url", "auth", "secret", "pagination", "page_param", "next_at", "ca_certificate"],
  json: ["kind"],
  s3: ["kind", "region", "bucket", "prefix"],
  athena: ["kind", "region", "workgroup", "catalog", "databases", "results_location"],
};
const REGION = /^[a-z]{2}(-gov)?-[a-z]+-[0-9]{1,2}$/;

/** Each refusal `ConnectionInput` would make, as `[loc, msg]`, in FastAPI's words; none for a body it takes. */
function connectionProblems(sent: unknown, quote = false): [string, string][] {
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) return [["body", "Input should be a valid dictionary"]];
  const b = sent as Record<string, unknown>;
  const out: [string, string][] = [];
  const kind = b["kind"] ?? "files";
  if (typeof kind !== "string" || !["files", ...Object.keys(KIND_KEYS)].includes(kind)) return [["kind", "Input should be 'files', 'sql', 'api', 'json', 's3' or 'athena'"]];
  const name = b["name"];
  if (typeof name !== "string" || name.length < 1 || name.length > 200) out.push(["name", "String should have at least 1 character"]);
  const datasets = b["datasets"] ?? [];
  if (!Array.isArray(datasets) || !datasets.every((d) => typeof d === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(d))) out.push(["datasets", "Input should be a valid list"]);
  const s = b["settings"] ?? null;
  if (s !== null) {
    if (typeof s !== "object" || Array.isArray(s)) return [...out, ["settings", "Input should be a valid dictionary"]];
    const settings = s as Record<string, unknown>;
    const sk = settings["kind"];
    if (typeof sk !== "string" || !(sk in KIND_KEYS)) return [...out, ["settings", "Unable to extract tag using discriminator 'kind'"]];
    const at = (f: string): string => `settings.${sk}.${f}`;
    for (const k of Object.keys(settings)) if (!(KIND_KEYS[sk] as string[]).includes(k)) out.push([at(k), "Extra inputs are not permitted"]);
    const str = (f: string, re: RegExp, required = true): void => {
      const v = settings[f];
      if (v === undefined || v === null) {
        if (required) out.push([at(f), "Field required"]);
      } else if (typeof v !== "string" || !re.test(v)) out.push([at(f), quote && typeof v === "string" ? `Value error, ${v} is not a host or name this field takes` : `String should match pattern '${re.source}'`]);
    };
    if (sk === "sql") {
      str("host", /^[A-Za-z0-9.-]{1,253}$/);
      const port = settings["port"] ?? 5432;
      if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) out.push([at("port"), "Input should be less than or equal to 65535"]);
      str("database", NAME_COLUMN);
      str("user", /^[A-Za-z_][A-Za-z0-9_.-]{0,62}$/);
      str("secret", SECRET_NAME);
      if (!["require", "verify-full", undefined].includes(settings["tls"] as string)) out.push([at("tls"), "Input should be 'require' or 'verify-full'"]);
      const schemas = settings["schemas"] ?? ["public"];
      if (!Array.isArray(schemas) || schemas.length === 0 || !schemas.every((x) => typeof x === "string" && NAME_COLUMN.test(x))) out.push([at("schemas"), "List should have at least 1 item after validation"]);
    }
    if (sk === "api") {
      str("base_url", /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/[^\s?#]*)?$/);
      str("secret", SECRET_NAME, false);
      if (settings["auth"] === "bearer" && !settings["secret"]) out.push([at(""), "Value error, a bearer sign-in needs the name of its secret"]);
    }
    if (sk === "s3" || sk === "athena") str("region", REGION);
    if (sk === "s3") str("bucket", /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);
    if (sk === "athena") {
      const dbs = settings["databases"];
      if (!Array.isArray(dbs) || dbs.length === 0) out.push([at("databases"), "List should have at least 1 item after validation"]);
    }
  }
  if (out.length === 0) {
    if (kind === "files" && s !== null) out.push(["", "Value error, a files connection has no settings: it is the ingest root"]);
    else if (kind !== "files" && (s === null || (s as Record<string, unknown>)["kind"] !== kind)) out.push(["", `Value error, a ${kind} connection needs its own settings`]);
    else if (kind === "files" && (datasets as string[]).length > 0) out.push(["", "Value error, a files connection names no dataset: each source keeps to its own"]);
    else if (kind !== "files" && (datasets as string[]).length === 0) out.push(["", `Value error, a ${kind} connection names the datasets that may read through it`]);
  }
  return out.map(([loc, msg]) => [loc, msg.replace(/^Value error, /, "")]);
}

/** `model_admin.sent_values`: every string a request carried, wherever it sits. */
function sentValues(v: unknown): Set<string> {
  if (typeof v === "string") return new Set([v]);
  if (Array.isArray(v)) return new Set(v.flatMap((x) => [...sentValues(x)]));
  if (typeof v === "object" && v !== null) return new Set(Object.values(v).flatMap((x) => [...sentValues(x)]));
  return new Set();
}

/** `model_admin.redacted`: each sent value not shaped like a name replaced, longest first. */
function redacted(words: string, values: Set<string>): string {
  let out = words;
  for (const value of [...values].sort((a, b) => b.length - a.length)) if (value && !/^[a-z][a-z0-9_]{0,23}$/.test(value)) out = out.split(value).join("…");
  return out;
}

export async function connectionsConduit(options: ConnectionsConduitOptions): Promise<ConnectionsConduit> {
  const calls: Call[] = [];
  const world = options.connections.map((c) => structuredClone(c));
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const call: Call = { method: req.method ?? "", url, headers: req.headers };
    calls.push(call);
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      call.body = Buffer.concat(chunks).toString("utf8");
      answer(req, res, url, call.body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, text: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? url;
    const test = /^\/v1\/admin\/connections\/([^/]+)\/test$/.exec(path);
    const served = path === "/v1/me/rights" || path === "/v1/admin/datasets" ? ["GET"] : path === "/v1/admin/connections" ? ["GET", "POST"] : test ? ["POST"] : undefined;
    if (!served) return send(404, { detail: "Not Found" });
    if (!served.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(ADMINISTER_SYSTEM)) return send(403, REFUSAL);
    if (path === "/v1/admin/datasets") {
      if (options.datasets_status !== undefined) return send(options.datasets_status, { detail: "refused" });
      return send(200, (options.datasets ?? []).map(adminDataset));
    }
    if (path === "/v1/admin/connections" && req.method === "GET") return send(200, world.map(connectionOf));
    if (test) {
      const found = world.find((c) => c.id === decodeURIComponent(test[1] as string));
      if (!found) return send(404, { detail: { error: "not_found", detail: "There is no such connection." } });
      if (options.test_refused === true) return send(403, REFUSAL);
      if (options.test_fails === true) return send(500, { detail: "Internal Server Error" });
      return send(200, found.test ?? { ok: true, words: "Read." });
    }
    // `POST /v1/admin/connections`.
    let sent: unknown;
    try {
      sent = JSON.parse(text);
    } catch {
      return send(422, { detail: { error: "connection_refused", detail: "0: Invalid JSON" } });
    }
    // With `unredacted`, a validator that quotes what it refused, answered back as sent: NOT the real route (whose messages quote
    // nothing and which redacts anyway), for the page's own guard alone.
    const problems = connectionProblems(sent, options.unredacted === true);
    if (problems.length > 0) {
      const words = problems.map(([loc, msg]) => `${loc}: ${msg}`).join("; ");
      return send(422, { detail: { error: "connection_refused", detail: options.unredacted === true ? words : redacted(words, sentValues(sent)) } });
    }
    const body = sent as { kind: ConnectionWorld["kind"]; name: string; settings?: Record<string, unknown> | null; datasets?: string[] };
    const host = body.settings?.["host"] ?? (typeof body.settings?.["base_url"] === "string" ? new URL(body.settings["base_url"] as string).hostname : undefined);
    if (typeof host === "string" && (options.inside_hosts ?? []).includes(host)) {
      return send(422, { detail: { error: "read_refused", detail: `${host} is inside this deployment's own network: a connection reads only from outside it unless your operator admits the host in osprey.yaml (connectors.private_hosts).` } });
    }
    const secret = body.settings?.["secret"];
    if (typeof secret === "string" && world.some((c) => c.settings?.["secret"] === secret)) {
      return send(422, { detail: { error: "secret_in_use", detail: "That secret is already used by another connection: a secret belongs to one connection, so give this one its own." } });
    }
    const made: ConnectionWorld = { id: `conn-made-${world.length + 1}`, kind: body.kind, name: body.name.trim(), settings: body.settings ?? null, datasets: body.datasets ?? [], created_by: NAMED_BY };
    world.push(made);
    return send(201, connectionOf(made));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    connections: world,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
