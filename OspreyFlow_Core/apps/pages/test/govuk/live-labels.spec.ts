// The live graph's *Labels* menu and the legend's value icons on the GOV.UK page, with scripts on (slice GG2h2; scenario GW99 to GW108):
// one picker for each type on the reader's canvas (`spec/02` §3.1b), the choice naming every item of the type on the canvas, in the live
// Matrix and in the live region, kept in this browser only; and where a type maps a property's values to icons (ADR-128 decision 4), the
// legend naming each value shown. Against the real page service and forwarder, the fixture stream and the expansion fixture's ontology,
// which answers as the person (an unknown bearer is its 401). Synthetic throughout (rule 9).
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { LABEL_LIVE_ACTIONS, NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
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
const ID = "itm-5d1e-";

/** The ontology's entity types: a person with a sensitive identifier and a list among its properties; a delivery whose status maps two of
 * its values to icons; and a depot no item on the canvas holds, which must never be offered. */
const ENTITY_TYPES = [
  {
    name: "Person",
    pole_class: "person",
    identifiers: ["staff_number", "national_ref"],
    properties: [
      { name: "staff_number", type: "string" },
      { name: "national_ref", type: "string", sensitivity: "high" },
      { name: "family_name", type: "string" },
      { name: "given_names", type: "string" },
      { name: "nickname", type: "string" },
      { name: "aliases", type: "string[]" },
    ],
  },
  {
    name: "Delivery",
    pole_class: "event",
    identifiers: [],
    properties: [
      { name: "name", type: "string" },
      { name: "status", type: "enum", values: ["booked", "late", "delivered", "cancelled"] },
    ],
    // Three values mapped, one of which (cancelled) no item on the canvas holds, so a legend naming the map whole is seen.
    icon_by_value: { property: "status", icons: { late: "flag", delivered: "box", cancelled: "clash" } },
  },
  { name: "Depot", pole_class: "location", identifiers: [], properties: [{ name: "name", type: "string" }, { name: "site_code", type: "string" }] },
];

const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf(`${ID}ada`, "Person", { family_name: "Volkov", given_names: "Ada", nickname: "Ace", staff_number: "S-1001", national_ref: "QQ-SECRET-1" }),
    nodeOf(`${ID}ivan`, "Person", { family_name: "Volkov", given_names: "Ivan", staff_number: "S-1002" }),
    nodeOf(`${ID}d1`, "Delivery", { name: "Order 1 delivery", status: "late" }),
    nodeOf(`${ID}d2`, "Delivery", { name: "Order 2 delivery", status: "delivered" }),
    nodeOf(`${ID}d3`, "Delivery", { name: "Order 3 delivery", status: "booked" }),
    nodeOf(`${ID}x`, "Order", {}),
  ],
  edges: [
    edgeOf(`${ID}e1`, `${ID}ada`, `${ID}d1`),
    edgeOf(`${ID}e2`, `${ID}ivan`, `${ID}d2`),
    edgeOf(`${ID}e3`, `${ID}ivan`, `${ID}d3`),
    edgeOf(`${ID}e4`, `${ID}d3`, `${ID}x`),
  ],
};

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const label = (page: Page): Locator => page.locator("#live-graph-panel-label");
const announce = (page: Page): Locator => page.locator("#live-graph-announce");
const labelsButton = (page: Page): Locator => page.locator('button[data-action="labels"]');
const picker = (page: Page, type: string): Locator => page.getByLabel(`Name each ${type} by`);
const matrixNames = (page: Page): Locator => page.locator("#live-matrix-entities-grid tbody th");
const legendIcons = (page: Page): Locator => page.locator("#live-graph-legend-icons li");

/** The names the live Matrix gives each item, which come from the same `itemLabel` as the canvas's own drawn labels (Sigma's attributes,
 * which a browser case cannot read) and the live region's. */
async function drawnLabels(page: Page): Promise<string[]> {
  return (await matrixNames(page).allTextContents()).map((t) => t.trim());
}

