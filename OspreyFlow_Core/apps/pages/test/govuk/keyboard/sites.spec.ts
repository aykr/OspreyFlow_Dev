// Maps and sites by keyboard alone (slice GG5e1, scenario MP64; 0.7.5 group 4, task FE8, the final prototype's `mapx`; rule 13). Each
// step of Add a site (the name and the marking; the plan; the three points, typed or placed at the plan's corners; Check the fit; Choose
// the points again; Save), Choose a map, the grid, and the map's turn and tilt are each reached with Tab and worked with the keyboard.
// Then `assertAllCovered` runs over the page's own `SITE_PLAN_ACTIONS`. With scripts off, the forms are plain HTML: a keyboard reader
// types each point's pixel and its latitude and longitude.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { SITE_PLAN_ACTIONS } from "../../../server/views/sitePlansWords.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, FRESH_PATH, LIST_PATH, POINTS, READY, TURNED_PATH, openSites, withSites } from "../sitesServer.js";
import { pdfOf } from "../sitesConduit.js";
import { solidPng, tokenColour } from "../../csp/mapServer.js";

const REGISTRY = "SITE_PLAN_ACTIONS";
const PIN_PATH = `${FRESH_PATH}&pin=1`;
const CHOOSE_PATH = `/cases/sites?case=${CASE}&tab=map`;
const ADD_PATH = `/cases/sites?case=${CASE}&add=1`;
let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.use({ javaScriptEnabled: false });
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, selector: string, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

async function enter(page: Page): Promise<void> {
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
}

/** Types point `n`'s place on the map, reached by Tab: the first three of the fixture's corners. */
async function typeWhere(page: Page, n: number): Promise<void> {
  const p = POINTS[n - 1]!;
  await tabTo(page, `input[name="p${n}where"]`);
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(`${p.lat}, ${p.lon}`);
}

test.describe("Add a site by keyboard", () => {
  test("MP64: name-a-site-by-keyboard and upload-a-site-plan-by-keyboard: Add a site, the name, the marking, Continue, the plan, Continue", async ({ page }) => {
    await withSites(
      assets,
      async ({ base, calls }) => {
        await openSites(page, base, LIST_PATH);
        await tabTo(page, 'a[href$="&add=1"]');
        await enter(page);
        await expect(page).toHaveURL(/add=1/);
        await expect(page.locator('[aria-current="step"]')).toContainText("Name");
        await tabTo(page, 'input[name="label"]');
        await page.keyboard.type("Keyboard yard");
        await tabTo(page, 'input[name="marking"]');
        await page.keyboard.press("Space");
        await expect(page.locator('input[name="marking"]').first()).toBeChecked();
        await tabTo(page, 'button[data-site="named"]');
        await enter(page);
        registerCovered(REGISTRY, "name-a-site-by-keyboard");
        await tabTo(page, 'input[name="image"]');
        await page.locator('input[name="image"]').setInputFiles({ name: "yard.png", mimeType: "image/png", buffer: solidPng(16, 16, tokenColour("ch-jade")) });
        await tabTo(page, 'button[data-site="upload"]');
        await enter(page);
        await expect(page).toHaveURL(/site=site-new-1&pin=1/);
        const posted = calls().filter((c) => c.method === "POST" && c.url.endsWith("/sites"));
        expect(posted).toHaveLength(1);
        registerCovered(REGISTRY, "upload-a-site-plan-by-keyboard");
      },
      { listRoute: true },
    );
  });

  test("MP64: place-the-points-by-keyboard, check-the-fit-by-keyboard, choose-the-points-again-by-keyboard and save-the-site-by-keyboard", async ({ page }) => {
    await withSites(assets, async ({ base, calls }) => {
      await openSites(page, base, PIN_PATH);
      await expect(page.locator(".maps-point")).toHaveCount(3);
      for (const n of [1, 2, 3]) {
        const p = POINTS[n - 1]!;
        await tabTo(page, `input[name="p${n}x"]`);
        await page.keyboard.type(String(p.px));
        await page.keyboard.press("Tab");
        await page.keyboard.type(String(p.py));
        await typeWhere(page, n);
      }
      registerCovered(REGISTRY, "place-the-points-by-keyboard");
      await tabTo(page, 'button[data-site="pin"]');
      await enter(page);
      await expect(page.locator("#site-fit")).toBeVisible();
      await expect(page.locator('[aria-current="step"]')).toContainText("Check");
      registerCovered(REGISTRY, "check-the-fit-by-keyboard");
      // Choose the points again: back to step 3, each point as it was typed.
      await tabTo(page, 'button[data-site="again"]');
      await enter(page);
      await expect(page.locator('input[name="p2x"]')).toHaveValue(String(POINTS[1]!.px));
      await expect(page.locator('input[name="p3where"]')).toHaveValue(`${POINTS[2]!.lat}, ${POINTS[2]!.lon}`);
      registerCovered(REGISTRY, "choose-the-points-again-by-keyboard");
      await tabTo(page, 'button[data-site="pin"]');
      await enter(page);
      expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(0);
      await tabTo(page, 'button[data-site="save"]');
      await enter(page);
      await expect(page.locator("main")).toContainText("New yard is added and pinned to the map.");
      expect(calls().filter((c) => c.method === "PATCH")).toHaveLength(1);
      registerCovered(REGISTRY, "save-the-site-by-keyboard");
    });
  });

  test("MP64: place-the-corners-for-me-by-keyboard: the plan's corners as points 1 to 3, then each place on the map typed", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, PIN_PATH);
      await tabTo(page, 'button[data-site="corners"]');
      await enter(page);
      await expect(page.getByRole("status")).toContainText("placed as points 1, 2 and 3");
      // The fixture's plan is 400 by 300: top left, top right and bottom right.
      for (const [n, x, y] of [[1, "0", "0"], [2, "400", "0"], [3, "400", "300"]] as const) {
        await expect(page.locator(`input[name="p${n}x"]`)).toHaveValue(x);
        await expect(page.locator(`input[name="p${n}y"]`)).toHaveValue(y);
      }
      for (const n of [1, 2, 3]) await typeWhere(page, n);
      await tabTo(page, 'button[data-site="pin"]');
      await enter(page);
      await expect(page.locator("#site-fit")).toBeVisible();
      registerCovered(REGISTRY, "place-the-corners-for-me-by-keyboard");
    });
  });
});

