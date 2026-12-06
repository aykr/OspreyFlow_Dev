// The owner's R121 (6 December 2026, decision 6), by keyboard: a Reports viewer's case opens on its reports. From Home's recent cases, and
// from Your cases, Enter on a case's name opens its reports, not its graph (which asks investigate, R103). The page tests are
// `test/batch8/reports-viewer-case.test.ts`, RV1 to RV4.
//
// The world is recorded (rule 15): the case list (`case-page`'s), Figures' own reads (`reports-figures`'s case-wing and case-quiet,
// readdressed to its two cases), Home's for the rest; the reader holds the Reports viewer role's rights and no more
// (`packages/schemas/rights.py`, `REPORTS_VIEWER`).
import { expect, test } from "@playwright/test";

import { generateSecret } from "../../support/secret.js";
import { recordedConduit, recording } from "../../kit/page.js";
import type { Answer, Recording } from "../../kit/page.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

const RIGHTS = ["read_cases", "read_alert_queue", "read_reports", "read_report_feed", "read_data_feeds"];

function world(): Recording {
  const rights: Answer = { request: "GET /v1/me/rights", status: 200, body: { rights: RIGHTS } };
  const figures = JSON.parse(JSON.stringify(recording("reports-figures").answers).split("case-wing").join("c-quay").split("case-quiet").join("c-ferry")) as Answer[];
  const list = recording("case-page").answers.filter((a) => a.request === "GET /v1/investigations");
  return { about: "A Reports viewer's Home, case list and a case's figures (R121).", answers: [rights, ...list, ...figures, ...recording("home").answers] };
}

async function withViewer(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  const conduit = await recordedConduit(world(), token);
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk", OSPREY_PAGES_CONDUIT_URL: conduit.url, OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test" },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
    // A read the world has no answer for fails the walk (rule 15).
    expect(conduit.unrecorded).toEqual([]);
  } finally {
    await running.stop();
    await conduit.close();
  }
}

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test.describe("a Reports viewer's case opens on its reports, by keyboard (R121)", () => {
  test("RK1: Enter on a case in Home's recent cases, and on its name in Your cases, opens its reports", async ({ page }) => {
    await withViewer(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/`);
      await page.locator("main th[scope='row']").getByRole("link", { name: "Quay lights" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/reports\?case=c-quay$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.goto(`${base}/cases`);
      await page.locator("main tbody th").getByRole("link", { name: "Ferry routes" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/reports\?case=c-ferry$/);
    });
  });
});