/** Walks every item with Ctrl+Shift+arrow until the named one has the focus. */
async function walkTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    if ((await label(page).textContent()) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

type Body = (page: Page, server: LiveServer, sent: string[]) => Promise<void>;

function run(body: Body, options: { entityTypes?: unknown[]; init?: () => void } = {}) {
  return async ({ page }: { page: Page }) => {
    if (options.init) await page.addInitScript(options.init);
    // Every request the page makes, with what it sends: the choice must be in none of them.
    const sent: string[] = [];
    page.on("request", (request) => sent.push(`${request.method()} ${request.url()} ${request.postData() ?? ""}`));
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await canvasOf(page).focus();
        await body(page, server, sent);
      },
      { snapshots: [SNAPSHOT], world: { around: {}, entityTypes: options.entityTypes ?? ENTITY_TYPES } },
    );
  };
}

/** Opens Labels by its button's own key (the live Matrix lies over the graph region's controls for a pointer: the spine's
 * `.matrix-view`, `position: absolute; inset: 0`, said in the slice's report). */
async function openLabels(page: Page): Promise<void> {
  await labelsButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-graph-labels")).toBeVisible();
}

async function chooseFor(page: Page, type: string, property: string): Promise<void> {
  if ((await labelsButton(page).getAttribute("aria-expanded")) !== "true") await openLabels(page);
  await picker(page, type).selectOption(property);
}

