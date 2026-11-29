// Admin › Roles by keyboard alone, with scripts on (slice AD3f1; `CLAUDE.md` rule 13; scenario AR12): each action reached and carried out
// by Tab, Space and Enter alone: a built-in role copied into a new one and saved, a new role made, a custom role edited, and a role's
// versions read. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree, against a fixture Conduit that
// refuses what the real routes refuse (`../adminRolesConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MANAGE_PEOPLE, rolesConduit } from "../adminRolesConduit.js";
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

async function withRoles(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await rolesConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE, "administer_system", "read_audit"] }],
    custom: [{ id: "role-north", name: "Northern desk", rights: ["create_case", "read_reports"], holders: 2, history: [{ name: "North desk", rights: ["create_case"], at: "2026-11-01T09:00:00Z" }] }],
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

async function openRoles(page: import("@playwright/test").Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/admin?section=roles`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Roles");
}

test.describe("Admin › Roles with scripts", () => {
  test("AR12: Copy a built-in role by keyboard: the link by Enter, the name typed, Save by Enter, said once", async ({ page }) => {
    await withRoles(async (base) => {
      await openRoles(page, base);
      await page.getByRole("link", { name: "Copy Analyst into a new role" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: New role");
      const name = page.getByRole("textbox", { name: "Role name" });
      await name.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Southern desk");
      await page.getByRole("button", { name: "Save" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Southern desk saved as v1." })).toHaveCount(1);
    });
  });

  test("AR12: New role by keyboard: the link by Enter, the name typed, a right ticked by Space, Save by Enter, said once", async ({ page }) => {
    await withRoles(async (base) => {
      await openRoles(page, base);
      await page.getByRole("link", { name: "New role", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("textbox", { name: "Role name" }).focus();
      await page.keyboard.type("Readers");
      const box = page.getByRole("checkbox", { name: "Read reports" });
      await box.focus();
      await page.keyboard.press("Space");
      await expect(box).toBeChecked();
      await page.getByRole("button", { name: "Save" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Readers saved as v1." })).toHaveCount(1);
    });
  });

  test("AR12: Edit a custom role by keyboard: the link by Enter, a right unticked by Space, Save by Enter, its next version said", async ({ page }) => {
    await withRoles(async (base) => {
      await openRoles(page, base);
      await page.getByRole("link", { name: "Edit Northern desk" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Edit Northern desk");
      const box = page.getByRole("checkbox", { name: "Read reports" });
      await box.focus();
      await page.keyboard.press("Space");
      await expect(box).not.toBeChecked();
      await page.getByRole("button", { name: "Save" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Northern desk saved as v3." })).toHaveCount(1);
    });
  });

  test("AR12: a role's versions by keyboard: the link by Enter, the table, and back by Enter", async ({ page }) => {
    await withRoles(async (base) => {
      await openRoles(page, base);
      await page.getByRole("link", { name: "Versions of Northern desk" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Versions of Northern desk");
      await expect(page.getByRole("table", { name: "Versions of Northern desk" }).getByRole("rowheader")).toHaveText(["v1", "v2"]);
      await page.getByRole("link", { name: "Back to Roles" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Roles");
    });
  });
});
