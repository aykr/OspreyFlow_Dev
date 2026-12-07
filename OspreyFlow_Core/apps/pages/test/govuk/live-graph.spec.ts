// The live graph page in a browser, scripts on (slice GG2e1; scenario GW1, GW2, GW4, GW6 and GW7): the graph module the production build
// writes opens the case's stream through the page service's real proxy to a fixture stream that refuses as the Conduit does
// (`liveGraphServer.ts`), applies its frames to the shared store and draws it. The readiness mark is shown to be one that can fail, on the
// same page where the real one is (rule 15).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, snapshotOf, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const NEVER = '#graph[data-graph-state="never-matches"]';
const LIMIT = { error: "limit_exceeded", cap_kind: "nodes", cap: 50_000, would_be: 61_000, options: ["filter", "promote_to_batch"] };

test.describe("the live graph page with scripts", () => {
  test("GW1: a snapshot of 40 items through the proxy is drawn and the module marks itself ready", async ({ page }) => {
    await withLive(assets, async ({ base, streams }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(page.locator(NEVER)).toHaveCount(0);
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "40");
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-links", "39");
      expect(JSON.parse(streams[0]!.sent[0] as string)).toEqual({ last_acknowledged_seq: null });
      await expect(page.locator("#live-graph-scripts-off")).toBeHidden();
    });
  });

  test("GW2: a change pushed on the stream reaches the drawing without a reload", async ({ page }) => {
    await withLive(assets, async ({ base, streams }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      streams[0]!.socket.send(JSON.stringify({ seq: 2, op: "add", nodes: [nodeOf("n-new"), nodeOf("n-two")], edges: [edgeOf("e-new", "n0", "n-new")] }));
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "42");
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-links", "40");
      streams[0]!.socket.send(JSON.stringify({ seq: 3, op: "remove", node_ids: ["n-two"], edge_ids: [] }));
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "41");
    });
  });

  test("GW4: two readers of different clearance each hold only what their own stream sent", async ({ browser }) => {
    await withLive(
      assets,
      async ({ base, streams, accepted }) => {
        const alex = await (await browser.newContext()).newPage();
        const casey = await (await browser.newContext()).newPage();
        for (const p of [alex, casey]) await p.context().route("**/*", (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-proto": "https" } }));
        await openLive(alex, base);
        await expect(alex.locator(READY)).toHaveCount(1);
        await openLive(casey, base);
        await expect(casey.locator(READY)).toHaveCount(1);
        await accepted(2);
        await expect(alex.locator("#graph")).toHaveAttribute("data-drawn-items", "40");
        await expect(casey.locator("#graph")).toHaveAttribute("data-drawn-items", "3");
        expect(new Set(streams.map((s) => s.bearer)).size).toBe(2);
        await alex.context().close();
        await casey.context().close();
      },
      { readers: 2, snapshots: [snapshotOf(1, 40), snapshotOf(1, 3, "c")] },
    );
  });

  test("GW6: the stream closed while the session stands: could not be reached, one retry, no loop", async ({ page }) => {
    await withLive(assets, async ({ base, streams, accepted }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      streams[0]!.socket.close(1013, "the store is unavailable");
      await accepted(2);
      // The retry asks to sync from where it was.
      await expect.poll(() => streams[1]!.sent[0]).toBe(JSON.stringify({ last_acknowledged_seq: 1 }));
      streams[1]!.socket.close(1013, "the store is unavailable");
      await expect(page.locator("#live-graph-status")).toContainText("The live graph could not be reached. Try again in a few minutes");
      await page.waitForTimeout(500);
      expect(streams).toHaveLength(2);
      await expect(page.locator("#live-graph-status")).not.toContainText("Sign in again");
    });
  });

  test("GW6: the stream closed after the session has ended: sign in again, and no retry", async ({ page, context }) => {
    await withLive(assets, async ({ base, streams }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await context.clearCookies();
      streams[0]!.socket.close(1008, "the session has ended");
      await expect(page.locator("#live-graph-status")).toContainText("Sign in again");
      await page.waitForTimeout(500);
      expect(streams).toHaveLength(1);
    });
  });

  test("GW7: view_over_cap is said with its two options, and the drawing is left as it was", async ({ page }) => {
    await withLive(assets, async ({ base, streams }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
      const status = page.locator("#live-graph-status");
      await expect(status).toContainText("Too many for the canvas: 61,000 nodes against a limit of 50,000. Nothing on the graph has changed.");
      // GG2f3, as R146 left it: the cap's two options in words beside the figure, and no smaller view.
      await expect(page.locator("#live-graph-over-cap")).toContainText("Narrow what is shown");
      await expect(page.locator("#live-graph-over-cap")).toContainText("Run it on the server as a batch job");
      await expect(page.locator("#live-graph-over-cap")).not.toContainText("Save a smaller view");
      await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "40");
    });
  });
});
