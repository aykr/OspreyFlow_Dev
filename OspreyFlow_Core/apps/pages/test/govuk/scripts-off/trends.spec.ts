// Trends on the GOV.UK tree with scripts switched off (slice GR4d1; FC7; `CLAUDE.md` rule 13; ADR-152 decision 6 and invariant I4;
// scenario TB16): a trend cited in a dossier, by keyboard alone with no script, over the golden Conduit of the real trends routes. The same
// walk as `../keyboard/trends.spec.ts`'s TK3, which runs with scripts on: Space to the dossier and its side, Enter on the form's own
// button, and the cite sent by the form alone. No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { goldenConduit, goldenReaders } from "../../support/goldenConduit.js";
import type { GoldenConduit } from "../../support/goldenConduit.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets, Govuk } from "../helpServer.js";
import { focusThenEnter } from "../focusThenEnter.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const ROUTES = ["trend-routes"];
const PAGE = "/reports/trends?case=case-estuary";

async function withService(reader: string, run: (service: Govuk, conduit: GoldenConduit) => Promise<void>): Promise<void> {
  const conduit = await goldenConduit(ROUTES, Object.fromEntries(goldenReaders(ROUTES).map((r, n) => [r, `tok-trends-off-${n}-${r}`])));
  const service = await startQueueService(assets, conduit.url, conduit.tokens[reader] as string);
  try {
    await run(service, conduit);
  } finally {
    await service.stop();
    await conduit.stop();
  }
}

test.describe("Trends with scripts switched off", () => {
  test("TKO3: with scripts off, a dossier chosen with Space, Against chosen, and Enter on Cite in the dossier cites the trend (FC7)", async ({ page }) => {
    await withService("trend-citer", async (s, conduit) => {
      await page.goto(`${s.base}/session/sign-in`);
      await page.goto(`${s.base}${PAGE}&trend=trend-ferry`);
      await page.getByLabel("Ferries carry the parcels").focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Against the hypothesis").focus();
      await page.keyboard.press("Space");
      await focusThenEnter(page, page.getByRole("button", { name: "Cite in the dossier" }));
      await expect(page).toHaveURL(/\/cases\/dossiers\?case=case-estuary&dossier=dossier-harbour$/);
      expect(conduit.calls.some((c) => c.method === "POST" && c.url.endsWith("/dossiers/dossier-harbour/results"))).toBe(true);
    });
  });
});
