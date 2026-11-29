// Admin › Audit by keyboard alone, with scripts switched off (slice AD3v; `CLAUDE.md` rule 13; scenario AU12): the filters' GET form is filled and
// sent by its button, and Older and Newer are followed by Enter. No `page.mouse`, no `.click()`. The service is started for the `govuk` tree
// against a fixture Conduit of synthetic entries (`../adminAuditConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { READ_AUDIT, auditConduit } from "../adminAuditConduit.js";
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

async function withAudit(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await auditConduit({ readers: [{ token, rights: [READ_AUDIT] }] });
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

test.describe("Admin › Audit with scripts switched off", () => {
  test("AU12: the filters are sent by keyboard, and Older and Newer are followed by Enter", async ({ page }) => {
    await withAudit(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=audit`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Audit");
      await expect(page.getByRole("status")).toContainText("Entries 1–50 of 120, newest first.");
      await page.getByRole("link", { name: "Older entries", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("Entries 51–100 of 120, newest first.");
      await page.getByRole("link", { name: "Newer entries", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("Entries 1–50 of 120, newest first.");
      await page.locator("#kind").focus();
      await page.keyboard.press("ArrowDown");
      await page.getByRole("button", { name: "Show entries", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/kind=assertions/);
      await expect(page.getByRole("status")).toContainText("of 40, newest first.");
    });
  });
});
