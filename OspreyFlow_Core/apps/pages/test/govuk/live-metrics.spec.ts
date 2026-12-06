// Metrics on the case's live graph page, with scripts on (slice GG4i2; scenario MT): the Ranking section over this reader's own stream-fed
// graph, each network measure, connection strength and rarity asked of the fixture Conduit (`metricsConduit.ts`, whose answers and refusals
// are the real routes' over `metricsWorld.json`) through the page service's real `/v1` forwarder, Mentions worked out on the page. The
// page's own keys are `keyboard/live-metrics.spec.ts`'s; with scripts off, `scripts-off/live-metrics.spec.ts`.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { RANK_CHOICES } from "@ospreyflow/glass-shared";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, nodeOf, openLive, snapshotOf, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";
import { METRICS_WORLD, metricsExpansion, metricsSnapshot } from "./metricsConduit.js";
import type { MetricsOptions } from "./metricsConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
  await context.addInitScript(() => {
    (window as unknown as { __violations: string[] }).__violations = [];
    document.addEventListener("securitypolicyviolation", (event) => (window as unknown as { __violations: string[] }).__violations.push(event.violatedDirective));
  });
});

const W = METRICS_WORLD;
const RIGHTS = (reader: string): string[] => W.answers.rights[reader]?.rights ?? [];
const NAMES: Record<string, string> = { "p-hale": "Hale, Rowan", "r-1": "Ash Cole", "r-2": "Bea Lund", "r-3": "Cal Moss", "r-4": "Dee Park", "r-5": "Eli Rowe", "r-6": "Fay Shaw" };
const computeCalls = (server: LiveServer): string[] => server.metricsCalls.map((c) => c.path.split("/").slice(-1)[0] ?? "");

const fold = (page: Page): Locator => page.locator('button[data-action="ranking-fold"]');
const table = (page: Page): Locator => page.locator("#live-metrics-table table");
const rows = (page: Page): Locator => table(page).locator("tbody tr");
const items = (page: Page): Locator => table(page).locator("tbody tr th button");
const status = (page: Page): Locator => page.locator("#live-metrics-status");
const cell = (page: Page, name: string, column: number): Locator => rows(page).filter({ has: page.getByRole("button", { name, exact: true }) }).locator("td").nth(column);
/** The figure columns: Rank (0), Type (1), Member of (2), the measure (3), the compared measure (4); the item is the row's header. */
const figure = async (page: Page, name: string, column = 3): Promise<number> => Number((await cell(page, name, column).textContent())?.replace(/,/g, ""));

async function opened(page: Page, server: LiveServer, timeout = 5_000): Promise<void> {
  await openLive(page, server.base);
  await expect(page.locator(READY)).toHaveCount(1, { timeout });
  await expect(choicesIn(page, "#live-metrics-by").first()).toBeAttached();
}
const labelOf = (metric: string): string => RANK_CHOICES.find((c) => c.metric === metric)?.label ?? "";
/** A list's choices (batch 2, 0.7.5: a select when seven or more, radios when fewer, `modules/graph/choice.ts`). */
const choicesIn = (page: Page, box: string): Locator => page.locator(`${box} option, ${box} .govuk-radios__label`);
/** The chosen value of a list, whichever it is drawn as. */
async function chosenIn(page: Page, box: string): Promise<string> {
  if ((await page.locator(`${box} select`).count()) > 0) return page.locator(`${box} select`).inputValue();
  return (await page.locator(`${box} input:checked`).getAttribute("value")) ?? "";
}
/** Chooses `value` in a list, whichever it is drawn as. */
async function chooseIn(page: Page, box: string, value: string): Promise<void> {
  if ((await page.locator(`${box} select`).count()) > 0) await page.locator(`${box} select`).selectOption(value);
  else await page.locator(`${box} input[value="${value}"]`).check();
}
/** The ranking drawn for these measures (its headers), or a refusal said. */
async function ranked(page: Page, metric: string, compare: string): Promise<void> {
  const headers = ["Rank", "Item", "Type", "Member of", labelOf(metric), ...(compare === "" ? [] : [labelOf(compare)])];
  await expect.poll(async () => (await status(page).textContent()) !== "" || JSON.stringify(await table(page).locator("thead th").allTextContents()) === JSON.stringify(headers)).toBe(true);
}
/** Opens the section (which ranks at once by the first measure), then ranks by these measures, pressing Rank only if they differ. */
async function rankBy(page: Page, metric: string, compare = ""): Promise<void> {
  if ((await fold(page).getAttribute("aria-expanded")) !== "true") {
    await fold(page).click();
    await expect.poll(async () => (await status(page).textContent()) !== "" || (await table(page).count()) === 1).toBe(true);
    if ((await chosenIn(page, "#live-metrics-by")) === metric && compare === "") return;
  }
  await chooseIn(page, "#live-metrics-by", metric);
  await chooseIn(page, "#live-metrics-compare", compare);
  await page.getByRole("button", { name: "Rank", exact: true }).click();
  await ranked(page, metric, compare);
}

