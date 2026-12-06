// A person's own same-as decisions on the live graph's GOV.UK page, with scripts on (slice GG2h3; ADR-080; scenario GW160 to GW169):
// *Link as the same* and *Mark as not the same* on two selected items, and *Confirm as the same* and *Mark as not the same* from a same-as
// link's menu, each asking why before it sends one `POST …/resolution/link` or `…/split` through the page service's forwarder. Against
// the real page service and forwarder, the fixture stream and the manual fixture (`manualResolutionConduit.ts`), whose every body is the
// real route's. Synthetic throughout (rule 9): a supplier's contacts.
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS, LINK_MENU_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, OFFERED_LINK_MENU_ACTIONS, RESOLVE_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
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
});

/** Ids no word could hold by chance. */
const ID = "itm-3e9b-";
const DANA = `${ID}dana`;
const DW = `${ID}dw`;
const NORTH = `${ID}north`;
const SECRET = `${ID}secret`;
const SAME = `${ID}same`;
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf(DANA, "Person", { name: "Dana Whitlock" }),
    nodeOf(DW, "Person", { name: "D. Whitlock" }),
    nodeOf(NORTH, "Organisation", { name: "Northgate Supplies" }),
  ],
  edges: [
    { ...edgeOf(SAME, DANA, DW), type: "SAME_AS", provenance: { state: "inferred", sources: [], first_seen: "2026-01-01T00:00:00Z" } },
    { ...edgeOf(`${ID}e1`, DANA, NORTH), type: "WORKS_FOR" },
  ],
};
/** What a fresh sync sends after a write: the two shown as one (a stand-in drawn in their place). */
const AFTER = { ...SNAPSHOT, nodes: [SNAPSHOT.nodes[0], SNAPSHOT.nodes[2]], edges: [SNAPSHOT.edges[1]] };
const REASON = "Same passport number (synthetic)";

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const label = (page: Page): Locator => page.locator("#live-graph-panel-label");
const notice = (page: Page): Locator => page.locator("#live-graph-notice");
const box = (page: Page): Locator => page.locator("#live-graph-resolve");
const reason = (page: Page): Locator => page.getByLabel("Why? (required, kept with the change, up to 1,000 characters)");
const problem = (page: Page): Locator => page.locator("#live-graph-resolve-problem");

/** Walks every item with Ctrl+Shift+arrow until the named one has the focus. */
async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    if ((await label(page).textContent()) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

/** Dana Whitlock and D. Whitlock selected, by Space. */
async function selectThePair(page: Page): Promise<void> {
  await canvasOf(page).focus();
  await walkTo(page, "Dana Whitlock");
  await expect(page.locator("#live-graph-selection-count")).toHaveText("1 selected");
  await walkTo(page, "D. Whitlock");
  await page.keyboard.press(" ");
  await expect(page.locator("#live-graph-selection-count")).toHaveText("2 selected");
}

/** The selection's menu by the backslash, then the named entry by the arrows and Enter. */
async function fromTheMenu(page: Page, says: string): Promise<void> {
  await page.keyboard.press("\\");
  const item = page.getByRole("menuitem", { name: says });
  await expect(item).toBeVisible();
  await item.focus();
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeVisible();
  await expect(reason(page)).toBeFocused();
}

/** The same-as link reached by L from Dana Whitlock, and its menu by the backslash. */
async function linkMenu(page: Page): Promise<void> {
  await canvasOf(page).focus();
  await walkTo(page, "Dana Whitlock");
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("l");
    if (((await page.locator("#live-graph-announce").textContent()) ?? "").startsWith("Same as")) break;
  }
  await expect(page.locator("#live-graph-announce")).toHaveText(/^Same as, from /);
  await page.keyboard.press("\\");
  await expect(page.locator("#live-graph-link-menu")).toBeVisible();
  await expect(page.locator("#live-graph-link-menu-heading")).toHaveText("The same-as link between Dana Whitlock and D. Whitlock");
}

type Body = (page: Page, server: LiveServer, sent: string[]) => Promise<void>;
const RESOLVER = { level: "editor" as const, rights: ["investigate", "resolve_entities"] };

function run(body: Body, options: { level?: "viewer" | "editor"; rights?: string[] } = RESOLVER) {
  return async ({ page }: { page: Page }) => {
    const sent: string[] = [];
    page.on("request", (request) => sent.push(`${request.method()} ${new URL(request.url()).pathname} ${request.postData() ?? ""}`));
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await body(page, server, sent);
      },
      { snapshots: [SNAPSHOT], level: options.level ?? "editor", rights: options.rights ?? RESOLVER.rights, manual: { hidden: [SECRET], after: [AFTER] } },
    );
  };
}
const writes = (sent: string[]): string[] => sent.filter((line) => line.includes("/resolution/"));
/** The fresh syncs the page asked for after its first (the first frame of a connection is one too). */
const resyncs = (server: LiveServer): number => -1 + (server.streams[0]?.sent ?? []).filter((frame) => /"last_acknowledged_seq":null/.test(frame)).length;

