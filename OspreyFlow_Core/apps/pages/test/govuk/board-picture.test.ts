/**
 * A board drawn as a picture above its tables on the GOV.UK tree (slice GG4e1; ADR-143 C6 and decision 4; ADR-152 decisions 1, 5 and 8;
 * FUNCTIONS row `drawing-boards`; scenario BD48 to BD55 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first):
 * the view model (`server/views/boardPicture.ts`) and the SVG the real service writes, over the real page list and a fixture Conduit that
 * sends a stored place only for an item the reader is shown, as the route does (`boardsConduit.ts`). The browser's half (the page under the
 * real security policy, in Chromium and WebKit) is `test/csp/board-picture.spec.ts`; `tests/glass_trees/test_govuk_boards_scenario.py`
 * holds the scenario and this file in step.
 *
 * The surface is 960 by 480: a stored place is a fraction of its width and height, and is kept within 0.05 and 0.95, as the React board
 * draws it (`apps/workspace/src/boards/boards.css`, `.board__surface` 480 high; `boardModel.ts`, `placed` and `clamp`). An item with no
 * stored place is put on a grid, columns 160 apart and rows 120 apart, below the lowest stored place; the surface grows taller when the
 * grid does not fit (the conductor's two answers of 28 November 2026).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an item away from its stored place, a link not a line between its ends, a drawn item or link not dashed by class          -> BD48
 *  - an item the reader is not sent drawn, leaving a gap, a line ending in space, a place of the layout's own keys             -> BD49
 *  - a label written as markup, cut with no mark, an id of a node anywhere in the SVG                                          -> BD50
 *  - a style attribute, a colour attribute, a colour not a token's, a drawn class not dashed on the drawn colour               -> BD51
 *  - an unplaced reference on another item, off the surface, above a stored place, or its place written                        -> BD52
 *  - a board past 500 items drawn in part, or a table cut                                                                     -> BD53
 *  - the picture needing a script, without its name, or holding a tab stop                                                    -> BD54
 * Every planted fault is the real page (or the real file, the real view's input, or the real view model at its one call site) with one
 * thing changed, run through the same function that finds nothing in the real one (BD55, rule 15).
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildAssets } from "../../scripts/assets.mjs";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { BOARDS_WORDS, CENSUS, boardView } from "../../server/views/boardsWords.js";
import { testClock } from "../support/clock.js";
import { FRAME_READS } from "../support/frameRead.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { boardsConduit, openedOf } from "./boardsConduit.js";
import type { Board, BoardsConduit, BoardsConduitOptions, Item, Link, Marking, Reader } from "./boardsConduit.js";
import type * as BoardPictureModule from "../../server/views/boardPicture.js";

/** Case 10's fault, off unless BD55 turns it on: the view model reads the layout's keys rather than the items the route sent. It stands
 * at the view model's one real call (`boardView`'s, which the served page goes through); off, every call is the real one, unchanged. */
const planted = vi.hoisted(() => ({ itemsFromLayoutKeys: false }));
vi.mock("../../server/views/boardPicture.js", async (importOriginal) => {
  const real = await importOriginal<typeof BoardPictureModule>();
  const boardPicture: typeof real.boardPicture = (nodes, links, layout) => {
    const keyed = Object.keys(layout).map((id) => nodes.find((n) => n.id === id) ?? { id, label: id, drawn: false });
    return real.boardPicture(planted.itemsFromLayoutKeys ? keyed : nodes, links, layout);
  };
  return { ...real, boardPicture };
});

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "c-picture";
const UNIT = "picture-unit";
const ME = "acct-pat";
const PATH = `/cases/boards?case=${CASE}&board=b-picture`;
const PICTURE_NAME = "A picture of the board; the same items and links are in the tables below";
const TOO_LARGE = "This board is too large to draw here. Its items and links are all in the tables below.";

// ------------------------------------------------------------------------------------------------ the world

const assertion = (item: string, label: string): NonNullable<Item["drawn"]> => ({
  label,
  grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" },
  source_note: "Seen from the quay",
  source_document: null,
  asserted_by: ME,
  item_id: item,
  board_id: "b-picture",
});
const loaded = (id: string, name: string, marking: Marking = "OFFICIAL"): Item => ({ id, type: "Vessel", properties: { name }, marking });
const drawn = (id: string, label: string, marking: Marking = "OFFICIAL"): Item => ({ id, type: "Person", properties: {}, marking, drawn: assertion(`i-${id}`, label) });
const tie = (id: string, source: string, target: string, isDrawn: boolean, marking: Marking = "OFFICIAL"): Link => ({
  id,
  type: "KNOWS",
  source,
  target,
  marking,
  ...(isDrawn ? { drawn: assertion(`i-${id}`, `Tie ${id}`) } : {}),
});

