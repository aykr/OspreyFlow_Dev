// The map's way through the page service (slice GG5b1; ADR-152 decisions 5, 8 and 9; spec/08 Scenario MP): the map module
// `buildDrawingModule("map")` builds, on a page the real page service serves, draws its basemap read by range through the real
// forwarder, its labels from the real glyph route and its tiles in MapLibre's own worker served as a same-origin `.js`, under the
// page service's one policy, unchanged, in Chromium and WebKit. `mapModuleServer.ts` has what is real and what is synthetic.
//
// For each page this records (as GG5a's `map.spec.ts` does, and for the same reasons):
//   (a) every `securitypolicyviolation`, in the document by an init script that listens before any of the page's own script,
//       and in each worker once it has started (a worker cannot be given a listener before its own first line here, since its
//       file is the build's, unchanged; GG5a's spec holds that case with a recorder ahead of MapLibre's bytes); and every refusal
//       the browser wrote to the console;
//   (b) every request whose origin is not the page's own, seen by the browser, and every request that reached the other origin;
//   (c) the container's `data-map-state` reaching `ready`, the archive read by range through the forwarder (206s), the glyph range
//       read from the glyph route, and the canvas showing the water and land cover drawn from the archive's tiles and the label's
//       text in its own token colour.
// `failures()` turns a record into what is wrong; the real page has nothing wrong. Each planted fault the brief names (rule 15)
// was run against this spec and named by it; the away report has the runs.
//
//   npm run test:csp --workspace apps/pages -- map-module.spec.ts
import { expect, test } from "@playwright/test";
import type { Page, Worker } from "@playwright/test";

import { COLOURS, FONT, LABEL_COLOUR, PROVIDER, startModuleServer } from "./mapModuleServer.js";
import type { ModuleServer, Served, WorkerCase } from "./mapModuleServer.js";

interface Violation {
  where: string;
  directive: string;
  blocked: string;
}

interface Run {
  state: string;
  refused: string;
  violations: Violation[];
  unreadWorkers: string[];
  consoleRefusals: string[];
  outside: string[];
  reachedElsewhere: string[];
  pageErrors: string[];
  workers: string[];
  served: Served[];
  policy: string;
  drawn: { water: number; landcover: number; label: number };
  labelFeatures: number;
}

const READY_MS = 15_000;
const DRAWN_MS = 6_000;
/** Enough pixels of a colour to be drawn, not an edge's antialiasing. */
const DRAWN = 200;

let server: ModuleServer;
test.beforeAll(async () => {
  server = await startModuleServer();
});
test.afterAll(async () => {
  await server?.close();
});

interface InBrowser {
  __CSP__?: Violation[];
  __MAP_REFUSED__?: string;
  __MAP__?: {
    once(event: "render", listener: () => void): unknown;
    triggerRepaint(): void;
    getCanvas(): HTMLCanvasElement;
    queryRenderedFeatures(options: { layers: string[] }): unknown[];
  };
  addEventListener(type: "securitypolicyviolation", listener: (e: { effectiveDirective: string; violatedDirective: string; blockedURI: string }) => void): void;
}

