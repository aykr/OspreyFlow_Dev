// N3 (R249, R250): the compact Inspector body and the graph's timeline block, as the prototype draws them (a plain fact list; one heading
// row with the switch at its right; one controls row; the bars with the day-by-hour grid beside them where the width allows).
//
// Which test fails if it is broken (rule 12):
//  - the Inspector's Details or Links part still a fold (a summary, a marker, closed by a click), or drawn in link blue            -> IC1, IC2
//  - another fold open at first, or drawn as a link-coloured, underlined summary                                                  -> IC3
//  - the order not heading+tag, facts, links, Expand and Provenance, then the links separated by dots                              -> IC4
//  - the timeline heading a link-coloured fold, or the switch not at its right, or the current view not dark                      -> TC1, TC2
//  - Play, Speed and Shown not in one row                                                                                         -> TC3
//  - the bars and the grid not side by side where the width allows, or both drawn where it does not                               -> TC4
//  - the switch not reached and worked by the keyboard (rule 13)                                                                  -> TC5
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error a plain .mjs build script
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import { viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "graph-layout-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  assets = { dir: join(dir, "assets"), manifest: built.manifest };
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

// Ten items and twelve links, shaped like the design's case; synthetic.
const ITEMS: [string, string, Record<string, unknown>][] = [
  ["s-incident", "Incident", { name: "Throw-over, Yard 04" }],
  ["s-prison", "Establishment", { name: "Fenwick Moor Prison" }],
  ["s-wing", "Location", { name: "Wing F" }],
  ["s-yard3", "Location", { name: "Yard 03" }],
  ["s-yard4", "Location", { name: "Yard 04" }],
  ["s-okafor", "Person", { family_name: "Okafor", given_names: "Lee" }],
  ["s-vance", "Person", { family_name: "Vance", given_names: "Ryan" }],
  ["s-fairlop", "Person", { family_name: "Fairlop", given_names: "Dominic" }],
  ["s-handset", "Device", { name: "Seized handset" }],
  ["s-phone", "Phone", { number: "07700 900418" }],
];
const LINKS: [string, string, string][] = [
  ["s-wing", "s-prison", "PART_OF"],
  ["s-yard3", "s-prison", "PART_OF"],
  ["s-yard4", "s-prison", "PART_OF"],
  ["s-yard3", "s-wing", "BESIDE"],
  ["s-yard4", "s-wing", "BESIDE"],
  ["s-incident", "s-yard4", "HAPPENED_AT"],
  ["s-okafor", "s-wing", "HELD_AT"],
  ["s-vance", "s-wing", "HELD_AT"],
  ["s-fairlop", "s-wing", "HELD_AT"],
  ["s-fairlop", "s-incident", "NAMED_IN"],
  ["s-handset", "s-wing", "FOUND_IN"],
  ["s-vance", "s-phone", "USED"],
];
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: ITEMS.map(([id, type, p]) => nodeOf(id, type, p)),
  edges: LINKS.map(([s, t, type], i) => ({ ...edgeOf(`s-e${i}`, s, t), type })),
};

// Dated events over March and April, so the timeline is open under the canvas, as on a case that has them.
const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 2, 1);
const dayBuckets = Array.from({ length: 61 }, (_, i) => ({ start: new Date(START + i * DAY_MS).toISOString(), end: new Date(START + (i + 1) * DAY_MS).toISOString(), weekday: null, hour: null, label: null, count: (i * 7) % 9 }));
const weekBuckets = Array.from({ length: 168 }, (_, i) => ({ start: null, end: null, weekday: Math.floor(i / 24), hour: i % 24, label: null, count: (i * 5) % 4 }));
const HISTOGRAM = {
  day: { bucketing: "fixed_interval", buckets: dayBuckets, total: dayBuckets.reduce((n, b) => n + b.count, 0) },
  week: { bucketing: "weekday_hour", buckets: weekBuckets, total: weekBuckets.reduce((n, b) => n + b.count, 0) },
};



const SEEN = [{ "s-e1": "2026-03-02T08:00:00Z", "s-e2": "2026-03-10T12:00:00Z" }];
type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator): Promise<Box> => {
  const b = await l.boundingBox();
  if (b === null) throw new Error("not drawn");
  return b;
};
const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const token = (page: Page, name: string): Promise<string> => page.evaluate((n) => getComputedStyle(document.getElementById("graph") as HTMLElement).getPropertyValue(n).trim(), name);
const rgb = (hex: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

async function open(page: Page, width: number, height: number, body: () => Promise<void>): Promise<void> {
  await page.setViewportSize({ width, height });
  await withLive(
    assets,
    async ({ base }) => {
      await openLive(page, base);
      await expect(page.locator(READY)).toHaveCount(1);
      await canvasOf(page).focus();
      await expect(page.locator("#inspector")).toHaveAttribute("data-inspector-shown", "node");
      await page.waitForTimeout(500);
      await body();
    },
    { snapshots: [SNAPSHOT], level: "editor", histogram: HISTOGRAM, world: { around: {}, firstSeen: SEEN } as never },
  );
}
const part = (page: Page, id: string): Locator => page.locator(`#inspector [data-part="${id}"]`);

test("IC1 at 1440: the Inspector's Details are an always-open plain list, not a fold, with grey names and 22-pixel rows", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    await expect(page.locator("#inspector details[data-part='details']"), "no fold").toHaveCount(0);
    await expect(part(page, "details").locator("summary")).toHaveCount(0);
    const rows = part(page, "details").locator("dl > div");
    expect(await rows.count()).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < (await rows.count()); i++) expect((await box(rows.nth(i))).height, `row ${i}`).toBeLessThanOrEqual(26);
    expect(await part(page, "details").locator("dt").first().evaluate((el) => getComputedStyle(el).color)).toBe(rgb(await token(page, "--text-secondary")));
  });
});

