/**
 * Press for detail, with scripts off and in the data block (0.7.5 batch 7, piece 3, parts 3 and 4; R31). Each row of the places table
 * names its place as a link, `&place=<index>` (an index into this render's places, never an id), which shows that place's detail on the
 * server-drawn page (its name, type, where in words, its events where the page has them, and its links in this view by name), marks its
 * row (`aria-current`) and, with scripts on, has the map centred on it (`respond.chosen` in the data block). The module draws the same
 * detail from the same data block when a place is pressed on the map (`modules/map/caseMapRespond.ts`; the browser's
 * `case-map-respond.spec.ts`). Run with the kit against batch 6's recorded depots and batch 7's prison (`support/mapWorld.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - a row of the places table with no link to its own detail, or a link that names an id                      -> RD1
 *  - the detail not drawn with scripts off, or naming the wrong place; its row not marked; a page rule broken   -> RD1
 *  - the detail's links not the place's own links in this view, by name                                       -> RD2
 *  - a `place` that is not one of this render's places breaking the page, or chosen silently; one given twice   -> RD3
 *  - the data block not carrying each place's detail, or the chosen place, for the module; an id in it          -> RD4
 *  - a row's link losing the boundary (so its index names a different place), or the detail of the wrong one   -> RD5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { RESPOND_WORDS } from "../../server/views/batch7RespondWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { switchReads } from "../support/analyticsSeam.js";
import { MAP, PRISON, SHAPES, mapWorld, prisonWorld } from "./support/mapWorld.js";

afterEach(async () => {
  switchReads({});
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
interface Respond {
  places: { where: string; events: number | null; links: string[] }[];
  chosen: number | null;
}
const dataOf = (html: string): { places: { name: string }[]; respond?: Respond } => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as { places: { name: string }[]; respond?: Respond };

describe("press for detail, with scripts off (batch 7, piece 3)", () => {
  it("RD1: each row names its place as a link to its own detail; following one shows that place's detail and marks its row", async () => {
    // The heat read off (as before A1): its hotspot cells would name "Depot C" too, and the place's events are RD6's.
    switchReads({ heat: false });
    const page = await openPage(MAP, { recording: mapWorld() });
    await checkPage(page);
    const d = doc(page.html);
    const rows = Array.from(d.querySelectorAll("#case-map-places tbody tr"));
    expect(rows.length).toBe(12);
    rows.forEach((row, i) => {
      const link = row.querySelector("th a");
      expect(link?.getAttribute("href")).toBe(`${MAP}&place=${i}`);
    });
    // No detail until a place is chosen.
    expect(d.getElementById("case-map-detail")?.hasAttribute("hidden")).toBe(true);
    const chosen = await follow(page, "Depot C");
    expect(chosen.status).toBe(200);
    await checkPage(chosen);
    const c = doc(chosen.html);
    const detail = c.getElementById("case-map-detail");
    expect(detail?.hasAttribute("hidden")).toBe(false);
    expect(text(detail?.querySelector("h2"))).toBe("Depot C");
    const pairs = Array.from(detail?.querySelectorAll("dt") ?? []).map((dt) => [text(dt), text(dt.nextElementSibling)]);
    expect(pairs[0]).toEqual([RESPOND_WORDS.detailType, "Location"]);
    expect(pairs[1]?.[0]).toBe(RESPOND_WORDS.detailWhere);
    expect(pairs[1]?.[1]).toMatch(/^51\.\d+ N, 1\.\d+ W$/);
    // No events with the heat read off: the page has none, so it names none.
    expect(pairs).toHaveLength(2);
    expect(text(detail)).toContain(RESPOND_WORDS.noLinks);
    // Its row marked, and only its row.
    const marked = Array.from(c.querySelectorAll('#case-map-places [aria-current="true"]'));
    expect(marked.map((m) => text(m))).toEqual(["Depot C"]);
    // A way to close it, with scripts off: the map with no place chosen.
    const close = Array.from(detail?.querySelectorAll("a") ?? []).find((a) => text(a) === RESPOND_WORDS.close);
    expect(close?.getAttribute("href")).toBe(MAP);
  }, 30_000);

  it("RD2: the detail lists the place's own links in this view by name", async () => {
    const page = await openPage(MAP, { recording: prisonWorld() });
    const chosen = await follow(page, "Wing F");
    const detail = doc(chosen.html).getElementById("case-map-detail");
    const links = Array.from(detail?.querySelectorAll("li") ?? []).map((li) => text(li));
    expect(links).toEqual(["Uses: Yard 04"]);
    const yard = await follow(page, "Yard 04");
    expect(Array.from(doc(yard.html).getElementById("case-map-detail")?.querySelectorAll("li") ?? []).map((li) => text(li))).toEqual(["Uses: Wing F"]);
  }, 30_000);

  it("RD3: a place that is not one of this render's places is said and the page stays whole; a place given twice is said", async () => {
    for (const bad of ["12", "-1", "abc", "1.5", "", "01"]) {
      const page = await openPage(`${MAP}&place=${encodeURIComponent(bad)}`, { recording: mapWorld() });
      expect(page.status, bad).toBe(200);
      await checkPage(page);
      const d = doc(page.html);
      expect(text(d.querySelector("main")), bad).toContain(RESPOND_WORDS.badPlace);
      expect(d.getElementById("case-map-detail")?.hasAttribute("hidden"), bad).toBe(true);
      expect(d.querySelectorAll("#case-map-places tbody tr").length).toBe(12);
      expect(dataOf(page.html).respond?.chosen ?? null).toBeNull();
    }
    const twice = await openPage(`${MAP}&place=1&place=2`, { recording: mapWorld() });
    expect(twice.status).toBe(200);
    expect(text(doc(twice.html).querySelector("main"))).toContain(RESPOND_WORDS.twoPlaces);
    expect(doc(twice.html).getElementById("case-map-detail")?.hasAttribute("hidden")).toBe(true);
  }, 60_000);

  it("RD4: the data block carries each place's detail and the chosen place, by index alone", async () => {
    switchReads({ heat: false });
    const page = await openPage(`${MAP}&place=3`, { recording: prisonWorld() });
    const data = dataOf(page.html);
    expect(data.respond?.chosen).toBe(3);
    expect(data.respond?.places).toHaveLength(data.places.length);
    const wing = data.places.findIndex((p) => p.name === "Wing F");
    expect(data.respond?.places[wing]?.links).toEqual(["Uses: Yard 04"]);
    expect(data.respond?.places[wing]?.where).toMatch(/^51\.\d+ N, 1\.\d+ W$/);
    // No event counts with the heat read off: the page has none.
    expect(data.respond?.places.every((p) => p.events === null)).toBe(true);
    for (const s of SHAPES) {
      expect(page.html).not.toContain(s.item.id);
      expect(page.html).not.toContain(s.item.properties["geometry_ref"] as string);
    }
    expect(page.html).not.toContain("k-depot-");
  }, 30_000);

  it("RD5: with a boundary and only the places inside, each row's link keeps the boundary, and its detail is that row's place", async () => {
    // A box around the prison alone: its three shapes are inside, the depots' ring is not.
    const corners = `${PRISON.lat - 0.003},${PRISON.lng - 0.004}; ${PRISON.lat - 0.003},${PRISON.lng + 0.004}; ${PRISON.lat + 0.003},${PRISON.lng + 0.004}; ${PRISON.lat + 0.003},${PRISON.lng - 0.004}`;
    const path = `${MAP}&boundary=${encodeURIComponent(corners)}&inside=1`;
    const page = await openPage(path, { recording: prisonWorld() });
    expect(page.status).toBe(200);
    const rows = Array.from(doc(page.html).querySelectorAll("#case-map-places tbody tr th a"));
    expect(rows.map((a) => text(a))).toEqual(["Fenwick Moor Prison", "Wing F", "Yard 04"]);
    expect(rows[1]?.getAttribute("href")).toBe(`${path}&place=1`);
    const chosen = await follow(page, "Wing F");
    const detail = doc(chosen.html).getElementById("case-map-detail");
    expect(text(detail?.querySelector("h2"))).toBe("Wing F");
    expect(Array.from(detail?.querySelectorAll("li") ?? []).map((li) => text(li))).toEqual(["Uses: Yard 04"]);
    expect(doc(chosen.html).querySelectorAll("#case-map-places tbody tr").length).toBe(3);
  }, 30_000);

  it("RD6: with the heat read on (the default since A1), the chosen place's detail names its events, and the data block carries each place's count", async () => {
    // Depot C is place 4: the places come in the members route's id order (C-0154, Q3: k-depot-0, -1, -10, -11, then -2).
    const page = await openPage(`${MAP}&place=4`, { recording: mapWorld() });
    expect(page.status).toBe(200);
    await checkPage(page);
    const detail = doc(page.html).getElementById("case-map-detail");
    expect(text(detail?.querySelector("h2"))).toBe("Depot C");
    const pairs = Array.from(detail?.querySelectorAll("dt") ?? []).map((dt) => [text(dt), text(dt.nextElementSibling)]);
    expect(pairs[2]).toEqual([RESPOND_WORDS.detailEvents, RESPOND_WORDS.events(14)]);
    const data = dataOf(page.html);
    expect(data.respond?.places[4]?.events).toBe(14);
    // A place with no bucket in the histogram that was read has 0 events, never null.
    expect(data.respond?.places.every((p) => typeof p.events === "number")).toBe(true);
  }, 30_000);
});
