/**
 * A fixture Conduit for Admin › System (slice AD3n): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15). Synthetic throughout (rule 9): no host, key or person here is real, and no key is anywhere in it.
 *
 * As `services/api/app.py` does, in the router's order: a path it has not is 404 `{"detail": "Not Found"}`, a method a path does not serve
 * 405; no bearer or an unknown one 401; `GET /v1/admin/system` and both methods of `/v1/admin/settings/dataset-owners` are behind
 * `require_right(Right.ADMINISTER_SYSTEM)` (403 `right_required`); `GET /v1/me/rights` takes the principal alone. The `PUT` takes
 * `DatasetOwnerSetting` with `extra="forbid"`, its one field one of three words, else 422; it answers the setting it saved.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import type { AddressInfo } from "node:net";

export const ADMINISTER_SYSTEM = "administer_system";
export const OWNER_VALUES = ["people_and_teams", "people_only", "teams_only"] as const;

export interface Reader {
  token: string;
  rights: string[];
}
export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}
export interface Canned {
  status: number;
  body: unknown;
}
export interface SystemConduitOptions {
  readers: Reader[];
  status?: Record<string, unknown>;
  setting?: string;
  answers?: Partial<Record<"status" | "setting" | "save" | "rights", Canned>>;
}
export interface SystemConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** A component's failure text as an exception might word it: a host and a port the page must never show. */
export const RAW_FAILURE = "connection to db-01.internal:5432 refused";

export function statusBody(over: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    version: "v0.7.0",
    components: [
      { name: "Graph store", ok: true, millis: 12, detail: null, notice: null },
      { name: "Case store", ok: false, millis: 5000, detail: RAW_FAILURE, notice: null },
      { name: "Identity provider", ok: false, millis: 30, detail: "401 from the token endpoint", notice: "The Conduit cannot act for people: run `ospreyflow repair-sign-in`" },
    ],
    models: [
      { role: "extraction", model: "local-extractor-synthetic", runs_at: "this deployment", local_model: null },
      { role: "vision", model: "provider-vision-synthetic", runs_at: "Provider Synthetic", local_model: "local-vision-synthetic" },
    ],
    engines: [
      { name: "local", label: "This deployment", models: { extraction: "local-extractor-synthetic" }, default_for: ["extraction"], key_present: true, privacy_contract: false, contract_reference: null },
      { name: "provider-synthetic", label: "Provider Synthetic", models: { vision: "provider-vision-synthetic" }, default_for: [], key_present: false, privacy_contract: true, contract_reference: "DPA-0000-synthetic" },
    ],
    model_notice: "Pictures are sent to Provider Synthetic for reading.",
    update: { current: "v0.7.0", checked_at: "2026-11-27T09:00:00Z", latest: "v0.7.0", update_available: false, notes: null, url: null, problem: null },
    converted_views: { views: 2, cases: 1, problem: null },
    highest_marking: "OFFICIAL-SENSITIVE",
    ...over,
  };
}

export async function systemConduit(options: SystemConduitOptions): Promise<SystemConduit> {
  const calls: Call[] = [];
  let setting = options.setting ?? "people_and_teams";
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url: req.url ?? "/", headers: req.headers, body });
      const send = (status: number, json: unknown): void => {
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(json));
      };
      const path = new URL(req.url ?? "/", "http://fixture").pathname;
      const methods: Record<string, string[]> = { "/v1/admin/system": ["GET"], "/v1/admin/settings/dataset-owners": ["GET", "PUT"], "/v1/me/rights": ["GET"] };
      const served = methods[path];
      if (!served) return send(404, { detail: "Not Found" });
      if (!served.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (path === "/v1/me/rights") return options.answers?.rights ? send(options.answers.rights.status, options.answers.rights.body) : send(200, { rights: [...reader.rights].sort() });
      if (!reader.rights.includes(ADMINISTER_SYSTEM)) return send(403, { detail: { error: "right_required", right: ADMINISTER_SYSTEM } });
      if (path === "/v1/admin/system") {
        const canned = options.answers?.status;
        return canned ? send(canned.status, canned.body) : send(200, options.status ?? statusBody());
      }
      if (req.method === "GET") {
        const canned = options.answers?.setting;
        return canned ? send(canned.status, canned.body) : send(200, { owners_may_be: setting });
      }
      // FastAPI reads a model body only when it is sent as JSON: any other content type is a 422 (catch-up, 29 November 2026).
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
      const fields = parsed as Record<string, unknown>;
      const extra = Object.keys(fields).filter((k) => k !== "owners_may_be");
      if (extra.length > 0) return send(422, { detail: extra.map((k) => ({ type: "extra_forbidden", loc: ["body", k] })) });
      const value = fields["owners_may_be"] ?? "people_and_teams";
      if (!OWNER_VALUES.includes(value as (typeof OWNER_VALUES)[number])) return send(422, { detail: [{ type: "literal_error", loc: ["body", "owners_may_be"] }] });
      const canned = options.answers?.save;
      if (canned) return send(canned.status, canned.body);
      setting = value as string;
      return send(200, { owners_may_be: setting });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
