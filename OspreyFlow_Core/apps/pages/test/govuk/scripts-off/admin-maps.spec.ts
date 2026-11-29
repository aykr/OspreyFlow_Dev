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

async function withMaps(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await mapsConduit({ readers: [{ token, rights: [MANAGE_GEOSPATIAL] }] });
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
  test("MG8: Tab reaches the skip link, the sign-out, the side navigation's link, each provider's link and Add a provider (AD3s), and the way back", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Maps");
      await expect(page.getByRole("table", { name: "Map providers", exact: true })).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", "a: Maps", "a: Local streets (local-streets)", "a: Hosted tiles (synthetic) (hosted-synthetic)", "a: OGC service (synthetic) (ogc-synthetic)", "a: Add a provider", "a: Back to Home"]);
      await page.getByRole("link", { name: "Maps", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps$`));
    });
  });

  test("MG20: by keyboard alone a key is set, the provider made the default, edited, and its key removed after its question", async ({ page }) => {
    await withMaps(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=maps`);
      await page.getByRole("link", { name: "Hosted tiles (synthetic) (hosted-synthetic)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=maps&provider=hosted-synthetic$`));
      await page.locator("#key").focus();
      await page.keyboard.type("sk-test-0000-synthetic");
      // The button itself, by Tab and Enter: Enter in the field alone would submit a one-field form with no button at all.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Rotate the key", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("the key is set");
      await expect(page.locator("#key")).toHaveValue("");
      await page.getByRole("button", { name: "Make the default: Hosted tiles (synthetic)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("The map now opens on Hosted tiles (synthetic).");
      await page.getByRole("link", { name: "Edit Hosted tiles (synthetic)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.locator("#label").focus();
      await page.keyboard.press("End");
      await page.keyboard.type(" two");
      await page.getByRole("button", { name: "Save the provider", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("Hosted tiles (synthetic) two is saved.");
      await page.getByRole("link", { name: "Remove the key for Hosted tiles (synthetic) two", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Yes, remove the key", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("the key is removed");
    });
  });
});
