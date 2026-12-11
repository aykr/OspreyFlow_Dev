// 0.7.5 group 4, GRAPH (d): the live graph page as the browser lays it out, at 1280 and 1440 wide, against the owner's ruling R79 and
// the agreed design (wave2f screen 2; the design-gap table's rows 6 to 10). What the server draws is `test/batch8/graph-layout.test.ts`'s.
// The stylesheet is built as the real build builds it (`apps/pages/scripts/build.mjs`): GOV.UK Frontend's own sheet joins the one stylesheet, so
// every size measured here is the deployed page's. The world is `liveGraphServer.ts`'s, its items synthetic.
//
// Which test fails if it is broken (rule 12):
//  - the case's title and the jumps on more than one row (the views are the case's tabs, FE2); the toolbar more than two rows, or not the column's width;
//    the canvas pushed down the page by what is above it (row 6, A)                                                          -> GLB1
//  - the graph and the side column not filling the window's height, or the canvas not growing with a taller window (B)       -> GLB2
//  - the legend, the zoom or the selection bar anywhere but on the canvas; the legend a long list (rows 6 and 7)             -> GLB3
//  - the chosen item shown under the canvas, not at the top of the side column's Inspector; no Provenance there (row 8)       -> GLB4
//  - the side column scrolling away with the page, or not scrolling on its own (C)                                           -> GLB5
//  - text in the page at 14 or 15px, or smaller (R79: 19px for reading, 16px for dense areas, nothing at 14 or 15px)          -> GLB6
//  - more than one primary (green) button in the graph's working area (R79)                                                  -> GLB6
//  - the Matrix view's rows unreadable (row 10: dark on dark)                                                                -> GLB7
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
  const dir = mkdtempSync(join(tmpdir(), "graph-layout-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

// Ten items and twelve links, shaped like the design's case; synthetic.
const ITEMS: [string, string, Record<string, unknown>][] = [
  ["s-incident", "Incident", { name: "Throw-over, Yard 04" }],
  ["s-prison", "Establishment", { name: "Fenwick Moor Prison" }],
  ["s-wing", "Location", { name: "Wing F" }],
  ["s-yard3", "Location", { name: "Yard 03" }],
  ["s-yard4", "Location", { name: "Yard 04" }],
  ["s-okafor", "Person", { family_name: "Okafor", given_names: "Lee" }],
  ["s-vance", "Person", { family_name: "Vance", given_names: "Ryan" }],
  ["s-fairlop", "Person", { family_name: "Fairlop", given_names: "Dominic" }],
  ["s-handset", "Device", { name: "Seized handset" }],
  ["s-phone", "Phone", { number: "07700 900418" }],
];
const LINKS: [string, string, string][] = [
  ["s-wing", "s-prison", "PART_OF"],
  ["s-yard3", "s-prison", "PART_OF"],
  ["s-yard4", "s-prison", "PART_OF"],
  ["s-yard3", "s-wing", "BESIDE"],
  ["s-yard4", "s-wing", "BESIDE"],
  ["s-incident", "s-yard4", "HAPPENED_AT"],
  ["s-okafor", "s-wing", "HELD_AT"],
  ["s-vance", "s-wing", "HELD_AT"],
  ["s-fairlop", "s-wing", "HELD_AT"],
  ["s-fairlop", "s-incident", "NAMED_IN"],
  ["s-handset", "s-wing", "FOUND_IN"],
  ["s-vance", "s-phone", "USED"],
];
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: ITEMS.map(([id, type, p]) => nodeOf(id, type, p)),
  edges: LINKS.map(([s, t, type], i) => ({ ...edgeOf(`s-e${i}`, s, t), type })),
};

// Dated events over March and April, so the timeline is open under the canvas, as on a case that has them.
const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 2, 1);
const dayBuckets = Array.from({ length: 61 }, (_, i) => ({ start: new Date(START + i * DAY_MS).toISOString(), end: new Date(START + (i + 1) * DAY_MS).toISOString(), weekday: null, hour: null, label: null, count: (i * 7) % 9 }));
const weekBuckets = Array.from({ length: 168 }, (_, i) => ({ start: null, end: null, weekday: Math.floor(i / 24), hour: i % 24, label: null, count: (i * 5) % 4 }));
const HISTOGRAM = {
  day: { bucketing: "fixed_interval", buckets: dayBuckets, total: dayBuckets.reduce((n, b) => n + b.count, 0) },
  week: { bucketing: "weekday_hour", buckets: weekBuckets, total: weekBuckets.reduce((n, b) => n + b.count, 0) },
};

