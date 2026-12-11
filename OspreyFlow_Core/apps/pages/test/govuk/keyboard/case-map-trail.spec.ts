// The case map's trail in a browser (0.7.5 batch 7, piece 5; R32, R37, R41; the brief's section 4). The pages server runs against the
// case map's fixture Conduit (`caseMapConduit.ts`, which models the sightings route with its window and refusals, and the seen-together
// route's old 501, which the page still handles until A1's report's clean-up), with a view of two invented cameras and two vehicles with
// invented "ZZ" plates (R36). The trail's reads are on in code since security fix A1; one case switches them off through the test seam
// (`switchReads`) and proves that, off, nothing is asked. Every trail action the page offers is proved by keyboard alone (rule 13: `OFFERED_TRAIL_ACTIONS`, registered under
// `CASE_MAP_TRAIL_ACTIONS`; the last case checks each was proved). The module reports what it draws on the map's container
// (`data-trail-*`), read here, never a timer.
//
// Which test fails if it is broken (rule 12):
//  - Play not starting the trail by keyboard, or Pause not stopping it                                     -> MT1
//  - the steps not buttons by keyboard, not marking the row, not centring the map, or not said             -> MT2
//  - the slider not moving the time by keyboard; between two sightings the position drawn as known, or the
//    words on the unknown between missing                                                                   -> MT3
//  - the speed or how long the trail stays not chosen by keyboard                                          -> MT4
//  - the player shown, or the links hidden, with scripts off; the next link not working there               -> MT5
//  - the sightings route asked with the trail's read off, or the trail drawn                                                -> MT6
//  - whom to play not chosen by keyboard: a vehicle not ticked by Space, or the form not sent by Enter (R32)  -> MT7
//  - seen at the same camera's tolerance not sent by keyboard, or the minutes used not said, inferred (R33)  -> MT8
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { assertAllCovered, registerCovered } from "../../../../provedActions.js";
import { OFFERED_TRAIL_ACTIONS, TRAIL_WORDS } from "../../../server/views/batch7TrailWords.js";
import { switchReads } from "../../support/analyticsSeam.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, READY, openMap, withCaseMap } from "../caseMapServer.js";
import type { CaseMapConduitOptions } from "../caseMapConduit.js";
import type { Item } from "../savedViewConduit.js";

const REGISTRY = "CASE_MAP_TRAIL_ACTIONS";
const DRAWN = '#map[data-layers-state="ready"]';
const TRAIL = '#map[data-trail-time]';

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.afterEach(() => switchReads({}));

