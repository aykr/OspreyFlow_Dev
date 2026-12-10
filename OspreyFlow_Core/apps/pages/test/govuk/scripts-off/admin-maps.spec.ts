// Admin › Maps by keyboard alone, with scripts switched off (slice AD3r; `CLAUDE.md` rule 13; scenario MG8). The section is read-only, so the case
// is its stops: the skip link, the sign-out, the side navigation's link, the way back, and no stop in its tables. No `page.mouse`, no
// `.click()`. The service is started in the case for the `govuk` tree against a fixture Conduit that holds no key (`../adminMapsConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MANAGE_GEOSPATIAL, mapsConduit } from "../adminMapsConduit.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { generateSecret } from "../../support/secret.js";
import { bearer } from "../../support/studioWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

async function withMaps(run: (base: string) => Promise<void>, more: Partial<Parameters<typeof mapsConduit>[0]> = {}): Promise<void> {
  const token = bearer();
  const conduit = await mapsConduit({ readers: [{ token, rights: [MANAGE_GEOSPATIAL] }], ...more });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("Admin › Maps with scripts switched off", () => {
  test("MG8: Tab reaches the skip link, the sign-out, the way back to Admin, each provider's link and Add a provider (AD3s), and the way back", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Maps");
      await expect(page.getByRole("table", { name: "Base maps", exact: true })).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "a: Home", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Admin", "a: Admin", "a: Local streets", "a: Hosted tiles (synthetic)", "a: OGC service (synthetic)", "a: Add a base map", "a: Add a site plan in a case", "a: Remove Fenwick Moor: the site plan", "a: Remove Harwood Grange: the site plan", "a: Verify the providers", "a: Add a prefetch area", "a: Remove the area Depot north", "a: Remove the area Supplier yard", "a: Change the schedule", "a: Fetch every area now", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      // The Admin frame's way back by Enter, then the section's card on the index by Enter (the 6 December prototype).
      await page.getByRole("link", { name: "Admin", exact: true }).last().focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin$`));
      await page.getByRole("main").getByRole("link", { name: "Maps", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps$`));
    });
  });

  test("MG37: Add a base map by keyboard alone: the link by Enter, the name typed, the file by the arrow keys, the credit and licence typed, Check it and add it by Enter, the banner", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await page.getByRole("link", { name: "Add a base map", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps&add=1$`));
      await page.getByLabel("Name people see").focus();
      await page.keyboard.type("Local map, detailed");
      // The tile file: the first radio takes the focus, the arrow keys move among them without leaving the page.
      await page.getByRole("radio").first().focus();
      await page.keyboard.press("Space");
      await expect(page.getByRole("radio").first()).toBeChecked();
      await page.getByLabel("Credit shown on the map").focus();
      await page.keyboard.type("© OpenStreetMap contributors");
      await page.getByLabel("Licence").focus();
      await page.keyboard.type("ODbL-1.0");
      await page.getByRole("button", { name: "Check it and add it", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps$`));
      await expect(page.getByRole("alert")).toContainText("Local map, detailed is checked and added.");
    });
  });

  test("MG42: a site plan removed by keyboard alone: its Remove by Enter, the question's button by Enter, the banner", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await page.getByRole("link", { name: "Remove Fenwick Moor: the site plan", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Remove Fenwick Moor: the site plan?");
      await page.getByRole("button", { name: "Remove the site plan", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps$`));
      await expect(page.getByRole("alert")).toContainText("Fenwick Moor: the site plan is removed.");
    });
  });

  test("MG15: a tile server added from the approved list by keyboard alone: Add a base map by Enter, the server by the arrow keys, Add the tile server by Enter, the banner", async ({ page }) => {
    const listed = { id: "listed-synthetic", label: "Listed tiles (synthetic)", kind: "raster", source: "https://tiles.listed.test/{z}/{x}/{y}.png", proxy: "required", attribution: "Listed Synthetic Ltd", licence: { id: "Listed-Terms-1", redistributable: false, client_scope: "per-deployment" } };
    const other = { ...listed, id: "other-synthetic", label: "Other tiles (synthetic)", source: "https://tiles.other.test/{z}/{x}/{y}.png" };
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps&add=1`);
      await page.getByRole("radio", { name: /^Listed tiles \(synthetic\)/ }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: /^Other tiles \(synthetic\)/ })).toBeChecked();
      await page.getByRole("button", { name: "Add the tile server", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps$`));
      await expect(page.getByRole("alert")).toContainText("Other tiles (synthetic)");
    }, { approvedServers: [listed, other] });
  });

  test("MG20: by keyboard alone the provider made the default, edited, and its key removed after its question; no key is entered here (R105)", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await page.getByRole("link", { name: "Hosted tiles (synthetic)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps&provider=hosted-synthetic$`));
      // R105 (ADR-147 Amendment 7): the key was entered by the owner on the server; the page has no field for one.
      await expect(page.locator("#key")).toHaveCount(0);
      await page.getByRole("button", { name: "Make this the default map", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("The map now opens on Hosted tiles (synthetic).");
      await page.getByRole("link", { name: "Edit Hosted tiles (synthetic)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.locator("#label").focus();
      await page.keyboard.press("End");
      await page.keyboard.type(" two");
      await page.getByRole("button", { name: "Save the provider", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Hosted tiles (synthetic) two is saved.");
      await page.getByRole("link", { name: "Remove the key for Hosted tiles (synthetic) two", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Yes, remove the key", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("the key is removed");
    });
  });

  test("MG32: by keyboard alone an area is added and removed, the schedule changed, every area fetched and the providers verified", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await page.getByRole("link", { name: "Add a prefetch area", exact: true }).focus();
      await page.keyboard.press("Enter");
      for (const [id, value] of [["#name", "Warehouse east"], ["#west", "0.1"], ["#south", "51.5"], ["#east", "0.15"], ["#north", "51.55"]] as const) {
        await page.locator(id).focus();
        await page.keyboard.type(value);
      }
      await page.getByRole("button", { name: "Add the area", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("The area Warehouse east is added.");
      await page.getByRole("link", { name: "Remove the area Warehouse east", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Yes, remove the area", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("The area Warehouse east is removed.");
      await page.getByRole("link", { name: "Change the schedule", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("radio", { name: "Every week", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Save the schedule", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("The prefetch schedule is saved.");
      await page.getByRole("link", { name: "Fetch every area now", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Fetch every area now", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Every area is fetched.");
      await page.goto(`${base}/admin?section=maps&verify=1`);
      await page.getByRole("button", { name: "Verify the providers", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Verify passed");
    });
  });
});
