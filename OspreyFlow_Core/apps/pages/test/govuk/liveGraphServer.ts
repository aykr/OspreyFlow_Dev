/**
 * The pages server started for the GOV.UK tree in front of a fixture Conduit for the live graph page's browser cases (slice GG2e1;
 * scenario GW): the cases page's fixture (`casesConduit.ts`) answers the HTTP routes (the case's gate, its views), and a fixture stream
 * answers `/v1/investigations/{id}/stream`, which the page service's real proxy (`server/stream.ts`) opens with the person's bearer.
 *
 * **The fixture stream models the Conduit's refusals, not only its grants** (rule 15's second example). As the real Conduit does, it
 * refuses before accept, which uvicorn answers as a bare HTTP 403 on the handshake: a bearer it does not know, a case the person may not
 * read, and a principal store that is down (`storeDown`). Once accepted, it answers the client's first frame (`last_acknowledged_seq`) with
 * the person's own snapshot (`snapshots`, by bearer), and the test pushes frames and closes as the running stream would. Synthetic
 * throughout (rule 9).
 */
import { createServer, request as forward } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

import type { BrowserContext, Locator, Page } from "@playwright/test";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";

import type { Assets } from "./helpServer.js";
import { askConduit } from "./askConduit.js";
import type { AskConduit, World as AskWorld } from "./askConduit.js";
import { byRole, casesConduit } from "./casesConduit.js";
import { batchFixture, isBatchPath } from "./batchConduit.js";
import type { BatchWorld, Recorded as BatchRecorded } from "./batchConduit.js";
import { expandFixture } from "./expandConduit.js";
import { inspectorFixture } from "./inspectorConduit.js";
import type { InspectorWorld, Recorded as InspectorRecorded } from "./inspectorConduit.js";
import { chartFixture, isChartPath } from "./chartConduit.js";
import type { ChartCall, ChartMarking, ChartWorld, LedgerEntry } from "./chartConduit.js";
import { isMetricsPath, metricsFixture } from "./metricsConduit.js";
import type { MetricsCall, MetricsOptions, Membership } from "./metricsConduit.js";
import { isResolutionPath, resolutionFixture } from "./resolutionConduit.js";
import type { ResolutionCall, ResolutionOptions } from "./resolutionConduit.js";
import type { ExpandWorld, Level, Recorded } from "./expandConduit.js";
import type { Case, View } from "./casesConduit.js";
import { exploreConduit } from "./exploreConduit.js";
import type { Canned, ExploreCase, ExploreConduit } from "./exploreConduit.js";
import { isPicturePath, picturesFixture } from "./picturesConduit.js";
import { isManualPath, manualFixture } from "./manualResolutionConduit.js";
import type { ManualWrite } from "./manualResolutionConduit.js";
import type { PictureCall, PictureWorld } from "./picturesConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { focusThenEnter } from "./focusThenEnter.js";

const UNIT = "keyboard-unit";
export const CASE = "k-harbour";
export const LIVE_PATH = `/cases/graph?case=${CASE}`;
const ORIGIN_HOST = "127.0.0.1";

const at = "2026-01-01T00:00:00Z";
export const nodeOf = (id: string, type = "Person", properties: Record<string, unknown> = { name: `Item ${id}` }) => ({
  id,
  type,
  properties,
  provenance: { state: "asserted", sources: [], first_seen: at },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: at, created_by: "loader" },
});
export const edgeOf = (id: string, source: string, target: string) => ({
  id,
  type: "KNOWS",
  source,
  target,
  provenance: { state: "asserted", sources: [], first_seen: at },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" },
  audit: { created_at: at, created_by: "loader" },
});
/** An item drawn on a board (ADR-143 decision 4): `provenance.drawn` set, `board_id` as this reader is sent it (empty for anyone but its
 * author, `handling.py`'s `withhold_board_id`). */
