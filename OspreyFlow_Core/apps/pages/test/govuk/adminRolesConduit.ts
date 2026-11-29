/**
 * A fixture Conduit for Admin › Roles (slice AD3f1): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15). Synthetic throughout (rule 9).
 *
 * What it serves and refuses, as `services/api/app.py` and `services/api/custom_roles.py` do, in their order:
 *  - the router first: a path it has not is 404 `{"detail": "Not Found"}`, a method a path does not serve 405, for anyone;
 *  - every route: no bearer, or one it does not know, 401 `{"detail": "Not authenticated"}`;
 *  - `GET /v1/me/rights` takes the principal alone (`my_rights_route`); every `/v1/admin/roles…` route asks for `manage_people` first
 *    (`require_right`): 403 `{"detail": {"error": "right_required", "right": "manage_people"}}`;
 *  - `GET /v1/admin/roles` (`RolesCatalogue`): the built-in roles, the preset (with `gives`) and the world's custom roles, each with
 *    `changed_by` (sent, as the real one sends it) and `holders`;
 *  - `POST /v1/admin/roles` and `PUT /v1/admin/roles/{id}`: the body as `CustomRoleInput` (`name` 1 to 60 characters, `rights` at most
 *    64, both required: 422 in FastAPI's words); for a PUT the role first (404 `{"detail": {"error": "no_such_role"}}`); then
 *    `role_refusal`'s order: `name_taken` (a built-in label or another custom role's name, compared trimmed, spaces folded and in lower
 *    case), `no_rights`, `unknown_right`, `forbidden_pair`, `beyond_your_rights` (an administration right the giver does not hold: every
 *    right in the body, not only new ones); for a PUT, `locks_out_administrators` when the world says the change would leave nobody
 *    to manage people; each 409 `{"detail": {"error", "message", …}}` (`_role_refused`). Then 201 (a new role, v1) or 200 (the next
 *    version), and the versions grow;
 *  - `GET /v1/admin/roles/{id}/versions` (`list[CustomRoleVersion]`, oldest first as the store keeps them, each with `changed_by`); a
 *    role it has no versions of is 404 `no_such_role`.
 */
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { Call } from "./adminPeopleConduit.js";

export const MANAGE_PEOPLE = "manage_people";
export const REFUSAL = { detail: { error: "right_required", right: MANAGE_PEOPLE } };
/** Who the fixture says changed a role: sent, as the real route sends it, and never to be drawn (the drafts' convention 3). */
export const CHANGED_BY = "changer-0000-synthetic";

export interface RolesReader {
  token: string;
  rights: string[];
}

export interface CustomRoleWorld {
  id: string;
  name: string;
  rights: string[];
  holders?: number;
  /** Older versions, oldest first, before the current one. */
  history?: { name: string; rights: string[]; at: string }[];
}

export interface RolesConduitOptions {
  readers: RolesReader[];
  custom?: CustomRoleWorld[];
  /** A PUT to these roles would leave nobody who can manage people (409 `locks_out_administrators`). */
  locks_out?: string[];
  /** `GET /v1/me/rights` answers 500 to a known reader. */
  rights_fail?: boolean;
}

