// A link changed from the live graph's inspector, in a browser, scripts on (slice GG3d2; scenario IN22, IN23, IN26, IN27 and IN29): the
// module draws *Change this link* from its store and sends one change through the page service's real `/v1` forwarder, with
// `X-CSRF-Token`, to `inspectorConduit.ts`, which refuses each code as the service does and sends the replace delta on the stream.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { DEPOT_WRITE, SAID, writeWorld } from "./inspectorWorld.js";
import { READY, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const WRITER = ["investigate", "edit_graph"];
const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const part = (page: Page, id: string): Locator => page.locator(`#inspector [data-part="${id}"]`);
const changeButton = (page: Page): Locator => page.locator("#inspector").getByRole("button", { name: "Change this link" });
const form = (page: Page): Locator => page.locator("#inspector-change");

/** L until the live region says `said` (the store's own order of the focused item's links). */
async function reach(page: Page, said: string): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press("l");
    if ((await page.locator("#live-graph-announce").textContent()) === said) return;
  }
  throw new Error(`L never reached ${said}`);
}

/** The live page, the canvas focused (the supplier), and L to the link said so. */
async function onLink(page: Page, base: string, said: string): Promise<void> {
  await openLive(page, base);
  await expect(page.locator(READY)).toHaveCount(1);
  await canvasOf(page).focus();
  await reach(page, said);
  await expect(page.locator("#inspector")).toHaveAttribute("data-inspector-shown", "link");
}

test.describe("a link changed from the inspector", () => {
  test("IN22: the form opens at the type; one change with the reason, the type and its (new) properties, X-CSRF-Token set; the new link selected", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorWrites, inspectorCalls }) => {
        await onLink(page, base, SAID.supplies);
        await expect(changeButton(page)).toBeVisible();
        await changeButton(page).click();
        await expect(form(page).getByLabel("Type")).toBeFocused();
        await form(page).getByLabel("Type").selectOption({ label: "Delivers to" });
        await form(page).getByLabel("Why you are changing it").fill("Delivered, not supplied");
        const sent = page.waitForRequest((r) => r.url().endsWith("/links/link-s1/change"));
        await form(page).getByRole("button", { name: "Save the change" }).click();
        const request = await sent;
        expect(request.headers()["x-csrf-token"]).toBeTruthy();
        await expect(page.locator("#inspector-said")).toHaveText("The link was changed. Its notes moved with it.");
        expect(inspectorWrites.map((w) => [w.method, w.path, w.body])).toEqual([["POST", "/v1/investigations/k-harbour/links/link-s1/change", { reason: "Delivered, not supplied", type: "DELIVERS_TO", properties: {} }]]);
        await expect(part(page, "details")).toContainText("Delivers to");
        // The new link is the selection: its own reads are asked by its new id, never the old one's after the change.
        await expect.poll(() => inspectorCalls.some((c) => c.path.endsWith("/links/link-s1-v2/history"))).toBe(true);
        await expect(part(page, "notes")).toContainText("Delivery came late twice.");
        await expect(form(page)).toHaveCount(0);
      },
      { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
    );
  });

  test("IN23: no reason: said in the form, the reason box focused, and nothing is sent", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorWrites }) => {
        await onLink(page, base, SAID.supplies);
        await changeButton(page).click();
        await form(page).getByLabel("Records behind it").fill("3");
        await form(page).getByRole("button", { name: "Save the change" }).click();
        await expect(form(page).getByRole("alert")).toHaveText("Say why the link is being changed.");
        await expect(form(page).getByLabel("Why you are changing it")).toBeFocused();
        expect(inspectorWrites).toEqual([]);
      },
      { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
    );
  });

  test("IN26: the Author lowers the marking: a confirmation first, then confirm_lower: true", async ({ page }) => {
    await withLive(
      assets,
      async ({ base, inspectorWrites }) => {
        await onLink(page, base, SAID.supplies);
        await changeButton(page).click();
        await form(page).getByLabel("Marking").selectOption("OFFICIAL");
        await form(page).getByLabel("Why you are changing it").fill("Released to the depot");
        await form(page).getByRole("button", { name: "Save the change" }).click();
        await expect(form(page)).toContainText("This lowers the link's marking from OFFICIAL-SENSITIVE to OFFICIAL. Readers cleared only for the lower marking will see it.");
        expect(inspectorWrites).toEqual([]);
        await form(page).getByRole("button", { name: "Lower the marking and save" }).click();
        await expect(page.locator("#inspector-said")).toHaveText("The link was changed. Its notes moved with it.");
        expect(inspectorWrites.map((w) => w.body)).toEqual([{ reason: "Released to the depot", handling: { classification: "OFFICIAL", handling_code: "P", originator: "u", owning_unit: "u" }, confirm_lower: true }]);
      },
      { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "author", rights: WRITER },
    );
  });

  test("IN27: an Editor who is not the Author is offered no lower marking", async ({ page }) => {
    await withLive(
      assets,
      async ({ base }) => {
        await onLink(page, base, SAID.supplies);
        await changeButton(page).click();
        const offered = await form(page).getByLabel("Marking").locator("option").allTextContents();
        // The live world's one handling scheme is the picture fixture's, which answers `GET /v1/handling-scheme` first (GG2h1): four
        // levels, lowest first. The link is OFFICIAL-SENSITIVE: the Editor is offered it and every level above, never one below.
        expect(offered).toEqual(["OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"]);
      },
      { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "editor", rights: WRITER },
    );
  });

  test("IN29 and IN28 (module): no change form for a same-as link, a drawn link, a Viewer, or an Editor without edit_graph", async ({ page }) => {
    await withLive(
      assets,
      async ({ base }) => {
        await onLink(page, base, SAID.drawn);
        await expect(part(page, "details")).toContainText("Delivers to");
        await page.waitForTimeout(500);
        await expect(changeButton(page)).toHaveCount(0);
        await reach(page, SAID.same);
        await expect(part(page, "details")).toContainText("Same as");
        await page.waitForTimeout(500);
        await expect(changeButton(page)).toHaveCount(0);
        await reach(page, SAID.direct);
        await expect(changeButton(page)).toBeVisible();
      },
      { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level: "author", rights: WRITER },
    );
    for (const [level, rights] of [["viewer", WRITER], ["editor", ["investigate"]]] as const) {
      await withLive(
        assets,
        async ({ base }) => {
          await onLink(page, base, SAID.supplies);
          await expect(part(page, "details")).toContainText("Supplies");
          await page.waitForTimeout(500);
          await expect(changeButton(page)).toHaveCount(0);
        },
        { snapshots: [DEPOT_WRITE], inspector: writeWorld(), level, rights: [...rights] },
      );
    }
  });
});
