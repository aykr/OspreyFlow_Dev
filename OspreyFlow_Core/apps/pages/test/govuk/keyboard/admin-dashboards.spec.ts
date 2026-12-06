// Admin › Dashboard identities by keyboard alone, with scripts on (slice AD3g; `CLAUDE.md` rule 13; scenario DI11): a dashboard registered
// (its secret's one page reached) and one removed after its confirmation, each by Tab, the arrow keys and Enter alone. No `page.mouse`,
// no `.click()`. The service is started in the case for the `govuk` tree, against a fixture Conduit that refuses what the real routes
// refuse (`../adminDashboardsConduit.ts`), whose one secret is plainly fake.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { FAKE_DASHBOARD_SECRET, MANAGE_DASHBOARDS, dashboardsConduit } from "../adminDashboardsConduit.js";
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

async function withDashboards(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await dashboardsConduit({
    readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET" }],
    dashboards: [{ client_id: "osprey-dashboard-orders", account_id: "svc-orders-0001", clearance: "OFFICIAL", org_unit: "North unit" }],
  });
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

async function openDashboards(page: import("@playwright/test").Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/admin?section=dashboards`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Dashboard identities");
}

test.describe("Admin › Dashboard identities with scripts", () => {
  test("DI11: Register a dashboard by keyboard: its green button (a link) by Enter, its fields typed, a clearance by the arrow keys, Register by Enter, its secret's page shown", async ({ page }) => {
    await withDashboards(async (base) => {
      await openDashboards(page, base);
      await page.getByRole("button", { name: "Register a dashboard" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Register a dashboard");
      await page.getByRole("textbox", { name: "Name" }).focus();
      await page.keyboard.type("Supplier figures");
      const group = page.getByRole("group", { name: "Reads at clearance" });
      await group.getByRole("radio", { name: "OFFICIAL", exact: true }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(group.getByRole("radio", { name: "OFFICIAL-SENSITIVE" })).toBeChecked();
      await page.getByRole("textbox", { name: "Unit" }).focus();
      await page.keyboard.type("North unit");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Register" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Dashboard registered");
      await expect(page.locator("main code")).toHaveText(FAKE_DASHBOARD_SECRET);
    });
  });

  test("DI11: Remove a dashboard by keyboard: its link by Enter, the confirmation's button by Enter, the removal said once", async ({ page }) => {
    await withDashboards(async (base) => {
      await openDashboards(page, base);
      await page.getByRole("link", { name: "Remove osprey-dashboard-orders" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Remove osprey-dashboard-orders");
      await page.getByRole("button", { name: "Remove osprey-dashboard-orders" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Dashboard identities");
      await expect(page.getByRole("alert").filter({ hasText: "osprey-dashboard-orders is removed." })).toHaveCount(1);
    });
  });
});
