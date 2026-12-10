// Match strictness and its explanation on the case's live graph page, with scripts on (slice GG4i3; scenario RS): the strictness form
// posted through the page's server half, and the explanation asked through the page service's real `/v1` forwarder, both of the fixture
// Conduit (`resolutionConduit.ts`, whose answers and refusals are the real routes' over `resolutionWorld.json`); each reader's own groups
// arrive on the stream's snapshot, as the real `sync` sends them. The keys are three cases of `keyboard/live-graph.spec.ts`; with scripts
// off, `scripts-off/match-strictness.spec.ts`. Only Chromium runs here.
import { expect, test } from "@playwright/test";
import type { BrowserContext, Locator, Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";
import { RESOLUTION_WORLD } from "./resolutionConduit.js";
import type { ResolutionOptions } from "./resolutionConduit.js";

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

const W = RESOLUTION_WORLD;
const RIGHTS = (reader: string): string[] => W.answers.rights[reader]?.rights ?? [];
const BANNER = "Match strictness is now Balanced. 1 group was shown as one, 0 were split, 3 items were affected. Nothing was merged in storage; the matches are a model's and stay inferred until a person confirms them.";

const section = (page: Page): Locator => page.locator("#match-strictness");
const group = (page: Page): Locator => page.locator("#live-graph-panel-group");
const why = (page: Page): Locator => group(page).getByRole("button", { name: "Why are these shown as one?" });
const panel = (page: Page): Locator => page.locator("#live-explain");
const pairs = (page: Page): Locator => panel(page).locator("table.live-explain__pairs > tbody > tr");
const notice = (page: Page): Locator => page.locator("#live-graph-notice");
const explainCalls = (server: LiveServer) => server.resolutionCalls.filter((c) => c.path.includes("/resolution/explain/"));

async function opened(page: Page, server: LiveServer): Promise<void> {
  await openLive(page, server.base);
  await expect(page.locator(READY)).toHaveCount(1);
}
/** Selects an item on the canvas by its row's *Show* in the live Matrix (GG2e2), as the panel then names it. */
async function select(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: `Show ${name} on the graph`, exact: true }).click();
  await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", name);
}

const one = (reader: string, level: "editor" | "viewer", resolution: Partial<ResolutionOptions> = {}) => ({
  level,
  rightsByReader: [RIGHTS(reader)],
  resolution: { readers: [reader], ...resolution },
});
const run = (options: ReturnType<typeof one>, body: (page: Page, server: LiveServer) => Promise<void>) => async ({ page }: { page: Page }) =>
  withLive(assets, async (server) => {
    await opened(page, server);
    await body(page, server);
  }, options);

test("RS20: B9 on the GOV.UK tree: from Strict to Balanced by the form, one PUT, the banner in the answer's figures, the close pair shown as one", run(one("analyst", "editor", { stored: 0.99 }), async (page, server) => {
  await expect(section(page)).toContainText("Match strictness is Strict.");
  await select(page, "Dana Whitlock");
  await expect(group(page)).toHaveText("");
  await expect(why(page)).toHaveCount(0);
  // A GOV.UK radio's label is drawn over its input, so the label is what a pointer presses.
  await page.locator('label[for="strictness-balanced"]').click();
  await expect(page.getByRole("radio", { name: "Balanced" })).toBeChecked();
  await page.getByRole("button", { name: "Change match strictness" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Match strictness is now Balanced." })).toHaveText(BANNER);
  expect(server.resolutionCalls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ threshold: 0.95 }]);
  await expect(page.locator(READY)).toHaveCount(1);
  await expect(section(page)).toContainText("Match strictness is Balanced.");
  await select(page, "Dana Whitlock");
  await expect(group(page)).toContainText("Dana Whitlok");
  await expect(group(page)).toContainText("D. Whitlock");
  await expect(why(page)).toBeVisible();
}));