function run(options: { reader?: string; membership?: "seeded" | "main"; metrics?: Partial<MetricsOptions>; snapshots?: unknown[]; slow?: boolean }, body: (page: Page, server: LiveServer) => Promise<void>) {
  const reader = options.reader ?? "analyst";
  return async ({ page }: { page: Page }) => {
    if (options.slow) test.setTimeout(300_000);
    await withLive(
      assets,
      async (server) => {
        await opened(page, server, options.slow ? 200_000 : 5_000);
        await body(page, server);
        expect(await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual([]);
      },
      { snapshots: options.snapshots ?? [metricsSnapshot(reader, options.membership ?? "main")], level: "editor", rightsByReader: [RIGHTS(reader)], metrics: { readers: [reader], membership: options.membership ?? "main", ...options.metrics } },
    );
  };
}

test("MT1: the Ranking button opens the section and ranks at once by the first measure offered, with one call; it folds and keeps the ranking", run({}, async (page, server) => {
  await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#live-metrics-body")).toBeHidden();
  expect(server.metricsCalls).toHaveLength(0);
  await fold(page).click();
  await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 20 in view");
  expect(computeCalls(server)).toEqual(["degree"]);
  await expect(page.locator("#live-metrics-by option")).toHaveText(["Degree", "Weighted degree", "Betweenness", "Eigenvector", "PageRank", "Clustering coefficient", "Clique Metric", "Connection strength", "Shared-attribute rarity", "Mentions"]);
  await expect(page.locator("#live-metrics-compare option").first()).toHaveText("Nothing");
  await expect(items(page).first()).toHaveText("Hale, Rowan");
  await expect(page.locator("#live-metrics-says")).toContainText("links");
  await fold(page).click();
  await expect(page.locator("#live-metrics-body")).toBeHidden();
  await fold(page).click();
  await expect(rows(page)).toHaveCount(20);
  expect(computeCalls(server)).toEqual(["degree"]);
}));

test("MT2: a value for an id the store does not hold is dropped, and the caption counts the shown alone; items with no figure are counted", run({ metrics: { extraValue: true } }, async (page) => {
  await rankBy(page, "degree");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 20 in view");
  await expect(page.locator("#live-metrics")).not.toContainText("n-not-held");
  await rankBy(page, "shared_attribute_rarity");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 9 of 9 in view");
  await expect(page.locator("#live-metrics-note")).toContainText("11 items in view have no figure for this measure.");
}));

test("MT3: 1,204 items in view are ranked in pages of 20, the next and the previous reached, never a bare cut", run({ snapshots: [snapshotOf(1, 1204)], metrics: { membership: "sprawl" } }, async (page) => {
  await rankBy(page, "degree");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 1,204 in view");
  await expect(rows(page)).toHaveCount(20);
  await page.getByRole("button", { name: "Show the next 20" }).click();
  await expect(table(page).locator("caption")).toHaveText("Ranked 21 to 40 of 1,204 in view");
  await expect(rows(page).first().locator("td").first()).toHaveText("21");
  await page.getByRole("button", { name: "Show the previous 20" }).click();
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 1,204 in view");
}));

test("MT4: Mentions is counted on the page from the MENTIONED_IN links it holds, with no call", run({}, async (page, server) => {
  await rankBy(page, "mentions");
  await expect(items(page).first()).toHaveText("Hale, Rowan");
  expect(await figure(page, "Hale, Rowan")).toBe(10);
  expect(await figure(page, "Morgan Ives")).toBe(2);
  expect(await figure(page, "Cal Moss")).toBe(0);
  await expect(page.locator("#live-metrics-note")).toContainText("Expand an item along Mentioned in to count every mention of it.");
  // The one call is the opening's own ranking, by the first measure offered; Mentions sent none.
  expect(computeCalls(server)).toEqual(["degree"]);
}));

test("MT5: Member of names each row's organisations by its MEMBER_OF links", run({}, async (page) => {
  await rankBy(page, "degree");
  await expect(cell(page, "Ash Cole", 2)).toHaveText("Night crew");
  await expect(cell(page, "Bea Lund", 2)).toHaveText("Night crew");
  await expect(cell(page, "Cal Moss", 2)).toHaveText("");
}));

test("MT6: Compare with asks for the second measure itself and shows it beside the first, in the first's order", run({}, async (page, server) => {
  await rankBy(page, "degree", "clique_metric");
  expect(computeCalls(server)).toEqual(["degree", "degree", "clique_metric"]);
  await expect(table(page).locator("thead th")).toHaveText(["Rank", "Item", "Type", "Member of", "Degree", "Clique Metric"]);
  const clique = (W.answers.compute["analyst|clique_metric"] as { values: Record<string, number> }).values;
  expect(await figure(page, "Bea Lund", 4)).toBeCloseTo(clique["r-2"] ?? -1, 3);
  await expect(items(page).first()).toHaveText("Hale, Rowan");
}));

test("MT7: at 20,000 items in view a network measure sends nothing and says why; Mentions still ranks", run({ snapshots: [snapshotOf(1, 20_000, "h")], metrics: { membership: "huge" }, slow: true }, async (page, server) => {
  await fold(page).click();
  await expect(status(page)).toHaveText("This graph is too large to rank here: 20,000 items or more. Narrow it, or save a view of part of it.");
  await expect(table(page)).toHaveCount(0);
  expect(server.metricsCalls).toHaveLength(0);
  await rankBy(page, "mentions");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 20,000 in view");
}));

test("MT8: a reader with investigate alone is offered strength, rarity and Mentions, and told of the right the others need", run({ reader: "investigator" }, async (page, server) => {
  await fold(page).click();
  // Three measures: radios (REQ-006), each labelled (REQ-021).
  await expect(page.locator("#live-metrics-by .govuk-radios__label")).toHaveText(["Connection strength", "Shared-attribute rarity", "Mentions"]);
  await expect(page.locator("#live-metrics-right")).toContainText("You need the right to run analyses");
  await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 20 in view");
  expect(computeCalls(server)).toEqual(["connection-strength"]);
}));

test("MT8b: a network measure refused all the same (the rights read said run_analysis, the route says no) is said in words, nothing ranked", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await opened(page, server);
      await fold(page).click();
      await expect(status(page)).toContainText("You need the right to run analyses");
      await expect(table(page)).toHaveCount(0);
      expect(server.metricsCalls.map((c) => c.path.endsWith("/compute/degree"))).toEqual([true]);
    },
    { snapshots: [metricsSnapshot("investigator")], level: "editor", rightsByReader: [RIGHTS("analyst")], metrics: { readers: ["investigator"] } },
  );
});