/** Two invented cameras inside the archive's box, and two vehicles with invented plates. Synthetic throughout (rule 9). */
const NORTH = { lat: 51.4291, lon: -1.1502 };
const DOCK = { lat: 51.4313, lon: -1.1461 };
const CAMERAS: Item[] = [
  { id: "t-cam-north", type: "Location", properties: { name: "North Parade camera", geometry_ref: "t-g-north" }, marking: "OFFICIAL" },
  { id: "t-cam-dock", type: "Location", properties: { name: "Dock Approach camera", geometry_ref: "t-g-dock" }, marking: "OFFICIAL" },
];
const VAN: Item = { id: "t-v-van", type: "Vehicle", properties: { name: "ZZ26 VXA" }, marking: "OFFICIAL" };
// Its id sorts after the van's, so the members route (sorted by id: C-0154, Q3) lists the van, then the hatchback, as the view did.
const HATCH: Item = { id: "t-v-zhatch", type: "Vehicle", properties: { name: "ZZ19 KPT" }, marking: "OFFICIAL" };
const ONTOLOGY = {
  version: 1,
  entity_types: [
    { name: "Location", pole_class: "location", channel: "ochre", shape: "pin", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
    { name: "Vehicle", pole_class: "object", channel: "jade", shape: "triangle", icon: null, icon_by_value: null, identifiers: [], properties: [], resolution: null },
  ],
  edge_types: [],
  storage_aliases: {},
  overlay_revision: 0,
};
const at = (hhmm: string, p: { lat: number; lon: number }): { occurred_at: string; lat: number; lon: number } => ({ occurred_at: `2026-03-08T${hhmm}:00Z`, lat: p.lat, lon: p.lon });
const WORLD: Partial<CaseMapConduitOptions> = {
  views: [{ id: "k-trail", case_id: CASE, name: "Two vehicles", created_by: "acct-k", created_at: "2026-11-10T09:30:00Z", shared: false, items: [...CAMERAS, VAN, HATCH].map((i) => i.id), layout: {} }],
  items: [...CAMERAS, VAN, HATCH],
  ontology: ONTOLOGY,
  geometries: [
    { geometry_ref: "t-g-north", lat: NORTH.lat, lon: NORTH.lon, marking: "OFFICIAL" },
    { geometry_ref: "t-g-dock", lat: DOCK.lat, lon: DOCK.lon, marking: "OFFICIAL" },
  ],
  sightings: {
    [VAN.id as string]: [at("07:31", NORTH), at("07:36", DOCK), at("07:44", NORTH)],
    [HATCH.id as string]: [at("07:33", DOCK)],
  },
};
const PATH = `/cases/map?case=${CASE}&graph=now&trail=0&trail=1&trail_from=${encodeURIComponent("8 March 2026 07:00")}&trail_to=${encodeURIComponent("8 March 2026 09:00")}`;

const attr = async (page: Page, name: string): Promise<string> => (await page.locator("#map").getAttribute(name)) ?? "";

async function drawn(page: Page, base: string, path = PATH): Promise<void> {
  await openMap(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(TRAIL)).toHaveCount(1, { timeout: 30_000 });
}

/** Presses Tab from the top until `matches` holds for the focused element; fails if it never does (the control is not reachable). */
async function tabTo(page: Page, what: string, matches: (el: { tag: string; text: string; id: string; name: string; value: string; checked: boolean }) => boolean, limit = 150): Promise<void> {
  await page.locator("body").focus();
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    const el = await page.evaluate(() => {
      const a = document.activeElement as HTMLInputElement | null;
      return { tag: a?.tagName ?? "", text: (a?.textContent ?? "").trim(), id: a?.id ?? "", name: a?.getAttribute("name") ?? "", value: a?.value ?? "", checked: a?.checked ?? false };
    });
    if (matches(el)) return;
  }
  throw new Error(`Tab never reached ${what}`);
}
const tabToButton = (page: Page, name: string): Promise<void> => tabTo(page, `the button ${name}`, (el) => el.tag === "BUTTON" && el.text === name);