/** Three drawn items and two loaded, with three links (two drawn, one loaded), each at its own stored place. */
const ITEMS: Item[] = [
  loaded("node-ledger-a", "Morning Star"),
  loaded("node-ledger-b", "Grey Heron"),
  drawn("node-drawn-c", "Tall man"),
  drawn("node-drawn-d", "White van"),
  drawn("node-drawn-e", "Night crew"),
];
const LINKS: Link[] = [
  tie("edge-seen", "node-drawn-c", "node-ledger-a", true),
  tie("edge-owns", "node-ledger-a", "node-ledger-b", false),
  tie("edge-used", "node-drawn-d", "node-drawn-e", true),
];
const PLACES: Record<string, { x: number; y: number }> = {
  "node-ledger-a": { x: 0.2, y: 0.25 },
  "node-ledger-b": { x: 0.5, y: 0.25 },
  "node-drawn-c": { x: 0.2, y: 0.75 },
  "node-drawn-d": { x: 0.5, y: 0.5 },
  "node-drawn-e": { x: 0.75, y: 0.75 },
};
const BOARD: Board = {
  id: "b-picture",
  case_id: CASE,
  name: "Quay picture",
  created_by: ME,
  created_at: "2026-11-20T09:30:00Z",
  shared: true,
  references: ["node-ledger-a", "node-ledger-b"],
  drawn: ["node-drawn-c", "node-drawn-d", "node-drawn-e"],
  layout: PLACES,
  storedOnly: true,
};

interface WorldOf {
  items?: Item[];
  links?: Link[];
  board?: Partial<Board>;
  as?: string;
  clearance?: Marking;
  board_answer?: { status: number; body: unknown };
}

interface World {
  app: Express;
  conduit: BoardsConduit;
  reader: Reader;
  options: BoardsConduitOptions;
  cookie: string;
}

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world(given: WorldOf = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, id: given.as ?? ME, unit: UNIT, rights: ["investigate"], cases: [CASE], clearance: given.clearance ?? "OFFICIAL" };
  const options: BoardsConduitOptions = {
    readers: [reader],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: [{ ...BOARD, ...given.board }],
    items: given.items ?? ITEMS,
    links: given.links ?? LINKS,
    ...(given.board_answer ? { board_answer: given.board_answer } : {}),
  };
  const conduit = await boardsConduit(options);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 5 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, reader, options, cookie };
}

async function page(w: World): Promise<string> {
  const res = await request(w.app).get(PATH).set("Cookie", w.cookie);
  expect(res.status).toBe(200);
  return res.text;
}

/** The body the fixture sends this reader for the board, as the route sends it. */
const sentTo = (w: World): Record<string, unknown> => JSON.parse(JSON.stringify(openedOf(w.options.boards[0] as Board, w.reader, w.options, UNIT))) as Record<string, unknown>;

// ------------------------------------------------------------------------------------------------ reading the picture

