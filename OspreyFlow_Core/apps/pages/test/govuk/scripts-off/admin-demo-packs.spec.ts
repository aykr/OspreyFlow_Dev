// Admin › Demo packs by keyboard alone, with scripts switched off (slice AD3w; `CLAUDE.md` rule 13; scenario DP6). The section is read-only, so
// the case is its stops: the skip link, the sign-out, the way back to Admin, each pack's links, the way back; a command is text, not
// a stop. No `page.mouse`, no `.click()`. The service is started for the `govuk` tree against invented packs (`../adminDemoPacksConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, demoPacksConduit } from "../adminDemoPacksConduit.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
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

async function withPacks(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await demoPacksConduit({ readers: [{ token, rights: [ADMINISTER_SYSTEM] }] });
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

test.describe("Admin › Demo packs with scripts switched off", () => {
  test("DP6: Tab reaches the skip link, the sign-out, the way back to Admin, each pack's links and the way back", async ({ page }) => {
    await withPacks(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=demo-packs`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo packs");
      expect(await tabOrder(page)).toEqual([
        "a: Skip to main content",
        "a: Home",
        "a: Admin",
        "a: Search", "input: ", "button: Search",
        "a: Your account",
        "button: Sign out", "a: Admin", "a: Admin",
        "a: Loaded, in “Supplier orders demo”.",
        "a: Download Depot's file (opens in a new tab), 12 MB, then give its path in the command",
        "a: Back to Home",
        ...FOOTER_TAB_STOPS,
      ]);
      // The Admin frame's way back by Enter, then the section's card on the index by Enter (the 6 December prototype).
      await page.getByRole("link", { name: "Admin", exact: true }).last().focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin$`));
      await page.getByRole("main").getByRole("link", { name: "Demo packs", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=demo-packs$`));
    });
  });
});