export const drawnNodeOf = (id: string, type: string, properties: Record<string, unknown>, boardId = "") => {
  const node = nodeOf(id, type, properties);
  return { ...node, provenance: { ...node.provenance, drawn: { provenance_class: "analyst_drawn", item_id: `di-${id}`, asserted_by: "acct-drawer", board_id: boardId, case_id: CASE, label: String(properties["name"] ?? id), grading: { scheme: "5x5x5", parts: ["B", "2", "1"] } } } };
};
export const snapshotOf = (seq: number, count: number, prefix = "n") => ({
  seq,
  op: "snapshot",
  withheld: false,
  nodes: Array.from({ length: count }, (_, i) => nodeOf(`${prefix}${i}`)),
  edges: Array.from({ length: Math.max(0, count - 1) }, (_, i) => edgeOf(`${prefix}e${i}`, `${prefix}${i}`, `${prefix}${i + 1}`)),
});

export interface Stream {
  socket: WebSocket;
  bearer: string;
  /** What the client sent, as text. */
  sent: string[];
}

export interface LiveServer {
  base: string;
  /** Each accepted stream, in order. */
  streams: Stream[];
  /** Handshakes refused before accept, as the real Conduit refuses them. */
  refused: number;
  /** The principal store is down: every handshake is refused (1013 before accept, a bare 403 on the wire). */
  storeDown: boolean;
  /** Each reader's snapshot, by the order they signed in. */
  tokens: string[];
  /** Waits until `count` streams have been accepted. */
  accepted(count: number): Promise<void>;
  /** Each call the working-set routes' fixture answered (`expandConduit.ts`, slice GG2f1a), with its body as sent. */
  writes: Recorded[];
  /** Sends a frame on every open stream with the next `seq` (the test's own, or a write's). */
  push(frame: Record<string, unknown>): void;
  /** Each call the cases fixture answered (the views route among them), with its body as text (GG2g1). */
  caseCalls: import("./casesConduit.js").Call[];
  /** The expansion fixture's world, which a case may change while the page is open. */
  world: ExpandWorld;
  /** The batch routes' fixture (`batchConduit.ts`, slice GG2f2): its calls, and its jobs, which a case moves on as the worker would. */
  batchCalls: BatchRecorded[];
  batchWorld: BatchWorld;
  /** The inspector's four reads (`inspectorConduit.ts`, slice GG3d1): each call, with its bearer. */
  inspectorCalls: InspectorRecorded[];
  /** GG3d2: the inspector's writes, each with its body as sent. */
  inspectorWrites: import("./inspectorConduit.js").Written[];
  /** The export routes' fixture (`chartConduit.ts`, slice AE3): its calls and its ledger. */
  chartCalls: ChartCall[];
  chartLedger: LedgerEntry[];
  /** The pathfinder's fixture (`exploreConduit.ts`, slice GG4g2), when a case gives the graph it walks: its calls. */
  paths: ExploreConduit | null;
  /** The picture routes' fixture (`picturesConduit.ts`, slice GG2h1): its calls, and its world, which a case may change. */
  pictureCalls: PictureCall[];
  pictureWorld: PictureWorld;
  /** The manual link and split fixture (`manualResolutionConduit.ts`, slice GG2h3): each call, with its body as sent. */
  manualCalls: ManualWrite[];
  /** The metric routes' fixture (`metricsConduit.ts`, slice GG4i2): its calls, and what the case's working set holds now. */
  metricsCalls: MetricsCall[];
  metrics: { membership: Membership };
  /** The resolution routes' fixture (`resolutionConduit.ts`, slice GG4i3): its calls, and the case's threshold now. */
  resolutionCalls: ResolutionCall[];
  resolution: { stored: number | null };
  /** The ask fixture's calls (`askConduit.ts`, slice GA1e), when the case gave it a world: the conversation and an answer's add. */
  askCalls: AskConduit["calls"];
}

/**
 * A forward to an inner fixture the browser gave up on (a page left mid-request: a save's reload aborts what is in flight). A real
 * proxy answers 502 and goes on; with no listener the request's "error" (ECONNRESET, at connect or at read) was thrown in this test
 * process and failed the case it happened in (IK6, CI run 47090313947). The answer, if any can still be sent, is 502.
 */
function dropped(res: ServerResponse): void {
  if (!res.headersSent) res.writeHead(502);
  res.end();
}

/**
 * Batch 8 (R50 D): the case's histogram answers for the timeline under the canvas, by bucketing (`day`: `fixed_interval` by the day;
 * `week`: `weekday_hour`), each the route's own shape. A case that gives none is answered as the cases fixture answers any path it
 * does not hold, and the page says the timeline could not be read. The route's refusals are kept: no bearer of the case's readers, 401;
 * a filter naming another case, 404 (`_case_event_filter`); a bucketing that is neither, 422.
 */
