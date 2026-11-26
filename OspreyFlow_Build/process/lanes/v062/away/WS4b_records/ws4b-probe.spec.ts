// WS4b's throwaway probe (never committed): each marker's drawn place against MapLibre's projection of its place.
import { expect, test } from "@playwright/test";
test("probe", async ({ page }) => {
  await page.goto("/keyboard/map-tiles-harness.html");
  await expect.poll(() => page.evaluate(() => (window as any).__WS4B_PROBE__ !== undefined), { timeout: 30000 }).toBe(true);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const { sigma, map, graph } = (window as any).__WS4B_PROBE__;
    const out: unknown[] = [];
    graph.forEachNode((id: string, a: any) => {
      const d = sigma.getNodeDisplayData(id);
      const s = sigma.framedGraphToViewport({ x: d.x, y: d.y });
      const m = map.project([a.lng, a.lat]);
      out.push({ id, sigma: [s.x.toFixed(1), s.y.toFixed(1)], map: [m.x.toFixed(1), m.y.toFixed(1)] });
    });
    return { out, zoom: map.getZoom(), camera: sigma.getCamera().getState(), dims: sigma.getDimensions() };
  });
  console.log("PROBE " + JSON.stringify(r));
});