test("MT9: two readers of different clearance on one browser: each ranking is that reader's own, nothing of the first kept for the second", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await opened(page, server);
      await rankBy(page, "degree");
      expect(await figure(page, "Cal Moss")).toBe(6);
      await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 21 in view");
      await rankBy(page, "shared_attribute_rarity");
      await expect(items(page).first()).toHaveText("Sealed delivery note");
      await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 10 of 10 in view");
      // The second reader signs in on the same browser: a new session, the same storage.
      await opened(page, server);
      await rankBy(page, "degree");
      expect(await figure(page, "Cal Moss")).toBe(5);
      await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 20 of 20 in view");
      await expect(rows(page).locator("td:first-child")).toHaveText(Array.from({ length: 20 }, (_, i) => String(i + 1)));
      await rankBy(page, "shared_attribute_rarity");
      await expect(page.locator("#live-metrics")).not.toContainText("Sealed delivery note");
      await expect(table(page).locator("caption")).toHaveText("Ranked 1 to 9 of 9 in view");
      await expect(rows(page).locator("td:first-child")).toHaveText(Array.from({ length: 9 }, (_, i) => String(i + 1)));
      expect(server.metricsCalls.map((c) => c.reader)).toEqual(["cleared", "cleared", "analyst", "analyst"]);
    },
    { readers: 2, snapshots: [metricsSnapshot("cleared"), metricsSnapshot("analyst")], level: "editor", rightsByReader: [RIGHTS("cleared"), RIGHTS("analyst")], metrics: { readers: ["cleared", "analyst"] } },
  );
});

test("MT10: an item's button focuses and centres it on the canvas, and the live region names it", run({}, async (page) => {
  await rankBy(page, "degree");
  await items(page).filter({ hasText: "Bea Lund" }).click();
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Bea Lund");
  await expect(page.locator("#live-graph-announce")).toHaveText("Bea Lund, Person, 7 links");
  const canvas = page.getByRole("application", { name: "The case's live graph" });
  const box = await canvas.boundingBox();
  await expect.poll(async () => {
    const [x, y] = ((await canvas.getAttribute("data-focused-screen")) ?? "0,0").split(",").map(Number);
    return Math.abs((x ?? 0) - (box?.width ?? 0) / 2) < 40 && Math.abs((y ?? 0) - (box?.height ?? 0) / 2) < 40;
  }).toBe(true);
}));