test.describe("Add a site from a PDF by keyboard (SITE-STEP2)", () => {
  test("choose-a-pdf-page-by-keyboard and save-a-site-placed-from-its-file-by-keyboard: a GeoPDF sent, its page chosen from the list by the arrow keys (C-0137b), step 4 saved", async ({ page }) => {
    await withSites(
      assets,
      async ({ base, calls }) => {
        await openSites(page, base, ADD_PATH);
        await tabTo(page, 'input[name="label"]');
        await page.keyboard.type("Keyboard depot");
        await tabTo(page, 'input[name="marking"]');
        await page.keyboard.press("Space");
        await tabTo(page, 'button[data-site="named"]');
        await enter(page);
        // Step 2: the plan, sent with no page.
        await tabTo(page, 'input[name="image"]');
        await page.locator('input[name="image"]').setInputFiles({ name: "depot.pdf", mimeType: "application/pdf", buffer: pdfOf(2, [2], ["Site layout", "Wing F, ground floor"]) });
        await tabTo(page, 'button[data-site="upload"]');
        await enter(page);
        const posted = calls().filter((c) => c.method === "POST" && c.url.endsWith("/sites"));
        expect(posted).toHaveLength(1);
        expect(posted[0]!.body.toString("latin1")).not.toMatch(/name="page"/);
        // C-0137b: step 2's list of the PDF's pages, by their titles: the first by Tab, the second by the arrow key, Continue by Enter.
        await expect(page).toHaveURL(/site=site-new-1&choose=1$/);
        await expect(page.getByRole("radio", { name: "Page 2: Wing F, ground floor" })).toBeVisible();
        await tabTo(page, 'input[name="page"]');
        await page.keyboard.press("ArrowDown");
        await expect(page.getByRole("radio", { name: "Page 2: Wing F, ground floor" })).toBeChecked();
        await tabTo(page, 'button[data-site="plan-page"]');
        await enter(page);
        const chosen = calls().filter((c) => c.method === "PATCH" && c.url.endsWith("/page"));
        expect(chosen.map((c) => JSON.parse(c.body.toString("utf8")))).toEqual([{ page: 2 }]);
        registerCovered(REGISTRY, "choose-a-pdf-page-by-keyboard");
        // Placed from the file: step 4 at once, saying so; Save by Tab and Enter.
        await expect(page).toHaveURL(/site=site-new-1&check=1/);
        await expect(page.locator('[aria-current="step"]')).toContainText("Check");
        await expect(page.locator("main")).toContainText("Placed from the file's own map coordinates.");
        await tabTo(page, 'button[data-site="save"]');
        await enter(page);
        await expect(page.locator("main")).toContainText("Keyboard depot is added and pinned to the map.");
        expect(calls().filter((c) => c.method === "PATCH" && c.url.endsWith("/control-points"))).toHaveLength(1);
        registerCovered(REGISTRY, "save-a-site-placed-from-its-file-by-keyboard");
      },
      { listRoute: true },
    );
  });
});

