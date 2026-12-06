// Finding and folding groups on the live graph, with scripts on (slice GG2g3; scenario GW82 to GW89): *Communities* finds groups of
// closely linked items in a Web Worker loaded from the page's own origin (the shared `findCommunities`, moved to `glass-shared` from the
// workspace, I11), over this reader's own stream-fed graph alone; each group is listed with its fold button, `g` folds and opens the
// focused item's group, Collapse all and Expand all fold every group, and Clustered bubbles may group by community. Nothing is sent.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { GROUP_LIVE_ACTIONS, NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
  // Every policy violation the page meets is kept, so a case can say there was none.
  await context.addInitScript(() => {
    (window as unknown as { __violations: string[] }).__violations = [];
    document.addEventListener("securitypolicyviolation", (event) => (window as unknown as { __violations: string[] }).__violations.push(event.violatedDirective));
  });
});

/** Two tight triangles joined by one link: two groups of three, the first with Hale, Rowan in it. */
const TWO = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf("a", "Person", { family_name: "Hale", given_names: "Rowan" }),
    nodeOf("b", "Person", { name: "Morning Star" }),
    nodeOf("c", "Person", { name: "North quay" }),
    nodeOf("d", "Vehicle", { name: "White van" }),
    nodeOf("e", "Vehicle", { name: "Night crew" }),
    nodeOf("f", "Vehicle", { name: "Lone caller" }),
  ],
  edges: [edgeOf("ab", "a", "b"), edgeOf("bc", "b", "c"), edgeOf("ca", "c", "a"), edgeOf("de", "d", "e"), edgeOf("ef", "e", "f"), edgeOf("fd", "f", "d"), edgeOf("cd", "c", "d")],
};
/** One tight triangle, for a second reader who may see less. */
const ONE = { seq: 1, op: "snapshot", withheld: false, nodes: TWO.nodes.slice(3), edges: TWO.edges.slice(3, 6) };

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const groups = (page: Page): Locator => page.getByRole("list", { name: "Groups" }).getByRole("listitem");

function run(body: (page: Page, server: LiveServer) => Promise<void>) {
  return async ({ page }: { page: Page }) => {
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await body(page, server);
      },
      { snapshots: [TWO], level: "editor" },
    );
  };
}

async function findGroups(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Communities" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(groups(page)).toHaveCount(2);
}

