// Admin › Operations by keyboard alone, with scripts on (slice AD3l; `CLAUDE.md` rule 13; scenario OP12). The section's only actions are
// the window's GET form (radios and *Show*) and each schedule's runs link, so the cases are: the window chosen by arrow keys and Enter
// reaches the address with `days`, and Enter on a schedule's runs link reaches its runs. No `page.mouse`, no `.click()`. The service is
// started in the case for the `govuk` tree against a fixture Conduit that refuses what the real routes refuse (`../adminOperationsConduit.ts`).
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { ADMINISTER_SYSTEM, OPERATE_SCHEDULES, operationsConduit } from "../adminOperationsConduit.js";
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

async function withOperations(run: (base: string) => Promise<void>, rights: string[] = [OPERATE_SCHEDULES]): Promise<void> {
  const token = bearer();
  const conduit = await operationsConduit({ readers: [{ token, rights }] });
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

test.describe("Admin › Operations with scripts", () => {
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

  test("OP23: Pause by Enter posts the form and the section says so once", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("button", { name: "Pause Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations$`));
      await expect(page.getByRole("status").filter({ hasText: "Harbour nightly is paused." })).toHaveCount(1);
    });
  });

  // Resume and Run now (catch-up, 29 November 2026: rule 13 asks a case for each action, and these two had none).
  test("OP23: Resume by Enter posts the form after a pause, and the section says so once", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("button", { name: "Pause Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Harbour nightly is paused." })).toHaveCount(1);
      await page.getByRole("button", { name: "Resume Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations$`));
      await expect(page.getByRole("status").filter({ hasText: "Harbour nightly runs on its schedule again." })).toHaveCount(1);
      await expect(page.getByRole("button", { name: "Pause Harbour nightly" })).toHaveCount(1);
    });
  });

  test("OP23: Run now by Enter posts the form and the section says so once", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("button", { name: "Run now: Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations$`));
      await expect(page.getByRole("status").filter({ hasText: "Harbour nightly was run now." })).toHaveCount(1);
    });
  });

  test("OP23: the change form by keyboard: the link, the fields, Save", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("link", { name: "Change schedule of Harbour nightly" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations&schedule=pl-harbour&change=1$`));
      await page.getByRole("textbox", { name: /Schedule, as five fields/ }).focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("0 7 * * 1-5");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${escaped(base)}/admin\\?section=operations$`));
      await expect(page.getByRole("status").filter({ hasText: "Harbour nightly now runs 0 7 * * 1-5 (Europe/London)." })).toHaveCount(1);
    });
  });

  test("OP23: the promotion alert's days and a quota, typed and saved by keyboard", async ({ page }) => {
    await withOperations(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin?section=operations`);
      await page.getByRole("spinbutton", { name: "Alert the reviewers and administrators after N days" }).focus();
      await page.keyboard.type("6");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "Reviewers and administrators are now alerted after 6 days." })).toHaveCount(1);
      await page.getByRole("spinbutton", { name: "Runs a day for Dataset harbour-extract" }).focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("30");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status").filter({ hasText: "harbour-extract may now start 30 runs a day." })).toHaveCount(1);
    }, [OPERATE_SCHEDULES, ADMINISTER_SYSTEM]);
  });
});
