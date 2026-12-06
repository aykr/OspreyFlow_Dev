// FE1 (the owner's R96), with scripts switched off: the marking strip and the service navigation row, with Search, stay at the top as the
// page scrolls, and each stop reached is below them. The pin is the stylesheet's alone (`../framePin.ts`).
import { test } from "@playwright/test";

import { openHelp, startGovuk, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { buildPackAssets, walkPinned } from "../framePin.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

test.describe("the frame pinned, with scripts switched off", () => {
  test("FPO1: a section's link by Enter and the way back by Tab: the strip and the navigation row stay at the top, the stop below them", async ({ page }) => {
    const s = await startGovuk(assets);
    try {
      await openHelp(page, s.base);
      await walkPinned(page);
    } finally {
      await s.stop();
    }
  });
});
