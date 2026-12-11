// N7 (R249, R250): the live graph's drawing as the prototype draws it, with the ontology's shapes and colours kept (the owner's ruling R249).
//
// Which test fails if it is broken (rule 12):
//  - a legend type name not in its channel's colour (a token)                                                                          -> GD1
//  - a link row without a line sample, or with "(shown)" written where a sighted reader sees it, or no count                            -> GD1
//  - "Icons by value" drawn open, not behind a closed disclosure                                                                        -> GD2
//  - links drawn at one weight and colour; the chosen item's links not heavy and black; no link word on them; a word on the others      -> GD3
//  - the zoom stack cut off by, or over, the legend or the selection bar at 1440, 1280 or 1024 (R225)                                    -> GD4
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
import { GAPS_ENTITY_TYPES } from "./graphGapsWorld.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "graph-organic-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});


const PEOPLE = Array.from({ length: 6 }, (_, i) => nodeOf(`d-p${i}`, "Person", { family_name: `Okafor-${i}`, given_names: "Lee" }));
const INCIDENTS = Array.from({ length: 3 }, (_, i) => nodeOf(`d-i${i}`, "Incident", { name: `Find: spice, Yard ${"ABC"[i]}` }));
const PAIRS: [string, string, string][] = [["d-p0", "d-i0", "NAMED_IN"], ["d-p1", "d-i0", "NAMED_IN"], ["d-p2", "d-i1", "PRESENT_AT"], ["d-p3", "d-i1", "PRESENT_AT"], ["d-p4", "d-i2", "NAMED_IN"], ["d-p5", "d-i2", "PRESENT_AT"], ["d-p0", "d-p1", "ASSOCIATE_OF"]];
const SNAPSHOT = { seq: 1, op: "snapshot", withheld: false, nodes: [...PEOPLE, ...INCIDENTS], edges: PAIRS.map(([s, t, type], i) => ({ ...edgeOf(`d-e${i}`, s, t), type })) };
const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });

async function open(page: Page, width: number, body: () => Promise<void>, snapshot: unknown = SNAPSHOT, height = 900): Promise<void> {
  await page.setViewportSize({ width, height });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await page.waitForTimeout(900);
      await body();
    },
    { snapshots: [snapshot], level: "editor", world: { around: {}, entityTypes: GAPS_ENTITY_TYPES } as never },
  );
}
const token = (page: Page, name: string): Promise<string> => page.evaluate((n) => getComputedStyle(document.getElementById("graph") as HTMLElement).getPropertyValue(n).trim(), name);
const rgbOf = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const rgb = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

test("GD1 at 1440: the legend names each type in its own colour, and each link kind has a line sample, its words and its count, with no '(shown)' written", async ({ page }) => {
  await open(page, 1440, async () => {
    const person = page.locator("#live-graph-legend-items li", { hasText: "Person" });
    const indigo = await token(page, "--ch-indigo");
    expect(await person.evaluate((el) => getComputedStyle(el).color), "Person's name in its channel's colour").toBe(rgb(indigo));
    const rows = page.locator("#live-graph-legend-types li");
    await expect(rows).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const row = rows.nth(i);
      await expect(row.locator(".live-graph__line"), "a line sample").toHaveCount(1);
      // What a sighted reader sees: the row's text less what is visually hidden (a clipped box, one pixel).
      const seen = await row.evaluate((el) => {
        const clone = el.cloneNode(true) as HTMLElement;
        clone.querySelectorAll(".live-graph__state").forEach((hidden) => hidden.remove());
        return clone.textContent ?? "";
      });
      expect(seen, `row ${i}: visible words`).not.toMatch(/shown|left out/);
      expect(await row.locator(".live-graph__state").evaluate((el) => el.getBoundingClientRect().width), "the state's words are clipped").toBeLessThanOrEqual(1);
      expect(await row.locator(".live-graph__legend-count").innerText()).toMatch(/^\d+$/);
    }
    // The state is still said to a screen reader, and by the button's pressed state.
    await expect(page.getByRole("button", { name: /Associate of.*shown/ })).toHaveAttribute("aria-pressed", "true");
  });
});

// R259 (spec 02, "Provenance is stroke"): the legend says how a link is known, each state as it is drawn, in the words the Inspector and the Matrix use.
const stated = (state: string, edge: ReturnType<typeof edgeOf>) => ({ ...edge, provenance: { ...edge.provenance, state } });
const STROKE_SNAPSHOT = {
  ...SNAPSHOT,
  edges: SNAPSHOT.edges.map((e, i) => (i === 1 ? stated("inferred", e) : i === 2 ? stated("unresolved", e) : e)),
};
const ASSERTED_ONLY = { ...SNAPSHOT, edges: SNAPSHOT.edges.slice(0, 3) };

