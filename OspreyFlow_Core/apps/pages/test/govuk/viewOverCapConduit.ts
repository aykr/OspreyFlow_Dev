/**
 * A fixture Conduit for *Save a smaller view* (slice GG2f3): a real HTTP server on a free port that RECORDS every call (its method, path,
 * bearer and body) and REFUSES what the real routes refuse (rule 15). Synthetic throughout (rule 9). The routes, in the real order:
 *  - `GET /v1/ontology`: any known bearer; the deployment's entity types (never the case's contents);
 *  - `GET /v1/investigations/{id}/views/{view}`: the case's gate (another unit, no level, none at all: one 404), the view (another
 *    person's private view, another case's: 404), then the cap: more items the reader may see than `cap` is the typed 409;
 *  - `POST …/views`: the route-level right `investigate` first (403 `right_required`), the case's gate, then the body as
 *    `CaseViewInput` refuses it (`casesConduit.ts`'s `refusalOfInput`: an unknown key such as the workspace client's `entityTypes`, an
 *    empty filter, a reversed window are 422), and 201 with the new view;
 *  - `DELETE …/views/{view}`: the right, the gate, the view, then its creator alone (403 `not_the_views_creator`), and 204.
 * A filtered view holds the case's items of its types, those the reader may see (`hiddenFrom` names a reader the adapter's filter keeps an
 * item from); a window on its own keeps every item.
 */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { NOT_THE_CREATOR, refusalOfInput } from "./casesConduit.js";

export interface OverCapReader {
  token: string;
  id: string;
  unit: string;
  rights: string[];
  cases: string[];
}

export interface OverCapItem {
  id: string;
  type: string;
  name: string;
  /** Readers (by id) the adapter keeps this item from. */
  hiddenFrom?: string[];
}

export interface OverCapView {
  id: string;
  case_id: string;
  name: string;
  created_by: string;
  shared: boolean;
  /** The chosen items; or, for a filtered view, its filter. */
  items?: string[];
  filter?: { entity_types: string[] | null; valid_from: string | null; valid_to: string | null };
}

export interface Recorded {
  method: string;
  path: string;
  bearer: string;
  body: unknown;
}

export interface OverCapOptions {
  readers: OverCapReader[];
  cases: { id: string; owning_unit: string }[];
  views: OverCapView[];
  items: OverCapItem[];
  entityTypes: string[];
  cap: number;
  /** The delete fails (500), as when the store cannot remove it. */
  deleteFails?: boolean;
  ontologyFails?: boolean;
}

export interface OverCapConduit {
  url: string;
  calls: Recorded[];
  views: OverCapView[];
  stop(): Promise<void>;
}

export const NOT_FOUND_CASE = { error: "investigation_not_found" };
export const NOT_FOUND_VIEW = { error: "view_not_found" };
const AT = "2026-11-02T08:00:00Z";

const nodeOf = (item: OverCapItem) => ({
  id: item.id,
  type: item.type,
  properties: { name: item.name },
  provenance: { state: "asserted", sources: [], first_seen: AT },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: AT, created_by: "loader" },
});

export async function overCapConduit(options: OverCapOptions): Promise<OverCapConduit> {
  const calls: Recorded[] = [];
  const views = options.views.map((v) => ({ ...v }));
  let made = 0;
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const sent = Buffer.concat(chunks).toString("utf8");
      const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "");
      const method = req.method ?? "";
      const header = String(req.headers["authorization"] ?? "");
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      let body: unknown = null;
      try {
        body = sent === "" ? null : JSON.parse(sent);
      } catch {
        body = sent;
      }
      calls.push({ method, path, bearer: token, body });
      const send = (status: number, answer?: unknown): void => {
        res.statusCode = status;
        if (answer === undefined) return void res.end();
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(answer));
      };
      const reader = options.readers.find((r) => r.token === token);
      if (path === "/v1/ontology") {
        if (method !== "GET") return send(405, { detail: "Method Not Allowed" });
        if (!reader) return send(401, { detail: "Not authenticated" });
        if (options.ontologyFails) return send(500, { detail: "Internal Server Error" });
        return send(200, { version: 1, entity_types: options.entityTypes.map((name) => ({ name, pole_class: "object", identifiers: [], properties: [] })), edge_types: [] });
      }
      const route = /^\/v1\/investigations\/([^/]+)\/views(?:\/([^/]+))?$/.exec(path);
      if (!route) return send(404, { detail: "Not Found" });
      const [, caseId, viewId] = route as unknown as [string, string, string | undefined];
      const allowed = viewId === undefined ? ["POST"] : ["GET", "DELETE"];
      if (!allowed.includes(method)) return send(405, { detail: "Method Not Allowed" });
      if (!reader) return send(401, { detail: "Not authenticated" });
      if (method !== "GET" && !reader.rights.includes("investigate")) return send(403, { detail: { error: "right_required", right: "investigate" } });
      const found = options.cases.find((c) => c.id === caseId);
      if (!found || found.owning_unit !== reader.unit || !reader.cases.includes(caseId)) return send(404, NOT_FOUND_CASE);
      if (viewId === undefined) {
        const refusal = refusalOfInput(body);
        if (refusal !== undefined) return send(422, { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, " + refusal, input: null }] });
        const given = body as { name: string; filter?: OverCapView["filter"] };
        made += 1;
        const view: OverCapView = {
          id: `v-smaller-${made}`,
          case_id: caseId,
          name: given.name,
          created_by: reader.id,
          shared: false,
          filter: { entity_types: given.filter?.entity_types ?? null, valid_from: given.filter?.valid_from ?? null, valid_to: given.filter?.valid_to ?? null },
        };
        views.push(view);
        return send(201, { id: view.id, case_id: caseId, name: view.name, created_by: reader.id, created_at: AT, shared: false, chosen: 0, filter: view.filter });
      }
      const view = views.find((v) => v.id === viewId && v.case_id === caseId && (v.shared || v.created_by === reader.id));
      if (!view) return send(404, NOT_FOUND_VIEW);
      if (method === "DELETE") {
        if (view.created_by !== reader.id) return send(403, NOT_THE_CREATOR);
        if (options.deleteFails) return send(500, { detail: "Internal Server Error" });
        views.splice(views.indexOf(view), 1);
        return send(204);
      }
      const visible = options.items.filter((item) => !(item.hiddenFrom ?? []).includes(reader.id));
      const held = view.filter
        ? visible.filter((item) => view.filter?.entity_types === null || (view.filter?.entity_types ?? []).includes(item.type))
        : visible.filter((item) => (view.items ?? []).includes(item.id));
      if (held.length > options.cap) {
        return send(409, { error: "limit_exceeded", cap_kind: "nodes", cap: options.cap, would_be: held.length, options: ["save_as_view", "filter", "promote_to_batch"] });
      }
      return send(200, {
        view: { id: view.id, case_id: caseId, name: view.name, created_by: view.created_by, created_at: AT, shared: view.shared, chosen: held.length, first_item: null, filter: view.filter ?? null, window: null, threshold: null, drawing: false, converted_from_case: null, merged_load: null },
        nodes: held.map(nodeOf),
        edges: [],
        layout: {},
        missing: 0,
        annotations: [],
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    views,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
