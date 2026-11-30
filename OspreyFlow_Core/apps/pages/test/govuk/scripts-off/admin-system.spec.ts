// Admin › System with scripts switched off (slice AD3n; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13; scenario SY9): the
// same walk as `../keyboard/admin-system.spec.ts`, in a browser with no script, so *Ask again* and the setting's form still do what they
// say. Added by the catch-up of 29 November 2026: SY9 named scripts off and no browser case showed it.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, systemConduit } from "../adminSystemConduit.js";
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

async function withSystem(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await systemConduit({ readers: [{ token, rights: [ADMINISTER_SYSTEM] }] });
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

test.describe("Admin › System with scripts switched off", () => {
  test("SY9: Ask again by Enter asks the components again, at the same address", async ({ page }) => {
    await withSystem(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=system`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: System");
      await page.getByRole("link", { name: "Ask again" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=system$`));
      await expect(page.getByRole("table", { name: "Engines" })).toHaveCount(1);
    });
  });

  test("SY9: the dataset owners chosen by arrow keys and saved by Enter, then said once", async ({ page }) => {
    await withSystem(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=system`);
      await page.getByRole("radio", { name: "People and teams" }).focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "People only" })).toBeChecked();
      await page.getByRole("button", { name: "Save" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Dataset owners may now be: people only." })).toHaveCount(1);
      await expect(page.getByRole("radio", { name: "People only" })).toBeChecked();
    });
  });
});
