// WS4b-look's measurement of the link labels against WS4a's Sigma 3 references (D281 item 2), for the hover and
// selected-link scenes. Not a product test: copied into apps/workspace/keyboard/ for a run (`measure.sh`) and taken out
// after, as WS4b-perf's probes were. It draws each scene exactly as `canvas-compare.spec.ts` does (the same steps,
// viewport, chrome hidden and settled picture), then once more with the canvas's link-label layer hidden, and compares
// with the reference only where a link label is: the comparison's own channel (16) and share (0.0001 of the scene's
// 540,000 pixels, so 54 pixels), unchanged.
//
// Where a link label is, A, the union, widened by one pixel, of:
//   mine    every pixel the link-label layer changes in the picture (the picture against the same picture with the
//           layer hidden, any difference at all): where this build writes its labels;
//   Sigma 3 every pixel of the reference unlike the hidden-layer picture by more than 16 in the band beside each link
//           where Sigma 3 wrote its label: along its middle 70% (15% to 85% of the way), and from 6 to 30 px off the
//           line on either side (6: past the widest line's half, the selected link's 4 px, and its antialiasing).
// So a label written in the wrong place, face, size or colour differs on "mine"; one missing or cut short differs on
// "Sigma 3". What is outside A (the lines, the nodes, their labels, the hover box) is Sigma 4's own drawing, accepted
// by the owner, and not counted here.
import { readFileSync, writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { FOLDER } from "./canvasCompare";
import { layoutSettled } from "./layoutSettled";
import { readPng, type Pixels } from "./pngPixels";

const OUT = process.env.WS4BLOOK_OUT ?? "/tmp";
const CHANNEL = 16;
const SHARE = 0.0001;
const LINKS = [
  ["c0", "c1"],
  ["c1", "c2"],
  ["c2", "c3"],
] as const;

test.use({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1, reducedMotion: "reduce" });

const CHROME = "button, select, label, .canvas-legend, .canvas-zoom, .selection-bar { visibility: hidden !important; }";

async function frames(page: Page, count = 3): Promise<void> {
  await page.evaluate(
    (n) => new Promise<void>((resolve) => {
      const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
      step(n);
    }),
    count,
  );
}

async function settledShot(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
  const shot = () => page.screenshot({ clip: box, animations: "disabled", caret: "hide" });
  let last = await shot();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    const now = await shot();
    if (now.equals(last)) return now;
    last = now;
  }
  throw new Error("never stopped changing");
}

function differs(a: Pixels, b: Pixels, x: number, y: number, channel: number): boolean {
  const p = a.at(x, y);
  const q = b.at(x, y);
  return (
    Math.abs(p[0] - q[0]) > channel ||
    Math.abs(p[1] - q[1]) > channel ||
    Math.abs(p[2] - q[2]) > channel ||
    Math.abs(a.alphaAt(x, y) - b.alphaAt(x, y)) > channel
  );
}

for (const c of [
  { name: "hover", scene: "chain", hover: "c1" },
  { name: "selected-link", scene: "selected-link" },
]) {
  test(`the link labels of the ${c.name} scene against the Sigma 3 reference`, async ({ page }) => {
    await page.goto(`/keyboard/canvas-compare-harness.html?scene=${c.scene}`);
    await page.waitForFunction(() => window.__COMPARE__ !== undefined);
    expect(await page.evaluate(() => window.__COMPARE__!.facesLoaded)).toBe(true);
    const canvas = page.getByRole("application", { name: "Network canvas" });
    await expect(canvas).toHaveAttribute("data-canvas-state", "drawn");
    const ids = await page.evaluate(() => window.__COMPARE__!.nodeIds);
    await layoutSettled(page, ids);
    await page.evaluate(() => window.__COMPARE__!.pin());
    await canvas.dispatchEvent("keydown", { key: "f", bubbles: true });
    const at = await layoutSettled(page, ids);
    expect(await page.evaluate(() => window.__CANVAS__!.cameraState())).toEqual({ x: 0.5, y: 0.5, ratio: 1 });
    await page.addStyleTag({ content: CHROME });
    const box = (await canvas.boundingBox())!;
    if (c.hover) {
      const p = await page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), c.hover);
      await page.mouse.move(box.x + p!.x, box.y + p!.y);
    } else {
      await page.mouse.move(0, 0);
    }
    await page.waitForTimeout(400);
    await frames(page);
    const shot = await settledShot(page, box);
    const layer = page.locator('[data-canvas-layer="link-labels"]');
    const layers = await layer.count();
    if (layers > 0) await layer.evaluate((e) => ((e as HTMLElement).style.visibility = "hidden"));
    await frames(page);
    const bareShot = await settledShot(page, box);
    writeFileSync(`${OUT}/${c.name}-labels-actual.png`, shot);
    writeFileSync(`${OUT}/${c.name}-labels-bare.png`, bareShot);

    const picture = readPng(shot);
    const bare = readPng(bareShot);
    const reference = readPng(readFileSync(new URL(`${c.name}.png`, FOLDER)));
    const { width, height } = picture;
    const inA = new Uint8Array(width * height);
    const mark = (x: number, y: number) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx;
          const v = y + dy;
          if (u >= 0 && v >= 0 && u < width && v < height) inA[v * width + u] = 1;
        }
      }
    };
    let mine = 0;
    let sigma3 = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (differs(picture, bare, x, y, 0)) {
          mine += 1;
          mark(x, y);
        }
      }
    }
    for (const [from, to] of LINKS) {
      const a = at[from]!;
      const b = at[to]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const along = (x - a.x) * ux + (y - a.y) * uy;
          const across = Math.abs(-(x - a.x) * uy + (y - a.y) * ux);
          if (along < 0.15 * length || along > 0.85 * length || across < 6 || across > 30) continue;
          if (differs(reference, bare, x, y, CHANNEL)) {
            sigma3 += 1;
            mark(x, y);
          }
        }
      }
    }
    let area = 0;
    let differing = 0;
    let differingAtAll = 0;
    const diff = Buffer.alloc(width * height);
    const where: [number, number][] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!inA[y * width + x]) continue;
        area += 1;
        if (differs(picture, reference, x, y, CHANNEL)) {
          differing += 1;
          diff[y * width + x] = 2;
          if (where.length < 60) where.push([x, y]);
        } else if (differs(picture, reference, x, y, 0)) {
          differingAtAll += 1;
          diff[y * width + x] = 1;
        }
      }
    }
    const result = {
      scene: c.name,
      link_label_layers: layers,
      mine_pixels: mine,
      sigma3_pixels: sigma3,
      area_pixels: area,
      differing_by_more_than_16: differing,
      differing_at_all: differing + differingAtAll,
      share_of_scene: differing / (width * height),
      tolerance_share: SHARE,
      within: differing / (width * height) <= SHARE,
      // The first 60 such pixels, (x, y) from the scene's top-left corner, with the links' ends, to say where they are.
      where,
      ends: at,
    };
    writeFileSync(`${OUT}/${c.name}-labels.json`, JSON.stringify(result, null, 2) + "\n");
    console.log(`ws4b-look labels ${JSON.stringify(result)}`);
    expect(result.share_of_scene, "the share of the scene's pixels unlike the reference where a link label is").toBeLessThanOrEqual(SHARE);
    expect(mine, "the link-label layer wrote something").toBeGreaterThan(0);
  });
}
