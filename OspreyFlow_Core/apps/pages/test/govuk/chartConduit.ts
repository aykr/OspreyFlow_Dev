/**
 * The fixture Conduit's export routes for the live graph page's chart (slice AE3; scenario AS33 to AS41), answered by
 * `liveGraphServer.ts`'s front server (so the page's real `/v1` forwarder carries each call, the bearer added on the server) and, in
 * `chart-export.test.ts`, by a plain server of its own.
 *
 * **It refuses as the real routes do (rule 15's second example), in their order**, the order `assessmentConduit.ts` (AE2) models for the
 * same route (`services/api/app.py` `submit_export_route`, `services/api/export.py` `submit_export`):
 *  - the bearer: none is 401 `Not authenticated`; one it does not know is 401;
 *  - `POST …/export` needs `export` (403 `right_required`); `GET …/resolution/threshold` needs `investigate` (403 `right_required`);
 *  - the case's gate: another case, or one the reader holds no level on, is one 404 `investigation_not_found`; the export below Editor is
 *    the gate's 403 with its `detail`;
 *  - FastAPI's body check (`ExportRequest`: `artefact_kind` one of three, `items` each `{id, kind, handling, label}` with a handling that
 *    has `classification` and `handling_code`, `resolution_threshold` a number), else 422 with a `detail` list;
 *  - the override's own right (`refuse_override_without_the_right`): a justification or a reference without `export_override` is 403;
 *  - no items is the route's 500 (`submit_export`'s `ValueError`);
 *  - the gate: a node is judged by its handling **read afresh** from the fixture's own store (`marking`), never the one submitted, and a
 *    node the reader may no longer see (`gateHides`, or none such) is `access_denied`; a link by the handling **as submitted** (above the
 *    reader's clearance: `access_denied`); a node in `consult`, or a link submitted with handling code `H3`, is `consult_originator`.
 *    Any access-denied item is 422 `export_blocked` naming every blocked item; consult items alone, without both override fields, 422
 *    `override_required`. Only then is one ledger entry written and the `ExportResult` answered: the `mark` with the reader's own highest
 *    classification among the items and an `exported_at` of the fixture's own (so a page that wrote its own mark is seen), and the
 *    `manifest` from the reader's whole world (E-2).
 * Every call is recorded with its body as text, so a case can hold a handling to the bytes the stream sent. Synthetic throughout (rule 9).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

export const CHART_MARKINGS = ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] as const;
export type ChartMarking = (typeof CHART_MARKINGS)[number];
export type ChartLevel = "viewer" | "editor";

export interface ChartReader {
  token: string;
  level?: ChartLevel | null;
  rights?: string[];
  clearance?: ChartMarking;
}

export interface ChartWorld {
  /** Each node's marking as the store holds it now, by id: what the gate reads afresh. A node not here is one of none. */
  marking: Record<string, ChartMarking>;
  /** Nodes the reader may no longer see, as the gate reads them afresh. */
  gateHides?: string[];
  /** Nodes whose originator must sign off an export. */
  consult?: string[];
}

export interface ChartCall {
  method: string;
  path: string;
  token: string;
  body: string;
}

export interface LedgerEntry {
  token: string;
  artefact_kind: string;
  item_count: number;
  justification_given: boolean;
  originator_reference_given: boolean;
}

export const EDITOR_NEEDED = "editor access is needed on this case; this account has viewer";
export const CHART_THRESHOLD = 0.75;
/** The fixture's own moment: a page that wrote a mark of its own would not carry it. */
export const exportedAt = (n: number): string => `2026-11-29T10:00:0${n}.123456Z`;

const EXPORT_PATH = /^\/v1\/investigations\/([^/]+)\/export$/;
const THRESHOLD_PATH = /^\/v1\/investigations\/([^/]+)\/resolution\/threshold$/;

/** Whether the front server should hand this path to the chart fixture. */
export const isChartPath = (path: string): boolean => EXPORT_PATH.test(path) || THRESHOLD_PATH.test(path);

