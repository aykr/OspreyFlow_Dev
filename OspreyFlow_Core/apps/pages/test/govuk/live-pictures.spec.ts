// An entity's own picture and the *Icons* menu on the live graph's GOV.UK page, with scripts on (slice GG2h1; ADR-105 and ADR-079;
// scenario GW146 to GW158): *Set picture…* on an item a picture may depict, from the item's menu, opening the Picture part of the page's
// item panel (a file, the deployment's marking, a legal basis), sent as one form upload through the page service's forwarder, which the
// fixture Conduit receives as one raw `PUT`; each item's picture drawn inside it, from the batch read, and only one the reader may see; and
// the reader's own icon for a type, kept in this browser only. Against the real page service and forwarder, the fixture stream and the
// picture fixture (`picturesConduit.ts`), which refuses as the routes do. The canvas's own pixels are read from a screenshot. Synthetic
// throughout (rule 9).
import { crc32, deflateSync } from "node:zlib";

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { CANVAS_ACTIONS } from "@ospreyflow/glass-shared";

import { NOT_OFFERED_LIVE_ACTIONS, OFFERED_LIVE_ACTIONS, PICTURE_LIVE_ACTIONS } from "../../modules/graph/liveActions.js";
import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { READY, edgeOf, nodeOf, openLive, withLive } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";
import { CEILING_WORDS, LIMIT_WORDS, TYPE_WORDS } from "./picturesConduit.js";
import type { PictureWorld } from "./picturesConduit.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

/** Ids no word could hold by chance. */
const ID = "itm-7c2a-";
const PIER = `${ID}pier`;