test("MT11: a change to the graph after a ranking marks it out of date and sends nothing; Rank brings it up to date", run({}, async (page, server) => {
  await rankBy(page, "degree");
  await expect(rows(page)).toHaveCount(20);
  expect(computeCalls(server)).toEqual(["degree"]);
  server.push({ op: "add", nodes: [nodeOf("x-new", "Person", { name: "New arrival" })], edges: [] });
  await expect(status(page)).toHaveText("Out of date: the graph has changed since this was ranked. Rank again to bring it up to date.");
  await page.waitForTimeout(500);
  expect(computeCalls(server)).toEqual(["degree"]);
  await page.getByRole("button", { name: "Rank", exact: true }).click();
  await expect(status(page)).toHaveText("");
  await expect.poll(() => computeCalls(server)).toEqual(["degree", "degree"]);
}));

test("MT12: a call without the page's anti-forgery token is refused by the page service and never reaches the Conduit", run({}, async (page, server) => {
  const refused = await page.evaluate(async () => (await fetch("/v1/investigations/k-harbour/compute/degree", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status);
  expect(refused).toBe(403);
  expect(server.metricsCalls).toHaveLength(0);
  await rankBy(page, "degree");
  expect(computeCalls(server)).toEqual(["degree"]);
}));

test("MT13: no id of an item in visible text, the live region or an accessible name of the panel", run({}, async (page) => {
  await rankBy(page, "connection_strength", "degree");
  await items(page).first().click();
  const ids = W.nodes.map((n) => n.id);
  const text = (await page.locator("main").innerText()) + (await page.locator("#live-graph-announce").innerText());
  for (const id of ids) expect(text).not.toContain(id);
  const names = await page.locator("#live-metrics").evaluate((root) => [...root.querySelectorAll("*")].flatMap((el) => [el.getAttribute("aria-label") ?? "", el.getAttribute("title") ?? ""]).join(" "));
  for (const id of ids) expect(names).not.toContain(id);
}));

test("MT14: ranked by connection strength, the strength legend says the case's composition and each influencer, and folds", run({}, async (page) => {
  await rankBy(page, "connection_strength");
  const legend = page.locator("#live-metrics-legend");
  await expect(legend).toBeVisible();
  await expect(legend.locator("#live-metrics-composition")).toContainText("Case override");
  await expect(legend.locator("#live-metrics-composition")).toContainText("Composition: rarity plus adds (this case's own)");
  const influencers = legend.getByRole("list", { name: "Strength influencers" });
  await expect(influencers.getByRole("listitem")).toHaveCount(3);
  await expect(influencers).toContainText("Seen on the night shift");
  await expect(legend).toContainText("worked out over what you may see");
  await legend.getByRole("button", { name: "Strength legend" }).click();
  await expect(influencers).toBeHidden();
  await rankBy(page, "degree");
  await expect(legend).toBeHidden();
}));

test("MT16: every call the panel makes is to the page's own origin, and no policy is broken", run({}, async (page, server) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await rankBy(page, "degree", "pagerank");
  await rankBy(page, "connection_strength", "shared_attribute_rarity");
  await expect(rows(page)).not.toHaveCount(0);
  const origin = new URL(server.base).origin;
  expect(asked.filter((url) => /compute|connection-strength|rarity/.test(url)).length).toBeGreaterThanOrEqual(4);
  for (const url of asked) expect(new URL(url).origin).toBe(origin);
}));

test("MT20: A12 on the GOV.UK tree: after the expansion arrives, the relay group ranks first by the Clique Metric and each lower by degree than the principal", run({ membership: "seeded" }, async (page, server) => {
  await expect(page.getByRole("application", { name: "The case's live graph" })).toHaveAttribute("data-drawn-items", "8");
  server.metrics.membership = "main";
  server.push(metricsExpansion("analyst"));
  await expect(page.getByRole("application", { name: "The case's live graph" })).toHaveAttribute("data-drawn-items", "20");
  await rankBy(page, "clique_metric", "degree");
  const relay = W.relay.map((id) => NAMES[id] as string);
  await expect(items(page).nth(5)).toBeVisible();
  expect((await items(page).allTextContents()).slice(0, 6).sort()).toEqual([...relay].sort());
  const principal = await figure(page, "Hale, Rowan", 4);
  for (const name of relay) expect(await figure(page, name, 4)).toBeLessThan(principal);
}));

test("MT21: A8 on the GOV.UK tree: by Mentions the principal subject ranks first, and the affiliated subset is named by its Organisation", run({}, async (page) => {
  await rankBy(page, "mentions");
  await expect(items(page).first()).toHaveText("Hale, Rowan");
  const affiliated = await rows(page).filter({ has: page.locator("td", { hasText: "Night crew" }) }).locator("th").allTextContents();
  expect(affiliated.sort()).toEqual(["Ash Cole", "Bea Lund"]);
}));
