// Admin › Models by keyboard alone, with scripts on (slice AD3o; `CLAUDE.md` rule 13; scenario MO8 and, for AD3p1, MO19). The section's
// own page is its stops: the skip link, the sign-out, the side navigation's link, each engine's link, the way back. An engine's page sets a
// key by its one field and Enter, and a key is removed after its own question, each by keyboard (MO19). No `page.mouse`, no `.click()`. The
// service is started in the case for the `govuk` tree against a fixture Conduit that never keeps a key (`../adminModelsConduit.ts`); the
// key typed is synthetic and plainly fake.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MANAGE_MODELS, modelsConduit } from "../adminModelsConduit.js";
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

test.describe("Admin › Models with scripts", () => {
  test("MO8: Tab reaches the skip link, the sign-out, the way back to Admin and the way home, then each engine's link (AD3p1), and the tables add no other stop", async ({ page }) => {
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Models");
      await expect(page.getByRole("table", { name: "Subscriptions", exact: true })).toHaveCount(1);
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "a: Home", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Admin", "a: Admin", "a: local-extractor-synthetic", "a: local-asker-synthetic", "a: local-larger-synthetic", "a: local-transcriber-synthetic", "a: local-embedder-synthetic", "summary: How a model is installed or removed", "a: Provider Alpha (pr-alpha)", "a: Provider Beta (pr-beta)", "a: Provider Gamma (pr-gamma)", "a: Bedrock London (pr-bedrock)", "a: Add a subscription", "a: Choose the default for Ask", "a: Change each job's default engine", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      // The Admin frame's way back by Enter, then the section's card on the index by Enter (the 6 December prototype).
      await page.getByRole("link", { name: "Admin", exact: true }).last().focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin$`));
      await page.getByRole("main").getByRole("link", { name: "Models", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=models$`));
    });
  });

  test("MO19: by keyboard alone a key is set on an engine's page, and a key removed after its own question", async ({ page }) => {
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await page.getByRole("link", { name: "Provider Beta (pr-beta)", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=models&engine=pr-beta$`));
      expect(await tabOrder(page)).toEqual(["a: Skip to main content", "a: Home", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Admin", "a: Models", "input: ", "button: Set the key", "button: Test the connection to Provider Beta", "a: Edit Provider Beta", "a: Set limits for Provider Beta", "a: Remove Provider Beta", "a: Back to Models", "a: Back to Home", ...FOOTER_TAB_STOPS]);
      await page.locator("#key").focus();
      await page.keyboard.type("sk-test-0000-synthetic");
      // The button itself, by Tab and Enter: Enter in the field alone would submit a one-field form with no button at all.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Set the key", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Key set.");
      await expect(page.locator("#key")).toHaveValue("");
      await page.goto(`${base}/admin?section=models&engine=pr-alpha`);
      await page.getByRole("link", { name: "Remove the key for Provider Alpha", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "Remove the key for Provider Alpha?", exact: true })).toHaveCount(1);
      await page.getByRole("button", { name: "Yes, remove the key", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Key removed.");
      await expect(page.getByText("No key", { exact: true })).toHaveCount(1);
    });
  });

  test("MO31: by keyboard alone a new engine is checked and added, and an engine edited", async ({ page }) => {
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await page.getByRole("link", { name: "Add a subscription", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("link", { name: "Provider Epsilon", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=models&new=1&provider=pr_epsilon$`));
      await page.locator("#role_extraction").focus();
      await page.keyboard.type("epsilon-model-synthetic");
      await page.locator("#key").focus();
      await page.keyboard.type("sk-test-0000-synthetic");
      await page.getByRole("button", { name: "Check", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "The check passed", exact: true })).toHaveCount(1);
      await page.getByRole("button", { name: "Add the engine", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Provider Epsilon is added");
      await page.goto(`${base}/admin?section=models&engine=pr-beta`);
      await page.getByRole("link", { name: "Edit Provider Beta", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.locator("#label").focus();
      await page.keyboard.press("End");
      await page.keyboard.type(" Two");
      await page.getByRole("button", { name: "Save the engine", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Provider Beta Two is saved.");
    });
  });

  test("MO42: by keyboard alone the defaults are saved, limits set, an engine tested and an engine removed", async ({ page }) => {
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await page.getByRole("link", { name: "Change each job's default engine", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("radio", { name: "Provider Beta" }).first().focus();
      await page.keyboard.press("Space");
      await page.getByRole("button", { name: "Save the defaults", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Each job's default engine is saved.");
      await page.goto(`${base}/admin?section=models&engine=pr-alpha`);
      await page.getByRole("link", { name: "Set limits for Provider Alpha", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.locator("#requests_per_minute").focus();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("90");
      await page.getByRole("button", { name: "Save the limits", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Provider Alpha: its limits are saved");
      await page.getByRole("button", { name: "Test the connection to Provider Alpha", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toContainText("Connected: the engine answered.");
      await page.getByRole("link", { name: "Remove Provider Alpha", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Yes, remove the engine", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alert")).toContainText("Provider Alpha is removed.");
    });
  });
  test("MO54: by keyboard alone the default for Ask is chosen and confirmed (ADR-135 Amendment 18; rule 13)", async ({ page }) => {
    // Review2's S3 of 5c: each control reached by Tab, as a person reaches it, never by `.focus()`; the radio moved by an arrow key.
    const tabTo = async (role: "link" | "button" | "radio", name: string): Promise<void> => {
      const target = page.getByRole(role, { name, exact: true });
      for (let stops = 0; stops < 80; stops += 1) {
        await page.keyboard.press("Tab");
        if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
      }
      throw new Error(`Tab never reached the ${role} "${name}"`);
    };
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await tabTo("link", "Choose the default for Ask");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Choose the default for Ask");
      // Tab lands on the chosen radio, the model Ask runs on now; the arrow key moves the choice to the next.
      await tabTo("radio", "local-asker-synthetic");
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "local-larger-synthetic", exact: true })).toBeChecked();
      await tabTo("button", "Continue");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Make local-larger-synthetic the default for Ask?");
      await tabTo("button", "Make it the default");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Models");
      await expect(page.getByRole("main")).toContainText("local-larger-synthetic is now the default for Ask.");
    });
  });

  test("MO54: by keyboard alone, from a model's own page, Make this the default for Ask leads to the confirm step and the default is made (landing M's S4; rule 13)", async ({ page }) => {
    // The second way into the action: the model's name on the section page, then its own page's link, each reached by Tab, never by `.focus()`.
    const tabTo = async (role: "link" | "button", name: string): Promise<void> => {
      const target = page.getByRole(role, { name, exact: true });
      for (let stops = 0; stops < 80; stops += 1) {
        await page.keyboard.press("Tab");
        if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
      }
      throw new Error(`Tab never reached the ${role} "${name}"`);
    };
    await withModels(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=models`);
      await tabTo("link", "local-larger-synthetic");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("local-larger-synthetic");
      await tabTo("button", "Make this the default for Ask");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Make local-larger-synthetic the default for Ask?");
      await tabTo("button", "Make it the default");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Models");
      await expect(page.getByRole("main")).toContainText("local-larger-synthetic is now the default for Ask.");
    });
  });
});
