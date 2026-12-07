/**
 * A fixture Conduit for a case's assessment page (slice AE1; scenario AS): a real HTTP server on a free port that RECORDS every call and
 * REFUSES what the real routes refuse (rule 15). Synthetic throughout (rule 9): suppliers, orders and deliveries.
 *
 * **It decides what each reader is sent as the real routes decide it**, over its own small world, read from `services/api/app.py` and
 * `services/api/assessments.py`:
 *  - a judgement is hidden IN FULL from a reader who may not see one of its `supporting` items (ADR-046, `judgement_visible_to`); an item
 *    the system superseded still counts when its successor is one the reader may see, and is then named in `resolved_citations`
 *    (`citation_display_map`); an unreadable `contradicting` item never hides it, but flags it for review at read time, once and for
 *    every later reader (`_flag_unreadable_contradicting_lazily`, a write the real read makes);
 *  - a gap's `linked_entities` keep only the items the reader may see, with no count and no placeholder (`list_visible_gaps`); an
 *    assumption's `linked_judgements` keep only the judgements the reader is shown (`list_visible_assumptions`);
 *  - the names of who recorded a judgement and who raised a gap are sent, as the routes resolve them (ADR-106), so that a page drawing
 *    them shows;
 *  - the case's graph now (`GET …/working-set/members`, C-0413: the evidence's and the export's source since FC1) is the reader's own
 *    projection, sorted by id, or past the cap the typed 409 `limit_exceeded` with the three options; it needs `investigate` (R103);
 *  - a view's list holds the reader's own views and those shared with the case (`visible_in`); one view opened is its chosen nodes and
 *    the links among them that the reader may see by their marking (`open_view`), each as the real `Node` and `Edge` are sent, or, for a
 *    view marked `tooLarge`, the working-set cap's typed 409 `limit_exceeded` with the three options (`LimitExceeded`).
 *
 * What it refuses, in the real routes' order:
 *  - the router first, on the DECODED path, as the real server's router sees it: it models `GET /v1/me/rights`, `GET /v1/yardstick`, `GET`
 *    and `POST` of `/v1/investigations/{id}/judgements`, `…/gaps` and `…/assumptions`, `GET …/views` and `GET …/views/{view}`. Another
 *    method on one of these is 405; any other path under `/v1/investigations` is NOT modelled (500, recorded, never a 404 the real
 *    router would not give); any other path is 404 `{"detail": "Not Found"}`;
 *  - then who the bearer is: none is 401 `{"detail": "Not authenticated"}`; one it does not know is 401 with the resolver's own reason;
 *  - then the route's right: the three lists need `investigate`, the three saves `record_assessment` (`require_right`, before the case's
 *    gate): 403 `{"detail": {"error": "right_required", "right": …}}`; the views need no right, only a level;
 *  - then the case's gate: no such case, another unit and no level are one 404 `{"error": "investigation_not_found"}`; a save needs
 *    Editor, so a Viewer's save is the gate's 403 (`InsufficientAccessError`, its words as the real handler passes them);
 *  - then the body as FastAPI reads it (`SaveJudgementRequest`, `SaveGapRequest`, `SaveAssumptionRequest`): a field missing or of
 *    another type is 422 with FastAPI's `detail` list; a gap's status outside its four values likewise;
 *  - then the save's own checks: a judgement with no supporting item is 422 `no_supporting_reference`; a supporting item the saver may
 *    not see (or none such) is 422 `unverifiable_citation` naming it; a gap's linked entity the saver may not see, and an assumption's
 *    linked judgement the saver is not shown, are 422 `unverifiable_link` naming only what was sent;
 *  - a view the reader may not see (another's private view, one of another case, none) is 404 `{"error": "view_not_found"}`.
 * A save that passes is kept in the fixture's world (so the next read shows it) and answered 201 with the saved model, as the route
 * answers. A test can make any route fail (`fail`), and give the yardstick another order (`yardstick`).
 *
 * **The export (slice AE2)**, as `submit_export_route` and `services/api/export.py` decide it: `POST …/export` needs `export` (403
 * `right_required`), then the case's Editor gate (404, or the gate's 403 for a Viewer), then FastAPI's body check (`ExportRequest`:
 * `artefact_kind` one of three, `items` each `{id, kind, handling, label}`, `resolution_threshold` a number), then the override's own
 * right (`refuse_override_without_the_right`: a justification or an originator reference sent without `export_override` is 403
 * `right_required` naming it), then an export with no items is the route's 500 (`submit_export`'s `ValueError`), then the gate: a node
 * is judged by its own handling **read afresh** (one the reader may no longer see, `gateHides`, is `access_denied`; a superseded one by
 * its successor), a link by the handling **as submitted** (above the reader's clearance: `access_denied`); a `consult` item (by its
 * handling code `H3`, the scheme's originator-consult code here) is `consult_originator`; each of `judgement_ids` the exporter may not
 * see is `citation_unverifiable` (an id of none is 404 `judgement_not_found`). Any access-denied or unverifiable item is 422
 * `export_blocked` naming every blocked item; consult items alone, without both override fields, are 422 `override_required`. Only
 * then is one ledger entry written (`ledger`, counted) and the `ExportResult` answered: the `mark` with the exporter's own highest
 * classification, and the `manifest` from **the reader's working set** (whether the case holds anything they may not see), never from
 * the selection (the owner's E-2). `GET …/resolution/threshold` (`investigate`, any level) and `GET /v1/investigations` (the reader's
 * cases, for the report's title) are modelled for it.
 */
