/**
 * Exporting the chart from the case's live graph page (slice AE3; scenario AS33 to AS42 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written
 * first). `tests/glass_trees/test_govuk_assessment_scenario.py` holds the scenario and this file in step.
 *
 * The module's own logic (`modules/graph/liveChart.ts`) runs here against the fixture's gate (`chartConduit.ts`, which refuses as the
 * export route does, in its order), over plain servers of this file's own, with each reader's own store built from their own stream
 * frame. The capture (`modules/graph/liveChartCapture.ts`) runs with a fake renderer: its `toBlob` counts each capture, and the
 * compositing records each line it writes, so a case can say no picture was taken. The real capture, with real Sigma and the real
 * `@sigma/export-image` in a browser, is `chart-export.spec.ts`'s (AS39); the keyboard, `keyboard/live-graph.spec.ts`'s (AS41).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { chartMarkFields, chartWatermarkText, createWorkingSet, readPngTextChunks } from "@ospreyflow/glass-shared";
import type { ExportMark, WorkingSetGraph } from "@ospreyflow/glass-shared";

import { CHART_WORDS, chartCalls, chartItemsOf, chartOffered, exportChart } from "../../modules/graph/liveChart.js";
import type { ChartDeps, Override } from "../../modules/graph/liveChart.js";
import { captureChartImage } from "../../modules/graph/liveChartCapture.js";
import type { CaptureParts } from "../../modules/graph/liveChartCapture.js";
import { ASSESSMENT_WORDS } from "../../server/views/assessmentWords.js";
import { EDITOR_NEEDED, chartFixture, exportedAt } from "./chartConduit.js";
import type { ChartMarking, ChartReader, ChartWorld } from "./chartConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "c-supply";
const at = "2026-01-01T00:00:00Z";
const handlingOf = (classification: ChartMarking, code = "P") => ({ classification, handling_code: code, originator: "u", owning_unit: "u" });
const nodeOf = (id: string, type: string, name: string, classification: ChartMarking = "OFFICIAL", code = "P") => ({
  id,
  type,
  properties: { name },
  provenance: { state: "asserted", sources: [], first_seen: at },
  handling: handlingOf(classification, code),
  audit: { created_at: at, created_by: "loader" },
});
const edgeOf = (id: string, type: string, source: string, target: string, handling: Record<string, unknown> = handlingOf("OFFICIAL")) => ({
  id,
  type,
  source,
  target,
  provenance: { state: "asserted", sources: [], first_seen: at },
  handling,
  audit: { created_at: at, created_by: "loader" },
});

/** A link's handling with fields the page must carry untouched, in an order of the stream's own. */
const ODD_HANDLING = { owning_unit: "u", originator: "u", handling_code: "P", classification: "OFFICIAL-SENSITIVE", caveats: ["SUPPLY"], releasable_to: [] };

/** The higher reader's stream: three suppliers' items and two links, one above the lower reader. */
const HIGH_FRAME = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("s1", "Organisation", "Northgate Supplies Ltd"), nodeOf("o1", "Order", "Order 4471"), nodeOf("d1", "Delivery", "Delivery 88", "SECRET")],
  edges: [edgeOf("e1", "PLACED", "s1", "o1", ODD_HANDLING), edgeOf("e2", "FULFILLED_BY", "o1", "d1", handlingOf("SECRET"))],
};
/** The lower reader's stream: what the store sends them, without the item above them. */
const LOW_FRAME = { seq: 1, op: "snapshot", withheld: true, nodes: HIGH_FRAME.nodes.slice(0, 2), edges: HIGH_FRAME.edges.slice(0, 1) };

const WORLD: ChartWorld = { marking: { s1: "OFFICIAL", o1: "OFFICIAL", d1: "SECRET" } };

function storeOf(frame: unknown): WorkingSetGraph {
  const working = createWorkingSet();
  working.store.getState().applyDelta(frame as never);
  return working.graph;
}

// A real, valid 1x1 PNG: what the fake renderer's `toBlob` and the compositing canvas give back.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

