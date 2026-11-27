// What a camera move costs the canvas's reducers (WS4b-speed, D282 Q2; `src/canvas/reducerDependency.ts`). Sigma 4.0.6
// forces "graph-state" on any reducer, so each graph-state change (a pan's start and end, a wheel zoom's) re-ran both
// reducers over every node and every link: most of the budget's sweep (WS4b-perf's E1, E2). The canvas declares its
// reducers as reading item state, through Sigma's private fields, and refreshes the nodes itself once the camera stops,
// since a label's side reads where its node is drawn. These cases read the live renderer: the first fails if Sigma's
// private fields move (the declaration would then do nothing, silently), the second if a pan re-runs the link reducer
// or either more than once beyond Sigma's own refresh when a drag is let go, and the third if a label's side is not decided again once the camera stops.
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

/** Where a pan of `dx` pixels starts: an empty row's end, the pointer put there and the canvas left to settle (the
 * pointer arriving is not the pan). */
async function panFrom(page: Page, dx: number): Promise<{ x: number; y: number }> {
  const row = await emptyRow(page, NODES);
  const from = { x: dx > 0 ? row.left : row.right, y: row.y };
  await page.mouse.move(from.x, from.y);
  await stillCalls(page);
  return from;
}

/** Drags the stage by `dx` pixels from `from`, in steps, as a person pans, holding still before letting go. `pressed`:
 * the button is down already. */
async function pan(page: Page, dx: number, start?: { x: number; y: number }, pressed = false): Promise<void> {
  const { x: from, y } = start ?? (await panFrom(page, dx));
  if (!pressed) await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(from + (dx * i) / 10, y);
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

// Sigma refreshes everything itself once when a drag is let go (its `hideEdgesOnMove` restore, `MouseCaptor.handleUp`):
// one pass of each reducer. The canvas then refreshes every node and link once the camera has stopped: one more of
// each. Before the declaration Sigma also re-ran both at the pan's start and end (`isPanning`): three of each in all.
test("a pan re-runs the reducers in Sigma's refresh on letting go and once when the camera stops, not at its start and end", async ({
  page,
}) => {
  await ready(page);
  const start = await panFrom(page, 120);
  // The press on empty canvas is the canvas's own business (it ends a hover or selection: one refresh of its own,
  // found by WS4b-speed's probe `q2-panwho-2.log`), before any pan; counted from once it has settled.
  await page.mouse.down();
  const before = await stillCalls(page);
  const camera = await page.evaluate(() => window.__CANVAS__!.cameraState());
  await pan(page, 120, start, true);
  const after = await stillCalls(page);
  expect(await page.evaluate(() => window.__CANVAS__!.cameraState()), "the camera moved").not.toEqual(camera);
  expect(before.size, "the view has links").toBeGreaterThan(0);
  expect({ nodes: after.nodes - before.nodes, edges: after.edges - before.edges }).toEqual({
    nodes: 2 * before.order,
    edges: 2 * before.size,
  });
});

// A pan let go while still moving glides on (Sigma's inertia, three times the last step), after Sigma's own refresh on
// letting go has run: that refresh decides a label's side where the node was let go, not where it comes to rest, and
// no graph-state change follows (a glide changes no zoom), so before this round the side stayed as it was let go
// (WS4b-speed's red run). Only the canvas's refresh once the camera stops decides it again.
test("a label's side is decided again once the camera stops: a pan's glide to the right-hand edge puts it on the left", async ({
  page,
}) => {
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
  // Let go 200 px short of the right-hand edge, where its label fits on its right, the last step 100 px.
  const letGoAt = box.width - 200;
  const dx = letGoAt - node!.at!.x;
  expect(dx, "room to pan right").toBeGreaterThan(100);
  const start = await panFrom(page, dx);
  await page.mouse.down();
  await page.mouse.move(start.x + (dx - 100) / 2, start.y);
  await page.mouse.move(start.x + dx - 100, start.y);
  await page.mouse.move(start.x + dx, start.y);
  await page.mouse.up();
  await stillCalls(page);
  const x = (await page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), node!.id))!.x;
  expect(x, "the glide carried the node to the right-hand edge or past it").toBeGreaterThan(box.width - 15);
  expect(await page.evaluate((id) => window.__CANVAS__!.labelSideOf(id), node!.id)).toBe("left");
});
