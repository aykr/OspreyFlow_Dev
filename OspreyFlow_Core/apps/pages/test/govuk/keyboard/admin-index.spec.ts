// The GOV.UK tree's Admin index and its side navigation by keyboard alone, with scripts on (slice AD3c; `CLAUDE.md` rule 13; ADR-145
// decision 13; scenario AX13 and AX14). The index adds no action beyond links, so the cases that prove it are the tab order (the skip link,
// the sign-out, each side-navigation link in order, the way back) and that Enter on a side-navigation link reaches its section, marked as
// the current page there. No `page.mouse`, no `.click()`. The service is started in the case for the `govuk` tree, against a fixture
// Conduit that refuses what the real routes refuse (`../adminPeopleConduit.ts`) and knows the signed-in person.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MANAGE_PEOPLE, account, adminConduit } from "../adminPeopleConduit.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { generateSecret } from "../../support/secret.js";
import { FOOTER_TAB_STOPS } from "../../support/footerStops.js";
import { bearer } from "../../support/studioWorld.js";

/** The index's stops for a holder of the rights to manage people and to administer the system: the coming sections are words, no stop. */
// Roles (slice AD3f1), then Datasets and Connections (Data, slices AD3h and AD3k1), then System (Running, slice AD3n), the Grading scheme
// (Policies, slice AD3u) and Demo packs (slice AD3w), as React orders the groups. Themes (slice AD4b) follows System in Running: the GOV.UK
// tree's own section, offered on the right to administer the system.
// The GOV.UK frame's place, account link and footer (FRM1) around the index's own.
const INDEX_TAB_ORDER = ["a: Skip to main content", "a: Home", "a: Admin", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Organisation and units", "a: People", "a: Roles and rights", "a: Grading scheme", "a: Datasets", "a: Cases", "a: Connections", "a: Demo packs", "a: Menu", "a: Themes", "a: System", "a: Back to Home", ...FOOTER_TAB_STOPS];

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function withAdmin(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await adminConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE, "administer_system"] }],
    people: [account({ id: "k-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"] })],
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
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

test.describe("the Admin index with scripts", () => {
  test("AX14: Tab reaches the skip link, the sign-out, each card's link in the four groups' order and the way back; a coming section is no stop", async ({ page }) => {
    await withAdmin(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin");
      // The 6 December prototype's index: the groups' cards, and no section list.
      await expect(page.getByRole("navigation", { name: "Admin sections" })).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText(["People and access", "Data", "What people see", "Running the service"]);
      expect(await tabOrder(page)).toEqual(INDEX_TAB_ORDER);
    });
  });

  test("AX14: Enter on a card's link reaches its section, drawn in the Admin frame, and Enter on its way back returns to the index", async ({ page }) => {
    await withAdmin(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/admin`);
      await page.getByRole("main").getByRole("link", { name: "People", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/admin\\?section=people$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("People");
      await expect(page.getByText("People and access", { exact: true })).toHaveCount(1);
      await page.getByRole("main").getByRole("link", { name: "Admin", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`^${base}/admin$`));
    });
  });
});