/** A solid picture of one colour, `side` pixels square: a real PNG a browser draws. */
function solidPng(side: number, [r, g, b]: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body) >>> 0, 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((side * 3 + 1) * side);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) rows.set([r, g, b], y * (side * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const MAGENTA: [number, number, number] = [255, 0, 255];
const CYAN: [number, number, number] = [0, 255, 255];
const MAGENTA_PNG = solidPng(64, MAGENTA);
const CYAN_PNG = solidPng(64, CYAN);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#f0f"/></svg>');

/** The ontology: a depot and a supplier a picture may depict (`DEPICTS`'s `to`), and an order it may not. */
const DEPICTS = { name: "DEPICTS", from: ["Document"], to: ["Depot", "Supplier"], label: "Depicts" };
const ENTITY_TYPES = [
  { name: "Depot", pole_class: "location", identifiers: [], properties: [{ name: "name", type: "string" }] },
  { name: "Supplier", pole_class: "organisation", identifiers: [], properties: [{ name: "name", type: "string" }] },
  { name: "Order", pole_class: "object", identifiers: [], properties: [{ name: "name", type: "string" }] },
];
const SNAPSHOT = {
  seq: 1,
  op: "snapshot",
  withheld: false,
  nodes: [
    nodeOf(PIER, "Depot", { name: "Pier office" }),
    nodeOf(`${ID}yard`, "Depot", { name: "Yard store" }),
    nodeOf(`${ID}sup`, "Supplier", { name: "Northgate Supplies" }),
    nodeOf(`${ID}ord`, "Order", { name: "Order 4471" }),
  ],
  edges: [edgeOf(`${ID}e1`, PIER, `${ID}sup`), edgeOf(`${ID}e2`, `${ID}sup`, `${ID}ord`), edgeOf(`${ID}e3`, `${ID}yard`, `${ID}ord`)],
};
const NODES = SNAPSHOT.nodes.map((n) => n.id);

const canvasOf = (page: Page): Locator => page.getByRole("application", { name: "The case's live graph" });
const part = (page: Page): Locator => page.locator("#live-graph-picture");
const partStatus = (page: Page): Locator => page.locator("#live-graph-picture-status");
const iconsStatus = (page: Page): Locator => page.locator("#live-graph-icons-status");

/** How many of the canvas's pixels are near `rgb`, read from a screenshot of the canvas drawn again on a 2D canvas in the page. */
async function pixelsNear(page: Page, rgb: [number, number, number]): Promise<number> {
  const shot = await canvasOf(page).screenshot();
  return page.evaluate(async ({ b64, rgb: [r, g, b] }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d") as CanvasRenderingContext2D;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs((d[i] ?? 0) - r) < 48 && Math.abs((d[i + 1] ?? 0) - g) < 48 && Math.abs((d[i + 2] ?? 0) - b) < 48) n += 1;
    return n;
  }, { b64: shot.toString("base64"), rgb });
}

/** Walks every item with Ctrl+Shift+arrow until the named one has the focus. */
async function walkTo(page: Page, name: string): Promise<void> {
  await canvasOf(page).focus();
  for (let i = 0; i < 20; i += 1) {
    if ((await page.locator("#graph").getAttribute("data-selected-name")) === name) return;
    await page.keyboard.press("Control+Shift+ArrowRight");
  }
  throw new Error(`never reached ${name}`);
}

/** Opens the focused item's menu by the backslash and chooses *Set picture…*, which hands over to the Picture part. */
async function setPictureFromMenu(page: Page): Promise<void> {
  await page.keyboard.press("\\");
  const item = page.getByRole("menuitem", { name: "Set picture…" });
  await expect(item).toBeVisible();
  await item.focus();
  await page.keyboard.press("Enter");
  await expect(part(page)).toBeVisible();
  await expect(page.getByLabel("Picture file")).toBeFocused();
}

async function sendPicture(page: Page, file: { name: string; mimeType: string; buffer: Buffer }, marking: string, basis: string): Promise<void> {
  await page.getByLabel("Picture file").setInputFiles(file);
  // Batch 2 (REQ-006): the deployment's four markings are radios.
  await page.locator(`#live-graph-picture-marking input[value="${marking}"]`).check();
  await page.getByLabel("Legal basis").fill(basis);
  await page.getByRole("button", { name: "Set picture" }).focus();
  await page.keyboard.press("Enter");
}

type Body = (page: Page, server: LiveServer, sent: string[]) => Promise<void>;
const EDITOR = { level: "editor" as const, rights: ["investigate", "edit_graph"] };

function run(body: Body, options: { level?: "viewer" | "editor"; rights?: string[]; pictures?: PictureWorld; clearance?: number } = EDITOR) {
  return async ({ page }: { page: Page }) => {
    const sent: string[] = [];
    page.on("request", (request) => sent.push(`${request.method()} ${request.url()} ${request.postData() ?? ""}`));
    await withLive(
      assets,
      async (server) => {
        await openLive(page, server.base);
        await expect(page.locator(READY)).toHaveCount(1);
        await expect(canvasOf(page)).toHaveAttribute("data-pictures-read", /^[1-9]/);
        await body(page, server, sent);
      },
      {
        snapshots: [SNAPSHOT],
        world: { around: {}, entityTypes: ENTITY_TYPES, moreEdgeTypes: [DEPICTS] },
        level: options.level ?? "viewer",
        rights: options.rights ?? ["investigate"],
        ...(options.pictures ? { pictures: options.pictures } : {}),
        ...(options.clearance === undefined ? {} : { clearance: options.clearance }),
      },
    );
  };
}
const puts = (server: LiveServer) => server.pictureCalls.filter((c) => c.method === "PUT");
const held = (node: string, marking: number, bytes: Buffer, documentId: string): PictureWorld => ({ pictures: { [node]: [{ documentId, marking, bytes, type: "image/png" }] }, nodes: NODES });

test.describe("an entity's own picture on the live graph", () => {
  test("GW146: an Editor sets a picture: one form through the forwarder, one raw PUT of exactly name, classification and legal basis, drawn", run(async (page, server) => {
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await expect(page.locator("#live-graph-picture-marking .govuk-radios__label")).toHaveText(["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET", "TOP SECRET"]);
    expect(await pixelsNear(page, MAGENTA)).toBe(0);
    await sendPicture(page, { name: "pier-office.png", mimeType: "image/png", buffer: MAGENTA_PNG }, "OFFICIAL", "Synthetic test");
    await expect(partStatus(page)).toHaveText("The picture was set. Any earlier one is kept in the case.");
    expect(puts(server)).toHaveLength(1);
    const call = puts(server)[0];
    expect([...(call?.query.keys() ?? [])].sort()).toEqual(["classification", "legal_basis", "name"]);
    expect(Object.fromEntries(call?.query ?? [])).toEqual({ name: "pier-office.png", classification: "OFFICIAL", legal_basis: "Synthetic test" });
    expect(call?.url).toBe(`/v1/investigations/k-harbour/nodes/${PIER}/picture?${call?.url.split("?")[1]}`);
    expect(call?.bytes).toBe(MAGENTA_PNG.length);
    expect(String(call?.headers["content-type"])).not.toContain("multipart");
    // Drawn inside the node, from the batch read the stream's delta asks for.
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "1");
    await expect.poll(() => pixelsNear(page, MAGENTA), { timeout: 15_000 }).toBeGreaterThan(20);
    await expect(page.locator("#live-graph-picture-now")).toHaveText("This item has a picture of its own.");
  }));

  // PV-GRAPH item 5 (the final prototype's graph screen; the owner's look at 17:08, item 3): the form is folded behind Add a picture, so
  // the item's facts lead the column; Set picture… from the item's menu opens it and puts the focus on the file.
  test("GP5p: an item chosen shows Add a picture folded, its form hidden; Add a picture by Enter opens it; Set picture… opens it too", run(async (page) => {
    await walkTo(page, "Pier office");
    await expect(part(page)).toBeVisible();
    const fold = page.locator("#live-graph-picture-add");
    await expect(fold.locator("summary")).toHaveText("Add a picture");
    await expect(fold).toHaveJSProperty("open", false);
    for (const hidden of ["Picture file", "Legal basis"]) await expect(page.getByLabel(hidden), hidden).toBeHidden();
    await expect(page.getByRole("button", { name: "Set picture" })).toBeHidden();
    await fold.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Picture file")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(fold).toHaveJSProperty("open", false);
    await canvasOf(page).focus();
    await setPictureFromMenu(page);
    await expect(fold).toHaveJSProperty("open", true);
  }));

  test("GW147: no legal basis is said on the form, and nothing is sent", run(async (page, server) => {
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await sendPicture(page, { name: "pier-office.png", mimeType: "image/png", buffer: MAGENTA_PNG }, "OFFICIAL", "   ");
    await expect(partStatus(page)).toHaveText("Give the legal basis for adding this picture. Nothing was sent.");
    expect(server.pictureCalls.filter((c) => c.method !== "POST" && c.method !== "GET")).toEqual([]);
  }));

  test("GW148: an SVG, or a type the route refuses, is said in the route's own words", run(async (page, server) => {
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await sendPicture(page, { name: "pier-office.svg", mimeType: "image/svg+xml", buffer: SVG }, "OFFICIAL", "Synthetic test");
    await expect(partStatus(page)).toHaveText(TYPE_WORDS);
    await sendPicture(page, { name: "pier-office.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") }, "OFFICIAL", "Synthetic test");
    await expect(partStatus(page)).toHaveText(TYPE_WORDS);
    // The page sent both: the route, not the page, refused them.
    expect(puts(server).map((c) => [c.query.get("name"), c.status])).toEqual([["pier-office.svg", 415], ["pier-office.txt", 415]]);
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "0");
  }));

  test("GW149: a marking above the deployment's highest is the route's refusal, answered before any byte of the file", run(async (page, server) => {
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await sendPicture(page, { name: "pier-office.png", mimeType: "image/png", buffer: MAGENTA_PNG }, "TOP SECRET", "Synthetic test");
    await expect(partStatus(page)).toHaveText(CEILING_WORDS);
    expect(puts(server)).toHaveLength(1);
    expect(puts(server)[0]?.status).toBe(422);
    expect(puts(server)[0]?.answeredAt).toBe(0);
  }));

  test("GW150: a picture over the upload limit is the 413's words", run(async (page, server) => {
    server.pictureWorld.maxUploadBytes = 100;
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await sendPicture(page, { name: "pier-office.png", mimeType: "image/png", buffer: MAGENTA_PNG }, "OFFICIAL", "Synthetic test");
    await expect(partStatus(page)).toHaveText(LIMIT_WORDS);
    expect(puts(server).map((c) => c.status)).toEqual([413]);
  }));

  test("GW151: a Viewer is offered no Set picture… and no Picture controls; a form posted by hand is the route's 403", run(async (page, server) => {
    await walkTo(page, "Pier office");
    await page.keyboard.press("\\");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Set picture…" })).toHaveCount(0);
    await expect(part(page)).toBeHidden();
    await expect(page.getByLabel("Picture file")).toBeHidden();
    const status = await page.evaluate(async (path) => {
      const form = new FormData();
      form.append("_csrf", document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? "");
      form.append("classification", "OFFICIAL");
      form.append("legal_basis", "Synthetic test");
      form.append("file", new File([new Uint8Array([1, 2, 3])], "pier-office.png", { type: "image/png" }));
      const answer = await fetch(path, { method: "POST", body: form });
      return answer.status;
    }, `/v1/investigations/k-harbour/nodes/${PIER}/picture`);
    expect(status).toBe(403);
    expect(puts(server).map((c) => c.status)).toEqual([403]);
  }, { level: "viewer", rights: ["investigate", "edit_graph"] }));

  test("GW152: a picture marked above the reader is never drawn, and nothing says one exists", run(async (page, server) => {
    // The yard store's picture is OFFICIAL, the pier office's SECRET; the reader is cleared to OFFICIAL-SENSITIVE.
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "1");
    await expect.poll(() => pixelsNear(page, CYAN), { timeout: 15_000 }).toBeGreaterThan(20);
    expect(await pixelsNear(page, MAGENTA)).toBe(0);
    await walkTo(page, "Pier office");
    await expect(page.locator("#live-graph-picture-now")).toHaveText("No picture of its own: it is drawn as its type.");
    await expect(page.locator("#live-graph-panel img")).toHaveCount(0);
    // Its file was never asked for: the batch read did not answer for it.
    expect(server.pictureCalls.filter((c) => c.method === "GET" && c.url.includes(PIER))).toEqual([]);
  }, {
    ...EDITOR,
    pictures: {
      pictures: {
        [PIER]: [{ documentId: "content:pier-secret", marking: 2, bytes: MAGENTA_PNG, type: "image/png" }],
        [`${ID}yard`]: [{ documentId: "content:yard", marking: 0, bytes: CYAN_PNG, type: "image/png" }],
      },
      nodes: NODES,
    },
  }));

  test("GW153: Remove picture sends one DELETE, and the item is drawn as its type again", run(async (page, server) => {
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "1");
    await expect.poll(() => pixelsNear(page, MAGENTA), { timeout: 15_000 }).toBeGreaterThan(20);
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await expect(page.locator("#live-graph-picture-now")).toHaveText("This item has a picture of its own.");
    await page.getByRole("button", { name: "Remove picture" }).focus();
    await page.keyboard.press("Enter");
    await expect(partStatus(page)).toHaveText("The picture was removed. It is kept in the case, and the item is drawn as its type again.");
    expect(server.pictureCalls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "0");
    await expect.poll(() => pixelsNear(page, MAGENTA), { timeout: 15_000 }).toBe(0);
  }, { ...EDITOR, pictures: held(PIER, 0, MAGENTA_PNG, "content:pier") }));
});

