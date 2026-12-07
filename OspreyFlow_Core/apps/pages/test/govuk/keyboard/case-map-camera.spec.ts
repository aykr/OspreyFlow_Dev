// The case map in a browser once the map library owns the camera (0.7.5 batch 7, piece 2; R29, which reverses GG5f's ruling; R40;
// scenario MP77 to MP91, rewritten by this batch). Places and links are MapLibre's own layers; a place with a polygon is drawn as its
// shape and raised by its height in 3D; the map turns and tilts by its buttons and by its own keys, and every camera action the page offers
// is proved here by keyboard alone (rule 13: `OFFERED_MAP_CAMERA_ACTIONS`, registered under `CASE_MAP_CAMERA_ACTIONS`, the last case
// checks each was proved). The module reports what MapLibre rendered on its container (`data-drawn-*`), read here, never a timer.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_MAP_CAMERA_ACTIONS } from "../../../server/views/caseMapWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READY, TWELVE_PATH, openMap, withCaseMap } from "../caseMapServer.js";
import { ringLinks } from "../caseMapGraphWorld.js";
import { SHAPES, wkbPolygon } from "../../batch7/support/mapWorld.js";

const REGISTRY = "CASE_MAP_CAMERA_ACTIONS";
const DRAWN = '#map[data-layers-state="ready"]';

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const attr = async (page: Page, name: string): Promise<string> => (await page.locator("#map").getAttribute(name)) ?? "";
const num = async (page: Page, name: string): Promise<number> => Number(await attr(page, name));
const centre = async (page: Page): Promise<[number, number]> => (await attr(page, "data-centre")).split(",").map(Number) as [number, number];

/** The depots and the nine links among them (GG5f's world). */
const LINKS = { links: ringLinks("k", true) };

async function drawn(page: Page, base: string, path = TWELVE_PATH): Promise<void> {
  await openMap(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
}

async function focusMap(page: Page): Promise<void> {
  await page.locator("#map canvas").first().focus();
  await expect(page.locator("#map canvas").first()).toBeFocused();
}

/** Presses Tab until the button named `name` has focus; fails if it never does (the control is not reachable). */
async function tabToButton(page: Page, name: string, limit = 80): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => (document.activeElement?.tagName === "BUTTON" ? (document.activeElement.textContent ?? "").trim() : ""));
    if (at === name) return;
  }
  throw new Error(`Tab never reached the button ${name}`);
}

