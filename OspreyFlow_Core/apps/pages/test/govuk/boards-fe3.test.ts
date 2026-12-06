/**
 * The board made easier to draw on (FE3; the owner's R94: "Board to be made easier to draw on"; the final prototype's board screen,
 * `final/board.html`): an item added where it is wanted, the board arranged in one of five ways, and a file dropped on an item opening
 * its picture's form. Drag from an item's handle to another to link them is GG4e2's (`board-drag.spec.ts` BP2), kept.
 *
 * What the server half does, proved here against the real service and the boards fixture Conduit (`boardsConduit.ts`, which keeps a move
 * as the layout route does and refuses it in the route's order):
 *  - **Quick add.** `&add=item` may carry the place a double-click chose (`x` and `y`, each a fraction of the board, as the add form
 *    already posts them); the choice of type carries it on and the type's form posts it. Anything but two fractions is a 404.
 *  - **Arrange.** The board's creator, on a board drawn as a picture, has a form: which arrangement (Tidy, Organic, Hierarchy, Cluster by
 *    type, Circle) and, for Hierarchy, which item goes at the top. One post is one `PUT …/layout` of every item the picture shows, then
 *    `303` to the board, which says it once. No item's id is on the page: the top item is its place in the picture's order.
 *  - **Drop a file.** For the creator's own drawn items, the board holds their picture's upload form, hidden, which the module fills
 *    with the dropped file and the item and shows. With no script it stays hidden, and each item's own picture page is the way.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a double-click's place lost on the way to the form, or a place that is not two fractions taken         -> BF1, BF2
 *  - Arrange offered to one who may not draw, or with an item's id on the page                               -> BF3
 *  - an arrangement sent as more than one write, leaving an item out, or off the board                       -> BF4
 *  - Hierarchy not putting the chosen item at the top                                                        -> BF5
 *  - an arrangement the page does not offer, a top item not on the board, or another's board, written        -> BF6
 *  - a refused or failed arrangement said as done                                                            -> BF6
 *  - the five arrangements not what their names say, or not the same twice                                  -> BF7
 *  - the drop's form shown with no script, offered for an item not the reader's, or posting elsewhere        -> BF8
 *  - a dropped picture's banner not naming its item                                                          -> BF9
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Link, Reader } from "./boardsConduit.js";

// Imported when used, so that before the arrangement existed each case failed on its own.
const arrangeModule = (): Promise<typeof import("../../server/views/boardArrange.js")> => import("../../server/views/boardArrange.js");

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const BOARD = `/cases/boards?case=${CASE}&board=b-quay`;
const LAYOUT = `/v1/investigations/${CASE}/boards/b-quay/layout`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Seen from the wall", source_document: null, asserted_by: author, item_id: item, board_id: board });
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "n-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "d-lark", type: "Person", properties: { family_name: "Lark" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-lark", "b-quay", "Lark") },
  { id: "n-berth", type: "Location", properties: { name: "Berth 4" }, marking: "OFFICIAL" },
  { id: "d-hidden", type: "Person", properties: { family_name: "Hidden" }, marking: "SECRET", drawn: drawnBy(ALEX, "i-hidden", "b-quay", "Hidden man") },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
];
const LINKS: Link[] = [
  { id: "l-boards", type: "OWNS", source: "d-tall", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-boards", "b-quay", "Boards at night") },
  { id: "l-moors", type: "LOCATED_AT", source: "n-vessel", target: "n-berth", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-moors", "b-quay", "Moors at") },
];
const boards = (): Board[] => [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: true, references: ["n-vessel", "n-berth", "d-hidden"], drawn: ["d-tall", "d-lark"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
];
/** The ids the picture shows, in its order (the route's: the board's references, then what is drawn on it): what an arrangement places,
 * and no other (the hidden man is not the reader's to see). */
