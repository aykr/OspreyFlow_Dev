/**
 * The way from a drawn boundary's result on the case map to "who was near" (0.7.5 batch 7, piece 4; the sketch's Throw-overs step 2).
 * Run with the kit against batch 6's recorded depots.
 *
 * Which test fails if it is broken (rule 12):
 *  - no way on from a drawn boundary's result, or one that does not carry the boundary's corners               -> NL1
 *  - the way on offered with no boundary, or with a boundary that is not one (it would ask about nothing)      -> NL2
 *  - the way on not followable with scripts off, or not landing on the page for that boundary                  -> NL1
 *  - the way on not saying it is inferred (the brief's section 4: wherever "seen near" appears)                 -> NL1
 *  - the way on asking the Conduit anything on the map page (it is a plain link: MB6 holds the map's reads)     -> NL3
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { BOUNDARY_WORDS } from "../../server/views/batch6MapWords.js";
import { DRAW_WORDS } from "../../server/views/batch7DrawWords.js";
import { NEAR_WORDS } from "../../server/views/batch7NearWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { BOUNDARY, MAP_PATH, NEAR_PATH, REFUSALS, closeNear, nearWorld, openNear } from "./support/nearWorld.js";

afterEach(async () => {
  await closeNear();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const nearLinks = (html: string): Element[] => Array.from(doc(html).querySelectorAll("a")).filter((a) => (a.getAttribute("href") ?? "").startsWith("/cases/map/near"));

describe("the way from a drawn boundary to who was near (batch 7, piece 4)", () => {
  it("NL1: a drawn boundary's result offers who was near for that boundary, said to be inferred; followed with scripts off it lands on the page", async () => {
    const { page } = await openNear(MAP_PATH, nearWorld([REFUSALS.notYet]));
    const drawn = await submit(page, { button: BOUNDARY_WORDS.draw }, { boundary: BOUNDARY });
    expect(drawn.status).toBe(200);
    await checkPage(drawn);
    const block = doc(drawn.html).getElementById("case-map-inside");
    const link = Array.from(block?.querySelectorAll("a") ?? []).find((a) => words(a) === DRAW_WORDS.near);
    expect(link?.getAttribute("href")).toBe(NEAR_PATH);
    expect(words(block)).toContain(DRAW_WORDS.nearHint);
    const near = await follow(drawn, DRAW_WORDS.near);
    expect(near.status).toBe(200);
    expect(near.url).toBe(NEAR_PATH);
    // FE1 (the owner's ruling (b)): the near page is the map's view, so its own heading is the h2 after the case's header.
    expect(words(doc(near.html).querySelector("main .app-case-header ~ h2, main .app-case-header ~ * h2"))).toBe(NEAR_WORDS.title);
  }, 30_000);

  it("NL2: no boundary, or a boundary that is not one, offers no way on", async () => {
    const plain = await openPage(MAP_PATH, { recording: "map-depots-heat" });
    expect(nearLinks(plain.html)).toEqual([]);
    const bad = await openPage(`${MAP_PATH}&boundary=${encodeURIComponent("51.42, -1.142\n51.44, -1.142")}`, { recording: "map-depots-heat" });
    expect(nearLinks(bad.html)).toEqual([]);
  }, 30_000);

  it("NL3: the map page with the way on asks the Conduit nothing more", async () => {
    const plain = await openPage(MAP_PATH, { recording: "map-depots-heat" });
    const drawn = await openPage(`${MAP_PATH}&boundary=${encodeURIComponent(BOUNDARY)}`, { recording: "map-depots-heat" });
    expect(nearLinks(drawn.html)).toHaveLength(1);
    expect(drawn.calls).toEqual([...plain.calls]);
  }, 30_000);
});
