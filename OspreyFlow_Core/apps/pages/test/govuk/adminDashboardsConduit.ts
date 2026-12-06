/**
 * A fixture Conduit for Admin › Dashboard identities (slice AD3g): a real HTTP server on a free port that RECORDS every call and REFUSES
 * what the real routes refuse (rule 15). Synthetic throughout (rule 9). **Its one secret is plainly fake** (`FAKE_DASHBOARD_SECRET`):
 * a made-up string standing for the client's secret the identity provider would make, so a test can look for it everywhere.
 *
 * What it serves and refuses, as `services/api/app.py` does, in its order:
 *  - the router first: a path it has not is 404 `{"detail": "Not Found"}`, a method a path does not serve 405, for anyone;
 *  - every route: no bearer, or one it does not know, 401 `{"detail": "Not authenticated"}`;
 *  - `GET /v1/me/rights` and `GET /v1/handling-scheme` take the principal alone; every `/v1/admin/dashboards…` route asks for
 *    `manage_dashboards` first (`require_right`): 403 `{"detail": {"error": "right_required", "right": "manage_dashboards"}}`;
 *  - `GET /v1/admin/dashboards` (`list_dashboards_route`): each `DashboardIdentity` with its freshness;
 *  - `GET /v1/admin/dashboards/sign-in` (`dashboards_sign_in_kind_route`): `{"kind": "keycloak" | "entra"}`;
 *  - `POST /v1/admin/dashboards` (`register_dashboard_route`): the body as `DashboardInput` (422 in FastAPI's words); a clearance that
 *    is not the scheme's 422 `not_allowed`; above the registering reader's own 403 `dashboard_above_your_clearance`; then the identity
 *    provider (`create_dashboard`): on Keycloak an application id 422 `not_allowed`, on Entra none 422 `not_allowed`; a name held 409
 *    `dashboard_exists`; a provider refusal 502 `identity_provider_refused`; then the mart (`reopen`): unreachable 503
 *    `reporting_mart_unreachable`, the registration undone; then 201 `RegisteredDashboard`, its secret on Keycloak, none on Entra;
 *  - `DELETE /v1/admin/dashboards/{client_id}` (`remove_dashboard_route`): the mart unreachable for the stamp 503
 *    `reporting_mart_unreachable` ("still registered"); a name the provider does not hold 502 `identity_provider_refused`; then 204.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { Call } from "./adminPeopleConduit.js";

export const MANAGE_DASHBOARDS = "manage_dashboards";
export const REFUSAL = { detail: { error: "right_required", right: MANAGE_DASHBOARDS } };
/** Plainly fake: stands for the client's secret the identity provider makes. Never a real one. */
export const FAKE_DASHBOARD_SECRET = "fake-dashboard-secret-0000-not-real";
export const ORDER = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"];

export interface DashboardsReader {
  token: string;
  rights: string[];
  clearance?: string;
  /** The reader's unit (`unit_among`): a dashboard of another unit is the one-dashboard and cases routes' 404, and the list's
   * `cases_read` is null for it. Undefined, with `units` undefined too: every dashboard is the reader's unit's. */
  unit?: string;
  /** The reader's units, several (`units_of`), as the Conduit's `unit_among` reads them; `unit` is the one-unit shorthand. */
  units?: string[];
}

/** `schemas.units.unit_among`, as the routes ask it: the record's unit among the reader's units; a record with no unit is nobody's.
 * A reader given no unit at all (neither `unit` nor `units`) is the fixture's every-unit reader. */
function unitAmong(recordUnit: string | null | undefined, reader: DashboardsReader): boolean {
  const units = reader.units ?? (reader.unit !== undefined ? [reader.unit] : undefined);
  if (units === undefined) return true;
  return recordUnit !== null && recordUnit !== undefined && units.includes(recordUnit);
}

export interface DashboardWorld {
  client_id: string;
  account_id: string;
  name?: string | null;
  clearance?: string | null;
  org_unit?: string | null;
  last_pulled?: string | null;
  last_failure?: string | null;
  failed_at?: string | null;
  cases_pulled?: number;
  /** The cases chosen for it to pull (ADR-052 Amendment 14), by id. */
  chosen?: string[];
}

