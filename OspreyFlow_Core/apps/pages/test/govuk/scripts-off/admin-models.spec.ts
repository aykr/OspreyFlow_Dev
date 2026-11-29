// Admin › Models with scripts switched off (slice AD3o; ADR-152 decision 6 and invariant I4; `CLAUDE.md` rule 13; scenario MO8): the
// same walk as `../keyboard/admin-models.spec.ts`, in a browser with no script, so the stops come in the same order and each link still
// does what it says. Added by the catch-up of 29 November 2026: MO8 named scripts off and no browser case showed it.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MANAGE_MODELS, modelsConduit } from "../adminModelsConduit.js";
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

async function withModels(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await modelsConduit({ readers: [{ token, rights: [MANAGE_MODELS] }] });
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

test.describe("Admin › Models with scripts switched off", () => {
  test("MO8: Tab reaches the skip link, the sign-out, the side navigation's link and the way back, and the tables add no stop", async ({ page }) => {
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Models");
      await expect(page.getByRole("table", { name: "Engines", exact: true })).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "button: Sign out", "a: Models", "a: Back to Home"]);
      await page.getByRole("link", { name: "Models", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=models$`));
    });
  });
});
