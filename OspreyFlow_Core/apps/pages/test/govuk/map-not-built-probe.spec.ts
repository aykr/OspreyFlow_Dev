// C-3360 item 5 (the 11 December re-capture): the Map page logged one "Failed to load resource: the server responded with a status of 404"
// on each load, and the capture's line did not name the request. This names it: in the world of a basemap not built (MP26's), the one
// failed request is the module's own preflight, the range read of the basemap's first bytes at `/v1/map/local-source/<provider>`, whose
// 404 the page reads as "not built" (`modules/map/case-map.page.ts` `preflight`; the Conduit's route says the same, `app.py`
// `get_map_local_source_route`). It is the one request the page makes that fails, and the browser logs any failed fetch in its console
// whatever the page does with the answer. Built, the same read is answered 206 and nothing is logged.
import { expect, test } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { openMap, withCaseMap } from "./caseMapServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

test("MN3 (C-3360): with the basemap not built, the Map page's one failed request is the preflight's range read of the local source", async ({ page }) => {
  const failed: string[] = [];
  const logged: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${new URL(response.url()).pathname} range=${response.request().headers()["range"] ?? "none"}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") logged.push(message.text());
  });
  await withCaseMap(
    assets,
    async ({ base }) => {
      await openMap(page, base);
      await page.locator("#map[data-map-state='not-built']").waitFor({ state: "attached" });
    },
    { providers: [{ id: "synthetic-local", archive: undefined }] },
  );
  expect(failed).toEqual(["404 /v1/map/local-source/synthetic-local range=bytes=0-126"]);
  expect(logged).toEqual(["Failed to load resource: the server responded with a status of 404 (Not Found)"]);
});
