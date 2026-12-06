// Admin's units and a dashboard's cases with no script, by keyboard alone (the owner's rulings R89 and R90, ADR-052 Amendment 14; `CLAUDE.md` rule 13):
// Add a unit, Remove an empty one, and the cases a dashboard pulls ticked by Space and saved by Enter. No `page.mouse`, no `.click()`.
// Each against the fixture Conduits that refuse what the real routes refuse (`../adminPeopleConduit.ts`, `../adminDashboardsConduit.ts`).
import { expect, test } from "@playwright/test";

import { MANAGE_DASHBOARDS, dashboardsConduit } from "../adminDashboardsConduit.js";
import { MANAGE_ORGANISATION, MANAGE_PEOPLE, account, adminConduit } from "../adminPeopleConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { generateSecret } from "../../support/secret.js";
import { bearer } from "../../support/studioWorld.js";

test.use({ javaScriptEnabled: false });

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function serve(conduitUrl: string, token: string, run: (base: string) => Promise<void>): Promise<void> {
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk", OSPREY_PAGES_CONDUIT_URL: conduitUrl, OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test" },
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
  }
}

async function withUnits(unit: string, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await adminConduit({
    // C3 (R101): removing a unit needs Manage the organisation as well as Manage people.
    readers: [{ token, rights: [MANAGE_PEOPLE, MANAGE_ORGANISATION], unit }],
    people: [account({ id: "k-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"], org_unit: "unit-north" })],
    units: ["unit-north", "unit-south"],
  });
  try {
    await serve(conduit.url, token, run);
  } finally {
    await conduit.stop();
  }
}

test.describe("Admin's units and a dashboard's cases with scripts switched off", () => {
  test("OK1: Add a unit by keyboard: the name typed, Enter on the button, said once", async ({ page }) => {
    await withUnits("unit-north", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=units`);
      await page.getByRole("textbox", { name: "Unit name" }).focus();
      await page.keyboard.type("unit-east");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Add the unit" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "unit-east is on the list." })).toHaveCount(1);
    });
  });

  test("OK2: Remove an empty unit by keyboard: the unit's link, Enter on Remove, said once", async ({ page }) => {
    await withUnits("unit-south", async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=units`);
      await page.getByRole("link", { name: "unit-south" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Remove the unit" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert").filter({ hasText: "unit-south is removed from the list." })).toHaveCount(1);
    });
  });

  test("OK3: a dashboard's cases by keyboard: a case ticked by Space, Enter on Save, said once", async ({ page }) => {
    const token = bearer();
    const conduit = await dashboardsConduit({
      readers: [{ token, rights: [MANAGE_DASHBOARDS], clearance: "SECRET" }],
      dashboards: [{ client_id: "osprey-dashboard-orders", account_id: "svc-1", name: "orders", clearance: "OFFICIAL", org_unit: "unit-north", chosen: ["c-fm"] }],
      cases: [{ id: "c-fm", name: "Fenwick Moor throw-overs" }, { id: "c-wf", name: "Wing F phones" }],
    });
    try {
      await serve(conduit.url, token, async (base) => {
        await page.goto(`${base}/session/sign-in`);
        await page.goto(`${base}/admin?section=dashboards&cases=osprey-dashboard-orders`);
        const box = page.getByRole("checkbox", { name: "Wing F phones" });
        await box.focus();
        await page.keyboard.press("Space");
        await expect(box).toBeChecked();
        await page.getByRole("button", { name: "Save", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("alert").filter({ hasText: "The cases osprey-dashboard-orders reads are saved." })).toHaveCount(1);
        await expect(page.getByRole("checkbox", { name: "Wing F phones" })).toBeChecked();
      });
    } finally {
      await conduit.stop();
    }
  });
});
