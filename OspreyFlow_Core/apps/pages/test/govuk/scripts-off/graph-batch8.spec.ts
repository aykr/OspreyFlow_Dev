// Batch 8 (0.7.5; the owner's R50 (C), (D) and (E), sketch 0.3) with scripts off, in a browser: every new part of the graph page does its
// work with no script. The kit's vitest cases (`test/batch8/`) submit the same forms as served; this walk clicks them in a real browser.
//
// Which case fails if it is broken (rule 12):
//  - "Draw your graph" hidden with scripts off, or not opening the case's whiteboards                               -> B8S1
//  - "Hide this section" needing a script                                                                           -> B8S2
//  - the timeline's fold or its forms needing a script, or what is chosen not said                                  -> B8S3
//  - Ask beside the graph not taking focus on its question with scripts off, or the question not reading the graph -> B8S-ASK
import { expect, test } from "@playwright/test";

import { askWorld, askWorldCiting } from "../askConduit.js";
import { buildScratchAssets, viaProxy } from "../helpServer.js";
import type { Assets } from "../helpServer.js";
import { CASE, openLive, withLive } from "../liveGraphServer.js";
import type { TimelineHistograms } from "../liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});
test.use({ javaScriptEnabled: false });

const day = (d: number, count: number) => ({ start: `2026-03-${String(d).padStart(2, "0")}T00:00:00Z`, end: `2026-03-${String(d + 1).padStart(2, "0")}T00:00:00Z`, weekday: null, hour: null, label: null, count });
const HISTOGRAM: TimelineHistograms = {
  day: { bucketing: "fixed_interval", buckets: [day(1, 2), day(5, 4), day(8, 3)], total: 9 },
  week: { bucketing: "weekday_hour", buckets: Array.from({ length: 168 }, (_, i) => ({ start: null, end: null, weekday: Math.floor(i / 24), hour: i % 24, label: null, count: i === 153 ? 9 : 0 })), total: 9 },
};
const GRAPH = `/cases/graph?case=${CASE}`;

test("B8S1: Draw your graph is there with scripts off and opens the case's whiteboards", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, streams }) => {
      await openLive(page, base, GRAPH);
      // The Preview's graph gaps (item 3): the hint is behind How to use the graph, opened with no script.
      await expect(page.getByText('"Draw your graph" opens a whiteboard')).toBeHidden();
      await page.locator("details.live-graph__how > summary").click();
      await expect(page.getByText('"Draw your graph" opens a whiteboard')).toBeVisible();
      await page.getByRole("button", { name: "Draw your graph" }).click();
      await expect(page).toHaveURL(new RegExp(`/cases/boards\\?case=${CASE}$`));
      expect(streams).toHaveLength(0);
    },
    { histogram: HISTOGRAM },
  );
});

test("B8S2: Hide this section with scripts off draws the page with none of the sections, and the way back", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base, GRAPH);
      await expect(page.locator("#graph-below-matrix")).toBeVisible();
      await page.getByRole("button", { name: "Hide this section" }).click();
      await expect(page).toHaveURL(/below=hidden/);
      await expect(page.locator("#graph-below-matrix")).toHaveCount(0);
      await page.getByRole("button", { name: "Show the sections under the graph" }).click();
      await expect(page.locator("#graph-below-matrix")).toBeVisible();
    },
    { histogram: HISTOGRAM },
  );
});

test("B8S3: with scripts off the timeline opens, takes typed dates and chosen cells, and says each", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base, GRAPH);
      // R79 point 5 (G4 GRAPH d): the case has dated events, so the timeline is open as drawn; its fold still folds with no script.
      await expect(page.locator("#graph-timeline-fold")).toHaveAttribute("open", "");
      await page.locator("#graph-timeline-fold > summary").click();
      await expect(page.locator("#graph-timeline-fold")).not.toHaveAttribute("open", "");
      await page.locator("#graph-timeline-fold > summary").click();
      await page.locator("#graph-timeline-dates summary").click();
      await page.getByLabel("From", { exact: true }).fill("2026-03-02");
      await page.getByLabel("To", { exact: true }).fill("2026-03-06");
      await page.getByRole("button", { name: "Show these dates on the graph" }).click();
      await expect(page.locator("#graph-timeline-shown")).toHaveText("Shown: 2 to 6 March 2026. Show the whole case");
      await page.getByRole("link", { name: "By day and hour" }).click();
      await page.locator("#graph-timeline-cells summary").click();
      await page.getByRole("checkbox", { name: "Sunday" }).check();
      await page.getByLabel("From hour").selectOption("9");
      await page.getByLabel("To hour, included").selectOption("9");
      await page.getByRole("button", { name: "Show these cells on the graph" }).click();
      await expect(page).toHaveURL(/from=2026-03-02&to=2026-03-06&day=sun&hour-from=9&hour-to=9/);
      await expect(page.locator("#graph-timeline-cells-chosen")).toHaveText("Chosen: Sundays, 09:00 to 09:59. Clear the cells");
    },
    { histogram: HISTOGRAM },
  );
});

