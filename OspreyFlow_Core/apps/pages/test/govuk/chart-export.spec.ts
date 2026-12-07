// Exporting the chart from the live graph page in a browser, scripts on (slice AE3; scenario AS35, AS36 and AS39): the real page service,
// its real `/v1` forwarder, the graph module the production build writes, real Sigma and the real `@sigma/export-image` drawing a small
// synthetic stream, against the fixture's gate (`chartConduit.ts`), which refuses as the export route does. Rule 15: nothing here stands
// in for the capture; the downloaded file's own bytes are read back.
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import type { Download, Locator, Page } from "@playwright/test";

import { chartMarkFields, readPngTextChunks } from "@ospreyflow/glass-shared";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { exportedAt } from "./chartConduit.js";
import { CASE, READY, edgeOf, moreTool, nodeOf, openLive, openMore, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** A small synthetic stream: two suppliers, an order and a delivery, three links. */
const world = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("s1", "Organisation", { name: "Northgate Supplies Ltd" }),
    nodeOf("s2", "Organisation", { name: "Eastfield Freight" }),
    nodeOf("o1", "Order", { name: "Order 4471" }),
    nodeOf("d1", "Delivery", { name: "Delivery 88" }),
  ],
  edges: [{ ...edgeOf("e1", "s1", "o1"), type: "PLACED" }, { ...edgeOf("e2", "o1", "d1"), type: "FULFILLED_BY" }, { ...edgeOf("e3", "s2", "d1"), type: "CARRIED" }],
};

const button = (page: Page): Locator => moreTool(page, "export-chart");
const panel = (page: Page): Locator => page.getByRole("dialog", { name: "Export the chart" });
const exportsOf = (server: LiveServer) => server.chartCalls.filter((c) => c.method === "POST" && c.path.endsWith("/export"));

/** A button pressed by the keyboard: on this page the live Matrix's section (`.matrix-view`, positioned over the whole region by the
 * design's primitives) lies over the toolbar, so a pointer's click lands on the Matrix (a fault of the page's layout found here and
 * reported, not this part's to restyle). */
async function press(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press("Enter");
}

async function open(page: Page, server: LiveServer): Promise<void> {
  await openLive(page, server.base);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "4");
  // Export the chart is under the toolbar's More (the owner's look at 17:08, item 4): opened, so the offer is seen or not for itself.
  await openMore(page);
}

test.describe("exporting the chart from the live graph", () => {
  test("AS39: the real capture: one PNG of non-zero size per accepted export, its chunks the route's mark, drawn by real Sigma", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await open(page, server);
        await expect(page.locator("#graph")).toHaveAttribute("data-level", "editor");
        await expect(button(page)).toBeVisible();
        await press(page, button(page));
        await expect(panel(page)).toBeVisible();
        const downloads: Download[] = [];
        page.on("download", (d) => void downloads.push(d));
        const arrived = page.waitForEvent("download");
        await press(page, panel(page).getByRole("button", { name: "Export", exact: true }));
        const download = await arrived;
        expect(download.suggestedFilename()).toBe(`osprey-chart-${CASE}-2026-11-29T10-00-01-123456Z.png`);
        const bytes = new Uint8Array(readFileSync((await download.path()) as string));
        expect(bytes.length).toBeGreaterThan(1_000);
        expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        expect(readPngTextChunks(bytes)).toEqual(chartMarkFields({ osprey_mark: "OspreyFlow", investigation_id: CASE, exported_at: exportedAt(1), resolution_threshold: 0.75, handling_level: "OFFICIAL" }));
        await expect(panel(page).getByRole("status")).toHaveText(`The chart was exported as ${download.suggestedFilename()}.`);
        await expect(page.locator("#graph")).toHaveAttribute("data-charts-exported", "1");
        // One POST, the items of this reader's own store, and one ledger entry; the bearer was added on the server.
        expect(exportsOf(server)).toHaveLength(1);
        expect((JSON.parse(exportsOf(server)[0]?.body ?? "{}") as { items: { id: string }[] }).items.map((i) => i.id)).toEqual(["s1", "s2", "o1", "d1", "e1", "e2", "e3"]);
        expect(server.chartLedger).toHaveLength(1);
        // A second accepted export is a second picture, and no more.
        const again = page.waitForEvent("download");
        await press(page, panel(page).getByRole("button", { name: "Export", exact: true }));
        await again;
        await expect(page.locator("#graph")).toHaveAttribute("data-charts-exported", "2");
        await page.waitForTimeout(300);
        expect(downloads).toHaveLength(2);
        expect(server.chartLedger).toHaveLength(2);
      },
      { snapshots: [world], level: "editor", rights: ["investigate", "export"] },
    );
  });

  const refusedReaders: [string, { level: "editor" | "viewer"; rights: string[] }][] = [
    ["a reader without export", { level: "editor", rights: ["investigate"] }],
    ["a Viewer holding export", { level: "viewer", rights: ["investigate", "export"] }],
  ];
  for (const [who, options] of refusedReaders) {
    test(`AS35 (in the browser): ${who} is offered no Export the chart`, async ({ page }) => {
      await withLive(
        assets,
        async (server) => {
          await open(page, server);
          await expect(page.locator("#graph")).toHaveAttribute("data-level", options.level);
          // The rights are read; the offer stays hidden.
          await expect.poll(() => server.caseCalls.some((c) => c.url.startsWith("/v1/me/rights"))).toBe(true);
          await page.waitForTimeout(200);
          await expect(button(page)).toBeHidden();
          expect(exportsOf(server)).toHaveLength(0);
        },
        { snapshots: [world], ...options },
      );
    });
  }

  test("AS36 (in the browser): the gate blocks: the items in AE2's words, no download, no picture", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await open(page, server);
        await expect(button(page)).toBeVisible();
        let downloaded = 0;
        page.on("download", () => void (downloaded += 1));
        await press(page, button(page));
        await press(page, panel(page).getByRole("button", { name: "Export", exact: true }));
        await expect(panel(page).locator("#live-graph-export-blocked-intro")).toHaveText("The following item cannot be included in this export:");
        await expect(panel(page).locator("#live-graph-export-blocked-items li")).toHaveText(["Order: Order 4471 — access denied"]);
        await expect(panel(page).locator("#live-graph-export-override")).toBeHidden();
        await page.waitForTimeout(300);
        expect(downloaded).toBe(0);
        await expect(page.locator("#graph")).not.toHaveAttribute("data-charts-exported", /.+/);
        expect(server.chartLedger).toHaveLength(0);
        // Escape closes the panel and gives the focus back to More, which closed when Export the chart was chosen in it.
        await page.keyboard.press("Escape");
        await expect(panel(page)).toBeHidden();
        await expect(page.locator("details.live-graph__more summary")).toBeFocused();
      },
      { snapshots: [world], level: "editor", rights: ["investigate", "export"], chart: { gateHides: ["o1"] } },
    );
  });
});
