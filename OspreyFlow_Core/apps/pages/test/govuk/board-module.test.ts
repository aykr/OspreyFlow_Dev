/**
 * The board module, moving an item and the link handle (slice GG4e2; ADR-143 C6 and C7; ADR-152 decisions 1, 3, 5 and 8; FUNCTIONS row
 * `drawing-boards`; scenario BD's rows BD102 to BD115, written first). `tests/glass_trees/test_govuk_boards_scenario.py` holds the scenario
 * and this file in step. The keyboard cases are `keyboard/board-module.spec.ts`.
 *
 * The module's parts with no DOM are run as they are (`modules/board/move.ts`), with a clock the test turns; the page's own parts (the
 * data block only for the board's creator, the link form with both ends chosen, the `/v1` forwarder's token check) are the real service
 * started for the GOV.UK tree against GR4a's boards fixture, which refuses a move as the layout route does (rule 15).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a PUT per key press, a step not 8 or 40, a place not a fraction of the surface                                         -> BD102
 *  - a drag sent before its drop                                                                                              -> BD103
 *  - the whole layout sent, a field beside `positions`, the token as a field                                                  -> BD104, BD107
 *  - a refused or failed move left at its new place, or unsaid                                                                -> BD105, BD112
 *  - two PUTs in flight, a stale place stored last                                                                            -> BD106
 *  - the link posted by the module, an end not chosen in the form                                                             -> BD108
 *  - the module attached for a reader who may not draw                                                                        -> BD109
 *  - the picture built only by the module; a style written                                                                    -> BD110, BD111
 *  - a board registry id neither offered nor listed                                                                           -> BD113, BD114
 *  - an id in the page's text or the module's words                                                                           -> BD115
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BOARD_ACTIONS } from "@ospreyflow/glass-shared";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { PROVED_IN_BOARDS_SPEC, PROVED_IN_BOARD_MODULE_SPEC, splitProblems } from "./keyboard/boardActionsProved.js";
import { BIG_STEP, MOVE_WORDS, OFFERED_BOARD_ACTIONS, PAUSE_MS, STEP, fractionOf, linkFormHref, moveQueue, nudge, sendMove } from "../../modules/board/move.js";
import type { Clock, Place, Sent } from "../../modules/board/move.js";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, BoardsConduitOptions, Item, Reader } from "./boardsConduit.js";
import { NOT_YET_OFFERED, PAGE_REGISTRIES } from "./keyboard/pageRegistries.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const CASE = "c-yard";
const UNIT = "yard-unit";
const ME = "acct-ryan";
const BOARD_PATH = `/cases/boards?case=${CASE}&board=b-yard`;
const LAYOUT = `/v1/investigations/${CASE}/boards/b-yard/layout`;
const SURFACE = { width: 960, height: 480 };

// ------------------------------------------------------------------------------------------------ a clock the test turns

function turnedClock(): Clock & { tick(ms: number): void; pending(): number } {
  let now = 0;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let id = 0;
  return {
    set: (run, ms) => {
      id += 1;
      timers.push({ at: now + ms, run, id });
      return id;
    },
    clear: (handle) => {
      timers = timers.filter((t) => t.id !== handle);
    },
    tick: (ms) => {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.run();
    },
    pending: () => timers.length,
  };
}

/** A sender that records each send and answers each when the test says. */
function heldSender() {
  const sent: { id: string; place: Place; answer: (s: Sent) => void }[] = [];
  return {
    sent,
    send: (id: string, place: Place) => new Promise<Sent>((resolve) => sent.push({ id, place, answer: resolve })),
  };
}
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

// ------------------------------------------------------------------------------------------------ the real service and fixture

const loaded = (id: string, name: string): Item => ({ id, type: "Vessel", properties: { name }, marking: "OFFICIAL" });
const BOARD: Board = {
  id: "b-yard",
  case_id: CASE,
  name: "Yard moves",
  created_by: ME,
  created_at: "2026-11-20T09:30:00Z",
  shared: true,
  references: ["n-trailer", "n-depot", "n-crate"],
  drawn: [],
  layout: { "n-trailer": { x: 0.2, y: 0.25 }, "n-depot": { x: 0.5, y: 0.25 }, "n-crate": { x: 0.75, y: 0.5 } },
  storedOnly: true,
};
const ITEMS: Item[] = [loaded("n-trailer", "Blue trailer"), loaded("n-depot", "North depot"), loaded("n-crate", "Crate 7")];

