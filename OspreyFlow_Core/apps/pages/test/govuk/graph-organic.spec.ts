// R241 (10 December 2026), the Organic layout's collapse: with 47 items (29 people and 18 incidents, 91 links) the first, Organic drawing was a
// narrow strip with the labels on top of each other. The world is synthetic and of that size and mix; the real page lays it out.
//
// Which test fails if it is broken (rule 12):
//  - the first drawing of 47 items and 91 links a narrow strip (its width or its height under a third of the other's, in the canvas's pixels) -> GO1
//  - the drawing not filling the room, two drawn labels over each other, labels hidden with no sentence saying how many                        -> GO1
//  - a name hidden by the thinning not appearing while the pointer is on its item, or when the item is chosen                                  -> GO2
//  - the chosen item left unnamed as the keyboard walks the items (CLAUDE.md rule 13)                                                          -> GO3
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
  const dir = mkdtempSync(join(tmpdir(), "graph-organic-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const FAMILY = ["Okafor", "Vance", "Fairlop", "Marsh", "Delacroix", "Hartley", "Quinn", "Abara", "Nwosu", "Kerrigan"];
const GIVEN = ["Lee", "Ryan", "Dominic", "Priya", "Tomas", "Aisha", "Callum", "Mei", "Jonah", "Sade"];
const PEOPLE = Array.from({ length: 29 }, (_, i) => nodeOf(`o-p${i}`, "Person", { family_name: `${FAMILY[i % 10]}-${i}`, given_names: GIVEN[(i * 3) % 10] }));
const INCIDENTS = Array.from({ length: 18 }, (_, i) => nodeOf(`o-i${i}`, "Incident", { name: `Find: ${["improvised weapon", "mobile phone", "spice", "SIM card"][i % 4]}, Yard ${"ABCDEFG"[i % 7]} (IR-2026-${String(i + 1).padStart(4, "0")})` }));
const EDGES: { source: string; target: string }[] = [];
for (let k = 0; EDGES.length < 91; k++) {
  const source = `o-p${(k * 7 + 3) % 29}`;
  const target = `o-i${(k * 5 + Math.floor(k / 18)) % 18}`;
  if (!EDGES.some((e) => e.source === source && e.target === target)) EDGES.push({ source, target });
}
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [...PEOPLE, ...INCIDENTS],
  edges: EDGES.map((e, i) => ({ ...edgeOf(`o-e${i}`, e.source, e.target), type: i % 2 === 0 ? "NAMED_IN" : "PRESENT_AT" })),
};

// The route Find paths gives, as the conduit fixture computes it over these items and links.
const PATHS_CASE = {
  id: "k-harbour",
  name: "Harbour watch",
  owning_unit: "keyboard-unit",
  nodes: SNAPSHOT.nodes.map((n) => ({ id: n.id, type: n.type, properties: n.properties as Record<string, unknown> })),
  edges: SNAPSHOT.edges.map((e) => ({ id: e.id, type: e.type, source: e.source, target: e.target, occurrences: 1 })),
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });

const ITEMS = 47;
const note = (page: Page): Locator => page.locator("#live-graph-labels-note");

async function open(page: Page, width: number, body: () => Promise<void>): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-first-layout", "organic");
      await expect.poll(async () => (await canvasOf(page).getAttribute("data-drawn-extent")) ?? "").not.toBe("");
      await page.waitForTimeout(700);
      await body();
    },
    { snapshots: [SNAPSHOT], level: "editor", paths: PATHS_CASE },
  );
}
const attr = async (page: Page, name: string): Promise<string> => (await canvasOf(page).getAttribute(name)) ?? "";
const hiddenNow = async (page: Page): Promise<number> => Number(await attr(page, "data-labels-hidden"));