test("B8S4: with scripts off, About this case in the graph's case bar opens the case's page (R54)", async ({ page }) => {
  await withLive(
    assets,
    async ({ base, streams }) => {
      await openLive(page, base, GRAPH);
      await page.locator(".app-context-bar").getByRole("link", { name: "About this case", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases\\?case=${CASE}$`));
      expect(streams).toHaveLength(0);
    },
    { histogram: HISTOGRAM },
  );
});

// PV-ASK (the owner, 6 December ~12:05; the conductor, 12:13): with scripts off, the bar's Ask opens Ask beside the graph with focus on
// the question (`autofocus`), and the question is sent as Everything on the graph.
test("B8S-ASK: with scripts off, the bar's Ask opens Ask with focus on the question, and a question is sent as Everything on the graph", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, GRAPH);
      await page.locator(".app-context-bar a", { hasText: "Ask AI about this case" }).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/ask=open/);
      await expect(page.getByLabel("Your question")).toBeFocused();
      await page.keyboard.type("Who is connected to Northgate Supplies?");
      await page.locator("#graph-ask").getByRole("button", { name: "Ask", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&ask=open`));
      const asked = server.askCalls.filter((c) => c.method === "POST" && c.url.split("?")[0] === `/v1/investigations/${CASE}/questions`);
      expect(asked.map((c) => JSON.parse(c.body))).toEqual([{ question: "Who is connected to Northgate Supplies?", read_from: "graph" }]);
    },
    { histogram: HISTOGRAM, level: "editor", routeLevel: "editor", rights: ["investigate", "ask_model", "extract_files"], ask: askWorld() },
  );
});

// FC3 (R97; the conductor's C-2108): with no script, Ask's Try link is a plain link followed by Enter: the Analyse panel drawn by the
// server with both ends filled, the route's steps listed and labelled Asked through AI.
test("B8S-TRY: with scripts off, Ask's Try link by Enter opens Analyse on the two cited items, its steps listed and labelled Asked through AI", async ({ page }) => {
  const node = (id: string, name: string) => ({ id, type: "Supplier", properties: { name }, handling: { classification: "OFFICIAL", handling_code: null, caveats: [] }, datasets: [] });
  const nodes = [node("ls", "Northgate Supplies"), node("lo", "Order 4471"), node("ld", "Delivery 9")];
  const edges = [
    { id: "le1", type: "PLACED", source: "ls", target: "lo", properties: {}, handling: { classification: "OFFICIAL", handling_code: null, caveats: [] }, datasets: [] },
    { id: "le2", type: "FULFILLED_BY", source: "lo", target: "ld", properties: {}, handling: { classification: "OFFICIAL", handling_code: null, caveats: [] }, datasets: [] },
  ];
  await withLive(
    assets,
    async (server) => {
      await openLive(page, server.base, `${GRAPH}&ask=open`);
      const tryLink = page.locator("#graph-ask [data-ask-try]").getByRole("link", { name: "How is Northgate Supplies connected to Delivery 9?" });
      await tryLink.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/cases/graph\\?case=${CASE}&analyse=connected&source=ls&target=ld&steps=6&via=ai#analyse$`));
      const panel = page.locator("[data-panel-slot='connections']");
      await expect(panel.locator("[data-analyse-via]")).toHaveText("Asked through AI. AI named these two items; the route below is worked out by the tool, not the model.");
      await expect(panel.locator("ol[data-analyse-steps] li")).toHaveText(["Northgate Supplies", "PLACED → Order 4471", "FULFILLED_BY → Delivery 9"]);
    },
    {
      histogram: HISTOGRAM,
      level: "editor",
      routeLevel: "editor",
      rights: ["investigate", "ask_model", "extract_files"],
      ask: askWorldCiting("Who supplied Delivery 9?", [["ls", "ld"]]),
      analyse: { members: { nodes, edges }, paths: { "ls>ld": [{ nodes, edges, length: 2 }] } },
    },
  );
});

// G4 GRAPH (d, A): More tools opens with no script, and its tool is a plain link.
test("B8S-G1: with scripts off, More tools opens and its tool is followed", async ({ page }) => {
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base, GRAPH);
      // FC2: the case row's More tools, where the graph's tools are.
      const more = page.locator("main nav[aria-label='This case'] details");
      await expect(more.getByRole("link", { name: "Explore the case's data" })).toBeHidden();
      await more.locator("summary").click();
      await more.getByRole("link", { name: "Explore the case's data" }).click();
      await expect(page).toHaveURL(new RegExp(`/cases/explore\\?case=${CASE}$`));
    },
    { histogram: HISTOGRAM },
  );
});