const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const classesOf = (tag: string): string[] => (attr(tag, "class") ?? "").split(/\s+/).filter(Boolean);
const svgsOf = (html: string): string[] => [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map((m) => m[0]);

interface Mark {
  x: number;
  y: number;
  width: number;
  height: number;
  drawn: boolean;
  label: string;
}
interface Line {
  from: [number, number];
  to: [number, number];
  drawn: boolean;
}
interface Picture {
  svg: string;
  open: string;
  viewBox: number[];
  items: Mark[];
  lines: Line[];
}

/** The one picture of a page: each item's centre (its box and the label written on it) and each line's two ends. */
function pictureOf(html: string): Picture {
  const found = svgsOf(html);
  expect(found, "the page holds exactly one SVG picture").toHaveLength(1);
  const svg = found[0] as string;
  const open = /^<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const items = [...svg.matchAll(/(<rect\b[^>]*\bclass="board-picture__item\b[^>]*>)(?:<\/rect>)?\s*(<text\b[^>]*>)([^<]*)<\/text>/g)].map((m) => {
    const box = m[1] as string;
    const width = Number(attr(box, "width"));
    const height = Number(attr(box, "height"));
    const x = Number(attr(box, "x")) + width / 2;
    const y = Number(attr(box, "y")) + height / 2;
    expect([Number(attr(m[2] as string, "x")), Number(attr(m[2] as string, "y"))], "the label is written on its item").toEqual([x, y]);
    return { x, y, width, height, drawn: classesOf(box).includes("board-picture__item--drawn"), label: unescape(m[3] as string) };
  });
  expect(items.length, "every item's box has its label").toBe([...svg.matchAll(/class="board-picture__item\b(?!_)/g)].length);
  const lines = [...svg.matchAll(/<line\b[^>]*>/g)].map((m): Line => ({
    from: [Number(attr(m[0], "x1")), Number(attr(m[0], "y1"))],
    to: [Number(attr(m[0], "x2")), Number(attr(m[0], "y2"))],
    drawn: classesOf(m[0]).includes("board-picture__line--drawn"),
  }));
  return { svg, open, viewBox: (attr(open, "viewBox") ?? "").split(" ").map(Number), items, lines };
}

const at = (x: number, y: number): string => `${x},${y}`;
const mark = (m: Mark): string => `${m.label} at ${at(m.x, m.y)} ${m.drawn ? "drawn" : "loaded"}`;
const line = (l: Line): string => `${at(...l.from)} to ${at(...l.to)} ${l.drawn ? "drawn" : "loaded"}`;

/** What the five-item board's picture holds: each place is the stored fraction of 960 by 480. */
const EXPECTED_ITEMS = [
  "Morning Star at 192,120 loaded",
  "Grey Heron at 480,120 loaded",
  "Tall man at 192,360 drawn",
  "White van at 480,240 drawn",
  "Night crew at 720,360 drawn",
];
const EXPECTED_LINES = ["192,360 to 192,120 drawn", "192,120 to 480,120 loaded", "480,240 to 720,360 drawn"];

/** Every difference between a picture and the items and lines wanted of it, in the order sent. */
function drawingProblems(picture: Picture, items: string[], lines: string[]): string[] {
  const found: string[] = [];
  if (JSON.stringify(picture.items.map(mark)) !== JSON.stringify(items)) found.push(`the items are ${JSON.stringify(picture.items.map(mark))}, not ${JSON.stringify(items)}`);
  if (JSON.stringify(picture.lines.map(line)) !== JSON.stringify(lines)) found.push(`the lines are ${JSON.stringify(picture.lines.map(line))}, not ${JSON.stringify(lines)}`);
  return found;
}

/** A line that does not run between the centres of two items of the picture ends in space. */
function looseLines(picture: Picture): string[] {
  const centres = new Set(picture.items.map((i) => at(i.x, i.y)));
  return picture.lines.filter((l) => !centres.has(at(...l.from)) || !centres.has(at(...l.to))).map((l) => `a line ends in space: ${line(l)}`);
}

/** Two items one on another, and an item off the surface. */
function crowdingProblems(picture: Picture): string[] {
  const found: string[] = [];
  const [, , width = 0, height = 0] = picture.viewBox;
  picture.items.forEach((a, i) => {
    if (a.x - a.width / 2 < 0 || a.y - a.height / 2 < 0 || a.x + a.width / 2 > width || a.y + a.height / 2 > height) found.push(`${a.label} is off the surface`);
    for (const b of picture.items.slice(i + 1)) {
      if (Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2) found.push(`${b.label} is on ${a.label}`);
    }
  });
  return found;
}

/** An inline style anywhere on the page, a style element, or a colour or dash written on the picture rather than by class. */
function styleProblems(html: string): string[] {
  const found: string[] = [];
  if (/\sstyle\s*=/i.test(html)) found.push("an inline style attribute");
  if (/<style\b/i.test(html)) found.push("a style element");
  for (const svg of svgsOf(html)) {
    if (/\s(?:fill|stroke|stroke-width|stroke-dasharray|color)\s*=/i.test(svg)) found.push("a colour or a dash written as an attribute of the picture");
    if (/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i.test(svg)) found.push("a colour written in the picture");
  }
  return found;
}

/** The picture's rules, each on its own line of the design package's `primitives.css`, which the pages' stylesheet is built from (the
 * pages service keeps no stylesheet of its own). A rule of the picture written any other way would be missed, so that is refused. */
function pictureSheet(): string {
  const css = read(CORE, "packages", "design", "primitives.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const lines = css.split("\n").filter((l) => /^\.board-picture[\w-]* \{[^{}]*\}$/.test(l));
  expect(lines.length, "every rule naming the picture is one line of its own").toBe(css.split(".board-picture").length - 1);
  return lines.join("\n");
}
const TOKENS = (): string => read(CORE, "packages", "design", "tokens.css");

/** The rules of the picture's stylesheet: `[selector, {property: value}]`. */
function rulesOf(css: string): [string, Record<string, string>][] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [
    (m[1] as string).trim(),
    Object.fromEntries((m[2] as string).split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])),
  ]);
}

/** Every colour of the picture's stylesheet that is not a token's, and a drawn class not dashed on the drawn colour. */
function sheetProblems(css: string, tokens: string): string[] {
  const found: string[] = [];
  if (/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i.test(css)) found.push("a literal colour in the stylesheet");
  const rules = rulesOf(css);
  for (const [selector, declared] of rules) {
    for (const property of ["fill", "stroke", "color", "background"]) {
      const value = declared[property];
      if (value === undefined || value === "none") continue;
      const token = /^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1];
      if (token === undefined || !new RegExp(`${token}\\s*:`).test(tokens)) found.push(`${selector} { ${property}: ${value} } is not a token of tokens.css`);
    }
  }
  const rule = (selector: string): Record<string, string> => Object.assign({}, ...rules.filter(([s]) => s === selector).map(([, d]) => d));
  for (const part of ["line", "item"]) {
    const dashed = rule(`.board-picture__${part}--drawn`);
    if (dashed["stroke"] !== "var(--warning)" || dashed["stroke-width"] !== "2" || dashed["stroke-dasharray"] !== "6 4") found.push(`the drawn ${part} is not dashed 6 4, 2 wide, on var(--warning): ${JSON.stringify(dashed)}`);
    const plain = rule(`.board-picture__${part}`);
    if (plain["stroke"] === undefined || plain["stroke"] === "var(--warning)" || "stroke-dasharray" in plain) found.push(`the loaded ${part} is not plain: ${JSON.stringify(plain)}`);
  }
  return found;
}

/** The picture's name and role, and anything in it a keyboard would stop on. */
function nameProblems(picture: Picture): string[] {
  const found: string[] = [];
  if (attr(picture.open, "role") !== "img") found.push("the picture is not role img");
  if (unescape(attr(picture.open, "aria-label") ?? "") !== PICTURE_NAME) found.push(`the picture's name is ${JSON.stringify(attr(picture.open, "aria-label"))}`);
  if (/\stabindex=|<a\b|<button\b|<input\b|\scontenteditable|\sfocusable="true"/i.test(picture.svg)) found.push("the picture holds something in the tab order");
  return found;
}

/** A node's or a link's id anywhere in the picture, or an attribute that would hold one. */
function idProblems(picture: Picture, ids: string[]): string[] {
  const found = ids.filter((id) => picture.svg.includes(id)).map((id) => `the picture holds ${id}`);
  if (/\sid=|\sdata-[a-z-]+=|<title\b|<desc\b/i.test(picture.svg)) found.push("the picture has an id, a data attribute, a title or a description");
  return found;
}

/** Any markup in the picture but the five kinds it draws with. */
const markupProblems = (picture: Picture): string[] => [...picture.svg.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1] as string).filter((tag) => !["svg", "rect", "line", "text"].includes(tag)).map((tag) => `the picture holds a <${tag}> element`);