test.describe("the case map's trail (batch 7, piece 5)", () => {
  test("MT1: Play starts the trail by keyboard and Pause stops it", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await expect(page.locator("#case-map-trail-player")).toBeVisible();
      const start = await attr(page, "data-trail-time");
      expect(start).toBe("2026-03-08T07:31:00Z");
      await tabToButton(page, TRAIL_WORDS.play);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "on");
      await expect.poll(async () => attr(page, "data-trail-time")).not.toBe(start);
      // The same button, now Pause, still has focus.
      await expect(page.locator('button[data-trail="play"]')).toHaveText(TRAIL_WORDS.pause);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "off");
      const stopped = await attr(page, "data-trail-time");
      await page.waitForTimeout(400);
      expect(await attr(page, "data-trail-time")).toBe(stopped);
      registerCovered(REGISTRY, "play-and-pause-the-trail-by-keyboard");
    }, WORLD);
  });

  test("MT2: the steps are buttons by keyboard: each marks its row, centres the map on its sighting and says it", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      // With scripts on, the links for scripts off are hidden: the buttons replace them.
      await expect(page.locator("#case-map-trail-steps")).toBeHidden();
      await tabToButton(page, TRAIL_WORDS.next);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-step", "0");
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-step", "1");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-time", "2026-03-08T07:33:00Z");
      await expect(page.locator("#case-map-trail-sightings tbody tr").nth(1)).toHaveAttribute("aria-current", "true");
      await expect(page.locator("#case-map-trail-sightings [aria-current]")).toHaveCount(1);
      await expect(page.locator("#case-map-place")).toHaveText("Sighting 2 of 4: ZZ19 KPT at Dock Approach camera, 8 March 2026 at 07:33 UTC.");
      await expect.poll(async () => (await attr(page, "data-centre")).split(",").map(Number)).toEqual([DOCK.lon, DOCK.lat]);
      await tabToButton(page, TRAIL_WORDS.previous);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-step", "0");
      await expect(page.locator("#case-map-trail-sightings tbody tr").nth(0)).toHaveAttribute("aria-current", "true");
      registerCovered(REGISTRY, "step-between-sightings-by-keyboard");
    }, WORLD);
  });

  test("MT3: the slider moves the time by keyboard; between two sightings the position is drawn hollow and the page says it is not known", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await expect(page.locator("#case-map-trail-between")).toContainText(TRAIL_WORDS.between);
      await tabTo(page, "the time slider", (el) => el.id === "case-map-trail-time");
      await expect(page.getByLabel(TRAIL_WORDS.sliderLabel)).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-time", "2026-03-08T07:32:00Z");
      // 07:32: the van left North Parade at 07:31 and the hatchback is not yet seen: one hollow marker.
      await expect(page.locator("#map")).toHaveAttribute("data-trail-unknown", "1");
      await expect(page.locator("#case-map-trail-now")).toHaveText("Now: 8 March 2026 at 07:32 UTC");
      await page.keyboard.press("Home");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-time", "2026-03-08T07:00:00Z");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-drawn", "0");
      await page.keyboard.press("End");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-time", "2026-03-08T09:00:00Z");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-drawn", "4");
      registerCovered(REGISTRY, "move-the-time-slider-by-keyboard");
    }, WORLD);
  });

  test("MT4: the speed and how long the trail stays are chosen by keyboard", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await expect(page.locator("#map")).toHaveAttribute("data-trail-speed", "5");
      await tabTo(page, "the speed", (el) => el.name === "trail_speed" && el.checked);
      await page.keyboard.press("ArrowRight");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-speed", "15");
      registerCovered(REGISTRY, "choose-the-trail-speed-by-keyboard");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-tail", "0");
      await tabTo(page, "how long the trail stays", (el) => el.name === "trail_tail" && el.checked);
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-tail", "120");
      registerCovered(REGISTRY, "choose-how-long-the-trail-stays-by-keyboard");
    }, WORLD);
  });

  test("MT6: with the trail's read off (as before A1) the sightings route is not asked, the page says the trail is not available yet, and nothing is drawn", async ({ page }) => {
    await withCaseMap(assets, async ({ base, calls }) => {
      switchReads({ trail: false });
      await openMap(page, base, PATH);
      await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator("#case-map-trail-off")).toHaveText(TRAIL_WORDS.notYet);
      expect(calls().filter((c) => c.url.startsWith("/v1/analytics/sightings") || c.url.startsWith("/v1/analytics/seen-together"))).toEqual([]);
      await expect(page.locator(TRAIL)).toHaveCount(0);
      await expect(page.locator("#case-map-trail-player")).toHaveCount(0);
    }, WORLD);
  });

  test("MT7: whom to play is chosen by keyboard: two vehicles ticked by Space, the slice typed, Show the trail sent by Enter (R32)", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base, `/cases/map?case=${CASE}&graph=now`);
      await expect(page.locator(DRAWN)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator("#case-map-trail-form legend")).toContainText(TRAIL_WORDS.subjectsLegend);
      await tabTo(page, "the first vehicle", (el) => el.name === "trail" && el.value === "0");
      await page.keyboard.press("Space");
      await tabTo(page, "the second vehicle", (el) => el.name === "trail" && el.value === "1");
      await page.keyboard.press("Space");
      await expect(page.locator("input[name='trail']:checked")).toHaveCount(2);
      await tabTo(page, "the slice's start", (el) => el.name === "trail_from");
      await page.keyboard.type("8 March 2026 07:00");
      await tabTo(page, "the slice's end", (el) => el.name === "trail_to");
      await page.keyboard.type("8 March 2026 09:00");
      await tabToButton(page, TRAIL_WORDS.show);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/trail=0&trail=1/);
      await expect(page.locator(TRAIL)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator("#case-map-trail-counts li")).toHaveCount(2);
      await expect(page.locator("#case-map-trail-sightings tbody tr")).toHaveCount(4);
      registerCovered(REGISTRY, "choose-whom-to-play-by-keyboard");
    }, WORLD);
  });

  test("MT8: seen at the same camera by keyboard: the tolerance typed and sent by Enter, the minutes used said beside the results, inferred (R33)", async ({ page }) => {
    switchReads({ trail: true });
    const together = {
      state: "inferred",
      tolerance_minutes: 30,
      subjects: [VAN.id, HATCH.id],
      total: 1,
      together: [{ first_at: "2026-03-08T07:36:00Z", second_at: "2026-03-08T07:33:00Z", lat: DOCK.lat, lon: DOCK.lon }],
    };
    await withCaseMap(assets, async ({ base, calls }) => {
      await drawn(page, base);
      await tabTo(page, "the tolerance", (el) => el.name === "trail_tolerance");
      await page.keyboard.press("ControlOrMeta+A");
      await page.keyboard.type("30");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/trail_tolerance=30/);
      await expect(page.locator(TRAIL)).toHaveCount(1, { timeout: 30_000 });
      await expect(page.locator("#case-map-together-used")).toHaveText(TRAIL_WORDS.togetherUsed(30, "ZZ26 VXA", "ZZ19 KPT"));
      await expect(page.locator("#case-map-together-inferred")).toHaveText(TRAIL_WORDS.inferred);
      await expect(page.locator("#case-map-together-pairs tbody tr")).toHaveCount(1);
      await expect(page.locator("#case-map-together-pairs tbody tr")).toContainText("Dock Approach camera");
      expect(calls().filter((c) => c.url === "/v1/analytics/seen-together").length).toBeGreaterThanOrEqual(2);
      registerCovered(REGISTRY, "ask-seen-at-the-same-camera-by-keyboard");
    }, { ...WORLD, answers: { "POST /v1/analytics/seen-together": { status: 200, body: together } } });
  });
});