test.describe("a person's own same-as decisions on the live graph", () => {
  test("GW160: two selected, the menu offers Mark as not the same and never Link as the same (the board's, C-2309); a reason: one POST of exactly the pair and the reason, then the case's fresh sync", run(async (page, server, sent) => {
    await selectThePair(page);
    await page.keyboard.press("\\");
    await expect(page.getByRole("menu").first()).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Link as the same" })).toHaveCount(0);
    await expect(page.locator("#live-graph-selection").getByRole("button", { name: "Link as the same" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await fromTheMenu(page, "Mark as not the same");
    await expect(page.locator("#live-graph-resolve-pair")).toHaveText("Dana Whitlock and D. Whitlock");
    await reason(page).fill(`  ${REASON} `);
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("Marked Dana Whitlock and D. Whitlock as not the same. The graph is brought up to date from the case.");
    expect(server.manualCalls.map((c) => [c.route, c.status])).toEqual([["split", 200]]);
    // The body equals the pair and the trimmed reason: the route takes a reason, so it is asserted whole.
    expect(server.manualCalls[0]?.body).toEqual({ node_a: DANA, node_b: DW, reason: REASON });
    expect(writes(sent)).toHaveLength(1);
    // The route's marker on the stream asks for this reader's fresh sync.
    await expect.poll(() => resyncs(server)).toBe(1);
  }));

  test("GW161: no reason is said on the box, and nothing is sent", run(async (page, server) => {
    await selectThePair(page);
    await fromTheMenu(page, "Mark as not the same");
    await reason(page).fill("   ");
    await page.keyboard.press("Enter");
    await expect(problem(page)).toHaveText("Say why before marking them as not the same.");
    await expect(box(page)).toBeVisible();
    expect(server.manualCalls).toEqual([]);
  }));

  test("GW162: a reason of 1,001 characters is said on the box, and nothing is sent", run(async (page, server) => {
    await selectThePair(page);
    await fromTheMenu(page, "Mark as not the same");
    await reason(page).fill("x".repeat(1001));
    await page.keyboard.press("Enter");
    await expect(problem(page)).toHaveText("Say why in 1,000 characters or fewer.");
    expect(server.manualCalls).toEqual([]);
  }));

  test("GW163: a same-as link's menu, Confirm as the same: one POST …/resolution/link of its two ends, with the reason", run(async (page, server, sent) => {
    await linkMenu(page);
    await page.getByRole("menuitem", { name: "Confirm as the same" }).focus();
    await page.keyboard.press("Enter");
    await expect(reason(page)).toBeFocused();
    await reason(page).fill(REASON);
    await page.getByRole("button", { name: "Confirm as the same" }).focus();
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText(/^Linked Dana Whitlock and D\. Whitlock as the same\./);
    expect(server.manualCalls.map((c) => [c.route, c.body])).toEqual([["link", { node_a: DANA, node_b: DW, reason: REASON }]]);
    // Not the inferred node's confirm, a different thing.
    expect(sent.filter((line) => /\/confirm\b/.test(line))).toEqual([]);
  }));

  test("GW164: Mark as not the same from the link's menu sends one split, and the case's fresh sync follows", run(async (page, server) => {
    await linkMenu(page);
    await page.getByRole("menuitem", { name: "Mark as not the same" }).focus();
    await page.keyboard.press("Enter");
    await reason(page).fill("Different dates of birth (synthetic)");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText(/^Marked Dana Whitlock and D\. Whitlock as not the same\./);
    expect(server.manualCalls.map((c) => [c.route, c.status])).toEqual([["split", 200]]);
    await expect.poll(() => resyncs(server)).toBe(1);
  }));

  test("GW165: Escape in the reason box sends nothing, and the focus is back on the canvas at the link", run(async (page, server) => {
    await linkMenu(page);
    await page.getByRole("menuitem", { name: "Confirm as the same" }).focus();
    await page.keyboard.press("Enter");
    await reason(page).fill(REASON);
    await page.keyboard.press("Escape");
    await expect(box(page)).toBeHidden();
    await expect(canvasOf(page)).toBeFocused();
    await expect(canvasOf(page)).not.toHaveAttribute("data-link", "");
    expect(server.manualCalls).toEqual([]);
  }));

  const others: [string, { level: "viewer" | "editor"; rights: string[] }][] = [
    ["a Viewer holding resolve_entities", { level: "viewer", rights: ["investigate", "resolve_entities"] }],
    ["an Editor without resolve_entities", { level: "editor", rights: ["investigate", "edit_graph"] }],
  ];
  for (const [who, options] of others) {
    test(`GW166: ${who} is offered no entry; a post made by hand is the route's 403`, run(async (page, server) => {
      await selectThePair(page);
      await page.keyboard.press("\\");
      await expect(page.getByRole("menu").first()).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Link as the same" })).toHaveCount(0);
      await expect(page.getByRole("menuitem", { name: "Mark as not the same" })).toHaveCount(0);
      await expect(page.locator("#live-graph-selection").getByRole("button", { name: "Link as the same" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      // The same-as link's menu does not open for them: the backslash is the item's own menu.
      await linkMenuRefused(page);
      const status = await handPost(page, "link", { node_a: DANA, node_b: DW, reason: REASON });
      expect(status).toBe(403);
      expect(server.manualCalls.map((c) => c.status)).toEqual([403]);
    }, options));
  }

  test("GW167: a link naming an item this reader may not see is the route's one 422, the answer to a pair with no link (C-2309: Confirm alone)", run(async (page, server) => {
    const status = await handPost(page, "link", { node_a: DANA, node_b: SECRET, reason: REASON });
    expect(status).toBe(422);
    expect(server.manualCalls.map((c) => [c.status, c.body])).toEqual([[422, { node_a: DANA, node_b: SECRET, reason: REASON }]]);
    // The same answer as an item not in the case at all: the reader learns nothing of the hidden one.
    expect(await handPost(page, "link", { node_a: DANA, node_b: `${ID}nowhere`, reason: REASON })).toBe(422);
    // The page's own words for it (`refusalSaid`), held in the module's Vitest file too.
    expect(server.manualCalls[0]?.status).toBe(server.manualCalls[1]?.status);
  }));

  test("GW168: no internal id in the link's menu, the bar, the selection's menu, the reason box or the notice", run(async (page) => {
    await linkMenu(page);
    for (const where of ["#live-graph-link-menu", "#live-graph-announce"]) expect((await page.locator(where).textContent()) ?? "", where).not.toContain(ID);
    await page.keyboard.press("Escape");
    await selectThePair(page);
    await fromTheMenu(page, "Mark as not the same");
    for (const where of ["#live-graph-selection", "#live-graph-menu", "#live-graph-resolve"]) expect((await page.locator(where).textContent()) ?? "", where).not.toContain(ID);
    await reason(page).fill(REASON);
    await page.keyboard.press("Enter");
    await expect(notice(page)).toContainText("Marked");
    expect((await notice(page).textContent()) ?? "").not.toContain(ID);
  }));

  test("GW169: the manual link and split and the six link-menu ids are offered and none is listed as not offered; the link menu's others each have an owner", () => {
    // C-2309: the selection's Link as the same went to the board (*Same as…*); its registry id with it.
    expect([...RESOLVE_LIVE_ACTIONS]).toEqual(["menu-item-manual-split"]);
    expect(CANVAS_ACTIONS as readonly string[]).not.toContain("menu-item-manual-link");
    for (const id of RESOLVE_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS).toContain(id);
      expect(OFFERED_LIVE_ACTIONS).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
    expect([...OFFERED_LINK_MENU_ACTIONS]).toEqual([
      "backslash-opens-the-menu-of-a-selected-same-as-link",
      "context-menu-key-and-shift-f10-open-a-selected-links-menu",
      "confirm-asks-why-and-sends-the-reason",
      "mark-not-same-asks-why-and-sends-the-reason",
      "reason-is-required-before-confirming",
      "escape-cancels-the-reason-box-and-sends-nothing",
    ]);
    for (const id of OFFERED_LINK_MENU_ACTIONS) expect(LINK_MENU_ACTIONS).toContain(id);
  });
});

/** With no entry offered, the backslash on a reached same-as link opens the item's own menu, never the link's. */
async function linkMenuRefused(page: Page): Promise<void> {
  await canvasOf(page).focus();
  await walkTo(page, "Dana Whitlock");
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("l");
    if (((await page.locator("#live-graph-announce").textContent()) ?? "").startsWith("Same as")) break;
  }
  await page.keyboard.press("\\");
  await expect(page.locator("#live-graph-link-menu")).toBeHidden();
  await page.keyboard.press("Escape");
}

/** A post made by hand through the page service's forwarder, with the page's own token, as a script in the page could send it. */
async function handPost(page: Page, route: "link" | "split", body: Record<string, unknown>): Promise<number> {
  return page.evaluate(async ({ route: r, body: b }) => {
    const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "";
    const answer = await fetch(`/v1/investigations/k-harbour/resolution/${r}`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(b) });
    return answer.status;
  }, { route, body });
}