/** The fake renderer: counts its captures and records each line written on the picture. */
function fakeRenderer() {
  const record = { toBlob: 0, lines: [] as string[], inks: [] as string[], grounds: [] as string[] };
  const parts: CaptureParts = {
    toBlob: async (_renderer, options) => {
      record.toBlob += 1;
      record.grounds.push(options.backgroundColor);
      return new Blob([PNG.slice().buffer], { type: "image/png" });
    },
    bitmapOf: async () => ({ width: 640, height: 480 }),
    canvasOf: () => {
      const ctx = { font: "", fillStyle: "", textAlign: "left" as CanvasTextAlign, textBaseline: "top" as CanvasTextBaseline, drawImage: () => undefined, fillText: (text: string) => void record.lines.push(text) };
      return {
        getContext: () => new Proxy(ctx, { set: (t, k, v) => { if (k === "fillStyle") record.inks.push(String(v)); return Reflect.set(t, k, v); } }),
        convertToBlob: async () => new Blob([PNG.slice().buffer], { type: "image/png" }),
      };
    },
  };
  return { record, parts };
}

const LOOK = { ink: "#0b0c0c", ground: "#f3f2f1" };

interface Fixture {
  base: string;
  fixture: ReturnType<typeof chartFixture>;
}
const servers: { close(): void }[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

async function gate(readers: ChartReader[], world: ChartWorld = WORLD): Promise<Fixture> {
  const fixture = chartFixture({ caseId: CASE, readers, world });
  const rights = new Map(readers.map((r) => [r.token, r.rights ?? ["investigate"]]));
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      // `GET /v1/me/rights` is the cases fixture's on the page; answered here as it answers.
      if (req.url === "/v1/me/rights") {
        const token = String(req.headers["authorization"] ?? "").slice(7);
        res.writeHead(200, { "Content-Type": "application/json" });
        return void res.end(JSON.stringify({ rights: rights.get(token) ?? [] }));
      }
      fixture.handle(req, res, Buffer.concat(chunks).toString("utf8"));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, fixture };
}

