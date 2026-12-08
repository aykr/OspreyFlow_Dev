/**
 * The report canvas's Conduit double refuses what the real routes refuse, and lays blocks out as the real ones do (FS6; R99; review S6,
 * rule 15: a double that accepts what the real route rejects cannot show a page wrong for it). Read from `services/api/report_canvas.py`
 * and the `…/canvas-reports` routes of `services/api/app.py`; each constant the double copies is read from that source here, so a change
 * on the Conduit's side fails this file rather than leaving the double behind.
 *
 *  - A block whose view its source cannot take (an item on the map, an event as a summary, a dossier counted), a breakdown with no
 *    property, dates the wrong way round, a 25th block, a title empty or too long, a place off the twelve-column grid: each is the
 *    route's 422 `report_refused` with its sentence, and writes nothing; a body that is not the route's (a view, a source or a date
 *    it has no name for, a kind missing, a place out of its ranges) is FastAPI's 422 with a `detail` list                 -> RD1, RD2
 *  - A block the route accepts is accepted, and lands where the route puts it (x 0, y 0, 6 wide and 4 high)                -> RD3
 *  - Tidy: two to a row, half the width each, four high, as `tidied` lays them                                           -> RD4
 *  - The words offer, for each source, only views the route takes (`VIEWS_OF`): "On the map" is for events alone         -> RD5
 *  - An item block posted on the map is refused by the page itself, so nothing is sent to the Conduit                    -> RD6
 *  - A dossier block the reader may not read is hidden as the real service hides it: not read, not counted (the list, the cap), not
 *    laid out by Tidy, not Move's neighbour, `block_not_found` to Place, a change and Remove; a dossier block naming one they may
 *    not read and one naming none are the same 422 (the re-clearing's N1, its review's M1, M2 and S6; rule 3)            -> RD7
 *  - A write to a dossier or a canvas report asks `investigate` as well as `record_assessment`, as the real routes do: each double
 *    refuses edna, an Editor holding the one without the other, 403 `right_required` naming it (the second round's review S3) -> RD8
 *  - A write to the purpose or the brief asks `investigate` as well as `work_cases`, as the real routes do: the dossiers double's purpose
 *    write and the brief double's writes refuse someone holding the one without the other (the third review's S2)           -> RD9
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import type { Express } from "express";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { VIEW_CHOICES, CANVAS_WORDS } from "../../server/views/reportCanvasWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { CASE, dossiersConduit } from "./dossiersConduit.js";
import { briefConduit } from "./caseBriefConduit.js";
import { canvasWorld, reportCanvasConduit } from "./reportCanvasConduit.js";
import type { CanvasConduit, CanvasWorld } from "./reportCanvasConduit.js";

const SERVICES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "services", "api");
const REPORT_PY = readFileSync(join(SERVICES, "report_canvas.py"), "utf8");
const C = `/v1/investigations/${CASE}/canvas-reports`;

const conduits: CanvasConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** The double, and a caller signed in as Alex Morgan, an Editor cleared to OFFICIAL. */
async function double(world?: CanvasWorld): Promise<{ conduit: CanvasConduit; call: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }> }> {
  const token = bearer();
  const conduit = await reportCanvasConduit([{ token, key: "alex" }], world);
  conduits.push(conduit);
  return {
    conduit,
    async call(method, path, body) {
      const res = await fetch(`${conduit.url}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      return { status: res.status, json: text === "" ? undefined : JSON.parse(text) };
    },
  };
}

const REFUSED = (detail: string): { error: string; detail: string } => ({ error: "report_refused", detail });
const event = (view: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ source: "event", kind: "CALLED", view, ...more });
const item = (view: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ source: "item", kind: "Person", view, ...more });

/** The sources' views from the Conduit's own `VIEWS_OF`, as `{source: [view, ...]}`. */
function viewsOf(): Record<string, string[]> {
  const block = /VIEWS_OF: dict\[str, frozenset\[str\]\] = \{([\s\S]*?)\n\}/.exec(REPORT_PY)?.[1] ?? "";
  const found: Record<string, string[]> = {};
  for (const m of block.matchAll(/"(\w+)":\s*frozenset\(\{([^}]*)\}\)/g)) found[m[1] as string] = [...(m[2] as string).matchAll(/"(\w+)"/g)].map((v) => v[1] as string);
  return found;
}

describe("the report canvas's Conduit double refuses what the real routes refuse (review S6)", () => {
  it("RD0: the views each source takes are read from the Conduit's own table, and are the ones this file expects", () => {
    expect(viewsOf()).toEqual({
      event: ["count", "table", "breakdown", "over_time", "day_hour", "map"],
      item: ["count", "table", "breakdown"],
      dossier: ["summary"],
    });
  });

  it("RD1: a block its source cannot show, a breakdown with no property, dates the wrong way round, a 25th block: the route's 422, nothing written", async () => {
    const { conduit, call } = await double();
    const before = (await call("GET", `${C}/r-calls`)).json.version;
    const sources: Record<string, string[]> = viewsOf();
    const SOURCE_WORDS: Record<string, string> = { event: "A kind of event", item: "A kind of item", dossier: "A dossier" };
    const VIEW_WORDS: Record<string, string> = { count: "a count", table: "a table", breakdown: "a breakdown by a property", over_time: "over time", day_hour: "by day and hour", map: "on the map", summary: "a summary" };
    for (const [source, takes] of Object.entries(sources)) {
      for (const view of Object.keys(VIEW_WORDS).filter((v) => !takes.includes(v))) {
        // A dossier block names a dossier the reader may read, so it is its view that is refused (one naming none is refused first).
        const refused = await call("POST", `${C}/r-calls/blocks`, { source, kind: source === "dossier" ? "d-open" : "X", view, property: "p" });
        expect([source, view, refused.status, refused.json], `${source} cannot be shown ${view}`).toEqual([source, view, 422, REFUSED(`${SOURCE_WORDS[source]} cannot be shown ${VIEW_WORDS[view]}.`)]);
      }
    }
    expect((await call("POST", `${C}/r-calls/blocks`, event("breakdown"))).json).toEqual(REFUSED("A breakdown needs the property it counts by."));
    expect((await call("POST", `${C}/r-calls/blocks`, event("breakdown", { property: "  " }))).json).toEqual(REFUSED("A breakdown needs the property it counts by."));
    expect((await call("POST", `${C}/r-calls/blocks`, event("count", { date_from: "2026-04-30", date_to: "2026-03-01" }))).json).toEqual(REFUSED("The dates are the wrong way round."));
    // A report holds at most 24 blocks (the route's own bound): two are there, so twenty-two more are taken and the next is refused.
    for (let n = 0; n < 22; n += 1) expect((await call("POST", `${C}/r-calls/blocks`, event("count"))).status).toBe(201);
    const full = await call("POST", `${C}/r-calls/blocks`, event("count"));
    expect([full.status, full.json]).toEqual([422, REFUSED("A report can hold at most 24 blocks.")]);
    // Every refusal wrote nothing: the version is the one after the twenty-two adds and no more.
    expect((await call("GET", `${C}/r-calls`)).json.version).toBe(before + 22);
    expect(conduit.world.reports[0]?.versions).toHaveLength(before + 22);
  });

  it("RD2: a body that is not the route's is FastAPI's 422 with a detail list; a change and a place are held to the same rules", async () => {
    const { call } = await double();
    const before = (await call("GET", `${C}/r-calls`)).json.version;
    const listed = async (method: string, path: string, body: unknown): Promise<void> => {
      const res = await call(method, `${C}/r-calls${path}`, body);
      expect([method, path, JSON.stringify(body), res.status, Array.isArray(res.json?.detail)]).toEqual([method, path, JSON.stringify(body), 422, true]);
    };
    await listed("POST", "/blocks", event("pie"));
    await listed("POST", "/blocks", { source: "person", kind: "X", view: "count" });
    await listed("POST", "/blocks", { source: "event", view: "count" });
    await listed("POST", "/blocks", event("count", { date_from: "tomorrow" }));
    await listed("PUT", "/blocks/b-count", { view: "pie" });
    await listed("PUT", "/blocks/b-count/place", { x: 0, y: 0, w: 13, h: 4 });
    await listed("PUT", "/blocks/b-count/place", { x: 12, y: 0, w: 1, h: 4 });
    await listed("PUT", "/blocks/b-count/place", { x: 0, y: 1000, w: 6, h: 4 });
    await listed("PUT", "/blocks/b-count/place", { x: 0, y: 0, w: 6, h: 25 });
    await listed("PUT", "/blocks/b-count/place", { x: 0, y: 0, w: 6 });
    await listed("POST", "/blocks/b-count/order", { direction: "sideways" });
    // Inside those ranges but off the grid, or not a view the source takes: the route's own sentence.
    const grid = REFUSED("A block must sit on the twelve-column grid.");
    expect((await call("PUT", `${C}/r-calls/blocks/b-count/place`, { x: 8, y: 0, w: 6, h: 4 })).json).toEqual(grid);
    expect((await call("PUT", `${C}/r-calls/blocks/b-count/place`, { x: 0, y: 0, w: 6, h: 13 })).json).toEqual(grid);
    expect((await call("PUT", `${C}/r-calls/blocks/b-count`, { view: "summary" })).json).toEqual(REFUSED("A kind of event cannot be shown a summary."));
    expect((await call("PUT", `${C}/r-calls/blocks/b-count`, { view: "breakdown" })).json).toEqual(REFUSED("A breakdown needs the property it counts by."));
    expect((await call("PUT", `${C}/r-calls/blocks/b-count`, { date_from: "2026-05-01" })).json).toEqual(REFUSED("The dates are the wrong way round."));
    expect((await call("PUT", `${C}/r-calls/title`, { title: "   " })).json).toEqual(REFUSED("A title cannot be empty."));
    expect((await call("PUT", `${C}/r-calls/title`, { title: "x".repeat(201) })).json).toEqual(REFUSED("A title can be at most 200 characters."));
    expect((await call("POST", C, { title: "" })).json).toEqual(REFUSED("A title cannot be empty."));
    expect((await call("GET", `${C}/r-calls`)).json.version).toBe(before);
  });

  it("RD3: what the route accepts is accepted: each view of each source, and it lands at 0, 0, six wide and four high", async () => {
    const { call } = await double();
    for (const [source, takes] of Object.entries(viewsOf())) {
      for (const view of takes) {
        // A dossier block names a dossier the reader may read (the real route refuses one naming none, the N-fixes review's M1).
        const made = await call("POST", `${C}/r-calls/blocks`, { source, kind: source === "dossier" ? "d-open" : "X", view, property: view === "breakdown" ? "wing" : null });
        expect([source, view, made.status]).toEqual([source, view, 201]);
        const placed = made.json.blocks.at(-1).block;
        expect([placed.x, placed.y, placed.w, placed.h]).toEqual([0, 0, 6, 4]);
      }
    }
    expect((await call("PUT", `${C}/r-calls/blocks/b-count/place`, { x: 6, y: 8, w: 6, h: 12 })).status).toBe(200);
    expect((await call("POST", C, { title: "  Calls  " })).json.title).toBe("Calls");
  });

  it("RD4: Tidy lays the blocks out as `tidied` does: two to a row, half the width each, four high", async () => {
    // The constants are read from the route's own source, so a change of the rule there fails here first.
    expect(REPORT_PY).toContain("GRID_COLUMNS = 12");
    expect(REPORT_PY).toContain('update = {"x": (n % 2) * half, "y": (n // 2) * 4, "w": half, "h": 4}');
    expect(REPORT_PY).toContain("half = GRID_COLUMNS // 2");
    expect(/class Block\(BaseModel\):[\s\S]*?x: int = 0\n\s+y: int = 0\n\s+w: int = 6\n\s+h: int = 4/.test(REPORT_PY)).toBe(true);
    const { call } = await double();
    for (const view of ["table", "over_time", "day_hour"]) await call("POST", `${C}/r-calls/blocks`, event(view));
    await call("PUT", `${C}/r-calls/blocks/b-count/place`, { x: 3, y: 9, w: 9, h: 7 });
    const tidied = await call("POST", `${C}/r-calls/tidy`);
    // Five blocks: the two the world holds and the three added, each in its list order.
    expect(tidied.json.blocks.map((b: any) => [b.block.x, b.block.y, b.block.w, b.block.h])).toEqual([
      [0, 0, 6, 4], [6, 0, 6, 4], [0, 4, 6, 4], [6, 4, 6, 4], [0, 8, 6, 4],
    ]);
  });
});

describe("the double hides a dossier block its reader may not read, as the real service does (the N-fixes review's S6)", () => {
  it("RD7: a hidden dossier block is not read, counted, tidied, moved past or found, and naming one is refused as naming none", async () => {
    // Version 2 of r-calls holds a block naming d-source, SECRET, at (6, 0): Alex, cleared to OFFICIAL, may not read it.
    const world = canvasWorld();
    const v2 = world.reports[0]!.versions[1]!;
    v2.blocks.push({ id: "b-hidden", source: "dossier", kind: "d-source", view: "summary", property: null, date_from: null, date_to: null, x: 6, y: 0, w: 6, h: 4 });
    const { conduit, call } = await double(world);
    const ids = (json: any): string[] => json.blocks.map((b: any) => b.block.id);
    expect(ids((await call("GET", `${C}/r-calls`)).json)).toEqual(["b-count", "b-week"]);
    expect((await call("GET", C)).json.reports[0].blocks).toBe(2);
    for (const [method, tail, body] of [["PUT", "/place", { x: 0, y: 8, w: 6, h: 4 }], ["PUT", "", { view: "summary" }], ["DELETE", "", undefined]] as const) {
      const hidden = await call(method, `${C}/r-calls/blocks/b-hidden${tail}`, body);
      const none = await call(method, `${C}/r-calls/blocks/b-none${tail}`, body);
      expect([method, tail, hidden.status, hidden.json]).toEqual([method, tail, 404, none.json]);
    }
    const secret = await call("POST", `${C}/r-calls/blocks`, { source: "dossier", kind: "d-source", view: "summary" });
    const absent = await call("POST", `${C}/r-calls/blocks`, { source: "dossier", kind: "d-none", view: "summary" });
    expect([secret.status, secret.json]).toEqual([422, REFUSED("That dossier is not in this case.")]);
    expect(absent.json).toEqual(secret.json);
    expect((await call("POST", `${C}/r-calls/blocks`, { source: "dossier", kind: "d-open", view: "summary" })).status).toBe(201);
    // Move down from b-count changes places with b-week, the next block Alex is shown, never the hidden one.
    const moved = await call("POST", `${C}/r-calls/blocks/b-count/order`, { direction: "down" });
    expect(moved.status).toBe(200);
    const held = (): Record<string, number[]> => Object.fromEntries(conduit.world.reports[0]!.versions.at(-1)!.blocks.map((b) => [b.id, [b.x, b.y]]));
    expect(held()["b-hidden"]).toEqual([6, 0]);
    // Tidy lays out Alex's three as if no other were there; the hidden block keeps its place.
    const tidy = await call("POST", `${C}/r-calls/tidy`);
    expect(tidy.json.blocks.map((b: any) => [b.block.x, b.block.y])).toEqual([[0, 0], [6, 0], [0, 4]]);
    expect(held()["b-hidden"]).toEqual([6, 0]);
    // The cap counts the three Alex is shown: twenty-one more are taken, the next refused, though the report holds twenty-five.
    for (let n = 0; n < 21; n += 1) expect((await call("POST", `${C}/r-calls/blocks`, event("count"))).status).toBe(201);
    const full = await call("POST", `${C}/r-calls/blocks`, event("count"));
    expect([full.status, full.json]).toEqual([422, REFUSED("A report can hold at most 24 blocks.")]);
    expect(conduit.world.reports[0]!.versions.at(-1)!.blocks).toHaveLength(25);
  });
});

describe("a write asks investigate as well as record_assessment, in each double as in the real routes (the second round's review S3)", () => {
  it("RD8: edna, an Editor holding record_assessment without investigate, is refused a dossier write and a canvas write, naming investigate", async () => {
    const token = bearer();
    const canvas = await reportCanvasConduit([{ token, key: "edna" }]);
    const dossiers = await dossiersConduit([{ token, key: "edna" }]);
    conduits.push(canvas, dossiers as unknown as CanvasConduit);
    const send = async (base: string, method: string, path: string, body: unknown): Promise<{ status: number; json: any }> => {
      const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, json: JSON.parse(await res.text()) };
    };
    const refused = { detail: { error: "right_required", right: "investigate" } };
    const writes: [string, string, string, unknown][] = [
      [canvas.url, "POST", C, { title: "Another" }],
      [canvas.url, "PUT", `${C}/r-calls/title`, { title: "Renamed" }],
      [canvas.url, "POST", `${C}/r-calls/blocks`, event("count")],
      [dossiers.url, "POST", `/v1/investigations/${CASE}/dossiers`, { hypothesis: "Another" }],
    ];
    for (const [base, method, path, body] of writes) {
      const answer = await send(base, method, path, body);
      expect([method, path, answer.status, answer.json]).toEqual([method, path, 403, refused]);
    }
  });
});

describe("a purpose or brief write asks investigate as well as work_cases, in each double as in the real routes (the third review's S2)", () => {
  it("RD9: an Author holding work_cases without investigate is refused a purpose write and each brief write, naming investigate", async () => {
    const token = bearer();
    const dossiers = await dossiersConduit([{ token, key: "wren" }]);
    const brief = await briefConduit({ readers: [{ token, key: "noInvestigate" }] });
    conduits.push(dossiers as unknown as CanvasConduit, brief as unknown as CanvasConduit);
    const send = async (base: string, method: string, path: string, body: unknown): Promise<{ status: number; json: any }> => {
      const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: res.status, json: JSON.parse(await res.text()) };
    };
    const refused = { detail: { error: "right_required", right: "investigate" } };
    const B = "/v1/investigations/c-pier/brief";
    const writes: [string, string, string, unknown][] = [
      [dossiers.url, "PUT", `/v1/investigations/${CASE}/purpose/questions/q-1/status`, { status: "answered", dossiers: ["d-1"] }],
      [brief.url, "PUT", `${B}/priority`, { text: "A priority" }],
      [brief.url, "POST", `${B}/requirements`, { text: "A requirement" }],
      [brief.url, "PUT", `${B}/requirements/r-berth`, { text: "Changed" }],
      [brief.url, "DELETE", `${B}/requirements/r-berth`, undefined],
      [brief.url, "PUT", `${B}/requirements/r-berth/status`, { status: "answered" }],
      [brief.url, "POST", `${B}/requirements/r-berth/attachments`, { kind: "trend", id: "t1" }],
    ];
    for (const [base, method, path, body] of writes) {
      const answer = await send(base, method, path, body);
      expect([method, path, answer.status, answer.json]).toEqual([method, path, 403, refused]);
    }
  });
});

describe("the words offer only the views the route takes, and the page refuses the rest itself (review S6)", () => {
  it("RD5: each source's offered views are among its `VIEWS_OF`, and the map is offered for events alone", () => {
    const takes = viewsOf();
    for (const source of ["event", "item"] as const) {
      const offered = VIEW_CHOICES[source].map((v) => v.value);
      expect(offered.filter((v) => !(takes[source] ?? []).includes(v)), `${source}: offered but refused by the route`).toEqual([]);
    }
    expect(VIEW_CHOICES.item.map((v) => v.value)).not.toContain("map");
    expect(VIEW_CHOICES.event.map((v) => v.value)).toContain("map");
    // The form's own radios say which source each view is for: the map beside the other event-only views.
    const map = CANVAS_WORDS.viewItems.find((v) => v.value === "map") as { hint?: string } | undefined;
    expect(map?.hint).toBe("Kinds of event only");
  });

  it("RD6: an item block posted on the map is refused by the page in its own words, and nothing is sent to the Conduit", async () => {
    const token = bearer();
    const conduit = await reportCanvasConduit([{ token, key: "alex" }]);
    conduits.push(conduit);
    const app: Express = createApp({
      store: new MemorySessionStore({ clock: testClock() }), identityProvider: providerFor(token), sessionSecret: generateSecret(48),
      pages: ALL_PAGES, tree: "govuk",
      forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 64, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
    });  // fmt: skip
    const cookie = cookieFrom(await request(app).get("/session/sign-in"));
    const page = await request(app).get(`/reports/canvas?case=${CASE}&report=r-calls&edit=1`).set("Cookie", cookie);
    const radios = new JSDOM(page.text).window.document.querySelectorAll('input[name="view"][value="map"]');
    expect(radios).toHaveLength(1);
    expect(radios[0]?.closest(".govuk-radios__item")?.textContent).toContain("Kinds of event only");
    const csrf = (/name="_csrf" value="([^"]+)"/.exec(page.text) ?? [])[1] ?? "";
    const before = conduit.calls.length;
    const posted = await request(app).post(`/reports/canvas?case=${CASE}&report=r-calls`).set("Cookie", cookie).type("form").send({ action: "add", source: "item", kind: "Person", view: "map", _csrf: csrf });
    expect(posted.text).toContain("Choose a view a kind of item can take");
    expect(conduit.calls.slice(before).filter((c) => c.method !== "GET")).toEqual([]);
  });
});