/** Opens Icons by its button's own key. */
async function openIcons(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Icons" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-graph-icons")).toBeVisible();
}

test.describe("the Icons menu, kept in this browser", () => {
  test("GW154: a type given the drawing building is drawn, kept after a reload, and no request carries it", run(async (page, _server, sent) => {
    await openIcons(page);
    await expect(page.locator("#live-graph-icons")).toContainText("Kept in this browser only: never sent, and not part of the case.");
    await expect(page.getByLabel("Draw each Depot with")).toBeVisible();
    await expect(page.getByLabel(/^Draw each /)).toHaveCount(3);
    await page.getByLabel("Draw each Depot with").selectOption("glyph:building");
    await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "2");
    await page.reload();
    await expect(page.locator(READY)).toHaveCount(1);
    await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "2");
    await openIcons(page);
    await expect(page.getByLabel("Draw each Depot with")).toHaveValue("glyph:building");
    for (const line of sent) {
      expect(line).not.toContain("building");
      expect(line).not.toContain("node-icons");
    }
  }));

  test("GW155: a picture from a file is drawn as a thumbnail, its pixels on the canvas; an SVG is refused in the panel's words", run(async (page, server) => {
    await openIcons(page);
    const file = page.getByLabel("Or a picture of your own for each Order (png, jpeg, webp or gif, up to 5 MB)");
    await file.setInputFiles({ name: "order.svg", mimeType: "image/svg+xml", buffer: SVG });
    await expect(iconsStatus(page)).toHaveText("That file is not a picture I can use: png, jpeg, webp or gif.");
    await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "0");
    expect(await pixelsNear(page, MAGENTA)).toBe(0);
    await file.setInputFiles({ name: "order.png", mimeType: "image/png", buffer: MAGENTA_PNG });
    await expect(iconsStatus(page)).toHaveText("Each Order is drawn with your own picture.");
    await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "1");
    await expect.poll(() => pixelsNear(page, MAGENTA), { timeout: 15_000 }).toBeGreaterThan(20);
    await expect(page.getByLabel("Draw each Order with")).toHaveValue("image");
    // The picture never left the browser.
    expect(server.pictureCalls.filter((c) => c.method === "PUT")).toEqual([]);
  }));

  test("GW156: an item's own picture wins over its type's icon choice", run(async (page) => {
    await openIcons(page);
    await page.getByLabel("Or a picture of your own for each Depot (png, jpeg, webp or gif, up to 5 MB)").setInputFiles({ name: "depot.png", mimeType: "image/png", buffer: MAGENTA_PNG });
    await expect(canvasOf(page)).toHaveAttribute("data-icon-items", "1");
    await expect(canvasOf(page)).toHaveAttribute("data-pictured-items", "1");
    // The pier office is drawn with its own (cyan) picture; the yard store, the other depot, with the type's (magenta).
    await expect.poll(() => pixelsNear(page, CYAN), { timeout: 15_000 }).toBeGreaterThan(20);
    await expect.poll(() => pixelsNear(page, MAGENTA), { timeout: 15_000 }).toBeGreaterThan(20);
  }, { ...EDITOR, pictures: held(PIER, 0, CYAN_PNG, "content:pier") }));

  test("GW157: no internal id in the menu, the Picture part, the Icons panel or the live region", run(async (page) => {
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    await sendPicture(page, { name: "pier-office.png", mimeType: "image/png", buffer: MAGENTA_PNG }, "OFFICIAL", "Synthetic test");
    await expect(partStatus(page)).toHaveText("The picture was set. Any earlier one is kept in the case.");
    await openIcons(page);
    await page.keyboard.press("Escape");
    for (const where of ["#live-graph-menu", "#live-graph-picture", "#live-graph-icons", "#live-graph-announce", "#live-graph-panel", "#live-graph-notice"]) {
      const text = (await page.locator(where).textContent()) ?? "";
      expect(text, where).not.toContain(ID);
      expect(text, where).not.toContain("content:");
    }
  }));

  test("R228 A: the Picture part's thumbnail is named for the item it shows, not for the fact that it has one (the owner's condition for 0.7.5)", run(async (page) => {
    // With the file store hung the thumbnail is a broken image and its alt is all a person gets.
    await walkTo(page, "Pier office");
    await setPictureFromMenu(page);
    const thumb = page.locator("#live-graph-picture-thumb img");
    await expect(thumb).toHaveCount(1);
    await expect(thumb).toHaveAttribute("alt", "Picture of Pier office");
    const alt = (await thumb.getAttribute("alt")) ?? "";
    expect(alt).not.toContain(ID);
    expect(alt).not.toContain("content:");
  }, { ...EDITOR, pictures: held(PIER, 0, CYAN_PNG, "content:pier") }));

  test("GW158: the three ids are offered on the page, and none is still listed as not offered", () => {
    // Named here, so an empty list cannot pass by having nothing to walk.
    expect([...PICTURE_LIVE_ACTIONS]).toEqual(["menu-item-set-picture", "icons-menu-by-keyboard", "icon-picture-from-file"]);
    for (const id of PICTURE_LIVE_ACTIONS) {
      expect(CANVAS_ACTIONS).toContain(id);
      expect(OFFERED_LIVE_ACTIONS).toContain(id);
      expect(Object.keys(NOT_OFFERED_LIVE_ACTIONS)).not.toContain(id);
    }
  });
});