export interface DashboardsConduitOptions {
  readers: DashboardsReader[];
  dashboards: DashboardWorld[];
  kind?: "keycloak" | "entra";
  /** The identity provider refuses to register or remove. */
  idp_refuses?: boolean;
  /** The reporting mart cannot be reached, at registration or at removal. */
  mart_unreachable?: boolean;
  /** The open cases of the dashboards' unit, which a dashboard may be chosen to pull (ADR-052 Amendment 14). */
  cases?: { id: string; name: string }[];
}

export interface DashboardsConduit {
  url: string;
  calls: Call[];
  dashboards: DashboardWorld[];
  stop(): Promise<void>;
}

const slug = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function identityOf(d: DashboardWorld, casesRead: string[] | null = null): Record<string, unknown> {
  return {
    client_id: d.client_id,
    account_id: d.account_id,
    name: d.name ?? null,
    clearance: d.clearance ?? null,
    org_unit: d.org_unit ?? null,
    receivable_handling_codes: ["P"],
    last_pulled: d.last_pulled ?? null,
    last_failure: d.last_failure ?? null,
    failed_at: d.failed_at ?? null,
    cases_pulled: d.cases_pulled ?? 0,
    removal_pending: false,
    cases_read: casesRead,
  };
}

export async function dashboardsConduit(options: DashboardsConduitOptions): Promise<DashboardsConduit> {
  const calls: Call[] = [];
  const world = options.dashboards.map((d) => structuredClone(d));
  let made = 0;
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
    const send = (status: number, body?: unknown): void => {
      res.statusCode = status;
      if (body === undefined) return void res.end();
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? url;
    const one = /^\/v1\/admin\/dashboards\/([^/]+)$/.exec(path);
    const pulls = /^\/v1\/admin\/dashboards\/([^/]+)\/cases$/.exec(path);
    const served =
      path === "/v1/me/rights" || path === "/v1/handling-scheme" || path === "/v1/admin/dashboards/sign-in"
        ? ["GET"]
        : path === "/v1/admin/dashboards"
          ? ["GET", "POST"]
          : pulls
            ? ["GET", "PUT"]
            : one
              ? ["GET", "DELETE"]
              : undefined;
    if (!served) return send(404, { detail: "Not Found" });
    if (!served.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return send(200, { rights: [...reader.rights].sort() });
    if (path === "/v1/handling-scheme") return send(200, { classification: ORDER, handling_codes: [] });
    if (!reader.rights.includes(MANAGE_DASHBOARDS)) return send(403, REFUSAL);
    if (path === "/v1/admin/dashboards/sign-in") return send(200, { kind: options.kind ?? "keycloak" });
    const mine = (d: DashboardWorld): boolean => unitAmong(d.org_unit, reader);
    const namesRead = (d: DashboardWorld): string[] => (options.cases ?? []).filter((c) => (d.chosen ?? []).includes(c.id)).map((c) => c.name);
    if (path === "/v1/admin/dashboards" && req.method === "GET") return send(200, world.map((d) => identityOf(d, mine(d) ? namesRead(d) : null)));
    if (one && req.method === "GET") {
      const d = world.find((w) => w.client_id === decodeURIComponent(one[1] as string));
      if (d === undefined || !mine(d)) return send(404, { detail: { error: "dashboard_not_found" } });
      return send(200, identityOf(d, namesRead(d)));
    }
    // ADR-052 Amendment 14: the cases a dashboard pulls, `manage_dashboards`, a dashboard not held the route's 404; a PUT sets the whole
    // choice, refused whole (422 `case_refused`) when it names a case that is not an open case of the unit.
    if (pulls) {
      const d = world.find((w) => w.client_id === decodeURIComponent(pulls[1] as string));
      if (d === undefined || !mine(d)) return send(404, { detail: { error: "dashboard_not_found" } });
      const open = options.cases ?? [];
      if (req.method === "GET") return send(200, open.map((c) => ({ id: c.id, name: c.name, chosen: (d.chosen ?? []).includes(c.id) })));
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
      }
      const ids = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>)["case_ids"] : undefined;
      if (!Array.isArray(ids) || !(ids as unknown[]).every((i) => typeof i === "string")) return send(422, { detail: [{ type: "list_type", loc: ["body", "case_ids"] }] });
      if (!(ids as string[]).every((i) => open.some((c) => c.id === i))) return send(422, { detail: { error: "case_refused", message: "a dashboard pulls only open cases of its own unit" } });
      d.chosen = [...new Set(ids as string[])];
      return send(200, open.map((c) => ({ id: c.id, name: c.name, chosen: (d.chosen ?? []).includes(c.id) })));
    }
    if (one) {
      const id = decodeURIComponent(one[1] as string);
      if (options.mart_unreachable === true) {
        return send(503, { detail: { error: "reporting_mart_unreachable", message: `The reporting mart could not be reached, so ${id} was not removed and its figures are still there. Its case grants have been revoked and it is still registered: removing it again will try again.` } });
      }
      const at = world.findIndex((d) => d.client_id === id);
      // Another unit's dashboard: the removal route's 404, before anything is revoked or stamped (rule 3).
      // A unit-less dashboard is nobody's and any holder may remove it, as the route has it.
      const held = world[at];
      if (held !== undefined && held.org_unit != null && !mine(held)) return send(404, { detail: { error: "dashboard_not_found" } });
      if (at === -1 || options.idp_refuses === true) return send(502, { error: "identity_provider_refused", detail: "the identity provider holds no such dashboard" });
      world.splice(at, 1);
      return send(204);
    }
    // `POST /v1/admin/dashboards`: the body as `DashboardInput`.
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
      body = parsed as Record<string, unknown>;
    } catch {
      return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
    }
    const name = body["name"];
    const clearance = body["clearance"];
    const unit = body["org_unit"];
    const app = body["application_id"] ?? null;
    if (typeof name !== "string" || name.length < 1 || name.length > 60) return send(422, { detail: [{ type: "string_too_short", loc: ["body", "name"] }] });
    if (typeof clearance !== "string" || clearance.length < 1) return send(422, { detail: [{ type: "missing", loc: ["body", "clearance"] }] });
    if (typeof unit !== "string" || unit.length < 1) return send(422, { detail: [{ type: "missing", loc: ["body", "org_unit"] }] });
    if (app !== null && (typeof app !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(app))) return send(422, { detail: [{ type: "string_pattern_mismatch", loc: ["body", "application_id"] }] });
    if (!ORDER.includes(clearance)) return send(422, { error: "not_allowed", detail: `${clearance} is not a classification of this deployment` });
    const own = reader.clearance ?? "SECRET";
    if (ORDER.indexOf(clearance) > ORDER.indexOf(own)) return send(403, { detail: { error: "dashboard_above_your_clearance", clearance } });
    // Only one of the reader's own units (`unit_among`), refused before the identity provider is asked.
    if (!unitAmong(unit, reader)) return send(403, { detail: { error: "dashboard_outside_your_unit", org_unit: unit } });
    const entra = options.kind === "entra";
    if (!entra && app !== null) return send(422, { error: "not_allowed", detail: "an application id names an Entra ID app registration; on this deployment the service creates the dashboard's own client: leave it out" });
    if (entra && app === null) return send(422, { error: "not_allowed", detail: "on Entra ID a dashboard identity is its own app registration: give its application id (the registration holds its secret)" });
    const clientId = entra ? (app as string) : `osprey-dashboard-${slug(name)}`;
    if (world.some((d) => d.client_id === clientId)) return send(409, { error: "dashboard_exists", client_id: clientId });
    if (options.idp_refuses === true) return send(502, { error: "identity_provider_refused", detail: "the identity provider did not register the dashboard (500)" });
    if (options.mart_unreachable === true) {
      return send(503, { detail: { error: "reporting_mart_unreachable", message: `The reporting mart could not be reached, so ${clientId} was not registered. Nothing was changed: register it again when the mart is back.` } });
    }
    made += 1;
    const dashboard: DashboardWorld = { client_id: clientId, account_id: `svc-dashboard-${made}`, name: slug(name), clearance, org_unit: unit };
    world.push(dashboard);
    return send(201, { dashboard: identityOf(dashboard), secret: entra ? null : FAKE_DASHBOARD_SECRET });
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    dashboards: world,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
