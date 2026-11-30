// Admin › Themes by keyboard alone, with scripts on (slice AD4b; `CLAUDE.md` rule 13; scenario TH39). The section's actions are the
// Themes form (two text fields, the phase's radios, the banner's words and *Save*), the logo's upload (a file field and *Upload*) and
// *Remove the logo* (a link, then *Yes, remove it*). No `page.mouse`, no `.click()`: each control is reached by Tab or focused, and each
// action is completed by Enter or Space. The service is started for the `govuk` tree against a fixture Conduit that refuses what the
// real routes refuse (`../adminThemesConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, LOGOS, logoFile, themesConduit } from "../adminThemesConduit.js";
import type { ThemesConduit } from "../adminThemesConduit.js";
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

async function withThemes(run: (base: string, conduit: ThemesConduit) => Promise<void>, withLogo = false): Promise<void> {
  const token = bearer();
  const conduit = await themesConduit({
    readers: [{ token, rights: [ADMINISTER_SYSTEM] }],
    ...(withLogo ? { logo: { data: logoFile("deliveries-unit.png"), type: "image/png" } } : {}),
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
    await run(`http://127.0.0.1:${running.port}`, conduit);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

test.describe("Admin › Themes with scripts", () => {
  test("TH39: the form reached in order by Tab, the phase chosen by arrow keys, and saved by Enter", async ({ page }) => {
    await withThemes(async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=themes`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin: Themes");
      await page.getByLabel("Organisation").focus();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("Deliveries unit");
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Service name")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("radio", { name: "Beta" })).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("radio", { name: "Live" })).toBeChecked();
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Banner words")).toBeFocused();
      // The wider list (slice AD4e, TH63): 8 pairs of link fields for the header, then for the footer, each reached in order; the
      // first header pair typed by keyboard and saved.
      for (const [list, which] of [["header", "Header"], ["footer", "Footer"]] as const) {
        for (let n = 1; n <= 8; n += 1) {
          await page.keyboard.press("Tab");
          await expect(page.getByLabel(`${which} link ${n}: link text`), `${list} ${n}`).toBeFocused();
          if (list === "header" && n === 1) await page.keyboard.type("Help");
          await page.keyboard.press("Tab");
          await expect(page.getByLabel(`${which} link ${n}: address`), `${list} ${n}`).toBeFocused();
          if (list === "header" && n === 1) await page.keyboard.type("/help");
        }
      }
      for (const label of ["Footer statement", "Sign-in sentence", "Accessibility statement", "Privacy notice", "Cookies"]) {
        await page.keyboard.press("Tab");
        await expect(page.getByLabel(label, { exact: true })).toBeFocused();
      }
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Save" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Themes saved." })).toHaveCount(1);
      await expect(page.getByRole("radio", { name: "Live" })).toBeChecked();
      expect(conduit.state.appearance.organisation).toBe("Deliveries unit");
      expect(conduit.state.appearance.header_links).toEqual([{ text: "Help", href: "/help" }]);
    });
  });

  test("TH39: a logo chosen and uploaded by keyboard, then said", async ({ page }) => {
    await withThemes(async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=themes`);
      const field = page.getByLabel("Upload a logo");
      await field.focus();
      await expect(field).toBeFocused();
      // A file is chosen in the operating system's own dialog, which a test cannot drive by keyboard: it is set on the field, the
      // field focused again as a person returning from the dialog finds it, and the rest is by keyboard.
      await field.setInputFiles(`${LOGOS}deliveries-unit.png`);
      await field.focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("status").filter({ hasText: "The logo is in place." })).toHaveCount(1);
      expect(conduit.state.logo?.type).toBe("image/png");
    });
  });

  test("TH39: the logo removed by keyboard, after the question", async ({ page }) => {
    await withThemes(async (base, conduit) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=themes`);
      await page.getByRole("link", { name: "Remove the logo" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Remove the logo? The header shows the names only.")).toHaveCount(1);
      expect(conduit.state.logo).toBeDefined();
      await page.getByRole("button", { name: "Yes, remove it" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "The logo is removed." })).toHaveCount(1);
      expect(conduit.state.logo).toBeUndefined();
    }, true);
  });
});
