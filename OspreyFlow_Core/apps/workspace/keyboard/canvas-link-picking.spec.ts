// Where Sigma picks links (WS4b-speed, D282 Q4; `src/canvas/linkPicking.ts`): only where a link is drawn by itself. On a
// large view zoomed out ADR-119 draws links between communities instead, so Sigma draws no link into its picking buffer
// there, unless one is drawn by itself (the chosen link, or a found path's), when it picks as before, so a pointer on
// that link does what it did. From the neighbourhood band in, and on a small view at every band, it picks as before.
import { expect, test, type Page } from "@playwright/test";

const picking = (page: Page) => page.evaluate(() => window.__CANVAS__!.rendererSettings()!.enableEdgeEvents);

const SOURCED = {
  provenance: { state: "asserted", sources: [], first_seen: "2026-01-01T00:00:00Z" },
  handling: { classification: "OFFICIAL", handling_code: "P", originator: "unit-1", owning_unit: "unit-1" },
  audit: { created_at: "2026-01-01T00:00:00Z", created_by: "fixture" },
};
const pathNode = (id: string) => ({ id, type: "Person", properties: { family_name: id }, ...SOURCED });
const pathEdge = (id: string, source: string, target: string) => ({ id, type: "ASSOCIATE_OF", source, target, ...SOURCED });

/** Two people chosen and Find paths run from the radial list, by the keyboard alone: the canvas focused (the first node
 * chosen), a neighbour walked to and added, the list opened on it. */
async function findPathsByKeyboard(page: Page): Promise<void> {
  // The canvas is waited for before the first key (CO3c, `firstKeyWaits.test.ts`): `page.keyboard` waits for nothing.
  const canvas = page.getByRole("application", { name: "Network canvas" });
  await expect(canvas).toBeVisible();
  await canvas.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => window.__KEYBOARD__?.selection.length)).toBe(2);
  await page.keyboard.press("\\");
  await expect(page.locator(".radial-menu__list[role='menu']")).toBeVisible();
  const find = page.getByRole("menuitem", { name: /Find paths to / });
  for (let i = 0; i < 30 && !(await find.evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(find).toBeFocused();
  await page.keyboard.press("Enter");
}

test("on a small view the renderer picks links at every zoom band, as before", async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  // overview, structure, neighbourhood, link-detail (`zoomBands.ts`), and back out.
  for (const ratio of [3, 1, 0.3, 0.1, 3]) {
    await page.evaluate((r) => window.__CANVAS__!.zoomTo(r), ratio);
    await expect.poll(() => picking(page), { timeout: 10_000 }).toBe(true);
  }
});

