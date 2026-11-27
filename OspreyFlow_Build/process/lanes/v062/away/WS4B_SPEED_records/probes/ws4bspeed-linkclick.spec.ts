// WS4b-speed (Q4 on review), a diagnostic probe (not a gate; probe_run.py's `expose` edit): on `?fixture=large` at the
// structure band, a link chosen as the keyboard chooses one, then clicked 9 px from its source's centre; which of
// Sigma's click events arrive, and whether the link is still the one chosen. Run as the branch is, and with picking on
// everywhere (as before Q4), to tell a change of Q4's from the canvas's own behaviour.
import { expect, test } from "@playwright/test";

test("probe: a click by its end on a link chosen zoomed out", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/keyboard/harness.html?fixture=large");
  await expect.poll(() => page.evaluate(() => window.__CANVAS__?.rendererSettings() ?? null), { timeout: 60_000 }).not.toBeNull();
  let last = "";
  for (let i = 0; i < 60; i += 1) {
    await page.waitForTimeout(1000);
    const now = JSON.stringify([await page.evaluate(() => window.__CANVAS__!.cameraState()), await page.evaluate(() => window.__CANVAS__!.reducerCalls())]);
    if (now === last) break;
    last = now;
  }
  await page.evaluate(() => {
    const w = window as unknown as { __SIGMA__: { on(e: string, f: (p: Record<string, unknown>) => void): void }; __EV__: string[] };
    w.__EV__ = [];
    for (const kind of ["clickEdge", "clickNode", "clickStage", "downNode", "downEdge", "downStage"]) {
      w.__SIGMA__.on(kind, (p) => w.__EV__.push(`${kind} ${String(p.node ?? p.edge ?? "")}`));
    }
  });
  const candidates = Array.from({ length: 60 }, (_, n) => ({ id: `r${n * 35}-5`, a: `r${n * 35}`, b: `r${(n * 35 + 5) % 2100}` }));
  const measured = await page.evaluate(
    (cs) =>
      cs.map((c) => {
        const pa = window.__CANVAS__!.viewportPositionOf(c.a)!;
        const pb = window.__CANVAS__!.viewportPositionOf(c.b)!;
        return { ...c, pa, pb, length: Math.hypot(pb.x - pa.x, pb.y - pa.y) };
      }),
    candidates,
  );
  const link = measured.sort((x, y) => y.length - x.length)[0]!;
  await page.evaluate((id) => window.__CANVAS__!.selectLink(id), link.id);
  await page.waitForTimeout(2000);
  const box = (await page.getByRole("application", { name: "Network canvas" }).boundingBox())!;
  const { pa, pb, length } = link;
  for (const along of [9, length / 2]) {
    await page.evaluate(() => ((window as unknown as { __EV__: string[] }).__EV__.length = 0));
    await page.evaluate((id) => window.__CANVAS__!.selectLink(id), link.id);
    await page.waitForTimeout(1500);
    const drawnBefore = await page.evaluate((id) => window.__CANVAS__!.linkDrawn(id), link.id);
    await page.mouse.click(box.x + pa.x + ((pb.x - pa.x) * along) / length, box.y + pa.y + ((pb.y - pa.y) * along) / length);
    await page.waitForTimeout(1500);
    const ev = await page.evaluate(() => (window as unknown as { __EV__: string[] }).__EV__.slice());
    const drawn = await page.evaluate((id) => window.__CANVAS__!.linkDrawn(id), link.id);
    const picking = await page.evaluate(() => window.__CANVAS__!.rendererSettings()!.enableEdgeEvents);
    console.log(`probe linkclick: link ${link.id} ${length.toFixed(1)} px; click ${along.toFixed(1)} px along; drawn before ${String(drawnBefore)}, after ${String(drawn)}; picking ${String(picking)}; events ${JSON.stringify(ev)}`);
    await page.waitForTimeout(500);
  }
});
