// The live graph's marking strip, raised as the module draws (0.7.5 group 4, FRAME; FRAME_SKETCH_v3 layer 1 and check 6: "Never PUBLIC on a
// page with OFFICIAL items"; the preview's case graph said PUBLIC). The live graph's items arrive on the stream after the page is drawn, so
// the server's strip can say only the deployment's floor; the module raises it to the highest marking it draws, by the server's own rule
// (`screenMarking`, ADR-115 decision 2), from the scheme's order the frame writes on the strip. The world is `liveGraphServer.ts`'s, its
// items synthetic. MK1's scheme has PUBLIC lowest, so the server's strip starts below the snapshot's OFFICIAL items (the frame review's S4:
// with the picture fixture's scheme, OFFICIAL lowest, MK1 could not fail); MK2's is the picture fixture's. Both are red with the module
// before the raise (`cd9e6a9c6`): "Expected OFFICIAL, Received PUBLIC" and "Expected SECRET, Received OFFICIAL".
//
// Which test fails if it is broken (rule 12):
//  - the strip left at the floor (PUBLIC) while OFFICIAL items are drawn, the preview's defect           -> MK1
//  - an item of a higher marking pushed on the stream not raising it, or its removal not lowering it   -> MK2
import type { IncomingMessage, ServerResponse } from "node:http";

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

/** A scheme with PUBLIC lowest (the preview's): with nothing drawn the server's strip says PUBLIC, the floor below the snapshot's OFFICIAL
 * items, which is the defect MK1 names. Answered to a reader's own bearer alone, as the real route's `PrincipalDep` does; 401 otherwise. */
const PUBLIC_FIRST = ["PUBLIC", "OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"];
function publicFirstScheme(req: IncomingMessage, res: ServerResponse, tokens: readonly string[]): boolean {
  if (req.method !== "GET" || (req.url ?? "").split("?")[0] !== "/v1/handling-scheme") return false;
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  res.writeHead(tokens.includes(bearer) ? 200 : 401, { "content-type": "application/json" });
  res.end(JSON.stringify(tokens.includes(bearer) ? { name: "synthetic", classification: PUBLIC_FIRST, handling_codes: {}, action_codes: {}, sanitisation_codes: {} } : { detail: "Not authenticated" }));
  return true;
}

test("MK1: under a scheme whose floor is PUBLIC, a snapshot of OFFICIAL items raises the strip from PUBLIC to OFFICIAL", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      // The server drew the strip before any item arrived: the scheme's lowest, PUBLIC, written with the scheme's order.
      await expect(page.locator(STRIP)).toHaveAttribute("data-marking-order", PUBLIC_FIRST.join("|"));
      await expect(page.locator(STRIP)).toHaveText("OFFICIAL");
    },
    { answer: publicFirstScheme },
  );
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