const SHOWN = ["n-vessel", "n-berth", "d-tall", "d-lark"];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: BoardsConduit;
  options: BoardsConduitOptions;
  cookie: string;
  csrf: string;
}

async function world(more: Partial<BoardsConduitOptions> & { rights?: string[]; as?: string } = {}): Promise<World> {
  const token = bearer();
  const { rights, as, ...rest } = more;
  const reader: Reader = { token, id: as ?? ALEX, unit: UNIT, rights: rights ?? ["investigate", "draw_on_boards"], cases: [CASE], viewerCases: [], clearance: "OFFICIAL-SENSITIVE" };
  const options: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: boards(), items: ITEMS, links: LINKS, layout_calls: [], ...rest };
  const conduit = await boardsConduit(options);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: World, path: string, fields: Record<string, string>) => request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(fields).toString());
const writes = (calls: readonly Call[]): string[] => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.url}`);
const mainOf = (html: string): Document => new JSDOM(withoutCaseBar(html)).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const formFor = (d: Document, action: string): HTMLFormElement | undefined =>
  Array.from(d.querySelectorAll<HTMLFormElement>("main form")).find((f) => f.querySelector<HTMLInputElement>("input[name='action']")?.value === action);
/** A choice's options, by value and words: a select's options, or, for a short choice drawn as radios (REQ-006: fewer than seven), its
 * radios with their labels' words. */
const optionsOf = (form: HTMLFormElement | undefined, name: string): { value: string; text: string }[] => {
  const select = form?.querySelector(`select[name='${name}']`);
  if (select) return Array.from(select.querySelectorAll<HTMLOptionElement>("option")).map((o) => ({ value: o.value, text: words(o) }));
  return Array.from(form?.querySelectorAll<HTMLInputElement>(`input[type='radio'][name='${name}']`) ?? []).map((r) => ({ value: r.value, text: words(form?.querySelector(`label[for='${r.id}']`)) }));
};
/** A choice's name: a select's label, or the legend of the radios' group. */
const labelOf = (form: HTMLFormElement | undefined, name: string): string => {
  const field = form?.querySelector(`[name='${name}']`);
  if (field?.getAttribute("type") === "radio") return words(field.closest("fieldset")?.querySelector(":scope > legend"));
  return words(field?.id ? form?.querySelector(`label[for='${field.id}']`) : null);
};
const bannerOf = (html: string): string => words(mainOf(html).querySelector(".govuk-notification-banner__heading"));
const sentPositions = (w: World): Record<string, { x: number; y: number }> => {
  const sent = w.options.layout_calls?.[0];
  return sent === undefined ? {} : (JSON.parse(sent) as { positions: Record<string, { x: number; y: number }> }).positions;
};

const ARRANGEMENTS = [
  { value: "tidy", text: "Tidy (a grid)" },
  { value: "organic", text: "Organic (linked items pull together)" },
  { value: "hierarchy", text: "Hierarchy (from the chosen item down)" },
  { value: "cluster", text: "Cluster by type" },
  { value: "circle", text: "Circle" },
];

describe("an item added where it is wanted (FE3, R94)", () => {
  it("BF1: a double-click's place rides on the choice of type and the type's form, and the add posts it", async () => {
    const w = await world();
    const choose = await getAs(w, `${BOARD}&add=item&x=0.25&y=0.625`);
    expect(choose.status).toBe(200);
    const types = Array.from(mainOf(choose.text).querySelectorAll<HTMLAnchorElement>("main a")).filter((a) => a.href.includes("&type="));
    expect(types.length).toBeGreaterThan(0);
    for (const a of types) expect(a.getAttribute("href")).toMatch(/&type=[^&]+&x=0\.25&y=0\.625$/);
    const form = await getAs(w, `${BOARD}&add=item&type=Person&x=0.25&y=0.625`);
    expect(form.status).toBe(200);
    const add = formFor(mainOf(form.text), "add-item");
    expect(add?.querySelector<HTMLInputElement>("input[name='x']")?.value).toBe("0.25");
    expect(add?.querySelector<HTMLInputElement>("input[name='y']")?.value).toBe("0.625");
    // With no place given, the first free place, as before.
    const plain = await getAs(w, `${BOARD}&add=item&type=Person`);
    expect(formFor(mainOf(plain.text), "add-item")?.querySelector<HTMLInputElement>("input[name='x']")?.value).not.toBe("0.25");
    const back = Array.from(mainOf(plain.text).querySelectorAll<HTMLAnchorElement>("main a")).every((a) => !a.href.includes("&x="));
    expect(back).toBe(true);
    // The review's S3: a place at the board's very edge, given in the address, is kept where a box is whole (0.05 to 0.95), as the module
    // and Arrange keep it.
    const edge = await getAs(w, `${BOARD}&add=item&type=Person&x=0&y=1`);
    expect(edge.status).toBe(200);
    const edged = formFor(mainOf(edge.text), "add-item");
    expect([edged?.querySelector<HTMLInputElement>("input[name='x']")?.value, edged?.querySelector<HTMLInputElement>("input[name='y']")?.value]).toEqual(["0.05", "0.95"]);
  });

  it("BF2: a place that is not two fractions, or given to another page, is the page of a path nothing serves", async () => {
    const w = await world();
    // The review's S2: every shape a looser reading of a number would take (a negative, past 1, NaN, Infinity, an exponent, hex, a bare
    // point, a plus, nothing), and a place given to a change.
    const loose = ["-0.1", "1.5", "NaN", "Infinity", "1e-1", "0x1", ".5", "%2B0.5", ""].map((v) => `&add=item&x=${v}&y=0.5`);
    for (const tail of ["&add=item&x=0.25", "&add=item&y=0.5", "&add=item&x=2&y=0.5", "&add=item&x=abc&y=0.5", "&add=item&x=0.2&x=0.3&y=0.5", "&add=link&x=0.2&y=0.5", "&x=0.2&y=0.5", ...loose, "&change=i-tall&x=0.2&y=0.5"]) {
      const res = await getAs(w, `${BOARD}${tail}`);
      expect(res.status, tail).toBe(404);
    }
    expect(writes(w.conduit.calls)).toEqual([]);
  });
});

describe("the board arranged (FE3, R94)", () => {
  it("BF3: the creator has Arrange: five arrangements, the top item by name in the picture's order, and no id; others have none", async () => {
    const w = await world();
    const page = await getAs(w, BOARD);
    expect(page.status).toBe(200);
    const d = mainOf(page.text);
    const form = formFor(d, "arrange");
    expect(form).toBeDefined();
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe(BOARD);
    expect(labelOf(form, "layout")).toBe("Arrange");
    expect(optionsOf(form, "layout")).toEqual(ARRANGEMENTS);
    expect(labelOf(form, "top")).toBe("Item at the top, for Hierarchy");
    expect(optionsOf(form, "top")).toEqual([
      { value: "0", text: "Morning Star" },
      { value: "1", text: "Berth 4" },
      { value: "2", text: "Tall man" },
      { value: "3", text: "Lark" },
    ]);
    expect(Array.from(form?.querySelectorAll("button") ?? []).map(words)).toEqual(["Arrange"]);
    for (const id of [...SHOWN, "d-hidden"]) expect(form?.outerHTML ?? "", id).not.toContain(id);
    // A reader of the shared board who did not make it: no Arrange.
    const other = await world({ as: BLAKE });
    const theirs = await getAs(other, BOARD);
    expect(theirs.status).toBe(200);
    expect(formFor(mainOf(theirs.text), "arrange")).toBeUndefined();
  });

  it("BF4: Arrange as a circle is one PUT of every item the picture shows, each on the board, then 303 and said once", async () => {
    const w = await world();
    const res = await postAs(w, BOARD, { _csrf: w.csrf, action: "arrange", layout: "circle", top: "0" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(BOARD);
    expect(writes(w.conduit.calls)).toEqual([`PUT ${LAYOUT}`]);
    const sent = sentPositions(w);
    expect(Object.keys(sent).sort()).toEqual([...SHOWN].sort());
    for (const at of Object.values(sent)) {
      expect(at.x).toBeGreaterThanOrEqual(0.05);
      expect(at.x).toBeLessThanOrEqual(0.95);
      expect(at.y).toBeGreaterThanOrEqual(0.05);
      expect(at.y).toBeLessThanOrEqual(0.95);
    }
    const after = await getAs(w, BOARD);
    expect(bannerOf(after.text)).toBe("The board is arranged: Circle.");
    const again = await getAs(w, BOARD);
    expect(bannerOf(again.text)).toBe("");
    // The review's S6: the arrangement just used stays chosen in the form, for the board it was used on.
    const chosen = formFor(mainOf(again.text), "arrange")?.querySelector<HTMLInputElement>("input[name='layout']:checked")?.value;
    expect(chosen).toBe("circle");
  });

  it("BF5: Hierarchy puts the chosen item, not the first, alone on the top row, and each row after it one link further", async () => {
    const w = await world();
    // Tall man, the third in the picture's order (the review's S1: not the default first item, so a route ignoring `top` fails).
    const res = await postAs(w, BOARD, { _csrf: w.csrf, action: "arrange", layout: "hierarchy", top: "2" });
    expect(res.status).toBe(303);
    const sent = sentPositions(w);
    const y = (id: string): number => sent[id]?.y ?? Number.NaN;
    expect(Object.values(sent).filter((p) => p.y === y("d-tall"))).toHaveLength(1);
    expect(y("d-tall")).toBeLessThan(y("n-vessel"));
    expect(y("n-vessel")).toBeLessThan(y("n-berth"));
    expect(y("n-berth")).toBeLessThan(y("d-lark"));
  });

  it("BF6: an arrangement not offered, a top item not on the board, another's board, no token: nothing written; a refusal is not said as done", async () => {
    const w = await world();
    for (const fields of [
      { layout: "spiral", top: "0" },
      { layout: "", top: "0" },
      { layout: "circle", top: "4" },
      { layout: "circle", top: "-1" },
      { layout: "circle", top: "one" },
    ]) {
      const res = await postAs(w, BOARD, { _csrf: w.csrf, action: "arrange", ...fields });
      expect(res.status, JSON.stringify(fields)).toBe(404);
    }
    expect((await postAs(w, `${BOARD}&add=item`, { _csrf: w.csrf, action: "arrange", layout: "tidy", top: "0" })).status).toBe(404);
    expect((await postAs(w, `/cases/boards?case=${CASE}&board=b-shift`, { _csrf: w.csrf, action: "arrange", layout: "tidy", top: "0" })).status).toBe(404);
    expect((await postAs(w, BOARD, { action: "arrange", layout: "tidy", top: "0" })).status).toBe(403);
    expect(writes(w.conduit.calls)).toEqual([]);
    // The layout route refusing, or failing: never a 303, never the banner.
    for (const answer of [
      { status: 404, body: { error: "board_not_found" } },
      // The review's S4: the route's own refusal of a non-creator, after the pages' own checks passed.
      { status: 403, body: { error: "not_the_boards_creator" } },
      { status: 500, body: {} },
    ]) {
      const refused = await world({ layout_answer: answer });
      const res = await postAs(refused, BOARD, { _csrf: refused.csrf, action: "arrange", layout: "tidy", top: "0" });
      expect(res.status, String(answer.status)).toBe(answer.status === 500 ? 502 : 404);
      const after = await getAs(refused, BOARD);
      expect(bannerOf(after.text)).toBe("");
    }
  });

  it("BF7: each arrangement is what its name says, on the board, and the same twice", async () => {
    const { arrangeBoard, ARRANGE_LAYOUTS } = await arrangeModule();
    expect(ARRANGE_LAYOUTS.map((l) => ({ value: l.value, text: l.text }))).toEqual(ARRANGEMENTS);
    const items = [{ type: "Person" }, { type: "Vessel" }, { type: "Person" }, { type: "Location" }, { type: "Vessel" }, { type: "Person" }];
    const links = [
      { from: 0, to: 1 },
      { from: 1, to: 3 },
      { from: 3, to: 4 },
    ];
    for (const { value } of ARRANGEMENTS) {
      const at = arrangeBoard(value, items, links, 0);
      expect(at).toHaveLength(items.length);
      for (const p of at) {
        expect(p.x, value).toBeGreaterThanOrEqual(0.05);
        expect(p.x, value).toBeLessThanOrEqual(0.95);
        expect(p.y, value).toBeGreaterThanOrEqual(0.05);
        expect(p.y, value).toBeLessThanOrEqual(0.95);
      }
      expect(arrangeBoard(value, items, links, 0), value).toEqual(at);
      // No two items on one place.
      expect(new Set(at.map((p) => `${p.x},${p.y}`)).size, value).toBe(items.length);
    }
    // Tidy: rows of equal steps, read left to right then down.
    const tidy = arrangeBoard("tidy", items, links, 0);
    expect(tidy[0]?.y).toBe(tidy[1]?.y);
    expect(tidy[0]?.x).toBeLessThan(tidy[1]?.x as number);
    expect(tidy[items.length - 1]?.y).toBeGreaterThan(tidy[0]?.y as number);
    // Circle: every item as far from the middle on the board as drawn (960 by 480), so a circle, not an oval.
    const circle = arrangeBoard("circle", items, links, 0);
    const reach = circle.map((p) => Math.hypot((p.x - 0.5) * 960, (p.y - 0.5) * 480));
    for (const r of reach) expect(Math.abs(r - (reach[0] as number))).toBeLessThan(0.01);
    // Cluster: one column for each type, in the order the types are first met.
    const cluster = arrangeBoard("cluster", items, links, 0);
    expect(cluster[0]?.x).toBe(cluster[2]?.x);
    expect(cluster[0]?.x).toBe(cluster[5]?.x);
    expect(cluster[1]?.x).toBe(cluster[4]?.x);
    expect(cluster[0]?.x).toBeLessThan(cluster[1]?.x as number);
    expect(cluster[1]?.x).toBeLessThan(cluster[3]?.x as number);
    // Hierarchy from item 3: it alone on top, its links' other ends next, theirs after; an unlinked item on the last row.
    const tree = arrangeBoard("hierarchy", items, links, 3);
    expect(tree.filter((p) => p.y === tree[3]?.y)).toHaveLength(1);
    expect(tree[1]?.y).toBe(tree[4]?.y);
    expect(tree[3]?.y).toBeLessThan(tree[1]?.y as number);
    expect(tree[1]?.y).toBeLessThan(tree[0]?.y as number);
    expect(tree[0]?.y).toBeLessThan(tree[2]?.y as number);
    expect(tree[2]?.y).toBe(tree[5]?.y);
    // Organic: linked items end nearer each other than the board's unlinked pairs do, on the whole.
    const organic = arrangeBoard("organic", items, links, 0);
    const gap = (a: number, b: number): number => Math.hypot(((organic[a]?.x ?? 0) - (organic[b]?.x ?? 0)) * 960, ((organic[a]?.y ?? 0) - (organic[b]?.y ?? 0)) * 480);
    const linked = links.map((l) => gap(l.from, l.to));
    const unlinked: number[] = [];
    for (let a = 0; a < items.length; a += 1) for (let b = a + 1; b < items.length; b += 1) if (!links.some((l) => (l.from === a && l.to === b) || (l.from === b && l.to === a))) unlinked.push(gap(a, b));
    const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(mean(linked)).toBeLessThan(mean(unlinked));
    // An arrangement it does not know places nothing.
    expect(() => arrangeBoard("spiral", items, links, 0)).toThrow();
  });
});

describe("a file dropped on an item (FE3, R94)", () => {
  it("BF8: the creator's board holds its own items' picture form, hidden, posting the upload to the board; no script shows it; others have none", async () => {
    const w = await world();
    const page = await getAs(w, BOARD);
    const d = mainOf(page.text);
    const form = formFor(d, "upload-picture");
    expect(form).toBeDefined();
    expect(form?.closest("[hidden]")).not.toBeNull();
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe(BOARD);
    expect(form?.getAttribute("enctype")).toBe("multipart/form-data");
    expect(form?.querySelector<HTMLInputElement>("input[name='node']")?.value).toBe("");
    expect(form?.querySelector<HTMLInputElement>("input[type='file'][name='file']")).not.toBeNull();
    expect(form?.querySelector("textarea[name='source_note']")).not.toBeNull();
    expect(form?.querySelectorAll("input[type='radio'][name='marking']").length).toBeGreaterThan(0);
    // The module's data: which items take a dropped picture (the reader's own drawn ones), and where a double-click adds.
    const data = JSON.parse(d.getElementById("page-data")?.textContent ?? "{}") as { addForm?: string; items?: { id: string; picture?: boolean }[] };
    expect(data.addForm).toBe(`${BOARD}&add=item`);
    expect(data.items?.map((i) => [i.id, i.picture])).toEqual(SHOWN.map((id) => [id, id === "d-tall" || id === "d-lark"]));
    // The words a script shows with it are on the page too, hidden: how to add, link and drop.
    // The review's S5: the prototype's tool-row line, as far as the build does it, above the picture under Arrange.
    expect(words(d.getElementById("board-hint"))).toBe(
      'Arrange with "Hierarchy" after choosing an item to put it at the top · Double-click to add an item · drag from the ● on an item to link it · drop a picture on one of your own items to attach it · N adds an item beside the one you are on',
    );
    expect(d.getElementById("board-hint")?.hasAttribute("hidden")).toBe(true);
    const arrange = formFor(d, "arrange") as HTMLFormElement;
    const picture = d.querySelector("svg.board-picture") as Element;
    const hint = d.getElementById("board-hint") as Element;
    expect(arrange.compareDocumentPosition(hint) & 4, "the hint after Arrange").toBe(4);
    expect(hint.compareDocumentPosition(picture) & 4, "the hint before the picture").toBe(4);
    const other = await world({ as: BLAKE });
    const theirs = mainOf((await getAs(other, BOARD)).text);
    expect(formFor(theirs, "upload-picture")).toBeUndefined();
    expect(theirs.getElementById("board-hint")).toBeNull();
  });

  it("BF9: the board's own copy of the form, posted with no picture page asked first, is said in the item's name, once (the review's S8)", async () => {
    const w = await world();
    const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001", "hex");
    const upload = () =>
      request(w.app)
        .post(BOARD)
        .set("Cookie", w.cookie)
        .field("_csrf", w.csrf)
        .field("action", "upload-picture")
        .field("node", "d-tall")
        .field("marking", "OFFICIAL")
        .field("source_note", "Taken at the quay")
        .attach("file", PNG, "harbour.png");
    // The board drawn for its creator, as the drop's form is posted from it.
    expect((await getAs(w, BOARD)).status).toBe(200);
    const sent = await upload();
    expect(sent.status).toBe(303);
    expect(bannerOf((await getAs(w, BOARD)).text)).toBe("Picture added to Tall man.");
    // The names are the board's last view's, used once, as the picture page's are: a second post with no board drawn between names none.
    expect((await upload()).status).toBe(303);
    expect((await upload()).status).toBe(303);
    expect(bannerOf((await getAs(w, BOARD)).text)).toBe("Picture added to The item.");
  });
});
