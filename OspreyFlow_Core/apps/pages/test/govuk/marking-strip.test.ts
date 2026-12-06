/**
 * The protective marking strip on every GOV.UK page (slice SB2; ADR-115 decision 2; scenario SB, SB1 to SB9): the deployment's
 * marking as the floor, the highest classification of the items the page itself draws above it, in the handling scheme's order, read
 * once per render after the page has decided; the 404 page the floor alone with no read.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the strip only on case pages, or missing from a page with no case data            -> SB1
 *  - the floor alone where the page draws a higher marking                              -> SB2
 *  - a marking taken from anything but the items drawn (the route's own `markings`)      -> SB3 (access control)
 *  - a scheme read on the 404 page, or a 404 page that differs by reader                 -> SB4 (access control)
 *  - no strip when the scheme read fails                                                 -> SB5
 *  - a marking the scheme does not know dropped                                          -> SB6
 *  - a colour class, a style, or no `role="note"` and label                              -> SB8
 *  - a stop added, or a script needed                                                    -> SB9
 * SB7 is proved by the harness's half, `tests/glass_trees/test_govuk_status_bar_scenario.py`. Every planted fault is the real
 * app, layout or rule with one thing changed (rule 15).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/app.js";
import type { AppDeps } from "../../server/app.js";
import { stripMarking, viewMarkings } from "../../server/markingStrip.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { MARKINGS, boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, BoardsConduitOptions, Item, Link, Marking } from "./boardsConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The GOV.UK pack's page frame (0.7.5, S3), which every GOV.UK page stands in through `views/layout.njk`: the strip is drawn there. */
const PACK_FRAME = join(PAGES_DIR, "..", "..", "packages", "themes", "govuk", "frame.njk");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

/**
 * The planted frame's folder, while a planted app is made. The pack's frame is searched after `views/` and before the tree's own
 * folder (`app.ts`), so the tree's `treeDir` seam cannot reach it: the pack's folders are the real ones with the planted folder first.
 */
const planting = vi.hoisted(() => ({ frameDir: undefined as string | undefined }));
vi.mock("../../server/pack.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../server/pack.js")>();
  return {
    ...real,
    packTemplateFolders: (name: Parameters<typeof real.packTemplateFolders>[0]): string[] => [
      ...(planting.frameDir === undefined ? [] : [planting.frameDir]),
      ...real.packTemplateFolders(name),
    ],
  };
});

const UNIT = "sb-unit";
const ME = "acct-sb";
const CASE = "c-sb";
const drawnBy = (item: string): NonNullable<Item["drawn"]> => ({
  label: `Drawn ${item}`,
  grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" },
  source_note: null,
  source_document: null,
  asserted_by: ME,
  item_id: `i-${item}`,
  board_id: "b-sb",
});
const item = (id: string, marking: Marking, drawn = false): Item => ({ id, type: "Person", properties: { name: id }, marking, ...(drawn ? { drawn: drawnBy(id) } : {}) });
const board = (id: string, refs: string[], drawn: string[]): Board => ({ id, case_id: CASE, name: `Board ${id}`, created_by: ME, created_at: "2026-11-10T09:30:00Z", shared: true, references: refs, drawn });

const conduits: BoardsConduit[] = [];
const scratch: string[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

interface World {
  app: Express;
  conduit: BoardsConduit;
  cookie: string;
}

async function world(over: { clearance?: Marking; items?: Item[]; links?: Link[]; boards?: Board[]; floor?: string | null; conduit?: Partial<BoardsConduitOptions> } = {}, deps: Partial<AppDeps> = {}): Promise<World> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ME, unit: UNIT, rights: ["investigate"], cases: [CASE], clearance: over.clearance ?? "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: over.boards ?? [board("b-sb", ["n-plain"], ["n-sensitive"])],
    items: over.items ?? [item("n-plain", "OFFICIAL"), item("n-sensitive", "OFFICIAL-SENSITIVE", true)],
    links: over.links ?? [],
    ...over.conduit,
  });
  conduits.push(conduit);
  const floor = over.floor === undefined ? "OFFICIAL" : over.floor;
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    frame: { phase: "none", ...(floor === null ? {} : { marking: floor }) },
    ...deps,
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  conduit.calls.splice(0);
  return { app, conduit, cookie };
}

