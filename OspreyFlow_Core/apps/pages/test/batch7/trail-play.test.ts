/**
 * "Play on the map" from the graph (0.7.5 batch 7, piece 5; R32: "an item's card in the graph also offers 'Play on the map'"). The graph
 * page is batch 8's and is not edited here: the map accepts `play=<item id>` (the product's own id, never a source system's) and the
 * graph's card is to link to `playOnMapHref(caseId, itemId)`. With a view, the subject is chosen when it is one of the view's vehicles or
 * people, translated to its index on the server, so the id never reaches the page (MP32); said in words when it is not. With no view, the
 * map lists the case's saved views, each link carrying `play` on.
 *
 * Which test fails if it is broken (rule 12):
 *  - `play` with a view not choosing the subject, or not saying so                                          -> TP1
 *  - the item id in the map page's HTML or data block (MP32)                                                -> TP1
 *  - a `play` that is not one of the view's vehicles or people choosing anything, or unsaid                -> TP2
 *  - `play` overriding the person's own choice in the form                                                  -> TP3
 *  - `case` and `play` with no view not the chooser of views, or a view's link dropping `play`              -> TP4
 *  - a `play` that is not a plain id answered as anything but the page of a path nothing serves             -> TP4
 *  - `playOnMapHref` not the map's address, or not encoding its parts                                       -> TP5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { TRAIL_WORDS, playOnMapHref } from "../../server/views/batch7TrailWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { switchReads } from "../support/analyticsSeam.js";
import { CASE, HATCH, MAP, SIGHTINGS, VAN, afterCounts, closeTrail, openTrail, trailPath } from "./support/trailWorld.js";

afterEach(async () => {
  switchReads({});
  await closeTrail();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const checked = (html: string): string[] =>
  Array.from(doc(html).querySelectorAll<HTMLInputElement>('#case-map-trail input[name="trail"]'))
    .filter((b) => b.hasAttribute("checked"))
    .map((b) => b.value);

describe("Play on the map (R32)", () => {
  it("TP1: `play` with a view chooses that vehicle or person by its index, says so, and the id is nowhere in the page", async () => {
    switchReads({ trail: false });
    const page = await openTrail(`${MAP}&play=${VAN.id}`);
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(checked(page.html)).toEqual(["1"]);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.playChosen("ZZ26 VXA"));
    expect(page.html).not.toContain(VAN.id as string);
    // With the read off (as before A1): chosen, and not read.
    expect(mainText(page.html)).toContain(TRAIL_WORDS.notYet);
    expect(page.reads).toEqual([]);
    // With the read on, the default since A1: read as if chosen in the form, its first day found from the list's own count (R231).
    switchReads({});
    const read = await openTrail(`${MAP}&play=${VAN.id}`);
    expect(afterCounts(read).filter((r) => r.request === SIGHTINGS).map((r) => (r.body as { filter: { node_ids: string[] } }).filter.node_ids)).toEqual([[VAN.id]]);
    expect(read.html).not.toContain(VAN.id as string);
  }, 30_000);

  it("TP2: a `play` that is not one of the view's vehicles or people chooses nobody, and says so", async () => {
    switchReads({ trail: true });
    for (const id of ["b7-v-elsewhere", "k-depot-0"]) {
      const page = await openTrail(`${MAP}&play=${id}`);
      expect(page.status).toBe(200);
      await checkPage(page);
      expect(checked(page.html)).toEqual([]);
      expect(mainText(page.html)).toContain(TRAIL_WORDS.playNotHere);
      expect(afterCounts(page)).toEqual([]);
      expect(page.html).not.toContain(id);
    }
  }, 30_000);

  it("TP3: the person's own choice in the form wins over `play`", async () => {
    const page = await openTrail(`${trailPath({ trail: "2" })}&play=${VAN.id}`);
    expect(checked(page.html)).toEqual(["2"]);
    expect(mainText(page.html)).not.toContain(TRAIL_WORDS.playChosen("ZZ26 VXA"));
    expect(HATCH.id).toBeDefined();
  }, 30_000);

  it("TP4: with a case and `play` and no view, a 303 to the case's own map playing it (C-0154, Q3); a `play` that is not one plain id is not there", async () => {
    const page = await openPage(playOnMapHref("c-harbour", "b7-v-van"), { recording: "map-choose" });
    expect(page.status).toBe(303);
    expect(page.res.headers["location"]).toBe("/cases/map?case=c-harbour&graph=now&play=b7-v-van");
    expect(page.calls.filter((c) => c.includes("/v1/investigations"))).toEqual([]);
    // The case alone: a 303 to the case's own map, without `play`.
    const plain = await openPage("/cases/map?case=c-harbour", { recording: "map-choose" });
    expect(plain.status).toBe(303);
    expect(plain.res.headers["location"]).toBe("/cases/map?case=c-harbour&graph=now");
    // A `play` that is not a plain id, or another field beside it, is the page of a path nothing serves.
    const unknown = await openPage("/nothing-is-served-here", { recording: "map-choose" });
    for (const path of ["/cases/map?case=c-harbour&play=", "/cases/map?case=c-harbour&play=a/b", "/cases/map?case=c-harbour&play=x&play=y", "/cases/map?case=c-harbour&play=x&find=y"]) {
      const refused = await openPage(path, { recording: "map-choose" });
      expect(refused.status, path).toBe(404);
      expect(refused.text.replace(/\s+/g, " ")).toBe(unknown.text.replace(/\s+/g, " "));
    }
  }, 30_000);

  it("TP5: playOnMapHref is the map's address with the case and the item, each encoded", () => {
    expect(playOnMapHref(CASE, VAN.id as string)).toBe("/cases/map?case=k-depots&play=b7-v-van");
    expect(playOnMapHref("a case", "x&y=1")).toBe("/cases/map?case=a%20case&play=x%26y%3D1");
  });
});