test.describe("the live graph's labels and value icons", () => {
  test("GW99: with nothing chosen, two people of one family are 'Family, Given' on the canvas, in the Matrix and in the live region", run(async (page) => {
    await expect(matrixNames(page)).toContainText(["Volkov, Ada", "Volkov, Ivan"]);
    await walkTo(page, "Volkov, Ivan");
    await expect(announce(page)).toHaveText(/^Volkov, Ivan, Person, 2 links/);
    await expect(canvasOf(page)).toHaveAttribute("data-drawn-items", "6");
  }));

  test("GW100: naming people by nickname names Ada 'Ace' everywhere; Ivan, with none, keeps 'Volkov, Ivan'", run(async (page) => {
    await chooseFor(page, "Person", "nickname");
    await expect.poll(() => drawnLabels(page)).toContain("Ace");
    expect(await drawnLabels(page)).toContain("Volkov, Ivan");
    expect(await drawnLabels(page)).not.toContain("Volkov, Ada");
    await canvasOf(page).focus();
    await walkTo(page, "Ace");
    await expect(announce(page)).toHaveText(/^Ace, Person, 1 link/);
    // Default goes back.
    await chooseFor(page, "Person", "");
    await expect.poll(() => drawnLabels(page)).toContain("Volkov, Ada");
  }));

  test("GW101: the Person picker offers Default, the identifier, then the others; never the sensitive identifier or the list", run(async (page) => {
    await openLabels(page);
    await expect(page.locator("#live-graph-labels")).toBeVisible();
    await expect(page.locator("#live-graph-labels")).toContainText("Kept in this browser only: never sent, and not part of the case.");
    expect(await picker(page, "Person").locator("option").allTextContents()).toEqual(["Default", "staff number", "family name", "given names", "nickname"]);
    expect(await picker(page, "Delivery").locator("option").allTextContents()).toEqual(["Default", "name", "status"]);
  }));

  test("GW102: the choice is kept after a reload, under the workspace's key, and no request the page makes carries it", run(async (page, server, sent) => {
    await chooseFor(page, "Person", "staff_number");
    await expect.poll(() => drawnLabels(page)).toContain("S-1001");
    expect(await page.evaluate(() => localStorage.getItem("ospreyflow.node-labels"))).toBe('{"Person":"staff_number"}');
    await page.reload();
    await expect(page.locator(READY)).toHaveCount(1);
    await expect.poll(() => drawnLabels(page)).toContain("S-1002");
    for (const request of sent) expect(request).not.toContain("staff_number");
    for (const call of server.writes) expect(JSON.stringify(call.body ?? "")).not.toContain("staff_number");
  }));

  test("GW103: with the browser's storage refused, a choice lasts for the page and nothing fails", run(
    async (page) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await chooseFor(page, "Person", "nickname");
      await expect.poll(() => drawnLabels(page)).toContain("Ace");
      expect(errors).toEqual([]);
    },
    {
      init: () => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("The operation is insecure.", "SecurityError");
          },
        });
      },
    },
  ));

  test("GW104: the legend names the two value icons shown, with their icons, and no other; the region names a focused delivery's icon", run(async (page) => {
    await expect(legendIcons(page)).toHaveText(["Box: Delivery, status delivered", "Flag: Delivery, status late"]);
    await expect(page.locator("#live-graph-legend-icons img")).toHaveCount(2);
    for (const src of await page.locator("#live-graph-legend-icons img").evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src))) expect(src.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    await expect(canvasOf(page)).toHaveAttribute("data-value-icons", "2");
    await walkTo(page, "Order 1 delivery");
    await expect(announce(page)).toHaveText("Order 1 delivery, Delivery, 1 link, Flag (status late)");
    await walkTo(page, "Order 3 delivery");
    await expect(announce(page)).toHaveText("Order 3 delivery, Delivery, 2 links");
  }));

  test("GW105: the reader's own icon for deliveries takes over, so the legend names no value icon and the region says none", run(
    async (page) => {
      await expect(page.locator("#graph[data-value-icons]")).toHaveCount(1);
      await expect(canvasOf(page)).toHaveAttribute("data-value-icons", "0");
      await expect(legendIcons(page)).toHaveCount(0);
      await expect(page.locator("#live-graph-legend-icons")).toBeHidden();
      await walkTo(page, "Order 1 delivery");
      await expect(announce(page)).toHaveText("Order 1 delivery, Delivery, 1 link");
    },
    { init: () => localStorage.setItem("ospreyflow.node-icons", JSON.stringify({ Delivery: { kind: "glyph", name: "tag" } })) },
  ));

  test("GW106: the pickers are for the reader's canvas's types only, never the ontology's Depot; the ontology is read as the person", run(async (page, server) => {
    await openLabels(page);
    const offered = await page.locator("#live-graph-labels-pickers label").allTextContents();
    expect(offered).toEqual(["Name each Delivery by", "Name each Order by", "Name each Person by"]);
    expect(offered.join(" ")).not.toContain("Depot");
    // A type the ontology does not describe (Order) offers Default alone.
    expect(await picker(page, "Order").locator("option").allTextContents()).toEqual(["Default"]);
    const reads = server.writes.filter((call) => call.method === "GET" && call.path === "/v1/ontology");
    expect(reads.length).toBeGreaterThan(0);
    for (const call of reads) expect(server.tokens).toContain(call.bearer);
  }));

  test("GW107: no internal id in the pickers, the legend or the live region; the item with no name is said by its type", run(async (page) => {
    await openLabels(page);
    await canvasOf(page).focus();
    await walkTo(page, "An Order with no name");
    await expect(announce(page)).toHaveText("An Order with no name, Order, 1 link");
    for (const box of ["#live-graph-labels", "#live-graph-legend", "#live-graph-announce", "#live-graph-status", "#live-matrix"]) {
      expect(await page.locator(box).innerText()).not.toContain(ID);
    }
    expect(await page.locator("#live-graph-labels").innerHTML()).not.toContain(ID);
    expect(await page.locator("#live-graph-legend").innerHTML()).not.toContain(ID);
  }));

  test("GW108: the two ids are offered on the page, and none is still listed as not offered", () => {
    // Named here, so an empty list cannot pass by having nothing to walk.
    expect([...LABEL_LIVE_ACTIONS]).toEqual(["labels-menu-by-keyboard", "legend-says-which-value-icon-means-what-by-keyboard"]);
    for (const id of LABEL_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS).toContain(id);
      expect(OFFERED_LIVE_ACTIONS).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });
});
