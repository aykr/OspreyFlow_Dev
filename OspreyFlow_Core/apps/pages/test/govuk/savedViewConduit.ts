/**
 * A fixture Conduit for the saved view page (slice GG2b): a real HTTP server on a free port that RECORDS every call and REFUSES what the real
 * route refuses (rule 15: a fixture that only grants proves the page agrees with our hopes). Synthetic throughout (rule 9).
 *
 * It models one route, `open_case_view` (`GET /v1/investigations/{id}/views/{view_id}`, `services/api/app.py`), in the real route's order:
 *  - the router first, on the DECODED path, as the real server's router sees it (an encoded slash is a slash): `.../views/{view_id}` answers
 *    GET and DELETE (a delete is NOT modelled: 500, recorded), any other method 405 `{"detail": "Method Not Allowed"}`; every other path
 *    under a case (`/boards`, `/brief`, `/views/{id}/share` and the rest) is NOT modelled: 500, recorded, never a 404 the real router would
 *    not give; a path outside `/v1/investigations/...` is 404 `{"detail": "Not Found"}`;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401 with the resolver's reason;
 *  - no right is asked (the route names none: the route-rights table's `"open_case_view": None`), only the case's gate
 *    (`InvestigationViewerDep`): a case that does not exist, one of another unit and one the reader holds no level on are the same 404
 *    `{"error": "investigation_not_found"}`;
 *  - then the view (`views.get`: `ViewNotFound`): another person's view not shared, another case's view and none at all are the same 404
 *    `{"error": "view_not_found"}`;
 *  - then the cap (`open_view` with `cap_breach`): more items the READER may see than `cap`, or more links than `capEdges`, is the typed 409
 *    `LimitExceeded`, with the reader's own figure, never a part of the view.
 * What it sends (`CaseViewOpened`): the view as `CaseView` (`chosen` counted through the reader), the items **the reader may see by their
 * marking** (the adapter's filter, modelled by the reader's clearance) in the view's own order, the links among them the reader may see, the
 * saved places of those items alone, `missing` as given (0 unless a test sets it: the schema allows any count) and no annotations.
 * A test can replace the answer (`answer`) or cut the connection (`no_answer`).
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import type { AddressInfo } from "node:net";

export const MARKINGS = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] as const;
export type Marking = (typeof MARKINGS)[number];

export interface Reader {
  token: string;
  id: string;
  unit: string;
  /** The cases the reader holds a level on (any level: the route stands behind the Viewer level). */
  cases: string[];
  clearance: Marking;
  /** GG3d3: the reader's rights (`GET /v1/me/rights`), sorted as the route sends them; none unless a case gives them. */
  rights?: string[];
}

export interface Case {
  id: string;
  owning_unit: string;
}

export interface Item {
  id: string;
  type: string;
  properties: Record<string, unknown>;
  marking: Marking;
}

export interface Link {
  id: string;
  type: string;
  source: string;
  target: string;
  marking: Marking;
}