export interface TimelineHistograms {
  day: unknown;
  week: unknown;
}

export async function withLive(
  assets: Assets,
  run: (server: LiveServer) => Promise<void>,
  options: { readers?: number; snapshots?: unknown[]; views?: View[]; snapshotOnOpen?: boolean; level?: Level; routeLevel?: Level; rights?: string[]; rightsByReader?: string[][]; levelsByReader?: Level[]; world?: ExpandWorld; batch?: BatchWorld; paths?: ExploreCase; pathsAnswer?: Canned; metrics?: MetricsOptions; resolution?: ResolutionOptions; pictures?: PictureWorld; clearance?: number; manual?: { hidden?: string[]; after?: unknown[] }; ask?: AskWorld; inspector?: InspectorWorld; chart?: Partial<ChartWorld>; chartClearance?: ChartMarking; histogram?: TimelineHistograms; analyse?: { members: { nodes: unknown[]; edges: unknown[] }; paths: Record<string, unknown[]> }; provenance?: Record<string, unknown>; answer?: (req: IncomingMessage, res: ServerResponse, tokens: readonly string[]) => boolean } = {},
): Promise<void> {
  const readers = options.readers ?? 1;
  const tokens = Array.from({ length: readers }, () => bearer());
  const cases: Case[] = [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }] as Case[];
  const http = await casesConduit(byRole({
    readers: tokens.map((token, i) => ({ token, unit: UNIT, rights: options.rightsByReader?.[i] ?? options.rights ?? ["investigate"], levels: { [CASE]: options.levelsByReader?.[i] ?? options.level ?? ("viewer" as const) } })),
    cases,
    views: options.views ?? [{ id: "k-quay", case_id: CASE, name: "Quay sketch", created_by: "acct-reader", created_at: "2026-11-10T09:30:00Z", shared: true, items: [] }],
    // FC2: the Analyse panel's world, the case's working set and the routes the paths route finds.
    ...(options.analyse ? { members: { [CASE]: options.analyse.members }, paths: options.analyse.paths } : {}),
    // FC4 (C-2135): each item's provenance, as the route answers it in this case.
    ...(options.provenance ? { provenance: { [CASE]: options.provenance } } : {}),
  }));
  const snapshots = options.snapshots ?? tokens.map(() => snapshotOf(1, 40));
  const wss = new WebSocketServer({ noServer: true });
  // The stream's sequence and the reader's item count, kept as the writes add (GG2f1a).
  let seq = (snapshots[0] as { seq?: number } | undefined)?.seq ?? 1;
  let order = ((snapshots[0] as { nodes?: unknown[] } | undefined)?.nodes ?? []).length;
  const push = (frame: Record<string, unknown>): void => {
    seq += 1;
    order += Array.isArray(frame["nodes"]) ? (frame["nodes"] as unknown[]).length : 0;
    if (Array.isArray(frame["node_ids"])) order -= (frame["node_ids"] as unknown[]).length;
    for (const stream of state.streams) if (stream.socket.readyState === stream.socket.OPEN) stream.socket.send(JSON.stringify({ ...frame, seq }));
  };
  const world: ExpandWorld = options.world ?? { around: {} };
  const writes = expandFixture({
    caseId: CASE,
    readers: tokens.map((token) => ({ token, level: options.routeLevel ?? options.level ?? "viewer", rights: options.rights ?? ["investigate"] })),
    world,
    order: () => order,
    push,
  });
  const batchWorld: BatchWorld = options.batch ?? { jobs: [] };
  const batch = batchFixture({
    caseId: CASE,
    readers: tokens.map((token) => ({ token, level: options.routeLevel ?? options.level ?? "viewer", rights: options.rights ?? ["investigate"] })),
    world: batchWorld,
  });
  const inspector = inspectorFixture({
    caseId: CASE,
    readers: tokens.map((token) => ({ token, level: options.routeLevel ?? options.level ?? "viewer", rights: options.rights ?? ["investigate"] })),
    world: options.inspector ?? { links: tokens.map(() => ({})) },
    // GG3d2: a change's replace delta goes out on every open stream first, as `publish_delta` does.
    push: (frame) => push(frame),
  });
  // The export's gate reads each node's marking afresh from the store (AE3): the first snapshot's, unless the case says otherwise.
  const firstNodes = ((snapshots[0] as { nodes?: { id: string; handling?: { classification?: string } }[] } | undefined)?.nodes ?? []);
  const chart = chartFixture({
    caseId: CASE,
    readers: tokens.map((token) => ({ token, level: (options.routeLevel ?? options.level ?? "viewer") === "viewer" ? "viewer" : "editor", rights: options.rights ?? ["investigate"], clearance: options.chartClearance ?? "SECRET" })),
    world: { marking: Object.fromEntries(firstNodes.map((n) => [n.id, (n.handling?.classification ?? "OFFICIAL") as ChartMarking])), ...options.chart },
  });
  // GG4g2: the pathfinder's route, the fixture's own (as the reader: its gates, its body, no route through what they may not see).
  const paths = options.paths
    ? await exploreConduit({
        readers: tokens.map((token) => ({ token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: { [CASE]: options.level ?? ("viewer" as const) }, clearance: 2 })),
        cases: [options.paths],
        ...(options.pathsAnswer ? { answers: { paths: options.pathsAnswer } } : {}),
      })
    : null;
  const snapshotNodes = ((snapshots[0] as { nodes?: { id: string }[] } | undefined)?.nodes ?? []).map((n) => n.id);
  const pictureWorld: PictureWorld = options.pictures ?? { pictures: {}, nodes: snapshotNodes };
  const pictures = picturesFixture({
    caseId: CASE,
    readers: tokens.map((token, i) => ({ token, level: options.levelsByReader?.[i] ?? options.routeLevel ?? options.level ?? "viewer", rights: options.rightsByReader?.[i] ?? options.rights ?? ["investigate"], clearance: options.clearance ?? 1 })),
    world: pictureWorld,
    push: (frame) => push(frame),
  });
  // The metric routes (GG4i2), only where a case asks for them: the other cases' calls go on as before.
  const metrics = options.metrics ? metricsFixture({ caseId: CASE, tokens, metrics: options.metrics }) : undefined;
  // The resolution routes (GG4i3), only where a case asks for them; a change sends every open stream the real live push's marker, and
  // each reader's snapshot is theirs at the case's threshold now, on the first frame and on a resync with no last sequence.
  const resolution = options.resolution ? resolutionFixture({ caseId: CASE, tokens, resolution: options.resolution, push }) : undefined;
  // The manual link and split (GG2h3): every reader's items are the case's (the snapshots' and the hidden ones); each reader's own hidden
  // ones are refused as the route refuses them. After a write, a fresh sync is answered with `after` where the case gives one.
  let written = false;
  const caseItems = [...new Set([...snapshots.flatMap((s) => ((s as { nodes?: { id: string }[] }).nodes ?? []).map((n) => n.id)), ...(options.manual?.hidden ?? [])])];
  const manual = manualFixture({
    caseId: CASE,
    readers: tokens.map((token, i) => ({ token, level: options.levelsByReader?.[i] ?? options.routeLevel ?? options.level ?? "viewer", rights: options.rightsByReader?.[i] ?? options.rights ?? ["investigate"], hidden: options.manual?.hidden ?? [] })),
    items: () => caseItems,
    // C-2309: the pairs a scored SAME_AS joins in the snapshots, which *Confirm* acts on.
    joined: () => snapshots.flatMap((s) => ((s as { edges?: { type?: string; source?: string; target?: string }[] }).edges ?? []).filter((e) => e.type === "SAME_AS" && typeof e.source === "string" && typeof e.target === "string").map((e) => [e.source as string, e.target as string] as [string, string])),
    push: (frame) => {
      written = true;
      push(frame);
    },
  });
  // The Ask & Chat routes (GA1e), only where a case asks for them: the case's conversation and an answer's add are the ask fixture's,
  // over its world held at this case's id, each reader the world's senior (an Editor who may ask).
  const asking = options.ask ? await askConduit({ world: { ...options.ask, case_id: CASE }, readers: tokens.map((token) => ({ token, key: "senior" })) }) : undefined;
  const state: LiveServer = {
    base: "",
    streams: [],
    refused: 0,
    storeDown: false,
    tokens,
    accepted: async (count) => {
      for (let i = 0; i < 200 && state.streams.length < count; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
      if (state.streams.length < count) throw new Error(`only ${state.streams.length} streams were accepted, not ${count}`);
    },
    writes: writes.calls,
    push,
    world,
    batchCalls: batch.calls,
    caseCalls: http.calls,
    batchWorld,
    inspectorCalls: inspector.calls,
    inspectorWrites: inspector.writes,
    chartCalls: chart.calls,
    chartLedger: chart.ledger,
    paths,
    pictureCalls: pictures.calls,
    pictureWorld,
    manualCalls: manual.calls,
    metricsCalls: metrics?.calls ?? [],
    metrics: metrics?.state ?? { membership: "main" },
    resolutionCalls: resolution?.calls ?? [],
    resolution: resolution?.state ?? { stored: null },
    askCalls: asking?.calls ?? [],
  };
  const front = createServer((req, res) => {
    // Batch 7 (R68): a case's own answers for another page reached from the graph (the case map's "the graph now"), tried first.
    if (options.answer?.(req, res, tokens) === true) return;
    // The picture routes and the handling scheme are the picture fixture's (GG2h1); it reads the body itself.
    if (isPicturePath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) return pictures.handle(req, res);
    // The manual link and split are the manual fixture's (GG2h3).
    if (isManualPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => manual.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    // The conversation and an answer's add are the ask fixture's (GA1e), when the case gave it a world.
    if (asking && new RegExp(`^/v1/investigations/${CASE}/(questions|working-set/add-by-ids|models/engines)$`).test(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const target = new URL(asking.url);
      const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      onward.on("error", () => dropped(res));
      req.pipe(onward);
      return;
    }
    // The inspector's reads are the inspector fixture's (GG3d1).
    if (inspector.handle(req, res)) return;
    // The batch and add-by-identifiers routes are the batch fixture's (GG2f2).
    if (isBatchPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void batch.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    // The pathfinder's route is its own fixture's (GG4g2).
    if (paths && /^\/v1\/investigations\/[^/]+\/paths$/.test(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const target = new URL(paths.url);
      const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      });
      onward.on("error", () => dropped(res));
      req.pipe(onward);
      return;
    }
    // The metric routes are the metrics fixture's (GG4i2), when the case gave it a world.
    if (metrics && isMetricsPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void metrics.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    // The resolution routes are the resolution fixture's (GG4i3), when the case gave it a world.
    if (resolution && isResolutionPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void resolution.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    // The export and its threshold are the chart fixture's (AE3).
    if (isChartPath(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void chart.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    // Batch 8 (R50 D): the timeline's histogram, when the case gives one, with the route's refusals.
    if (options.histogram && req.method === "POST" && (req.url ?? "").split("?")[0] === "/v1/analytics/histogram") {
      const histogram = options.histogram;
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const send = (status: number, body: unknown): void => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(body));
        };
        const token = String(req.headers["authorization"] ?? "").replace(/^Bearer /, "");
        if (!tokens.includes(token)) return send(401, { detail: "Not authenticated" });
        let body: { filter?: { investigation_scope?: unknown }; bucketing?: unknown } = {};
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as typeof body;
        } catch {
          return send(422, { detail: [{ msg: "JSON decode error" }] });
        }
        if (body.filter?.investigation_scope !== CASE) return send(404, { detail: "Not Found" });
        if (body.bucketing === "fixed_interval") return send(200, histogram.day);
        if (body.bucketing === "weekday_hour") return send(200, histogram.week);
        return send(422, { detail: [{ msg: "Input should be 'fixed_interval', 'weekday_hour' or 'categorical'", loc: ["body", "bucketing"] }] });
      });
      return;
    }
    // The working-set routes are the expansion fixture's (GG2f1a); every other path is the cases fixture's.
    if (/^\/v1\/(ontology$|analytics\/first-seen$|investigations\/[^/]+\/(expand|expand\/preview|links-among|nodes|suppression-marks|nodes\/[^/]+\/suppression-mark)$)/.test(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""))) {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => void writes.handle(req, res, Buffer.concat(chunks).toString("utf8")));
      return;
    }
    const target = new URL(http.url);
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    onward.on("error", () => dropped(res));
      req.pipe(onward);
  });
  front.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const header = String(req.headers["authorization"] ?? "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const path = (req.url ?? "").split("?")[0];
    const refuse = state.storeDown || !tokens.includes(token) || path !== `/v1/investigations/${CASE}/stream`;
    if (refuse) {
      // As uvicorn answers a close before accept: HTTP 403, empty body, no close code, no reason.
      state.refused += 1;
      socket.on("error", () => undefined);
      socket.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const stream: Stream = { socket: ws, bearer: token, sent: [] };
      state.streams.push(stream);
      // A browser that leaves the page (a save's reload) resets its socket; ws then emits "error", which with no listener is
      // thrown in this test process and fails the case though the page did nothing wrong (IK6 in CI run 47090313947).
      ws.on("error", () => undefined);
      ws.on("message", (data) => {
        const text = data.toString("utf8");
        stream.sent.push(text);
        // The first frame of a connection asks to sync: the person's own snapshot answers it, as `WorkingSetService.sync` does.
        if (resolution) {
          // GG4i3: the reader's own snapshot at the case's threshold now, numbered as the stream stands, on the first frame and on a
          // resync with no last sequence (`requestResync(null)`), as `sync` answers both.
          let asked: unknown;
          try {
            asked = JSON.parse(text);
          } catch {
            asked = undefined;
          }
          const fresh = stream.sent.length === 1 || (typeof asked === "object" && asked !== null && (asked as Record<string, unknown>)["last_acknowledged_seq"] === null);
          if (fresh) ws.send(JSON.stringify({ ...resolution.snapshotFor(tokens.indexOf(token)), seq }));
          return;
        }
        if (stream.sent.length === 1 && options.snapshotOnOpen !== false) ws.send(JSON.stringify(snapshots[tokens.indexOf(token)]));
        // GG2h3: after a manual write, the stream's marker asks the page for a fresh sync, answered with the case's `after` snapshot.
        else if (written && options.manual?.after && /"last_acknowledged_seq":null/.test(text)) ws.send(JSON.stringify({ ...(options.manual.after[tokens.indexOf(token)] as object), seq: seq + 1 }));
      });
    });
  });
  await new Promise<void>((resolve) => front.listen(0, ORIGIN_HOST, resolve));
  const frontUrl = `http://${ORIGIN_HOST}:${(front.address() as AddressInfo).port}`;
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  let next = 0;
  // The page's own origin must be the deployment's (the proxy's `Origin` check): the service listens on a port the test learns only once
  // it has started, so it is started on a port found free first.
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, ORIGIN_HOST, resolve));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: String(port),
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: frontUrl,
      OSPREY_PAGES_PUBLIC_ORIGIN: `http://${ORIGIN_HOST}:${port}`,
    },
    io,
    {
      store: new MemorySessionStore(),
      host: ORIGIN_HOST,
      assets,
      identityProvider: {
        async signIn() {
          const token = tokens[next % tokens.length] as string;
          next += 1;
          return { subject: `sub-live-${next}`, displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  state.base = `http://${ORIGIN_HOST}:${running.port}`;
  try {
    await run(state);
  } finally {
    for (const client of wss.clients) client.terminate();
    await running.stop();
    await new Promise<void>((resolve) => {
      front.close(() => resolve());
      front.closeAllConnections();
    });
    await http.stop();
    await paths?.stop();
    await asking?.stop();
  }
}

export async function openLive(page: Page, base: string, path = LIVE_PATH): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}

/** The owner's look at 17:08, item 4: a tool under the toolbar's More, found whether More is open or not. */
export const moreTool = (page: Page, action: string): Locator => page.locator(`details.live-graph__more button[data-action="${action}"]`);

/** Opens the toolbar's More as a reader does by keyboard (its summary focused, Enter), if it is closed; waits until it is open. */
export async function openMore(page: Page): Promise<void> {
  const more = page.locator("details.live-graph__more");
  if (await more.evaluate((el) => (el as HTMLDetailsElement).open)) return;
  await focusThenEnter(page, more.locator("summary"));
  await more.locator(".live-graph__more-items").waitFor({ state: "visible" });
}

/** The graph's ready mark (`modules/graph/index.ts`, `READY_ATTRIBUTE`). */
export const READY = '#graph[data-graph-state="ready"]';

/** A second reader in a context of their own (their own session cookie). */
export async function secondReader(context: BrowserContext): Promise<Page> {
  return context.newPage();
}
