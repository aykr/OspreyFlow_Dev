// Batch 8 (0.7.5; the owner's R50 (C), (D) and (E), sketch 0.3): the reworked graph page's new actions, each proved end to end with
// scripts on, by keyboard (CLAUDE.md rule 13: a new action's author adds its own step) and, for the drags 0.7.0 had, by pointer.
//
// Which case fails if it is broken (rule 12):
//  - "Draw your graph" not reached by Tab, or Enter not opening the case's whiteboards                              -> B8K1
//  - "Hide this section" by keyboard not folding the sections in place, the address not saying so, or no way back   -> B8K2
//  - the timeline's fold, "Choose dates" and its form not reached and sent by keyboard, or the typed span not lighting
//    the graph (the first-seen read sent with the window; only the span's links lit)                                -> B8K3
//  - "Choose cells" not reached and sent by keyboard, or the cells not narrowing the read (weekday_hours sent; only a
//    link first seen in a chosen cell lit)                                                                            -> B8K4
//  - a drag across the strip not choosing the span under it (the page opened at the span's address, the span said)   -> B8P1
//  - a drag across the grid not choosing the cells under it                                                          -> B8P2
//  - the case bar's About this case not reached by Tab from the graph, or Enter not opening the case's page (R54)      -> B8K6
//  - Ask leaving the side column hidden or its panel folded, focus not on the question, or the question not reading
//    the graph (PV-ASK)                                                                                               -> B8K7
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { askWorld, askWorldCiting } from "../askConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import type { ExpandWorld, Recorded } from "../expandConduit.js";
import { CASE, READY, edgeOf, nodeOf, openLive, withLive } from "../liveGraphServer.js";
import type { TimelineHistograms } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

