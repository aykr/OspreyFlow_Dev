// The pointer on the smallest drawn nodes, at their centres and their edges (the owner's ruling D286, Q3:
// `pickingDownSizingRatio` is 4, "a test on the smallest drawn node, at its edge: hover and click there find it";
// slice WS4b). Hover is Sigma's own picking (`enterNode`). A click is what the canvas selected.
//
// Sigma picks from a buffer one picking pixel to every `pickingDownSizingRatio` screen pixels a side. At 4, the sample a
// pointer reads can lie 2.83 px from it (half a picking pixel's diagonal). Sigma pads links in that buffer (4 px, its
// default) and no node (`nodePickingPadding` 0). So a small node could hold no sample, and was never drawn into the
// buffer, while the link through it was: a click on its centre chose the link (WS4b round 1). Which node is lost turns
// on where each falls on the picking grid, so **every** smallest node is held here, at more than one place on the grid.
// Sigma 4.0.6 widens a node in the picking buffer by half of `nodePickingPadding`, in screen pixels: it takes 6 to
// reach past 2.83 px, which finds a node from every point on it, however small it is drawn and wherever it falls.
//
// Red, each at `GLASS_SIGMA_SETTINGS`, which the canvas gives the renderer (rule 15): with the padding left out, or at 2
// or 4, nodes are missed; with the ratio at 8 they are missed too. With the ratio at 2 and the padding at 6 the pointer
// finds every node as well, so the ruled ratio is held by its own case below, read from the live renderer.
//
// A node drawn over another takes the pointer there. The harness's `n2` and `n3` are one resolved cluster, drawn at one
// point, so `n3` is what the pointer finds at it; a case below holds that this is the only such pair. A folded group's
// other members are also at one point, under it, too small to see: with every node padded they would each take the
// pointer there, so the Group Node is drawn over them, which the last case holds.
import { expect, test, type Page } from "@playwright/test";

/** The harness's nodes, every one drawn the same size at a given zoom. */
const NODES = ["n0", "n1", "n2", "n3", "n4", "n5"];
/** Drawn at the very point of `n3`, and under it. */
const COVERED = "n2";
const SMALLEST = NODES.filter((id) => id !== COVERED);
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
/** The centre, and eight points on the edge. */
const POINTS = [
  { name: "centre", out: 0, angle: 0 },
  ...DIRECTIONS.map((angle) => ({ name: `edge ${Math.round((angle * 180) / Math.PI)}°`, out: 1, angle })),
];

const radiusOf = (page: Page, id: string) => page.evaluate((id) => window.__CANVAS__!.drawnRadiusOf(id), id);
const positionOf = (page: Page, id: string) => page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), id);

