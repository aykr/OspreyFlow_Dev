// The live graph past the cap, with scripts on (slice GG2f3; scenario GW109 to GW111), as R146 left it (the owner's answer of 7 December
// 2026: no saved views of any kind in 0.7.5): the stream's `view_over_cap` frame shows the cap's two options in words and *Try again*, and
// no *Save a smaller view*; *Try again* asks the stream for one resync with no last sequence; by keys alone the box is Try again's one
// stop, and nothing is saved. Against the real page service and forwarder, the fixture stream and the cases fixture's views route.
// Synthetic throughout (rule 9).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, openLive, snapshotOf, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const LIMIT = { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 61000, options: ["filter", "promote_to_batch"] };
const OPTIONS = ["Narrow what is shown: some types of item, or a window of dates.", "Run it on the server as a batch job: when it finishes, it says what it holds."];
const TYPES = ["Supplier", "Order", "Delivery"].map((name) => ({ name, pole_class: "object", identifiers: [], properties: [] }));

test.describe("the live graph past the cap", () => {
  test("GW109: the over-cap frame shows the cap's two options in words and Try again, and no smaller view; never 'None of these…'", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(page.locator("#live-graph-over-cap")).toBeHidden();
        streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        const box = page.locator("#live-graph-over-cap");
        await expect(box).toBeVisible();
        await expect(page.locator("#live-graph-status")).toHaveText("Too many for the canvas: 61,000 nodes against a limit of 50,000. Nothing on the graph has changed.");
        await expect(box.getByRole("listitem")).toHaveText(OPTIONS);
        await expect(box.getByRole("button", { name: "Try again" })).toBeVisible();
        await expect(box).not.toContainText("Save a smaller view");
        await expect(box.locator("form, input")).toHaveCount(0);
        await expect(page.locator("main")).not.toContainText("None of these has a page in this service yet.");
      },
      { world: { around: {}, entityTypes: TYPES } },
    );
  });

  test("B2G1b: the box draws no types, so a failed ontology read writes nothing into it (R146: there is nothing to choose)", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        await expect(page.locator("#live-graph-over-cap")).toBeVisible();
        await expect(page.locator("#live-graph-over-cap-types")).toHaveCount(0);
        await expect(page.locator("#live-graph-over-cap")).not.toContainText("The types of item could not be read");
      },
      { world: { around: {}, ontologyFails: true } },
    );
  });

  test("GW110: Try again sends one resync with no last sequence; the state ends only when a snapshot arrives", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        const stream = streams[0]!;
        stream.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        await expect(page.locator("#live-graph-over-cap")).toBeVisible();
        const before = stream.sent.length;
        const tryAgain = page.getByRole("button", { name: "Try again" });
        await tryAgain.focus();
        await page.keyboard.press("Enter");
        await expect.poll(() => stream.sent.length).toBe(before + 1);
        expect(JSON.parse(stream.sent[before] as string)).toEqual({ last_acknowledged_seq: null });
        // Nothing else ends it: the box stays until the stream sends its snapshot.
        await page.waitForTimeout(300);
        await expect(page.locator("#live-graph-over-cap")).toBeVisible();
        expect(stream.sent.length).toBe(before + 1);
        stream.socket.send(JSON.stringify(snapshotOf(2, 5)));
        await expect(page.locator("#live-graph-over-cap")).toBeHidden();
        await expect(page.locator("#live-graph-status")).toHaveAttribute("data-live-state", "live");
      },
      { world: { around: {}, entityTypes: TYPES } },
    );
  });

  test("GW111: by keys alone the box's one stop is Try again, and nothing is saved: no POST …/views is ever sent (R146)", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams, caseCalls }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        const box = page.locator("#live-graph-over-cap");
        await expect(box).toBeVisible();
        const stops = await box.locator("a, button, input, select, textarea").evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
        expect(stops).toEqual(["Try again"]);
        await box.getByRole("button", { name: "Try again" }).focus();
        await page.keyboard.press("Enter");
        expect(caseCalls.filter((c) => c.method === "POST" && c.url.endsWith("/views"))).toEqual([]);
      },
      { world: { around: {}, entityTypes: TYPES }, rights: ["investigate"] },
    );
  });
});

