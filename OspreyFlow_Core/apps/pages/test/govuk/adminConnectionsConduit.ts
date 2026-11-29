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
    void text;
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
    return send(405, { detail: "Method Not Allowed" });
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
