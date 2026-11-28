// The pointer on the smallest drawn node, at its edge (the owner's ruling D286, Q3: `pickingDownSizingRatio` is 4;
// slice WS4b). Sigma picks from a buffer one picking pixel to every `pickingDownSizingRatio` screen pixels a side, so
// the ratio decides what a pointer finds. WS4b-speed's Q3 measured it on this harness's first node, in eight directions
// from its centre, and this spec holds that measurement's figures at 4:
//
//   drawn radius 1.73 px (the overview band, the smallest it is drawn here): hovered in 6 of 8, a click chose it in 7
//   drawn radius 7 px (the fitted view): hovered and chosen in all 8
//
// Red with the ratio planted at 2 or at 8 in `GLASS_SIGMA_SETTINGS`, which the canvas gives the renderer (rule 15): at 2
// (Sigma's default) 1 and 4 of 8 are hovered, at 8 none and 5. Hover is Sigma's own picking (`enterNode`). A click is
// what the canvas selected, which a click Sigma gives the stage also reaches within 24 by 24 px (DESIGN.md §5a).
//
// **What this does not hold.** It measures one node. A node drawn 1.73 px in radius covers a picking sample at ratio 4
// only where one falls inside it, and Sigma pads no node there (`nodePickingPadding` 0; links 4 px). So other nodes of
// the same size on this harness (`n1`, `n3`) are not found by hover even at their centres, and a click there takes the
// link through them (WS4b round 1's report, with the figures at 2, 4 and 4 with a node padding of 2; the owner's
// question).
import { expect, test, type Page } from "@playwright/test";

const NODE = "n0";
/** The harness's nodes, every one drawn the same size at a given zoom. */
const NODES = ["n0", "n1", "n2", "n3", "n4", "n5"];
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);

const radiusOf = (page: Page, id: string) => page.evaluate((id) => window.__CANVAS__!.drawnRadiusOf(id), id);

/** Waits until the node stays where it is drawn: arranged and fitted, or zoomed. */
async function still(page: Page): Promise<void> {
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(
          await page.evaluate(
            (id) => [window.__CANVAS__!.viewportPositionOf(id), window.__CANVAS__!.cameraState(), window.__CANVAS__!.reducerCalls()],
            NODE,
          ),
        );
        const same = now === last;
        last = now;
        return same;
      },
      { timeout: 30_000, intervals: [1000] },
    )
    .toBe(true);
}

/** At each of the eight points on the node's edge: whether Sigma's pointer is on it, and whether a click chooses it. */
async function atTheEdge(page: Page): Promise<{ hovered: number; chosen: number; each: string }> {
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  // Empty canvas, well clear of every node and link: where each try starts, and where a click clears the selection.
  const away = { x: box.x + 30, y: box.y + 140 };
  const radius = (await radiusOf(page, NODE))!;
  let hovered = 0;
  let chosen = 0;
  const each: string[] = [];
  for (const angle of DIRECTIONS) {
    // Where it is now: a click on a node may move the view.
    const at = (await page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), NODE))!;
    const x = box.x + at.x + radius * Math.cos(angle);
    const y = box.y + at.y + radius * Math.sin(angle);
    await page.mouse.move(away.x, away.y);
    await expect.poll(() => page.evaluate(() => window.__CANVAS__!.pointedNode())).toBe(null);
    await page.mouse.move(x, y, { steps: 4 });
    await page.waitForTimeout(250);
    const found = (await page.evaluate(() => window.__CANVAS__!.pointedNode())) === NODE;
    await page.mouse.click(x, y);
    // Past Sigma's double-click window, so the next click is not read as a double click, which zooms.
    await page.waitForTimeout(450);
    const selection = await page.evaluate(() => window.__KEYBOARD__!.selection);
    const picked = selection.length === 1 && selection[0] === NODE;
    hovered += found ? 1 : 0;
    chosen += picked ? 1 : 0;
    each.push(`${Math.round((angle * 180) / Math.PI)}°: ${found ? "hovered" : "not hovered"}, ${picked ? "chosen" : "not chosen"}`);
    await page.mouse.click(away.x, away.y);
    await expect.poll(() => page.evaluate(() => window.__KEYBOARD__!.selection)).toEqual([]);
    await page.waitForTimeout(450);
  }
  return { hovered, chosen, each: each.join("; ") };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  await still(page);
});

test("hover and click find the smallest drawn node at its edge, where it is drawn smallest (the overview band)", async ({
  page,
}) => {
  await page.evaluate(() => window.__CANVAS__!.zoomTo(3));
  await still(page);
  const radius = (await radiusOf(page, NODE))!;
  for (const id of NODES) expect((await radiusOf(page, id))!, `no node is drawn smaller than ${NODE}`).toBeGreaterThanOrEqual(radius);
  expect(radius, "drawn under 2 px in radius").toBeLessThan(2);
  const edge = await atTheEdge(page);
  expect(edge.hovered, `hovered, of 8 points on its edge (${edge.each})`).toBeGreaterThanOrEqual(6);
  expect(edge.chosen, `chosen by a click, of 8 points on its edge (${edge.each})`).toBeGreaterThanOrEqual(7);
});

test("hover and click find that node at every one of eight points on its edge at the fitted view", async ({ page }) => {
  expect((await radiusOf(page, NODE))!).toBeCloseTo(7, 1);
  const edge = await atTheEdge(page);
  expect(edge.hovered, `hovered, of 8 points on its edge (${edge.each})`).toBe(8);
  expect(edge.chosen, `chosen by a click, of 8 points on its edge (${edge.each})`).toBe(8);
});
