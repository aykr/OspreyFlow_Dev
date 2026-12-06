// From an Ask & Chat answer to the live graph, with scripts on (slice GA1e; scenario AC71; v0.6.0 #5 as the workspace built it, `App.tsx`'s
// *Show all on graph*: the items "selected and brought into view"). *Show all on graph* under the answer is reached by Tab and pressed by
// Enter on the GOV.UK Ask & Chat page; the page's server half sends the answer's ids to the add and lands on the live graph with the
// answer named in the address; the live page's module reads the conversation through the forwarder, once, and selects the answer's nodes
// on the canvas, bringing the first into view. Against the real page service, its forwarder and stream proxy, the live graph's fixtures
// (`liveGraphServer.ts`) and the ask fixture over its world (`askConduit.ts`, `askWorld.json`), which answers the add as the real route
// does. It merges after GG2e, and so after WS4b. Chromium alone runs here.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { askWorld } from "./askConduit.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, edgeOf, nodeOf, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** The case's graph as the stream sends it after the add: the answer's two people and their link, among ten other items. */
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    ...Array.from({ length: 10 }, (_, i) => nodeOf(`k-other-${i}`, "Location", { name: `Quay ${i + 1}` })),
    nodeOf("n-vance", "Person", { family_name: "VANCE", given_names: "Callum" }),
    nodeOf("n-marchbank", "Person", { family_name: "MARCHBANK", given_names: "Lewis" }),
  ],
  edges: [edgeOf("l-assoc", "n-vance", "n-marchbank"), ...Array.from({ length: 9 }, (_, i) => edgeOf(`k-e-${i}`, `k-other-${i}`, `k-other-${i + 1}`))],
};
const QUESTION = "Who is Vance linked to?";
const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });

test("AC71: Show all on graph under an answer, by Enter, lands on the live graph with the answer's nodes selected and the first in view", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await page.goto(`${server.base}/session/sign-in`);
      await page.goto(`${server.base}/cases/ask?case=${CASE}`);
      const button = page.getByRole("button", { name: `Show all on graph for “${QUESTION}”` });
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${server.base}/cases/graph?case=${CASE}&answer=q-graph-in`);
      await expect(page.locator(READY)).toHaveCount(1);
      await expect(page.getByRole("status").first()).toHaveText("3 items put on the case's graph.");
      const canvas = canvasOf(page);
      // The answer's two nodes, selected together; the first named as the canvas names it, and brought to the canvas's middle.
      await expect(canvas).toHaveAttribute("data-selected", "2");
      await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "VANCE, Callum");
      const box = await canvas.boundingBox();
      await expect
        .poll(async () => {
          const [x, y] = ((await canvas.getAttribute("data-focused-screen")) ?? "0,0").split(",").map(Number);
          return Math.abs((x ?? 0) - (box?.width ?? 0) / 2) < 40 && Math.abs((y ?? 0) - (box?.height ?? 0) / 2) < 40;
        })
        .toBe(true);
      // One add of the answer's ids, each once; the conversation read once by the ask page, once by its post, once by the live page.
      const asked = server.askCalls.map((c) => `${c.method} ${c.url.split("?")[0]}`);
      expect(asked.filter((c) => c === `POST /v1/investigations/${CASE}/working-set/add-by-ids`)).toHaveLength(1);
      expect(server.askCalls.find((c) => c.method === "POST")?.body).toBe(JSON.stringify({ node_ids: ["n-vance", "n-marchbank"], link_ids: ["l-assoc"] }));
      expect(asked.filter((c) => c === `GET /v1/investigations/${CASE}/questions`)).toHaveLength(3);
    },
    { snapshots: [SNAPSHOT], level: "editor", routeLevel: "editor", ask: askWorld(), world: { around: {} } },
  );
});

test("AC71: the live graph with no answer named, or one not in the reader's conversation, selects nothing", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await page.goto(`${server.base}/session/sign-in`);
      for (const path of [`/cases/graph?case=${CASE}`, `/cases/graph?case=${CASE}&answer=q-graph-out`]) {
        await page.goto(`${server.base}${path}`);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-selected", "0");
      }
      // Asked for once, for the one page that named an answer.
      expect(server.askCalls.filter((c) => c.method === "GET")).toHaveLength(1);
    },
    { snapshots: [SNAPSHOT], level: "editor", routeLevel: "editor", ask: askWorld(), world: { around: {} } },
  );
});