type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator): Promise<Box> => {
  const b = await l.boundingBox();
  if (b === null) throw new Error("not drawn");
  return b;
};
const inside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1;

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const side = (page: Page): Locator => page.locator('[data-panel-frame="side"]');

async function open(page: Page, width: number, height: number, body: (page: Page) => Promise<void>, world: { snapshot?: unknown; rights?: string[] } = {}): Promise<void> {
  await page.setViewportSize({ width, height });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await body(page);
    },
    { snapshots: [world.snapshot ?? SNAPSHOT], level: "editor", histogram: HISTOGRAM, ...(world.rights ? { rights: world.rights } : {}) },
  );
}

/** The drawing's extent on the canvas, labels included, as the module says it (`data-drawn-extent`: left, top, right, bottom, in the
 * canvas's pixels; no id). */
async function drawnExtent(page: Page): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const said = (await canvasOf(page).getAttribute("data-drawn-extent")) ?? "";
  const [left, top, right, bottom] = said.split(",").map(Number);
  if ([left, top, right, bottom].some((n) => n === undefined || Number.isNaN(n))) throw new Error(`no drawn extent: "${said}"`);
  return { left: left as number, top: top as number, right: right as number, bottom: bottom as number };
}

/** The foot of the frame's pinned rows (FE1, R96): the service navigation row's bottom, in the window. */
async function pinnedFoot(page: Page): Promise<number> {
  const nav = await page.locator(".govuk-service-navigation").boundingBox();
  if (nav === null) throw new Error("no service navigation");
  return nav.y + nav.height;
}