test.describe("a view past ADR-119's size (`?fixture=large`, 10,511 links)", () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await page.goto("/keyboard/harness.html?fixture=large");
    await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 60_000 }).not.toBeNull();
    // Arranged, grouped and fitted (the fit resets the camera, undoing a zoom made before it): still for two seconds.
    let last = "";
    for (let i = 0; i < 60; i += 1) {
      await page.waitForTimeout(1000);
      const now = JSON.stringify([await page.evaluate(() => window.__CANVAS__!.cameraState()), await page.evaluate(() => window.__CANVAS__!.reducerCalls())]);
      if (now === last) break;
      last = now;
    }
  });

  test("picks no link zoomed out, and every link from the neighbourhood band in", async ({ page }) => {
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
    await page.evaluate(() => window.__CANVAS__!.zoomTo(0.3));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(true);
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
  });

  // A pointer on a link drawn by itself zoomed out does what it did before Q4 only if Sigma picks it: without picking a
  // click on it reached the canvas as a click on empty canvas, whose 24-by-24 node reach (DESIGN.md §5a) is tested
  // first, so a click by the link's end chose the end's node, and a double-click folded a community (WS4b-speed's
  // review). So picking is on exactly while such a link is drawn. (A click itself is not tried here: this fixture's
  // ring puts a node under every point of its links at this zoom, so a click lands on a node with picking on or off:
  // `WS4B_SPEED_records/runs/r-linkclick.log` and its control `r-linkclick-control.log`.)
  test("a link chosen zoomed out is drawn by itself, and Sigma picks links while it is, and not once it is let go", async ({
    page,
  }) => {
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
    // Chosen as the keyboard chooses one (the Inspector's list, the link walk).
    await page.evaluate(() => window.__CANVAS__!.selectLink("hub-0"));
    await expect.poll(() => page.evaluate(() => window.__CANVAS__!.linkDrawn("hub-0")), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(true);
    // Let go of, it is no longer drawn by itself, and nothing is picked.
    await page.evaluate(() => window.__CANVAS__!.selectLink(null));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
  });

  // A found path's links are drawn by themselves zoomed out too. The canvas has to tell `linkPicking.ts` so: its unit
  // case proves the answer given that, and this one proves the canvas gives it. The path is found by the keyboard, as an
  // analyst finds one (two chosen, Find paths in the radial list), with the search answered here from links the view
  // holds. The camera stays still from before the search until the path is up, so no change of band puts picking right.
  test("a found path's links are drawn by themselves, and Sigma picks links while the path is up, and not once it is gone", async ({
    page,
  }) => {
    await page.route("**/*/v1/investigations/*/paths", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ nodes: [pathNode("r0"), pathNode("r1")], edges: [pathEdge("r0-1", "r0", "r1")], length: 1 }]),
      }),
    );
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
    await findPathsByKeyboard(page);
    const camera = () => page.evaluate(() => window.__CANVAS__!.cameraState()!.ratio);
    await expect(page.getByText("Path 1 of 1 (1 hop)")).toBeVisible({ timeout: 20_000 });
    expect(await camera()).toBe(1);
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(true);
    // In to where every link is picked, and out again with the path still up: still picked.
    await page.evaluate(() => window.__CANVAS__!.zoomTo(0.3));
    await expect.poll(camera, { timeout: 20_000 }).toBeCloseTo(0.3, 5);
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(camera, { timeout: 20_000 }).toBeCloseTo(1, 5);
    await page.waitForTimeout(1000);
    expect(await picking(page)).toBe(true);
    // Escape takes the path's result away: nothing is drawn by itself, and nothing is picked.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
  });

  // The canvas remakes its renderer when it is given another `graph` (the Studio's *Preview again*), and keeps the
  // path it found. The new renderer starts at the camera's first ratio, zoomed out, and has to start with picking on.
  test("a renderer remade while a found path is up picks links from the start", async ({ page }) => {
    await page.route("**/*/v1/investigations/*/paths", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ nodes: [pathNode("r0"), pathNode("r1")], edges: [pathEdge("r0-1", "r0", "r1")], length: 1 }]),
      }),
    );
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(false);
    await findPathsByKeyboard(page);
    await expect.poll(() => picking(page), { timeout: 20_000 }).toBe(true);
    // The renderer's own layers, marked now: a new renderer draws on new ones.
    const canvases = page.getByRole("application", { name: "Network canvas" }).locator("canvas");
    await canvases.evaluateAll((layers) => layers.forEach((layer) => layer.setAttribute("data-first-renderer", "")));
    await expect(page.locator("canvas[data-first-renderer]")).not.toHaveCount(0);
    await page.evaluate(() => window.__CANVAS__!.anotherWorkingSet!());
    await expect(page.locator("canvas[data-first-renderer]")).toHaveCount(0);
    await expect(canvases).not.toHaveCount(0);
    await expect(page.getByText("Path 1 of 1 (1 hop)")).toBeVisible();
    expect(await picking(page)).toBe(true);
  });

  test("a node's label follows its degree when a link goes, with the camera still (Sigma marks ends only under graph state)", async ({
    page,
  }) => {
    await page.evaluate(() => window.__CANVAS__!.zoomTo(1));
    // Degree 11 at the structure band: labelled.
    await expect.poll(() => page.evaluate(() => window.__CANVAS__!.labelOf("hub")), { timeout: 20_000 }).not.toBe("");
    await page.waitForTimeout(1000);
    // A leaf removed (a remove delta, as another reader's change lands): its link goes, the hub's degree is 10.
    await page.evaluate(() => window.__CANVAS__!.removeNode!("leaf10"));
    await expect.poll(() => page.evaluate(() => window.__CANVAS__!.labelOf("hub")), { timeout: 10_000 }).toBe("");
  });
});