/** An element's box on the page, or `undefined` when it is not drawn. */
const boxOf = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number } | undefined> => (await page.locator(selector).first().boundingBox()) ?? undefined;
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe("the player over the map (P8; the owner's ruling R231)", () => {
  test("MT9: with the map drawn, the player is over the map's bottom with a tick per sighting, and Play, Previous, Next and the slider work there by keyboard", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      // Moved into the map's own box, out of the side panel.
      await expect(page.locator("#case-map > #case-map-trail-player")).toBeVisible();
      await expect(page.locator("#case-map-panel #case-map-trail-player")).toHaveCount(0);
      // One tick per sighting, each its subject's, and decorative: the slider and the table carry the meaning.
      const ticks = page.locator("#case-map-trail-ticks line");
      await expect(ticks).toHaveCount(4);
      await expect(page.locator("#case-map-trail-ticks")).toHaveAttribute("aria-hidden", "true");
      expect(await ticks.evaluateAll((lines) => lines.map((l) => l.getAttribute("class")))).toEqual([
        "case-map__tick case-map__tick--0",
        "case-map__tick case-map__tick--1",
        "case-map__tick case-map__tick--0",
        "case-map__tick case-map__tick--0",
      ]);
      // Placed by time across the slice (07:00 to 09:00, 1,000 units): 07:31 is 258.
      expect(Number(await ticks.first().getAttribute("x1"))).toBeCloseTo(((31 * 60) / (120 * 60 + 59)) * 1000, 0);
      await tabToButton(page, TRAIL_WORDS.play);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "on");
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "off");
      await tabToButton(page, TRAIL_WORDS.next);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).not.toHaveAttribute("data-trail-step", "-1");
      const stepped = await attr(page, "data-trail-step");
      await tabToButton(page, TRAIL_WORDS.previous);
      await page.keyboard.press("Enter");
      await expect.poll(async () => Number(await attr(page, "data-trail-step"))).toBeLessThanOrEqual(Number(stepped));
      await tabTo(page, "the time slider", (el) => el.id === "case-map-trail-time");
      await page.keyboard.press("Home");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-time", "2026-03-08T07:00:00Z");
      registerCovered(REGISTRY, "use-the-player-over-the-map-by-keyboard");
    }, WORLD);
  });

  // 0.7.5 N2 (R243): with the side column hidden the map takes the width, the player stays on it, and Play still works by keyboard; Show
  // ("Show the side column") is over the map's top right and the player (along the bottom) does not cover it.
  test("MT11: with the side column hidden the player stays over the map and Play works by keyboard, clear of Show the side column", async ({ page }) => {
    switchReads({ trail: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await withCaseMap(assets, async ({ base }) => {
      await drawn(page, base);
      await tabToButton(page, "Hide");
      await page.keyboard.press("Enter");
      await expect(page.locator("#sidecol")).toBeHidden();
      await expect(page.locator("#sc-show")).toBeFocused();
      await expect(page.locator("#case-map > #case-map-trail-player")).toBeVisible();
      const player = await boxOf(page, "#case-map-trail-player");
      const map = await boxOf(page, "#map");
      const show = await boxOf(page, "#sc-show");
      expect(player && map && show).toBeTruthy();
      if (!player || !map || !show) return;
      expect(overlaps(player, show)).toBe(false);
      expect(player.x + player.width).toBeLessThanOrEqual(map.x + map.width + 0.5);
      await tabToButton(page, TRAIL_WORDS.play);
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "on");
      await page.keyboard.press("Enter");
      await expect(page.locator("#map")).toHaveAttribute("data-trail-playing", "off");
    }, WORLD);
  });

  // 1280 by 600: a short window, the map at its floor (30rem), where the player and the buttons come closest.
  for (const [width, height] of [[1440, 900], [1280, 600], [1024, 768], [768, 1024], [390, 844]] as const) {
    test(`MT10 at ${width}: the player covers none of the map's buttons; over the map's bottom, or under the map on a narrow window`, async ({ page }) => {
      switchReads({ trail: true });
      await page.setViewportSize({ width, height });
      await withCaseMap(assets, async ({ base }) => {
        await drawn(page, base);
        const player = await boxOf(page, "#case-map-trail-player");
        const map = await boxOf(page, "#map");
        expect(player && map).toBeTruthy();
        if (!player || !map) return;
        // R225: no control of the map covered, its camera buttons nor any control MapLibre draws (a scale, if one is ever added).
        for (const control of await page.locator(".case-map__controls button, .maplibregl-ctrl").all()) {
          const box = await control.boundingBox();
          if (box) expect(overlaps(player, box), `the player covers ${await control.textContent()}`).toBe(false);
        }
        if (width >= 640) {
          // Over the map, along its bottom, inside it.
          expect(player.y).toBeGreaterThan(map.y);
          expect(player.y + player.height).toBeLessThanOrEqual(map.y + map.height + 0.5);
          expect(player.x).toBeGreaterThanOrEqual(map.x - 0.5);
          expect(player.x + player.width).toBeLessThanOrEqual(map.x + map.width + 0.5);
        } else {
          // 390: under the map, never over it.
          expect(player.y).toBeGreaterThanOrEqual(map.y + map.height - 0.5);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }, WORLD);
    });
  }
});

test.describe("the trail with scripts off (batch 7, piece 5)", () => {
  test.use({ javaScriptEnabled: false });

  test("MT5: the table and the links do it all: no player, and the next link marks the next row", async ({ page }) => {
    switchReads({ trail: true });
    await withCaseMap(assets, async ({ base }) => {
      await openMap(page, base, PATH);
      await expect(page.locator("#case-map-trail-player")).toBeHidden();
      await expect(page.locator("#case-map-trail-sightings tbody tr")).toHaveCount(4);
      await page.getByRole("link", { name: TRAIL_WORDS.next }).click();
      await expect(page.locator("#case-map-trail-sightings [aria-current]")).toHaveText("8 March 2026 at 07:31 UTC");
      await page.getByRole("link", { name: TRAIL_WORDS.next }).click();
      await expect(page.locator("#case-map-trail-sightings [aria-current]")).toHaveText("8 March 2026 at 07:33 UTC");
    }, WORLD);
  });
});

test("every trail action the page offers was proved by keyboard above", () => {
  assertAllCovered(REGISTRY, OFFERED_TRAIL_ACTIONS);
});