/** The picture must be on the page as served, with no script to draw it. */
function scriptsOffProblems(html: string): string[] {
  const found: string[] = [];
  if (svgsOf(html).length !== 1) found.push("the page as served holds no picture");
  for (const s of html.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script that is not a data block");
  return found;
}

const tableRows = (html: string, caption: string): number => {
  const table = [...html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/g)].map((m) => m[0]).find((t) => t.includes(`>${caption}</caption>`));
  return table === undefined ? 0 : [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? "").matchAll(/<tr\b/g)].length;
};

/** The board's own reads, once each and nothing written: the board, then GG4f1's matches, drawn watches and `/v1/me`, GG4f2's pictures and
 * GG4f3's promotions (BD9). */
const BOARD_READ = `GET /v1/investigations/${CASE}/boards/b-picture`;
const BOARD_READS = [BOARD_READ, `${BOARD_READ}/matches`, `GET /v1/investigations/${CASE}/drawn-watches`, "GET /v1/me", `${BOARD_READ}/pictures`, `${BOARD_READ}/promotions`];
const boardCalls = (made: string[]): string[] => (JSON.stringify(made) === JSON.stringify([...BOARD_READS, ...FRAME_READS]) ? [] : [`the page asked ${JSON.stringify(made)}, not the board's reads`]);

/** A board of `count` loaded references and no stored place, as a board made from a selection is. */
function selection(count: number): WorldOf {
  const items = Array.from({ length: count }, (_, i) => loaded(`node-ref-${i}`, `Ref ${i}`));
  const links = items.slice(1).map((item, i) => tie(`edge-ref-${i}`, `node-ref-${i}`, item.id, false));
  return { items, links, board: { references: items.map((i) => i.id), drawn: [], layout: {} } };
}

/** What a board past the picture's limit must be: the sentence, no picture and no part of one, and every row of the tables. */
function tooLargeProblems(html: string, items: number): string[] {
  const found: string[] = [];
  if (svgsOf(html).length !== 0 || /board-picture__(?:item|line|surface)/.test(html)) found.push("a picture, or part of one, is drawn");
  if (!textOf(html).includes(TOO_LARGE)) found.push("the sentence is not said");
  if (tableRows(html, BOARDS_WORDS.loadedCaption) !== items) found.push(`the loaded table has ${tableRows(html, BOARDS_WORDS.loadedCaption)} rows, not ${items}`);
  if (tableRows(html, BOARDS_WORDS.linksCaption) !== items - 1) found.push(`the links table has ${tableRows(html, BOARDS_WORDS.linksCaption)} rows, not ${items - 1}`);
  return found;
}

// ------------------------------------------------------------------------------------------------ two readers

