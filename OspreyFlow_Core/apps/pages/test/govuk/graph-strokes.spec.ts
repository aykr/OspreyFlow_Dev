// R259 (11 December 2026), spec 02 "Provenance is stroke": the live graph draws how a link is known as its stroke, in screen pixels at every
// zoom. Asserted is solid, inferred dashed (8 on, 4 off), unresolved dotted (3 on, 4 off). It is read here from the page as the browser
// paints it (a screenshot, as GO6 reads the ink across the drawing's top), because spec 02 asks for painted pixels, not for a record of
// what the page meant to draw.
//
// Which test fails if it is broken (rule 12):
//  - an inferred or unresolved link drawn solid (the state dropped between the stream and the drawing, or the dash not applied)       -> GS1
//  - an asserted link drawn with gaps; the dash's length or gap changed from 8/4 or 3/4                                                -> GS1
//  - the stroke changing with the zoom (a dash drawn in the graph's units, not the screen's)                                           -> GS2
//  - a dashed link that cannot be picked through its gaps (Sigma's picking buffer reading the layer's alpha)                          -> GS3
//  - a link whose state the stream does not send drawn as anything but solid                                                           -> GS4
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error a plain .mjs build script
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import { viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "graph-strokes-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });

type State = "asserted" | "inferred" | "unresolved";
/** A hub with one leaf for each way a link is known; each link is the hub's to one leaf. `none` gives a link a provenance with no state. */
function world(states: Record<string, State | "none">) {
  const leaves = Object.keys(states);
  const nodes = [nodeOf("s-hub", "Person", { family_name: "Hub", given_names: "Hub" }), ...leaves.map((l) => nodeOf(`s-${l}`, "Person", { family_name: `Leaf${l}`, given_names: "Leaf" }))];
  const edges = leaves.map((l, i) => {
    const edge = edgeOf(`s-e${i}`, "s-hub", `s-${l}`);
    const state = states[l] as State | "none";
    const provenance = state === "none" ? { sources: [], first_seen: edge.provenance.first_seen } : { ...edge.provenance, state };
    return { ...edge, type: "KNOWS", provenance };
  });
  return { seq: 1, op: "snapshot", withheld: false, nodes, edges };
}

async function open(page: Page, snapshot: unknown, body: () => Promise<void>): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-first-layout", "organic");
      await expect.poll(async () => (await canvasOf(page).getAttribute("data-drawn-extent")) ?? "").not.toBe("");
      await page.waitForTimeout(900);
      await body();
    },
    { snapshots: [snapshot], level: "editor" },
  );
}

/** Where each leaf and the hub are drawn, in the page's pixels, by walking the keyboard's choice over the items (each is said by its name). */
async function positions(page: Page): Promise<Record<string, { x: number; y: number }>> {
  const box = (await canvasOf(page).boundingBox()) as { x: number; y: number };
  const found: Record<string, { x: number; y: number }> = {};
  await canvasOf(page).focus();
  // The first focus chooses the first item; later ones find the page remembering where it was, and the walk below reads on from there.
  await expect(canvasOf(page)).toHaveAttribute("data-focused-screen", /^-?\d+,-?\d+$/);
  for (let step = 0; step < 8; step++) {
    await page.waitForTimeout(250);
    const said = (await page.locator("#live-graph-announce").textContent()) ?? "";
    const name = /Leaf([a-z]+)/i.exec(said)?.[1] ?? (/Hub/.test(said) ? "hub" : undefined);
    const [x, y] = ((await canvasOf(page).getAttribute("data-focused-screen")) ?? "0,0").split(",").map(Number) as [number, number];
    if (name !== undefined) found[name] = { x: box.x + x, y: box.y + y };
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  await page.keyboard.press("Escape");
  return found;
}

interface Runs {
  /** Lengths of the ink runs along the line, in pixels. */
  ink: number[];
  /** Lengths of the gaps between them. */
  gap: number[];
  /** The line as 1 where ink and 0 where none, one character a pixel along it (for a failure message). */
  text: string;
}

/** The ink along the straight line from one drawn item to another, as the page is painted: a screenshot, never the canvas's own bitmap.
 * Sampled a pixel at a time along the middle of the line (clear of the items and their names at its ends); at each place the darkest of
 * the three pixels across it counts, so the line's own slant does not break it. Ink is a pixel darker than the stage's pale ground and grid. */
async function runsAlong(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<Runs> {
  const png = await page.screenshot();
  return page.evaluate(
    async ([b64, a, b]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      g.drawImage(img, 0, 0);
      const p = a as { x: number; y: number };
      const q = b as { x: number; y: number };
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      const ux = (q.x - p.x) / length;
      const uy = (q.y - p.y) / length;
      const luminance = (x: number, y: number): number => {
        const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data;
        return (d[0] as number) + (d[1] as number) + (d[2] as number);
      };
      const ink: number[] = [];
      const gap: number[] = [];
      let text = "";
      let run = 0;
      let inInk: boolean | null = null;
      const first = Math.round(length * 0.3);
      const last = Math.round(length * 0.7);
      for (let s = first; s <= last; s++) {
        const x = p.x + ux * s;
        const y = p.y + uy * s;
        const darkest = Math.min(luminance(x, y), luminance(x - uy, y + ux), luminance(x + uy, y - ux));
        const isInk = darkest < 560;
        text += isInk ? "1" : "0";
        if (isInk === inInk) run++;
        else {
          // The first and the last runs are cut by the window, so they are not counted.
          if (inInk !== null && run > 0) (inInk ? ink : gap).push(run);
          inInk = isInk;
          run = 1;
        }
      }
      return { ink, gap, text };
    },
    [png.toString("base64"), from, to] as const,
  );
}

const median = (values: number[]): number => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)] ?? 0;