for (const width of [1280, 1440]) {
  // The conductor's note of 10:44 (the Preview's demo graph, `screens/preview-1044/graph-built.png`, against the prototype's `graph`
  // screen): on first open the items were where their ids scattered them, small and bunched, labels over each other. The first
  // drawing is laid out (Organic, the layout the page offers first) and fitted: it fills at least 60% of the room the legend leaves,
  // across or down; no two items' labels overlap and none is left out; each item is drawn large enough to see and to take.
  test(`GLB8 at ${width}: the first drawing is laid out and fitted: it fills the room, its labels clear of each other`, async ({ page }) => {
    await open(page, width, 900, async () => {
      await expect(canvasOf(page)).toHaveAttribute("data-first-layout", "organic");
      await expect.poll(async () => (await canvasOf(page).getAttribute("data-drawn-extent")) ?? "").not.toBe("");
      await page.waitForTimeout(400);
      const drawn = await drawnExtent(page);
      const canvas = await box(canvasOf(page));
      const legend = await box(page.locator("#live-graph-legend"));
      const room = canvas.width - legend.width;
      const across = (drawn.right - drawn.left) / room;
      const down = (drawn.bottom - drawn.top) / canvas.height;
      expect(Math.max(across, down), `the drawing fills ${across.toFixed(2)} across and ${down.toFixed(2)} down`).toBeGreaterThanOrEqual(0.6);
      const labels = await canvasOf(page).getAttribute("data-label-overlaps");
      expect(labels, "two labels drawn over each other").toBe("0");
      // No label is left out to keep them clear (Sigma's label grid thins a crowded drawing's labels): on ten items, every one is named.
      expect(await canvasOf(page).getAttribute("data-labels-hidden"), "items drawn with no label").toBe("0");
      // Each item is drawn large enough to see and to take with the pointer, as the prototype's are (its shapes are 16 to 20px), not a dot.
      const smallest = Number((await canvasOf(page).getAttribute("data-smallest-item")) ?? "0");
      expect(smallest, "the smallest item's width on the screen, in pixels").toBeGreaterThanOrEqual(12);
      // Nothing is drawn under the zoom buttons, which lie on the canvas in its corner.
      const zoom = await box(page.locator(".live-graph__zoom"));
      const under = { left: zoom.x - canvas.x, right: zoom.x - canvas.x + zoom.width, top: zoom.y - canvas.y, bottom: zoom.y - canvas.y + zoom.height };
      const clear = drawn.right <= under.left || drawn.left >= under.right || drawn.bottom <= under.top || drawn.top >= under.bottom;
      expect(clear, `the drawing ${JSON.stringify(drawn)} and the zoom buttons ${JSON.stringify(under)}`).toBe(true);
    });
  });

  test(`GLB1 at ${width}: no title row of the graph's own; the toolbar one or two rows across the column; the canvas close under the case's name`, async ({ page }) => {
    await open(page, width, 900, async () => {
      // FE1 (the owner's ruling (b)): the case's name is the view's h1. FC2 (the final prototype): no "Live graph: …" row under it.
      await expect(page.locator("main .live-graph__title-row")).toHaveCount(0);
      const row = await box(page.locator("main nav[aria-label='This case']"));
      const toolbar = await box(page.locator(".live-graph__toolbar"));
      const main = await box(page.locator(".panel-frames__main"));
      expect(toolbar.height).toBeLessThanOrEqual(2 * 48 + 24);
      expect(toolbar.width).toBeGreaterThan(main.width - 2);
      const canvas = await box(canvasOf(page));
      // Close under the case's row of links: the toolbar and its one line of help between them, nothing more.
      expect(canvas.y - (row.y + row.height)).toBeLessThan(200);
    });
  });

  // The owner's answer 2 (5 December 2026): Communities and Ranking are display options in the toolbar beside Layout; the ranking's
  // figures are in the side column's Metrics panel.
  test(`GLB1b at ${width}: Communities and Ranking in the toolbar beside Layout; Ranking's figures in the side column's Metrics`, async ({ page }) => {
    await open(page, width, 900, async () => {
      const toolbar = page.locator(".live-graph__toolbar");
      const communities = toolbar.getByRole("button", { name: "Communities", exact: true });
      const ranking = toolbar.getByRole("button", { name: "Ranking", exact: true });
      await expect(communities).toBeVisible();
      await expect(ranking).toBeVisible();
      // Beside Layout: the layout's list, then Communities and Ranking, in that order, before Labels.
      const order = await toolbar.locator("select, button").evaluateAll((els) => els.map((el) => (el.tagName === "SELECT" ? "Layout" : (el.textContent ?? "").trim())));
      const at = (name: string): number => order.indexOf(name);
      expect(at("Layout")).toBeGreaterThanOrEqual(0);
      expect(at("Communities")).toBeGreaterThan(at("Layout"));
      expect(at("Ranking")).toBeGreaterThan(at("Communities"));
      expect(at("Labels")).toBeGreaterThan(at("Ranking"));
      await ranking.click();
      await expect(ranking).toHaveAttribute("aria-expanded", "true");
      // Opened in the side column's Analyse panel (P5), which Ranking unfolds. (This world answers no metric: the figures themselves are
      // keyboard/live-metrics.spec.ts MT15a's, in a world that does.)
      const figures = page.locator('#analyse #live-metrics-body');
      await expect(figures).toBeVisible();
      await expect(page.locator('[data-panel-slot="connections"]')).toHaveAttribute("data-folded", "false");
    });
  });

  test(`GLB2 at ${width}: the graph and the side column fill the window's height, and the canvas grows with a taller window`, async ({ page }) => {
    let short = 0;
    await open(page, width, 900, async () => {
      await page.locator("[data-panel-frames]").evaluate((el) => el.scrollIntoView({ block: "start" }));
      // A little past the frames' top, so the side column is held there: a scroll lands on a whole pixel, and the frame above may not
      // (FE2's case header), so at the frames' very top the column can sit a fraction of a pixel below the window's top, not yet held.
      await page.evaluate(() => window.scrollBy(0, 40));
      const canvas = await box(canvasOf(page));
      const column = await box(side(page));
      expect(canvas.y + canvas.height).toBeLessThanOrEqual(900);
      expect(canvas.height).toBeGreaterThanOrEqual(380);
      // Held just below the frame's pinned rows (FE1, R96: the strip and the navigation row stay at the top), never under them.
      expect(Math.abs(column.y - (await pinnedFoot(page)))).toBeLessThanOrEqual(1);
      expect(column.y + column.height).toBeGreaterThanOrEqual(899);
      short = canvas.height;
    });
    await open(page, width, 1200, async () => {
      expect((await box(canvasOf(page))).height).toBeGreaterThanOrEqual(short + 250);
    });
  });

  test(`GLB3 at ${width}: the legend, the zoom and the selection bar lie on the canvas; the legend is a compact box with counts`, async ({ page }) => {
    await open(page, width, 900, async () => {
      await canvasOf(page).focus();
      await expect(page.locator("#live-graph-selection")).toBeVisible();
      const canvas = await box(canvasOf(page));
      for (const part of ["#live-graph-legend", ".live-graph__zoom", "#live-graph-selection"]) expect(inside(await box(page.locator(part)), canvas), part).toBe(true);
      const legend = await box(page.locator("#live-graph-legend"));
      expect(legend.width).toBeLessThanOrEqual(280);
      // The design's legend: each item type and each link type, with how many are on the graph.
      await expect(page.locator("#live-graph-legend-items")).toContainText("Location 3");
      await expect(page.locator("#live-graph-legend-types")).toContainText("Held at");
      await expect(page.locator("#live-graph-legend-types li").filter({ hasText: "Held at" })).toContainText("3");
    });
  });

  // The review's M1: an absolute bar at left 50% shrank to half the stage, and at 1280 its last action ran past it, white on the canvas.
  test(`GLB3b at ${width}: the selection bar holds every action of the fullest selection inside it`, async ({ page }) => {
    await open(
      page,
      width,
      900,
      async () => {
        await canvasOf(page).focus();
        // A second item into the selection: walk to the next item and add it with Space (two items offer the most actions).
        await page.keyboard.press("Control+Shift+ArrowRight");
        await page.keyboard.press("Space");
        await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
        const bar = page.locator("#live-graph-selection");
        await expect(bar.locator("summary", { hasText: "More" })).toBeVisible();
        expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        const barBox = await box(bar);
        // 0.7.5 N2: the fullest selection of two unlinked items (C-2309) offers these in the bar: Show links, Provenance's place taken by nothing
        // (it is for one item), Show on the map, More (How are these connected?, Mark as not the same), Remove from the case and Clear (Esc).
        const actions = bar.locator("button:visible, a:visible, summary:visible");
        expect((await actions.allInnerTexts()).map((t) => t.trim())).toEqual(["Show links", "Show on the map", "More", "Remove from the case", "Clear (Esc)"]);
        for (let i = 0; i < (await actions.count()); i += 1) expect(inside(await box(actions.nth(i)), barBox), await actions.nth(i).innerText()).toBe(true);
        await bar.locator("summary", { hasText: "More" }).click();
        const held = bar.locator(".live-graph__selection-more-items button");
        expect(await held.allInnerTexts()).toEqual(["How are these connected?", "Mark as not the same"]);
        for (let i = 0; i < (await held.count()); i += 1) expect(inside(await box(held.nth(i)), await box(canvasOf(page))), await held.nth(i).innerText()).toBe(true);
        expect(inside(barBox, await box(canvasOf(page)))).toBe(true);
      },
      { rights: ["investigate", "resolve_entities"] },
    );
  });

  // The review's S1: the legend covered labels at 1280. The drawing, labels included, keeps clear of the legend's box.
  test(`GLB3c at ${width}: no item or label of the drawing lies under the legend`, async ({ page }) => {
    await open(page, width, 900, async () => {
      const canvas = await box(canvasOf(page));
      const legend = await box(page.locator("#live-graph-legend"));
      const drawn = await drawnExtent(page);
      // In the page's pixels: the drawing's right edge, its labels' ends included, is left of the legend's left edge.
      expect(canvas.x + drawn.right).toBeLessThanOrEqual(legend.x);
      // Fit to view keeps it so.
      await page.getByRole("button", { name: "Fit to view" }).click();
      await page.waitForTimeout(400);
      expect(canvas.x + (await drawnExtent(page)).right).toBeLessThanOrEqual(legend.x);
    });
  });

  // The review's S5: an empty graph showed a blank grid with an empty legend box. It says what to do, and shows no legend.
  test(`GLB3d at ${width}: an empty graph says on the canvas how to start, and shows no legend`, async ({ page }) => {
    await open(
      page,
      width,
      900,
      async () => {
        const empty = page.locator("#live-graph-empty");
        await expect(empty).toBeVisible();
        await expect(empty).toContainText("Nothing is on this case's graph yet.");
        expect(inside(await box(empty), await box(canvasOf(page)))).toBe(true);
        await expect(page.locator("#live-graph-legend")).toBeHidden();
      },
      { snapshot: { seq: 1, op: "snapshot", withheld: false, nodes: [], edges: [] } },
    );
  });

  // The owner's look at 17:08, item 1: the chosen item is named by the Inspector's heading alone, at the top of the side column's
  // Inspector; what the page says beyond the Inspector's view (Drawn, Group, the picture) follows it.
  test(`GLB4 at ${width}: the chosen item heads the side column's Inspector, with its Provenance`, async ({ page }) => {
    await open(page, width, 900, async () => {
      await canvasOf(page).focus();
      await expect(canvasOf(page)).not.toHaveAttribute("data-selected-name", "");
      const heading = page.locator('[data-panel-body="inspector"] #inspector-heading');
      await expect(heading).toBeVisible();
      await expect(heading).toContainText((await canvasOf(page).getAttribute("data-selected-name")) ?? "");
      const chosen = page.locator('[data-panel-body="inspector"] #live-graph-panel');
      expect(await chosen.evaluate((el) => (el.compareDocumentPosition(document.getElementById("inspector") as Node) & 2) === 2)).toBe(true);
      const provenance = page.locator('#inspector [data-part="provenance"]');
      await expect(provenance).toContainText("Provenance");
      await expect(provenance).toContainText("Recorded");
      await expect(provenance).toContainText("First seen");
    });
  });

  test(`GLB5 at ${width}: the side column is held in view as the page scrolls, and scrolls on its own`, async ({ page }) => {
    await open(page, width, 900, async () => {
      await page.locator("[data-panel-frames]").evaluate((el) => el.scrollIntoView({ block: "start" }));
      // The page's own scroll (a wheel over the canvas would zoom the graph).
      // Within the frame: the side column is held while the graph's column, here with its timeline open, scrolls past.
      // N3 (0.7.5): the timeline is compact now, so the page has less to scroll: 120 px, still past the canvas's top.
      await page.evaluate(() => window.scrollBy(0, 120));
      await page.waitForTimeout(200);
      const column = await box(side(page));
      const canvas = await box(canvasOf(page));
      // Held just below the frame's pinned rows, not scrolled away with the page (plant 4: a static column passed "at most 1").
      expect(Math.abs(column.y - (await pinnedFoot(page)))).toBeLessThanOrEqual(1);
      // The graph's column scrolls on, under the pinned rows (the targets' scroll margin keeps clear of them: FE1).
      expect(canvas.y).toBeLessThan(await pinnedFoot(page));
      expect(await side(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    });
  });

  // The review's S3: a style that says "auto" proves nothing when nothing is long enough to scroll. With an item chosen, the Inspector
  // is longer than its box: its box scrolls, and the page does not move.
  // 0.7.5 N2: the column's bar is one row (36px, not 95), so the Inspector has more room: the window is 640px high, so its body is still the
  // taller one and the case still proves the scroll.
  test(`GLB5b at ${width}: the side column's Inspector scrolls on its own, and the page does not`, async ({ page }) => {
    await open(page, width, 640, async () => {
      await canvasOf(page).focus();
      await expect(page.locator('#inspector [data-part="provenance"]')).toBeVisible();
      await page.locator("[data-panel-frames]").evaluate((el) => el.scrollIntoView({ block: "start" }));
      // N3 (0.7.5): the folds are closed at first; opened, the Inspector is longer than its box.
      await page.locator("#inspector details.inspector__part").evaluateAll((els) => els.forEach((e) => ((e as HTMLDetailsElement).open = true)));
      const body = page.locator('[data-panel-body="inspector"]');
      const moved = await body.evaluate((el) => {
        const before = window.scrollY;
        const longer = el.scrollHeight > el.clientHeight + 1;
        el.scrollTop = 120;
        return { longer, scrolled: el.scrollTop > 0, pageStill: window.scrollY === before };
      });
      expect(moved).toEqual({ longer: true, scrolled: true, pageStill: true });
    });
  });

  test(`GLB6 at ${width}: no text at 14 or 15px or smaller; one primary button in the graph's working area`, async ({ page }) => {
    await open(page, width, 900, async () => {
      await canvasOf(page).focus();
      const small = await page.evaluate(() => {
        const found: string[] = [];
        for (const el of Array.from(document.querySelectorAll("main *"))) {
          if (el.closest("svg, canvas")) continue;
          const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
          if (!own) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const style = getComputedStyle(el);
          if (style.visibility === "hidden" || style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)") continue;
          const size = parseFloat(style.fontSize);
          if (size < 16) found.push(`${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? "").trim().slice(0, 30)}" ${size}px`);
        }
        return found;
      });
      expect(small).toEqual([]);
      // One primary button where the graph is worked, Draw your graph; the side column's only one is the chosen item's Expand, green, as
      // the final prototype draws it beside its grey Provenance (FE4, R97).
      const primaries = page.locator("[data-panel-frames] .panel-frames__main .govuk-button:not(.govuk-button--secondary):not(.govuk-button--warning):visible");
      await expect(primaries).toHaveCount(1);
      await expect(primaries).toHaveText("Draw your graph");
      const sidePrimaries = page.locator('[data-panel-frames] [data-panel-frame="side"] .govuk-button:not(.govuk-button--secondary):not(.govuk-button--warning):visible');
      expect(await sidePrimaries.allTextContents()).toEqual(["Expand"]);
    });
  });

  test(`GLB7 at ${width}: the Matrix view's rows are readable: dark text on a light ground`, async ({ page }) => {
    await open(page, width, 900, async () => {
      const cell = page.locator("#live-matrix-entities td").first();
      await expect(cell).toBeVisible();
      const contrast = await cell.evaluate((el) => {
        const rgb = (c: string): number[] => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
        const lum = ([r, g, b]: number[]): number => {
          const ch = (v: number): number => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * ch(r ?? 0) + 0.7152 * ch(g ?? 0) + 0.0722 * ch(b ?? 0);
        };
        let ground: Element | null = el;
        let bg = "rgba(0, 0, 0, 0)";
        while (ground && (bg === "rgba(0, 0, 0, 0)" || bg === "transparent")) {
          bg = getComputedStyle(ground).backgroundColor;
          ground = ground.parentElement;
        }
        if (bg === "rgba(0, 0, 0, 0)") bg = "rgb(255, 255, 255)";
        const a = lum(rgb(getComputedStyle(el).color));
        const b = lum(rgb(bg));
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    });
  });
}
