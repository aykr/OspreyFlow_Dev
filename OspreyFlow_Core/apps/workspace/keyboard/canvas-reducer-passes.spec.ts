// What a camera move costs the canvas's reducers (WS4b-speed, D282 Q2; `src/canvas/reducerDependency.ts`). Sigma 4.0.6
// forces "graph-state" on any reducer, so each graph-state change (a pan's start and end, a wheel zoom's) re-ran both
// reducers over every node and every link: most of the budget's sweep (WS4b-perf's E1, E2). The canvas declares its
// reducers as reading item state, through Sigma's private fields, and refreshes the nodes itself once the camera stops,
// since a label's side reads where its node is drawn. These cases read the live renderer: the first fails if Sigma's
// private fields move (the declaration would then do nothing, silently), the second if a pan re-runs the link reducer
// or the nodes' more than once, and the third if a label's side is not decided again once the camera stops.
import { expect, test, type Page } from "@playwright/test";

type Calls = { nodes: number; edges: number; order: number; size: number };

const calls = (page: Page) => page.evaluate(() => window.__CANVAS__!.reducerCalls());

/** Waits until the reducers have not run for a second, and returns their calls then. */
async function stillCalls(page: Page): Promise<Calls> {
  let last = (await calls(page))!;
  for (let i = 0; i < 30; i += 1) {
    await page.waitForTimeout(1000);
    const now = (await calls(page))!;
    if (now.nodes === last.nodes && now.edges === last.edges) return now;
    last = now;
  }
  throw new Error(`the reducers did not stop running: ${JSON.stringify(last)}`);
}

/** A point on the canvas, in page pixels, at least `clear` pixels from every node, on a row of its own. */
async function emptyRow(page: Page, ids: string[], clear = 40): Promise<{ y: number; left: number; right: number }> {
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  const at = await page.evaluate((ids) => ids.map((id) => window.__CANVAS__!.viewportPositionOf(id)), ids);
  // Rows between the toolbar above and the selection bar below (the renderer's 80 px stage padding).
  for (let y = 100; y < box.height - 100; y += 10) {
    if (at.every((p) => !p || Math.abs(p.y - y) >= clear)) return { y: box.y + y, left: box.x + 20, right: box.x + box.width - 20 };
  }
  throw new Error("no empty row on the canvas");
}

const NODES = ["n0", "n1", "n2", "n3", "n4"];

async function ready(page: Page): Promise<void> {
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.reducerCalls() ?? null), { timeout: 30_000 }).not.toBeNull();
  await stillCalls(page);
}

/** Drags the stage by `dx` pixels along an empty row, in steps, as a person pans, holding still before letting go. */
async function pan(page: Page, dx: number): Promise<void> {
  const row = await emptyRow(page, NODES);
  const from = dx > 0 ? row.left : row.right;
  await page.mouse.move(from, row.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(from + (dx * i) / 10, row.y);
  // Held still before letting go, so Sigma's inertia carries the camera no further.
  await page.waitForTimeout(300);
  await page.mouse.up();
}

test("the renderer holds the canvas's reducers as reading item state, in Sigma's own fields", async ({ page }) => {
  await ready(page);
  expect(await page.evaluate(() => window.__CANVAS__!.reducerDependencies())).toEqual({
    nodes: "item-state",
    edges: "item-state",
  });
});

test("a pan re-runs no link's reducer, and each node's once, when the camera stops", async ({ page }) => {
  await ready(page);
  const before = await stillCalls(page);
  const camera = await page.evaluate(() => window.__CANVAS__!.cameraState());
  await pan(page, 120);
  const after = await stillCalls(page);
  expect(await page.evaluate(() => window.__CANVAS__!.cameraState()), "the camera moved").not.toEqual(camera);
  expect(before.size, "the view has links").toBeGreaterThan(0);
  expect({ nodes: after.nodes - before.nodes, edges: after.edges - before.edges }).toEqual({ nodes: before.order, edges: 0 });
});

test("a label's side is decided again once the camera stops: by the right-hand edge, on the left", async ({ page }) => {
  await ready(page);
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  // The labelled node furthest from the right-hand edge, whose label is on its right.
  const nodes = await page.evaluate(
    (ids) =>
      ids.map((id) => ({ id, at: window.__CANVAS__!.viewportPositionOf(id), label: window.__CANVAS__!.labelOf(id), side: window.__CANVAS__!.labelSideOf(id) })),
    NODES,
  );
  const node = nodes.filter((n) => n.at && n.label && n.side === "right").sort((a, b) => a.at!.x - b.at!.x)[0];
  expect(node, "a labelled node with its label on the right").toBeDefined();
  // Panned so the node sits 15 px from the right-hand edge: no label fits on its right there.
  await pan(page, box.width - 15 - node!.at!.x);
  await stillCalls(page);
  const x = (await page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), node!.id))!.x;
  expect(Math.abs(x - (box.width - 15)), "the node is by the right-hand edge").toBeLessThan(10);
  expect(await page.evaluate((id) => window.__CANVAS__!.labelSideOf(id), node!.id)).toBe("left");
});