// Three items; one link first seen on Thursday 5 March 2026 at 10:00, the other on Sunday 8 March 2026 at 09:00 (UTC).
const WORLD = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf("ls", "Supplier", { name: "Northgate Supplies" }), nodeOf("lo", "Order", { name: "Order 4471" }), nodeOf("ld", "Delivery", { name: "Delivery 9" })],
  edges: [edgeOf("le1", "ls", "lo"), edgeOf("le2", "lo", "ld")],
};
const SEEN = [{ le1: "2026-03-05T10:00:00Z", le2: "2026-03-08T09:00:00Z" }];
const day = (d: number, count: number) => ({ start: `2026-03-${String(d).padStart(2, "0")}T00:00:00Z`, end: `2026-03-${String(d + 1).padStart(2, "0")}T00:00:00Z`, weekday: null, hour: null, label: null, count });
const HISTOGRAM: TimelineHistograms = {
  day: { bucketing: "fixed_interval", buckets: [day(1, 2), day(5, 4), day(8, 3), day(20, 1), day(30, 2)], total: 12 },
  week: {
    bucketing: "weekday_hour",
    buckets: Array.from({ length: 168 }, (_, i) => ({ start: null, end: null, weekday: Math.floor(i / 24), hour: i % 24, label: null, count: (Math.floor(i / 24) === 6 && i % 24 === 9) || (Math.floor(i / 24) === 3 && i % 24 === 10) ? 3 : 0 })),
    total: 6,
  },
};
const run = (path: string, body: (page: Page, writes: Recorded[], streams: unknown[]) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(
    assets,
    async ({ base, writes, streams }) => {
      await openLive(page, base, path);
      await expect(page.locator(READY)).toHaveCount(1);
      await body(page, writes, streams);
    },
    { snapshots: [WORLD], level: "editor", world: { around: {}, firstSeen: SEEN } as ExpandWorld, histogram: HISTOGRAM },
  );
const GRAPH = `/cases/graph?case=${CASE}`;
const canvas = (page: Page): Locator => page.locator("#graph");
const firstSeenSent = (writes: Recorded[]): Record<string, unknown>[] =>
  writes.filter((w) => w.path === "/v1/analytics/first-seen").map((w) => ((w.body as { filter?: Record<string, unknown> } | null)?.filter ?? {}) as Record<string, unknown>);

test("B8K1: Draw your graph by Tab and Enter opens the case's whiteboards", run(GRAPH, async (page) => {
  await tabTo(page, page.getByRole("button", { name: "Draw your graph" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/cases/boards\\?case=${CASE}$`));
}));

test("B8K2: Hide this section by Tab and Enter folds the sections under the graph in place, the address says so, and Enter brings them back", run(GRAPH, async (page, _writes, streams) => {
  const hide = page.getByRole("button", { name: "Hide this section" });
  await tabTo(page, hide);
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph-below-matrix")).toBeHidden();
  await expect(page.locator("#graph-below-strictness")).toBeHidden();
  await expect(page.locator("#graph-below-views")).toBeHidden();
  await expect(page).toHaveURL(/[?&]below=hidden/);
  // In place: the same page, its one stream still open, the focus kept on the control, which now brings them back.
  expect(streams).toHaveLength(1);
  const show = page.getByRole("button", { name: "Show the sections under the graph" });
  await expect(show).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph-below-matrix")).toBeVisible();
  await expect(page).not.toHaveURL(/below=hidden/);
}));

test("B8K3: the timeline's fold, Choose dates and its form by keyboard; the typed span lights the graph's items in it", run(GRAPH, async (page, writes) => {
  await tabTo(page, page.locator("#graph-timeline-fold > summary"));
  await expect(page.locator("#graph-timeline-fold > summary")).toContainText("Timeline: 12 dated events, 1 to 30 March 2026");
  // R79 point 5 (G4 GRAPH d): open, since the case has dated events; Enter folds it and opens it again.
  await expect(page.locator("#graph-timeline-fold")).toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph-timeline-fold")).not.toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph-timeline-fold")).toHaveAttribute("open", "");
  await tabTo(page, page.locator("#graph-timeline-dates summary"));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByLabel("From", { exact: true }));
  await page.keyboard.type("2026-03-03");
  await page.keyboard.press("Tab");
  await page.keyboard.type("2026-03-06");
  await tabTo(page, page.getByRole("button", { name: "Show these dates on the graph" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/from=2026-03-03&to=2026-03-06/);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("#graph-timeline-shown")).toHaveText("Shown: 3 to 6 March 2026. Show the whole case");
  await expect(canvas(page)).toHaveAttribute("data-lit-items", "2");
  expect(firstSeenSent(writes).some((f) => (f["window"] as { valid_from?: string } | undefined)?.valid_from === "2026-03-03T00:00:00Z")).toBe(true);
}));

test("B8K4: Choose cells by keyboard: Sunday ticked by Space, sent by Enter; the read takes the cells and only the Sunday link lights", run(`${GRAPH}&timeline=week`, async (page, writes) => {
  await tabTo(page, page.locator("#graph-timeline-cells summary"));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("checkbox", { name: "Sunday" }));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Show these cells on the graph" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/day=sun/);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("#graph-timeline-cells-chosen")).toHaveText("Chosen: Sundays, all day. Clear the cells");
  // Only le2 (Sunday 09:00) is first seen in a chosen cell: its two ends are lit, the Supplier quiet.
  await expect(canvas(page)).toHaveAttribute("data-lit-items", "2");
  const cells = firstSeenSent(writes).map((f) => f["weekday_hours"] as { weekday: number; hour: number }[] | undefined).find((c) => c !== undefined);
  expect(cells).toHaveLength(24);
  expect(cells?.every((c) => c.weekday === 6)).toBe(true);
}));

test("B8P1: a drag across the strip chooses the days under it; the page opens at that span and says it", run(`${GRAPH}&timeline=time`, async (page) => {
  const strip = page.locator("#graph-timeline-strip");
  // Into view first, as a person would scroll to it: the mouse's places are the window's.
  await strip.scrollIntoViewIfNeeded();
  const box = await strip.boundingBox();
  if (!box) throw new Error("no strip");
  // From a fifth of the way along to two fifths: within March, whole days.
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page).toHaveURL(/timeline=time&from=2026-03-\d\d&to=2026-03-\d\d/);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("#graph-timeline-shown")).toHaveText(/^Shown: \d+ to \d+ March 2026\. Show the whole case$/);
}));

test("B8P2: a drag across the grid chooses the cells under it; the page opens at those cells and says them", run(`${GRAPH}&timeline=week`, async (page) => {
  const grid = page.locator("#graph-timeline-grid");
  await grid.scrollIntoViewIfNeeded();
  const sat8 = await grid.locator('rect[data-weekday="5"][data-hour="8"]').boundingBox();
  const sun10 = await grid.locator('rect[data-weekday="6"][data-hour="10"]').boundingBox();
  if (!sat8 || !sun10) throw new Error("no cells");
  await page.mouse.move(sat8.x + sat8.width / 2, sat8.y + sat8.height / 2);
  await page.mouse.down();
  await page.mouse.move(sun10.x + sun10.width / 2, sun10.y + sun10.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page).toHaveURL(/timeline=week&day=sat&day=sun&hour-from=8&hour-to=10/);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(page.locator("#graph-timeline-cells-chosen")).toHaveText("Chosen: Saturdays and Sundays, 08:00 to 10:59. Clear the cells");
}));

// Batch 8 (R50 B, F; rule 13): Ask beside the graph, by keyboard. The case bar's Ask on the graph page opens Ask in the side column; a
// question typed there and sent by Enter is the Ask page's own post, and the page comes back to the graph with Ask open.
test("B8K5: Ask beside the graph by keyboard: the bar's Ask opens it in the side column, its answer labelled; a question sent by Enter comes back to the graph", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, GRAPH);
      await expect(page.locator(READY)).toHaveCount(1);
      await tabTo(page, page.getByRole("button", { name: "Ask AI about this case" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/ask=open/);
      await expect(page.locator('[data-panel-frame="side"] #graph-ask')).toBeVisible();
      await expect(page.locator("#graph-ask [data-ai-label]")).toContainText("Suggested by AI");
      await tabTo(page, page.getByLabel("Your question"));
      await page.keyboard.type("Where is the Kestrel mentioned?");
      await tabTo(page, page.locator("#graph-ask").getByRole("button", { name: "Ask", exact: true }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&ask=open`));
      await expect(page.locator(READY)).toHaveCount(1);
      expect(server.askCalls.some((c) => c.method === "POST" && c.url.split("?")[0] === `/v1/investigations/${CASE}/questions`)).toBe(true);
    },
    { snapshots: [WORLD], level: "editor", routeLevel: "editor", rights: ["investigate", "ask_model", "extract_files"], ask: askWorld(), world: { around: {} } as ExpandWorld, histogram: HISTOGRAM },
  );
});

// FC3 (R97; the conductor's C-2108; rule 13): under Ask's latest answer, Try: How is A connected to B? for the answer's own cited items on
// the graph, reached by Tab and followed by Enter: the Analyse panel with both ends filled, its one paths call, the route lit, and the
// answer labelled Asked through AI.
test("B8K-TRY: Ask's Try link by Tab and Enter opens Analyse on the two cited items, the route lit and labelled Asked through AI", async ({ page }) => {
  const nodes = WORLD.nodes;
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${GRAPH}&ask=open`);
      await expect(page.locator(READY)).toHaveCount(1);
      const tryLink = page.locator("#graph-ask [data-ask-try]").getByRole("link", { name: "How is Northgate Supplies connected to Delivery 9?" });
      await tabTo(page, tryLink);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&analyse=connected&source=ls&target=ld&steps=6&via=ai#analyse$`));
      await expect(page.locator(READY)).toHaveCount(1);
      const panel = page.locator("[data-panel-slot='connections']");
      await expect(panel.locator("[data-analyse-via]")).toHaveText("Asked through AI. AI named these two items; the route below is worked out by the tool, not the model.");
      await expect(panel.locator("[data-analyse-said]")).toHaveText("2 steps, shown on the graph:");
      await expect(canvas(page)).toHaveAttribute("data-path-lit", "3");
      expect(server.caseCalls.filter((c) => c.url.endsWith("/paths"))).toHaveLength(1);
    },
    {
      snapshots: [WORLD],
      level: "editor",
      routeLevel: "editor",
      rights: ["investigate", "ask_model", "extract_files"],
      ask: askWorldCiting("Who supplied Delivery 9?", [["ls", "ld"]]),
      analyse: { members: { nodes, edges: WORLD.edges }, paths: { "ls>ld": [{ nodes, edges: WORLD.edges, length: 2 }] } },
      world: { around: {} } as ExpandWorld,
      histogram: HISTOGRAM,
    },
  );
});

