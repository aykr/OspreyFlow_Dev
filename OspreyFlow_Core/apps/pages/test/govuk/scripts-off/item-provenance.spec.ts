// FC4 (the conductor's ruling C-2135; rule 13): one item's Provenance page with no script. The server's Inspector for an item named in
// the address (`&node=`) offers Provenance, a plain link followed by Enter to the page the server draws whole from the route; its way
// back is the graph with the item open in the Inspector.
import { expect, test } from "@playwright/test";

import { GAPS_SNAPSHOT } from "../graphGapsWorld.js";
import { buildPackedAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, LIVE_PATH, openLive, withLive } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context, page }) => {
  await viaProxy(context);
  await page.setViewportSize({ width: 1280, height: 900 });
});
test.use({ javaScriptEnabled: false });

const PRISON = {
  node: { id: "g-prison", label: "Fenwick Moor Prison", entity_type: "Establishment" },
  state: "asserted",
  stays_inferred: false,
  extracted_by: null,
  extraction_confidence: null,
  first_seen: "2026-03-03T00:00:00Z",
  last_confirmed: null,
  drawn: false,
  sources_withheld: false,
  sources_per_item: true,
  facts: [{ name: "name", value: "Fenwick Moor Prison" }],
  loaded: { pipeline: "Establishments loader", run_started_at: "2026-03-02T06:00:00Z", run_finished_at: "2026-03-02T06:05:00Z" },
  cluster: null,
  in_this_case: [{ label: "Seeded", created_at: "2026-03-04T09:00:00Z", change: "added" }],
  other_cases: [{ name: "Wing F review" }],
  other_cases_limited: false,
};

test("PO1: with no script, the server's Inspector offers Provenance; Enter opens the item's Provenance page, whole; its way back returns to the item", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${LIVE_PATH}&node=g-prison`);
      const link = page.locator("#inspector").getByRole("link", { name: "Provenance", exact: true });
      await expect(link).toHaveAttribute("href", `/cases/provenance?case=${CASE}&node=g-prison`);
      await link.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/provenance\\?case=${CASE}&node=g-prison$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Provenance: Fenwick Moor Prison");
      // The page's own parts, in `main` (the footer's "Support links" is every page's).
      await expect(page.locator("main").getByRole("heading", { level: 2 })).toHaveText(["Where each fact comes from", "How it reached the data", "In this case", "In dossiers", "In your other cases"]);
      await expect(page.locator("main")).toContainText("Establishments loader");
      await expect(page.locator("main")).toContainText("Wing F review");
      const back = page.getByRole("link", { name: "Back to the case's graph" });
      await back.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&node=g-prison$`));
    },
    { snapshots: [GAPS_SNAPSHOT], provenance: { "g-prison": PRISON } },
  );
});
