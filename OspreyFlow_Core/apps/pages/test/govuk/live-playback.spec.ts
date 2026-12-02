// Playback of the graph's emergence on the live page, with scripts on (slice GG3i; scenario GW119 to GW125): Play runs the shared clock
// across the window, each item drawn quiet until the clock passes when it was first seen, from one first-seen read; the speed; Pause and
// Back to the start; reduced motion stepped a day at a time; the day said at most once a second; a case with no dated events offered no
// playback. The page's clock is Playwright's fake one (`page.clock`), so each figure is measured, not waited for. Against the real page
// service and forwarder, the fixture stream and the expansion fixture's first-seen route. Synthetic throughout (rule 9).
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { TIMELINE_PLAYBACK_ACTIONS } from "@ospreyflow/glass-shared";

import { OFFERED_TIMELINE_PLAYBACK } from "../../modules/graph/livePlayback.js";
import { NOT_YET_OFFERED, PAGE_REGISTRIES } from "./keyboard/pageRegistries.js";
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

const ID = "pb-41c9-";
// A supplier and an order first seen on 2 March, the pier office on the 10th, and a depot whose one link is undated.
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [nodeOf(`${ID}s`, "Supplier", { name: "Northgate Supplies" }), nodeOf(`${ID}o`, "Order", { name: "Order 4471" }), nodeOf(`${ID}p`, "Location", { name: "Pier office" }), nodeOf(`${ID}x`, "Depot", { name: "East depot" })],
  edges: [edgeOf(`${ID}e1`, `${ID}s`, `${ID}o`), edgeOf(`${ID}e2`, `${ID}o`, `${ID}p`), edgeOf(`${ID}e3`, `${ID}p`, `${ID}x`)],
};
const SEEN = [{ [`${ID}e1`]: "2026-03-02T08:00:00Z", [`${ID}e2`]: "2026-03-10T12:00:00Z" }];
const MARCH = `/cases/graph?case=${CASE}&from=2026-03-01&to=2026-03-31`;
// The window is 1 March to the start of 1 April: 31 days in the clock's 8 seconds at 1 time.
const msToDay = (day: number): number => Math.round(((day - 1) / 31) * 8000);

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const at = async (page: Page): Promise<number> => Date.parse((await canvasOf(page).getAttribute("data-playback-at")) ?? "");
const shown = (page: Page): Promise<string | null> => canvasOf(page).getAttribute("data-playback-shown");

function run(body: (page: Page, server: LiveServer) => Promise<void>, options: { path?: string; seen?: Record<string, string>[]; reduced?: boolean } = {}) {
  return async ({ page }: { page: Page }) => {
    if (options.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install({ time: new Date("2026-11-29T10:00:00Z") });
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base, options.path ?? MARCH);
        await expect(page.locator(READY)).toHaveCount(1);
        await body(page, server);
      },
      { snapshots: [SNAPSHOT], world: { around: {}, firstSeen: options.seen ?? SEEN } },
    );
  };
}

/** Presses the one Play and Pause button by its key, whichever it says now. */
async function play(page: Page): Promise<void> {
  await page.locator('#live-graph-playback button[data-action="play"]').focus();
  await page.keyboard.press("Enter");
}

