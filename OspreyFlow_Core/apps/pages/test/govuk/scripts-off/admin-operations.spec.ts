// Admin › Operations with scripts switched off (slice AD3l; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13; scenario OP12):
// the same walk as `../keyboard/admin-operations.spec.ts`, in a browser with no script, so the window's GET form and each schedule's runs
// link still do what they say. Added by the catch-up of 29 November 2026: OP12 named scripts off and no browser case showed it.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { OPERATE_SCHEDULES, operationsConduit } from "../adminOperationsConduit.js";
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

async function withOperations(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await operationsConduit({ readers: [{ token, rights: [OPERATE_SCHEDULES] }] });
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

test.describe("Admin › Operations with scripts switched off", () => {
  test("OP12: the window is chosen by keyboard and Show sends it in the address", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Operations");
      await page.getByRole("radio", { name: "the last 7 days" }).focus();
      await expect(page.getByRole("radio", { name: "the last 7 days" })).toBeChecked();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "the last 30 days" })).toBeChecked();
      await page.getByRole("button", { name: "Show" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations&days=30$`));
      await expect(page.getByRole("radio", { name: "the last 30 days" })).toBeChecked();
    });
  });

  test("OP12: Enter on a schedule's runs link reaches its runs, and the way back returns", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("link", { name: "Runs of Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations&schedule=pl-harbour$`));
      await expect(page.getByRole("table", { name: "Runs of Harbour nightly" })).toHaveCount(1);
      await page.getByRole("link", { name: "Back to Operations" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations$`));
    });
  });
});
