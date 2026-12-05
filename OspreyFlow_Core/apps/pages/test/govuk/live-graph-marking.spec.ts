// The live graph's marking strip, raised as the module draws (0.7.5 group 4, FRAME; FRAME_SKETCH_v3 layer 1 and check 6: "Never PUBLIC on a
// page with OFFICIAL items"; the preview's case graph said PUBLIC). The live graph's items arrive on the stream after the page is drawn, so
// the server's strip can say only the deployment's floor; the module raises it to the highest marking it draws, by the server's own rule
// (`screenMarking`, ADR-115 decision 2), from the scheme's order the frame writes on the strip. The world is `liveGraphServer.ts`'s, the
// scheme the picture fixture's (OFFICIAL, OFFICIAL-SENSITIVE, SECRET, TOP SECRET), its items synthetic.
//
// Which test fails if it is broken (rule 12):
//  - the strip left at the floor while OFFICIAL items are drawn                                       -> MK1
//  - an item of a higher marking pushed on the stream not raising it, or its removal not lowering it   -> MK2
import { expect, test } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const STRIP = ".classification-strip";

test("MK1: a snapshot of OFFICIAL items raises the strip to OFFICIAL, the scheme's order written on it", async ({ page }) => {
  await withLive(assets, async ({ base }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    await expect(page.locator(STRIP)).toHaveAttribute("data-marking-order", "OFFICIAL|OFFICIAL-SENSITIVE|SECRET|TOP SECRET");
    await expect(page.locator(STRIP)).toHaveText("OFFICIAL");
  });
});

test("MK2: a SECRET item pushed on the stream raises the strip to SECRET, and its removal lowers it again", async ({ page }) => {
  await withLive(assets, async ({ base, streams }) => {
    await openLive(page, base);
    await expect(page.locator(READY)).toHaveCount(1);
    const secret = { ...nodeOf("n-secret"), handling: { classification: "SECRET", handling_code: "P", originator: "u", owning_unit: "u" } };
    streams[0]!.socket.send(JSON.stringify({ seq: 2, op: "add", nodes: [secret], edges: [] }));
    await expect(page.locator(STRIP)).toHaveText("SECRET");
    streams[0]!.socket.send(JSON.stringify({ seq: 3, op: "remove", node_ids: ["n-secret"], edge_ids: [] }));
    await expect(page.locator(STRIP)).toHaveText("OFFICIAL");
  });
});