test.describe("playback on the live graph", () => {
  test("GW119: the pier office drawn quiet until the clock passes the 10th, drawn after; one first-seen read however long it plays", run(async (page, server) => {
    await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
    const readsBefore = server.writes.filter((w) => w.path === "/v1/analytics/first-seen").length;
    await page.clock.pauseAt(new Date("2026-11-29T10:01:00Z"));
    await play(page);
    await page.clock.runFor(msToDay(5));
    // On about the 5th: the supplier and the order, not the pier office, nor the depot (undated).
    await expect.poll(() => shown(page)).toBe("2");
    await page.clock.runFor(msToDay(12) - msToDay(5));
    await expect.poll(() => shown(page)).toBe("3");
    await page.clock.runFor(8000);
    await expect.poll(() => shown(page)).toBe("3");
    expect(server.writes.filter((w) => w.path === "/v1/analytics/first-seen")).toHaveLength(readsBefore);
    await expect(page.getByRole("button", { name: "Play" })).toHaveAttribute("aria-pressed", "false");
  }));

  test("GW120: at 8 times the clock runs eight times as fast as at 1 time", run(async (page) => {
    await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
    await page.clock.pauseAt(new Date("2026-11-29T10:01:00Z"));
    const from = Date.parse("2026-03-01T00:00:00Z");
    await play(page);
    await page.clock.runFor(2000);
    await play(page);
    const slow = (await at(page)) - from;
    await page.getByRole("button", { name: "Back to the start" }).focus();
    await page.keyboard.press("Enter");
    // Batch 2 (REQ-006): five speeds, radios.
    await page.getByRole("radio", { name: "8 times" }).check();
    await play(page);
    await page.clock.runFor(250);
    await play(page);
    const fast = (await at(page)) - from;
    expect(slow).toBeGreaterThan(0);
    expect(Math.abs(fast - slow) / slow).toBeLessThan(0.1);
  }));

  test("GW121: Pause stops the clock; Back to the start puts it at the window's first day, everything drawn quiet", run(async (page) => {
    await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
    await page.clock.pauseAt(new Date("2026-11-29T10:01:00Z"));
    await play(page);
    await page.clock.runFor(3000);
    await play(page);
    const paused = await at(page);
    await page.clock.runFor(3000);
    expect(await at(page)).toBe(paused);
    await page.getByRole("button", { name: "Back to the start" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-playback-at", "2026-03-01T00:00:00.000Z");
    await expect(canvasOf(page)).toHaveAttribute("data-playback-shown", "0");
  }));

  test("GW122: with reduced motion nothing runs on its own; each press of Play steps a day", run(
    async (page) => {
      await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
      await page.clock.pauseAt(new Date("2026-11-29T10:01:00Z"));
      await play(page);
      await expect(canvasOf(page)).toHaveAttribute("data-playback-at", "2026-03-02T00:00:00.000Z");
      await page.clock.runFor(5000);
      await expect(canvasOf(page)).toHaveAttribute("data-playback-at", "2026-03-02T00:00:00.000Z");
      await play(page);
      await expect(canvasOf(page)).toHaveAttribute("data-playback-at", "2026-03-03T00:00:00.000Z");
    },
    { reduced: true },
  ));

  test("GW123: the live region says the clock's day at most once a second", run(async (page) => {
    await expect(canvasOf(page)).toHaveAttribute("data-playback", "ready");
    await page.evaluate(() => {
      const box = document.getElementById("live-graph-playback-at") as HTMLElement;
      (window as unknown as { said: string[] }).said = [];
      new MutationObserver(() => (window as unknown as { said: string[] }).said.push(box.textContent ?? "")).observe(box, { childList: true, characterData: true, subtree: true });
    });
    await page.clock.pauseAt(new Date("2026-11-29T10:01:00Z"));
    await play(page);
    await page.clock.runFor(3000);
    const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    expect(said.length).toBeGreaterThan(0);
    expect(said.length).toBeLessThanOrEqual(4);
    expect(said[0]).toMatch(/^The clock is at \d{1,2} March 2026\.$/);
  }));

  test("GW124: a case with no dated events says so and offers no playback", run(
    async (page) => {
      await expect(canvasOf(page)).toHaveAttribute("data-playback", "none");
      await expect(page.locator("#live-graph-playback-none")).toHaveText("This case has no dated events, so there is nothing to play.");
      await expect(page.locator("#live-graph-playback")).toBeHidden();
    },
    { path: `/cases/graph?case=${CASE}`, seen: [{}] },
  ));

  test("GW125: the playback ids offered are the registry's, and every other id of it is listed as not yet offered", () => {
    expect([...OFFERED_TIMELINE_PLAYBACK]).toEqual(["toggle-playback-advances-the-clock", "no-dated-events-says-so-and-offers-no-brush-or-playback"]);
    expect(PAGE_REGISTRIES).toContain("TIMELINE_PLAYBACK_ACTIONS");
    const listed = NOT_YET_OFFERED.filter((row) => row.registry === "TIMELINE_PLAYBACK_ACTIONS").map((row) => row.id);
    expect([...listed, ...OFFERED_TIMELINE_PLAYBACK].sort()).toEqual([...TIMELINE_PLAYBACK_ACTIONS].sort());
  });
});
