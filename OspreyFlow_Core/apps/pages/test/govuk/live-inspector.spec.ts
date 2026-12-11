// The inspector on the live graph page in a browser, scripts on (slice GG3d1; scenario IN8, IN13, and the module's halves of IN1, IN9,
// IN10 and IN11): the production build's module draws the shared view model into PL8b's `inspector` panel from the store and the four
// reads, each through the page service's real `/v1` forwarder to `inspectorConduit.ts`, which refuses as the routes do.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { expectGraphIsTheCasesNotFound } from "./graphNotFound.js";
import { DEPOT, DEPOT_WORLD } from "./inspectorWorld.js";
import { CASE, LIVE_PATH, READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const box = (page: Page): Locator => page.locator("#inspector");
const part = (page: Page, id: string): Locator => page.locator(`#inspector [data-part="${id}"]`);

async function live(page: Page, base: string, path = LIVE_PATH): Promise<void> {
  await openLive(page, base, path);
  await expect(page.locator(READY)).toHaveCount(1);
  await canvasOf(page).focus();
}

test.describe("the inspector on the live graph", () => {
  test("IN1 (module): the focused item's name, type, marking, properties and each link by its type and the item at its other end; no internal reference", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorCalls }) => {
        await live(page, base);
        await expect(box(page)).toHaveAttribute("data-inspector-shown", "node");
        await page.keyboard.press("Control+Shift+ArrowRight");
        await page.keyboard.press("Control+Shift+ArrowRight");
        await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
        await expect(part(page, "details")).toContainText("Marking");
        await expect(part(page, "details")).toContainText("OFFICIAL");
        await expect(part(page, "details")).toContainText("Registered number");
        await expect(part(page, "details")).not.toContainText("Site ref");
        await expect(part(page, "details")).not.toContainText("depot:north:7");
        // PV-GRAPH item 5: each link named by its type and the item at its other end, under "Links in this case (n)".
        await expect(part(page, "links").getByRole("heading", { level: 3 })).toHaveText("Links in this case (2)");
        await expect(part(page, "links").locator("li")).toHaveText(["Owns: White van", "Seen at: orders@harbour-freight.example"]);
        // Who shares its contacts is asked per type, only when asked: no read at selection. N3 (0.7.5): its part is a fold, closed at first.
        await expect(part(page, "contacts")).toHaveJSProperty("open", false);
        await part(page, "contacts").locator("summary").click();
        await expect(part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" })).toBeVisible();
        expect(inspectorCalls).toEqual([]);
        await part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" }).click();
        await expect(part(page, "contacts")).toContainText("12 share at least two contacts; the 10 most are shown.");
        expect(inspectorCalls.map((c) => c.query)).toEqual([{ edge_type: "OWNS", limit: "10" }]);
        await part(page, "contacts").getByRole("button", { name: "Show more" }).click();
        await expect(part(page, "contacts")).toContainText("12 share at least two contacts; all are shown.");
        expect(inspectorCalls.map((c) => c.query)).toEqual([{ edge_type: "OWNS", limit: "10" }, { edge_type: "OWNS", limit: "20" }]);
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD },
    );
  });

  test("IN1 (module, the reader's place): a change on the stream keeps the reader's focus in the panel", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, push }) => {
        await live(page, base);
        await page.keyboard.press("Control+Shift+ArrowRight");
        await page.keyboard.press("Control+Shift+ArrowRight");
        await expect(page.locator("#inspector-heading")).toHaveText("Organisation: Harbour Freight Ltd");
        await part(page, "contacts").locator("summary").click();
        await part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" }).focus();
        // An item elsewhere arrives: the panel's words are the same, so nothing in it is drawn again.
        push({ op: "add", nodes: [nodeOf("far", "Location", { name: "North yard" })], edges: [] });
        await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "5");
        await expect(part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" })).toBeFocused();
        // A link to the supplier arrives: its links are counted again, and focus is found again on the same control.
        push({ op: "add", nodes: [], edges: [{ ...edgeOf("link-n", "far", "sup"), type: "SEEN_AT" }] });
        await expect(part(page, "links").getByRole("heading", { level: 3 })).toHaveText("Links in this case (3)");
        await expect(part(page, "links")).toContainText("Seen at: North yard");
        await expect(part(page, "contacts").getByRole("button", { name: "Ask who shares contacts by Owns" })).toBeFocused();
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD },
    );
  });

  test("IN8: two quick selections: only the second's answers are drawn, never the first's late one", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorCalls }) => {
        await live(page, base);
        // L reaches link-h, whose reads answer late; L again reaches link-x at once.
        await page.keyboard.press("l");
        await expect(box(page)).toHaveAttribute("data-inspector-shown", "link");
        await page.keyboard.press("l");
        await expect(part(page, "history")).toContainText("This link is not in the case's graph.");
        await page.waitForTimeout(1_800);
        await expect(part(page, "history")).toContainText("This link is not in the case's graph.");
        await expect(box(page)).not.toContainText("The order was re-dated");
        await expect(box(page)).not.toContainText("312");
        expect(inspectorCalls.filter((c) => c.path.includes("link-h"))).toHaveLength(3);
      },
      { snapshots: [DEPOT], inspector: { ...DEPOT_WORLD, delays: [{ path: "link-h/", ms: 1_200 }] } },
    );
  });

  test("IN13: the module's drawing and the server's hold the same words for one answer", async ({ page }) => {
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base, `${LIVE_PATH}&link=link-h`);
        await expect(page.locator(READY)).toHaveCount(1);
        // N3 (0.7.5): the folds are closed at first; each is opened, so the words compared are the parts' own.
        const openAll = (): Promise<void> => page.locator("#inspector details.inspector__part").evaluateAll((els) => els.forEach((e) => ((e as HTMLDetailsElement).open = true)));
        await openAll();
        const server: Record<string, string> = {};
        for (const id of ["history", "events", "notes", "left-out"]) server[id] = await part(page, id).innerText();
        expect(server["events"]).toContain("Emails 1 to 50 of 312");
        await canvasOf(page).focus();
        await page.keyboard.press("l");
        await expect(part(page, "details")).toContainText("Communicated with");
        await expect(part(page, "events")).toContainText("Emails 1 to 50 of 312");
        await openAll();
        await expect(part(page, "notes")).toContainText("Delivery came late twice.");
        for (const id of ["history", "events", "notes", "left-out"]) expect(await part(page, id).innerText(), id).toBe(server[id]);
        await expect(part(page, "details")).toContainText("orders@harbour-freight.example");
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD },
    );
  });

  test("IN9 and IN10 (module): a link outside the working set is said as such; every read is the person's own, through the forwarder", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorCalls, tokens }) => {
        await live(page, base);
        await page.keyboard.press("l");
        await page.keyboard.press("l");
        for (const id of ["history", "events", "notes"]) await expect(part(page, id)).toHaveText(new RegExp("This link is not in the case's graph\\."));
        await expect(part(page, "history")).not.toContainText("has not been changed");
        expect(new Set(inspectorCalls.map((c) => c.token))).toEqual(new Set([tokens[0]]));
        const html = await box(page).innerHTML();
        for (const id of ["link-x", "link-h", "acct-", "node-from"]) expect(html).not.toContain(id);
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD },
    );
  });

  test("IN11: with no INVESTIGATE the graph is the case's 404 page (R151): no inspector is drawn and none of its reads is made", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await expectGraphIsTheCasesNotFound(page, server);
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD, rights: [] },
    );
  });

  test("IN11 (module): INVESTIGATE taken away after the page was read: every read could not be read, and nothing of the refusal is said", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorCalls }) => {
        await live(page, base);
        await page.keyboard.press("l");
        await expect(part(page, "history")).toContainText("History could not be read.");
        await expect(part(page, "events")).toContainText("Emails could not be read.");
        await expect(part(page, "notes")).toContainText("Notes could not be read.");
        await expect(box(page)).not.toContainText(/right|investigate/i);
        // Each read was asked, as the person, and refused by the route (not withheld by the page).
        expect(inspectorCalls.length).toBeGreaterThan(0);
      },
      // The pages' own read of the rights says investigate (read when the page was drawn); the inspector's routes no longer grant it.
      { snapshots: [DEPOT], inspector: DEPOT_WORLD, rightsByReader: [["investigate"]], rights: [] },
    );
  });

  test("the panel sits in PL8b's frame's side column, named Inspector", async ({ page }) => {
    await withLive(
      assets,
      async ({ base }) => {
        await openLive(page, base);
        await expect(page.locator('[data-panel-slot="inspector"] h2')).toHaveText("Inspector");
        await expect(page.locator('[data-panel-slot="inspector"] #inspector')).toHaveCount(1);
        await expect(page.locator("#inspector-heading")).toHaveText("Select an item or a link on the graph to see it here.");
        expect(CASE).toBe("k-harbour");
      },
      { snapshots: [DEPOT], inspector: DEPOT_WORLD },
    );
  });
});