test("RS21: B10 on the GOV.UK tree: the merged group explained, each comparison's weight in its own row, not only the score", run(one("analyst", "editor"), async (page, server) => {
  await select(page, "Dana Whitlok");
  await why(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(pairs(page)).toHaveCount(2);
  const model = pairs(page).filter({ hasText: "Dana Whitlock" });
  await expect(model.locator(":scope > th")).toHaveText("Dana Whitlock and Dana Whitlok");
  await expect(model).toContainText("the same as");
  await expect(model).toContainText("A model's score: 0.97, model supplier-match-v3, inferred");
  const comparisons = model.locator("table.live-explain__comparisons tbody tr");
  await expect(comparisons).toHaveText([/Given name\s*4\.20/, /Family name\s*2\.90/, /Postcode\s*3\.10/]);
  await expect(model.locator("table.live-explain__comparisons thead th")).toHaveText(["Comparison", "Weight"]);
  expect(explainCalls(server).map((c) => c.path)).toEqual(["/v1/investigations/k-harbour/resolution/explain/p-dana-1"]);
}));

test("RS9: the table: each pair by its labels, the link, the basis, the current setting, and the comparisons as their own table", run(one("analyst", "editor"), async (page) => {
  await select(page, "Dana Whitlock");
  await why(page).click();
  await expect(panel(page).locator("table.live-explain__pairs > thead th")).toHaveText(["Items", "Link", "Basis", "Meets the current setting", "Comparisons"]);
  await expect(panel(page).locator("table.live-explain__pairs > caption")).toHaveText("Each pair of items in this group, and how they were matched");
  // Never the vector joined into one string: one row a comparison.
  await expect(pairs(page).first().locator("table.live-explain__comparisons tbody tr")).toHaveCount(3);
  await expect(pairs(page).first()).not.toContainText("given_name");
}));

test("RS11: a pair a person asserted says so, with no score and no comparisons", run(one("analyst", "editor"), async (page) => {
  await select(page, "D. Whitlock");
  await why(page).click();
  const person = pairs(page).filter({ hasText: "D. Whitlock" });
  await expect(person).toContainText("Asserted by a person");
  await expect(person).toContainText("Holds at every setting: a person's assertion");
  await expect(person).not.toContainText("score");
  await expect(person.locator("table")).toHaveCount(0);
}));

test("RS12: a model's pair is inferred, and nothing the part draws says confirmed", run(one("analyst", "editor"), async (page) => {
  await select(page, "Dana Whitlok");
  await why(page).click();
  await expect(pairs(page).filter({ hasText: "Dana Whitlock" })).toContainText("A model's score: 0.97, model supplier-match-v3, inferred");
  await expect(panel(page)).not.toContainText(/confirmed/i);
  await expect(page.locator("#match-strictness")).not.toContainText(/\bconfirmed\b/i);
}));

test("RS10: a pair whose end the page's store does not hold is left out, never shown redacted", run(one("analyst", "editor", { extraPair: true }), async (page) => {
  await select(page, "Dana Whitlok");
  await why(page).click();
  await expect(pairs(page)).toHaveCount(2);
  await expect(panel(page)).not.toContainText(/unknown|p-not-held|hidden|left out/i);
}));

test("RS13: a group gone since is said as no longer shown as one, the panel closed, never an error to retry", run(one("analyst", "editor"), async (page, server) => {
  await select(page, "Dana Whitlock");
  // Another client moves the case to Strict with no marker reaching this page: the group the page holds is gone at the Conduit.
  server.resolution.stored = 0.99;
  await why(page).click();
  await expect(notice(page)).toHaveText("These are no longer shown as one. The graph has changed since.");
  await expect(panel(page)).toBeHidden();
  // What is shown: the live page also carries GG2f3's hidden *Save a smaller view* section, whose own "Try again" is not this error.
  await expect(page.locator("body")).not.toContainText(/try again/i, { useInnerText: true });
}));

test("RS8: an item in no group is offered no explanation; the group's id comes from the store, never the address or the markup", run(one("viewer", "viewer"), async (page, server) => {
  await select(page, "Northgate Supplies");
  await expect(group(page)).toHaveText("");
  await expect(why(page)).toHaveCount(0);
  // The Inspector's Links in this case name Dana Whitlock as a way to that item, whose address with no script is the live page's
  // `&node=` (PV-GRAPH item 5): that item's own address, not the group's, so it is left out of what is searched. Each such address
  // is first held to exactly the live page and that item's own id, nothing else carried (B1 items 1-4 review, S1).
  const goes = await page.locator("#inspector a[data-inspector-go]").evaluateAll((links) => links.map((a) => [a.textContent ?? "", a.getAttribute("href") ?? ""]));
  expect(goes).toEqual([["Dana Whitlock", "/cases/graph?case=k-harbour&node=p-dana-1"]]);
  const html = await page.evaluate(() => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    for (const a of Array.from(copy.querySelectorAll("#inspector a[data-inspector-go]"))) a.removeAttribute("href");
    copy.querySelector('script[type="application/json"]#page-data')?.remove();
    return copy.outerHTML;
  });
  expect(html).toContain("Dana Whitlock");
  expect(html).not.toContain("p-dana-1");
  expect(new URL(page.url()).searchParams.toString()).toBe("case=k-harbour");
  // A Viewer may ask why: the explanation stands behind the Viewer level.
  await select(page, "Dana Whitlock");
  await expect(group(page)).toContainText("Shown as one with");
  await why(page).click();
  await expect(pairs(page)).toHaveCount(2);
  expect(explainCalls(server).map((c) => c.reader)).toEqual(["viewer"]);
  // The form is an Editor's: none for a Viewer.
  await expect(section(page).locator("form")).toHaveCount(0);
}));

