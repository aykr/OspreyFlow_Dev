// The graph drawn over the case map in a browser (slice GG5f; ADR-152 decision 9; scenario MP77 to MP91): Sigma 4 bound to MapLibre by
// `@sigma/layer-maplibre` 4.0.1, each located node at MapLibre's projection of its place, the links among them, one set of settings,
// readiness of both, WebGL 2 required in words, no request but the page's own, the map kept north up and flat, and the keys that move
// from one place to the next. The module reports what it drew on its container (`data-graph-*`), read here, never a timer.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../provedActions.js";
import { OFFERED_MAP_GRAPH_ACTIONS } from "../../server/views/caseMapWords.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "./caseMapServer.js";
import { ringLinks } from "./caseMapGraphWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const GRAPH_READY = '#map[data-graph-state="ready"]';
const over = { links: ringLinks("k") };
const attr = async (page: Page, name: string): Promise<string> => (await page.locator("#map").getAttribute(name)) ?? "";

async function drawn(page: Page, base: string): Promise<void> {
  await openMap(page, base, TWELVE_PATH);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(GRAPH_READY)).toHaveCount(1, { timeout: 30_000 });
}

test("MP77: twelve located nodes, each at MapLibre's projection of its place, and the nine links among them", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    expect(await attr(page, "data-graph-nodes")).toBe("12");
    expect(await attr(page, "data-graph-links")).toBe("9");
    expect(Number(await attr(page, "data-graph-offset"))).toBeLessThanOrEqual(1);
    expect(await attr(page, "data-drawn-places")).toBe("12");
  }, over);
});

test("MP78: a node's size on the screen is the same at the fitted view and after zooming in two steps", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const before = Number(await attr(page, "data-node-size"));
    const fitted = Number(await attr(page, "data-zoom"));
    await page.getByRole("button", { name: "Zoom in" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => Number(await attr(page, "data-zoom"))).toBeGreaterThan(fitted + 0.5);
    await page.keyboard.press("Enter");
    // Two of Sigma's steps (a factor of 1.5 each) are a little over one of MapLibre's zooms; the second has landed when the map is past it.
    await expect.poll(async () => Number(await attr(page, "data-zoom"))).toBeGreaterThan(fitted + 1.1);
    await expect.poll(async () => Number(await attr(page, "data-node-size"))).toBeCloseTo(before, 1);
    // Once the zoom has settled: an offset that stays (the map not following Sigma) fails here, a moment of the animation does not.
    await expect.poll(async () => Number(await attr(page, "data-graph-offset"))).toBeLessThanOrEqual(1);
    registerCovered("CASE_MAP_GRAPH_ACTIONS", "zoom-the-graph-map-by-keyboard");
  }, over);
});

test("MP79: the settings read back from the live renderer are the shared set", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    expect(JSON.parse(await attr(page, "data-sigma-settings"))).toEqual({ itemSizesReference: "screen", labelRenderedSizeThreshold: 5, zoomToSizeRatio: 1 });
  }, over);
});

test("MP80: the link to the driver, who has no map position, is not drawn", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    expect(await attr(page, "data-graph-links")).toBe("9");
    await expect(page.getByRole("table", { name: "Links between places" }).getByRole("row", { name: /Night driver/ })).toContainText("One end has no map position.");
  }, over);
});

test("MP81: the graph is ready only once both the map is idle and Sigma has drawn", async ({ page }) => {
  // The two marks as they stand at the moment readiness is given, recorded in the page by an observer: read afterwards, a mark set
  // a frame later would pass for one set before.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { readyMarks: string[] }).readyMarks = seen;
    new MutationObserver((changes) => {
      for (const change of changes) {
        const target = change.target as HTMLElement;
        if (change.attributeName === "data-graph-state" && target.getAttribute("data-graph-state") === "ready") {
          seen.push(`${target.getAttribute("data-map-idle")},${target.getAttribute("data-sigma-drawn")}`);
        }
      }
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-graph-state"] });
  });
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    expect(await page.evaluate(() => (window as unknown as { readyMarks: string[] }).readyMarks)).toEqual(["true,true"]);
  }, over);
});

test("MP82: with no WebGL 2 the map says so in its place, and the tables are whole", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (kind === "webgl2") return null;
      return (original as (this: HTMLCanvasElement, ...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await withCaseMap(assets, async ({ base }) => {
    await openMap(page, base, TWELVE_PATH);
    await expect(page.locator("#case-map-status")).toHaveText("This map needs a browser with WebGL 2.");
    await expect(page.getByRole("table", { name: "Links between places" }).getByRole("row")).toHaveCount(11);
    await expect(page.locator(GRAPH_READY)).toHaveCount(0);
  }, over);
});

test("MP85: no policy violation, and no request but the page's own", async ({ page }) => {
  const refused: string[] = [];
  const outside: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused/.test(message.text())) refused.push(message.text());
  });
  await withCaseMap(assets, async ({ base }) => {
    page.on("request", (r) => {
      if (!r.url().startsWith(base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) outside.push(r.url());
    });
    await openMap(page, base, TWELVE_PATH);
    // The requests are held first: a map asking another origin for its style may never become ready, and that is not the finding.
    await page.locator(GRAPH_READY).waitFor({ timeout: 30_000 }).catch(() => undefined);
    expect(outside).toEqual([]);
    expect(refused).toEqual([]);
    await expect(page.locator(GRAPH_READY)).toHaveCount(1);
  }, over);
});

test("MP86: each node is painted its type's token and each link the link token", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    const ochre = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ch-ochre").trim().toLowerCase());
    const line = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--border-strong").trim().toLowerCase());
    expect((await attr(page, "data-node-colour")).toLowerCase()).toBe(ochre);
    expect((await attr(page, "data-link-colour")).toLowerCase()).toBe(line);
  }, over);
});

test("MP87: the map stays north up and flat: Shift and the arrows do not turn or tilt it", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    await page.locator("#map canvas").first().focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowUp");
    await page.waitForTimeout(400);
    expect(Number(await attr(page, "data-bearing"))).toBe(0);
    expect(Number(await attr(page, "data-pitch"))).toBe(0);
    await expect(page.getByText("This map stays north up and flat")).toBeVisible();
  }, over);
});

test("MP91: on the focused map, ] and [ move from one place to the next, centre it and say its name", async ({ page }) => {
  await withCaseMap(assets, async ({ base }) => {
    await drawn(page, base);
    await page.locator("#map canvas").first().focus();
    await page.keyboard.press("]");
    await expect(page.locator("#case-map-place")).toHaveText("Depot A");
    await page.keyboard.press("]");
    await expect(page.locator("#case-map-place")).toHaveText("Depot B");
    await page.keyboard.press("[");
    await expect(page.locator("#case-map-place")).toHaveText("Depot A");
    // Centred on it: the map's own centre comes to Depot A's place (caseMapServer's ring: the first depot at the centre's east).
    const depotA = { lng: -1.14905 + 0.012, lat: 51.43025 };
    await expect
      .poll(async () => {
        const [lng, lat] = (await attr(page, "data-centre")).split(",").map(Number) as [number, number];
        return Math.max(Math.abs(lng - depotA.lng), Math.abs(lat - depotA.lat));
      })
      .toBeLessThan(0.0002);
    registerCovered("CASE_MAP_GRAPH_ACTIONS", "step-between-places-by-keyboard");
  }, over);
});

test("MP91: every graph action the page offers by keyboard was proved by a case above", () => {
  assertAllCovered("CASE_MAP_GRAPH_ACTIONS", OFFERED_MAP_GRAPH_ACTIONS);
});