const HIDDEN_ITEMS: Item[] = [...ITEMS, drawn("node-secret-f", "Hidden source", "SECRET")];
const HIDDEN_LINKS: Link[] = [...LINKS, tie("edge-secret", "node-drawn-c", "node-secret-f", true, "SECRET"), tie("edge-high", "node-ledger-a", "node-ledger-b", true, "SECRET")];
/** The hidden item stored lowest of all, and unplaced references beside it: a grid measured from it would move them. */
const HIDDEN_BOARD: Partial<Board> = {
  references: ["node-ledger-a", "node-ledger-b"],
  drawn: [...BOARD.drawn, "node-secret-f"],
  layout: { ...PLACES, "node-secret-f": { x: 0.5, y: 0.95 } },
};

/** What a place sent for an item that was not changes, which must be nothing: not the view, and not the picture served (neither a mark,
 * nor where the grid begins, nor how tall the surface is). The board has one stored place, so its other items stand on the grid. */
async function layoutKeyProblems(): Promise<string[]> {
  const unplaced = { ...BOARD, layout: { "node-ledger-a": PLACES["node-ledger-a"] as { x: number; y: number } } };
  const w = await world({ board: unplaced });
  const body = sentTo(w);
  const withKey = { ...body, layout: { ...(body["layout"] as Record<string, unknown>), "node-secret-f": { x: 0.5, y: 0.95 } } };
  const view = boardView(CASE, "b-picture", body);
  expect(view).toBeDefined();
  const found: string[] = [];
  if (!isDeepStrictEqual(boardView(CASE, "b-picture", withKey), view)) found.push("a place for an item not sent changes the view");
  const keyed = await world({ board: unplaced, board_answer: { status: 200, body: withKey } });
  const [asSent, served] = [pictureOf(await page(w)), pictureOf(await page(keyed))];
  if (served.svg !== asSent.svg) {
    const places = new Set(asSent.items.map((i) => at(i.x, i.y)));
    const added = served.items.map((i) => at(i.x, i.y)).filter((place) => !places.has(place));
    found.push(`a place for an item not sent changes the picture served, adding items at ${JSON.stringify(added)}`);
  }
  return found;
}