test.describe("the case map's camera (batch 7, piece 2)", () => {
  test("MP77: the twelve places and the nine links between them are drawn as the map's own layers; the link to the driver, who has no map position, is not", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      expect(await attr(page, "data-drawn-places")).toBe("12");
      expect(await attr(page, "data-drawn-links")).toBe("9");
      // PV-MAP item 5: the links' table is folded below the map; opened by its summary.
      await page.locator("details:has(#links-heading) > summary").click();
      await expect(page.getByRole("table", { name: "Links between places" }).getByRole("row", { name: /Night driver/ })).toContainText("One end has no map position.");
    }, LINKS);
  });

  test("MP78: the arrow keys move the map, and + and - zoom it", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await focusMap(page);
      const [lng0] = await centre(page);
      await page.keyboard.press("ArrowRight");
      await expect.poll(async () => (await centre(page))[0]).toBeGreaterThan(lng0);
      registerCovered(REGISTRY, "move-the-map-by-keyboard");
      const zoom = await num(page, "data-zoom");
      await page.keyboard.press("+");
      await expect.poll(async () => num(page, "data-zoom")).toBeGreaterThan(zoom + 0.5);
      await page.keyboard.press("-");
      await expect.poll(async () => num(page, "data-zoom")).toBeLessThan(zoom + 0.5);
      registerCovered(REGISTRY, "zoom-the-map-by-keyboard");
    });
  });

  test("MP87: Shift with left or right turns the map, and Shift with up or down tilts it", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await focusMap(page);
      await page.keyboard.press("Shift+ArrowRight");
      await expect.poll(async () => Math.abs(await num(page, "data-bearing"))).toBeGreaterThan(5);
      registerCovered(REGISTRY, "turn-the-map-by-keyboard");
      await page.keyboard.press("Shift+ArrowUp");
      await expect.poll(async () => num(page, "data-pitch")).toBeGreaterThan(5);
      registerCovered(REGISTRY, "tilt-the-map-by-keyboard");
    });
  });

  test("MP91: on the focused map, ] and [ move from one place to the next, centre it and say its name", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await focusMap(page);
      await page.keyboard.press("]");
      await expect(page.locator("#case-map-place")).toHaveText("Depot A");
      await page.keyboard.press("]");
      await expect(page.locator("#case-map-place")).toHaveText("Depot B");
      await page.keyboard.press("[");
      await expect(page.locator("#case-map-place")).toHaveText("Depot A");
      // Centred on it: caseMapServer's ring puts the first depot at the centre's east.
      const depotA = { lng: -1.14905 + 0.012, lat: 51.43025 };
      await expect
        .poll(async () => {
          const [lng, lat] = await centre(page);
          return Math.max(Math.abs(lng - depotA.lng), Math.abs(lat - depotA.lat));
        })
        .toBeLessThan(0.0002);
      registerCovered(REGISTRY, "step-between-places-by-keyboard");
    });
  });

  test("MP87: Turn right and Turn left turn the map 15°, and North up, flat puts it back, each a button reached by Tab and pressed with Enter", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await tabToButton(page, "Turn right");
      await page.keyboard.press("Enter");
      await expect.poll(async () => num(page, "data-bearing")).toBeCloseTo(15, 0);
      await tabToButton(page, "Turn left");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect.poll(async () => num(page, "data-bearing")).toBeCloseTo(-15, 0);
      await tabToButton(page, "North up, flat");
      await page.keyboard.press("Enter");
      await expect.poll(async () => num(page, "data-bearing")).toBeCloseTo(0, 0);
      expect(await num(page, "data-pitch")).toBe(0);
      registerCovered(REGISTRY, "turn-and-tilt-by-buttons");
    });
  });

  test("MP86: 3D tilts the map and raises the wall and the wing by their own heights (the yard, with none, stays flat); North up, flat lowers them", async ({ page }) => {
    const items = SHAPES.map((s) => s.item);
    const geometries = SHAPES.map((s) => ({ geometry_ref: s.item.properties["geometry_ref"] as string, marking: "OFFICIAL" as const, wkb: wkbPolygon(s.ring) }));
    await withCaseMap(
      assets,
      async ({ base, options }) => {
        // The prison's wall, wing and yard as polygons (two with a height, the yard without), added to the twelve depots' view.
        options.items.push(...items);
        options.geometries.push(...geometries);
        options.views[0]?.items.push(...items.map((i) => i.id));
        await drawn(page, base);
        expect(await attr(page, "data-drawn-shapes")).toBe("3");
        expect(await attr(page, "data-raised-shapes")).toBe("0");
        await tabToButton(page, "3D");
        await page.keyboard.press("Enter");
        await expect(page.getByRole("button", { name: "3D" })).toHaveAttribute("aria-pressed", "true");
        await expect.poll(async () => num(page, "data-pitch")).toBeGreaterThan(55);
        expect(await attr(page, "data-3d")).toBe("on");
        await expect.poll(async () => attr(page, "data-raised-shapes")).toBe("2");
        registerCovered(REGISTRY, "show-3d-by-button");
        await tabToButton(page, "North up, flat");
        await page.keyboard.press("Enter");
        await expect.poll(async () => num(page, "data-pitch")).toBe(0);
        expect(await attr(page, "data-3d")).toBe("off");
        await expect.poll(async () => attr(page, "data-raised-shapes")).toBe("0");
      },
    );
  });

  test("MP91: Fit to the places brings the map back to the places after a zoom", async ({ page }) => {
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      const fitted = await num(page, "data-zoom");
      await tabToButton(page, "Zoom in");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect.poll(async () => num(page, "data-zoom")).toBeGreaterThan(fitted + 1.5);
      await tabToButton(page, "Fit to the places");
      await page.keyboard.press("Enter");
      await expect.poll(async () => num(page, "data-zoom")).toBeCloseTo(fitted, 1);
      registerCovered(REGISTRY, "fit-to-the-places-by-button");
    });
  });

  test("MP81: the case's layers are said drawn only once the map is ready and idle after drawing them", async ({ page }) => {
    // The two marks as they stand when the layers are said drawn, recorded in the page by an observer: read afterwards, a mark set a
    // frame later would pass for one set before.
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { readyMarks: string[] }).readyMarks = seen;
      new MutationObserver((changes) => {
        for (const change of changes) {
          const target = change.target as HTMLElement;
          if (change.attributeName === "data-layers-state" && target.getAttribute("data-layers-state") === "ready") {
            seen.push(`${target.getAttribute("data-map-state")},${target.getAttribute("data-drawn-places")}`);
          }
        }
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-layers-state"] });
    });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      expect(await page.evaluate(() => (window as unknown as { readyMarks: string[] }).readyMarks)).toEqual(["ready,12"]);
    }, LINKS);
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
      // PV-MAP review S2: no map, so neither its key and layer switches nor its camera's buttons are offered.
      await expect(page.locator("#case-map-side")).toBeHidden();
      await expect(page.getByRole("button", { name: "Zoom in" })).toBeHidden();
      await expect(page.getByRole("button", { name: "Fit to the places" })).toBeHidden();
      await page.locator("details:has(#links-heading) > summary").click();
      await expect(page.getByRole("table", { name: "Links between places" }).getByRole("row")).toHaveCount(11);
      await expect(page.locator(DRAWN)).toHaveCount(0);
    }, LINKS);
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
      await page.locator(DRAWN).waitFor({ timeout: 30_000 }).catch(() => undefined);
      expect(outside).toEqual([]);
      expect(refused).toEqual([]);
      await expect(page.locator(DRAWN)).toHaveCount(1);
    }, LINKS);
  });

  test("every camera action the page offers was proved by keyboard above", () => {
    assertAllCovered(REGISTRY, OFFERED_MAP_CAMERA_ACTIONS);
  });
});