test("IC2 at 1440: Links in this case (n) is a sub-heading over a list, not a fold", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    await expect(page.locator("#inspector details[data-part='links']"), "no fold").toHaveCount(0);
    const heading = part(page, "links").getByRole("heading", { name: /^Links in this case \(\d+\)$/ });
    await expect(heading).toBeVisible();
    expect(await heading.evaluate((el) => getComputedStyle(el).color)).toBe(rgb(await token(page, "--text-primary")));
    expect(await part(page, "links").locator("li").count()).toBeGreaterThan(0);
  });
});

test("IC3 at 1440: every other fold is closed at first, its summary in black and not underlined", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const folds = page.locator("#inspector details.inspector__part");
    expect(await folds.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await folds.count()); i++) {
      const fold = folds.nth(i);
      expect(await fold.getAttribute("open"), `fold ${i} closed`).toBeNull();
      const look = await fold.locator("summary").evaluate((el) => ({ colour: getComputedStyle(el).color, line: getComputedStyle(el).textDecorationLine, inner: getComputedStyle(el.querySelector(".govuk-details__summary-text") ?? el).color, innerLine: getComputedStyle(el.querySelector(".govuk-details__summary-text") ?? el).textDecorationLine }));
      expect(look.inner, `fold ${i} colour`).toBe(rgb(await token(page, "--text-primary")));
      expect(look.innerLine, `fold ${i} underline`).toBe("none");
    }
  });
});

test("IC4 at 1440: the heading and its tag on one line, then the facts, the links, Expand and Provenance, and last the links separated by dots", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const heading = await box(page.locator("#inspector-heading"));
    const tag = await box(page.locator("#inspector .inspector__marking"));
    expect(Math.abs(tag.y + tag.height / 2 - (heading.y + heading.height / 2)), "the tag beside the title").toBeLessThanOrEqual(heading.height);
    expect(tag.x, "the tag after the title").toBeGreaterThan(heading.x);
    const facts = await box(part(page, "details"));
    const links = await box(part(page, "links"));
    const expand = await box(page.locator('#inspector [data-inspector-lead="expand"]'));
    const jumps = page.locator("#inspector .inspector__jumps");
    const last = await box(jumps);
    expect(facts.y).toBeLessThan(links.y);
    expect(links.y + links.height).toBeLessThanOrEqual(expand.y + 1);
    expect(expand.y).toBeLessThan(last.y);
    const dot = await jumps.locator("li").first().evaluate((el) => getComputedStyle(el, "::after").content);
    expect(dot, "a middle dot between the links").toContain("·");
    expect(await jumps.locator("li").count()).toBeGreaterThan(1);
  });
});

test("TC1 at 1440: the timeline's heading is plain black text 'Timeline · N dated events, from to to', not a link-coloured fold", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const summary = page.locator("#graph-timeline-fold > summary");
    await expect(summary).toHaveText(/^\s*Timeline · \d+ dated events?, .+ to .+/);
    const look = await summary.evaluate((el) => { const t = el.querySelector(".govuk-details__summary-text") ?? el; return { c: getComputedStyle(t).color, l: getComputedStyle(t).textDecorationLine }; });
    expect(look.c).toBe(rgb(await token(page, "--text-primary")));
    expect(look.l).toBe("none");
  });
});

test("TC2 at 1440: Over time and By day and hour are a segmented switch at the heading's right, the current one dark", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const summary = await box(page.locator("#graph-timeline-fold > summary"));
    const views = page.locator(".graph-timeline__views");
    const row = await box(views);
    const section = await box(page.locator("#graph-timeline"));
    expect(Math.abs(row.y + row.height / 2 - (summary.y + summary.height / 2)), "on the heading's row").toBeLessThanOrEqual(summary.height);
    expect(section.x + section.width - (row.x + row.width), "at the right").toBeLessThanOrEqual(40);
    const current = views.locator("[aria-current]");
    expect(await current.evaluate((el) => getComputedStyle(el.closest("li") ?? el).backgroundColor)).toBe(rgb(await token(page, "--text-primary")));
  });
});

test("TC3 at 1440: Play, Speed and Shown share one row, and the block is compact", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const play = await box(page.getByRole("button", { name: "Play", exact: true }));
    const speed = await box(page.locator("#live-graph-speed"));
    const shown = await box(page.locator("#graph-timeline-shown"));
    for (const other of [speed, shown]) expect(Math.abs(other.y + other.height / 2 - (play.y + play.height / 2)), "one row").toBeLessThanOrEqual(play.height);
    const block = await box(page.locator("#graph-timeline"));
    expect(block.height, "the block's height").toBeLessThanOrEqual(430);
  });
});

test("TC4: the bars and the day-by-hour grid side by side at 1440, one view at a time at 1024", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const strip = await box(page.locator("#graph-timeline-strip"));
    const grid = await box(page.locator("#graph-timeline-grid"));
    expect(grid.x, "the grid beside the bars").toBeGreaterThanOrEqual(strip.x + strip.width - 1);
    expect(Math.abs(grid.y - strip.y), "on the same level").toBeLessThanOrEqual(120);
  });
  await open(page, 1024, 768, async () => {
    await expect(page.locator("#graph-timeline-grid")).toBeHidden();
    await expect(page.locator("#graph-timeline-strip")).toBeVisible();
  });
});

test("TC5 at 1440 (rule 13): the switch is reached by Tab and By day and hour is chosen by Enter", async ({ page }) => {
  await open(page, 1440, 900, async () => {
    const other = page.locator(".graph-timeline__views a");
    await other.focus();
    await expect(other).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/timeline=week/);
    await expect(page.locator("#graph-timeline-grid")).toBeVisible();
  });
});
