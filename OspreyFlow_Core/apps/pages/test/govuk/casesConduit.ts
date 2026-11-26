/**
 * A fixture Conduit for the cases page (slice GR1a): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * routes refuse (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * What it refuses, in the real routes' order (`services/api/app.py`):
 *  - the router first, for anyone: a path it has not is 404 `{"detail": "Not Found"}`, a method the path does not serve is 405
 *    `{"detail": "Method Not Allowed"}`. The methods are the real routes': `/v1/investigations` GET and POST (a new case);
 *    `/v1/investigations/{id}` GET, PATCH (a rename) and DELETE (a removal); `/v1/investigations/{id}/brief` GET. Every other path under
 *    a case (`/views`, `/datasets`, `/tab`, `/access` and the rest the real Conduit serves) is NOT modelled: 500, recorded, never a 404
 *    the real router would not give;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}` (FastAPI's `HTTPBearer`; a token in the query is ignored, so
 *    refused as none); one it does not know is 401 with the resolver's own reason as the detail (`get_principal`: `detail=str(exc)`,
 *    whose words vary with the reason; the page draws none of them);
 *  - then a route-level right (`dependencies=[Depends(require_right(...))]`, run before the case's gate): the brief needs `investigate`,
 *    a rename `share_case`, a removal `remove_case` and a new case `create_case`; without it, 403
 *    `{"detail": {"error": "right_required", "right": <right>}}`;
 *  - then the case's gate (`_authorized_at`): a case that does not exist, one of another unit and one the reader holds no level on are
 *    the same 404 `{"error": "investigation_not_found"}`; a level too low for the route is 403 (a rename and a removal need Author);
 *  - a write that passes all of these is NOT modelled (this slice's page never writes): 500, recorded, so a later write slice has to
 *    teach it the real answers and cannot lean on a made-up one.
 *
 * The saved views (slice GR1d; `services/api/app.py`'s views routes, `services/api/case_views.py`'s store, `packages/schemas/case_views.py`):
 *  - the router: `/v1/investigations/{id}/views` GET and POST, `.../views/{view_id}` GET (opening: NOT modelled, 500) and DELETE,
 *    `.../views/{view_id}/share` POST, and `/v1/me` GET; any other method is 405;
 *  - the bearer, as above; then the right: saving, sharing and deleting need `investigate`, listing (and opening) only the level;
 *  - the case's gate, as above (every views route stands behind the Viewer level);
 *  - then the body (a save): `CaseViewInput`'s own refusals, a 422 in FastAPI's shape (an unknown field, a name not 1 to 200
 *    characters, not exactly one of `node_ids` and `filter`; `ViewFilter`'s: an unknown field, no choice made, "the window ends
 *    before it starts", a time that does not parse);
 *  - then the view: one the reader may not see (another's private view, another case's, none at all) is 404
 *    `{"error": "view_not_found"}`; a shared view the reader did not make is 403 `not_the_views_creator` for a share or a delete. A
 *    board is not left out of this lookup (the store's has no drawing filter): only the list leaves boards out.
 * What it sends: the case's views this reader may see (their own and those shared), never a board, in the store's order (`created_at`,
 * then `id`), each as `CaseView` with `chosen` counted through the reader (only the chosen items they may see) and `first_item` the first
 * of the first 50 they may see (`FIRST_ITEM_READ`), never a hidden one's; `GET /v1/me` as `MeResponse`. A save, a share and a delete
 * change the fixture's store, so the next read shows them.
 * What it sends, as the route's models do: `InvestigationListing` rows for the list, in the store's order (the fixture's own order of
 * cases), and only the reader's unit's cases they hold a level on (`list_for`); `Investigation` for a case (no `domains_chosen`: it is
 * `exclude=True`); `CaseBrief` for the brief, with **every attachment this reader may not read left out** (`case_brief.py`, rule 3), as
 * the store's title resolver does. A test can make each route fail (`list_answer`, `case_answer`, `brief_answer`, `*_no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Level = "viewer" | "editor" | "author";
export type Kind = "trend" | "pattern" | "assessment" | "view";

export interface Reader {
  token: string;
  unit: string;
  rights: string[];
  /** The reader's level on each case, by id: a case not named is one they hold no level on. */
  levels: Record<string, Level>;
  /** The cases whose tab this reader closed (ADR-084, a flag per account). */
  hidden?: string[];
  /** The reader's principal id (`GET /v1/me`'s `id`, a view's `created_by`); `acct-reader` when not named. */
  account?: string;
}