// PV-ASK (the owner, 6 December ~12:05; rule 13): with the side column hidden and the panel holding Ask folded, the bar's Ask opens
// the column, unfolds the panel and puts focus on the question, which is sent by Enter as Everything on the graph.
test("B8K7: Ask with the side column hidden and its panel folded: the column opens, the panel unfolds, focus is on the question; sent by Enter, it reads the graph", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, GRAPH);
      await expect(page.locator(READY)).toHaveCount(1);
      await tabTo(page, page.locator('[data-panel-slot="inspector"] [data-action="toggle-fold"]'));
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-panel-slot="inspector"]')).toHaveAttribute("data-folded", "true");
      await tabTo(page, page.getByRole("button", { name: "Hide the side column" }));
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-panel-frame="side"]')).toHaveAttribute("data-panel-mode", "collapsed");
      await tabTo(page, page.getByRole("button", { name: "Ask AI about this case" }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/ask=open/);
      await expect(page.locator('[data-panel-frame="side"]')).toHaveAttribute("data-panel-mode", "normal");
      await expect(page.locator("#graph-ask")).toBeVisible();
      await expect(page.getByLabel("Your question")).toBeFocused();
      await page.keyboard.type("Who is connected to Northgate Supplies?");
      await tabTo(page, page.locator("#graph-ask").getByRole("button", { name: "Ask", exact: true }));
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&ask=open`));
      const asked = server.askCalls.filter((c) => c.method === "POST" && c.url.split("?")[0] === `/v1/investigations/${CASE}/questions`);
      expect(asked.map((c) => JSON.parse(c.body))).toEqual([{ question: "Who is connected to Northgate Supplies?", read_from: "graph" }]);
    },
    { snapshots: [WORLD], level: "editor", routeLevel: "editor", rights: ["investigate", "ask_model", "extract_files"], ask: askWorld(), world: { around: {} } as ExpandWorld, histogram: HISTOGRAM },
  );
});

test("B8K6: from the graph, About this case in the case bar by Tab and Enter opens the case's page (R54)", run(GRAPH, async (page) => {
  await tabTo(page, page.locator(".app-context-bar").getByRole("link", { name: "About this case", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/cases\\?case=${CASE}$`));
}));

// G4 GRAPH (d, A), FC2: More tools by keyboard (rule 13), now the case row's, where the graph's tools are: a native disclosure, opened by
// Enter, its tool reached by Tab and followed by Enter.
test("B8K-G1: More tools by keyboard: Enter opens it, Tab reaches its tool, Enter follows it", run(GRAPH, async (page) => {
  const more = page.locator("main nav[aria-label='This case'] details");
  await tabTo(page, more.locator("summary"));
  await expect(more).not.toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("open", "");
  await tabTo(page, more.getByRole("link", { name: "Explore the case's data" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/cases/explore\\?case=${CASE}$`));
}));

test("B8K-G2: a tool in the case row's More tools is followed by Enter (FC2: the graph's tools are there, its title row gone)", run(GRAPH, async (page) => {
  const more = page.locator("main nav[aria-label='This case'] details");
  await tabTo(page, more.locator("summary"));
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("open", "");
  await tabTo(page, more.getByRole("link", { name: "Find paths" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/cases/paths\\?case=${CASE}$`));
}));
