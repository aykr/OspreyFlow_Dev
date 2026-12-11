/**
 * The case map's "the graph now" reads (0.7.5 batch 7; the owner's ruling R68), answered beside the live graph's fixture
 * (`liveGraphServer.ts`'s `answer`) for the walks from the graph to its map and back: the case's working set as the reader may see it
 * (`GET /v1/investigations/{id}/working-set/members`, a `Subgraph` of whole `Node` and `Edge` bodies, sorted by id), the ontology and the
 * map's providers (none: no basemap, the tables whole), and the trail's counts (`POST /v1/analytics/sightings`, one read a subject with no
 * window: R231, `03f56b870`; the page lists the trail's subjects each counted, so a world that answers nothing there is the case's 404 and
 * the whole map is the page of a case not found). The routes' refusals are modelled (rule 15): a bearer they do not know is a 401, another
 * case is the case's 404; a subject the reader cannot see is answered as one with no sightings. Synthetic throughout (rule 9).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { CASE } from "./liveGraphServer.js";

const at = "2026-01-01T00:00:00Z";
const handling = { classification: "OFFICIAL", handling_code: "P", action_code: null, sanitisation_code: null, originator: "u", owning_unit: "u", review_date: null, legal_basis: null };
const provenance = { state: "asserted", sources: [], sources_withheld: false, extracted_by: null, extraction_confidence: null, first_seen: at, last_confirmed: null, confirmed_by: null };
const audit = { created_at: at, created_by: "loader", revision: 1, superseded_by: null, load_id: null, recipe_id: null, recipe_version: null, reverted: false, withdrawn_by_load: null };
const resolution = { cluster_id: null, cluster_score: null, resolution_run: null, manually_linked: [], manually_split: [] };
const type = (name: string, pole: string, channel: string): Record<string, unknown> => ({ name, pole_class: pole, channel, shape: "circle", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null });
const ONTOLOGY = {
  version: 1,
  entity_types: [type("Person", "person", "indigo"), type("Vessel", "object", "jade"), type("Location", "location", "ochre"), type("Vehicle", "object", "jade")],
  edge_types: [],
  storage_aliases: {},
  overlay_revision: 0,
};

/** One sighting each, as the analytics route words it (`occurred_at`, `lat`, `lon`): the world's items are all seen once, at one place. */
const SEEN = { occurred_at: "2026-03-08T07:31:00Z", lat: 51.4543, lon: -0.9781 };

export type ItemRow = [id: string, type: string, properties: Record<string, unknown>];
export type LinkRow = [id: string, source: string, target: string];

/** The members route's body for these items and links. */
export function membersOf(items: readonly ItemRow[], links: readonly LinkRow[]): { nodes: unknown[]; edges: unknown[] } {
  const byId = <T extends [string, ...unknown[]]>(a: T, b: T): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return {
    nodes: [...items].sort(byId).map(([id, t, properties]) => ({ id, type: t, properties, provenance, handling, resolution, audit, datasets: ["ds-harbour"] })),
    edges: [...links].sort(byId).map(([id, source, target]) => ({ id, type: "KNOWS", source, target, properties: {}, interval: null, occurrences: 1, weight: 1, basis: null, provenance, handling, audit, datasets: ["ds-harbour"] })),
  };
}

/** `withLive`'s `answer` for the map's reads of these items and links. */
export function mapAnswersFor(items: readonly ItemRow[], links: readonly LinkRow[]): (req: IncomingMessage, res: ServerResponse, tokens: readonly string[]) => boolean {
  const members = membersOf(items, links);
  return (req, res, tokens) => {
    const path = (req.url ?? "").split("?")[0] ?? "";
    const send = (status: number, body: unknown): true => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
      return true;
    };
    const known = tokens.includes(String(req.headers["authorization"] ?? "").replace(/^Bearer /, ""));
    const asked = /^\/v1\/investigations\/([^/]+)\/working-set\/members$/.exec(path);
    if (req.method === "GET" && asked) {
      if (!known) return send(401, { detail: "Not authenticated" });
      if (asked[1] !== CASE) return send(404, { detail: { error: "investigation_not_found" } });
      return send(200, members);
    }
    if (req.method === "POST" && path === "/v1/analytics/sightings") {
      if (!known) return send(401, { detail: "Not authenticated" });
      let raw = "";
      req.on("data", (chunk: Buffer) => (raw += chunk.toString("utf8")));
      req.on("end", () => {
        const filter = (JSON.parse(raw || "{}") as { filter?: { investigation_scope?: string; node_ids?: string[] } }).filter ?? {};
        if (filter.investigation_scope !== CASE) return void send(404, { detail: { error: "investigation_not_found" } });
        const seen = (filter.node_ids ?? []).filter((id) => items.some(([item]) => item === id));
        send(200, seen.length > 0 ? [SEEN] : []);
      });
      return true;
    }
    if (req.method === "GET" && path === "/v1/ontology") return known ? send(200, ONTOLOGY) : send(401, { detail: "Not authenticated" });
    if (req.method === "GET" && path === "/v1/map/providers") return known ? send(200, { providers: [] }) : send(401, { detail: "Not authenticated" });
    return false;
  };
}
