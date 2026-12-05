// Admin › Places and views by keyboard alone, with scripts on (0.7.5 batch 5's slice A13, offered by the security batch's S4 once its
// Conduit route landed; `CLAUDE.md` rule 13; scenario PS6). The section's actions: its link in the Admin side navigation, each place and
// view's checkbox, and *Save places and views*. Over the kit's recorded Conduit in the route's shape (`GET` and `PUT
// /v1/admin/places-shown`, `test_places_shown_route_store.py`). No `page.mouse`, no `.click()`, and no `locator.focus()`: each control is
// reached by Tab from the top of its page, so one taken out of the Tab order fails here (the batch 5 join's review, M1).
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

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
/** The focused control, as `tag: name`: a field by its label, anything else by its text. */
async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const label = (el as HTMLInputElement).labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
  });
}

/** Presses Tab until `stop` has the focus, and says each stop passed; the page's end, or 80 stops, without it is a failure. */
async function tabTo(page: Page, stop: string): Promise<string[]> {
  const passed: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focused(page);
    if (name === stop) return passed;
    if (name === "(page)" || passed.includes(name)) break;
    passed.push(name);
  }
  throw new Error(`Tab never reached ${stop}; it passed ${JSON.stringify(passed)}`);
}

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
      // The sign-in's own Home render is not this case's: from here on every request is recorded (W1).
      conduit.unrecorded.splice(0);
      await page.goto(`${service.base}/admin`);
      await tabTo(page, "a: Places and views");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${service.base}/admin?section=places`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Places and views");
      const map = page.getByRole("checkbox", { name: "The map" });
      await expect(map).toBeChecked();
      // From the top of the section's page, by Tab alone: the places' checkboxes come first, then the views', then Save.
      const before = await tabTo(page, "input: The map");
      // The frame's search of your cases first (FRAME_SKETCH_v3, layer 5), then the section's own.
      expect(before.filter((s) => s.startsWith("input: "))).toEqual(["input: Search your cases", "input: Analyse networks", "input: Load data", "input: Rules and alerts", "input: Reports"]);
      await page.keyboard.press("Space");
      await expect(map).not.toBeChecked();
      expect(await tabTo(page, "button: Save places and views")).toEqual(["input: The timeline", "input: The matrix", "input: Documents"]);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${service.base}/admin?section=places`);
      await expect(page.getByText("Saved. Hidden from everyone: The map.")).toHaveCount(1);
      expect(conduit.sent.map((s) => [s.request, JSON.parse(s.body) as unknown])).toEqual([["PUT /v1/admin/places-shown", { hidden: ["map"] }]]);
      expect(conduit.unrecorded).toEqual([]);
    } finally {
      await service.stop();
      await conduit.close();
    }
  });
});
