// The live graph past the cap, with scripts on (slice GG2f3; scenario GW109 to GW111): the stream's `view_over_cap` frame shows *Save a
// smaller view* (the ontology's types, a window and a name) and *Try again* in place of the options in words; *Try again* asks the stream
// for one resync with no last sequence; the form, filled and sent by keys alone, saves the view as the person. Against the real page
// service and forwarder, the fixture stream, the expansion fixture's ontology and the cases fixture's views route (which models no
// opening of a view: its 500 is the open that fails, so the view is deleted and the form says so). Synthetic throughout (rule 9).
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

const LIMIT = { error: "limit_exceeded", cap_kind: "nodes", cap: 50000, would_be: 61000, options: ["save_as_view", "filter", "promote_to_batch"] };
const TYPES = ["Supplier", "Order", "Delivery"].map((name) => ({ name, pole_class: "object", identifiers: [], properties: [] }));

test.describe("the live graph past the cap", () => {
  test("GW109: the over-cap frame shows Save a smaller view with the ontology's types, Try again and the batch sentence; never 'None of these…'", async ({ page }) => {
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
        expect(await box.locator('input[name="type"]').evaluateAll((boxes) => boxes.map((b) => (b as HTMLInputElement).value))).toEqual(["Supplier", "Order", "Delivery"]);
        await expect(box.getByRole("button", { name: "Try again" })).toBeVisible();
        await expect(box).toContainText("A batch job runs an expansion, not a view: run one from the live graph when you expand.");
        await expect(page.locator("main")).not.toContainText("None of these has a page in this service yet.");
        await expect(page.locator("#live-graph-over-cap-kind")).toHaveValue("nodes");
        await expect(page.locator("#live-graph-over-cap-name")).toHaveValue("Smaller view of Harbour watch");
      },
      { world: { around: {}, entityTypes: TYPES } },
    );
  });

  test("B2G1b: the sentence that the types could not be read is written only when the ontology's read has failed", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        // Served empty: nothing claims a failure before the read (B2G1).
        await expect(page.locator("#live-graph-over-cap-types")).toHaveText("");
        streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        await expect(page.locator("#live-graph-over-cap")).toBeVisible();
        await expect(page.locator("#live-graph-over-cap-types")).toHaveText("The types of item could not be read just now, so only a window of dates can be chosen.");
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

  test("GW111: the form by keys alone sends the save as the person; a view that cannot be opened is deleted and the error summary takes the focus", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, streams, caseCalls, tokens }) => {
        await openLive(page, base);
        await expect(page.locator(READY)).toHaveCount(1);
        streams[0]!.socket.send(JSON.stringify({ seq: 1, op: "view_over_cap", would_be: LIMIT }));
        const name = page.locator("#live-graph-over-cap-name");
        await name.focus();
        await page.keyboard.press("Tab");
        await expect(page.getByRole("checkbox", { name: "Supplier" })).toBeFocused();
        await page.keyboard.press("Space");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Space");
        await expect(page.getByRole("checkbox", { name: "Order" })).toBeChecked();
        await page.getByRole("button", { name: "Save and open the view" }).focus();
        await page.keyboard.press("Enter");
        await page.waitForURL(`${base}/cases/views`);
        const posts = caseCalls.filter((c) => c.method === "POST" && c.url.endsWith("/views"));
        expect(posts.map((c) => JSON.parse(c.body))).toEqual([{ name: "Smaller view of Harbour watch", filter: { entity_types: ["Supplier", "Order"] } }]);
        // Every call is the person's own, but the frame's read of the appearance, which is asked as nobody (ADR-152 Amendment 6 point 7,
        // `server/appearance.ts`): that one carries no bearer at all.
        for (const call of caseCalls) {
          if (call.url === "/v1/appearance") expect(call.headers["authorization"]).toBeUndefined();
          else expect(tokens).toContain(String(call.headers["authorization"] ?? "").replace("Bearer ", ""));
        }
        // The cases fixture models no opening (500): the view is deleted, said, and the summary has the focus.
        expect(caseCalls.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual([`/v1/investigations/${CASE}/views/v-made-1`]);
        await expect(page.locator(".govuk-error-summary")).toBeFocused();
        await expect(page.locator(".govuk-error-summary")).toContainText("The view could not be opened. No view was kept. Try again.");
      },
      { world: { around: {}, entityTypes: TYPES }, rights: ["investigate"] },
    );
  });
});