import { createServer } from "node:http";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { MARKINGS, edgeOf, nodeOf } from "./boardsConduit.js";
import type { Item, Link, Marking } from "./boardsConduit.js";

export interface Reader {
  /** The principal's id: a judgement's `author`, a gap's `raised_by`, a view's `created_by`. */
  id: string;
  unit: string;
  clearance: Marking;
  rights: string[];
  /** The reader's level on the world's case; `null` for none. */
  level: "viewer" | "editor" | null;
  /** The display name the routes resolve for this principal (ADR-106). */
  name: string;
}

/** An item of the world: a node, perhaps superseded by another (its successor), as `supersede_node` leaves it. */
export interface WorldNode extends Item {
  superseded_by?: string;
}

export interface StoredJudgement {
  id: string;
  statement: string;
  probability_band: string;
  supporting: string[];
  contradicting: string[];
  author: string;
  created_at: string;
  flagged_for_review: boolean;
  flag_reason: string | null;
}

export interface StoredGap {
  id: string;
  question: string;
  raised_by: string;
  linked_entities: string[];
  status: "open" | "tasked" | "answered" | "closed";
  created_at: string;
}

export interface StoredAssumption {
  id: string;
  statement: string;
  if_false_impact: string;
  linked_judgements: string[];
  created_at: string;
}

export interface WorldView {
  id: string;
  name: string;
  created_by: string;
  shared: boolean;
  case_id: string;
  nodes: string[];
  links: string[];
  /** Opened, the working-set cap's refusal (its nodes past the cap of 2). */
  tooLarge?: boolean;
}

export interface Yardstick {
  name: string;
  bands: { label: string; lower: number; upper: number }[];
}

export interface World {
  case_id: string;
  unit: string;
  readers: Record<string, Reader>;
  nodes: WorldNode[];
  links: Link[];
  judgements: StoredJudgement[];
  gaps: StoredGap[];
  assumptions: StoredAssumption[];
  views: WorldView[];
  /** C-0413 (FC1): the case's graph now, the working set's members (`GET …/working-set/members`), the evidence's and the export's source;
   * `tooLarge`, the reader's projection past the cap, is the route's typed 409. */
  graph: { nodes: string[]; links: string[]; tooLarge?: boolean };
  yardstick: Yardstick;
}

const AT = "2026-11-02T09:00:00Z";