test.describe("groups on the live graph", () => {
  test("GW82: Communities, by keyboard, finds the groups in a worker from the page's own origin and lists each with what it holds", run(async (page, server) => {
    await findGroups(page);
    const workers = page.workers();
    expect(workers).toHaveLength(1);
    expect(workers[0]!.url().startsWith(`${server.base}/assets/pages/`)).toBe(true);
    // The groups were found in the worker, not on the page's main thread.
    expect(await workers[0]!.evaluate(() => (self as unknown as { answered?: number }).answered ?? 0)).toBe(1);
    await expect(groups(page).first()).toContainText("Group of 3 nodes");
    await expect(canvasOf(page)).toHaveAttribute("data-groups", "2");
  }));

  test("GW83: g on a focused item folds its group into one item and opens it again; the other group is untouched", run(async (page) => {
    await findGroups(page);
    await canvasOf(page).focus();
    await expect(page.locator("#graph")).toHaveAttribute("data-selected-name", "Hale, Rowan");
    await page.keyboard.press("g");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "1");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-items", "2");
    // Hale, Rowan's own group (the first listed: Person 3) is the one folded.
    await expect(groups(page).first().getByRole("button")).toHaveText(/^Open Group of 3 nodes: Person 3$/);
    await expect(groups(page).nth(1).getByRole("button")).toHaveText(/^Fold /);
    await page.keyboard.press("g");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "0");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-items", "0");
  }));

  test("GW83: a folded group whose stand-in the stream takes away keeps a stand-in and counts only what is left (GRAPH1 review)", run(async (page, server) => {
    await findGroups(page);
    await canvasOf(page).focus();
    await page.keyboard.press("g");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-items", "2");
    // North quay (c) has the most links in the group, so it stands in for it; the stream takes it away.
    server.push({ op: "remove", node_ids: ["c"], edge_ids: ["bc", "ca", "cd"] });
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "5");
    await expect(canvasOf(page)).toHaveAttribute("data-hidden-items", "1");
    await expect(groups(page).first().getByRole("button")).toHaveText(/^Open Group of 2 nodes/);
  }));

  test("GW84: each group's fold button, and Collapse all and Expand all, by keyboard", run(async (page) => {
    await findGroups(page);
    const fold = groups(page).nth(1).getByRole("button", { name: /^Fold / });
    await fold.focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "1");
    await expect(groups(page).nth(1).getByRole("button", { name: /^Open / })).toBeFocused();
    await page.getByRole("button", { name: "Collapse all" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "2");
    await page.getByRole("button", { name: "Expand all" }).focus();
    await page.keyboard.press("Enter");
    await expect(canvasOf(page)).toHaveAttribute("data-folded", "0");
  }));

  test("GW85: the worker loads under the page's own policy: no policy violation, never a blob: address", run(async (page) => {
    await findGroups(page);
    for (const worker of page.workers()) expect(worker.url().startsWith("blob:")).toBe(false);
    expect(await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual([]);
  }));

  test("GW86: two readers of different clearance each find groups over their own stream's graph alone", async ({ browser }) => {
    await withLive(
      assets,
      async ({ base }) => {
        const alex = await (await browser.newContext()).newPage();
        const casey = await (await browser.newContext()).newPage();
        for (const p of [alex, casey]) await viaProxy(p.context());
        await openLive(alex, base);
        await expect(alex.locator(READY)).toHaveCount(1);
        await openLive(casey, base);
        await expect(casey.locator(READY)).toHaveCount(1);
        for (const p of [alex, casey]) {
          const button = p.getByRole("button", { name: "Communities" });
          await button.focus();
          await p.keyboard.press("Enter");
        }
        await expect(groups(alex)).toHaveCount(2);
        await expect(groups(casey)).toHaveCount(1);
        await expect(groups(casey).first()).toContainText("Group of 3 nodes: Vehicle 3");
        await alex.context().close();
        await casey.context().close();
      },
      { readers: 2, snapshots: [TWO, ONE], level: "editor" },
    );
  });

  test("GW87: Clustered bubbles groups by entity type, and by community once Bubbles by says so", run(async (page) => {
    const layout = page.getByRole("combobox", { name: "Layout" });
    await layout.selectOption("bubbles");
    // Batch 2 (REQ-006): two choices, radios.
    const by = page.getByRole("group", { name: "Bubbles by" });
    await expect(by).toBeVisible();
    await expect(page.getByRole("list", { name: "Bubbles" }).getByRole("listitem")).toHaveText(["Person (3)", "Vehicle (3)"]);
    await by.getByRole("radio", { name: "Community" }).check();
    await expect(page.getByRole("list", { name: "Bubbles" }).getByRole("listitem")).toHaveText(["Community 1 (3)", "Community 2 (3)"]);
  }));

  test("GW88: nothing is sent: finding, folding and opening groups write nothing", run(async (page, server) => {
    await findGroups(page);
    await canvasOf(page).focus();
    await page.keyboard.press("g");
    await page.getByRole("button", { name: "Collapse all" }).click();
    expect(server.writes.filter((w) => w.method !== "GET" && !w.path.endsWith("/expand/preview") && w.path !== "/v1/analytics/first-seen")).toEqual([]); // the first-seen read is a read (GRAPH2 review)
    expect(server.caseCalls.filter((c) => c.method !== "GET" && c.url.startsWith("/v1/investigations"))).toEqual([]);
  }));

  test("GW89: the group ids are offered on the page, each proved by keys alone in the keyboard folder, none left in the not-offered list", () => {
    expect([...GROUP_LIVE_ACTIONS].sort()).toEqual(["box-fold-button-by-keyboard", "collapse-all-and-expand-all-by-keyboard", "communities-button-by-keyboard", "g-folds-and-opens-the-focused-nodes-group", "layout-menu-chooses-clustered-bubbles-and-what-they-group-by"]);
    for (const id of GROUP_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS as readonly string[]).toContain(id);
      expect(OFFERED_LIVE_ACTIONS as readonly string[]).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });
});