/** Installed in the document before its own script runs, and in each worker once it is there. Its own source text, nothing outside. */
function recordViolations(where: string): void {
  const scope = globalThis as unknown as InBrowser;
  if (scope.__CSP__) return;
  const seen: Violation[] = [];
  scope.__CSP__ = seen;
  scope.addEventListener("securitypolicyviolation", (e) => {
    seen.push({ where, directive: e.effectiveDirective || e.violatedDirective, blocked: e.blockedURI });
  });
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

const isNetwork = (url: string): boolean => !url.startsWith("data:") && !url.startsWith("blob:") && !url.startsWith("about:");

/** The canvas's pixels of each colour, read inside a `render` (a WebGL canvas is cleared once presented). In the browser, by a
 * 2D canvas the page makes: no screenshot, whose added `<style>` the policy would refuse in WebKit (GG5a, measured). */
async function coloursDrawn(page: Page): Promise<{ water: number; landcover: number; label: number }> {
  const targets = { water: COLOURS.water, landcover: COLOURS.landcover, label: LABEL_COLOUR };
  return page.evaluate(
    (wanted) =>
      new Promise<{ water: number; landcover: number; label: number }>((done) => {
        const map = (globalThis as unknown as InBrowser).__MAP__!;
        map.once("render", () => {
          const source = map.getCanvas();
          const copy = document.createElement("canvas");
          copy.width = source.width;
          copy.height = source.height;
          const context = copy.getContext("2d")!;
          context.drawImage(source, 0, 0);
          const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
          const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
          const counts = { water: 0, landcover: 0, label: 0 };
          const colours = Object.entries(wanted).map(([name, hex]) => [name, rgb(hex)] as const);
          for (let i = 0; i < pixels.length; i += 4) {
            for (const [name, [r, g, b]] of colours) {
              if (Math.abs(pixels[i]! - r!) <= 3 && Math.abs(pixels[i + 1]! - g!) <= 3 && Math.abs(pixels[i + 2]! - b!) <= 3) counts[name as keyof typeof counts]++;
            }
          }
          done(counts);
        });
        map.triggerRepaint();
      }),
    targets,
  );
}

async function openMap(page: Page, workerCase: WorkerCase): Promise<Run> {
  const servedBefore = server.served.length;
  const elsewhereBefore = server.reachedElsewhere.length;
  const outside: string[] = [];
  const consoleRefusals: string[] = [];
  const pageErrors: string[] = [];
  const workers: Worker[] = [];
  await page.addInitScript(recordViolations, "document");
  page.on("worker", (worker) => {
    workers.push(worker);
    worker.on("console", (m) => {
      if (/content security policy|refused to/i.test(m.text())) consoleRefusals.push(`[worker] ${m.text()}`);
    });
    void worker.evaluate(recordViolations, "worker").catch(() => undefined);
  });
  page.on("console", (m) => {
    if (/content security policy|refused to/i.test(m.text())) consoleRefusals.push(`[document] ${m.text()}`);
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (req) => {
    if (isNetwork(req.url()) && originOf(req.url()) !== server.origin) outside.push(req.url());
  });
  // Through the front proxy, as a deployment's browser reaches the service: TLS ended there and said so. Anything bound for a
  // third origin is refused; the other origin is let through only so that its own server can witness it (b).
  await page.context().route("**/*", async (route) => {
    const url = route.request().url();
    if (originOf(url) === server.origin) await route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } });
    else if (originOf(url) === server.elsewhere) await route.continue();
    else await route.abort("blockedbyclient");
  });

  await page.goto(`${server.origin}/session/sign-in`);
  const response = await page.goto(server.pageUrl(workerCase));
  const policy = (await response?.headerValue("content-security-policy")) ?? "";
  await page.waitForFunction(() => ["ready", "error", "refused"].includes(document.getElementById("map")?.getAttribute("data-map-state") ?? ""), undefined, { timeout: READY_MS }).catch(() => undefined);
  const state = await page.evaluate(() => document.getElementById("map")?.getAttribute("data-map-state") ?? "");
  const refused = await page.evaluate(() => (globalThis as unknown as InBrowser).__MAP_REFUSED__ ?? "");
  let drawn = { water: 0, landcover: 0, label: 0 };
  let labelFeatures = 0;
  if (state === "ready") {
    const until = Date.now() + DRAWN_MS;
    do {
      drawn = await coloursDrawn(page);
      if (drawn.water >= DRAWN && drawn.landcover >= DRAWN && drawn.label >= DRAWN) break;
      await page.waitForTimeout(250);
    } while (Date.now() < until);
    labelFeatures = await page.evaluate(() => (globalThis as unknown as InBrowser).__MAP__!.queryRenderedFeatures({ layers: ["place-label"] }).length);
  }
  await page.waitForTimeout(500);
  const violations = await page.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? []);
  const unreadWorkers: string[] = [];
  for (const worker of workers) {
    try {
      const inWorker = await worker.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? null);
      if (inWorker === null) unreadWorkers.push(worker.url());
      else violations.push(...inWorker);
    } catch {
      unreadWorkers.push(worker.url());
    }
  }
  return {
    state,
    refused,
    violations,
    unreadWorkers,
    consoleRefusals,
    outside,
    reachedElsewhere: server.reachedElsewhere.slice(elsewhereBefore),
    pageErrors,
    workers: workers.map((w) => w.url()),
    served: server.served.slice(servedBefore),
    policy,
    drawn,
    labelFeatures,
  };
}

const LOCAL_SOURCE = `/v1/map/local-source/${PROVIDER}`;
const GLYPHS = `/assets/pages/glyphs/${encodeURIComponent(FONT)}/0-255.pbf`;

