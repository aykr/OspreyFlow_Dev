// What is lit on the live graph, from the timeline's window (slice GG3h; scenario GW112 to GW118): the page opened with `&from=…&to=…`
// asks one first-seen read for the case and the window, as the person, and draws quiet what no lit link touches; Select what is lit
// replaces the selection with the lit items the store holds, Undo gives the earlier one back once, a late answer is dropped and said.
// Against the real page service and forwarder, the fixture stream and the expansion fixture's first-seen route, which refuses as the
// route does and answers the links first seen in the window. Synthetic throughout (rule 9).
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS, LIT_ANSWER_LATE, NOTHING_LIT } from "@ospreyflow/glass-shared";

import { LIT_LIVE_ACTIONS, NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { CASE, READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const ID = "lit-73a0-";
// A supplier, two orders, a delivery and a depot: the supplier's two order links first seen on the 5th and the 8th of March, the
// delivery's on the 20th, the depot's link undated; and a link the store does not hold, first seen in the window.
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf(`${ID}s`, "Supplier", { name: "Northgate Supplies" }),
    nodeOf(`${ID}o1`, "Order", { name: "Order 4471" }),
    nodeOf(`${ID}o2`, "Order", { name: "Order 4472" }),
    nodeOf(`${ID}d`, "Delivery", { name: "Delivery 9" }),
    nodeOf(`${ID}x`, "Depot", { name: "East depot" }),
  ],
  edges: [edgeOf(`${ID}e1`, `${ID}s`, `${ID}o1`), edgeOf(`${ID}e3`, `${ID}s`, `${ID}o2`), edgeOf(`${ID}e2`, `${ID}o1`, `${ID}d`), edgeOf(`${ID}e4`, `${ID}d`, `${ID}x`)],
};
const FIRST_SEEN = { [`${ID}e1`]: "2026-03-05T10:00:00Z", [`${ID}e3`]: "2026-03-08T16:00:00Z", [`${ID}e2`]: "2026-03-20T09:00:00Z", [`${ID}ghost`]: "2026-03-06T09:00:00Z" };
const WINDOW = `/cases/graph?case=${CASE}&from=2026-03-03&to=2026-03-09`;

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const selected = (page: Page): Locator => page.locator("#live-graph-selection-count");
const notice = (page: Page): Locator => page.locator("#live-graph-notice");

function run(body: (page: Page, server: LiveServer) => Promise<void>, path = WINDOW, world: Record<string, unknown> = {}) {
  return async ({ page }: { page: Page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, path);
        await expect(page.locator(READY)).toHaveCount(1);
        await body(page, server);
      },
      { snapshots: [SNAPSHOT], level: "editor", world: { around: {}, firstSeen: [FIRST_SEEN], ...world } },
    );
  };
}

async function pressSelectLit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Select what is lit" }).focus();
  await page.keyboard.press("Enter");
}