test("GD1b at 1440: the legend lists how a link is known with a solid, a dashed and a dotted sample and the Inspector's own words, and only the states on the graph", async ({ page }) => {
  await open(page, 1440, async () => {
    const box = page.locator("#live-graph-legend-strokes");
    await expect(box).toBeVisible();
    await expect(box.getByRole("heading", { name: "How a link is known" })).toBeVisible();
    const rows = box.locator("li");
    await expect(rows).toHaveText(["Recorded", "Inferred by a model, not yet confirmed", "Not yet matched"]);
    const ink = await token(page, "--text-secondary");
    const sample = async (state: string): Promise<{ image: string; colour: string; width: number; height: number }> =>
      rows.locator(`.live-graph__line--${state}`).evaluate((el) => {
        const style = getComputedStyle(el);
        return { image: style.backgroundImage, colour: style.backgroundImage, width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height };
      });
    const asserted = await sample("asserted");
    const inferred = await sample("inferred");
    const unresolved = await sample("unresolved");
    expect(asserted.image, "solid: no repeat").not.toContain("repeating");
    // Dashed 8 on and 4 off, dotted 3 on and 4 off, in pixels as the canvas draws them; no colour of their own, the links' ink.
    expect(inferred.image, "dashed 8 on, 4 off").toMatch(/repeating-linear-gradient/);
    expect(inferred.image).toMatch(/8px/);
    expect(inferred.image).toMatch(/12px/);
    expect(unresolved.image, "dotted 3 on, 4 off").toMatch(/repeating-linear-gradient/);
    expect(unresolved.image).toMatch(/3px/);
    expect(unresolved.image).toMatch(/7px/);
    for (const one of [asserted, inferred, unresolved]) {
      expect(one.height, "a line, not a block").toBeLessThanOrEqual(2.5);
      expect(one.width, "long enough to show a dash and a dot").toBeGreaterThanOrEqual(24);
      expect(one.colour).toContain(rgbOf(ink));
    }
    // The samples are for the eye alone; the words carry the meaning.
    await expect(rows.locator(".live-graph__line").first()).toHaveAttribute("aria-hidden", "true");
  }, STROKE_SNAPSHOT);
});

test("GD1c at 1440: a state with no link on the graph is not listed, and a graph of recorded links lists Recorded alone", async ({ page }) => {
  await open(page, 1440, async () => {
    const box = page.locator("#live-graph-legend-strokes");
    await expect(box).toBeVisible();
    await expect(box.locator("li")).toHaveText(["Recorded"]);
    await expect(box.locator("li")).toHaveCount(1);
  }, ASSERTED_ONLY);
});

test("GD2 at 1440: 'Icons by value' is behind a closed disclosure, and the legend is no wider than the prototype's 200 pixels plus its padding", async ({ page }) => {
  await open(page, 1440, async () => {
    const box = (await page.locator("#live-graph-legend").boundingBox()) as { width: number };
    expect(box.width, "the legend's width").toBeLessThanOrEqual(240);
    const details = page.locator("details#live-graph-legend-icons-details");
    await expect(details).toHaveCount(1);
    expect(await details.getAttribute("open")).toBeNull();
  });
});

test("GD3 at 1440: links are drawn at 1.4 in the secondary ink; the chosen item's links at 2.4 in black and each says its kind; no other link has a word", async ({ page }) => {
  await open(page, 1440, async () => {
    const canvas = canvasOf(page);
    await expect(canvas).toHaveAttribute("data-links-labelled", "0");
    await expect(canvas).toHaveAttribute("data-link-weights", "1.4");
    await canvas.focus();
    await expect(canvas).toHaveAttribute("data-selected", "1");
    const degree = Number(await canvas.getAttribute("data-links-lit"));
    expect(degree, "the chosen item's links").toBeGreaterThan(0);
    await expect(canvas).toHaveAttribute("data-links-labelled", String(degree));
    await expect(canvas).toHaveAttribute("data-link-weights", "1.4,2.4");
    expect(await canvas.getAttribute("data-link-colours")).toBe(`${await token(page, "--text-secondary")},${await token(page, "--text-primary")}`);
    await page.keyboard.press("Escape");
  });
});

for (const [width, height] of [[1440, 900], [1280, 800], [1024, 768]] as const) {
  test(`GD4 at ${width}: the zoom stack lies inside the canvas and clear of the legend and the selection bar`, async ({ page }) => {
    await open(page, width, async () => {
      await canvasOf(page).focus();
      await expect(page.locator("#live-graph-selection")).toBeVisible();
      const zoom = (await page.locator(".live-graph__zoom").boundingBox()) as { x: number; y: number; width: number; height: number };
      const canvas = (await canvasOf(page).boundingBox()) as { x: number; y: number; width: number; height: number };
      expect(zoom.x).toBeGreaterThanOrEqual(canvas.x);
      expect(zoom.y).toBeGreaterThanOrEqual(canvas.y);
      expect(zoom.x + zoom.width).toBeLessThanOrEqual(canvas.x + canvas.width);
      expect(zoom.y + zoom.height).toBeLessThanOrEqual(canvas.y + canvas.height);
      for (const other of ["#live-graph-legend", "#live-graph-selection"]) {
        const o = (await page.locator(other).boundingBox()) as { x: number; y: number; width: number; height: number };
        const apart = zoom.x + zoom.width <= o.x || o.x + o.width <= zoom.x || zoom.y + zoom.height <= o.y || o.y + o.height <= zoom.y;
        expect(apart, `the zoom stack over ${other}`).toBe(true);
      }
    }, SNAPSHOT, height);
  });
}
