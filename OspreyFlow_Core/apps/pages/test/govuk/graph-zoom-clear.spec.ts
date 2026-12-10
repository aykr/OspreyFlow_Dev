// R225 and P4 (the owner's 7b): the zoom controls never cover content, at any width. At 1440, 1024 and 390, on the empty graph (its most
// connected list) and on a graph with items, no zoom control's box meets the box of any other visible content element: headings, list rows,
// buttons, links, fields, summaries and the status lines (the canvas's own drawing, the backdrop the zoom lies on, is not content).
// Boxes are clipped by their scrolling ancestors first, so a row scrolled out of the empty list's own window is not counted.
//
// Red at 0608a6b81 (the real page, run 10 December 2026): ZC1 at 390 fails on "the list lies inside the canvas's box" (the list was drawn
// above the canvas and ran past it); in this world at 390x900 the zoom met no content there, so the overlap check itself was shown red by
// a plant instead: the zoom moved to the canvas's top left (`top` for `bottom`) meets the empty list and the graph's own links, ZC1 and ZC2
// at every width. Run: `npx playwright test --config test/govuk/playwright.config.ts graph-zoom-clear`
// from `OspreyFlow_Core/apps/pages`. Measured as a deployment draws it (the pack's stylesheet joined in).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error a plain .mjs build script
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import { openCases, withCases } from "./casesServer.js";
import { RANKED } from "./graphEmptyWalk.js";
import { viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "graph-zoom-clear-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ITEMS: [string, string, Record<string, unknown>][] = [
  ["z-a", "Person", { family_name: "Okafor", given_names: "Lee" }],
  ["z-b", "Person", { family_name: "Vance", given_names: "Ryan" }],
  ["z-c", "Location", { name: "Wing F" }],
  ["z-d", "Device", { name: "Seized handset" }],
];
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: ITEMS.map(([id, type, p]) => nodeOf(id, type, p)),
  edges: [
    { ...edgeOf("z-e0", "z-a", "z-c"), type: "HELD_AT" },
    { ...edgeOf("z-e1", "z-b", "z-c"), type: "HELD_AT" },
    { ...edgeOf("z-e2", "z-d", "z-c"), type: "FOUND_IN" },
  ],
};

/** Each zoom control that meets another visible content element, as words; none when the zoom is clear. */
async function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type R = { left: number; top: number; right: number; bottom: number };
    const rectOf = (el: Element): R | null => {
      const b = el.getBoundingClientRect();
      let r: R = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
      for (let a = el.parentElement; a; a = a.parentElement) {
        const o = getComputedStyle(a);
        if (o.overflowX !== "visible" || o.overflowY !== "visible") {
          const c = a.getBoundingClientRect();
          r = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
        }
      }
      return r.right - r.left > 1 && r.bottom - r.top > 1 ? r : null;
    };
    const shown = (el: Element): boolean => {
      for (let a: Element | null = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.display === "none" || s.visibility === "hidden" || a.hasAttribute("hidden")) return false;
      }
      return true;
    };
    const label = (el: Element): string => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}: ${(el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)}`;
    const zoom = Array.from(document.querySelectorAll(".live-graph__zoom button")).filter(shown);
    const content = Array.from(document.querySelectorAll("h1, h2, h3, h4, li, button, a[href], input, select, textarea, summary, label, [role=status], p")).filter(
      (el) => shown(el) && !el.closest(".live-graph__zoom") && !el.closest("#graph") && el.textContent !== "" ,
    );
    const out: string[] = [];
    for (const z of zoom) {
      const zr = rectOf(z);
      if (zr === null) continue;
      for (const el of content) {
        // The ancestors of a content element that holds the zoom (a list, a region) are not content under it: only a box that meets it.
        if (el.contains(z)) continue;
        const r = rectOf(el);
        if (r === null) continue;
        const w = Math.min(zr.right, r.right) - Math.max(zr.left, r.left);
        const h = Math.min(zr.bottom, r.bottom) - Math.max(zr.top, r.top);
        if (w > 1 && h > 1) out.push(`${label(z)} meets ${label(el)}`);
      }
    }
    return out;
  });
}

for (const width of [1440, 1024, 390]) {
  test(`ZC1 (R225) at ${width}: on the empty graph no zoom control meets any other visible content`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withCases(
      assets,
      async (base) => {
        await openCases(page, base, "/cases/graph?case=k-harbour");
        await expect(page.locator("#live-graph-empty")).toBeVisible();
        await expect(page.locator(".live-graph__zoom button")).toHaveCount(3);
        // The list is the canvas's own: inside the stage, and never beyond the canvas.
        const inCanvas = await page.evaluate(() => {
          const empty = document.getElementById("live-graph-empty")?.getBoundingClientRect();
          const stage = document.getElementById("live-graph-stage")?.getBoundingClientRect();
          return empty !== undefined && stage !== undefined && empty.left >= stage.left - 1 && empty.right <= stage.right + 1 && empty.top >= stage.top - 1 && empty.bottom <= stage.bottom + 1;
        });
        expect(inCanvas, "the list lies inside the canvas's box").toBe(true);
        expect(await overlaps(page)).toEqual([]);
      },
      "reader",
      { most_connected: { "k-harbour": RANKED } },
    );
  });

  test(`ZC2 (R225) at ${width}: on a graph with items no zoom control meets any other visible content`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(page.locator(".live-graph__zoom button")).toHaveCount(3);
        expect(await overlaps(page)).toEqual([]);
      },
      { snapshots: [SNAPSHOT], level: "editor" },
    );
  });
}
