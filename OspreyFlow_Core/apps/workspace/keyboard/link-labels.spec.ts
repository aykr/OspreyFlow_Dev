// A link's label is written beside its line, as Sigma 3 wrote it (the owner's ruling D281, item 2; slice WS4b-look):
// by the canvas's own layer (`src/canvas/linkLabelLayer.ts`, "link-labels"), under the line for a link drawn across
// the screen, and only for the links Sigma 3 labelled: those touching the node under the pointer, and the selected
// one. Read from the layer's own pixels, so it needs no reference picture and runs wherever the keyboard suite does;
// how closely it matches WS4a's Sigma 3 references is WS4b-look's measurement (`WS4b_LOOK_records/`), on the machine
// the references were made on. The export carries the labels too (`captureChartImage`'s `drawOver`).
import { expect, test, type Page } from "@playwright/test";
import { paletteFor } from "@ospreyflow/glass-shared";

import { layoutSettled } from "./layoutSettled";
import { readPng, type Pixels } from "./pngPixels";

test.use({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1, reducedMotion: "reduce" });

type At = { x: number; y: number };
const LINKS = { "c-link-0": ["c0", "c1"], "c-link-1": ["c1", "c2"], "c-link-2": ["c2", "c3"] } as const;
type LinkId = keyof typeof LINKS;

async function chain(page: Page, scene: "chain" | "selected-link"): Promise<{ at: Record<string, At>; box: At }> {
  await page.goto(`/keyboard/canvas-compare-harness.html?scene=${scene}`);
  await page.waitForFunction(() => window.__COMPARE__ !== undefined);
  const canvas = page.getByRole("application", { name: "Network canvas" });
  await expect(canvas).toHaveAttribute("data-canvas-state", "drawn");
  const ids = await page.evaluate(() => window.__COMPARE__!.nodeIds);
  await layoutSettled(page, ids);
  await page.evaluate(() => window.__COMPARE__!.pin());
  await canvas.dispatchEvent("keydown", { key: "f", bubbles: true });
  await page.mouse.move(0, 0);
  const at = await layoutSettled(page, ids);
  const box = (await canvas.boundingBox())!;
  return { at, box: { x: box.x, y: box.y } };
}

/** The band beside a link's middle (30% to 70% of the way), from 6 to 22 px off its line: `side` 1 is the side below
 * the line (where Sigma 3 wrote a label on a link drawn across the screen), -1 the side above. Points, in pixels. */
function band(a: At, b: At, side: 1 | -1): At[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  // The normal pointing down the screen.
  const [nx, ny] = ux >= 0 ? [-uy, ux] : [uy, -ux];
  const points: At[] = [];
  for (let s = 0.3 * length; s <= 0.7 * length; s += 1) {
    for (let d = 6; d <= 22; d += 1) {
      points.push({ x: Math.round(a.x + ux * s + side * nx * d), y: Math.round(a.y + uy * s + side * ny * d) });
    }
  }
  return points;
}

/** How many of `points` the link-label layer has inked (at least half opaque). */
async function layerInk(page: Page, points: At[]): Promise<number> {
  return page.locator('[data-canvas-layer="link-labels"]').evaluate((element, pts) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    return pts.filter((p) => p.x >= 0 && p.y >= 0 && p.x < canvas.width && p.y < canvas.height && data[(p.y * canvas.width + p.x) * 4 + 3]! >= 128).length;
  }, points);
}

/** The link-label layer's opacity at each of `points` (`own`), and the most at it or a pixel beside it (`near`). */
async function layerAlpha(page: Page, points: At[]): Promise<{ own: number; near: number }[]> {
  return page.locator('[data-canvas-layer="link-labels"]').evaluate((element, pts) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const alpha = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < canvas.width && y < canvas.height ? data[(y * canvas.width + x) * 4 + 3]! : 0;
    return pts.map((p) => ({
      own: alpha(p.x, p.y),
      near: Math.max(...[-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => alpha(p.x + dx, p.y + dy)))),
    }));
  }, points);
}

/** Every inked pixel on the layer. */
async function allInk(page: Page): Promise<number> {
  return page.locator('[data-canvas-layer="link-labels"]').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! >= 128) n += 1;
    return n;
  });
}

async function inkBeside(page: Page, at: Record<string, At>): Promise<Record<LinkId, { below: number; above: number }>> {
  const out = {} as Record<LinkId, { below: number; above: number }>;
  for (const [id, [from, to]] of Object.entries(LINKS) as [LinkId, readonly [string, string]][]) {
    out[id] = { below: await layerInk(page, band(at[from]!, at[to]!, 1)), above: await layerInk(page, band(at[from]!, at[to]!, -1)) };
  }
  return out;
}

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(400);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

test("the links of the node under the pointer are labelled beside their lines, below them, and no other link is", async ({ page }) => {
  const { at, box } = await chain(page, "chain");
  await settle(page);
  expect(await allInk(page), "no link is labelled before the pointer rests on a node").toBe(0);
  await page.mouse.move(box.x + at.c1!.x, box.y + at.c1!.y);
  await settle(page);
  const ink = await inkBeside(page, at);
  expect(ink["c-link-0"].below, "c1's link to c0, below its line").toBeGreaterThan(40);
  expect(ink["c-link-1"].below, "c1's link to c2, below its line").toBeGreaterThan(40);
  expect({ ...ink, "c-link-0": { ...ink["c-link-0"], below: 0 }, "c-link-1": { ...ink["c-link-1"], below: 0 } }, "nothing above a line, nor by c2's link to c3").toEqual({
    "c-link-0": { below: 0, above: 0 },
    "c-link-1": { below: 0, above: 0 },
    "c-link-2": { below: 0, above: 0 },
  });
  await page.mouse.move(0, 0);
  await settle(page);
  expect(await allInk(page), "no link is labelled once the pointer has left").toBe(0);
});

