// Admin › Places and views by keyboard alone, with scripts on (0.7.5 batch 5's slice A13, offered by the security batch's S4 once its
// Conduit route landed; `CLAUDE.md` rule 13; scenario PS6). The section's actions: its link in the Admin side navigation, each place and
// view's checkbox, and *Save places and views*. Over the kit's recorded Conduit in the route's shape (`GET` and `PUT
// /v1/admin/places-shown`, `test_places_shown_route_store.py`). No `page.mouse`, no `.click()`.
import { expect, test } from "@playwright/test";

import { recordedConduit } from "../../kit/page.js";
import type { Recording } from "../../kit/page.js";
import { startQueueService } from "../alertQueueServer.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const shown = (hidden: string[]): unknown => ({
  places: ["glass", "ingest", "rules", "reports"].map((id) => ({ id, shown: !hidden.includes(id) })),
  views: ["map", "timeline", "matrix", "documents"].map((id) => ({ id, shown: !hidden.includes(id) })),
});
const RECORDED: Recording = {
  about: "Admin › Places and views by keyboard: an administrator, every place and view shown, then the map hidden.",
  answers: [
    { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system"] } },
    { request: "GET /v1/handling-scheme", status: 404, body: { detail: "Not Found" } },
    { request: "GET /v1/admin/places-shown", status: 200, body: shown([]) },
    { request: "PUT /v1/admin/places-shown", status: 200, body: shown(["map"]) },
  ],
};

test.describe("Admin › Places and views with scripts", () => {
  test("PS6: reached from the side navigation by Enter, the map unticked by Space and saved by Enter, then said once", async ({ page }) => {
    const token = "tok-admin-places-keyboard";
    const conduit = await recordedConduit(RECORDED, token);
    const service = await startQueueService(assets, conduit.url, token);
    try {
      await page.goto(`${service.base}/session/sign-in`);
      await page.goto(`${service.base}/admin`);
      await page.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Places and views" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${service.base}/admin?section=places`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Places and views");
      const map = page.getByRole("checkbox", { name: "The map" });
      await expect(map).toBeChecked();
      await map.focus();
      await page.keyboard.press("Space");
      await expect(map).not.toBeChecked();
      await page.getByRole("button", { name: "Save places and views" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${service.base}/admin?section=places`);
      await expect(page.getByText("Saved. Hidden from everyone: The map.")).toHaveCount(1);
      expect(conduit.sent.map((s) => [s.request, JSON.parse(s.body) as unknown])).toEqual([["PUT /v1/admin/places-shown", { hidden: ["map"] }]]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
