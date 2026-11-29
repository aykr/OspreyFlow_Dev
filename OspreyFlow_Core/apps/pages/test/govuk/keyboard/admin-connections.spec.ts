// Admin › Connections by keyboard alone, with scripts on (slice AD3k1; `CLAUDE.md` rule 13; scenario CX9): each *Test connection* button
// reached by Tab and pressed by Enter, its result said on its row. No `page.mouse`, no `.click()`. The service is started in the case for
// the `govuk` tree, against a fixture Conduit that refuses what the real routes refuse (`../adminConnectionsConduit.ts`). Every secret
// here is only a made-up name.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, connectionsConduit } from "../adminConnectionsConduit.js";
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

async function withConnections(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await connectionsConduit({
    readers: [{ token, rights: [ADMINISTER_SYSTEM] }],
    connections: [
      { id: "conn-files", kind: "files", name: "Files", created_by: "system" },
      { id: "conn-sql", kind: "sql", name: "Supplier database", datasets: ["ds-suppliers"], settings: { kind: "sql", host: "db.example.org", port: 5432, database: "suppliers", user: "reader", secret: "READER_PASSWORD", tls: "verify-full", schemas: ["public"] }, test: { ok: true, words: "Signed in over TLS; the login is read-only." } },
      { id: "conn-api", kind: "api", name: "Deliveries API", datasets: ["ds-suppliers"], settings: { kind: "api", base_url: "https://api.example.org/v2", auth: "none", pagination: "none" }, test: { ok: false, words: "The host api.example.org is not on the egress allow-list: ask your operator to add it." } },
    ],
    datasets: [{ id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit" }],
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

async function openConnections(page: import("@playwright/test").Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/admin?section=connections`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Connections");
}

test.describe("Admin › Connections with scripts", () => {
  test("CX9: Test connection by keyboard: the first test button by Enter, Connected said on its row", async ({ page }) => {
    await withConnections(async (base) => {
      await openConnections(page, base);
      await page.getByRole("button", { name: "Test connection: Supplier database" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Connected Signed in over TLS; the login is read-only." })).toHaveCount(1);
    });
  });

  test("CX9: Test connection by keyboard: the next test button reached by Tab and pressed by Enter, Not connected said on its row", async ({ page }) => {
    await withConnections(async (base) => {
      await openConnections(page, base);
      await page.getByRole("button", { name: "Test connection: Supplier database" }).focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Test connection: Deliveries API" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Not connected The host api.example.org is not on the egress allow-list" })).toHaveCount(1);
    });
  });
});
