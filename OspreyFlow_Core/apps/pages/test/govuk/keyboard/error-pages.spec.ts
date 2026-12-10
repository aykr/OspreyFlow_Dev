// N9 (R242 and R246), `CLAUDE.md` rule 13: the new links of the service's own states are reached and activated by keyboard alone, in Chromium,
// against the pages server started for the GOV.UK tree: "Go to Home" on the Page not found page, and "Back to sign in" on the help page that "I can't
// sign in" leads to when the deployment names no help page and has no mail. No `page.mouse`, no `.click()`. ("I can't sign in" itself is on the identity
// provider's page: `OspreyFlow_Build/tests/keycloak_theme/keyboard_sign_in.test.mjs` walks it.)
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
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

async function serve(run: (base: string) => Promise<void>): Promise<void> {
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    // No Conduit answers: the states under test read none of it.
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk", OSPREY_PAGES_CONDUIT_URL: "http://127.0.0.1:9", OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test" },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: bearer(), refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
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

/** Tab, up to a limit, until the focused element's words are these: reaching a link by keyboard, as a person does. */
async function tabTo(page: Page, words: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const now = await page.evaluate(() => (document.activeElement?.textContent ?? "").replace(/\s+/g, " ").trim());
    if (now === words) return;
  }
  throw new Error(`Tab never reached "${words}"`);
}

test.describe("the service's own states, by keyboard", () => {
  test("EP1: Go to Home on the Page not found page is reached by Tab and opens Home with Enter", async ({ page }) => {
    await serve(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/no-such-page`);
      await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
      await tabTo(page, "Go to Home");
      await expect(page.getByRole("link", { name: "Go to Home" })).toBeFocused();
      await page.keyboard.press("Enter");
      await page.waitForURL(`${base}/`);
    });
  });

  test("EP2: on the help page, Back to sign in is reached by Tab and starts the sign-in with Enter", async ({ page }) => {
    await serve(async (base) => {
      await page.goto(`${base}/sign-in-help`);
      await expect(page.getByRole("heading", { level: 1, name: "Help with signing in" })).toBeVisible();
      await tabTo(page, "Back to sign in");
      const started = page.waitForRequest((request) => new URL(request.url()).pathname === "/session/sign-in");
      await page.keyboard.press("Enter");
      await started;
    });
  });
});
