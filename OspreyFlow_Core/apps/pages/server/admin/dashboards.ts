/**
 * Admin › Dashboard identities, a section of the Admin page (slice AD3g; ADR-111 decision 7 and Amendment 2; ADR-148 Amendment 10;
 * ADR-152 decisions 5, 6 and 12; FUNCTIONS row `admin`, which this part closes; scenario DI):
 *
 *   GET   /admin?section=dashboards                  every dashboard identity as a table, each with *Remove {name}*
 *   GET   /admin?section=dashboards&new=1            *Register a dashboard*: its name, the clearance it reads at, its unit; on Entra ID
 *                                                    its application id
 *   GET   /admin?section=dashboards&remove=<id>      the confirmation of a removal (the brief's question 2 (a)); it sends nothing
 *   POST  /admin?section=dashboards                  action=register: one `POST /v1/admin/dashboards`; action=remove: one `DELETE`
 *
 * It reads as the person, through the same door a script's call takes (`conduit.ts`). The Conduit authorises every read and write behind
 * the right to manage dashboards, and keeps a dashboard's clearance at or below the registering administrator's own: this section checks
 * no right itself and adds no rule. Its own read decides first: the list, or for the form the sign-in kind (behind the same right), and
 * only then the deployment's clearances (`GET /v1/handling-scheme`). A refusal is the page of a path nothing serves and nothing more is
 * asked.
 *
 * **A dashboard's secret is shown once** (the owner's ruling A-O-A9 (a), as A-O-A1 (a); the owner's key rules, never accepted narrower).
 * On Keycloak the registration's answer carries the client's secret (`RegisteredDashboard.secret`, of which OspreyFlow keeps no copy): the
 * page answers the `POST` with its own 200 page and the secret in a `code` element after React's words, and keeps it nowhere: never in the
 * session, the address, a log line or a hidden field; every page is `no-store` already (`headers.ts`). Nothing here shows a secret again,
 * and there is no way to ask for one: a lost secret is replaced by removing the dashboard and registering it again, as the page says. On
 * Entra ID the dashboard's own app registration holds its secret, nothing is answered, and the list says React's Entra words once.
 *
 * Who made a dashboard is not in what the Conduit sends, and is Admin › Audit's (the drafts' convention 3).
 */
import type { Request } from "express";

import { entraRegistered, feedFreshness } from "@ospreyflow/glass-shared";
import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { ADMIN_DASHBOARDS_WORDS as W, identitiesOf, identityOf, registeredOf } from "../views/adminDashboardsWords.js";
import type { Identity } from "../views/adminDashboardsWords.js";
import { sentence } from "../views/adminDatasetsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What the list says once after a registration on Entra ID or a removal (slice AD3g). Words only: never a secret. */
    dashboardsSaid?: string;
  }
}

export const DASHBOARDS_HREF = "/admin?section=dashboards";
/** A dashboard's client id as the query and the form carry it: `osprey-dashboard-<slug>` on Keycloak, an application id on Entra ID. */
const CLIENT_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const QUERY_KEYS = new Set(["section", "new", "remove", "cases"]);
const NAME_MAX = 60;

type Errors = { field: string; words: string }[];
interface Kept {
  name: string;
  clearance: string;
  unit: string;
  applicationId: string;
}