test("RS5: two readers of different clearance: the second reader's page is sent the marker, asks for a fresh snapshot, says so, and is shown no figure", async ({ browser }) => {
  await withLive(
    assets,
    async (server) => {
      const contexts = [await browser.newContext(), await browser.newContext()];
      const first = await (contexts[0] as BrowserContext).newPage();
      const second = await (contexts[1] as BrowserContext).newPage();
      await viaProxy(first.context());
      await viaProxy(second.context());
      await opened(first, server);
      await opened(second, server);
      await select(second, "Dana Whitlock");
      await expect(group(second)).toHaveText("");
      const resyncsBefore = server.streams[1]?.sent.length ?? 0;
      // A GOV.UK radio's label is drawn over its input, so the label is what a pointer presses.
      await first.locator('label[for="strictness-balanced"]').click();
      await expect(first.getByRole("radio", { name: "Balanced" })).toBeChecked();
      await first.getByRole("button", { name: "Change match strictness" }).click();
      await expect(first.getByRole("status").filter({ hasText: "Match strictness is now Balanced." })).toHaveText(BANNER);
      // The second reader: the marker, then their own snapshot, holding their own group (the SECRET record among it).
      await expect(second.locator("#live-graph-notice")).toHaveText("The case's matches have changed, so the graph has been brought up to date.");
      await expect.poll(() => (server.streams[1]?.sent ?? []).slice(resyncsBefore).map((s) => JSON.parse(s) as unknown)).toContainEqual({ last_acknowledged_seq: null });
      await expect(group(second)).toContainText("Dana J. Whitlock");
      await expect(second.locator("body")).not.toContainText(/group was shown as one|items were affected|were split/);
      await expect(group(first)).not.toContainText("Dana J. Whitlock");
      for (const context of contexts) await context.close();
    },
    { readers: 2, levelsByReader: ["editor", "editor"], rightsByReader: [RIGHTS("analyst"), RIGHTS("cleared")], resolution: { readers: ["analyst", "cleared"], stored: 0.99 } },
  );
});

/** The one key the page may keep: the side panels' order (P5: where the reader put the Inspector and Analyse; a layout choice, never an explanation). */
const SIDE_PANEL_ORDER_KEY = "ospreyflow.side-panel-order";
/** Every key the browser holds besides that one, in each storage: an explanation (or anything else) kept there shows. */
const kept = (page: Page): Promise<{ local: string[]; session: string[] }> =>
  page.evaluate((own) => ({ local: Object.keys(localStorage).filter((k) => k !== own), session: Object.keys(sessionStorage) }), SIDE_PANEL_ORDER_KEY);

test("RS14: two readers of different clearance on one browser: each explanation that reader's own, nothing kept in the browser's storage", async ({ page }) => {
  await withLive(
    assets,
    async (server) => {
      await opened(page, server);
      await select(page, "Dana Whitlock");
      await why(page).click();
      await expect(pairs(page)).toHaveCount(3);
      await expect(panel(page)).toContainText("Dana J. Whitlock");
      expect(await kept(page)).toEqual({ local: [], session: [] });
      // The second reader signs in on the same browser: a new session, the same storage.
      await opened(page, server);
      await select(page, "Dana Whitlock");
      await why(page).click();
      await expect(pairs(page)).toHaveCount(2);
      await expect(page.locator("body")).not.toContainText("Dana J. Whitlock");
      expect(await kept(page)).toEqual({ local: [], session: [] });
      expect(explainCalls(server).map((c) => c.reader)).toEqual(["cleared", "analyst"]);
    },
    { readers: 2, levelsByReader: ["editor", "editor"], rightsByReader: [RIGHTS("cleared"), RIGHTS("analyst")], resolution: { readers: ["cleared", "analyst"] } },
  );
});

test("RS15: no id of an item or a group in visible text, the live regions or an accessible name; no policy violation; every call on the page's own origin", run(one("analyst", "editor"), async (page, server) => {
  const origins: string[] = [];
  page.on("request", (request) => origins.push(new URL(request.url()).origin));
  await select(page, "Dana Whitlok");
  await why(page).click();
  await expect(pairs(page)).toHaveCount(2);
  const ids = /p-dana|p-dara|o-northgate|d-order|d-note|s-dana/;
  expect(await page.locator("body").innerText()).not.toMatch(ids);
  for (const region of await page.locator('[role="status"], [aria-live]').all()) expect(await region.innerText()).not.toMatch(ids);
  const names = await page.locator("#live-explain button, #live-graph-panel-group button, #match-strictness input, #match-strictness button").evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.textContent ?? ""}`));
  for (const name of names) expect(name).not.toMatch(ids);
  await expect(panel(page).locator("h2")).toHaveText("Why these are shown as one");
  expect(await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual([]);
  expect(new Set(origins)).toEqual(new Set([server.base]));
}));
