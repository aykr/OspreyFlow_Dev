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
 *
 * Slice AD3f2 taught it teams (ADR-112 Amendment 5 decisions 3 to 5), each `PUT` behind `manage_people`, in the routes' order:
 *  - `PUT /v1/admin/roles/{id}/team` (`make_team_route`): the body as `TeamInput` (`display_name` 1 to 80, `mailbox` `EMAIL_PATTERN`
 *    and at most 254: 422); the role (404 `no_such_role`); a service account holding the role 409 `service_account`; then the `Team`,
 *    its members the role's holders;
 *  - `PUT /v1/admin/teams/{id}/lead` (`TeamLeadInput`, `lead` 1 to 200) and `…/cover` (`TeamCoverInput`: `cover` null or 1 to 200,
 *    `until` an ISO date or null): the team (404 `no_such_team`); for a cover, `cover_date` (no last day, or one before today, which
 *    is the fixture's `TODAY`), then `cover_is_lead`; then `_member_of`: a service account 409 `service_account`, a person not holding
 *    the role 409 `not_a_member`, a disabled one 409 `disabled`; then the `Team`. A lead named who was the cover stops covering;
 *    `cover: null` ends the cover. The catalogue sends each team's members as `{id, name}`, the name `null` when the person has none.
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

/** The day the fixture says it is (`_today()`): a cover's last day before it is refused. */
export const TODAY = "2026-11-29";

export interface TeamWorld {
  display_name: string;
  mailbox: string;
  lead?: string | null;
  cover?: string | null;
  cover_until?: string | null;
}

export interface PersonWorld {
  id: string;
  name: string | null;
  username: string;
  roles: string[];
  enabled?: boolean;
  system_account?: boolean;
}

export interface CustomRoleWorld {
  id: string;
  name: string;
  rights: string[];
  holders?: number;
  team?: TeamWorld | null;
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
  /** The people a team's members, lead and cover are read from (slice AD3f2). */
  people?: PersonWorld[];
}

export interface RolesConduit {
  url: string;
  calls: Call[];
  stop(): Promise<void>;
}

/** The built-in roles and the preset, in the real ids and labels (`BUILT_IN_ROLE_LABELS`); their rights are synthetic, in real names. */
export const BUILT_IN = [
  { id: "analyst", label: "Analyst", rights: ["create_case", "propose_types", "record_assessment", "submit_data"], gives: [] as string[] },
  { id: "data_engineer", label: "Data Engineer", rights: ["accept_types", "edit_pipelines", "review_promotions", "run_pipelines"], gives: [] as string[] },
  { id: "osprey-admin", label: "Admin", rights: ["administer_system", "manage_people", "read_audit"], gives: [] as string[] },
  { id: "reports_viewer", label: "Reports Viewer", rights: ["read_reports"], gives: [] as string[] },
  { id: "rule_author", label: "Rule author", rights: ["author_rules"], gives: [] as string[] },
  { id: "super_user", label: "Super user", rights: ["author_rules", "create_case", "edit_pipelines", "run_pipelines"], gives: ["analyst", "data_engineer", "rule_author"] },
];
const ALL_RIGHTS = new Set([...BUILT_IN.flatMap((r) => r.rights), "propose_types", "accept_types", "manage_models"]);
const ADMINISTRATION = new Set(["administer_system", "manage_people", "manage_dashboards", "operate_schedules", "manage_ontology", "manage_geospatial", "read_audit", "read_export_ledger", "manage_models"]);
// The real `FORBIDDEN_PAIRS` (`packages/schemas/rights.py`): (`promote_to_dataset`, `review_promotions`) went with the Promote… sheet (FC8).
const PAIRS: [string, string][] = [["propose_types", "accept_types"]];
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
  const people = options.people ?? [];
  const membersOf = (id: string) => people.filter((p) => p.roles.includes(`role:${id}`));
  const teamOf = (r: (typeof world)[number]) => {
    const t = r.team;
    if (!t) return null;
    const covering = t.cover && t.cover_until && t.cover_until >= TODAY ? t.cover : null;
    return {
      role_id: r.id,
      display_name: t.display_name,
      mailbox: t.mailbox,
      lead: t.lead ?? null,
      cover: t.cover ?? null,
      cover_until: t.cover_until ?? null,
      acting_lead: covering ?? t.lead ?? null,
      members: membersOf(r.id).map((p) => ({ id: p.id, name: p.name })),
    };
  };
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, text: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const path = url.split("?")[0] ?? url;
    const one = /^\/v1\/admin\/roles\/([^/]+)$/.exec(path);
    const versions = /^\/v1\/admin\/roles\/([^/]+)\/versions$/.exec(path);
    const teamPut = /^\/v1\/admin\/roles\/([^/]+)\/team$/.exec(path);
    const teamPart = /^\/v1\/admin\/teams\/([^/]+)\/(lead|cover)$/.exec(path);
    const served = path === "/v1/me/rights" ? ["GET"] : path === "/v1/admin/roles" ? ["GET", "POST"] : one || teamPut || teamPart ? ["PUT"] : versions ? ["GET"] : undefined;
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
      return { id: r.id, name: v.name, version: v.version, rights: v.rights, changed_by: CHANGED_BY, changed_at: v.at, holders: r.holders ?? 0, team: teamOf(r) };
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
    const refuse = (error: string, message: string, more: Record<string, unknown> = {}): void => send(409, { detail: { error, message, ...more } });
    if (teamPut) {
      const display = sent["display_name"];
      const mailbox = sent["mailbox"];
      if (typeof display !== "string" || display.length < 1 || display.length > 80) return send(422, { detail: [{ type: "string_too_short", loc: ["body", "display_name"] }] });
      if (typeof mailbox !== "string" || mailbox.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mailbox)) return send(422, { detail: [{ type: "string_pattern_mismatch", loc: ["body", "mailbox"] }] });
      const r = world.find((w) => w.id === decodeURIComponent(teamPut[1] as string));
      if (!r) return send(404, { detail: { error: "no_such_role" } });
      const robots = membersOf(r.id).filter((p) => p.system_account === true).map((p) => p.username);
      if (robots.length > 0) return refuse("service_account", `a service account is never a team member, and ${robots.join(", ")} holds this role: take it away first`);
      r.team = { ...(r.team ?? {}), display_name: display, mailbox };
      return send(200, teamOf(r));
    }
    if (teamPart) {
      const r = world.find((w) => w.id === decodeURIComponent(teamPart[1] as string));
      if (teamPart[2] === "lead") {
        const lead = sent["lead"];
        if (typeof lead !== "string" || lead.length < 1 || lead.length > 200) return send(422, { detail: [{ type: "missing", loc: ["body", "lead"] }] });
      } else {
        const cover = sent["cover"] ?? null;
        const until = sent["until"] ?? null;
        if (cover !== null && (typeof cover !== "string" || cover.length < 1 || cover.length > 200)) return send(422, { detail: [{ type: "string_type", loc: ["body", "cover"] }] });
        if (until !== null && (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(`${until}T00:00:00Z`)))) return send(422, { detail: [{ type: "date_from_datetime_parsing", loc: ["body", "until"] }] });
      }
      if (!r || !r.team) return send(404, { detail: { error: "no_such_team" } });
      const team = r.team;
      const memberOf = (account: string): boolean => {
        const person = people.find((p) => p.id === account);
        if (person?.system_account === true) return (refuse("service_account", "a service account owns nothing and is never a lead or cover"), false);
        if (!person || !person.roles.includes(`role:${r.id}`)) return (refuse("not_a_member", "only a member of the team may be its lead or cover"), false);
        if (person.enabled === false) return (refuse("disabled", `${person.name ?? person.username} is disabled`), false);
        return true;
      };
      if (teamPart[2] === "lead") {
        const lead = sent["lead"] as string;
        if (!memberOf(lead)) return;
        team.lead = lead;
        if (team.cover === lead) {
          team.cover = null;
          team.cover_until = null;
        }
        return send(200, teamOf(r));
      }
      const cover = (sent["cover"] ?? null) as string | null;
      const until = (sent["until"] ?? null) as string | null;
      if (cover !== null) {
        if (until === null || until < TODAY) return refuse("cover_date", "a cover needs a last day, today or later");
        if (cover === team.lead) return refuse("cover_is_lead", "the lead cannot cover for themselves");
        if (!memberOf(cover)) return;
      }
      team.cover = cover;
      team.cover_until = cover === null ? null : until;
      return send(200, teamOf(r));
    }
    const missing = ["name", "rights"].filter((f) => !(f in sent));
    if (missing.length > 0) return send(422, { detail: missing.map((f) => ({ type: "missing", loc: ["body", f], msg: "Field required" })) });
    const name = sent["name"];
    const rights = sent["rights"];
    if (typeof name !== "string" || name.length < 1 || name.length > 60) return send(422, { detail: [{ type: "string_too_short", loc: ["body", "name"] }] });
    if (!Array.isArray(rights) || rights.length > 64 || !rights.every((r) => typeof r === "string")) return send(422, { detail: [{ type: "list_type", loc: ["body", "rights"] }] });
    const target = one ? world.find((w) => w.id === decodeURIComponent(one[1] as string)) : undefined;
    if (one && !target) return send(404, { detail: { error: "no_such_role" } });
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
