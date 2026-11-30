// The canvas's exported picture holds every link the canvas draws (D281, item 1; slice WS4b-look). The owner found the
// link lines missing from the export on Sigma 4: `@sigma/export-image` 4.0.0 draws the picture with a renderer of its
// own, made from the canvas's primitives, styles and settings, and not its reducers, which is where every link's
// layers, colour and pattern are chosen (`GlassCanvas.tsx`, `displayForEdgeProgram`). Measured on the exported PNG
// itself, as the analyst gets it: along the middle of each link the scene draws, ink beside every point.
//
// The scene is the canvas-look comparison's chain (`canvas-compare-harness.tsx`): a plain link, an arrow and a dotted
// link. The export is drawn on a transparent ground at the canvas's own size, so a point of the export is the same
// point of the canvas, and "ink" is a pixel at least half opaque.
import { expect, test, type Page } from "@playwright/test";

import { layoutSettled } from "./layoutSettled";
import { readPng, type Pixels } from "./pngPixels";

test.use({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1, reducedMotion: "reduce" });

/** The chain scene's links, by their two ends (`chainScene`). */
const LINKS = [
  { id: "c-link-0", from: "c0", to: "c1" },
  { id: "c-link-1", from: "c1", to: "c2" },
  { id: "c-link-2", from: "c2", to: "c3" },
] as const;

type At = { x: number; y: number };

async function chain(page: Page, scene: "chain" | "selected-link" | "communities"): Promise<Record<string, At>> {
  await page.goto(`/keyboard/canvas-compare-harness.html?scene=${scene}`);
  await page.waitForFunction(() => window.__COMPARE__ !== undefined);
  const canvas = page.getByRole("application", { name: "Network canvas" });
  await expect(canvas).toHaveAttribute("data-canvas-state", "drawn");
  const ids = await page.evaluate(() => window.__COMPARE__!.nodeIds);
  // The communities arrive from a worker and arrange the nodes when they do (as `canvas-compare.spec.ts` waits).
  if (scene === "communities") await expect(page.locator('[data-testid="bubble-overlay"] text')).toHaveCount(8, { timeout: 60_000 });
  await layoutSettled(page, ids);
  await page.evaluate(() => window.__COMPARE__!.pin());
  await canvas.dispatchEvent("keydown", { key: "f", bubbles: true });
  await page.mouse.move(0, 0);
  return layoutSettled(page, ids);
}

async function exported(page: Page): Promise<Pixels> {
  const base64 = await page.evaluate(async () => {
    const blob = await window.__CANVAS__!.exportImage({
      osprey_mark: "OspreyFlow",
      investigation_id: "export-links",
      exported_at: "2026-11-27T00:00:00Z",
      resolution_threshold: 0.95,
      handling_level: "OFFICIAL",
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const b of bytes) text += String.fromCharCode(b);
    return btoa(text);
  });
  return readPng(Buffer.from(base64, "base64"));
}

/** Of the points along the middle three fifths of the segment a→b (one a pixel), the share with an inked pixel within
 * 2 px across the line and 3 px along it (so a dotted link's gaps count as drawn, and its absence does not). */
function inkAlong(pixels: Pixels, a: At, b: At): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  let points = 0;
  let inked = 0;
  for (let s = 0.2 * length; s <= 0.8 * length; s += 1) {
    points += 1;
    let found = false;
    for (let along = -3; along <= 3 && !found; along++) {
      for (let across = -2; across <= 2 && !found; across++) {
        const x = Math.round(a.x + ux * (s + along) - uy * across);
        const y = Math.round(a.y + uy * (s + along) + ux * across);
        if (x >= 0 && y >= 0 && x < pixels.width && y < pixels.height && pixels.alphaAt(x, y) >= 128) found = true;
      }
    }
    if (found) inked += 1;
  }
  return inked / points;
}

test("the exported picture holds every link the canvas draws", async ({ page }) => {
  const at = await chain(page, "chain");
  const pixels = await exported(page);
  expect({ width: pixels.width, height: pixels.height }, "the export is the canvas's size").toEqual(
    await page.getByRole("application", { name: "Network canvas" }).evaluate((e) => ({ width: e.clientWidth, height: e.clientHeight })),
  );
  const ink = Object.fromEntries(LINKS.map((l) => [l.id, Number(inkAlong(pixels, at[l.from]!, at[l.to]!).toFixed(3))]));
  expect(ink, "the share of each link's middle with its line beside it in the export").toEqual(
    Object.fromEntries(LINKS.map((l) => [l.id, 1])),
  );
});

test("the exported picture draws each node as the canvas does, with its label", async ({ page }) => {
  // The node reducer chooses each node's tile and writes its label (`GlassCanvas.tsx`); without it the export drew
  // Sigma's default disc and no label. A label is written on the right of its node (no node here is by the edge).
  const at = await chain(page, "chain");
  const pixels = await exported(page);
  // From 12 px right of the centre: past the tile (about 6 px each side) and past Sigma's default disc (10 px).
  const labelInk = (p: At) => {
    let n = 0;
    for (let x = Math.round(p.x) + 12; x <= Math.round(p.x) + 24; x++) {
      for (let y = Math.round(p.y) - 6; y <= Math.round(p.y) + 4; y++) if (pixels.alphaAt(x, y) >= 128) n += 1;
    }
    return n;
  };
  // 8 and 9 px below the centre: outside the canvas's tile, inside Sigma's default disc (measured: WS4b-look's probe,
  // `probe-export-no-node-reducer.png`).
  const below = (p: At) => pixels.alphaAt(Math.round(p.x), Math.round(p.y) + 8) >= 128 || pixels.alphaAt(Math.round(p.x), Math.round(p.y) + 9) >= 128;
  const drawn = Object.fromEntries(["c0", "c1", "c2", "c3"].map((id) => [id, { label: labelInk(at[id]!) > 0, inkBelowTheTile: below(at[id]!) }]));
  const asTheCanvas = { label: true, inkBelowTheTile: false };
  expect(drawn, "each node a tile with its label beside it in the export").toEqual({ c0: asTheCanvas, c1: asTheCanvas, c2: asTheCanvas, c3: asTheCanvas });
});

test("the exported picture holds the links between communities the canvas draws", async ({ page }) => {
  // ADR-119: zoomed out on a working set of communities, a link between two communities is drawn on the canvas's own
  // layer ("community-links"), not by Sigma, and the links it stands for are not drawn one by one. The export holds
  // every pixel that layer draws.
  await chain(page, "communities");
  const drawn = await page.locator('[data-canvas-layer="community-links"]').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const points: { x: number; y: number }[] = [];
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! >= 128) points.push({ x: ((i - 3) / 4) % canvas.width, y: Math.floor((i - 3) / 4 / canvas.width) });
    }
    return points;
  });
  expect(drawn.length, "the canvas draws links between communities in this scene").toBeGreaterThan(100);
  const pixels = await exported(page);
  const missing = drawn.filter((p) => pixels.alphaAt(p.x, p.y) < 128).length;
  expect(missing, `of the ${drawn.length} pixels the community links draw on the canvas, those not inked in the export`).toBe(0);
});