describe("a board drawn as a picture on its GOV.UK page (scenario BD)", () => {
  it("BD48: the picture holds each item at its stored place and each link as a line between its ends, the drawn ones by the drawn class, above the tables", async () => {
    const w = await world();
    const html = await page(w);
    const picture = pictureOf(html);
    expect(picture.viewBox).toEqual([0, 0, 960, 480]);
    expect(drawingProblems(picture, EXPECTED_ITEMS, EXPECTED_LINES)).toEqual([]);
    expect(looseLines(picture)).toEqual([]);
    expect(crowdingProblems(picture)).toEqual([]);
    expect(html.indexOf("<svg")).toBeGreaterThan(html.indexOf("<h1>"));
    expect(html.indexOf("<svg")).toBeLessThan(html.indexOf(`<h2>${BOARDS_WORDS.drawnCaption}</h2>`));
    // The lines are drawn first, so an item stands over the ends of its links.
    expect(picture.svg.lastIndexOf("<line")).toBeLessThan(picture.svg.indexOf('class="board-picture__item'));
    // The tables stay, whole.
    expect([tableRows(html, BOARDS_WORDS.drawnCaption), tableRows(html, BOARDS_WORDS.loadedCaption), tableRows(html, BOARDS_WORDS.linksCaption)]).toEqual([3, 2, 3]);
    // A stored place is kept within the React board's 0.05 to 0.95, and 0, 0 is a stored place, never one for the grid.
    const edge = await world({ board: { layout: { ...PLACES, "node-ledger-a": { x: 0, y: 0 }, "node-drawn-e": { x: 1.4, y: 1 } } } });
    const clamped = pictureOf(await page(edge));
    expect(clamped.items.map(mark)).toEqual(["Morning Star at 48,24 loaded", ...EXPECTED_ITEMS.slice(1, 4), "Night crew at 912,456 drawn"]);
    expect(clamped.viewBox).toEqual([0, 0, 960, 480]);
    expect(crowdingProblems(clamped)).toEqual([]);
    // A board with no item draws no picture.
    const none = await world({ items: [], links: [], board: { references: [], drawn: [], layout: {} } });
    expect(svgsOf(await page(none))).toEqual([]);
    // The layout is drawn, so it is read strictly: a place of another shape is a body the page cannot draw from.
    const body = sentTo(w);
    expect(boardView(CASE, "b-picture", body)).toBeDefined();
    for (const wrong of [3, "here", null, {}, { x: 0.5 }, { y: 0.5 }, { x: "0.5", y: 0.5 }, { x: 0.5, y: null }, [0.5, 0.5]]) {
      expect(boardView(CASE, "b-picture", { ...body, layout: { ...PLACES, "node-ledger-a": wrong } }), JSON.stringify(wrong)).toBeUndefined();
    }
    expect(CENSUS.BoardOpened.drawn as readonly string[]).toContain("layout");
    expect(CENSUS.BoardOpened.left as readonly string[]).not.toContain("layout");
  });

  it("BD49: an item the reader is not sent is in no part of the picture, and two readers each see only what the route sent them", async () => {
    const lower = await world({ items: HIDDEN_ITEMS, links: HIDDEN_LINKS, board: HIDDEN_BOARD });
    const higher = await world({ items: HIDDEN_ITEMS, links: HIDDEN_LINKS, board: HIDDEN_BOARD, clearance: "SECRET" });
    const low = pictureOf(await page(lower));
    const high = pictureOf(await page(higher));
    expect(drawingProblems(low, EXPECTED_ITEMS, EXPECTED_LINES)).toEqual([]);
    expect(drawingProblems(high, [...EXPECTED_ITEMS, "Hidden source at 480,456 drawn"], [...EXPECTED_LINES, "192,360 to 480,456 drawn", "192,120 to 480,120 drawn"])).toEqual([]);
    expect(looseLines(low)).toEqual([]);
    expect(low.svg).not.toContain("Hidden");
    // No gap: the lower reader's picture is the very picture of a board the hidden item and its links were never on.
    expect(low.svg).toBe(pictureOf(await page(await world())).svg);
    // The view model draws from the items sent, never from the layout's own keys. (The fixture, as the route, sends a place only for an
    // item it sends, so the two readers above cannot tell this apart: the place of an item not sent is put into the body here.)
    expect(await layoutKeyProblems()).toEqual([]);
    // And no line to an end that is not among the items given, in the view model itself (the page refuses such a body whole: BD4).
    const { boardPicture } = await import("../../server/views/boardPicture.js");
    const built = boardPicture(
      [{ id: "a", label: "A", drawn: false }, { id: "b", label: "B", drawn: false }],
      [{ source: "a", target: "b", drawn: false }, { source: "a", target: "gone", drawn: true }, { source: "gone", target: "b", drawn: true }],
      { a: { x: 0.2, y: 0.5 }, b: { x: 0.8, y: 0.5 }, gone: { x: 0.5, y: 0.5 } },
    );
    expect(built?.kind === "picture" ? built.lines : undefined).toEqual([{ x1: 192, y1: 240, x2: 768, y2: 240, drawn: false }]);
  });

  it("BD50: each label is written as text, escaped, a long one cut with a mark and whole in its table, and no id is anywhere in the picture", async () => {
    const long = "A very long label that no box could ever hold";
    const astral = `${"𝔸".repeat(14)}𝔹𝔹`;
    const items = ITEMS.map((i) =>
      i.id === "node-drawn-c" ? drawn(i.id, "<script>") : i.id === "node-drawn-d" ? drawn(i.id, long) : i.id === "node-drawn-e" ? drawn(i.id, astral) : i.id === "node-ledger-b" ? loaded(i.id, 'Heron "&" <b>') : i,
    );
    const html = await page(await world({ items }));
    const picture = pictureOf(html);
    expect(picture.items.map((i) => i.label)).toEqual(["Morning Star", 'Heron "&" <b>', "<script>", "A very long la…", `${"𝔸".repeat(14)}…`]);
    expect(picture.svg).toContain("&lt;script&gt;");
    expect(markupProblems(picture)).toEqual([]);
    // Fifteen characters are written whole.
    const fits = await page(await world({ items: ITEMS.map((i) => (i.id === "node-drawn-c" ? drawn(i.id, "Fifteen letters") : i)) }));
    expect(pictureOf(fits).items[2]?.label).toBe("Fifteen letters");
    // The whole label is in its table.
    expect(unescape(html)).toContain(long);
    expect(unescape(html)).toContain(astral);
    expect(idProblems(pictureOf(await page(await world())), [...ITEMS.map((i) => i.id), ...LINKS.map((l) => l.id), ...ITEMS.flatMap((i) => (i.drawn ? [i.drawn.item_id] : [])), CASE, "b-picture", ME])).toEqual([]);
  });

  it("BD51: the page has no style attribute, the picture is coloured and dashed by class alone, and every class's colour is a token's", async () => {
    const html = await page(await world());
    expect(styleProblems(html)).toEqual([]);
    const picture = pictureOf(html);
    expect(picture.items.map((i) => i.drawn)).toEqual([false, false, true, true, true]);
    const css = pictureSheet();
    expect(sheetProblems(css, TOKENS())).toEqual([]);
    // Every class the picture names has a rule.
    const named = new Set([...html.matchAll(/class="(board-picture[^"]*)"/g)].flatMap((m) => (m[1] as string).split(/\s+/)));
    expect(named.size).toBeGreaterThanOrEqual(6);
    const selectors = rulesOf(css).map(([s]) => s);
    for (const name of named) expect(selectors, name).toContain(`.${name}`);
    // The React board's drawn colour, dashed: the page uses the same token.
    expect(read(CORE, "apps", "workspace", "src", "boards", "boards.css")).toContain(".board__line--drawn { stroke: var(--warning); stroke-width: 2; stroke-dasharray: 6 4; }");
    // And the rules are in the stylesheet the service links.
    const out = mkdtempSync(join(tmpdir(), "ospreyflow-pages-picture-assets-"));
    try {
      const built = await buildAssets({ outDir: out });
      const served = read(out, built.manifest["pages.css"] as string);
      expect(served).toMatch(/\.board-picture__line--drawn\{[^}]*stroke:var\(--warning\)/);
      expect(served).toMatch(/\.board-picture__item--drawn\{[^}]*stroke:var\(--warning\)/);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("BD52: items with no stored place stand on a grid below the stored places, none on another, the surface growing taller, and nothing is written", async () => {
    // A board made from a selection: references and no layout. Six to a row, 160 apart; rows 120 apart.
    const six = await world(selection(8));
    const html = await page(six);
    const grid = pictureOf(html);
    expect(grid.viewBox).toEqual([0, 0, 960, 480]);
    expect(grid.items.map((i) => at(i.x, i.y))).toEqual(["80,60", "240,60", "400,60", "560,60", "720,60", "880,60", "80,180", "240,180"]);
    expect(looseLines(grid)).toEqual([]);
    expect(grid.lines).toHaveLength(7);
    expect(boardCalls(six.conduit.calls.map((c) => `${c.method} ${c.url}`))).toEqual([]);
    // Below the lowest stored place: the lowest of these is at 360, so the grid begins at 480, which does not fit: the surface grows.
    const mixed = await world({ board: { layout: Object.fromEntries(Object.entries(PLACES).filter(([id]) => id.startsWith("node-drawn"))) } });
    const below = pictureOf(await page(mixed));
    expect(below.items.map(mark)).toEqual(["Morning Star at 80,480 loaded", "Grey Heron at 240,480 loaded", ...EXPECTED_ITEMS.slice(2)]);
    expect(below.viewBox).toEqual([0, 0, 960, 540]);
    expect(crowdingProblems(below)).toEqual([]);
    expect(boardCalls(mixed.conduit.calls.map((c) => `${c.method} ${c.url}`))).toEqual([]);
    // Twenty-four fit the surface; more than fit are all drawn, with none on another (the conductor's answer of 28 November).
    expect(pictureOf(await page(await world(selection(24)))).viewBox).toEqual([0, 0, 960, 480]);
    const many = pictureOf(await page(await world(selection(61))));
    expect(many.items).toHaveLength(61);
    expect(new Set(many.items.map((i) => i.label)).size).toBe(61);
    expect(crowdingProblems(many)).toEqual([]);
    expect(many.viewBox).toEqual([0, 0, 960, 1320]);
    // With a stored place near the foot of the surface too.
    const low = await world({ ...selection(40), board: { references: selection(40).board?.references as string[], drawn: [], layout: { "node-ref-3": { x: 0.5, y: 0.95 } } } });
    const footed = pictureOf(await page(low));
    expect(footed.items).toHaveLength(40);
    expect(footed.items[3]).toMatchObject({ x: 480, y: 456 });
    expect(Math.min(...footed.items.filter((_, i) => i !== 3).map((i) => i.y))).toBe(576);
    expect(crowdingProblems(footed)).toEqual([]);
  });

  it("BD53: a board of 500 items is drawn whole; one of 501 is not drawn and says so, with its tables whole", { timeout: 120_000 }, async () => {
    const at500 = await world(selection(500));
    const started = performance.now();
    const html = await page(at500);
    const served = performance.now() - started;
    const picture = pictureOf(html);
    expect(picture.items).toHaveLength(500);
    expect(picture.lines).toHaveLength(499);
    expect(crowdingProblems(picture)).toEqual([]);
    expect(textOf(html)).not.toContain(TOO_LARGE);
    // The measure the slice's report records, with its machine; no limit is gated here (a timed gate is a budget run's).
    const body = sentTo(at500);
    const viewStarted = performance.now();
    boardView(CASE, "b-picture", body);
    console.info(`BD53: 500 items and 499 links: the page served in ${served.toFixed(0)} ms (the fixture's answer included), its view model in ${(performance.now() - viewStarted).toFixed(1)} ms, ${html.length} characters`);
    const past = await page(await world(selection(501)));
    expect(tooLargeProblems(past, 501)).toEqual([]);
  });

  it("BD54: the picture is on the page as served with no script, is an image with its name, and adds nothing to the tab order", async () => {
    const html = await page(await world());
    expect(scriptsOffProblems(html)).toEqual([]);
    expect(nameProblems(pictureOf(html))).toEqual([]);
    expect(unescape(attr(pictureOf(html).open, "aria-label") ?? "")).toBe(PICTURE_NAME);
    // A reader offered no write has no control in the main landmark, picture and all.
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? "";
    expect(main).not.toMatch(/<(?:form|button|input|select|textarea)\b|\stabindex=/);
  });

  it("BD55: each check of BD48 to BD54 is red against the real page or view with one thing changed", { timeout: 120_000 }, async () => {
    const w = await world();
    const html = await page(w);
    const real = pictureOf(html);
    const changed = (from: string | RegExp, to: string): string => {
      const out = html.replace(from, to);
      expect(out, String(from)).not.toBe(html);
      return out;
    };
    // 1: a drawn item given the loaded class.
    expect(drawingProblems(pictureOf(changed(" board-picture__item--drawn", "")), EXPECTED_ITEMS, EXPECTED_LINES).join()).toContain("Tall man at 192,360 loaded");
    // 2: a line drawn to an end that is not among the items.
    expect(looseLines(pictureOf(changed(/x2="[^"]*"/, 'x2="333"'))).join()).toContain("ends in space");
    // 3: a label written as markup.
    const scripted = await page(await world({ items: ITEMS.map((i) => (i.id === "node-drawn-c" ? drawn(i.id, "<b>x</b>") : i)) }));
    expect(markupProblems(pictureOf(scripted))).toEqual([]);
    const raw = scripted.replace(/(<text\b[^>]*>)&lt;b&gt;x&lt;\/b&gt;<\/text>/, "$1<b>x</b></text>");
    expect([...(svgsOf(raw)[0] ?? "").matchAll(/<b>/g)]).toHaveLength(1);
    expect(markupProblems({ ...real, svg: svgsOf(raw)[0] as string }).join()).toContain("<b> element");
    // 4: a style on a line.
    expect(styleProblems(changed("<line ", '<line style="stroke-width:9" '))).toContain("an inline style attribute");
    expect(styleProblems(changed("<line ", '<line stroke="var(--warning)" ')).join()).toContain("written as an attribute");
    // 5: a hex colour in the stylesheet, and the drawn class not dashed.
    const css = pictureSheet();
    expect(css).toContain("stroke: var(--warning)");
    expect(sheetProblems(css.replace("stroke: var(--warning)", "stroke: #d9a63f"), TOKENS()).join()).toContain("a literal colour");
    expect(sheetProblems(css.replace("stroke: var(--warning)", "stroke: var(--amber)"), TOKENS()).join()).toContain("not a token");
    expect(sheetProblems(css.replaceAll("stroke-dasharray: 6 4", "stroke-dasharray: none"), TOKENS()).join()).toContain("is not dashed");
    // 6: a write of the layout on a render.
    const made = [...BOARD_READS, ...FRAME_READS];
    expect(boardCalls(made)).toEqual([]);
    expect(boardCalls([...made, `PUT /v1/investigations/${CASE}/boards/b-picture/layout`]).join()).toContain("/layout");
    // 7: the first 500 of 501 drawn.
    const past = await page(await world(selection(501)));
    const cut = past.replace(/<p>This board is too large[^<]*<\/p>/, svgsOf(await page(await world(selection(500))))[0] as string);
    expect(cut).not.toBe(past);
    expect(tooLargeProblems(cut, 501)).toEqual(["a picture, or part of one, is drawn", "the sentence is not said"]);
    // 8: the picture drawn only by a module.
    const moduled = changed(/<svg\b[\s\S]*?<\/svg>/, '<div data-picture></div><script type="module" src="/assets/pages/board-AAAAAAAA.js"></script>');
    expect(scriptsOffProblems(moduled)).toEqual(["the page as served holds no picture", "a script that is not a data block"]);
    // 9: an item in the tab order, and the picture without its name.
    expect(nameProblems(pictureOf(changed('<rect class="board-picture__item', '<rect tabindex="0" class="board-picture__item'))).join()).toContain("tab order");
    expect(nameProblems(pictureOf(changed('role="img"', 'role="group"'))).join()).toContain("not role img");
    // 10: a view model that draws the layout's keys rather than the route's items: BD49's own comparison, red in the view and in the
    // page served, which then holds an item where the item not sent is stored.
    planted.itemsFromLayoutKeys = true;
    try {
      expect(await layoutKeyProblems()).toEqual([
        "a place for an item not sent changes the view",
        'a place for an item not sent changes the picture served, adding items at ["480,456"]',
      ]);
    } finally {
      planted.itemsFromLayoutKeys = false;
    }
    // 11: a node's id written as the element's id.
    expect(idProblems(pictureOf(changed('<rect class="board-picture__item', '<rect id="node-ledger-a" class="board-picture__item')), ["node-ledger-a"])).toEqual([
      "the picture holds node-ledger-a",
      "the picture has an id, a data attribute, a title or a description",
    ]);
    // And two items one on another is seen (BD52's own check).
    const stacked = { ...real, items: real.items.map((i) => ({ ...i, x: 192, y: 120 })) };
    expect(crowdingProblems(stacked).join()).toContain("is on");
    expect(crowdingProblems({ ...real, viewBox: [0, 0, 960, 300] }).join()).toContain("off the surface");
  });
});