function page(status: number, title: string, view: Record<string, unknown>, frame: boolean): SectionOutcome {
  // One level down (a dashboard's cases, registering, removing): the way back is to Dashboards, its name the caption (the prototype).
  const parent = view["kind"] === "table" || view["kind"] === "message" ? undefined : { label: W.parent, href: DASHBOARDS_HREF };
  const context = { title, page: "admin-dashboards", words: W, view, action: DASHBOARDS_HREF, listHref: DASHBOARDS_HREF, parent };
  return { kind: "page", status, template: "admin/dashboards", context, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, W.title, { kind: "message", words }, false);
const unreadable = (status = 502): SectionOutcome => message(status, W.unreadable);
const notDone = (status = 502): SectionOutcome => message(status, W.notDone);
const ended = (): SectionOutcome => message(401, refusalWords(401, undefined, ""));
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r && typeof (r as { kind: unknown }).kind === "string";

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** `GET /v1/admin/dashboards`, as the person: the identities, or the outcome that stops the page. */
async function listFor(conduit: Conduit): Promise<SectionOutcome | { identities: Identity[] }> {
  const reply = await ask(conduit, v1("admin", "dashboards"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const identities = reply.status === 200 ? identitiesOf(reply.json) : undefined;
  return identities === undefined ? unreadable() : { identities };
}

/** `GET /v1/admin/dashboards/sign-in`, as the person: whether this deployment signs in with Entra ID. It decides the form first. */
async function kindFor(conduit: Conduit): Promise<SectionOutcome | { entra: boolean }> {
  const reply = await ask(conduit, v1("admin", "dashboards", "sign-in"));
  if (reply === undefined) return message(502, W.kindUnread);
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const kind = reply.status === 200 ? (reply.json as { kind?: unknown } | null)?.kind : undefined;
  return kind === "entra" || kind === "keycloak" ? { entra: kind === "entra" } : message(502, W.kindUnread);
}

/** `GET /v1/handling-scheme`: the deployment's clearances, lowest first, for the form's radios. */
async function levelsFor(conduit: Conduit): Promise<SectionOutcome | { levels: string[] }> {
  const reply = await ask(conduit, v1("handling-scheme"));
  if (reply?.status === 401) return ended();
  const levels = reply?.status === 200 ? (reply.json as { classification?: unknown } | null)?.classification : undefined;
  if (!Array.isArray(levels) || !levels.every((l): l is string => typeof l === "string")) return message(502, W.schemeUnread);
  return { levels };
}

// ------------------------------------------------------------------------------------------------ the table

/** The reader's own unit's dashboard (the list says the cases it reads), or one of no unit, which is nobody's: the removal route's
 * own rule. */
const removable = (d: Identity): boolean => d.casesRead !== null || d.unit === null;

function tableView(req: Request, identities: Identity[]): SectionOutcome {
  const said = req.session.dashboardsSaid;
  if (said !== undefined) delete req.session.dashboardsSaid;
  const rows = identities.map((d) => {
    const fresh = feedFreshness(d.raw as Parameters<typeof feedFreshness>[0]);
    return {
      clientId: d.clientId,
      accountId: d.accountId,
      readsAt: W.readsAt(d.clearance, d.unit),
      casesRead: d.casesRead === null ? null : d.casesRead.length ? d.casesRead : null,
      casesWords: d.casesRead === null ? W.casesElsewhere : W.casesNone,
      figures: fresh.text,
      failing: fresh.failing,
      // Only an action the Conduit would not refuse (the conductor's FE10 review): another unit's dashboard is its routes' 404.
      remove: removable(d) ? { href: `${DASHBOARDS_HREF}&remove=${encodeURIComponent(d.clientId)}`, words: W.removeLink(d.clientId) } : null,
      cases: d.casesRead !== null ? { href: `${DASHBOARDS_HREF}&cases=${encodeURIComponent(d.clientId)}`, words: W.casesLink(d.clientId) } : null,
    };
  });
  return page(200, W.title, { kind: "table", said: said ?? null, rows, newHref: `${DASHBOARDS_HREF}&new=1` }, true);
}

// ------------------------------------------------------------------------------------------------ registering

function formPage(status: number, entra: boolean, levels: string[], kept: Kept, errors: Errors): SectionOutcome {
  const clearance = kept.clearance || (levels[0] ?? "");
  const view = {
    kind: "form",
    entra,
    name: kept.name,
    unit: kept.unit,
    applicationId: kept.applicationId,
    levels: levels.map((l) => ({ value: l, checked: l === clearance })),
    errors,
    errorOn: Object.fromEntries(errors.map((e) => [e.field, e.words])),
  };
  return page(status, W.registerTitle, view, true);
}

async function formGet(conduit: Conduit): Promise<SectionOutcome> {
  const kind = await kindFor(conduit);
  if (stops(kind)) return kind;
  const levels = await levelsFor(conduit);
  if (stops(levels)) return levels;
  return formPage(200, kind.entra, levels.levels, { name: "", clearance: "", unit: "", applicationId: "" }, []);
}

const field = (body: Record<string, unknown>, name: string): string => (typeof body[name] === "string" ? (body[name] as string).trim() : "");

/** What the Conduit's refusal of a registration says, in React's words or its own; `undefined` for an answer it has no words for. */
function registerRefusal(reply: Reply): string | undefined {
  const body = reply.json as { error?: unknown; detail?: unknown } | null;
  const detail = body?.detail as { error?: unknown; clearance?: unknown; org_unit?: unknown; message?: unknown } | string | undefined;
  if (typeof detail === "object" && detail !== null && detail.error === "dashboard_above_your_clearance" && typeof detail.clearance === "string") return W.aboveClearance(detail.clearance);
  if (typeof detail === "object" && detail !== null && detail.error === "dashboard_outside_your_unit" && typeof detail.org_unit === "string") return W.outsideUnit(detail.org_unit);
  if (body?.error === "dashboard_exists") return W.exists;
  if ((body?.error === "not_allowed" || body?.error === "identity_provider_refused") && typeof detail === "string" && detail.trim() !== "") return sentence(detail);
  if (typeof detail === "object" && detail !== null && typeof detail.message === "string" && detail.message.trim() !== "") return detail.message.trim();
  return undefined;
}

async function registerPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  // The sign-in kind first, as the person: a refusal is the page of a path nothing serves, and nothing is written.
  const kind = await kindFor(conduit);
  if (stops(kind)) return kind.kind === "page" ? notDone() : kind;
  const kept: Kept = { name: field(body, "name"), clearance: field(body, "clearance"), unit: field(body, "unit"), applicationId: field(body, "application_id") };
  const again = async (status: number, errors: Errors): Promise<SectionOutcome> => {
    const levels = await levelsFor(conduit);
    return stops(levels) ? levels : formPage(status, kind.entra, levels.levels, kept, errors);
  };
  // React's own conditions for *Register* (`Dashboards.tsx`, its disabled button), asked here first: nothing is sent.
  const errors: Errors = [];
  if (kept.name === "") errors.push({ field: "name", words: W.nameMissing });
  else if (kept.name.length > NAME_MAX) errors.push({ field: "name", words: W.nameLong });
  if (kept.clearance === "") errors.push({ field: "clearance", words: W.clearanceMissing });
  if (kept.unit === "") errors.push({ field: "unit", words: W.unitMissing });
  if (kind.entra && kept.applicationId === "") errors.push({ field: "application_id", words: W.applicationMissing });
  if (errors.length > 0) return again(422, errors);
  // `DashboardInput`, as React's `registerDashboard` sends it: an application id on Entra ID only.
  const json = { name: kept.name, clearance: kept.clearance, org_unit: kept.unit, ...(kind.entra ? { application_id: kept.applicationId } : {}) };
  const reply = await write(conduit, { method: "POST", path: v1("admin", "dashboards"), json });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (reply.status === 201) {
    const made = registeredOf(reply.json);
    if (made === undefined) return notDone();
    if (made.secret === null) {
      // Entra ID: no secret is answered. Words only, said once by the list.
      req.session.dashboardsSaid = entraRegistered(made.identity.clientId);
      return { kind: "see-other", location: DASHBOARDS_HREF };
    }
    // A-O-A9 (a): the secret on this answer's own page, once, and kept nowhere.
    return page(200, W.registeredTitle, { kind: "registered", words: W.secretShown(made.identity.clientId), secret: made.secret }, true);
  }
  const words = registerRefusal(reply);
  if (words !== undefined) return again(reply.status, [{ field: "form", words }]);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return notDone();
}

// ------------------------------------------------------------------------------------------------ removing

function confirmPage(status: number, id: string, errors: Errors): SectionOutcome {
  const view = { kind: "remove", id, says: W.removeSays(id), button: W.removeButton(id), errors };
  return page(status, W.removeTitle(id), view, true);
}

async function removeGet(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const read = await listFor(conduit);
  if (stops(read)) return read;
  return read.identities.some((d) => d.clientId === id && removable(d)) ? confirmPage(200, id, []) : { kind: "not-found" };
}

async function removePost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const id = body["dashboard"];
  if (typeof id !== "string" || !CLIENT_ID.test(id)) return { kind: "not-found" };
  // The list first, as the person: a refusal, or an identity it does not list, removes nothing.
  const read = await listFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  if (!read.identities.some((d) => d.clientId === id && removable(d))) return { kind: "not-found" };
  const reply = await write(conduit, { method: "DELETE", path: v1("admin", "dashboards", id) });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (reply.status === 204) {
    req.session.dashboardsSaid = W.removed(id);
    return { kind: "see-other", location: DASHBOARDS_HREF };
  }
  const words = registerRefusal(reply);
  if (words !== undefined) return confirmPage(reply.status, id, [{ field: "form", words }]);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return notDone();
}

// ------------------------------------------------------------------------------------------------ the cases a dashboard pulls

/** `GET /v1/admin/dashboards/{client_id}/cases`, read strictly: each open case of the unit, by name, and whether it is chosen. */
function casesOf(body: unknown): { value: string; text: string; checked: boolean }[] | undefined {
  if (!Array.isArray(body)) return undefined;
  const out: { value: string; text: string; checked: boolean }[] = [];
  for (const row of body as unknown[]) {
    const r = typeof row === "object" && row !== null ? (row as Record<string, unknown>) : {};
    if (typeof r["id"] !== "string" || typeof r["name"] !== "string" || typeof r["chosen"] !== "boolean") return undefined;
    out.push({ value: r["id"], text: r["name"], checked: r["chosen"] });
  }
  return out;
}

/** A dashboard's page (ADR-052 Amendment 14, the owner's answer to the access lane's Q2 (c)): the cases of the unit it may pull, as
 * checkboxes ticked as the Conduit holds them, and Save. Another unit's dashboard, or one not held, is the route's 404: not there. */
async function casesPage(conduit: Conduit, clientId: string, status = 200, problem?: string, ticked?: string[]): Promise<SectionOutcome> {
  // The dashboard itself, through the same unit gate as its cases (FE10: the hint names its unit and clearance).
  const [one, reply] = await Promise.all([ask(conduit, v1("admin", "dashboards", clientId)), ask(conduit, v1("admin", "dashboards", clientId, "cases"))]);
  if (reply === undefined || one === undefined) return message(502, W.casesUnread);
  if (reply.status === 401 || one.status === 401) return ended();
  if (refused(reply) || refused(one)) return { kind: "not-found" };
  const items = reply.status === 200 ? casesOf(reply.json) : undefined;
  const dashboard = one.status === 200 ? identityOf(one.json) : undefined;
  if (items === undefined || dashboard === undefined) return message(502, W.casesUnread);
  const shown = ticked === undefined ? items : items.map((i) => ({ ...i, checked: ticked.includes(i.value) }));
  return page(status, problem ? `${W.errorPrefix} ${W.casesTitle(clientId)}` : W.casesTitle(clientId), { kind: "cases", clientId, items: shown, problem: problem ?? null, hint: W.casesHint(dashboard.unit, dashboard.clearance) }, true);
}

async function casesPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const clientId = body["client"];
  if (typeof clientId !== "string" || !CLIENT_ID.test(clientId)) return { kind: "not-found" };
  const raw = body["case_ids"];
  const ticked = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).filter((v): v is string => typeof v === "string");
  let reply;
  try {
    reply = await conduit({ method: "PUT", path: v1("admin", "dashboards", clientId, "cases"), json: { case_ids: ticked } });
  } catch (error) {
    if (error instanceof ConduitUnreachable) return notDone();
    throw error;
  }
  if (reply.status === 401) return ended();
  if (reply.status === 200) {
    req.session.dashboardsSaid = W.casesSaved(clientId);
    return { kind: "see-other", location: `${DASHBOARDS_HREF}&cases=${encodeURIComponent(clientId)}` };
  }
  if (reply.status === 422) return casesPage(conduit, clientId, 422, W.caseRefused, ticked);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return notDone();
}