test("the selected link is labelled beside its line, and no other link is", async ({ page }) => {
  const { at } = await chain(page, "selected-link");
  await settle(page);
  const ink = await inkBeside(page, at);
  expect(ink["c-link-1"].below, "the selected link, below its line").toBeGreaterThan(40);
  expect({ ...ink, "c-link-1": { ...ink["c-link-1"], below: 0 } }).toEqual({
    "c-link-0": { below: 0, above: 0 },
    "c-link-1": { below: 0, above: 0 },
    "c-link-2": { below: 0, above: 0 },
  });
});

test("the exported picture holds the selected link's label, beside its line", async ({ page }) => {
  const { at } = await chain(page, "selected-link");
  await settle(page);
  const base64 = await page.evaluate(async () => {
    const blob = await window.__CANVAS__!.exportImage({
      osprey_mark: "OspreyFlow",
      investigation_id: "link-labels",
      exported_at: "2026-11-27T00:00:00Z",
      resolution_threshold: 0.95,
      handling_level: "OFFICIAL",
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const b of bytes) text += String.fromCharCode(b);
    return btoa(text);
  });
  const pixels: Pixels = readPng(Buffer.from(base64, "base64"));
  const points = band(at.c1!, at.c2!, 1);
  const layer = await layerAlpha(page, points);
  const onScreen = layer.filter((p) => p.own >= 128).length;
  expect(onScreen, "the label on the canvas").toBeGreaterThan(40);
  // Where, not how heavily: Chromium on macOS inks the same words about half as much again on a canvas outside the
  // page (the export's) as on one in it (14px Arial: 228 pixels against 347, WS4b round 1); on Linux they match.
  const missing = points.filter((p, i) => layer[i]!.own >= 128 && pixels.alphaAt(p.x, p.y) < 128);
  expect(missing.length, "each pixel the canvas inks, inked in the export").toBe(0);
  const astray = points.filter((p, i) => pixels.alphaAt(p.x, p.y) >= 128 && layer[i]!.near === 0);
  expect(astray.length, "no ink in the export more than a pixel from the canvas's label").toBe(0);
});

/** The colours of the layer's wholly opaque pixels among `points` (a glyph's inside), as "#rrggbb". */
async function solidColours(page: Page, points: At[]): Promise<string[]> {
  return page.locator('[data-canvas-layer="link-labels"]').evaluate((element, pts) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set<string>();
    for (const p of pts) {
      const i = (p.y * canvas.width + p.x) * 4;
      if (data[i + 3] === 255) seen.add("#" + [data[i]!, data[i + 1]!, data[i + 2]!].map((v) => v.toString(16).padStart(2, "0")).join(""));
    }
    return [...seen];
  }, points);
}

/** How far the label's ink sits from its line, on average, weighted by opacity: the band's own distances. */
async function inkDistance(page: Page, a: At, b: At): Promise<number> {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const [nx, ny] = ux >= 0 ? [-uy, ux] : [uy, -ux];
  return page.locator('[data-canvas-layer="link-labels"]').evaluate(
    (element, g) => {
      const canvas = element as HTMLCanvasElement;
      const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let weight = 0;
      let sum = 0;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const alpha = data[(y * canvas.width + x) * 4 + 3]!;
          if (alpha === 0) continue;
          const along = (x - g.a.x) * g.ux + (y - g.a.y) * g.uy;
          if (along < 0.2 * g.length || along > 0.8 * g.length) continue;
          const across = (x - g.a.x) * g.nx + (y - g.a.y) * g.ny;
          if (across < 0 || across > 30) continue;
          weight += alpha;
          sum += alpha * across;
        }
      }
      return sum / weight;
    },
    { a, ux, uy, nx, ny, length },
  );
}

test("a link's label is written in the theme's primary text", async ({ page }) => {
  const { at, box } = await chain(page, "chain");
  await page.mouse.move(box.x + at.c1!.x, box.y + at.c1!.y);
  await settle(page);
  const colours = await solidColours(page, [...band(at.c0!, at.c1!, 1), ...band(at.c1!, at.c2!, 1)]);
  expect(colours, "the colours inside the glyphs of the hovered node's link labels (the dark theme)").toEqual([paletteFor("dark").textPrimary]);
});

test("the selected link's label sits further from its thicker line, by half the difference in size, as Sigma 3 placed it", async ({ page }) => {
  // Sigma 3 wrote a label `size / 2 + 14` px from its line, by the size the reducer gave the link; the selected link is
  // given `max(2 × size, 4)` (`GlassCanvas.tsx`, its `lineSize`). The same link, c1 to c2, is labelled hovered at its own
  // size and selected at that: its label's ink is (max(2 × size, 4) − size) / 2 further out, 1 px or more for any size
  // up to 2 (the chain's links are drawn at 1: 1.5 px). Given no size, both would sit alike.
  const hovered = await chain(page, "chain");
  await page.mouse.move(hovered.box.x + hovered.at.c1!.x, hovered.box.y + hovered.at.c1!.y);
  await settle(page);
  const asHovered = await inkDistance(page, hovered.at.c1!, hovered.at.c2!);
  const selected = await chain(page, "selected-link");
  await settle(page);
  const asSelected = await inkDistance(page, selected.at.c1!, selected.at.c2!);
  console.log(`link-labels: the label's mean distance from its line, hovered ${asHovered.toFixed(3)} px, selected ${asSelected.toFixed(3)} px`);
  expect(asSelected - asHovered, `the label's mean distance from its line: hovered ${asHovered.toFixed(2)}, selected ${asSelected.toFixed(2)}`).toBeGreaterThan(0.9);
});
