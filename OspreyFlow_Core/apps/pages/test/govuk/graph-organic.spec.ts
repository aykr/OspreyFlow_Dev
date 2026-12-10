// R241 (10 December 2026), the Organic layout's collapse: with 47 items (29 people and 18 incidents, 91 links) the first, Organic drawing was a
// narrow strip with the labels on top of each other. The world is synthetic and of that size and mix; the real page lays it out.
//
// Which test fails if it is broken (rule 12):
//  - the first drawing of 47 items and 91 links a narrow strip (its width or its height under a third of the other's, in the canvas's pixels) -> GO1
//  - two of its labels drawn over each other, or an item left unnamed                                                                          -> GO1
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

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });

for (const width of [1280, 1440]) {
  test(`GO1 at ${width}: 47 items and 91 links, laid out Organic at first, are not a strip and their labels are clear of each other`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-first-layout", "organic");
        await expect.poll(async () => (await canvasOf(page).getAttribute("data-drawn-extent")) ?? "").not.toBe("");
        await page.waitForTimeout(600);
        const [left, top, right, bottom] = ((await canvasOf(page).getAttribute("data-drawn-extent")) ?? "").split(",").map(Number) as [number, number, number, number];
        const w = right - left;
        const h = bottom - top;
        const thin = Math.min(w, h) / Math.max(w, h);
        expect(thin, `the drawing is ${w.toFixed(0)} by ${h.toFixed(0)} pixels`).toBeGreaterThanOrEqual(0.33);
        expect(await canvasOf(page).getAttribute("data-label-overlaps"), "two labels drawn over each other").toBe("0");
        expect(await canvasOf(page).getAttribute("data-labels-hidden"), "items drawn with no label").toBe("0");
      },
      { snapshots: [SNAPSHOT], level: "editor" },
    );
  });
}
