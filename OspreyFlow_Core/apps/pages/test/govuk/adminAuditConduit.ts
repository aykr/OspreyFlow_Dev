/**
 * A fixture Conduit for Admin › Audit (slice AD3v, read-only): a real HTTP server on a free port that RECORDS every call and REFUSES what
 * the real routes refuse (rule 15). Synthetic throughout (rule 9): suppliers, orders and deliveries.
 *
 * As `services/api/app.py` does, in the router's order:
 *  - a path it has not is 404, another method 405; no bearer or an unknown one 401;
 *  - `GET /v1/admin/audit` behind `read_audit` (403 `right_required`); a query out of its bounds (`offset` below 0, `limit` outside 1 to
 *    200, a filter over its length, a date that is not one) is FastAPI's own 422 (a list `detail`); an unknown kind is 422
 *    `audit_filters` in words;
 *  - `GET /v1/admin/audit/rules` behind `read_audit`, then `read_rule_audit`, then an administrator's role (a plain-string 403), then
 *    `case` required (422), then a case the reader may not read is 404 (ADR-041);
 *  - `GET /v1/admin/audit/models` behind `read_audit`, then `manage_models`.
 * Each serves `AuditSectionPage`: a page of the reader's entries, newest first, with its `total` under the filters, its `note` and the
 * picker's `people`. The fixture holds 120 stream entries, so paging shows on three pages.
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

export const READ_AUDIT = "read_audit";
export const READ_RULE_AUDIT = "read_rule_audit";
export const MANAGE_MODELS = "manage_models";

export interface Reader {
  token: string;
  rights: string[];
  /** Holds the administrator's role, which the rule audit asks beside its rights. */
  admin?: boolean;
}
export interface Canned {
  status: number;
  body: unknown;
}
export interface AuditConduit {
  url: string;
  calls: string[];
  stop(): Promise<void>;
}

export const STREAM_NOTE = "Entries about another unit's cases are not shown.";
const KINDS = ["assertions", "loads_and_promotions", "types", "people_and_roles", "datasets", "reads_and_other"];
const PEOPLE = ["Ada Synthetic", "Ben Synthetic"];

/** The stream's 120 entries, newest first: an order loaded, a supplier asserted, a delivery read, in turn. */
export function streamEntries(): Record<string, unknown>[] {
  return Array.from({ length: 120 }, (_, i) => ({
    recorded_at: new Date(Date.UTC(2026, 10, 28, 12, 0) - i * 60_000).toISOString(),
    who: PEOPLE[i % 2],
    action: i % 3 === 0 ? "load_orders" : i % 3 === 1 ? "assert_supplier" : "read_delivery",
    kind: KINDS[i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 5],
    held_in: "case_and_admin",
    investigation_id: i % 3 === 1 ? "case-orders" : null,
    case_name: i % 3 === 1 ? "Late deliveries (synthetic)" : null,
    detail: i === 0 ? { rows: 40, dataset: "orders-synthetic" } : i === 1 ? null : { note: `entry ${i}` },
    words_withheld: i === 1,
    result_cardinality: i === 1 ? 7 : null,
  }));
}

export async function auditConduit(options: { readers: Reader[]; stream?: Record<string, unknown>[]; answer?: Canned }): Promise<AuditConduit> {
  const calls: string[] = [];
  const stream = options.stream ?? streamEntries();
  const server: Server = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const send = (status: number, json: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(json));
    };
    const url = new URL(req.url ?? "/", "http://fixture");
    const routes = ["/v1/admin/audit", "/v1/admin/audit/rules", "/v1/admin/audit/models", "/v1/me/rights"];
    if (!routes.includes(url.pathname)) return send(404, { detail: "Not Found" });
    if (req.method !== "GET") return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (url.pathname === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    const need = (right: string): boolean => {
      if (reader.rights.includes(right)) return false;
      send(403, { detail: { error: "right_required", right } });
      return true;
    };
    if (need(READ_AUDIT)) return;
    if (url.pathname === "/v1/admin/audit/rules") {
      if (need(READ_RULE_AUDIT)) return;
      if (!reader.admin) return send(403, { detail: "principal lacks required role: admin" });
    }
    if (url.pathname === "/v1/admin/audit/models" && need(MANAGE_MODELS)) return;
    const q = url.searchParams;
    const int = (name: string, fallback: number): number | null => {
      const v = q.get(name);
      if (v === null) return fallback;
      return /^-?\d+$/.test(v) ? Number(v) : null;
    };
    const offset = int("offset", 0);
    const limit = int("limit", 50);
    const dates = ["since", "until"].every((d) => q.get(d) === null || !Number.isNaN(Date.parse(q.get(d) as string)));
    const lengths = ["who", "case", "dataset"].every((f) => (q.get(f) ?? "").length <= 200) && (q.get("kind") ?? "").length <= 40;
    if (offset === null || offset < 0 || limit === null || limit < 1 || limit > 200 || !dates || !lengths) {
      return send(422, { detail: [{ type: "value_error", loc: ["query", "offset"], msg: "Input should be valid" }] });
    }
    if (url.pathname === "/v1/admin/audit/rules") {
      if (!q.get("case")) return send(422, { detail: [{ type: "missing", loc: ["query", "case"], msg: "Field required" }] });
      if (q.get("case") !== "case-orders") return send(404, { detail: "Not Found" });
    }
    const kind = q.get("kind");
    if (url.pathname === "/v1/admin/audit" && kind && !KINDS.includes(kind)) return send(422, { error: "audit_filters", detail: `'${kind}' is not a kind of this record` });
    if (options.answer) return send(options.answer.status, options.answer.body);
    const record = url.pathname.endsWith("/rules") ? "rules" : url.pathname.endsWith("/models") ? "models" : "case_and_admin";
    let rows = record === "case_and_admin" ? stream : stream.slice(0, 3).map((e) => ({ ...e, held_in: record, kind: record }));
    if (kind) rows = rows.filter((e) => e["kind"] === kind);
    if (q.get("who")) rows = rows.filter((e) => e["who"] === q.get("who"));
    if (q.get("case")) rows = rows.filter((e) => e["investigation_id"] === q.get("case"));
    if (q.get("since")) rows = rows.filter((e) => (e["recorded_at"] as string) >= (q.get("since") as string));
    if (q.get("until")) rows = rows.filter((e) => (e["recorded_at"] as string) < (q.get("until") as string));
    const note = record === "case_and_admin" ? STREAM_NOTE : record === "models" ? "Engines are the deployment's, so their history is not a unit's." : null;
    return send(200, { entries: rows.slice(offset, offset + limit), total: rows.length, offset, limit, note, people: PEOPLE });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
