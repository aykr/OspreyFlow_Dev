// Where Sigma picks links (WS4b-speed, D282 Q4; `src/canvas/linkPicking.ts`): only where a link is drawn by itself. On a
// large view zoomed out ADR-119 draws links between communities instead, so Sigma draws no link into its picking buffer
// there, unless one is drawn by itself (the chosen link, or a found path's), when it picks as before, so a pointer on
// that link does what it did. From the neighbourhood band in, and on a small view at every band, it picks as before.
import { expect, test, type Page } from "@playwright/test";

const picking = (page: Page) => page.evaluate(() => window.__CANVAS__!.rendererSettings()!.enableEdgeEvents);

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
