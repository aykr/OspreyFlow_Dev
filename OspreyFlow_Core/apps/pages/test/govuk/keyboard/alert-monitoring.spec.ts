// The GOV.UK tree's alert monitoring page by keyboard alone, with scripts on (slice GR3a; `CLAUDE.md` rule 13; ADR-152 decision 6 and I4;
// scenario AM8). The page adds no action beyond links, so the case that proves it is the tab order through the whole page: every stop a
// native one, in the page's own order, the skip link first, and that Enter on a period's link opens that period. No `page.mouse`, no
// `.click()`. The Conduit is the golden Conduit (`test/support/goldenConduit.ts`, slice GR3b2): the report route's own answers for its
// `keyboard` world, written by the route in process, and anything else answered as the Conduit does. Slice GR3c adds the person's
// rights (the download link and the Reports places) and the feed (the download), each the route's own golden, and AK3: Enter on the
// download link downloads the route's CSV (rule 13). The places' links are drawn only once a place's page is in the service; the
// first such part (GR6b, Data feeds) adds their keyboard case.
import { expect, test } from "@playwright/test";

import { buildScratchAssets, tabOrder, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { MemorySessionStore } from "../../../server/sessionStore.js";
import { main } from "../../../server/start.js";
import type { Running } from "../../../server/start.js";
import { goldenConduit } from "../../support/goldenConduit.js";
import { generateSecret } from "../../support/secret.js";

/** The `keyboard` world's case (`tests/glass_trees/page_goldens/report_route.py`): two alerts in the last four weeks. */
const CASE = "case-keys";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The page's own stops, in its own order: the skip link, the layout's sign-out, the periods but the one shown (12), the way back. */
const TAB_ORDER = [
  "a: Skip to main content",
  "button: Sign out",
  // GR6a1: the Published place, for the Reports Viewer, once its page is served.
  "a: Published",
  "a: Last 4 weeks",
  "a: Last 26 weeks",
  "a: Last 52 weeks",
  "a: Download the figures (CSV)",
  "a: Back to Home",
];

async function withPage(run: (base: string) => Promise<void>): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  // Every reader the route's goldens name is given a bearer; the page signs in as the official editor.
  const others = ["secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst"].map((r) => [r, `kbd-${generateSecret(24)}`]);
  const conduit = await goldenConduit(["report-route", "me-rights", "report-feed"], { "official-editor": token, ...Object.fromEntries(others) });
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
    await conduit.stop();
  }
  // A page that asked for something the route was never asked would be a keyboard case over nothing.
  expect(conduit.misses.map((m) => `${m.method} ${m.path}?${m.query.toString()}`)).toEqual([]);
}

test.describe("the alert monitoring page with scripts", () => {
  test("AK1: Tab reaches the skip link first, then the sign-out, each period but the one shown and the way back, in the page's order", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alert monitoring");
      expect(await tabOrder(page)).toEqual(TAB_ORDER);
    });
  });

  test("AK2: Enter on a period's link opens that period, and the chart and its table are on the page for a reader who moves by them", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "Last 4 weeks" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/reports\\?case=${CASE}&weeks=4$`));
      await expect(page.getByText("2 alerts raised in the last 4 weeks")).toBeVisible();
      await expect(page.getByRole("img", { name: "Bar chart: alerts raised each week" })).toHaveCount(1);
      const table = page.getByRole("table", { name: "Alerts raised each week" });
      await expect(table.getByRole("columnheader")).toHaveText(["Week starting", "Alerts raised"]);
      await expect(table.getByRole("rowheader")).toHaveCount(2);
    });
  });

  test("AK3: Enter on the download link downloads the route's CSV, named for the period shown", async ({ page }) => {
    await withPage(async (base) => {
      await page.goto(`${base}/session/sign-in`);
      await page.goto(`${base}/reports?case=${CASE}`);
      await page.getByRole("link", { name: "Download the figures (CSV)" }).focus();
      const downloading = page.waitForEvent("download");
      await page.keyboard.press("Enter");
      const download = await downloading;
      expect(download.suggestedFilename()).toBe("case-report-12-weeks.csv");
      const saved = await download.path();
      const { readFile } = await import("node:fs/promises");
      expect((await readFile(saved, "utf8")).split("\n")[0]).toBe("section,label,typology,week_start,value");
    });
  });
});