// ------------------------------------------------------------------------------------------------ the section

async function dashboardsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const keys = Object.keys(req.query);
  if (keys.some((k) => !QUERY_KEYS.has(k)) || keys.some((k) => typeof req.query[k] !== "string")) return { kind: "not-found" };
  const fresh = req.query["new"] as string | undefined;
  const remove = req.query["remove"] as string | undefined;
  const chooseFor = req.query["cases"] as string | undefined;
  if ((fresh !== undefined && fresh !== "1") || (fresh !== undefined && remove !== undefined)) return { kind: "not-found" };
  if (chooseFor !== undefined && (!CLIENT_ID.test(chooseFor) || fresh !== undefined || remove !== undefined)) return { kind: "not-found" };
  if (remove !== undefined && !CLIENT_ID.test(remove)) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (fresh === "1") return formGet(access.conduit);
  if (remove !== undefined) return removeGet(access.conduit, remove);
  if (chooseFor !== undefined) {
    const out = await casesPage(access.conduit, chooseFor);
    const said = req.session.dashboardsSaid;
    if (said !== undefined && out.kind === "page") {
      delete req.session.dashboardsSaid;
      (out.context["view"] as Record<string, unknown>)["said"] = said;
    }
    return out;
  }
  const read = await listFor(access.conduit);
  return stops(read) ? read : tableView(req, read.identities);
}

async function dashboardsPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  const action = body["action"];
  if (action !== "register" && action !== "remove" && action !== "cases") return { kind: "not-found" };
  if ("failed" in access) return notDone(access.failed);
  if (action === "cases") return casesPost(req, access.conduit, body);
  return action === "register" ? registerPost(req, access.conduit, body) : removePost(req, access.conduit, body);
}

export const dashboards: AdminSection = {
  id: "dashboards",
  label: "Dashboards",
  group: "What people see",
  order: 1,
  right: "manage_dashboards",
  get: dashboardsGet,
  post: dashboardsPost,
};