/** What the page service's forwarder does for the module: the page's own path, the person's bearer added on the server. */
const forwarderFor = (base: string, token: string) => (url: string, init: RequestInit) =>
  fetch(`${base}${url}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });

function depsFor(f: Fixture, token: string, graph: WorkingSetGraph, mayOverride = false) {
  const renderer = fakeRenderer();
  const downloads: { blob: Blob; name: string }[] = [];
  const deps: ChartDeps = {
    calls: chartCalls(CASE, "page-token", forwarderFor(f.base, token)),
    items: () => chartItemsOf(graph),
    capture: (mark: ExportMark) => captureChartImage({} as never, mark, LOOK, renderer.parts),
    download: (blob, name) => void downloads.push({ blob, name }),
    mayOverride,
  };
  return { deps, renderer, downloads };
}

const exports = (f: Fixture) => f.fixture.calls.filter((c) => c.method === "POST" && c.path.endsWith("/export"));

describe("exporting the chart from the live graph (scenario AS, AE3)", () => {
  it("AS33: two readers of different clearance: each POST's items are exactly that reader's own store, each picture captured from their own canvas", async () => {
    const f = await gate([
      { token: "t-high", level: "editor", rights: ["investigate", "export"], clearance: "SECRET" },
      { token: "t-low", level: "editor", rights: ["investigate", "export"], clearance: "OFFICIAL-SENSITIVE" },
    ]);
    const high = storeOf(HIGH_FRAME);
    const low = storeOf(LOW_FRAME);
    const a = depsFor(f, "t-high", high);
    const b = depsFor(f, "t-low", low);
    expect((await exportChart(a.deps)).kind).toBe("exported");
    expect((await exportChart(b.deps)).kind).toBe("exported");
    const [first, second] = exports(f);
    expect(first?.token).toBe("t-high");
    expect(second?.token).toBe("t-low");
    const sent = (call: typeof first) => (JSON.parse(call?.body ?? "{}") as { items: { id: string }[] }).items;
    expect(sent(first)).toEqual(chartItemsOf(high));
    expect(sent(second)).toEqual(chartItemsOf(low));
    expect(sent(first).map((i) => i.id)).toEqual(["s1", "o1", "d1", "e1", "e2"]);
    expect(sent(second).map((i) => i.id)).toEqual(["s1", "o1", "e1"]);
    // Each picture is the reader's own canvas's: one capture each, from their own renderer.
    expect([a.renderer.record.toBlob, b.renderer.record.toBlob]).toEqual([1, 1]);
    expect(a.downloads).toHaveLength(1);
    expect(b.downloads).toHaveLength(1);
    // Each picture carries that reader's own mark, as the route answered each.
    const fieldsOf = async (d: { blob: Blob }) => readPngTextChunks(new Uint8Array(await d.blob.arrayBuffer()));
    expect((await fieldsOf(a.downloads[0] as { blob: Blob }))["handling_level"]).toBe("SECRET");
    expect((await fieldsOf(b.downloads[0] as { blob: Blob }))["handling_level"]).toBe("OFFICIAL-SENSITIVE");
  });

  it("AS34: each item's handling is byte for byte the block the stream sent: nothing lowered, defaulted or dropped", async () => {
    const f = await gate([{ token: "t", level: "editor", rights: ["investigate", "export"], clearance: "SECRET" }]);
    const streamed = JSON.parse(JSON.stringify(HIGH_FRAME)) as typeof HIGH_FRAME;
    const { deps } = depsFor(f, "t", storeOf(streamed));
    await exportChart(deps);
    const body = exports(f)[0]?.body ?? "";
    for (const item of [...streamed.nodes, ...streamed.edges]) expect(body).toContain(`"id":"${item.id}","kind":"${"source" in item ? "edge" : "node"}","handling":${JSON.stringify(item.handling)}`);
    expect(body).toContain(JSON.stringify(ODD_HANDLING));
    const items = (JSON.parse(body) as { items: { label: string }[] }).items;
    expect(items.map((i) => i.label)).toEqual(["Organisation: Northgate Supplies Ltd", "Order: Order 4471", "Delivery: Delivery 88", "PLACED edge", "FULFILLED_BY edge"]);
    // The body is the route's: the kind, the items, no judgement, the threshold read from its route; no override field.
    expect(Object.keys(JSON.parse(body) as object)).toEqual(["artefact_kind", "items", "judgement_ids", "resolution_threshold"]);
    expect(JSON.parse(body)).toMatchObject({ artefact_kind: "chart", judgement_ids: [], resolution_threshold: 0.75 });
  });

  it("AS35: no export, or below the Editor gate: not offered; a forged call is refused by the route, said in AE2's words, and nothing is captured", async () => {
    const f = await gate([
      { token: "t-none", level: "editor", rights: ["investigate"] },
      { token: "t-viewer", level: "viewer", rights: ["investigate", "export"] },
      { token: "t-nolevel", level: null, rights: ["investigate", "export"] },
    ]);
    const graph = storeOf(LOW_FRAME);
    const none = depsFor(f, "t-none", graph);
    const viewer = depsFor(f, "t-viewer", graph);
    const nolevel = depsFor(f, "t-nolevel", graph);
    // The offer: a holder of `export` at Editor alone.
    expect(chartOffered(await none.deps.calls.rights(), true)).toBe(false);
    expect(chartOffered(await viewer.deps.calls.rights(), false)).toBe(false);
    expect(chartOffered(await viewer.deps.calls.rights(), true)).toBe(true);
    // The page draws the button hidden, and shows it only on the offer.
    expect(read(PAGES_DIR, "tree-govuk", "live-graph.njk")).toMatch(/<button type="button" class="govuk-button govuk-button--secondary" data-action="export-chart" hidden>\{\{ words.exportChart \}\}<\/button>/);
    // Forged: the route refuses, the page says so in AE2's words, and no picture is taken.
    expect(await exportChart(none.deps)).toEqual({ kind: "refused", says: CHART_WORDS.notYours });
    expect(await exportChart(viewer.deps)).toEqual({ kind: "refused", says: ASSESSMENT_WORDS.editorOnly });
    expect(await exportChart(nolevel.deps)).toEqual({ kind: "refused", says: CHART_WORDS.notYours });
    expect(f.fixture.calls.filter((c) => c.path.endsWith("/export")).map((c) => c.token)).toEqual(["t-none", "t-viewer"]);
    expect([none, viewer, nolevel].map((d) => d.renderer.record.toBlob)).toEqual([0, 0, 0]);
    expect([none, viewer, nolevel].map((d) => d.downloads.length)).toEqual([0, 0, 0]);
    expect(f.fixture.ledger).toHaveLength(0);
    expect(EDITOR_NEEDED).toContain("editor access is needed");
  });

  it("AS36: the gate refuses (export_blocked): the items named in AE2's words, and no capture is made", async () => {
    const f = await gate([{ token: "t", level: "editor", rights: ["investigate", "export", "export_override"], clearance: "SECRET" }], { ...WORLD, gateHides: ["o1"], consult: ["s1"] });
    const { deps, renderer, downloads } = depsFor(f, "t", storeOf(HIGH_FRAME), true);
    const outcome = await exportChart(deps);
    expect(outcome).toEqual({
      kind: "blocked",
      intro: ASSESSMENT_WORDS.blockedHard,
      items: ["Order: Order 4471 — access denied", "Organisation: Northgate Supplies Ltd — consult originator"],
      overridable: false,
      says: null,
    });
    expect(renderer.record.toBlob).toBe(0);
    expect(renderer.record.lines).toEqual([]);
    expect(downloads).toHaveLength(0);
    expect(f.fixture.ledger).toHaveLength(0);
  });

  it("AS37: override_required: a holder of export_override sends the two fields and the chart is captured once; anyone else is told so and nothing is captured", async () => {
    const readers: ChartReader[] = [
      { token: "t-may", level: "editor", rights: ["investigate", "export", "export_override"], clearance: "SECRET" },
      { token: "t-not", level: "editor", rights: ["investigate", "export"], clearance: "SECRET" },
    ];
    const f = await gate(readers, { ...WORLD, consult: ["s1"] });
    const graph = storeOf(HIGH_FRAME);
    const may = depsFor(f, "t-may", graph, true);
    const not = depsFor(f, "t-not", graph, false);
    const first = await exportChart(may.deps);
    expect(first).toEqual({ kind: "blocked", intro: ASSESSMENT_WORDS.blockedSoft, items: ["Organisation: Northgate Supplies Ltd — consult originator"], overridable: true, says: null });
    expect(may.renderer.record.toBlob).toBe(0);
    // The fields checked first: nothing is sent while either is empty or too long.
    const before = exports(f).length;
    expect((await exportChart(may.deps, { justification: " ", originator_reference: "REF-1" })).kind).toBe("problems");
    expect((await exportChart(may.deps, { justification: "x".repeat(2001), originator_reference: "REF-1" })).kind).toBe("problems");
    expect((await exportChart(may.deps, { justification: "Agreed with the originator.", originator_reference: "R".repeat(201) })).kind).toBe("problems");
    expect(exports(f).length).toBe(before);
    const override: Override = { justification: "Agreed with the originator by telephone.", originator_reference: "ORIG-2026-114" };
    const second = await exportChart(may.deps, override);
    expect(second.kind).toBe("exported");
    expect(JSON.parse(exports(f).at(-1)?.body ?? "{}")).toMatchObject({ artefact_kind: "chart", ...override });
    expect(may.renderer.record.toBlob).toBe(1);
    expect(may.downloads).toHaveLength(1);
    // Anyone else: the items, and that someone who may override must export it; no capture.
    expect(await exportChart(not.deps)).toEqual({ kind: "blocked", intro: ASSESSMENT_WORDS.blockedSoft, items: ["Organisation: Northgate Supplies Ltd — consult originator"], overridable: true, says: ASSESSMENT_WORDS.overrideNotYours });
    expect(not.renderer.record.toBlob).toBe(0);
    expect(f.fixture.ledger.map((l) => [l.token, l.justification_given, l.originator_reference_given])).toEqual([["t-may", true, true]]);
  });

  it("AS38: the watermark is chartWatermarkText of the route's mark, and the downloaded picture's chunks are chartMarkFields of it", async () => {
    const f = await gate([{ token: "t", level: "editor", rights: ["investigate", "export"], clearance: "SECRET" }]);
    const { deps, renderer, downloads } = depsFor(f, "t", storeOf(HIGH_FRAME));
    const outcome = await exportChart(deps);
    const mark: ExportMark = { osprey_mark: "OspreyFlow", investigation_id: CASE, exported_at: exportedAt(1), resolution_threshold: 0.75, handling_level: "SECRET" };
    expect(renderer.record.lines).toEqual([chartWatermarkText(mark)]);
    expect(renderer.record.inks).toEqual([LOOK.ink]);
    expect(renderer.record.grounds).toEqual([LOOK.ground]);
    const download = downloads[0] as { blob: Blob; name: string };
    const bytes = new Uint8Array(await download.blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(readPngTextChunks(bytes)).toEqual(chartMarkFields(mark));
    expect(download.blob.type).toBe("image/png");
    expect(download.name).toBe(`osprey-chart-${CASE}-2026-11-29T10-00-01-123456Z.png`);
    expect(outcome).toEqual({ kind: "exported", name: download.name, says: CHART_WORDS.exported(download.name) });
  });

  it("AS39: the real capture is the browser spec's, with real Sigma and the real @sigma/export-image, and nothing in it stands in for toBlob", () => {
    const spec = read(PAGES_DIR, "test", "govuk", "chart-export.spec.ts");
    expect(spec).toMatch(/\btest\(\s*"AS39: /);
    expect(spec).toContain("readPngTextChunks");
    expect(spec).toContain('waitForEvent("download")');
    for (const fake of ["addInitScript", "toBlob", "page.route(", "context.route("]) expect(spec).not.toContain(fake);
    // The page captures through the real library, imported by name.
    expect(read(PAGES_DIR, "modules", "graph", "liveChartCapture.ts")).toContain('await import("@sigma/export-image")');
  });

  it("AS40: @sigma/export-image resolves to the one version the page service pins (one front end since 0.7.5 slice D3)", () => {
    const pinned = (JSON.parse(read(PAGES_DIR, "package.json")) as { devDependencies: Record<string, string> }).devDependencies["@sigma/export-image"];
    expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
    const check = join(CORE, "scripts", "same_drawing_versions_check.mjs");
    expect(execFileSync("node", [check, CORE], { encoding: "utf8" })).toContain("PASS");
    // The lock holds the package once, at the pinned version, wherever npm placed it (the page service's own folder, or the root).
    const lock = JSON.parse(read(CORE, "package-lock.json")) as { packages: Record<string, { version?: string }> };
    const copies = Object.entries(lock.packages).filter(([key]) => key.endsWith("node_modules/@sigma/export-image"));
    expect(copies.map(([, entry]) => entry.version)).toEqual([pinned]);
    // Red: the same lock with a copy of the renderer nested under the plugin, at another version, is two versions of sigma in one
    // front end (the plugin would draw with a renderer the page never made), which the check refuses (the scratch copy is all it reads).
    const scratch = mkdtempSync(join(tmpdir(), "ae3-i20-"));
    try {
      mkdirSync(join(scratch, "apps", "pages"), { recursive: true });
      const [key] = copies[0] as [string, { version?: string }];
      lock.packages[`${key}/node_modules/sigma`] = { version: "3.0.3" };
      writeFileSync(join(scratch, "package-lock.json"), JSON.stringify(lock));
      copyFileSync(join(PAGES_DIR, "VERSION_WINDOW.yaml"), join(scratch, "apps", "pages", "VERSION_WINDOW.yaml"));
      let said = "";
      try {
        execFileSync("node", [check, scratch], { encoding: "utf8", stdio: "pipe" });
      } catch (error) {
        said = String((error as { stdout?: string }).stdout ?? "");
      }
      expect(said).toContain("FAIL");
      expect(said).toContain("@sigma/export-image");
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });

  it("AS41: the button is a plain button in the tab order, and the keyboard walk exports the chart by keys alone", () => {
    const template = read(PAGES_DIR, "tree-govuk", "live-graph.njk");
    const button = /<button[^>]*data-action="export-chart"[^>]*>/.exec(template)?.[0] ?? "";
    expect(button).toContain('type="button"');
    expect(button).not.toContain("tabindex");
    const walk = read(PAGES_DIR, "test", "govuk", "keyboard", "live-graph.spec.ts");
    expect(walk).toMatch(/\btest\(\s*"AS41: /);
    expect(walk).toContain('waitForEvent("download")');
  });

  it("AS42: the assessment-export row has the route /cases/assessment, which the tree's route list holds", () => {
    const functions = read(PAGES_DIR, "FUNCTIONS.yaml");
    const row = /- id: assessment-export\n((?: {4}.*\n)+)/.exec(functions)?.[1] ?? "";
    expect(row).toContain('route: "/cases/assessment"');
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/assessment$/m);
  });
});