test.describe("what is lit on the live graph", () => {
  test("GW112: one first-seen read for the case and the window, as the person; the rest drawn quiet; the sentence", run(async (page, server) => {
    await expect(canvasOf(page)).toHaveAttribute("data-lit-items", "3");
    await expect(canvasOf(page)).toHaveAttribute("data-dimmed-items", "2");
    const reads = server.writes.filter((w) => w.path === "/v1/analytics/first-seen");
    expect(reads.map((r) => r.body)).toEqual([{ filter: { investigation_scope: CASE, window: { valid_from: "2026-03-03T00:00:00Z", valid_to: "2026-03-10T00:00:00Z" } } }]);
    for (const read of reads) expect(server.tokens).toContain(read.bearer);
    await expect(page.locator("#live-graph-lit")).toHaveText("Lit: first seen from 3 March 2026 to 9 March 2026.");
  }));

  test("GW113: Select what is lit selects the lit items the graph holds, never the answer's own; Remove from the case sends exactly those (FC1, R96)", run(async (page, server) => {
    await expect(canvasOf(page)).toHaveAttribute("data-lit-items", "3");
    await pressSelectLit(page);
    await expect(selected(page)).toHaveText("3 selected");
    await page.locator("#live-graph-selection").getByRole("button", { name: "Remove from the case" }).focus();
    await page.keyboard.press("Enter");
    const deletes = () => server.writes.filter((w) => w.method === "DELETE" && w.path.endsWith("/nodes"));
    await expect.poll(() => deletes().length).toBe(1);
    const removed = deletes().map((w) => (w.body as { node_ids: string[] }).node_ids);
    expect(removed).toEqual([[`${ID}s`, `${ID}o1`, `${ID}o2`]]);
    expect(JSON.stringify(removed)).not.toContain("ghost");
    expect([...server.writes.map((w) => w.path), ...server.caseCalls.filter((c) => c.method === "POST").map((c) => c.url)].filter((path) => path.includes("/views"))).toEqual([]);
  }));

  test("GW114: Undo gives the earlier selection back, once; a second Undo is not offered", run(async (page) => {
    await canvasOf(page).focus();
    await expect(selected(page)).toHaveText("1 selected");
    await pressSelectLit(page);
    await expect(selected(page)).toHaveText("3 selected");
    // 0.7.5 N2: Undo is in the selection bar's More, a native disclosure opened by Enter on its summary.
    const undo = page.locator("#live-graph-selection").getByRole("button", { name: "Undo select what is lit" });
    await page.locator("#live-graph-selection summary", { hasText: "More" }).focus();
    await page.keyboard.press("Enter");
    await undo.focus();
    await page.keyboard.press("Enter");
    await expect(selected(page)).toHaveText("1 selected");
    await expect(page.locator("#live-graph-selection").getByRole("button", { name: "Undo select what is lit" })).toHaveCount(0);
  }));

  test("GW115: an answer that arrives after the selection changed is dropped and said", run(
    async (page) => {
      await expect(canvasOf(page)).toHaveAttribute("data-lit-items", "3");
      // Focusing the canvas selects its first item: the selection at the press is that one.
      await canvasOf(page).focus();
      await expect(selected(page)).toHaveText("1 selected");
      await pressSelectLit(page);
      await canvasOf(page).focus();
      await page.keyboard.press("Space");
      await expect(notice(page)).toHaveText(LIT_ANSWER_LATE);
      await expect(selected(page)).not.toHaveText("3 selected");
    },
    WINDOW,
    { firstSeenDelay: 1500 },
  ));

  test("GW116: nothing lit is said, undated links not included, and the selection is unchanged", run(
    async (page) => {
      await canvasOf(page).focus();
      await expect(selected(page)).toHaveText("1 selected");
      await pressSelectLit(page);
      await expect(notice(page)).toHaveText(NOTHING_LIT);
      await expect(selected(page)).toHaveText("1 selected");
      await expect(canvasOf(page)).toHaveAttribute("data-lit-items", "0");
    },
    `/cases/graph?case=${CASE}&from=2026-01-01&to=2026-01-02`,
  ));

  // Batch 8 (R50 D): the window is typed on the graph page itself now, so a wrong one is said at its field (a 400, REQ-008) and lights
  // nothing; an address that names a date twice is still malformed, the one 404, and opens nothing.
  test("GW117: a window not two plain dates, both or neither, is said at its field and lights nothing; a date named twice is the one 404; no internal id is said", async ({ page }) => {
    await withLive(
      assets,
      async (server) => {
        await page.goto(`${server.base}/session/sign-in`);
        for (const query of ["&from=2026-03-03", "&from=2026-03-09&to=2026-03-03", "&from=3%20March&to=2026-03-09"]) {
          const answer = await page.goto(`${server.base}/cases/graph?case=${CASE}${query}`);
          expect(answer?.status(), query).toBe(400);
          await expect(page.locator(".govuk-error-summary a"), query).toHaveAttribute("href", /^#graph-timeline-(from|to)$/);
          await expect(page.locator("#live-graph-lit"), query).toBeHidden();
        }
        const streamsBefore = server.streams.length;
        const twice = await page.goto(`${server.base}/cases/graph?case=${CASE}&from=2026-03-03&from=2026-03-04&to=2026-03-09`);
        expect(twice?.status()).toBe(404);
        expect(server.streams).toHaveLength(streamsBefore);
        await page.goto(`${server.base}${WINDOW}`);
        await expect(page.locator(READY)).toHaveCount(1);
        for (const box of ["#live-graph-lit", "#live-graph-notice", "#live-graph-announce"]) expect(await page.locator(box).innerText()).not.toContain(ID);
      },
      { snapshots: [SNAPSHOT], world: { around: {}, firstSeen: [FIRST_SEEN] } },
    );
  });

  test("GW118: the three ids are offered on the page, and none is still listed as not offered", () => {
    expect([...LIT_LIVE_ACTIONS]).toEqual(["select-what-is-lit-then-remove-from-the-case-by-keyboard", "undo-select-what-is-lit-by-keyboard", "undo-select-what-is-lit-from-the-selections-menu"]);
    for (const id of LIT_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS).toContain(id);
      expect(OFFERED_LIVE_ACTIONS).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });
});