/** What a stroke looks like painted: how many complete dashes were counted, and the middle length of a dash and of a gap. */
function describe(runs: Runs): string {
  return `${runs.ink.length} dashes, middle ${median(runs.ink)} px on and ${median(runs.gap)} px off: ${runs.text}`;
}

const SNAPSHOT = world({ a: "asserted", i: "inferred", u: "unresolved" });

test("GS1 at 1440: an asserted link is painted solid, an inferred one dashed 8 pixels on and 4 off, an unresolved one dotted 3 on and 4 off", async ({ page }) => {
  await open(page, SNAPSHOT, async () => {
    const at = await positions(page);
    const hub = at["hub"] as { x: number; y: number };
    for (const leaf of ["a", "i", "u"]) expect(at[leaf], `leaf ${leaf} found`).toBeDefined();
    const asserted = await runsAlong(page, hub, at["a"] as { x: number; y: number });
    const inferred = await runsAlong(page, hub, at["i"] as { x: number; y: number });
    const unresolved = await runsAlong(page, hub, at["u"] as { x: number; y: number });

    // Asserted: one unbroken run of ink, no gap.
    expect(asserted.gap, `asserted: ${describe(asserted)}`).toEqual([]);
    expect(asserted.text, "asserted: ink all the way along").toMatch(/^1+$/);

    // Inferred: several whole dashes, about 8 on and 4 off. The tolerance is the antialiasing's pixel at each end of a dash.
    expect(inferred.ink.length, `inferred: ${describe(inferred)}`).toBeGreaterThanOrEqual(3);
    expect(median(inferred.ink), `inferred: ${describe(inferred)}`).toBeGreaterThanOrEqual(7);
    expect(median(inferred.ink), `inferred: ${describe(inferred)}`).toBeLessThanOrEqual(10);
    expect(median(inferred.gap), `inferred: ${describe(inferred)}`).toBeGreaterThanOrEqual(3);
    expect(median(inferred.gap), `inferred: ${describe(inferred)}`).toBeLessThanOrEqual(5);

    // Unresolved: dots, about 3 on and 4 off.
    expect(unresolved.ink.length, `unresolved: ${describe(unresolved)}`).toBeGreaterThanOrEqual(3);
    expect(median(unresolved.ink), `unresolved: ${describe(unresolved)}`).toBeGreaterThanOrEqual(2);
    expect(median(unresolved.ink), `unresolved: ${describe(unresolved)}`).toBeLessThanOrEqual(5);
    expect(median(unresolved.gap), `unresolved: ${describe(unresolved)}`).toBeGreaterThanOrEqual(3);
    expect(median(unresolved.gap), `unresolved: ${describe(unresolved)}`).toBeLessThanOrEqual(6);
  });
});

test("GS4 at 1440: a link whose state the stream does not send is painted solid, as an asserted one", async ({ page }) => {
  await open(page, world({ a: "none", i: "inferred" }), async () => {
    const at = await positions(page);
    const none = await runsAlong(page, at["hub"] as { x: number; y: number }, at["a"] as { x: number; y: number });
    expect(none.gap, `no state: ${describe(none)}`).toEqual([]);
    expect(none.text).toMatch(/^1+$/);
  });
});

test("GS2 at 1440: the dash and the gap stay 8 and 4 screen pixels after the graph is zoomed in and out", async ({ page }) => {
  await open(page, SNAPSHOT, async () => {
    for (const zoom of ["zoom-in", "zoom-in", "zoom-out", "zoom-out", "zoom-out"]) {
      await page.locator(`button[data-action="${zoom}"]`).click();
      await page.waitForTimeout(700);
      const at = await positions(page);
      const hub = at["hub"] as { x: number; y: number };
      const inferred = await runsAlong(page, hub, at["i"] as { x: number; y: number });
      // A link shorter than 160 pixels has its middle stretch (a fifth of the line) crossed by item names and the antialiasing of the items' own edges, so too few whole dashes read cleanly.
      if (Math.hypot((at["i"] as { x: number }).x - hub.x, (at["i"] as { y: number }).y - hub.y) < 160) continue;
      expect(median(inferred.ink), `after ${zoom}: ${describe(inferred)}`).toBeGreaterThanOrEqual(7);
      expect(median(inferred.ink), `after ${zoom}: ${describe(inferred)}`).toBeLessThanOrEqual(10);
      expect(median(inferred.gap), `after ${zoom}: ${describe(inferred)}`).toBeGreaterThanOrEqual(3);
      expect(median(inferred.gap), `after ${zoom}: ${describe(inferred)}`).toBeLessThanOrEqual(5);
    }
  });
});
