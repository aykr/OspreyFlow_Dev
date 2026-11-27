// WS4b-speed (Q3), a measurement probe (not a gate; copied into keyboard/ for a run and removed by md5, with probe_run.py's
// `expose` edit, and `pick4`/`pick8` for Sigma's pickingDownSizingRatio; 2, Sigma's default, with neither): on the
// keyboard harness, the smallest node drawn, and whether the pointer finds it (Sigma's own hover, `enterNode`) and a click
// chooses it, at points from its centre out past its edge in eight directions. A click is also told by which path chose
// it: Sigma's picking (`clickNode`) or the canvas's own 24-by-24 reach on a click Sigma gave to the stage (`clickStage`,
// DESIGN.md §5a). Reports; asserts nothing about the ratio.
import { expect, test, type Page } from "@playwright/test";

type Ev = { kind: string; node?: string; at: number };

async function eventsSince(page: Page, from: number): Promise<Ev[]> {
  return page.evaluate((from) => (window as unknown as { __EV__: Ev[] }).__EV__.slice(from), from);
}

test("probe: hover and click on the smallest drawn node", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/keyboard/harness.html");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.reducerCalls() ?? null), { timeout: 30_000 }).not.toBeNull();
  await page.waitForTimeout(3000);
  // WS4B_ZOOM=<ratio>: the camera's zoom first (3 is the overview band, where a node is drawn smallest), then settled.
  const zoom = Number(process.env.WS4B_ZOOM ?? "1");
  if (zoom !== 1) {
    await page.evaluate((r) => window.__CANVAS__!.zoomTo(r), zoom);
    await page.waitForTimeout(3000);
  }
  const setup = await page.evaluate(() => {
    type S = {
      getGraph(): { nodes(): string[] };
      getNodeDisplayData(n: string): { size: number; visibility?: string; x: number; y: number } | undefined;
      scaleSize(s: number): number;
      getSetting(k: string): unknown;
      on(e: string, f: (p: { node?: string }) => void): void;
    };
    const w = window as unknown as { __SIGMA__: S; __EV__: Ev[] };
    const sigma = w.__SIGMA__;
    w.__EV__ = [];
    for (const kind of ["enterNode", "leaveNode", "clickNode", "clickStage"]) {
      sigma.on(kind, (p) => w.__EV__.push({ kind, node: p.node, at: performance.now() }));
    }
    const nodes = sigma
      .getGraph()
      .nodes()
      .map((id) => ({ id, d: sigma.getNodeDisplayData(id), at: window.__CANVAS__!.viewportPositionOf(id) }))
      .filter((n) => n.d && n.d.visibility !== "hidden" && n.at)
      .map((n) => ({ id: n.id, radius: sigma.scaleSize(n.d!.size), at: n.at! }));
    nodes.sort((a, b) => a.radius - b.radius);
    return { nodes, ratio: sigma.getSetting("pickingDownSizingRatio"), pixelRatio: window.devicePixelRatio };
  });
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  const smallest = setup.nodes[0]!;
  console.log(`probe smallnode: zoom ${zoom}; pickingDownSizingRatio${String(setup.ratio)}, devicePixelRatio ${setup.pixelRatio}; nodes by drawn radius ${JSON.stringify(setup.nodes.map((n) => [n.id, Number(n.radius.toFixed(2))]))}`);
  // Away from every node, to start each try from and to clear a selection.
  let away = { x: box.x + 30, y: box.y + 110 };
  for (let y = 100; y < box.height - 100; y += 10) {
    if (setup.nodes.every((n) => Math.hypot(n.at.x - 30, n.at.y - y) > 60)) {
      away = { x: box.x + 30, y: box.y + y };
      break;
    }
  }
  const r = smallest.radius;
  const offsets = [0, 0.25 * r, 0.5 * r, 0.75 * r, r - 1, r, r + 1, r + 2, r + 4];
  const directions = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  const rows: string[] = [];
  const moved: string[] = [];
  for (const d of offsets) {
    let hovered = 0;
    let picked = 0;
    let chosen = 0;
    let viaReach = 0;
    for (const a of directions) {
      // Where the node is now: a click on it may move the view (the first run of this probe kept its first position).
      const at = (await page.evaluate((id) => window.__CANVAS__!.viewportPositionOf(id), smallest.id))!;
      const x = box.x + at.x + d * Math.cos(a);
      const y = box.y + at.y + d * Math.sin(a);
      // Hover: from away, onto the point, held.
      await page.mouse.move(away.x, away.y);
      await page.waitForTimeout(120);
      const from = (await page.evaluate(() => (window as unknown as { __EV__: Ev[] }).__EV__.length));
      await page.mouse.move(x, y, { steps: 4 });
      await page.waitForTimeout(200);
      const ev = await eventsSince(page, from);
      const last = [...ev].reverse().find((e) => e.kind === "enterNode" || e.kind === "leaveNode");
      if (last?.kind === "enterNode" && last.node === smallest.id) hovered += 1;
      // Click there; then which path took it, and whether the canvas chose the node.
      const before = (await page.evaluate(() => (window as unknown as { __EV__: Ev[] }).__EV__.length));
      await page.mouse.click(x, y);
      // Past Sigma's double-click window (300 ms), so the next click is not a double click that zooms (this probe's
      // second run: the clear-up click 150 ms later zoomed the camera in, and every later try missed).
      await page.waitForTimeout(450);
      const clicks = (await eventsSince(page, before)).filter((e) => e.kind === "clickNode" || e.kind === "clickStage");
      if (clicks.some((e) => e.kind === "clickNode" && e.node === smallest.id)) picked += 1;
      const selected = await page.evaluate(
        (id) => (window as unknown as { __SIGMA__: { getGraph(): { getNodeAttribute(n: string, k: string): unknown } } }).__SIGMA__.getGraph().getNodeAttribute(id, "selected") === true,
        smallest.id,
      );
      if (selected) chosen += 1;
      if (selected && clicks.some((e) => e.kind === "clickStage")) viaReach += 1;
      // Clear: a click away, on empty canvas.
      await page.mouse.click(away.x, away.y);
      await page.waitForTimeout(450);
    }
    moved.push(JSON.stringify(await page.evaluate(() => window.__CANVAS__!.cameraState())));
    rows.push(`${d.toFixed(2)} px: hovered ${hovered}/8, Sigma picked the click ${picked}/8, chosen ${chosen}/8 (by the canvas's reach ${viaReach})`);
  }
  console.log(`probe smallnode: the smallest drawn node ${smallest.id}, radius ${r.toFixed(2)} px, at ${JSON.stringify(smallest.at)}`);
  for (const row of rows) console.log(`probe smallnode:   ${row}`);
  console.log(`probe smallnode: the camera after each offset ${moved.join(" ")}`);
});