export interface RolesConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** The built-in roles and the preset, in the real ids and labels (`BUILT_IN_ROLE_LABELS`); their rights are synthetic, in real names. */
export const BUILT_IN = [
  { id: "analyst", label: "Analyst", rights: ["create_case", "promote_to_dataset", "record_assessment"], gives: [] as string[] },
  { id: "data_engineer", label: "Data Engineer", rights: ["edit_pipelines", "review_promotions", "run_pipelines"], gives: [] as string[] },
  { id: "osprey-admin", label: "Admin", rights: ["administer_system", "manage_people", "read_audit"], gives: [] as string[] },
  { id: "reports_viewer", label: "Reports Viewer", rights: ["read_reports"], gives: [] as string[] },
  { id: "rule_author", label: "Rule author", rights: ["author_rules"], gives: [] as string[] },
  { id: "super_user", label: "Super user", rights: ["author_rules", "create_case", "edit_pipelines", "run_pipelines"], gives: ["analyst", "data_engineer", "rule_author"] },
];
const ALL_RIGHTS = new Set([...BUILT_IN.flatMap((r) => r.rights), "propose_types", "accept_types", "manage_models"]);
const ADMINISTRATION = new Set(["administer_system", "manage_people", "manage_dashboards", "operate_schedules", "manage_ontology", "manage_geospatial", "read_audit", "read_export_ledger", "manage_models"]);
const PAIRS: [string, string][] = [["promote_to_dataset", "review_promotions"], ["propose_types", "accept_types"]];
const rightName = (r: string): string => {
  const words = r.replace(/_/g, " ");
  return words.slice(0, 1).toUpperCase() + words.slice(1);
};
const listed = (rs: string[]): string => {
  const names = rs.map(rightName);
  return names.length === 1 ? (names[0] as string) : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] as string}`;
};
const nameKey = (n: string): string => n.trim().replace(/\s+/g, " ").toLowerCase();

export async function rolesConduit(options: RolesConduitOptions): Promise<RolesConduit> {
  const calls: Call[] = [];
  const world = (options.custom ?? []).map((r) => ({
    ...r,
    versions: [...(r.history ?? []), { name: r.name, rights: [...r.rights].sort(), at: "2026-11-20T09:00:00Z" }].map((v, i) => ({ version: i + 1, ...v })),
  }));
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
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? url;
    const one = /^\/v1\/admin\/roles\/([^/]+)$/.exec(path);
    const versions = /^\/v1\/admin\/roles\/([^/]+)\/versions$/.exec(path);
    const served = path === "/v1/me/rights" ? ["GET"] : path === "/v1/admin/roles" ? ["GET", "POST"] : one ? ["PUT"] : versions ? ["GET"] : undefined;
    if (!served) return send(404, { detail: "Not Found" });
    if (!served.includes(req.method ?? "")) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: "Not authenticated" });
    if (path === "/v1/me/rights") return options.rights_fail === true ? send(500, { detail: "Internal Server Error" }) : send(200, { rights: [...reader.rights].sort() });
    if (!reader.rights.includes(MANAGE_PEOPLE)) return send(403, REFUSAL);
    const current = (r: (typeof world)[number]) => {
      const v = r.versions[r.versions.length - 1] as (typeof r.versions)[number];
      return { id: r.id, name: v.name, version: v.version, rights: v.rights, changed_by: CHANGED_BY, changed_at: v.at, holders: r.holders ?? 0, team: null };
    };
    if (req.method === "GET" && path === "/v1/admin/roles") return send(200, { built_in: BUILT_IN, custom: world.map(current) });
    if (versions) {
      const r = world.find((w) => w.id === decodeURIComponent(versions[1] as string));
      if (!r) return send(404, { detail: { error: "no_such_role" } });
      return send(200, r.versions.map((v) => ({ version: v.version, name: v.name, rights: v.rights, changed_by: CHANGED_BY, changed_at: v.at })));
    }
    // A write: the body as `CustomRoleInput` first (FastAPI validates before the route runs).
    let sent: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"] }] });
      sent = parsed as Record<string, unknown>;
    } catch {
      return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0] }] });
    }
    const missing = ["name", "rights"].filter((f) => !(f in sent));
    if (missing.length > 0) return send(422, { detail: missing.map((f) => ({ type: "missing", loc: ["body", f], msg: "Field required" })) });
    const name = sent["name"];
    const rights = sent["rights"];
    if (typeof name !== "string" || name.length < 1 || name.length > 60) return send(422, { detail: [{ type: "string_too_short", loc: ["body", "name"] }] });
    if (!Array.isArray(rights) || rights.length > 64 || !rights.every((r) => typeof r === "string")) return send(422, { detail: [{ type: "list_type", loc: ["body", "rights"] }] });
    const target = one ? world.find((w) => w.id === decodeURIComponent(one[1] as string)) : undefined;
    if (one && !target) return send(404, { detail: { error: "no_such_role" } });
    const refuse = (error: string, message: string, more: Record<string, unknown> = {}): void => send(409, { detail: { error, message, ...more } });
    const taken = [...BUILT_IN.map((b) => b.label), ...world.filter((w) => w !== target).map((w) => current(w).name)].map(nameKey);
    if (taken.includes(nameKey(name))) return refuse("name_taken", `a role called ${name.trim()} already exists`);
    if (rights.length === 0) return refuse("no_rights", "a role needs at least one right");
    const unknown = [...new Set(rights as string[])].filter((r) => !ALL_RIGHTS.has(r)).sort();
    if (unknown.length > 0) return refuse("unknown_right", `not a right of this deployment: ${unknown.join(", ")}`, { rights: unknown });
    const parsed = [...new Set(rights as string[])].sort();
    const pair = PAIRS.find(([a, b]) => parsed.includes(a) && parsed.includes(b));
    if (pair) return refuse("forbidden_pair", `a role cannot hold both ${rightName(pair[0])} and ${rightName(pair[1])}: no role both proposes and approves the same kind of decision`, { pair });
    const beyond = parsed.filter((r) => ADMINISTRATION.has(r) && !reader.rights.includes(r));
    if (beyond.length > 0) return refuse("beyond_your_rights", `you cannot give a right you do not hold: ${listed(beyond)}`, { rights: beyond });
    if (target && (options.locks_out ?? []).includes(target.id)) {
      return refuse("locks_out_administrators", "this would leave nobody able to manage people: keep manage_people with at least one enabled person who has signed in");
    }
    if (target) {
      target.versions.push({ version: target.versions.length + 1, name: name.trim(), rights: parsed, at: "2026-11-29T09:00:00Z" });
      return send(200, current(target));
    }
    made += 1;
    const role = { id: `role-made-${made}`, name: name.trim(), rights: parsed, versions: [{ version: 1, name: name.trim(), rights: parsed, at: "2026-11-29T09:00:00Z" }] };
    world.push(role);
    return send(201, current(role));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