export function chartFixture(options: { caseId: string; readers: ChartReader[]; world: ChartWorld }) {
  const calls: ChartCall[] = [];
  const ledger: LedgerEntry[] = [];
  const rank = (m: string): number => CHART_MARKINGS.indexOf(m as ChartMarking);
  const handle = (req: IncomingMessage, res: ServerResponse, text: string): void => {
    const send = (status: number, sent: unknown): void => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(sent));
    };
    const path = decodeURIComponent((req.url ?? "").split("?")[0] ?? "");
    const method = req.method ?? "GET";
    const header = req.headers["authorization"];
    const token = typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : "";
    calls.push({ method, path, token, body: text });
    const exporting = EXPORT_PATH.exec(path);
    const threshold = THRESHOLD_PATH.exec(path);
    if (!(exporting && method === "POST") && !(threshold && method === "GET")) return send(405, { detail: "Method Not Allowed" });
    if (token === "") return send(401, { detail: "Not authenticated" });
    const reader = options.readers.find((r) => r.token === token);
    if (reader === undefined) return send(401, { detail: "token is missing required claim: subject ('sub')" });
    const rights = reader.rights ?? ["investigate"];
    const needs = exporting ? "export" : "investigate";
    if (!rights.includes(needs)) return send(403, { detail: { error: "right_required", right: needs } });
    const caseId = (exporting ?? threshold)?.[1];
    if (caseId !== options.caseId || reader.level === null || reader.level === undefined) return send(404, { error: "investigation_not_found" });
    if (threshold) return send(200, { threshold: CHART_THRESHOLD });
    if (reader.level !== "editor") return send(403, { detail: EDITOR_NEEDED });

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return send(422, { detail: [{ type: "json_invalid", loc: ["body"], msg: "JSON decode error" }] });
    }
    const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
    if (record === undefined) return send(422, { detail: [{ type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary" }] });
    const problems: Record<string, unknown>[] = [];
    if (!["chart", "subgraph", "report"].includes(record["artefact_kind"] as string)) problems.push({ type: "literal_error", loc: ["body", "artefact_kind"] });
    const items = record["items"];
    const isItem = (item: unknown): boolean => {
      if (typeof item !== "object" || item === null) return false;
      const { id, kind, handling, label } = item as Record<string, unknown>;
      const h = handling as Record<string, unknown> | undefined;
      return typeof id === "string" && (kind === "node" || kind === "edge") && typeof h === "object" && h !== null && typeof h["classification"] === "string" && typeof h["handling_code"] === "string" && (label === undefined || typeof label === "string");
    };
    if (!Array.isArray(items) || !items.every(isItem)) problems.push({ type: "list_type", loc: ["body", "items"] });
    const ids = record["judgement_ids"] ?? [];
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) problems.push({ type: "list_type", loc: ["body", "judgement_ids"] });
    if (typeof record["resolution_threshold"] !== "number") problems.push({ type: "missing", loc: ["body", "resolution_threshold"] });
    for (const field of ["justification", "originator_reference"]) {
      const value = record[field];
      if (value !== undefined && value !== null && typeof value !== "string") problems.push({ type: "string_type", loc: ["body", field] });
    }
    if (problems.length > 0) return send(422, { detail: problems });
    const justification = record["justification"] as string | null | undefined;
    const reference = record["originator_reference"] as string | null | undefined;
    if ((justification || reference) && !rights.includes("export_override")) {
      return send(403, { detail: { error: "right_required", right: "export_override" } });
    }
    const chosen = items as { id: string; kind: "node" | "edge"; handling: Record<string, unknown>; label?: string }[];
    if (chosen.length === 0) return send(500, { detail: "Internal Server Error" });
    const clearance = reader.clearance ?? "SECRET";
    const blocked: { id: string; kind: string; label: string; reason: string }[] = [];
    const handlings: string[] = [];
    for (const item of chosen) {
      const label = item.label || item.id;
      if (item.kind === "node") {
        const marking = options.world.marking[item.id];
        if (marking === undefined || rank(marking) > rank(clearance) || (options.world.gateHides ?? []).includes(item.id)) {
          blocked.push({ id: item.id, kind: "node", label, reason: "access_denied" });
          continue;
        }
        handlings.push(marking);
        if ((options.world.consult ?? []).includes(item.id)) blocked.push({ id: item.id, kind: "node", label, reason: "consult_originator" });
      } else {
        const marking = item.handling["classification"] as string;
        if (rank(marking) === -1 || rank(marking) > rank(clearance)) {
          blocked.push({ id: item.id, kind: "edge", label, reason: "access_denied" });
          continue;
        }
        handlings.push(marking);
        if (item.handling["handling_code"] === "H3") blocked.push({ id: item.id, kind: "edge", label, reason: "consult_originator" });
      }
    }
    const hard = blocked.filter((b) => b.reason !== "consult_originator");
    const soft = blocked.filter((b) => b.reason === "consult_originator");
    if (hard.length > 0) return send(422, { error: "export_blocked", detail: "export blocked", blocked: [...hard, ...soft] });
    if (soft.length > 0 && !(justification && reference)) return send(422, { error: "override_required", detail: "a justification and an originator reference are both required", blocked: soft });
    ledger.push({ token, artefact_kind: record["artefact_kind"] as string, item_count: chosen.length, justification_given: Boolean(justification), originator_reference_given: Boolean(reference) });
    const level = handlings.reduce((top, m) => (rank(m) > rank(top) ? m : top), "OFFICIAL");
    const withheld = Object.values(options.world.marking).some((m) => rank(m) > rank(clearance));
    send(200, {
      mark: { osprey_mark: "OspreyFlow", investigation_id: options.caseId, exported_at: exportedAt(ledger.length), resolution_threshold: record["resolution_threshold"], handling_level: level, rests_on_retracted_evidence: false },
      manifest: { policy: "disclose", withheld },
      ledger_entry_id: `ledger-${ledger.length}`,
    });
  };
  return { handle, calls, ledger };
}
