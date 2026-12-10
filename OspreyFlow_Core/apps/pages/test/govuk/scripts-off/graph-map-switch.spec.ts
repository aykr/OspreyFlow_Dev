// The Graph | Map switch with scripts switched off (0.7.5 batch 7; the owner's ruling R68, option (b)): Graph -> Map -> Graph by the
// switch's plain links, and "Play on the map" from an item's card (the inspector of `&node=`; R32, R62). `../keyboard/graph-map-switch.spec.ts`
// is the same with scripts on, by keyboard. The answers are that spec's world.
//
// Which case fails if it is broken:
//  - Map under the graph's title not a plain link, or the graph's map not drawn whole without a script                 -> GO1
//  - Graph under the map's title not a plain link back to the live graph                                               -> GO1
//  - "Play on the map" on an item's card not a plain link to the graph's map choosing that item                        -> GO2
import { expect, test } from "@playwright/test";

import { switchReads } from "../../support/analyticsSeam.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, LIVE_PATH, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";
import { mapAnswersFor } from "../graphMapAnswers.js";
import type { ItemRow } from "../graphMapAnswers.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.afterEach(() => switchReads({}));
test.use({ javaScriptEnabled: false });

const MAP_PATH = `/cases/map?case=${CASE}&graph=now`;
const ITEMS: ItemRow[] = [
  ["a", "Person", { family_name: "Hale", given_names: "Rowan" }],
  ["d", "Vehicle", { name: "White van" }],
];
const SNAPSHOT = { seq: 1, op: "snapshot", withheld: false, nodes: ITEMS.map(([id, type, p]) => nodeOf(id, type, p)), edges: [edgeOf("ad", "a", "d")] };
// The switch is the case's views' tabs since FE2 (the frame's `views/case-tabs.njk`).
const nav = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Views of this case" });

test("GO1: Graph -> Map -> Graph by the switch's plain links, the graph's items listed on the map", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, streams }) => {
      await openLive(page, base);
      await nav(page).getByRole("link", { name: "Map", exact: true }).press("Enter");
      await page.waitForURL(`**${MAP_PATH}`);
      await expect(page.locator("#case-map-items tbody tr th")).toHaveText(["Hale, Rowan", "White van"]);
      // The trail's list is counted by one sightings read a subject (R231); the world answers them, so both are listed. A world that answered
      // nothing there would be the case's 404 and the whole map the page of a case not found (this test's first red on int, 03f56b870).
      await expect(page.locator('#case-map-trail input[name="trail"]')).toHaveCount(2);
      await nav(page).getByRole("link", { name: "Graph", exact: true }).press("Enter");
      await page.waitForURL(`**${LIVE_PATH}`);
      await expect(nav(page).getByText("Graph", { exact: true })).toHaveAttribute("aria-current", "page");
      expect(streams).toHaveLength(0);
    },
    { snapshots: [SNAPSHOT], answer: mapAnswersFor(ITEMS, [["ad", "a", "d"]]) },
  );
});

test("GO2: an item's card offers Play on the map, a plain link that chooses it on the graph's map", async ({ page }) => {
  switchReads({ trail: false });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base, `${LIVE_PATH}&node=d`);
      await page.getByRole("link", { name: "Play on the map" }).press("Enter");
      await page.waitForURL(`**${MAP_PATH}&play=d`);
      const chosen = page.locator('#case-map-trail input[name="trail"]:checked');
      await expect(chosen).toHaveCount(1);
      await expect(page.locator(`label[for="${(await chosen.getAttribute("id")) ?? ""}"]`)).toHaveText("White van");
    },
    { snapshots: [SNAPSHOT], answer: mapAnswersFor(ITEMS, [["ad", "a", "d"]]) },
  );
});