/** A fresh copy of the world each time, so a test that changes it changes no other test's. */
export function assessmentWorld(): World {
  const node = (id: string, type: string, name: string, marking: Marking, extra: Partial<WorldNode> = {}): WorldNode => ({ id, type, properties: { name }, marking, ...extra });
  return {
    case_id: "c-supply",
    unit: "unit-supply",
    readers: {
      senior: { id: "acct-senior", unit: "unit-supply", clearance: "SECRET", rights: ["investigate", "record_assessment", "export", "export_override"], level: "editor", name: "Sam Carter" },
      junior: { id: "acct-junior", unit: "unit-supply", clearance: "OFFICIAL", rights: ["investigate", "record_assessment", "export"], level: "editor", name: "Jo Patel" },
      viewer: { id: "acct-viewer", unit: "unit-supply", clearance: "SECRET", rights: ["investigate", "record_assessment", "export"], level: "viewer", name: "Vic Ahmed" },
      reader: { id: "acct-reader", unit: "unit-supply", clearance: "SECRET", rights: ["investigate"], level: "editor", name: "Ray Lowe" },
      outsider: { id: "acct-outsider", unit: "unit-supply", clearance: "SECRET", rights: ["investigate", "record_assessment"], level: null, name: "Olu Grant" },
      elsewhere: { id: "acct-elsewhere", unit: "unit-other", clearance: "SECRET", rights: ["investigate", "record_assessment"], level: "editor", name: "Eli Stone" },
      noright: { id: "acct-noright", unit: "unit-supply", clearance: "SECRET", rights: [], level: "editor", name: "Nat Reid" },
    },
    nodes: [
      node("n-supplier", "Organisation", "Northgate Supplies Ltd", "OFFICIAL"),
      node("n-order", "Order", "Order 4471", "OFFICIAL"),
      node("n-delivery", "Delivery", "Delivery 88", "SECRET"),
      node("n-depot", "Location", "Depot 3", "OFFICIAL"),
      node("n-order-old", "Order", "Order 4471 (first entry)", "OFFICIAL", { superseded_by: "n-order" }),
    ],
    links: [
      { id: "e-supplied", type: "SUPPLIED", source: "n-supplier", target: "n-order", marking: "OFFICIAL" },
      { id: "e-delivered", type: "DELIVERED_TO", source: "n-delivery", target: "n-depot", marking: "SECRET" },
    ],
    judgements: [
      { id: "j-supplied", statement: "Northgate supplied order 4471", probability_band: "likely", supporting: ["n-supplier", "n-order"], contradicting: [], author: "acct-senior", created_at: AT, flagged_for_review: false, flag_reason: null },
      { id: "j-diverted", statement: "Delivery 88 was diverted to depot 3", probability_band: "realistic possibility", supporting: ["n-delivery"], contradicting: [], author: "acct-senior", created_at: AT, flagged_for_review: false, flag_reason: null },
      { id: "j-paid", statement: "The order was paid late", probability_band: "highly likely", supporting: ["n-order"], contradicting: [], author: "acct-senior", created_at: AT, flagged_for_review: true, flag_reason: "a supporting item was corrected" },
      { id: "j-cancelled", statement: "The first order entry was cancelled", probability_band: "unlikely", supporting: ["n-order-old"], contradicting: [], author: "acct-senior", created_at: AT, flagged_for_review: false, flag_reason: null },
    ],
    gaps: [
      { id: "g-signed", question: "Who signed for delivery 88?", raised_by: "acct-senior", linked_entities: ["n-delivery", "n-depot"], status: "open", created_at: AT },
      { id: "g-held", question: "Which depot holds order 4471?", raised_by: "acct-senior", linked_entities: [], status: "tasked", created_at: AT },
    ],
    assumptions: [
      { id: "a-ledger", statement: "The supplier's ledger is complete", if_false_impact: "Order totals are understated", linked_judgements: ["j-supplied", "j-diverted"], created_at: AT },
    ],
    views: [
      { id: "v-orders", name: "Orders this month", created_by: "acct-senior", shared: true, case_id: "c-supply", nodes: ["n-supplier", "n-order", "n-delivery"], links: ["e-supplied"] },
      { id: "v-all", name: "Every delivery", created_by: "acct-senior", shared: true, case_id: "c-supply", nodes: ["n-supplier", "n-order", "n-delivery", "n-depot"], links: [], tooLarge: true },
      { id: "v-private", name: "Someone's own", created_by: "acct-viewer", shared: false, case_id: "c-supply", nodes: ["n-depot"], links: [] },
    ],
    graph: { nodes: ["n-supplier", "n-order", "n-delivery"], links: ["e-supplied"] },
    yardstick: {
      name: "PHIA probabilistic yardstick",
      bands: [
        { label: "remote chance", lower: 0, upper: 0.05 },
        { label: "highly unlikely", lower: 0.1, upper: 0.2 },
        { label: "unlikely", lower: 0.25, upper: 0.35 },
        { label: "realistic possibility", lower: 0.4, upper: 0.5 },
        { label: "likely", lower: 0.55, upper: 0.75 },
        { label: "highly likely", lower: 0.8, upper: 0.9 },
        { label: "almost certain", lower: 0.95, upper: 1 },
      ],
    },
  };
}

export type RouteKey =
  | "rights"
  | "yardstick"
  | "judgements"
  | "gaps"
  | "assumptions"
  | "views"
  | "members"
  | "view"
  | "saveJudgement"
  | "saveGap"
  | "saveAssumption"
  | "cases"
  | "threshold"
  | "export";

/** One entry of the export ledger, as `submit_export` writes it (the fields a test compares). */
export interface LedgerEntry {
  principal_id: string;
  artefact_kind: string;
  item_count: number;
  justification_given: boolean;
  originator_reference_given: boolean;
}

export interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** The JSON body sent, when there was one. */
  body?: unknown;
}

