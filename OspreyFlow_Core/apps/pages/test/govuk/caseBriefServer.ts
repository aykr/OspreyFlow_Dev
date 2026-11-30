/**
 * The pages server started for the GOV.UK tree for the brief page's keyboard and scripts-off specs (slice GR1g1; scenario CS98 and CS99).
 * Its Conduit is `caseBriefConduit.ts`, which refuses what the brief's routes refuse and keeps each write, so a form sent by keyboard is
 * drawn back on the page. The signed-in person is the world's Author of the case holding `share_case`.
 */
import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { briefConduit } from "./caseBriefConduit.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

export const BRIEF_PATH = "/cases?case=c-pier&brief=1";

export async function withBrief(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await briefConduit({ readers: [{ token, key: "author" }] });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk", OSPREY_PAGES_CONDUIT_URL: conduit.url, OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test" },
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

/** Tab, from wherever the focus is, until the target holds it: by the keyboard alone. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

/** Every form of the brief's page, by Tab, typing, Enter and nothing else, each ending at its banner (rule 13). */
export async function walkBrief(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${BRIEF_PATH}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change the brief");
  // The priority.
  await tabTo(page, page.locator("#brief-priority"));
  await page.keyboard.type("Who moves goods through the pier at night?");
  await tabTo(page, page.getByRole("button", { name: "Save the priority" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The priority information requirement is saved.")).toBeVisible();
  // A requirement added.
  await tabTo(page, page.locator("#brief-add"));
  await page.keyboard.type("Which crane works the night shift?");
  await tabTo(page, page.getByRole("button", { name: "Add the requirement" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The requirement is added.")).toBeVisible();
  await expect(page.getByText("Which crane works the night shift?")).toBeVisible();
  // The first one changed on its own page.
  await tabTo(page, page.getByRole("link", { name: "Change requirement 1" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change a requirement");
  await tabTo(page, page.locator("#brief-change"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Which vessels berth between midnight and four?");
  await tabTo(page, page.getByRole("button", { name: "Save the change" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The requirement is changed.")).toBeVisible();
  // Marked answered by its button.
  await tabTo(page, page.getByRole("button", { name: /^Mark as answered/ }).first());
  await page.keyboard.press("Enter");
  await expect(page.getByText("The requirement is marked as answered.")).toBeVisible();
  // Remove: asked first; Cancel goes back and sends nothing; then the button removes it.
  await tabTo(page, page.getByRole("link", { name: "Remove requirement 2" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Remove this requirement?");
  await tabTo(page, page.getByRole("link", { name: "Cancel" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change the brief");
  await expect(page.getByText("Who signs the night manifest?")).toBeVisible();
  await tabTo(page, page.getByRole("link", { name: "Remove requirement 2" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("button", { name: "Remove the requirement" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The requirement is removed.")).toBeVisible();
  await expect(page.getByText("Who signs the night manifest?")).toHaveCount(0);
  // Attach (slice GR1g2): the kind by Space and Continue, then the trend by Space and Attach it; then Take off.
  await tabTo(page, page.getByRole("link", { name: "Attach to requirement 1" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Attach to a requirement");
  await tabTo(page, page.locator("#attach-kind-1"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Continue" }));
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Night arrivals")).toBeVisible();
  await tabTo(page, page.locator("#attach-thing-1"));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Attach it" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The attachment is added.")).toBeVisible();
  await expect(page.getByText("A saved trend: Night arrivals")).toBeVisible();
  await tabTo(page, page.getByRole("button", { name: /^Take off\s*: Night arrivals$/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The attachment is taken off.")).toBeVisible();
  await expect(page.getByText("A saved trend: Night arrivals")).toHaveCount(0);
  // A refusal: the summary's link takes the keyboard to the field.
  await tabTo(page, page.getByRole("button", { name: "Add the requirement" }));
  await page.keyboard.press("Enter");
  const link = page.getByRole("link", { name: "A requirement cannot be empty." });
  await tabTo(page, link);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#brief-add$/);
}