/** Waits until the view stays where it is drawn: arranged and fitted, or zoomed. */
async function still(page: Page, nodes: readonly string[] = NODES): Promise<void> {
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(
          await page.evaluate(
            (ids) => [ids.map((id) => window.__CANVAS__!.viewportPositionOf(id)), window.__CANVAS__!.cameraState(), window.__CANVAS__!.reducerCalls()],
            nodes,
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

async function zoomTo(page: Page, ratio: number): Promise<void> {
  await page.evaluate((ratio) => window.__CANVAS__!.zoomTo(ratio), ratio);
  await still(page);
}

/** Puts the pointer on a point of a node, coming from empty canvas, and says what Sigma's pointer is on there. Where the
 * pointer ended is handed back, for the click. */
async function pointAt(page: Page, id: string, point: (typeof POINTS)[number]) {
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  // Empty canvas, well clear of every node and link: where each try starts, and where a click clears the selection.
  const away = { x: box.x + 30, y: box.y + 140 };
  await page.mouse.move(away.x, away.y);
  await expect.poll(() => page.evaluate(() => window.__CANVAS__!.pointedNode())).toBe(null);
  // Where it is now: a click on a node may move the view.
  const at = (await positionOf(page, id))!;
  const radius = (await radiusOf(page, id))! * point.out;
  const x = box.x + at.x + radius * Math.cos(point.angle);
  const y = box.y + at.y + radius * Math.sin(point.angle);
  await page.mouse.move(x, y, { steps: 4 });
  await page.waitForTimeout(250);
  return { x, y, away, found: await page.evaluate(() => window.__CANVAS__!.pointedNode()) };
}

/** Hovers and clicks each of a node's nine points; the points where either did not find it, in words. */
async function missedByHoverOrClick(page: Page, id: string): Promise<string[]> {
  const missed: string[] = [];
  for (const point of POINTS) {
    const { x, y, away, found } = await pointAt(page, id, point);
    await page.mouse.click(x, y);
    // Past Sigma's double-click window, so the next click is not read as a double click, which zooms.
    await page.waitForTimeout(450);
    const chosen = await page.evaluate(() => ({ nodes: window.__KEYBOARD__!.selection, link: window.__KEYBOARD__!.selectedEdge }));
    if (found !== id) missed.push(`${point.name}: hover found ${found ?? "no node"}`);
    if (chosen.nodes.length !== 1 || chosen.nodes[0] !== id) {
      missed.push(`${point.name}: a click chose ${chosen.nodes.join(", ") || (chosen.link ? `link ${chosen.link}` : "nothing")}`);
    }
    await page.mouse.click(away.x, away.y);
    await expect.poll(() => page.evaluate(() => window.__KEYBOARD__!.selection)).toEqual([]);
    await page.waitForTimeout(450);
  }
  return missed;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  await still(page);
});

test("the picking buffer is one pixel to every four of the screen's, as ruled (D286, Q3)", async ({ page }) => {
  const live = await page.evaluate(() => window.__CANVAS__!.rendererSettings());
  expect(live!.pickingDownSizingRatio).toBe(4);
});

test("the nodes held here are all the smallest there are, and only one is drawn under another", async ({ page }) => {
  await zoomTo(page, 3);
  const radius = (await radiusOf(page, "n0"))!;
  expect(radius, "drawn under 2 px in radius at the overview band").toBeLessThan(2);
  const places: Record<string, { x: number; y: number }> = {};
  for (const id of NODES) {
    expect((await radiusOf(page, id))!, `${id} is drawn the same size`).toBeCloseTo(radius, 5);
    places[id] = (await positionOf(page, id))!;
  }
  const under = NODES.flatMap((a, i) =>
    NODES.slice(i + 1)
      .filter((b) => Math.hypot(places[a]!.x - places[b]!.x, places[a]!.y - places[b]!.y) < 2 * radius)
      .map((b) => [a, b]),
  );
  expect(under).toEqual([[COVERED, "n3"]]);
});

for (const id of SMALLEST) {
  test(`hover and click find ${id} at its centre and its edge, where it is drawn small (the overview band)`, async ({ page }) => {
    await zoomTo(page, 3);
    expect(await missedByHoverOrClick(page, id)).toEqual([]);
  });

  test(`hover and click find ${id} at its centre and its edge at the fitted view`, async ({ page }) => {
    expect((await radiusOf(page, id))!).toBeCloseTo(7, 1);
    expect(await missedByHoverOrClick(page, id)).toEqual([]);
  });
}

test("hover finds every smallest node at its centre and edge wherever it falls on the picking grid, drawn smaller still", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const missed: string[] = [];
  const radii: number[] = [];
  // Each ratio puts the nodes elsewhere on the grid; at the last three they are drawn smaller than at the overview's 3.
  for (const ratio of [3.07, 6, 6.2, 12]) {
    await zoomTo(page, ratio);
    radii.push((await radiusOf(page, "n0"))!);
    for (const id of SMALLEST) {
      for (const point of POINTS) {
        const { found } = await pointAt(page, id, point);
        if (found !== id) missed.push(`zoom ${ratio}, ${id} ${point.name}: ${found ?? "no node"}`);
      }
    }
  }
  expect(radii[3], "drawn under 1 px in radius at the furthest of them").toBeLessThan(1);
  expect(missed).toEqual([]);
});

test("a folded group takes the pointer at its centre; its members, there and too small to see, never do", async ({
  page,
}) => {
  const groups = ["a", "b"].map((prefix) => Array.from({ length: 5 }, (_, i) => `${prefix}${i}`));
  const members = groups.flat();
  await page.goto("/keyboard/harness.html?fixture=communities");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 30_000 }).not.toBeNull();
  // A circle puts every node at a known, separate place.
  await page.getByRole("combobox", { name: "Layout" }).selectOption("circular");
  await still(page, members);
  await page.getByRole("button", { name: "Communities" }).click();
  await page.getByRole("button", { name: "Collapse all" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __GROUPED__?: number }).__GROUPED__)).toBe(10);
  // A folded group can sit under the strip of buttons over the canvas; this case is about the canvas.
  await page.getByRole("button", { name: "Clear the graph" }).evaluate((button) => {
    const strip = button.parentElement?.parentElement;
    if (strip) strip.style.pointerEvents = "none";
  });
  await still(page, members);

  const missed: string[] = [];
  for (const group of groups) {
    // The Group Node is the one member drawn with a name.
    const named: string[] = [];
    for (const id of group) {
      expect(await positionOf(page, id), `${id} is drawn at its group's centre`).toEqual(await positionOf(page, group[0]!));
      if (await page.evaluate((id) => window.__CANVAS__!.labelOf(id), id)) named.push(id);
    }
    expect(named, "one stand-in a group").toHaveLength(1);
    const standIn = named[0]!;
    // The centre, and the eight directions 2 px out, inside what a hidden member would reach if it were over the group.
    for (const angle of [null, ...DIRECTIONS]) {
      const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
      const at = (await positionOf(page, standIn))!;
      await page.mouse.move(box.x + 30, box.y + 140);
      await expect.poll(() => page.evaluate(() => window.__CANVAS__!.pointedNode())).toBe(null);
      const out = angle === null ? 0 : 2;
      await page.mouse.move(box.x + at.x + out * Math.cos(angle ?? 0), box.y + at.y + out * Math.sin(angle ?? 0), { steps: 4 });
      await page.waitForTimeout(250);
      const found = await page.evaluate(() => window.__CANVAS__!.pointedNode());
      if (found !== standIn) missed.push(`${standIn}'s group, ${angle === null ? "centre" : `2 px at ${Math.round((angle * 180) / Math.PI)}°`}: ${found ?? "no node"}`);
    }
  }
  expect(missed).toEqual([]);
});
