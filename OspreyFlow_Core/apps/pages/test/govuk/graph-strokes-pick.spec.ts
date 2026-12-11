// R259 (11 December 2026): a dashed or dotted link is still picked through its gaps. Sigma 4 draws a link into its picking buffer from the
// link's whole stroke, not from the layer's colour (read in `dist/factory-*.esm.js`: in PICKING_MODE the edge shader discards on the
// geometry's own distance and writes the link's id, before any layer runs); this holds that against the real renderer, in a real browser,
// because the old Glass canvas needed programs of its own for it (spec 02, "Provenance is stroke") and a layer that returned transparent in a
// gap and was read by the picking pass would make an inferred link clickable on its dashes alone.
//
// What the live page does with a picked link is not what this proves: the live page draws links with `enableEdgeEvents` on but listens for
// no pointer event on one (a link is chosen by the keyboard, `L`; `keyboard/live-graph`), so the picking is held on the module the live page
// draws with, here, where a listener is added.
//
// Which test fails if it is broken (rule 12):
//  - a gap that cannot be picked (the link's pick reading the dash alone)                                                          -> GS3
//  - the control: a point off the link picked as the link (the test counting any click as a pick)                                    -> GS3
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildAssets, buildDrawingModule } from "../../scripts/assets.mjs";

const ORIGIN = "http://pick-page.invalid";
let root = "";
let html = "";

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "graph-strokes-pick-"));
  const graph = await buildDrawingModule({ name: "graph", outDir: join(root, "graph"), minify: true });
  const built = await buildAssets({ outDir: join(root, "assets") });
  html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pick page</title><link rel="stylesheet" href="/assets/${built.manifest["pages.css"]}"></head>
<body style="margin:0"><div id="graph" style="width: 900px; height: 400px; position: relative"></div>
<script type="module">
  import { mountGraph } from "/graph/${graph.manifest["modules/graph/index.ts"]}";
  // Two long horizontal links, one a row above the other: the dashed one at the top, a solid one below; nothing else on the page.
  const nodes = ["a", "b", "c", "d"].map((id) => ({ id, type: "Person" }));
  const edges = [
    { id: "dashed", source: "a", target: "b", state: "inferred" },
    { id: "dotted", source: "c", target: "d", state: "unresolved" },
  ];
  const at = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, c: { x: 0, y: 40 }, d: { x: 100, y: 40 } };
  window.__HITS__ = [];
  const handle = mountGraph(document.getElementById("graph"), { nodes, edges }, { place: (id) => at[id], settings: { stagePadding: 40 } });
  window.__GRAPH__ = handle;
  handle.renderer.on("clickEdge", ({ edge }) => window.__HITS__.push(edge));
</script></body></html>`;
});
test.afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

async function serve(page: Page): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/pick.html") return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html });
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) return route.fulfill({ status: 404, body: "" });
    try {
      const type = extname(file) === ".css" ? "text/css" : extname(file) === ".woff2" ? "font/woff2" : "text/javascript";
      return await route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: "" });
    }
  });
}

test("GS3: a dashed link and a dotted link are picked at a point in a gap of their stroke, and a point off the link picks nothing", async ({ page }) => {
  await serve(page);
  await page.goto(`${ORIGIN}/pick.html`);
  await page.waitForSelector('#graph[data-graph-state="ready"]', { state: "attached" });
  await page.waitForTimeout(500);
  const ends = await page.evaluate(() => {
    const r = window.__GRAPH__.renderer;
    const box = document.getElementById("graph").getBoundingClientRect();
    const place = (id: string) => {
      const p = r.graphToViewport({ x: window.__GRAPH__.graph.getNodeAttribute(id, "x"), y: window.__GRAPH__.graph.getNodeAttribute(id, "y") });
      return { x: box.left + p.x, y: box.top + p.y };
    };
    return { a: place("a"), b: place("b"), c: place("c"), d: place("d") };
  });
  const png = await page.screenshot();
  /** The x of a pixel in the middle of the link where the page shows no ink, between two that do: a gap, found from the paint. */
  const gapOf = async (from: { x: number; y: number }, to: { x: number; y: number }): Promise<{ x: number; y: number; inks: number }> =>
    page.evaluate(
      async ([b64, p, q]) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d") as CanvasRenderingContext2D;
        g.drawImage(img, 0, 0);
        const a = p as { x: number; y: number };
        const b = q as { x: number; y: number };
        const y = Math.round(a.y);
        const row = (x: number): number => {
          const d = g.getImageData(Math.round(x), y, 1, 1).data;
          const dark = Math.min(...[-1, 0, 1].map((dy) => g.getImageData(Math.round(x), y + dy, 1, 1).data.slice(0, 3).reduce((s, v) => s + v, 0)));
          return d.length > 0 ? dark : 765;
        };
        const left = Math.round(a.x + (b.x - a.x) * 0.3);
        const right = Math.round(a.x + (b.x - a.x) * 0.7);
        let inks = 0;
        let found = -1;
        for (let x = left; x <= right; x++) {
          const ink = row(x) < 560;
          if (ink) inks++;
          // A gap pixel: clear, with ink two pixels either side (a whole gap's middle, not an antialiased edge).
          if (!ink && found < 0 && row(x - 2) < 560 && row(x + 2) < 560 && row(x - 1) >= 560) found = x;
        }
        return { x: found, y, inks };
      },
      [png.toString("base64"), from, to] as const,
    );
  const dashed = await gapOf(ends.a, ends.b);
  const dotted = await gapOf(ends.c, ends.d);
  expect(dashed.x, `no gap found along the dashed link (${dashed.inks} ink pixels)`).toBeGreaterThan(0);
  expect(dotted.x, `no gap found along the dotted link (${dotted.inks} ink pixels)`).toBeGreaterThan(0);

  const hits = async (): Promise<string[]> => page.evaluate(() => [...window.__HITS__]);
  // Control, first: a point 15 pixels off the link, on the blank ground between the two links, picks nothing.
  await page.mouse.click(dashed.x, dashed.y + 15);
  await page.waitForTimeout(150);
  expect(await hits(), "a click off the link").toEqual([]);

  await page.mouse.click(dashed.x, dashed.y);
  await page.waitForTimeout(150);
  expect(await hits(), `a click in a gap of the dashed link at ${dashed.x},${dashed.y}`).toEqual(["dashed"]);

  await page.mouse.click(dotted.x, dotted.y);
  await page.waitForTimeout(150);
  expect(await hits(), `a click in a gap of the dotted link at ${dotted.x},${dotted.y}`).toEqual(["dashed", "dotted"]);
});

declare global {
  interface Window {
    __HITS__: string[];
    __GRAPH__: {
      renderer: { graphToViewport(p: { x: number; y: number }): { x: number; y: number } };
      graph: { getNodeAttribute(id: string, name: string): number };
    };
  }
}
