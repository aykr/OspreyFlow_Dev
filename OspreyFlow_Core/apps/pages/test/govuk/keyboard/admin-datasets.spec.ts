// Admin › Datasets by keyboard alone, with scripts on (slice AD3h; `CLAUDE.md` rule 13; scenario DS11): each action reached and carried
// out by Tab, the arrow keys and Enter alone: a dataset's page opened from the table, its egress saved, its promotion policy saved, and its owners changed (slice AD3i). No
// `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree, against a fixture Conduit that refuses what the
// real routes refuse (`../adminDatasetsConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, datasetsConduit } from "../adminDatasetsConduit.js";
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

async function withDatasets(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await datasetsConduit({
    readers: [{ token, rights: [ADMINISTER_SYSTEM], unit: "North unit" }],
    datasets: [
      { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit", egress: "none", kind: "source", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }] },
      { id: "ds-orders", name: "Orders", owning_unit: "North unit", egress: "any", kind: "drawn" },
    ],
    // Who the directory says is a person (slice AD3i).
    directory: [{ id: "acct-ash", name: "Ash Example", approves: true }, { id: "acct-bo", name: "Bo Sample" }],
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

async function openSuppliers(page: import("@playwright/test").Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/admin?section=datasets`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Datasets");
  await page.getByRole("link", { name: "Suppliers", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Suppliers");
}

test.describe("Admin › Datasets with scripts", () => {
  test("DS11: Save egress by keyboard: the dataset by Enter from the table, contracted by the arrow keys, Save egress by Enter, said once", async ({ page }) => {
    await withDatasets(async (base) => {
      await openSuppliers(page, base);
      const group = page.getByRole("group", { name: "Egress for Suppliers" });
      await group.getByRole("radio", { name: "none — never sent to a hosted engine" }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(group.getByRole("radio", { name: "contracted — only to a provider under a privacy contract" })).toBeChecked();
      await page.getByRole("button", { name: "Save egress" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Suppliers: egress is now contracted." })).toHaveCount(1);
    });
  });

  test("DS11: Save the promotion policy by keyboard: Second person reviews by the arrow keys, Save promotion policy by Enter, said once", async ({ page }) => {
    await withDatasets(async (base) => {
      await openSuppliers(page, base);
      const group = page.getByRole("group", { name: "Promotion policy for Suppliers" });
      await group.getByRole("radio", { name: "Author promotes" }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(group.getByRole("radio", { name: "Second person reviews" })).toBeChecked();
      await page.getByRole("button", { name: "Save promotion policy" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Suppliers: Second person reviews." })).toHaveCount(1);
    });
  });

  // Who answers for a dataset (slice AD3i, DS21; rule 13).
  test("DS21: Change owner by keyboard: the link by Enter, an account typed, Save owners by Enter, the new Authors said once", async ({ page }) => {
    await withDatasets(async (base) => {
      await openSuppliers(page, base);
      await page.getByRole("link", { name: "Change owner of Suppliers" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Change owner of Suppliers");
      await page.getByRole("textbox", { name: "New owners of Suppliers: people's account ids, separated by commas" }).focus();
      await page.keyboard.press("End");
      await page.keyboard.type(", acct-bo");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Save owners" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Suppliers's Authors are now Ash Example, Bo Sample." })).toHaveCount(1);
    });
  });
});