/** Everything wrong with a run of the real page, in words. */
function failures(run: Run): string[] {
  const out: string[] = [];
  if (run.state !== "ready") out.push(`the map's state is ${JSON.stringify(run.state)}, not ready${run.refused ? `: ${run.refused}` : ""}`);
  for (const v of run.violations) out.push(`policy violation: ${v.directive} refused ${v.blocked || "(no address)"} in the ${v.where}`);
  for (const text of run.consoleRefusals) out.push(`refused, on the console: ${text}`);
  for (const url of new Set([...run.outside, ...run.reachedElsewhere])) out.push(`request to another origin: ${url}`);
  for (const message of run.pageErrors) out.push(`page error: ${message}`);
  const ranged = run.served.filter((s) => s.path === LOCAL_SOURCE && s.method === "GET");
  if (ranged.length === 0) out.push("the archive was not read through the forwarder");
  for (const s of ranged) if (s.status !== 206 || !s.range) out.push(`an archive read that was not ranged: ${s.status} ${s.range ?? "(no range)"}`);
  if (!run.served.some((s) => s.path === GLYPHS && s.status === 200 && s.type === "application/x-protobuf")) out.push(`the label's glyphs were not read from the glyph route: ${run.served.filter((s) => s.path.includes("glyphs")).map((s) => `${s.path} ${s.status} ${s.type}`).join("; ") || "none asked for"}`);
  if (run.drawn.water < DRAWN) out.push(`no water drawn from the archive's tiles (${run.drawn.water} pixels)`);
  if (run.drawn.landcover < DRAWN) out.push(`no land cover drawn from the archive's tiles (${run.drawn.landcover} pixels)`);
  if (run.drawn.label < DRAWN) out.push(`no label drawn in its colour (${run.drawn.label} pixels)`);
  if (run.labelFeatures === 0) out.push("the label layer placed nothing");
  return out;
}

/** MapLibre's own pool (`util/worker_pool.ts`): one worker, except on Safari's engine, where it is half the machine's cores,
 * at least one and at most three. The module sets no count of its own. */
function expectWorkerPool(run: Run, browserName: string): void {
  expect(run.workers.length).toBeGreaterThanOrEqual(1);
  expect(run.workers.length).toBeLessThanOrEqual(browserName === "webkit" ? 3 : 1);
}

test.describe("the map module through the page service (GG5b1)", () => {
  test("MP15: the module reaches ready, with the basemap read by range through the forwarder and drawn, and the label drawn from the glyph route", async ({ page }) => {
    const run = await openMap(page, "self");
    expect(failures(run)).toEqual([]);
    // Every archive read reached the Conduit as a range, with the person's bearer and not the browser's cookie.
    const reads = server.conduit.seen.filter((s) => s.path === LOCAL_SOURCE);
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) {
      expect(read.headers["range"]).toMatch(/^bytes=\d+-\d+$/);
      expect(String(read.headers["authorization"])).toMatch(/^Bearer /);
      expect(read.headers["cookie"]).toBeUndefined();
    }
  });

  test("MP16: the worker is MapLibre's file from the page's own origin, served as .js, under worker-src 'self'", async ({ page, browserName }) => {
    const run = await openMap(page, "self");
    expect(failures(run)).toEqual([]);
    expect(run.policy).toContain("worker-src 'self'");
    expectWorkerPool(run, browserName);
    expect([...new Set(run.workers)]).toEqual([`${server.origin}/assets/pages/${server.files.worker}`]);
    const served = run.served.filter((s) => s.path === `/assets/pages/${server.files.worker}`);
    expect(served.length).toBeGreaterThan(0);
    for (const s of served) expect([s.status, s.type]).toEqual([200, "text/javascript; charset=utf-8"]);
  });

  test("MP17: the policy is the page service's own, and nothing in the document or the worker is refused by it", async ({ page, browserName }) => {
    const run = await openMap(page, "self");
    expect(run.policy).toBe(
      "default-src 'self';script-src 'self' " +
        /'nonce-[^']+'/.exec(run.policy)![0] +
        ";style-src 'self' " +
        /'nonce-[^']+'/.exec(run.policy)![0] +
        ";img-src 'self' data:;worker-src 'self';connect-src 'self';frame-src 'none';frame-ancestors 'none';object-src 'none';base-uri 'self';form-action 'self'",
    );
    expect(run.violations).toEqual([]);
    expect(run.consoleRefusals).toEqual([]);
    // The worker's record was read: a worker whose record could not be read is not taken for one refused nothing.
    expect(run.unreadWorkers).toEqual([]);
    expectWorkerPool(run, browserName);
  });

  test("MP18: no request leaves the page's own origin", async ({ page }) => {
    const run = await openMap(page, "self");
    expect(run.outside).toEqual([]);
    expect(run.reachedElsewhere).toEqual([]);
    expect(run.served.length).toBeGreaterThan(0);
  });

  test("MP19: a worker address on another origin is refused by the module in words, and nothing is asked of that origin", async ({ page }) => {
    const run = await openMap(page, "elsewhere");
    expect(run.state).toBe("refused");
    expect(run.refused).toMatch(/the map's worker must be on this page's own origin/);
    expect(run.reachedElsewhere).toEqual([]);
    expect(run.outside).toEqual([]);
    // Named by the verdict the real page is held to: a page that cannot draw is not taken for one that drew.
    expect(failures(run)).toContain(`the map's state is "refused", not ready: ${run.refused}`);
  });
});