/** A view of the fixture's store (`StoredCaseView`), from which each reader's `CaseView` is made. */
export interface View {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  /** A view of chosen nodes: each chosen item, in the order chosen, with its label and the bearers who may see it (absent: anyone). */
  items?: { label: string; readers?: string[] }[];
  /** A filtered view: what it keeps, as `ViewFilter` sends it. */
  filter?: { entity_types: string[] | null; valid_from: string | null; valid_to: string | null };
  window?: { valid_from: string; valid_to: string | null } | null;
  threshold?: number | null;
  drawing?: boolean;
  converted_from_case?: string | null;
  merged_load?: string | null;
}

export interface Attachment {
  kind: Kind;
  id: string;
  title: string;
  /** The bearers of the readers who may read what it points to; absent, every reader of the case may. */
  readers?: string[];
}

export interface Requirement {
  id: string;
  text: string;
  status: "open" | "answered";
  answered_at: string | null;
  attachments: Attachment[];
}

export interface Case {
  id: string;
  name: string;
  created_at: string;
  created_by: string;
  owning_unit: string;
  domains: ("fibo" | "niem" | "stix")[];
  datasets: { id: string; name: string }[];
  brief: { priority: string; requirements: Requirement[] };
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The body as sent (a write's JSON), "" for none. */
  body: string;
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface CasesConduitOptions {
  readers: Reader[];
  cases: Case[];
  list_answer?: Canned;
  case_answer?: Canned;
  brief_answer?: Canned;
  list_no_answer?: boolean;
  case_no_answer?: boolean;
  brief_no_answer?: boolean;
  /** The store's saved views (slice GR1d); copied, so a write changes the copy. */
  views?: View[];
  views_answer?: Canned;
  views_no_answer?: boolean;
  me_answer?: Canned;
  me_no_answer?: boolean;
  /** An answer for any write of a view that passes the gates (a save, a share, a delete), in place of the store's own. */
  write_answer?: Canned;
}

export interface CasesConduit {
  url: string;
  calls: Call[];
  /** The store's views as they are now (after any write). */
  views: View[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
/** The resolver's reason for a bearer it does not know: one of its own sentences (`packages/principal_auth`), standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
export const rightRefusal = (right: string): unknown => ({ detail: { error: "right_required", right } });

/** What the Conduit sends for a case read (`Investigation`, without its excluded field). */
export const investigationOf = (c: Case): Record<string, unknown> => ({
  id: c.id,
  name: c.name,
  created_at: c.created_at,
  created_by: c.created_by,
  owning_unit: c.owning_unit,
  domains: c.domains,
});

/** What the Conduit sends for one row of the list (`InvestigationListing`). */
export const listingOf = (c: Case, reader: Reader): Record<string, unknown> => ({
  id: c.id,
  name: c.name,
  level: reader.levels[c.id],
  created_at: c.created_at,
  created_by: c.created_by,
  domains: c.domains,
  tab_hidden: (reader.hidden ?? []).includes(c.id),
  // `datasets.of_case` reads no dataset for a reader holding no right (`reads_dataset_names`, ADR-099 Amendment 11): the same empty
  // list whatever the case reads.
  datasets: reader.rights.length > 0 ? c.datasets.map((d) => d.name) : [],
  dataset_ids: reader.rights.length > 0 ? c.datasets.map((d) => d.id) : [],
});

/** What the Conduit sends for a brief (`CaseBrief`) to this reader: attachments they may not read are left out entirely. */
export const briefOf = (c: Case, reader: Reader): Record<string, unknown> => ({
  priority: c.brief.priority,
  requirements: c.brief.requirements.map((r) => ({
    id: r.id,
    text: r.text,
    status: r.status,
    answered_at: r.answered_at,
    attachments: r.attachments
      .filter((a) => a.readers === undefined || a.readers.includes(reader.token))
      .map((a) => ({ kind: a.kind, id: a.id, title: a.title })),
  })),
});

const RANK: Record<Level, number> = { viewer: 1, editor: 2, author: 3 };

export const VIEW_NOT_FOUND = { error: "view_not_found" };
export const NOT_THE_CREATOR = { error: "not_the_views_creator", detail: "Only the person who saved this view can share or delete it." };
/** `FIRST_ITEM_READ` (`services/api/case_views.py`): how many of the chosen items `first_item` looks at. */
const FIRST_ITEM_READ = 50;

export const accountOf = (reader: Reader): string => reader.account ?? "acct-reader";
const sees = (item: { readers?: string[] }, reader: Reader): boolean => item.readers === undefined || item.readers.includes(reader.token);
/** ADR-144 decision 3: its creator always; anyone else once it is shared. */
const visibleTo = (v: View, reader: Reader): boolean => v.shared || v.created_by === accountOf(reader);

/** What the Conduit sends for a view to this reader (`CaseView`): the chosen items counted and the first named through the reader alone. */
export const caseViewOf = (v: View, reader: Reader): Record<string, unknown> => ({
  id: v.id,
  case_id: v.case_id,
  name: v.name,
  created_by: v.created_by,
  created_at: v.created_at,
  shared: v.shared,
  chosen: v.items === undefined ? null : v.items.filter((item) => sees(item, reader)).length,
  first_item: v.items === undefined ? null : (v.items.slice(0, FIRST_ITEM_READ).find((item) => sees(item, reader))?.label ?? null),
  // Copies, as a body on the wire is: a test that changes what it was sent changes nothing in the store.
  filter: v.filter ? { ...v.filter, entity_types: v.filter.entity_types === null ? null : [...v.filter.entity_types] } : null,
  window: v.window ? { ...v.window } : null,
  threshold: v.threshold ?? null,
  drawing: v.drawing ?? false,
  converted_from_case: v.converted_from_case ?? null,
  merged_load: v.merged_load ?? null,
});

/** What the Conduit sends for `GET /v1/me` (`MeResponse`). */
export const meOf = (reader: Reader): Record<string, unknown> => ({
  id: accountOf(reader),
  clearance: "OFFICIAL",
  org_unit: reader.unit,
  roles: ["analyst"],
  receivable_handling_codes: [],
});

/** FastAPI's 422 for a body its model refuses, with the model's own words. */
const invalid = (said: string): unknown => ({ detail: [{ type: "value_error", loc: ["body"], msg: "Value error, " + said, input: null }] });
const isTime = (value: unknown): boolean => typeof value === "string" && !Number.isNaN(new Date(value).getTime());

/** `CaseViewInput` and `ViewFilter` as pydantic reads them (`extra="forbid"`): the refusal's words, or `undefined` for a body it takes. */
function refusalOfInput(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return "Input should be a valid dictionary";
  const b = body as Record<string, unknown>;
  for (const key of Object.keys(b)) if (!["name", "node_ids", "filter", "layout", "window", "threshold"].includes(key)) return "Extra inputs are not permitted: " + key;
  // pydantic counts a string's length in code points.
  if (typeof b["name"] !== "string" || [...b["name"]].length < 1 || [...b["name"]].length > 200) return "name should have 1 to 200 characters";
  if ((b["node_ids"] === undefined || b["node_ids"] === null) === (b["filter"] === undefined || b["filter"] === null)) return "a view shows a chosen set of nodes or a filter, exactly one";
  const filter = b["filter"];
  if (filter === undefined || filter === null) return undefined;
  if (typeof filter !== "object" || Array.isArray(filter)) return "Input should be a valid dictionary";
  const f = filter as Record<string, unknown>;
  for (const key of Object.keys(f)) if (!["entity_types", "valid_from", "valid_to"].includes(key)) return "Extra inputs are not permitted: " + key;
  const given = (key: string): boolean => f[key] !== undefined && f[key] !== null;
  if (!given("entity_types") && !given("valid_from") && !given("valid_to")) return "choose entity types, a date window, or both";
  for (const key of ["valid_from", "valid_to"]) if (given(key) && !isTime(f[key])) return "Input should be a valid datetime";
  if (given("valid_from") && given("valid_to") && new Date(f["valid_from"] as string) > new Date(f["valid_to"] as string)) return "the window ends before it starts";
  return undefined;
}

export async function casesConduit(options: CasesConduitOptions): Promise<CasesConduit> {
  const calls: Call[] = [];
  const views: View[] = (options.views ?? []).map((v) => ({ ...v }));
  let made = 0;
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      calls.push({ method: req.method ?? "", url, headers: req.headers, body });
      answer(req, res, url, body);
    });
  });
  const answer = (req: IncomingMessage, res: ServerResponse, url: string, raw: string): void => {
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      if (typeof body === "string") {
        res.setHeader("Content-Type", "text/plain");
        res.end(body);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    const canned = (c: Canned | undefined, cut: boolean | undefined, otherwise: () => void): void => {
      if (cut === true) return void req.socket.destroy();
      if (c) return send(c.status, c.body);
      otherwise();
    };
    const path = url.split("?")[0] ?? "";
    const method = req.method ?? "";
    const bearerOf = (): Reader | undefined => {
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) return void send(401, { detail: "Not authenticated" });
      const known = options.readers.find((r) => r.token === token);
      if (!known) return void send(401, { detail: UNKNOWN_BEARER });
      return known;
    };
    // `GET /v1/me`: the reader's own principal.
    if (path === "/v1/me") {
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      return canned(options.me_answer, options.me_no_answer, () => send(200, meOf(reader)));
    }
    // The saved views' routes (slice GR1d), in the real routes' order: router, bearer, right, the case's gate, the body, the view.
    const viewsRoute = /^\/v1\/investigations\/([^/]+)\/views(?:\/([^/]+)(\/share)?)?$/.exec(path);
    if (viewsRoute) {
      const caseId = decodeURIComponent(viewsRoute[1] as string);
      const viewId = viewsRoute[2] === undefined ? undefined : decodeURIComponent(viewsRoute[2]);
      const route = viewId === undefined ? "views" : viewsRoute[3] === undefined ? "view" : "share";
      const allowed: Record<string, string[]> = { views: ["GET", "POST"], view: ["GET", "DELETE"], share: ["POST"] };
      if (!(allowed[route] as string[]).includes(method)) return send(405, { detail: "Method Not Allowed" });
      const reader = bearerOf();
      if (reader === undefined) return;
      const writes = method !== "GET";
      if (writes && !reader.rights.includes("investigate")) return send(403, rightRefusal("investigate"));
      const found = options.cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || reader.levels[found.id] === undefined) return send(404, NOT_FOUND_CASE);
      if (route === "views" && method === "GET") {
        return canned(options.views_answer, options.views_no_answer, () =>
          send(
            200,
            views
              .filter((v) => v.case_id === caseId && visibleTo(v, reader) && v.drawing !== true)
              .sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1))
              .map((v) => caseViewOf(v, reader)),
          ),
        );
      }
      if (route === "views") {
        let given: unknown;
        try {
          given = JSON.parse(raw);
        } catch {
          return send(422, { detail: [{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {} }] });
        }
        const refusal = refusalOfInput(given);
        if (refusal !== undefined) return send(422, invalid(refusal));
        if (options.write_answer) return send(options.write_answer.status, options.write_answer.body);
        const g = given as { name: string; filter?: { entity_types?: string[] | null; valid_from?: string | null; valid_to?: string | null } | null };
        made += 1;
        const view: View = {
          id: "v-made-" + String(made),
          case_id: caseId,
          name: g.name,
          created_by: accountOf(reader),
          created_at: new Date(Date.UTC(2026, 10, 26, 12, made)).toISOString().replace(".000Z", "Z"),
          shared: false,
          ...(g.filter ? { filter: { entity_types: g.filter.entity_types ?? null, valid_from: g.filter.valid_from ?? null, valid_to: g.filter.valid_to ?? null } } : { items: [] }),
        };
        views.push(view);
        return send(201, caseViewOf(view, reader));
      }
      // One view: absent, someone else's private one and another case's alike (the store's `get`: `ViewNotFound`). The lookup has no
      // drawing filter (`case_views.py`'s `get` and `_fetch`), so a board of the reader's is shared or deleted here like any view.
      if (route === "view" && method === "GET") return send(500, { detail: "the fixture Conduit does not model opening a view" });
      const view = views.find((v) => v.id === viewId && v.case_id === caseId && visibleTo(v, reader));
      if (!view) return send(404, VIEW_NOT_FOUND);
      if (view.created_by !== accountOf(reader)) return send(403, NOT_THE_CREATOR);
      if (options.write_answer) return send(options.write_answer.status, options.write_answer.body);
      if (route === "share") {
        view.shared = true;
        return send(200, caseViewOf(view, reader));
      }
      views.splice(views.indexOf(view), 1);
      res.statusCode = 204;
      return void res.end();
    }
    // The router answers first, as FastAPI's does.
    if (/^\/v1\/investigations\/[^/]+\/.+$/.test(path) && !/^\/v1\/investigations\/[^/]+\/brief$/.test(path)) {
      return send(500, { detail: "the fixture Conduit does not model this route of a case" });
    }
    const match = /^\/v1\/investigations(?:\/([^/]+)(\/brief)?)?$/.exec(path);
    if (!match) return send(404, { detail: "Not Found" });
    const id = match[1] === undefined ? undefined : decodeURIComponent(match[1]);
    const route = id === undefined ? "list" : match[2] === undefined ? "case" : "brief";
    const methods: Record<string, string[]> = { list: ["GET", "POST"], case: ["GET", "PATCH", "DELETE"], brief: ["GET"] };
    if (!(methods[route] as string[]).includes(method)) return send(405, { detail: "Method Not Allowed" });
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (!reader) return send(401, { detail: UNKNOWN_BEARER });
    // A route-level right, before the case's gate.
    const right = route === "brief" ? "investigate" : route === "list" && method === "POST" ? "create_case" : method === "PATCH" ? "share_case" : method === "DELETE" ? "remove_case" : undefined;
    if (right !== undefined && !reader.rights.includes(right)) return send(403, rightRefusal(right));
    if (route === "list") {
      if (method === "POST") return send(500, { detail: "the fixture Conduit does not model a successful write" });
      return canned(options.list_answer, options.list_no_answer, () =>
        send(200, options.cases.filter((c) => c.owning_unit === reader.unit && reader.levels[c.id] !== undefined).map((c) => listingOf(c, reader))),
      );
    }
    // The case's gate: no such case, another unit, no level: one 404.
    const found = options.cases.find((c) => c.id === id);
    const level = found ? reader.levels[found.id] : undefined;
    if (!found || found.owning_unit !== reader.unit || level === undefined) return send(404, NOT_FOUND_CASE);
    const needed: Level = method === "GET" ? "viewer" : "author";
    if (RANK[level] < RANK[needed]) return send(403, { detail: `this needs the ${needed} level on the case` });
    if (method !== "GET") return send(500, { detail: "the fixture Conduit does not model a successful write" });
    if (route === "case") return canned(options.case_answer, options.case_no_answer, () => send(200, investigationOf(found)));
    return canned(options.brief_answer, options.brief_no_answer, () => send(200, briefOf(found, reader)));
  };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    views,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
