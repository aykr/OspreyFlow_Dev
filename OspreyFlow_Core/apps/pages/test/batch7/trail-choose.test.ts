/**
 * The trail: choosing whom to play, and the reads switched off until security fix A1 (0.7.5 batch 7, piece 5; R32, R41, R47). The person
 * chooses up to two of the view's vehicles and people from a GET form that works with scripts off; each is sent by its index in that list,
 * never by an item id (MP32). Until A1 lands the page asks nothing of the sightings route or the "seen together" route, and says in words
 * that the trail is not available yet (the owner's ruling of 27 November, GG5c Q2 (a): the fix is the Vault's, "never a page filter").
 * Run with the kit against batch 6's depots and the trail's world (`support/trailWorld.ts`).
 *
 * Which test fails if it is broken (rule 12):
 *  - the list not the view's vehicles and people with sightings, each counted, in the view's order (R231; trail-subjects has the
 *    rest); a value that is an item id, not its index among all the vehicles and people                                     -> TC1
 *  - the form needing a script, or the page breaking an every-page rule                                                    -> TC1, TC2
 *  - more than two chosen accepted, or refused without words at the field and in an error summary                           -> TC2
 *  - a value that is not one of the list's indexes accepted or ignored unsaid                                               -> TC3
 *  - a trail field given twice used, or the page breaking on it                                                              -> TC4
 *  - the page asking the sightings or the seen-together route with the gate off, or saying nothing of it            -> TC5
 *  - a trail drawn (a table, or sightings in the data block) while the reads are off                                       -> TC5
 *  - a view with no vehicle or person offering an empty form, or saying nothing                                             -> TC6
 *  - an item id in the page or its data block (rule 7, MP32)                                                                -> TC1, TC5
 * TC5 holds an absence (no call): it was shown red against a planted fault (the gate's check removed from `trailPart`), rule 15.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { readsOn } from "../../server/views/analyticsGates.js";
import { TRAIL_WORDS } from "../../server/views/batch7TrailWords.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { switchReads } from "../support/analyticsSeam.js";
import { mapWorld } from "./support/mapWorld.js";
import { CAMERAS, HATCH, KEEPER, MAP, NORTH, SEEN, SUBJECT_NAMES, VAN, afterCounts, closeTrail, openTrail, trailPath, trailWorld, withReads } from "./support/trailWorld.js";

afterEach(async () => {
  switchReads({});
  await closeTrail();
  await closeAll();
});

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const dataOf = (html: string): Record<string, unknown> => JSON.parse(doc(html).getElementById("page-data")?.textContent ?? "{}") as Record<string, unknown>;
const IDS = [VAN.id, HATCH.id, KEEPER.id, "k-person-1", ...CAMERAS.map((c) => c.id)];

function boxes(html: string): { value: string; name: string; checked: boolean }[] {
  return Array.from(doc(html).querySelectorAll<HTMLInputElement>('#case-map-trail input[type="checkbox"][name="trail"]')).map((b) => ({
    value: b.value,
    name: (doc(html).querySelector(`label[for="${b.id}"]`)?.textContent ?? "").trim(),
    checked: b.hasAttribute("checked"),
  }));
}

describe("the trail: whom to play (R32)", () => {
  it("TC1: a GET form lists the view's vehicles and people with sightings, each counted and by its index among them all, never an item id", async () => {
    const page = await openTrail(MAP);
    expect(page.status).toBe(200);
    await checkPage(page);
    // R231: the keeper and the night driver have no sightings, so the van (1) and the hatchback (2) alone, each by its index among all four.
    expect(SUBJECT_NAMES).toEqual(["Rowan Tull", "ZZ26 VXA", "ZZ19 KPT", "Night driver"]);
    expect(boxes(page.html)).toEqual([
      { value: "1", name: TRAIL_WORDS.countedInAll("ZZ26 VXA", 5), checked: false },
      { value: "2", name: TRAIL_WORDS.countedInAll("ZZ19 KPT", 2), checked: false },
    ]);
    const form = doc(page.html).querySelector("#case-map-trail form");
    expect(form?.getAttribute("method")).toBe("get");
    expect(form?.getAttribute("action")).toBe("/cases/map");
    for (const id of IDS) expect(page.html).not.toContain(id);
    // Scripts off: the form is sent as served, and the page comes back with the two chosen.
    const sent = withReads(await submit(page, { button: TRAIL_WORDS.show }, { trail: ["1", "2"] }));
    expect(sent.status).toBe(200);
    expect(sent.url).toContain("trail=1&trail=2");
    expect(boxes(sent.html).filter((b) => b.checked).map((b) => b.name)).toEqual([TRAIL_WORDS.countedInAll("ZZ26 VXA", 5), TRAIL_WORDS.countedInAll("ZZ19 KPT", 2)]);
    await checkPage(sent);
  }, 30_000);

  it("TC2: more than two chosen is said at the field and in an error summary, and nothing is read but the list's counts", async () => {
    switchReads({ trail: true });
    // The keeper given a sighting, so three are listed to choose from (R231).
    const page = await openTrail(trailPath({ trail: ["0", "1", "2"] }), trailWorld(), { ...SEEN, [KEEPER.id as string]: [{ occurred_at: "2026-03-08T07:50:00Z", lat: NORTH.lat, lon: NORTH.lon }] });
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    expect(d.querySelector(".govuk-error-summary")?.textContent).toContain(TRAIL_WORDS.tooMany(3));
    expect(d.querySelector(".govuk-error-summary a")?.getAttribute("href")).toBe("#trail");
    expect(d.querySelector("#case-map-trail .govuk-error-message")?.textContent).toContain(TRAIL_WORDS.tooMany(3));
    expect(afterCounts(page)).toEqual([]);
  }, 30_000);

  it("TC3: a value that is not one of the list's indexes is said, and nothing is read but the list's counts", async () => {
    switchReads({ trail: true });
    // "0" is the keeper's index: a vehicle or person of the case's graph, but not listed, having no sightings (R231).
    for (const value of ["9", "x", "-1", "01", "0"]) {
      const page = await openTrail(trailPath({ trail: value }));
      expect(page.status).toBe(200);
      expect(mainText(page.html)).toContain(TRAIL_WORDS.notInList);
      expect(afterCounts(page)).toEqual([]);
      await closeTrail();
    }
  }, 30_000);

  it("TC4: a slice field given twice is said in words, and the trail uses none of it", async () => {
    switchReads({ trail: true });
    const page = await openTrail(trailPath({ trail: "1", trail_from: ["8 March 2026 07:00", "8 March 2026 08:00"], trail_to: "8 March 2026 09:00" }));
    expect(page.status).toBe(200);
    expect(mainText(page.html)).toContain(TRAIL_WORDS.twice);
    expect(afterCounts(page)).toEqual([]);
  }, 30_000);

  it("TC5: with the trail's read off (as before A1) nothing is asked of the sightings or seen-together routes, the page says so, and no trail is drawn", async () => {
    switchReads({ trail: false });
    expect(readsOn("trail")).toBe(false);
    const page = await openTrail(trailPath({ trail: ["1", "2"], trail_from: "8 March 2026 07:00", trail_to: "8 March 2026 09:00" }), trailWorld());
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.reads).toEqual([]);
    expect(page.asked.filter((s) => /sightings|seen-together/.test(s.request))).toEqual([]);
    const text = mainText(page.html);
    expect(text).toContain(TRAIL_WORDS.notYet);
    expect(text).toContain(TRAIL_WORDS.togetherNotYet);
    expect(doc(page.html).querySelector("#case-map-trail-sightings")).toBeNull();
    expect(dataOf(page.html)["trail"]).toBeUndefined();
    // The two chosen are still shown as chosen, from the whole list uncounted (nothing is read, R231): only the reads wait.
    expect(boxes(page.html).map((b) => b.name)).toEqual(SUBJECT_NAMES);
    expect(boxes(page.html).filter((b) => b.checked).map((b) => b.name)).toEqual(["ZZ26 VXA", "ZZ19 KPT"]);
    for (const id of IDS) expect(page.html).not.toContain(id);
  }, 30_000);

  it("TC6: a case's graph with no vehicle or person says there is nobody to play, and offers no form", async () => {
    // The depots' graph holds one person; without it there is nobody (C-0154, Q3: the case's own map reads its members).
    const rec = mapWorld();
    const members = rec.answers.find((a) => a.request === "GET /v1/investigations/k-depots/working-set/members")?.body as { nodes: { type: string }[] };
    members.nodes = members.nodes.filter((n) => n.type !== "Person");
    const none = await openTrail(MAP, rec);
    expect(none.status).toBe(200);
    await checkPage(none);
    expect(mainText(none.html)).toContain(TRAIL_WORDS.noSubjects);
    expect(doc(none.html).querySelector("#case-map-trail form")).toBeNull();
  }, 30_000);
});