export interface AssessmentConduitOptions {
  /** The bearer token of each signed-in reader, by the world's name for them. */
  readers: { token: string; key: string }[];
  world?: World;
  /** A route answered so, or not at all, in place of the world's answer (after the bearer is known). */
  fail?: Partial<Record<RouteKey, { status: number; body: unknown } | "no-answer">>;
  /** Nodes whose handling asks the originator's sign-off (handling code `H3`): the export's `consult_originator`. */
  consult?: string[];
  /** Nodes the reader may no longer see by the time of the export (the gate's fresh read): `access_denied`. */
  gateHides?: string[];
}

export interface AssessmentConduit {
  url: string;
  calls: Call[];
  world: World;
  ledger: LedgerEntry[];
  stop(): Promise<void>;
}

/** The resolver's reason for a bearer it does not know: one of its own sentences, standing for all. */
export const UNKNOWN_BEARER = "token is missing required claim: subject ('sub')";
/** The editor gate's refusal (`InsufficientAccessError`), as the real handler passes its words. */
export const EDITOR_NEEDED = "editor access is needed on this case; this account has viewer";

const clears = (reader: Reader, marking: Marking): boolean => MARKINGS.indexOf(marking) <= MARKINGS.indexOf(reader.clearance);

export async function assessmentConduit(options: AssessmentConduitOptions): Promise<AssessmentConduit> {
  const world = options.world ?? assessmentWorld();
  const calls: Call[] = [];
  const ledger: LedgerEntry[] = [];
  let made = 0;
  const consult = new Set(options.consult ?? []);
  /** A node as the view route sends it, its handling code the scheme's consult code when it needs the originator's sign-off. */
  const wireNode = (n: WorldNode, reader: Reader): Record<string, unknown> => {
    const sent = nodeOf(n, world.case_id, world.unit, reader.id);
    return consult.has(n.id) ? { ...sent, handling: { ...(sent["handling"] as object), handling_code: "H3" } } : sent;
  };

  /** `get_node` as the reader: there, not superseded, and within their clearance. */
  const visible = (reader: Reader, id: string): boolean => {
    const found = world.nodes.find((n) => n.id === id);
    return found !== undefined && found.superseded_by === undefined && clears(reader, found.marking);
  };
  /** `resolve_superseded_citation`: the successor of an item the system superseded, when the reader may see both. */
  const successor = (reader: Reader, id: string): string | undefined => {
    const found = world.nodes.find((n) => n.id === id);
    if (found?.superseded_by === undefined || !clears(reader, found.marking)) return undefined;
    return visible(reader, found.superseded_by) ? found.superseded_by : undefined;
  };
  const referenceVisible = (reader: Reader, id: string): boolean => visible(reader, id) || successor(reader, id) !== undefined;
  const judgementVisible = (reader: Reader, j: StoredJudgement): boolean => j.supporting.every((id) => referenceVisible(reader, id));
  const nameOf = (principal: string): string | null => Object.values(world.readers).find((r) => r.id === principal)?.name ?? null;

  const judgementsFor = (reader: Reader): Record<string, unknown>[] =>
    world.judgements
      .filter((j) => judgementVisible(reader, j))
      .map((j) => {
        if (!j.flagged_for_review && !j.contradicting.every((id) => visible(reader, id))) {
          j.flagged_for_review = true;
          j.flag_reason = "an unreadable contradicting reference was found at read time";
        }
        const resolved: Record<string, string> = {};
        for (const id of j.supporting) {
          const next = visible(reader, id) ? undefined : successor(reader, id);
          if (next !== undefined) resolved[id] = next;
        }
        return { ...wireJudgement(j), resolved_citations: resolved, author_name: nameOf(j.author) };
      });
  const wireJudgement = (j: StoredJudgement): Record<string, unknown> => ({
    id: j.id,
    investigation_id: world.case_id,
    statement: j.statement,
    probability_band: j.probability_band,
    supporting: j.supporting,
    contradicting: j.contradicting,
    resolved_citations: {},
    author: j.author,
    author_name: null,
    created_at: j.created_at,
    flagged_for_review: j.flagged_for_review,
    flag_reason: j.flag_reason,
  });
  const wireGap = (g: StoredGap, kept: string[], name: string | null): Record<string, unknown> => ({
    id: g.id, investigation_id: world.case_id, question: g.question, raised_by: g.raised_by, raised_by_name: name, linked_entities: kept, status: g.status, created_at: g.created_at,
  });
  const wireAssumption = (a: StoredAssumption, kept: string[]): Record<string, unknown> => ({
    id: a.id, investigation_id: world.case_id, statement: a.statement, if_false_impact: a.if_false_impact, linked_judgements: kept, created_at: a.created_at,
  });
  const viewVisible = (reader: Reader, v: WorldView): boolean => v.case_id === world.case_id && (v.shared || v.created_by === reader.id);
  const wireView = (reader: Reader, v: WorldView): Record<string, unknown> => {
    const seen = v.nodes.filter((id) => visible(reader, id));
    const first = world.nodes.find((n) => n.id === seen[0]);
    return {
      id: v.id, case_id: v.case_id, name: v.name, created_by: v.created_by, created_at: AT, shared: v.shared, chosen: seen.length,
      first_item: first ? String(first.properties["name"]) : null, filter: null, window: null, threshold: null, drawing: false, converted_from_case: null, merged_load: null,
    };
  };

  const server: Server = createServer((req, res) => {
    const url = req.url ?? "/";
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      let body: unknown;
      if (text !== "") {
        try {
          body = JSON.parse(text) as unknown;
        } catch {
          body = text;
        }
      }
      calls.push({ method: req.method ?? "", url, headers: req.headers, ...(text === "" ? {} : { body }) });
      answer(req, res, url, body);
    });
  });

  const answer = (req: IncomingMessage, res: ServerResponse, url: string, body: unknown): void => {
    const send = (status: number, sent: unknown): void => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(sent));
    };
    const path = decodeURIComponent(url.split("?")[0] ?? "");
    const method = req.method ?? "";
    let route: RouteKey | undefined;
    let viewId: string | undefined;
    let caseId: string | undefined;
    if (path === "/v1/me/rights") route = method === "GET" ? "rights" : undefined;
    else if (path === "/v1/yardstick") route = method === "GET" ? "yardstick" : undefined;
    else if (path === "/v1/investigations") route = method === "GET" ? "cases" : undefined;
    const threshold = /^\/v1\/investigations\/([^/]+)\/resolution\/threshold$/.exec(path);
    const exporting = /^\/v1\/investigations\/([^/]+)\/export$/.exec(path);
    const listed = /^\/v1\/investigations\/([^/]+)\/(judgements|gaps|assumptions)$/.exec(path);
    const views = /^\/v1\/investigations\/([^/]+)\/views$/.exec(path);
    const oneView = /^\/v1\/investigations\/([^/]+)\/views\/([^/]+)$/.exec(path);
    const members = /^\/v1\/investigations\/([^/]+)\/working-set\/members$/.exec(path);
    const known =
      path === "/v1/me/rights" || path === "/v1/yardstick" || path === "/v1/investigations" || listed !== null || views !== null || oneView !== null || members !== null || threshold !== null || exporting !== null;
    if (!known) {
      if (/^\/v1\/investigations(\/.*)?$/.test(path)) return send(500, { detail: "the fixture Conduit does not model this route" });
      return send(404, { detail: "Not Found" });
    }
    if (listed) {
      caseId = listed[1];
      const what = listed[2] as "judgements" | "gaps" | "assumptions";
      if (method === "GET") route = what;
      else if (method === "POST") route = what === "judgements" ? "saveJudgement" : what === "gaps" ? "saveGap" : "saveAssumption";
    } else if (views) {
      caseId = views[1];
      route = method === "GET" ? "views" : undefined;
      // Saving a view is the case page's, not modelled here.
      if (method === "POST") return send(500, { detail: "the fixture Conduit does not model saving a view" });
    } else if (members) {
      caseId = members[1];
      route = method === "GET" ? "members" : undefined;
    } else if (threshold) {
      caseId = threshold[1];
      route = method === "GET" ? "threshold" : undefined;
      if (method === "PUT") return send(500, { detail: "the fixture Conduit does not model setting the threshold" });
    } else if (exporting) {
      caseId = exporting[1];
      route = method === "POST" ? "export" : undefined;
    } else if (oneView) {
      caseId = oneView[1];
      viewId = oneView[2];
      route = method === "GET" ? "view" : undefined;
      if (method === "DELETE") return send(500, { detail: "the fixture Conduit does not model deleting a view" });
    }
    if (route === undefined) return send(405, { detail: "Method Not Allowed" });

    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (token === undefined) return send(401, { detail: "Not authenticated" });
    const key = options.readers.find((r) => r.token === token)?.key;
    const reader = key === undefined ? undefined : world.readers[key];
    if (reader === undefined) return send(401, { detail: UNKNOWN_BEARER });

    const failure = options.fail?.[route];
    if (failure === "no-answer") return void req.socket.destroy();
    if (failure !== undefined) return send(failure.status, failure.body);

    if (route === "rights") return send(200, { rights: reader.rights });
    if (route === "yardstick") return send(200, world.yardstick);
    if (route === "cases") {
      const listed = reader.unit === world.unit && reader.level !== null;
      return send(200, listed ? [{ id: world.case_id, name: "Northgate supply", level: reader.level, created_at: AT, created_by: "acct-senior", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] }] : []);
    }

    // The route's right, before the case's gate.
    const needs =
      route === "judgements" || route === "gaps" || route === "assumptions" || route === "threshold" || route === "members"
        ? "investigate"
        : route.startsWith("save")
          ? "record_assessment"
          : route === "export"
            ? "export"
            : undefined;
    if (needs !== undefined && !reader.rights.includes(needs)) return send(403, { detail: { error: "right_required", right: needs } });
    // The case's gate: no such case, another unit and no level are one 404.
    if (caseId !== world.case_id || reader.unit !== world.unit || reader.level === null) return send(404, { error: "investigation_not_found" });
    if ((route.startsWith("save") || route === "export") && reader.level !== "editor") return send(403, { detail: EDITOR_NEEDED });

    switch (route) {
      case "judgements":
        return send(200, { judgements: judgementsFor(reader) });
      case "gaps":
        return send(200, {
          gaps: world.gaps.map((g) => wireGap(g, g.linked_entities.filter((id) => referenceVisible(reader, id)), nameOf(g.raised_by))),
        });
      case "assumptions": {
        const shown = new Set(world.judgements.filter((j) => judgementVisible(reader, j)).map((j) => j.id));
        return send(200, { assumptions: world.assumptions.map((a) => wireAssumption(a, a.linked_judgements.filter((id) => shown.has(id)))) });
      }
      case "views":
        return send(200, world.views.filter((v) => viewVisible(reader, v)).map((v) => wireView(reader, v)));
      case "view": {
        const v = world.views.find((candidate) => candidate.id === viewId);
        if (v === undefined || !viewVisible(reader, v)) return send(404, { error: "view_not_found" });
        const nodes = world.nodes.filter((n) => v.nodes.includes(n.id) && visible(reader, n.id));
        if (v.tooLarge === true) return send(409, { error: "limit_exceeded", cap_kind: "nodes", cap: 2, would_be: nodes.length, options: ["save_as_view", "filter", "promote_to_batch"] });
        const ids = new Set(nodes.map((n) => n.id));
        const edges = world.links.filter((l) => v.links.includes(l.id) && clears(reader, l.marking) && ids.has(l.source) && ids.has(l.target));
        return send(200, {
          view: wireView(reader, v),
          nodes: nodes.map((n) => wireNode(n, reader)),
          edges: edges.map((l) => edgeOf(l, world.case_id, world.unit, reader.id)),
          layout: {},
          missing: 0,
          annotations: [],
        });
      }
      case "members": {
        // `working_set_members` (R68, C-0413): the reader's own projection, counted first against the cap (a 409 with the three options),
        // then each node they may see and each link between two of them they may see, sorted by id; no cluster, no count of the rest.
        const nodes = world.nodes.filter((n) => world.graph.nodes.includes(n.id) && visible(reader, n.id));
        if (world.graph.tooLarge === true) return send(409, { error: "limit_exceeded", cap_kind: "nodes", cap: 2, would_be: nodes.length, options: ["save_as_view", "filter", "promote_to_batch"] });
        const ids = new Set(nodes.map((n) => n.id));
        const edges = world.links.filter((l) => world.graph.links.includes(l.id) && clears(reader, l.marking) && ids.has(l.source) && ids.has(l.target));
        return send(200, {
          nodes: [...nodes].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => wireNode(n, reader)),
          edges: [...edges].sort((a, b) => (a.id < b.id ? -1 : 1)).map((l) => edgeOf(l, world.case_id, world.unit, reader.id)),
        });
      }
      case "threshold":
        return send(200, { threshold: 0.75 });
      case "export":
        return exportOf(reader, body, send);
      default:
        return save(route, reader, body, send);
    }
  };

  /** The export, as the route reads the body and `submit_export` judges it (see the header). */
  const exportOf = (reader: Reader, body: unknown, send: (status: number, sent: unknown) => void): void => {
    const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
    const problems: Record<string, unknown>[] = [];
    if (record === undefined) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary", input: body }] });
    if (!["chart", "subgraph", "report"].includes(record["artefact_kind"] as string)) problems.push({ type: "literal_error", loc: ["body", "artefact_kind"], msg: "Input should be 'chart', 'subgraph' or 'report'" });
    const items = record["items"];
    const isItem = (item: unknown): boolean => {
      if (typeof item !== "object" || item === null) return false;
      const { id, kind, handling, label } = item as Record<string, unknown>;
      const h = handling as Record<string, unknown> | undefined;
      return typeof id === "string" && (kind === "node" || kind === "edge") && typeof h === "object" && h !== null && typeof h["classification"] === "string" && typeof h["handling_code"] === "string" && (label === undefined || typeof label === "string");
    };
    if (!Array.isArray(items) || !items.every(isItem)) problems.push({ type: "list_type", loc: ["body", "items"], msg: "Input should be a valid list of export items" });
    const ids = record["judgement_ids"] ?? [];
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) problems.push({ type: "list_type", loc: ["body", "judgement_ids"], msg: "Input should be a valid list" });
    if (typeof record["resolution_threshold"] !== "number") problems.push({ type: "missing", loc: ["body", "resolution_threshold"], msg: "Field required" });
    for (const field of ["justification", "originator_reference"]) {
      const value = record[field];
      if (value !== undefined && value !== null && typeof value !== "string") problems.push({ type: "string_type", loc: ["body", field], msg: "Input should be a valid string" });
    }
    if (problems.length > 0) return send(422, { detail: problems });
    const justification = record["justification"] as string | null | undefined;
    const reference = record["originator_reference"] as string | null | undefined;
    // SE4b: an override attempt asks `export_override`, before the gate, the ledger and the audit.
    if ((justification || reference) && !reader.rights.includes("export_override")) {
      return send(403, { detail: { error: "right_required", right: "export_override", message: "Exporting past a block needs the right to override an export. Ask someone who holds it." } });
    }
    const chosen = items as { id: string; kind: "node" | "edge"; handling: Record<string, unknown>; label?: string }[];
    if (chosen.length === 0) return send(500, { detail: "Internal Server Error" });
    const blocked: { id: string; kind: string; label: string; reason: string }[] = [];
    const handlings: string[] = [];
    let retracted = false;
    for (const item of chosen) {
      const label = item.label || item.id;
      if (item.kind === "node") {
        let node = world.nodes.find((n) => n.id === item.id);
        if (node !== undefined && (node.superseded_by !== undefined || !visible(reader, node.id))) {
          const next = successor(reader, node.id);
          if (next !== undefined) retracted = true;
          node = next === undefined ? undefined : world.nodes.find((n) => n.id === next);
        }
        if (node === undefined || (options.gateHides ?? []).includes(item.id)) {
          blocked.push({ id: item.id, kind: "node", label, reason: "access_denied" });
          continue;
        }
        handlings.push(node.marking);
        if (consult.has(node.id)) blocked.push({ id: item.id, kind: "node", label, reason: "consult_originator" });
      } else {
        const marking = item.handling["classification"] as Marking;
        if (!(MARKINGS as readonly string[]).includes(marking) || !clears(reader, marking)) {
          blocked.push({ id: item.id, kind: "edge", label, reason: "access_denied" });
          continue;
        }
        handlings.push(marking);
        if (item.handling["handling_code"] === "H3") blocked.push({ id: item.id, kind: "edge", label, reason: "consult_originator" });
      }
    }
    for (const id of ids as string[]) {
      const judgement = world.judgements.find((j) => j.id === id);
      if (judgement === undefined) return send(404, { error: "judgement_not_found" });
      // `judgement_visible_to`, as the exporter now: a supporting item they may no longer see (`gateHides`) hides it.
      const now = judgementVisible(reader, judgement) && !judgement.supporting.some((ref) => (options.gateHides ?? []).includes(ref));
      if (!now) blocked.push({ id, kind: "judgement", label: judgement.statement.slice(0, 80), reason: "citation_unverifiable" });
    }
    const hard = blocked.filter((b) => b.reason !== "consult_originator");
    const soft = blocked.filter((b) => b.reason === "consult_originator");
    if (hard.length > 0) {
      const all = [...hard, ...soft];
      return send(422, { error: "export_blocked", detail: `export blocked: ${all.map((b) => `${b.label} (${b.reason})`).join(", ")}`, blocked: all });
    }
    if (soft.length > 0 && !(justification && reference)) {
      return send(422, { error: "override_required", detail: "a justification and an originator reference are both required to export past this block", blocked: soft });
    }
    ledger.push({ principal_id: reader.id, artefact_kind: record["artefact_kind"] as string, item_count: chosen.length, justification_given: Boolean(justification), originator_reference_given: Boolean(reference) });
    const level = handlings.reduce((top, m) => (MARKINGS.indexOf(m as Marking) > MARKINGS.indexOf(top as Marking) ? m : top), "OFFICIAL");
    // The working set's own withheld flag (E-2): whether the case holds anything this reader may not see, whatever the selection.
    const withheld = world.nodes.some((n) => n.superseded_by === undefined && !clears(reader, n.marking));
    send(200, {
      mark: { osprey_mark: "OspreyFlow", investigation_id: world.case_id, exported_at: `2026-11-29T10:00:0${ledger.length}.000000Z`, resolution_threshold: record["resolution_threshold"], handling_level: level, rests_on_retracted_evidence: retracted },
      manifest: { policy: "disclose", withheld },
      ledger_entry_id: `ledger-${ledger.length}`,
    });
  };

  /** A save, as FastAPI reads the body and then as the route checks it. */
  const save = (route: RouteKey, reader: Reader, body: unknown, send: (status: number, sent: unknown) => void): void => {
    const problems: Record<string, unknown>[] = [];
    const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
    if (record === undefined) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object to extract fields from", input: body }] });
    const text = (field: string, required = true): void => {
      const value = record[field];
      if (value === undefined) {
        if (required) problems.push({ type: "missing", loc: ["body", field], msg: "Field required", input: record });
      } else if (typeof value !== "string") problems.push({ type: "string_type", loc: ["body", field], msg: "Input should be a valid string", input: value });
    };
    const texts = (field: string, required = false): void => {
      const value = record[field];
      if (value === undefined) {
        if (required) problems.push({ type: "missing", loc: ["body", field], msg: "Field required", input: record });
      } else if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) problems.push({ type: "list_type", loc: ["body", field], msg: "Input should be a valid list", input: value });
    };
    text("investigation_id");
    if (route === "saveJudgement") {
      text("statement");
      text("probability_band");
      texts("supporting", true);
      texts("contradicting");
    } else if (route === "saveGap") {
      text("question");
      texts("linked_entities");
      const status = record["status"];
      if (status !== undefined && !["open", "tasked", "answered", "closed"].includes(status as string)) {
        problems.push({ type: "literal_error", loc: ["body", "status"], msg: "Input should be 'open', 'tasked', 'answered' or 'closed'", input: status });
      }
    } else {
      text("statement");
      text("if_false_impact");
      texts("linked_judgements");
    }
    if (problems.length > 0) return send(422, { detail: problems });
    made += 1;
    const id = `${route === "saveJudgement" ? "j" : route === "saveGap" ? "g" : "a"}-made-${made}`;
    if (route === "saveJudgement") {
      const supporting = record["supporting"] as string[];
      if (supporting.length === 0) return send(422, { error: "no_supporting_reference", detail: "a judgement cannot be saved without at least one supporting reference" });
      const unverifiable = supporting.filter((ref) => !visible(reader, ref));
      if (unverifiable.length > 0) {
        return send(422, { error: "unverifiable_citation", detail: `judgement ${id}: citation(s) ${unverifiable.join(", ")} could not be confirmed as a visible graph node and were refused.`, citation_ids: unverifiable });
      }
      const saved: StoredJudgement = {
        id, statement: record["statement"] as string, probability_band: record["probability_band"] as string, supporting,
        contradicting: (record["contradicting"] as string[] | undefined) ?? [], author: reader.id, created_at: AT, flagged_for_review: false, flag_reason: null,
      };
      world.judgements.push(saved);
      return send(201, wireJudgement(saved));
    }
    if (route === "saveGap") {
      const linked = (record["linked_entities"] as string[] | undefined) ?? [];
      const unverifiable = linked.filter((ref) => !visible(reader, ref));
      if (unverifiable.length > 0) return send(422, { error: "unverifiable_link", detail: `link(s) ${unverifiable.join(", ")} could not be confirmed as something you may see in this case`, link_ids: unverifiable });
      const saved: StoredGap = { id, question: record["question"] as string, raised_by: reader.id, linked_entities: linked, status: (record["status"] as StoredGap["status"] | undefined) ?? "open", created_at: AT };
      world.gaps.push(saved);
      return send(201, wireGap(saved, linked, null));
    }
    const linked = (record["linked_judgements"] as string[] | undefined) ?? [];
    const shown = new Set(world.judgements.filter((j) => judgementVisible(reader, j)).map((j) => j.id));
    const unknown = linked.filter((ref) => !shown.has(ref));
    if (unknown.length > 0) return send(422, { error: "unverifiable_link", detail: `link(s) ${unknown.join(", ")} could not be confirmed as something you may see in this case`, link_ids: unknown });
    const saved: StoredAssumption = { id, statement: record["statement"] as string, if_false_impact: record["if_false_impact"] as string, linked_judgements: linked, created_at: AT };
    world.assumptions.push(saved);
    send(201, wireAssumption(saved, linked));
  };

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    world,
    ledger,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