test.describe("Choose a map by keyboard", () => {
  test("FE8: choose-a-map-by-keyboard: the cards by Tab and the arrow keys, Use this map by Enter, and the choice remembered", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, CHOOSE_PATH);
      await expect(page.locator('input[name="map"][value="streets"]')).toBeChecked();
      await tabTo(page, 'input[name="map"]');
      // In a radio group the arrow keys move the choice: Streets, then Plain, then High contrast.
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect(page.locator('input[name="map"][value="contrast"]')).toBeChecked();
      await tabTo(page, 'button[data-maps="use"]');
      await enter(page);
      await expect(page.locator("main")).toContainText("The map is now High contrast. It is remembered for you.");
      await page.goto(`${base}${CHOOSE_PATH}`);
      await expect(page.locator('input[name="map"][value="contrast"]')).toBeChecked();
      registerCovered(REGISTRY, "choose-a-map-by-keyboard");
    });
  });
});

test.describe("the site's grid by keyboard", () => {
  test("MP64: draw-the-grid-by-keyboard: rows, columns and Draw, each by Tab", async ({ page }) => {
    await withSites(assets, async ({ calls, base }) => {
      await openSites(page, base);
      await tabTo(page, 'input[name="rows"]');
      // `ControlOrMeta`: on macOS, Control+A only moves the cursor to the start, and the field's "10" would become "610".
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("6");
      await tabTo(page, 'button[data-site="grid"]');
      await page.keyboard.press("Enter");
      await expect(page.locator("main")).toContainText("The grid is drawn");
      expect(calls().filter((c) => c.url.endsWith("/grid"))).toHaveLength(1);
      registerCovered(REGISTRY, "draw-the-grid-by-keyboard");
    });
  });
});

test.describe("the site plan's turn and tilt by keyboard (GG5e2)", () => {
  test.use({ javaScriptEnabled: true });
  const bearingOf = async (page: Page): Promise<number> => Number(await page.locator("#site-map").getAttribute("data-bearing"));
  const pitchOf = async (page: Page): Promise<number> => Number(await page.locator("#site-map").getAttribute("data-pitch"));

  test("MP75: each turn and tilt button is reached by Tab and works by Enter", async ({ page }) => {
    await withSites(assets, async ({ base }) => {
      await openSites(page, base, TURNED_PATH);
      await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
      await tabTo(page, 'button[data-turn="plan"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => bearingOf(page)).toBeCloseTo(135, 0);
      registerCovered(REGISTRY, "turn-to-the-plan-by-keyboard");
      await tabTo(page, 'button[data-turn="north"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => bearingOf(page)).toBeCloseTo(0, 0);
      registerCovered(REGISTRY, "north-up-by-keyboard");
      await tabTo(page, 'button[data-turn="left"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => bearingOf(page)).toBeCloseTo(-15, 0);
      await tabTo(page, 'button[data-turn="right"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => bearingOf(page)).toBeCloseTo(0, 0);
      registerCovered(REGISTRY, "turn-left-and-right-by-keyboard");
      await tabTo(page, 'button[data-tilt="60"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => pitchOf(page)).toBeCloseTo(60, 0);
      await tabTo(page, 'button[data-tilt="0"]');
      await page.keyboard.press("Enter");
      await expect.poll(() => pitchOf(page)).toBeCloseTo(0, 0);
      registerCovered(REGISTRY, "tilt-by-keyboard");
    });
  });
});

test.describe("Maps and sites' keyboard proof", () => {
  test("MP64, MP75 and FE8: every Maps and sites action the page offers was proved by a case above", () => {
    assertAllCovered(REGISTRY, SITE_PLAN_ACTIONS);
  });
});
