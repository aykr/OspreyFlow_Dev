// Admin › Grading scheme by keyboard alone, with scripts switched off (slice AD3u; `CLAUDE.md` rule 13; scenario GD6). The section is read-only,
// so the case is its stops: the skip link, the sign-out, the side navigation's links, the way back; the command is text, not a stop.
// No `page.mouse`, no `.click()`. The service is started for the `govuk` tree against a fixture Conduit (`../adminGradingConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, gradingConduit } from "../adminGradingConduit.js";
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

async function withGrading(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await gradingConduit({ readers: [{ token, rights: [ADMINISTER_SYSTEM] }] });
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

test.describe("Admin › Grading scheme with scripts switched off", () => {
  test("GD6: Tab reaches the skip link, the sign-out, the way back to Admin and the way home; the command adds no stop", async ({ page }) => {
    await withGrading(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=grading-scheme`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Grading scheme");
      await expect(page.getByRole("table", { name: "The grades of 5x5x5", exact: true })).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "a: Home", "a: Admin", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Admin", "a: Admin", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      // The Admin frame's way back by Enter, then the section's card on the index by Enter (the 6 December prototype).
      await page.getByRole("link", { name: "Admin", exact: true }).last().focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin$`));
      await page.getByRole("main").getByRole("link", { name: "Grading scheme", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=grading-scheme$`));
    });
  });
});
