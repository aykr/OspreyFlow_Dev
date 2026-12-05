// Figures for a gate holder, by keyboard (the G4-RA review's M2; rule 13): a newest alert, and then the way to every alert in the queue,
// each followed by Enter to its own page. The no-gate reader's view (words, no queue link: hold review S3) is `alert-monitoring.spec.ts`
// AK5's.
//
// The world is recorded (rule 15: a recording grants only what the real Conduit grants, `test_recordings_match_conduit.py`): Figures'
// own reads (`reports-figures`), its reader given the Rules and alerts gate; the alert page's reads (`b9-alert`'s, readdressed to the
// newest alert of this case); Home's for the sign-in.
import { expect, test } from "@playwright/test";

import { generateSecret } from "../../support/secret.js";
import { recordedConduit, recording } from "../../kit/page.js";
import type { Recording } from "../../kit/page.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

const CASE = "case-wing";
const NEWEST = "a-5";
/** A gate holder: the queue's read and triage (the Rules and alerts gate), with Figures' own rights. */
const RIGHTS = ["read_alert_queue", "triage_alerts", "investigate", "read_reports", "read_data_feeds", "read_report_feed"];

function world(): Recording {
  const answers = recording("reports-figures").answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: RIGHTS } } : a));
  // The alert page's reads, as b9-alert records them, readdressed to this case's newest alert.
  const readdressed = JSON.parse(JSON.stringify(recording("b9-alert").answers).split("alert-b9-s1").join(NEWEST).split("case-b9").join(CASE)) as Recording["answers"];
  for (const answer of [...readdressed, ...recording("home").answers]) if (!answers.some((a) => a.request === answer.request)) answers.push(answer);
  return { about: "Figures for a gate holder, then the newest alert's page and the queue (the G4-RA review's M2).", answers };
}

async function withFigures(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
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

test.describe("Figures for a gate holder, by keyboard (rule 13)", () => {
  test("FG1: Enter on a newest alert opens that alert's own page", async ({ page }) => {
    await withFigures(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "Structuring: Synthetic alert number 5" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/alerts\\?alert=${NEWEST}$`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  });

  test("FG2: Enter on See every alert in the queue opens this case's queue", async ({ page }) => {
    await withFigures(assets, async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "See every alert in the queue" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/alert-queue\\?case=${CASE}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alerts");
    });
  });
});