for (const width of [1280, 1440]) {
  test(`GO1 at ${width}: 47 items and 91 links, laid out Organic at first, fill the room, with the drawn labels clear of each other and the hidden ones counted in words`, async ({ page }) => {
    await open(page, width, async () => {
      const [left, top, right, bottom] = (await attr(page, "data-drawn-extent")).split(",").map(Number) as [number, number, number, number];
      const w = right - left;
      const h = bottom - top;
      expect(Math.min(w, h) / Math.max(w, h), `the drawing is ${w.toFixed(0)} by ${h.toFixed(0)} pixels`).toBeGreaterThanOrEqual(0.33);
      const canvas = (await canvasOf(page).boundingBox()) as { width: number; height: number };
      const legend = (await page.locator("#live-graph-legend").boundingBox()) as { width: number };
      const across = w / (canvas.width - legend.width);
      const down = h / canvas.height;
      expect(Math.max(across, down), `the drawing fills ${across.toFixed(2)} across and ${down.toFixed(2)} down`).toBeGreaterThanOrEqual(0.6);
      expect(await attr(page, "data-label-overlaps"), "two drawn labels over each other").toBe("0");
      // Thinned: some labels are not drawn, and the page says how many are, in words (a status a screen reader reads as the canvas's description).
      const hidden = await hiddenNow(page);
      expect(hidden, "labels not drawn").toBeGreaterThan(0);
      const shown = ITEMS - hidden;
      await expect(note(page)).toHaveText(`Labels shown for ${shown} of ${ITEMS} items. Hover or choose an item to see its name.`);
      expect(shown, "most labels that can be written clear are written").toBeGreaterThanOrEqual(12);
      await expect(canvasOf(page)).toHaveAttribute("aria-describedby", /live-graph-labels-note/);
    });
  });
}

// Finds an item whose name is hidden: chooses each in turn by the keyboard, moves the choice on, and puts the pointer where the first was.
test("GO2 at 1440: a name the thinning hides appears while the pointer is on its item, and when the item is chosen", async ({ page }) => {
  await open(page, 1440, async () => {
    await canvasOf(page).focus();
    await expect(canvasOf(page)).toHaveAttribute("data-selected", "1");
    const box = (await canvasOf(page).boundingBox()) as { x: number; y: number };
    let found = false;
    for (let tries = 0; tries < 12 && !found; tries++) {
      const at = (await attr(page, "data-focused-screen")).split(",").map(Number) as [number, number];
      await page.keyboard.press("Control+Shift+ArrowRight"); // the choice moves on, so the item left is no longer chosen
      await page.waitForTimeout(300);
      await page.mouse.move(box.x + 5, box.y + 5);
      await page.waitForTimeout(200);
      const before = await hiddenNow(page);
      await page.mouse.move(box.x + at[0], box.y + at[1]);
      await page.waitForTimeout(300);
      if ((await hiddenNow(page)) === before - 1) {
        found = true;
        // Chosen by the pointer: it is named, and the hover is not what names it.
        await page.mouse.click(box.x + at[0], box.y + at[1]);
        await page.mouse.move(box.x + 5, box.y + 5);
        await page.waitForTimeout(300);
        await expect(canvasOf(page)).toHaveAttribute("data-chosen-labelled", "1");
        expect(await hiddenNow(page), "the name stays after the pointer leaves").toBeLessThan(before);
      }
    }
    expect(found, "an item whose name the thinning hid, and which the pointer on it named").toBe(true);
  });
});

// Rule 13: the keyboard reaches the choice, and the item chosen is always named.
test("GO3 at 1440: walking the items by the keyboard, the item chosen is named, and the page's sentence stays", async ({ page }) => {
  await open(page, 1440, async () => {
    await canvasOf(page).focus();
    for (let step = 0; step < 6; step++) {
      await expect(canvasOf(page)).toHaveAttribute("data-chosen-labelled", "1");
      expect(await attr(page, "data-label-overlaps"), `two drawn labels over each other at step ${step}`).toBe("0");
      await page.keyboard.press("Control+Shift+ArrowRight");
      await page.waitForTimeout(250);
    }
    await expect(note(page)).toContainText(`of ${ITEMS} items. Hover or choose an item to see its name.`);
  });
});

// ADR-071 item 1: an item on a found path is always named, however crowded the graph. The route is found by the keyboard, as `keyboard/live-graph.spec.ts` LF1 finds one.
for (const downs of [3, 7, 11]) {
  test(`GO4 at 1440: every item on a route lit by Find paths is named, though the graph's labels are thinned (the ${downs}th item as its end)`, async ({ page }) => {
    await open(page, 1440, async () => {
      await canvasOf(page).focus();
      await expect(canvasOf(page)).toHaveAttribute("data-selected", "1");
      await page.keyboard.press("\\");
      await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("End");
      await expect(page.getByRole("menuitem", { name: "Find paths…" })).toBeFocused();
      await page.keyboard.press("Enter");
      const to = page.locator("#live-graph-paths-to").locator("input:checked, select");
      await expect(to).toBeFocused();
      for (let i = 0; i < downs; i += 1) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await expect(canvasOf(page)).toHaveAttribute("data-path-lit", /^[2-9]/);
      await page.waitForTimeout(500);
      await expect(canvasOf(page)).toHaveAttribute("data-route-labelled", "1");
      expect(await attr(page, "data-label-overlaps"), "the route's names over others'").toBe("0");
    });
  });
}