export interface View {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  created_at: string;
  shared: boolean;
  /** The chosen items, in the order chosen. */
  items: string[];
  /** Each chosen item's saved place. */
  layout: Record<string, { x: number; y: number }>;
  /** What the route sends as `missing` (a count the schema allows; 0 when not given). */
  missing?: number;
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The body as sent (GG3i: the first-seen read's filter). */
  body?: string;
}

export interface Canned {
  status: number;
  body: unknown;
}

export interface SavedViewConduitOptions {
  readers: Reader[];
  cases: Case[];
  views: View[];
  items: Item[];
  links: Link[];
  cap?: number;
  capEdges?: number;
  answer?: Canned;
  no_answer?: boolean;
  /** GG3i: when each item was first seen (by item id), as the adapter answers it for a reader who may see the item. */
  firstSeen?: Record<string, string>;
  /** GG3d3: the rights route's answer in place of the reader's own (a failure). */
  rightsAnswer?: Canned;
  /** GG3i: the first-seen route's answer in place of the store's own (a refusal or a failure). */
  firstSeenAnswer?: Canned;
}

export interface SavedViewConduit {
  url: string;
  calls: Call[];
  options: SavedViewConduitOptions;
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const NOT_FOUND_VIEW = { error: "view_not_found" };
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
const AT = "2026-11-02T08:00:00Z";

const clears = (reader: Reader, marking: Marking): boolean => MARKINGS.indexOf(marking) <= MARKINGS.indexOf(reader.clearance);

const handlingOf = (marking: Marking, unit: string): Record<string, unknown> => ({
  classification: marking,
  handling_code: "H1",
  action_code: null,
  sanitisation_code: null,
  originator: unit,
  owning_unit: unit,
  review_date: null,
  legal_basis: null,
});

const provenance = {
  state: "asserted",
  sources: [{ document_id: "doc-ledger", locator: "row 4", excerpt_hash: "" }],
  sources_withheld: false,
  extracted_by: null,
  extraction_confidence: null,
  first_seen: AT,
  last_confirmed: null,
  confirmed_by: null,
};
const audit = { created_at: AT, created_by: "loader", revision: 1, superseded_by: null, load_id: null, recipe_id: null, recipe_version: null, reverted: false, withdrawn_by_load: null };

/** What the Conduit sends for a node (`Node`). */
export const nodeOf = (item: Item, unit: string): Record<string, unknown> => ({
  id: item.id,
  type: item.type,
  properties: { ...item.properties },
  provenance: { ...provenance },
  handling: handlingOf(item.marking, unit),
  resolution: { cluster_id: null, cluster_score: null, resolution_run: null, manually_linked: [], manually_split: [] },
  audit: { ...audit },
  datasets: ["ds-ledger"],
});

/** What the Conduit sends for an edge (`Edge`, without its excluded field). */
export const edgeOf = (link: Link, unit: string): Record<string, unknown> => ({
  id: link.id,
  type: link.type,
  source: link.source,
  target: link.target,
  properties: {},
  interval: null,
  occurrences: 1,
  weight: 0,
  basis: null,
  provenance: { ...provenance },
  handling: handlingOf(link.marking, unit),
  audit: { ...audit },
  datasets: ["ds-ledger"],
});

/** What the route sends for one reader (`CaseViewOpened`), past every gate. */
export function openedOf(view: View, reader: Reader, options: SavedViewConduitOptions): Record<string, unknown> {
  const byId = new Map(options.items.map((item) => [item.id, item]));
  const seen = view.items.map((id) => byId.get(id)).filter((item): item is Item => item !== undefined && clears(reader, item.marking));
  const ids = new Set(seen.map((item) => item.id));
  const links = options.links.filter((link) => ids.has(link.source) && ids.has(link.target) && clears(reader, link.marking));
  return {
    view: {
      id: view.id,
      case_id: view.case_id,
      name: view.name,
      created_by: view.created_by,
      created_at: view.created_at,
      shared: view.shared,
      chosen: seen.length,
      first_item: null,
      filter: null,
      window: null,
      threshold: null,
      drawing: false,
      converted_from_case: null,
      merged_load: null,
    },
    nodes: seen.map((item) => nodeOf(item, reader.unit)),
    edges: links.map((link) => edgeOf(link, reader.unit)),
    layout: Object.fromEntries(seen.filter((item) => view.layout[item.id] !== undefined).map((item) => [item.id, { ...view.layout[item.id] }])),
    missing: view.missing ?? 0,
    annotations: [],
  };
}

export async function savedViewConduit(options: SavedViewConduitOptions): Promise<SavedViewConduit> {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const call: Call = { method: req.method ?? "", url, headers: req.headers };
    calls.push(call);
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    const send = (status: number, body: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    req.on("end", () => {
      const path = decodeURIComponent(url.split("?")[0] ?? "");
      const method = req.method ?? "";
      const sent = Buffer.concat(chunks).toString("utf8");
      if (sent !== "") call.body = sent;
      // GG3i: `POST /v1/analytics/first-seen`, in the route's order: the bearer, the body (a filter with a case), the case's gate
      // (`_case_event_filter`), then the reader's own answer: the items named in `node_ids` that the reader may see, and when.
      // GG3d3: `GET /v1/me/rights`, the bearer first, then the reader's own rights (whether to offer each item's risk link).
      if (path === "/v1/me/rights") {
        if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
        const header = req.headers["authorization"];
        const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
        const reader = options.readers.find((r) => r.token === token);
        if (!reader) return send(401, { detail: "Not authenticated" });
        if (options.rightsAnswer) return send(options.rightsAnswer.status, options.rightsAnswer.body);
        return send(200, { rights: [...(reader.rights ?? [])].sort() });
      }
      if (path === "/v1/analytics/first-seen") {
        if (method !== "POST") return send(405, { detail: "Method Not Allowed" });
        const header = req.headers["authorization"];
        const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
        const reader = options.readers.find((r) => r.token === token);
        if (!reader) return send(401, { detail: "Not authenticated" });
        if (options.firstSeenAnswer) return send(options.firstSeenAnswer.status, options.firstSeenAnswer.body);
        let given: { filter?: { investigation_scope?: unknown; node_ids?: unknown } };
        try {
          given = JSON.parse(sent) as typeof given;
        } catch {
          return send(422, { detail: [{ type: "json_invalid" }] });
        }
        const caseId = given.filter?.investigation_scope;
        if (typeof caseId !== "string") return send(422, { detail: [{ msg: "Field required", loc: ["body", "filter", "investigation_scope"] }] });
        const found = options.cases.find((c) => c.id === caseId);
        if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(caseId)) return send(404, NOT_FOUND_CASE);
        const asked = Array.isArray(given.filter?.node_ids) ? (given.filter?.node_ids as string[]) : [];
        const byId = new Map(options.items.map((item) => [item.id, item]));
        const nodes = Object.fromEntries(
          asked.flatMap((id) => {
            const item = byId.get(id);
            const at = options.firstSeen?.[id];
            return item && at && clears(reader, item.marking) ? [[id, at]] : [];
          }),
        );
        return send(200, { nodes, edges: {} });
      }
      const route = /^\/v1\/investigations\/([^/]+)\/views\/([^/]+)$/.exec(path);
      if (!route) {
        if (/^\/v1\/investigations\/[^/]+(\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route of a case" });
        return send(404, { detail: "Not Found" });
      }
      if (method === "DELETE") return send(500, { detail: "the fixture Conduit does not model deleting a view" });
      if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
      const header = req.headers["authorization"];
      const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
      if (token === undefined) return send(401, { detail: "Not authenticated" });
      const reader = options.readers.find((r) => r.token === token);
      if (!reader) return send(401, { detail: UNKNOWN_BEARER });
      const [, caseId, viewId] = route as unknown as [string, string, string];
      const found = options.cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(caseId)) return send(404, NOT_FOUND_CASE);
      const view = options.views.find((v) => v.id === viewId && v.case_id === caseId && (v.shared || v.created_by === reader.id));
      if (!view) return send(404, NOT_FOUND_VIEW);
      if (options.no_answer === true) return void req.socket.destroy();
      if (options.answer) return send(options.answer.status, options.answer.body);
      const opened = openedOf(view, reader, options);
      const nodes = (opened["nodes"] as unknown[]).length;
      const edges = (opened["edges"] as unknown[]).length;
      if (options.cap !== undefined && nodes > options.cap) {
        return send(409, { error: "limit_exceeded", cap_kind: "nodes", cap: options.cap, would_be: nodes, options: ["save_as_view", "filter", "promote_to_batch"] });
      }
      if (options.capEdges !== undefined && edges > options.capEdges) {
        return send(409, { error: "limit_exceeded", cap_kind: "edges", cap: options.capEdges, would_be: edges, options: ["save_as_view", "filter", "promote_to_batch"] });
      }
      send(200, opened);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    options,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