interface World {
  app: Express;
  conduit: BoardsConduit;
  options: BoardsConduitOptions;
  cookie: string;
  csrf: string;
}
const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});
async function world(given: { as?: string; rights?: string[]; viewer?: boolean; board?: Partial<Board> } = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, id: given.as ?? ME, unit: UNIT, rights: given.rights ?? ["investigate", "draw_on_boards"], cases: [CASE], ...(given.viewer ? { viewerCases: [CASE] } : {}), clearance: "OFFICIAL" };
  const options: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: [{ ...BOARD, ...given.board }], items: ITEMS.map((i) => ({ ...i })), links: [{ id: "l-1", type: "KNOWS", source: "n-trailer", target: "n-depot", marking: "OFFICIAL" }] };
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
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options, cookie, csrf: csrfFromPage(home.text) };
}
const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** A move sent through the page service's `/v1` forwarder, as the module sends it. */
const putAs = (w: World, body: unknown, token: string | null = w.csrf) => {
  const r = request(w.app).put(LAYOUT).set("Cookie", w.cookie).set("Content-Type", "application/json");
  return (token === null ? r : r.set("X-CSRF-Token", token)).send(JSON.stringify(body));
};
const dataOf = (html: string): Record<string, unknown> => JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "{}") as Record<string, unknown>;
const moduleScript = (html: string): boolean => /<script type="module" src="\/assets\/pages\/[^"]*board[^"]*\.js"/.test(html) || /data-module="board"/.test(html);

describe("the board module on the GOV.UK tree (scenario BD)", () => {
  it("BD102: an arrow key moves 8 units, 40 with Shift; one PUT after the keys stop for 400 ms, of the item's place as a fraction", async () => {
    expect(nudge({ x: 100, y: 100 }, "ArrowRight", false, SURFACE)).toEqual({ x: 100 + STEP, y: 100 });
    expect(nudge({ x: 100, y: 100 }, "ArrowUp", true, SURFACE)).toEqual({ x: 100, y: 100 - BIG_STEP });
    expect(nudge({ x: 4, y: 100 }, "ArrowLeft", false, SURFACE)).toEqual({ x: 0, y: 100 });
    expect(nudge({ x: 100, y: 100 }, "Enter", false, SURFACE)).toBeUndefined();
    expect([STEP, BIG_STEP, PAUSE_MS]).toEqual([8, 40, 400]);
    expect(fractionOf({ x: 240, y: 120 }, SURFACE)).toEqual({ x: 0.25, y: 0.25 });
    const clock = turnedClock();
    const s = heldSender();
    const q = moveQueue({ send: s.send, kept: {}, putBack: () => undefined, refused: () => undefined, clock });
    let at = { x: 0.2, y: 0.25 };
    for (let i = 0; i < 5; i += 1) {
      at = { x: at.x + 0.01, y: at.y };
      q.held("n-trailer", at);
      clock.tick(100);
    }
    expect(s.sent).toHaveLength(0);
    clock.tick(PAUSE_MS);
    expect(s.sent.map((x) => x.id)).toEqual(["n-trailer"]);
    expect(s.sent[0]?.place).toEqual(at);
    // Through the real forwarder and fixture: the move is kept, and the board's next read draws it there.
    const w = await world();
    expect((await putAs(w, { positions: { "n-trailer": { x: 0.3, y: 0.4 } } })).status).toBe(204);
    expect(w.options.boards[0]?.layout?.["n-trailer"]).toEqual({ x: 0.3, y: 0.4 });
    const again = await getAs(w, BOARD_PATH);
    // FE3: each item also says whether a dropped file may be its picture: a loaded item never.
    expect((dataOf(again.text)["items"] as { id: string; x: number; y: number }[]).find((i) => i.id === "n-trailer")).toEqual({ id: "n-trailer", x: 288, y: 192, picture: false, withdraw: null });
  });

  it("BD103: a drag is sent on its drop, at once, and never before", async () => {
    const clock = turnedClock();
    const s = heldSender();
    const q = moveQueue({ send: s.send, kept: {}, putBack: () => undefined, refused: () => undefined, clock });
    expect(s.sent).toHaveLength(0);
    q.dropped("n-depot", { x: 0.6, y: 0.3 });
    expect(s.sent.map((x) => [x.id, x.place])).toEqual([["n-depot", { x: 0.6, y: 0.3 }]]);
    expect(clock.pending()).toBe(0);
  });

  it("BD104: the PUT's body is exactly the one item's place; the token is in its header", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const sent = await sendMove(CASE, "b-yard", "tok-1", "n-crate", { x: 0.7, y: 0.5 }, async (url, init) => {
      seen.push({ url, init });
      return new Response(null, { status: 204 });
    });
    expect(sent).toBe("kept");
    expect(seen[0]?.url).toBe(LAYOUT);
    expect(seen[0]?.init.method).toBe("PUT");
    expect((seen[0]?.init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("tok-1");
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({ positions: { "n-crate": { x: 0.7, y: 0.5 } } });
    // The fixture refuses a body that is not a `BoardMove` (`extra="forbid"`), as the route does.
    const w = await world();
    expect((await putAs(w, { positions: { "n-crate": { x: 0.7, y: 0.5 } }, _csrf: w.csrf })).status).toBe(422);
    expect((await putAs(w, { layout: {} })).status).toBe(422);
  });

  it("BD105: a refused or failed move puts the item back where the board last kept it, and says so", async () => {
    const clock = turnedClock();
    const s = heldSender();
    const back: [string, Place][] = [];
    const said: string[] = [];
    const q = moveQueue({ send: s.send, kept: { "n-trailer": { x: 0.2, y: 0.25 } }, putBack: (id, p) => back.push([id, p]), refused: (id) => said.push(id), clock });
    q.dropped("n-trailer", { x: 0.4, y: 0.4 });
    s.sent[0]?.answer("refused");
    await settle();
    expect(back).toEqual([["n-trailer", { x: 0.2, y: 0.25 }]]);
    expect(said).toEqual(["n-trailer"]);
    expect(MOVE_WORDS.notKept("Blue trailer")).toBe("Blue trailer was not moved: the board did not keep it. It is back where it was.");
    // The real refusals, through the forwarder: the board deleted meanwhile (404), the rights (403), not the creator (403).
    const gone = await world({ board: { id: "b-other" } });
    expect((await putAs(gone, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } })).status).toBe(404);
    const unrighted = await world({ rights: ["investigate"] });
    expect((await putAs(unrighted, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } })).status).toBe(403);
    const other = await world({ as: "acct-someone-else" });
    expect((await putAs(other, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } })).status).toBe(403);
    for (const [status, label] of [[404, "gone"], [403, "refused"], [500, "failed"]] as const) {
      expect(await sendMove(CASE, "b-yard", "t", "n-trailer", { x: 0.3, y: 0.3 }, async () => new Response("{}", { status })), label).toBe("refused");
    }
    expect(await sendMove(CASE, "b-yard", "t", "n-trailer", { x: 0.3, y: 0.3 }, async () => Promise.reject(new Error("no answer")))).toBe("refused");
  });

  it("BD106: one PUT in flight; the second sent after the first's answer; the last place is the one stored", async () => {
    const clock = turnedClock();
    const s = heldSender();
    const back: [string, Place][] = [];
    const q = moveQueue({ send: s.send, kept: { "n-trailer": { x: 0.2, y: 0.25 } }, putBack: (id, p) => back.push([id, p]), refused: () => undefined, clock });
    q.dropped("n-trailer", { x: 0.3, y: 0.3 });
    q.dropped("n-trailer", { x: 0.35, y: 0.3 });
    q.dropped("n-trailer", { x: 0.4, y: 0.3 });
    expect(s.sent).toHaveLength(1);
    s.sent[0]?.answer("kept");
    await settle();
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]?.place).toEqual({ x: 0.4, y: 0.3 });
    s.sent[1]?.answer("kept");
    await settle();
    expect(q.idle()).toBe(true);
    expect(back).toEqual([]);
    // Through the real route: the store keeps the last write of each key.
    const w = await world();
    await putAs(w, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } });
    await putAs(w, { positions: { "n-trailer": { x: 0.4, y: 0.3 } } });
    expect(w.options.boards[0]?.layout?.["n-trailer"]).toEqual({ x: 0.4, y: 0.3 });
    expect(w.options.boards[0]?.layout?.["n-depot"]).toEqual({ x: 0.5, y: 0.25 });
  });

  it("BD107: a move with no X-CSRF-Token is refused by the page service, and nothing reaches the Conduit", async () => {
    const w = await world();
    const res = await putAs(w, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } }, null);
    expect(res.status).toBe(403);
    expect(w.conduit.calls.filter((c) => c.url.includes("/layout"))).toEqual([]);
    // The planted fault: the token sent as a form field (as a scripts-off form sends it) is a form, not a `BoardMove`, so the route
    // refuses it and the board keeps its places; the module sends JSON with the token in its header.
    const field = await request(w.app).put(LAYOUT).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, positions: "{}" });
    expect(field.status).toBe(422);
    expect(w.options.boards[0]?.layout?.["n-trailer"]).toEqual({ x: 0.2, y: 0.25 });
    expect(read(PAGES_DIR, "modules", "board", "move.ts")).toContain('"X-CSRF-Token": csrf');
  });

  it("BD108: the handle or Enter twice opens GG4d's Draw a link form with both ends chosen, and nothing is sent until the form is", async () => {
    const w = await world();
    const page = await getAs(w, BOARD_PATH);
    const data = dataOf(page.text);
    const form = data["linkForm"] as string;
    expect(form).toBe(`/cases/boards?case=${CASE}&board=b-yard&add=link`);
    const href = linkFormHref(form, "n-trailer", "n-crate");
    expect(href).toBe(`/cases/boards?case=${CASE}&board=b-yard&add=link&source=n-trailer&target=n-crate`);
    w.conduit.calls.splice(0);
    const opened = await getAs(w, href);
    expect(opened.status).toBe(200);
    // The ends are radios since 0.7.5 (batch 3, REQ-006: a short choice), each end chosen.
    expect(opened.text).toMatch(/name="source" type="radio" value="n-trailer" checked>/);
    expect(opened.text).toMatch(/name="target" type="radio" value="n-crate" checked>/);
    expect(w.conduit.calls.filter((c) => c.method !== "GET")).toEqual([]);
    // An end not on the board is not chosen; a repeated or empty end is not the page's address.
    const stranger = await getAs(w, linkFormHref(form, "n-trailer", "n-nowhere"));
    expect(stranger.status).toBe(200);
    expect(stranger.text).not.toMatch(/value="n-nowhere"/);
    expect((await getAs(w, `${form}&source=n-trailer&source=n-depot`)).status).toBe(404);
    expect((await getAs(w, `${form}&source=`)).status).toBe(404);
    expect((await getAs(w, `/cases/boards?case=${CASE}&board=b-yard&source=n-trailer`)).status).toBe(404);
  });

  it("BD109: a reader who is not the board's creator gets no data block for the module, no module, and no stop in the picture", async () => {
    const w = await world({ as: "acct-someone-else" });
    const res = await getAs(w, BOARD_PATH);
    expect(res.status).toBe(200);
    expect(dataOf(res.text)["items"]).toBeUndefined();
    expect(moduleScript(res.text)).toBe(false);
    expect(/<svg\b[\s\S]*?<\/svg>/.exec(res.text)?.[0]).not.toMatch(/tabindex/);
    const mine = await world();
    const own = await getAs(mine, BOARD_PATH);
    expect(dataOf(own.text)["page"]).toBe("board");
    expect((dataOf(own.text)["items"] as unknown[]).length).toBe(3);
  });

  it("BD110: with scripts off the creator's page is GG4e1's picture and tables, with no stop added", async () => {
    const w = await world();
    const res = await getAs(w, BOARD_PATH);
    const svg = /<svg\b[\s\S]*?<\/svg>/.exec(res.text)?.[0] ?? "";
    expect(svg).toMatch(/role="img"/);
    expect(svg).not.toMatch(/tabindex|data-id|<circle/);
    expect([...svg.matchAll(/class="board-picture__item/g)]).toHaveLength(3);
    // The places the module moves are the picture's own: each item's centre in the data block is its box's centre in the SVG.
    const items = dataOf(res.text)["items"] as { id: string; x: number; y: number }[];
    expect(items.map((i) => [i.x, i.y])).toEqual([[192, 120], [480, 120], [720, 240]]);
  });

  it("BD111: no style is written by the module: every place is an SVG attribute set by setAttribute", () => {
    for (const file of [["modules", "board.ts"], ["modules", "board", "move.ts"]]) {
      const source = read(PAGES_DIR, ...file).replace(/\/\/.*$/gm, "");
      expect(source, file.join("/")).not.toMatch(/\.style\b|setProperty\(|cssText|innerHTML|insertAdjacentHTML/);
    }
    expect(read(PAGES_DIR, "modules", "board.ts")).toMatch(/setAttribute\("x"/);
  });

  it("BD112: a creator who is now a Viewer is offered the move by may_draw, refused by the route's Editor gate, and the item is put back", async () => {
    const w = await world({ viewer: true });
    expect((await putAs(w, { positions: { "n-trailer": { x: 0.3, y: 0.3 } } })).status).toBe(403);
    expect(w.options.boards[0]?.layout?.["n-trailer"]).toEqual({ x: 0.2, y: 0.25 });
  });

  it("BD113: BOARD_ACTIONS is tabled for the GOV.UK pages; every id the board page offers is one of the registry's", () => {
    expect(PAGE_REGISTRIES).toContain("BOARD_ACTIONS");
    for (const id of OFFERED_BOARD_ACTIONS) expect(BOARD_ACTIONS as readonly string[], id).toContain(id);
    expect(OFFERED_BOARD_ACTIONS).toEqual(expect.arrayContaining(["move-an-item-by-the-arrow-keys", "draw-a-link-from-the-selected-item-by-keyboard"]));
    // C-0414: each keyboard spec checks the ids it proves itself, and the two lists together are every id the page offers, each once.
    const texts = { boards: read(PAGES_DIR, "test", "govuk", "keyboard", "boards.spec.ts"), module: read(PAGES_DIR, "test", "govuk", "keyboard", "board-module.spec.ts") };
    expect(texts.boards).toContain('assertAllCovered("BOARD_ACTIONS", PROVED_IN_BOARDS_SPEC)');
    expect(texts.module).toContain('assertAllCovered("BOARD_ACTIONS", PROVED_IN_BOARD_MODULE_SPEC)');
    const lists = { boards: PROVED_IN_BOARDS_SPEC as readonly string[], module: PROVED_IN_BOARD_MODULE_SPEC as readonly string[] };
    expect(splitProblems(OFFERED_BOARD_ACTIONS, lists, texts)).toEqual([]);
    // The review's S3 (04:26): and every BOARD_ACTIONS id is in one spec's list or tabled as not yet offered, so an id neither offered nor
    // tabled is named too (BD114 holds the same two sets apart).
    const tabled = NOT_YET_OFFERED.filter((n) => n.registry === "BOARD_ACTIONS").map((n) => n.id);
    expect([...lists.boards, ...lists.module, ...tabled].sort()).toEqual([...(BOARD_ACTIONS as readonly string[])].sort());
    // Planted (rule 15), in the shapes the lists and the files really take: a new action offered and in neither list; an id in both; a
    // proving case dropped from its own file; an id listed for the file that does not prove it.
    expect(splitProblems([...OFFERED_BOARD_ACTIONS, "a-new-board-action"], lists, texts)).toEqual(["a-new-board-action is offered but in neither spec's list"]);
    expect(splitProblems(OFFERED_BOARD_ACTIONS, { ...lists, boards: [...lists.boards, "move-an-item-by-the-arrow-keys"] }, texts)).toContain("move-an-item-by-the-arrow-keys is in both specs' lists");
    const dropped = texts.module.replace('registerCovered("BOARD_ACTIONS", "arrange-the-board-by-keyboard")', "");
    expect(splitProblems(OFFERED_BOARD_ACTIONS, lists, { ...texts, module: dropped })).toEqual(["arrange-the-board-by-keyboard is proved 0 times in board-module.spec.ts, not once"]);
    const misplaced = { boards: [...lists.boards, "arrange-the-board-by-keyboard"], module: lists.module.filter((id) => id !== "arrange-the-board-by-keyboard") };
    expect(splitProblems(OFFERED_BOARD_ACTIONS, misplaced, texts)).toEqual(["arrange-the-board-by-keyboard is proved 0 times in boards.spec.ts, not once"]);
  });

  it("BD114: every BOARD_ACTIONS id is offered or listed, never both, each listed one with the part that will offer it", () => {
    const listed = NOT_YET_OFFERED.filter((n) => n.registry === "BOARD_ACTIONS");
    const all = [...OFFERED_BOARD_ACTIONS, ...listed.map((n) => n.id)].sort();
    expect(all).toEqual([...(BOARD_ACTIONS as readonly string[])].sort());
    for (const n of listed) expect(n.by, n.id).toMatch(/^(GG4d|GG4f1|GG4f2|GG4f3|unowned)$/);
  });

  it("BD115: no item's id is in the page's text, and the module's words name items by their labels", async () => {
    const w = await world();
    const res = await getAs(w, BOARD_PATH);
    const text = res.text.replace(/<script type="application\/json" id="page-data"[\s\S]*?<\/script>/, "").replace(/\shref="[^"]*"/g, "");
    for (const id of ["n-trailer", "n-depot", "n-crate", "l-1"]) expect(text, id).not.toContain(id);
    expect(MOVE_WORDS.linkFrom("Blue trailer")).not.toMatch(/n-/);
    expect(read(PAGES_DIR, "modules", "board.ts")).not.toMatch(/textContent = [^;]*\.id\b/);
  });
});