const get = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const BOARD = (id = "b-sb"): string => `/cases/boards?case=${CASE}&board=${id}`;
const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const strips = (html: string): string[] => [...strip(html).matchAll(/<div role="note" aria-label="Protective marking" class="classification-strip"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => textOf(m[1] as string));
const schemeReads = (c: BoardsConduit): number => c.calls.filter((call) => call.url === "/v1/handling-scheme").length;
const sameForAll = (html: string): string => html.replace(/(name="_csrf" value=|name="csrf-token" content=|nonce=)"[^"]*"/g, '$1"x"');

describe("the protective marking strip", () => {
  it("SB1: a page with no case data (/help) shows the deployment's marking, once, above the header", async () => {
    const w = await world();
    const res = await get(w, "/help");
    expect(res.status).toBe(200);
    expect(strips(res.text)).toEqual(["OFFICIAL"]);
    const html = strip(res.text);
    expect(html.indexOf('class="classification-strip"')).toBeLessThan(html.indexOf("<header"));
    expect(html.indexOf('class="govuk-skip-link"')).toBeLessThan(html.indexOf('class="classification-strip"'));
    // In a region of its own, labelled Protective marking (0.7.5, S3), outside the banner landmark.
    expect(html).toMatch(/<div class="app-marking-pin" role="region" aria-label="Protective marking"><div role="note" aria-label="Protective marking" class="classification-strip"[^>]*>/);
    // Planted: the strip only on case pages (the frame drawing it under a page's own block).
    const dir = mkdtempSync(join(tmpdir(), "sb2-plant-"));
    scratch.push(dir);
    const frame = read(PACK_FRAME);
    const planted = frame.replace("{{ markingStrip(frameMarking if frameMarking is defined else frame.markingFloor, frameMarkingOrder if marksAfterLoad else none, frame.markingFloor) }}", "{% if view.markings %}{{ markingStrip(frameMarking) }}{% endif %}");
    expect(planted, "the plant changed nothing").not.toBe(frame);
    writeFileSync(join(dir, "frame.njk"), planted);
    planting.frameDir = dir;
    let p: World;
    try {
      p = await world();
    } finally {
      planting.frameDir = undefined;
    }
    expect(strips((await get(p, "/help")).text)).toEqual([]);
  });

  it("SB2: a board drawing an OFFICIAL-SENSITIVE item under the floor OFFICIAL says OFFICIAL-SENSITIVE", async () => {
    const w = await world();
    const res = await get(w, BOARD());
    expect(res.status).toBe(200);
    expect(strips(res.text)).toEqual(["OFFICIAL-SENSITIVE"]);
    expect(schemeReads(w.conduit)).toBe(1);
    // Planted: the floor alone, whatever the page draws.
    expect(stripMarking([], [...MARKINGS], "OFFICIAL")).toBe("OFFICIAL");
    expect(stripMarking(["OFFICIAL-SENSITIVE"], [...MARKINGS], "OFFICIAL")).not.toBe(stripMarking([], [...MARKINGS], "OFFICIAL"));
    // And the floor is a floor: a board of OFFICIAL items under the floor OFFICIAL-SENSITIVE says the floor.
    const floored = await world({ floor: "OFFICIAL-SENSITIVE", items: [item("n-plain", "OFFICIAL"), item("n-sensitive", "OFFICIAL", true)] });
    expect(strips((await get(floored, BOARD())).text)).toEqual(["OFFICIAL-SENSITIVE"]);
  });

  it("SB3: access control: an item withheld from the reader moves nothing; the strip is the highest of what the page draws", async () => {
    // A SECRET item on the board: the reader (cleared to OFFICIAL-SENSITIVE) is not sent it; what is drawn is OFFICIAL.
    const w = await world({ items: [item("n-plain", "OFFICIAL"), item("n-secret", "SECRET", true)], boards: [board("b-sb", ["n-plain"], ["n-secret"])] });
    const res = await get(w, BOARD());
    expect(res.status).toBe(200);
    expect(strips(res.text)).toEqual(["OFFICIAL"]);
    expect(res.text).not.toContain("SECRET");
    // Planted: the marking taken from the route's own `markings` list (the markings the reader may choose), not the drawn items.
    const routeMarkings = ["OFFICIAL", "OFFICIAL-SENSITIVE"];
    expect(stripMarking(routeMarkings, [...MARKINGS], "OFFICIAL")).toBe("OFFICIAL-SENSITIVE");
    // The page module's own view: the drawn items' classifications, read by the middleware.
    expect(viewMarkings({ markings: ["OFFICIAL"] })).toEqual(["OFFICIAL"]);
    expect(viewMarkings({ kind: "list" })).toEqual([]);
  });

  it("SB4: access control: the 404 page is the floor alone, the same for every reader, and makes no scheme read", async () => {
    const sensitive = await world();
    const plain = await world({ clearance: "OFFICIAL" });
    const a = await get(sensitive, "/nothing-is-here");
    const b = await get(plain, "/nothing-is-here");
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(strips(a.text)).toEqual(["OFFICIAL"]);
    expect(sameForAll(a.text)).toBe(sameForAll(b.text));
    // A board the reader may not open answers as one that is not there: the floor, and no read.
    const missing = await get(sensitive, BOARD("b-none"));
    expect(missing.status).toBe(404);
    expect(strips(missing.text)).toEqual(["OFFICIAL"]);
    expect(schemeReads(sensitive.conduit) + schemeReads(plain.conduit)).toBe(0);
  });

  it("SB5: a scheme read that fails leaves the floor alone, said nowhere", async () => {
    const w = await world({ conduit: { scheme_answer: { status: 500, body: { detail: "boom" } } } });
    const res = await get(w, BOARD());
    expect(res.status).toBe(200);
    expect(strips(res.text)).toEqual(["OFFICIAL"]);
    expect(textOf(res.text)).not.toMatch(/boom|could not|scheme/i);
    const silent = await world({ conduit: { scheme_no_answer: true } });
    expect(strips((await get(silent, BOARD())).text)).toEqual(["OFFICIAL"]);
  });

  it("SB6: a marking the scheme does not know is shown as itself, ranked above all", () => {
    expect(stripMarking(["OFFICIAL", "UNHEARD-OF"], [...MARKINGS], "OFFICIAL")).toBe("UNHEARD-OF");
    expect(stripMarking(["UNHEARD-OF"], [...MARKINGS], "SECRET")).toBe("UNHEARD-OF");
    // With no floor set, the scheme's lowest; with no scheme read, the floor alone.
    expect(stripMarking([], [...MARKINGS], null)).toBe("OFFICIAL");
    expect(stripMarking(["SECRET"], null, "OFFICIAL")).toBe("OFFICIAL");
  });

  it("SB8: the strip is F2's macro: a note labelled Protective marking, no style and no colour class", async () => {
    const w = await world();
    const html = strip((await get(w, BOARD())).text);
    const tag = /<div role="note" aria-label="Protective marking" class="classification-strip"[^>]*>/.exec(html)?.[0] ?? "";
    expect(tag).not.toBe("");
    // The scheme's order and the floor ride on the strip as data, for a module that draws after load (FRAME_SKETCH_v3, check 6): words
    // a script reads, never a class or a style. What is left of the tag names no marking and no colour.
    expect(tag.replace(/\sdata-marking-(order|floor)="[^"]*"/g, "")).not.toMatch(/style=|official|sensitive|secret|colour|color|red|amber|green/i);
  });

  it("SB9: the strip adds no stop and needs no script", async () => {
    const w = await world();
    const html = strip((await get(w, "/help")).text);
    const stripped = /<div role="note"[^>]*class="classification-strip"[^>]*>[\s\S]*?<\/div>/.exec(html)?.[0] ?? "";
    expect(stripped).not.toBe("");
    expect(stripped).not.toMatch(/<a\b|<button\b|<input\b|tabindex|<script|\son[a-z]+=/i);
  });
});
