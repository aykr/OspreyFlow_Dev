// The map module with no glyph installed (slice GG5b1, round 2; spec/08 Scenario MP, row MP93): a deployment's state before
// `python -m scripts.fetch_basemap_glyphs` has run, when the folder the renderer mounts into `pages` is empty
// (`harness/render.py`) and every glyph is the page service's own 404. The same real service, build and policy as
// `map-module.spec.ts` (`mapModuleServer.ts`), with a label layer on the basemap's own vector source as well, where the product's
// style has its place labels: if a missing glyph failed its tile, the basemap would not draw. The workspace recorded that on
// 8 October 2026 against its own server (`apps/workspace/src/map/style.ts`, `glyphsServed`); this is what the module does.
//
// MEASURED, MapLibre 6.19.0: a glyph range that cannot be fetched is no map error. MapLibre warns on the console, draws each
// letter itself with a font on the browser's own machine (`src/render/glyph_manager.ts`, `_downloadAndCacheRangePromise`), and
// the map reaches `ready`, basemap and labels drawn. The listed font (Noto Sans) draws them only once its ranges are installed.
//
// WHICH PART FAILS IF IT BREAKS (rule 12): a MapLibre, or a module, that fails the map or its tiles for a missing glyph (the
// state is not `ready`, or no water or land cover is drawn); a glyph route that does not answer a missing range (the map never
// leaves `loading`); a fallback that asks another origin, or one the policy refuses.
//
//   npm run test:csp --workspace apps/pages -- map-module-empty-glyphs.spec.ts
import { expect, test } from "@playwright/test";
import type { Page, Worker } from "@playwright/test";

import { BASEMAP_LABEL_LAYER, COLOURS, FONT, LABEL_COLOUR, PROVIDER, startModuleServer } from "./mapModuleServer.js";
import type { ModuleServer } from "./mapModuleServer.js";

/** Enough pixels of a colour to be drawn, not an edge's antialiasing. */
const DRAWN = 200;

let server: ModuleServer;
test.beforeAll(async () => {
  server = await startModuleServer({ emptyGlyphFolder: true, basemapLabel: true });
});
test.afterAll(async () => {
  await server?.close();
});

interface InBrowser {
  __CSP__?: string[];
  __MAP__?: {
    once(event: "render", listener: () => void): unknown;
    triggerRepaint(): void;
    getCanvas(): HTMLCanvasElement;
    queryRenderedFeatures(options: { layers: string[] }): unknown[];
  };
  addEventListener(type: "securitypolicyviolation", listener: (e: { effectiveDirective: string; blockedURI: string }) => void): void;
}

/** Every refusal by the policy, in the document (before its own script runs) and in each worker once it is there. */
function recordViolations(): void {
  const scope = globalThis as unknown as InBrowser;
  if (scope.__CSP__) return;
  const seen: string[] = [];
  scope.__CSP__ = seen;
  scope.addEventListener("securitypolicyviolation", (e) => seen.push(`${e.effectiveDirective} refused ${e.blockedURI}`));
}

/** The canvas's pixels of each colour, read inside a `render`, as `map-module.spec.ts` reads them. */
async function pixelsOf(page: Page, wanted: Record<string, string>): Promise<Record<string, number>> {
  return page.evaluate(
    (targets) =>
      new Promise<Record<string, number>>((done) => {
        const map = (globalThis as unknown as InBrowser).__MAP__!;
        map.once("render", () => {
          const source = map.getCanvas();
          const copy = document.createElement("canvas");
          copy.width = source.width;
          copy.height = source.height;
          const context = copy.getContext("2d")!;
          context.drawImage(source, 0, 0);
          const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
          const colours = Object.entries(targets).map(([name, hex]) => [name, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))] as const);
          const counts: Record<string, number> = Object.fromEntries(colours.map(([name]) => [name, 0]));
          for (let i = 0; i < pixels.length; i += 4) {
            for (const [name, [r, g, b]] of colours) {
              if (Math.abs(pixels[i]! - r!) <= 3 && Math.abs(pixels[i + 1]! - g!) <= 3 && Math.abs(pixels[i + 2]! - b!) <= 3) counts[name]!++;
            }
          }
          done(counts);
        });
        map.triggerRepaint();
      }),
    wanted,
  );
}

test("MP93: with no glyph installed the map still reaches ready, its basemap and labels drawn, with nothing refused and nothing from another origin", async ({ page }) => {
  const outside: string[] = [];
  const refusals: string[] = [];
  const pageErrors: string[] = [];
  const workers: Worker[] = [];
  await page.addInitScript(recordViolations);
  const onConsole = (text: string): void => {
    if (/content security policy|refused to/i.test(text)) refusals.push(text);
  };
  page.on("console", (m) => onConsole(m.text()));
  page.on("worker", (worker) => {
    workers.push(worker);
    worker.on("console", (m) => onConsole(m.text()));
    void worker.evaluate(recordViolations).catch(() => undefined);
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== server.origin) outside.push(req.url());
  });
  // Through the front proxy, as a deployment's browser reaches the service; nothing else is let out.
  await page.context().route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === server.origin) await route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } });
    else await route.abort("blockedbyclient");
  });

  await page.goto(`${server.origin}/session/sign-in`);
  await page.goto(server.pageUrl("self"));
  const state = () => page.evaluate(() => document.getElementById("map")?.getAttribute("data-map-state") ?? "");
  await expect.poll(state, { message: "the map's state with no glyph installed", timeout: 15_000 }).toBe("ready");

  // The state really is the empty folder's: the map asked the glyph route for the label's range, and every answer was a 404.
  const glyphPath = `/assets/pages/glyphs/${encodeURIComponent(FONT)}/0-255.pbf`;
  const glyphReads = server.served.filter((s) => s.path.startsWith("/assets/pages/glyphs/"));
  expect(glyphReads.map((s) => s.path)).toContain(glyphPath);
  expect([...new Set(glyphReads.map((s) => s.status))]).toEqual([404]);
  const archiveReads = server.served.filter((s) => s.path === `/v1/map/local-source/${PROVIDER}`);
  expect(archiveReads.length).toBeGreaterThan(0);
  expect([...new Set(archiveReads.map((s) => s.status))]).toEqual([206]);

  // The basemap's tiles drew although a layer on them needed glyphs, and both label layers placed their words, drawn in their colour.
  const wanted = { water: COLOURS.water, landcover: COLOURS.landcover, label: LABEL_COLOUR };
  await expect
    .poll(async () => Object.entries(await pixelsOf(page, wanted)).filter(([, count]) => count < DRAWN).map(([name, count]) => `${name}: ${count} pixels`), { timeout: 6_000 })
    .toEqual([]);
  for (const layer of [BASEMAP_LABEL_LAYER, "place-label"]) {
    const placed = await page.evaluate((id) => (globalThis as unknown as InBrowser).__MAP__!.queryRenderedFeatures({ layers: [id] }).length, layer);
    expect(placed, `${layer} placed nothing`).toBeGreaterThan(0);
  }
  // Still ready after drawing: a glyph's failure never turned the state to `error`.
  expect(await state()).toBe("ready");

  const violations = await page.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? []);
  expect(workers.length).toBeGreaterThan(0);
  for (const worker of workers) violations.push(...(await worker.evaluate(() => (globalThis as unknown as InBrowser).__CSP__ ?? ["a worker's record was not made"])));
  expect(violations).toEqual([]);
  expect(refusals).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(outside).toEqual([]);
  expect(server.reachedElsewhere).toEqual([]);
});
