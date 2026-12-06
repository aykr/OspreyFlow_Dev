/**
 * B2 FE8: Maps and sites (the final prototype's `mapx`), with scripts off, against recorded answers (`test/recorded/b2-maps-sites*.json`).
 * Choose a map (four cards, the choice remembered for the person); Sites (the table, Add a site, the clearance sentence); and Add a site in
 * four steps: name and marking, the plan, pin it by three matching points, and the fit's check, which saves the picture's four corners.
 *
 * Which test fails if it is broken (rule 12):
 *  - the tabs missing, or the current one a link, or Choose a map's four cards not radios in one fieldset with one main action    -> MS1
 *  - a choice not remembered (no cookie, or one not read back), not said once, or a choice outside the four taken                -> MS2, MS3
 *  - the Sites tab's table not Site, Marking and Plan, or Add a site or the clearance sentence missing                            -> MS4
 *  - the step bar not the four steps with the current one marked, or step 1's problems not at their fields (REQ-008)             -> MS5
 *  - step 2 not carrying step 1's name and marking, or a stored plan not opening step 3                                          -> MS5, MS6
 *  - step 3 without its three points, its keyboard way (the corners placed) or its scripts-off mouse way (a press places a point)  -> MS7
 *  - the fit not drawn before saving, or the save sending anything but the picture's four corners worked out from the points sent -> MS8
 *  - three points that place no plan saved, or a problem not said at its point's field                                         -> MS9
 *  - a reader without the right to edit the graph offered step 3's form, or a case the reader cannot open drawn at all (rule 4)  -> MS10
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                                       -> MS1 to MS10
 */
import { JSDOM } from "jsdom";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";

import { BASEMAP_COOKIE } from "../../server/basemapChoice.js";
import { ADD_WORDS, MAPS_WORDS } from "../../server/views/mapsAndSitesWords.js";
import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { buttonProblems, mainActions } from "../batch6/support/buttons.js";
import { submitUpload } from "../batch6/support/upload.js";

afterEach(closeAll);

const REC = { recording: "b2-maps-sites" };
const CHOOSE = "/cases/sites?case=c-harbour&tab=map";
const SITES = "/cases/sites?case=c-harbour";
const ADD = "/cases/sites?case=c-harbour&add=1";
const PIN = "/cases/sites?case=c-harbour&site=site-new&pin=1";
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const mainText = (html: string): string => text(doc(html).querySelector("main"));
const steps = (html: string): { text: string; current: boolean }[] => Array.from(doc(html).querySelectorAll("main ol.maps-steps li")).map((li) => ({ text: text(li), current: li.getAttribute("aria-current") === "step" }));
const value = (html: string, name: string): string | null => doc(html).querySelector(`main [name='${name}']`)?.getAttribute("value") ?? null;

/** Three points of a plan drawn to scale (0.5 m a pixel, north up) about a synthetic place inside the harbour. */
const LAT0 = 51.44;
const LON0 = -1.16;
const PER_M = { lat: 1 / 111_320, lon: 1 / (111_320 * Math.cos((LAT0 * Math.PI) / 180)) };
const at = (px: number, py: number): string => `${(LAT0 - py * 0.5 * PER_M.lat).toFixed(7)}, ${(LON0 + px * 0.5 * PER_M.lon).toFixed(7)}`;
const GOOD = { p1x: "20", p1y: "10", p1where: at(20, 10), p2x: "380", p2y: "40", p2where: at(380, 40), p3x: "300", p3y: "290", p3where: at(300, 290) };

describe("Maps and sites, with scripts off (B2 FE8)", () => {
  it("MS1: Choose a map is a tab of Maps and sites, with four cards as radios, Streets first and chosen, and one main action", async () => {
    const page = await openPage(CHOOSE, REC);
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    expect(text(d.querySelector("main h1"))).toBe(MAPS_WORDS.title);
    const tabs = Array.from(d.querySelectorAll("main nav.maps-tabs li")).map((li) => ({ text: text(li), link: li.querySelector("a")?.getAttribute("href") ?? null }));
    expect(tabs).toEqual([{ text: MAPS_WORDS.tabs.map, link: null }, { text: MAPS_WORDS.tabs.sites, link: SITES }]);
    expect(d.querySelector("main nav.maps-tabs [aria-current='page']")?.textContent).toBe(MAPS_WORDS.tabs.map);
    const radios = Array.from(d.querySelectorAll("main fieldset input[type='radio'][name='map']")) as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual(["streets", "plain", "contrast", "site"]);
    expect(radios.filter((r) => r.checked).map((r) => r.value)).toEqual(["streets"]);
    for (const r of radios) expect(text(d.querySelector(`label[for='${r.id}']`))).toContain(MAPS_WORDS.cards[r.value as "plain"].name);
    expect(mainActions(page.html)).toEqual([MAPS_WORDS.use]);
    expect(buttonProblems(page.html)).toEqual([]);
    expect(mainText(page.html)).toContain(MAPS_WORDS.note);
    expect(mainText(page.html)).toContain(MAPS_WORDS.chooseLede);
  }, 30_000);

  it("MS2: a choice is remembered for the person, said once, and checked when the page is opened again", async () => {
    const page = await openPage(CHOOSE, REC);
    const token = value(page.html, "_csrf") ?? "";
    const sent = await request(page.app).post("/cases/sites").set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: token, case: "c-harbour", action: "map", map: "plain" }).toString());
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(CHOOSE);
    const set = ([] as string[]).concat(sent.headers["set-cookie"] ?? []).find((c) => c.startsWith(`${BASEMAP_COOKIE}=`)) ?? "";
    expect(set).toMatch(/^ofx-map=plain\.[0-9a-f]{16};/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/Secure/i);
    const remembered = set.split(";")[0] ?? "";
    const again = await request(page.app).get(CHOOSE).set("Cookie", `${page.cookie}; ${remembered}`);
    expect(again.status).toBe(200);
    expect(mainText(again.text)).toContain(MAPS_WORDS.chosen(MAPS_WORDS.cards.plain.name));
    expect((doc(again.text).querySelector("main input[name='map']:checked") as HTMLInputElement | null)?.value).toBe("plain");
    // Said once: the next opening says nothing, and Plain is still chosen.
    const third = await request(page.app).get(CHOOSE).set("Cookie", `${page.cookie}; ${remembered}`);
    expect(mainText(third.text)).not.toContain(MAPS_WORDS.chosen(MAPS_WORDS.cards.plain.name));
    expect((doc(third.text).querySelector("main input[name='map']:checked") as HTMLInputElement | null)?.value).toBe("plain");
  }, 30_000);

  it("MS3: a choice that is not one of the four is refused in words, and nothing is remembered", async () => {
    const page = await openPage(CHOOSE, REC);
    const token = value(page.html, "_csrf") ?? "";
    const sent = await request(page.app).post("/cases/sites").set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: token, case: "c-harbour", action: "map", map: "aerial" }).toString());
    expect(sent.status).toBe(422);
    expect(sent.headers["set-cookie"] ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/^ofx-map=/)]));
    expect(mainText(sent.text)).toContain(MAPS_WORDS.noChoice);
  }, 30_000);

  it("MS4: Sites lists the case's sites by name, marking and plan, with Add a site and what the clearance hides", async () => {
    const page = await openPage(SITES, REC);
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    expect(d.querySelector("main nav.maps-tabs [aria-current='page']")?.textContent).toBe(MAPS_WORDS.tabs.sites);
    expect(Array.from(d.querySelectorAll("#site-plans thead th")).map(text)).toEqual([MAPS_WORDS.headers.site, MAPS_WORDS.headers.marking, MAPS_WORDS.headers.plan]);
    const rows = Array.from(d.querySelectorAll("#site-plans tbody tr")).map((tr) => Array.from(tr.children).map(text));
    expect(rows).toEqual([
      ["North depot yard", "OFFICIAL", MAPS_WORDS.pinnedGrid],
      ["Quay sheds", "OFFICIAL-SENSITIVE", MAPS_WORDS.pinnedNoGrid],
      ["Harbour Road depot", "OFFICIAL", MAPS_WORDS.notPinned],
    ]);
    expect(mainActions(page.html)).toEqual([MAPS_WORDS.add]);
    expect(mainText(page.html)).toContain(MAPS_WORDS.clearance);
    expect(page.html).not.toContain("site-quay<");
    const added = await follow(page, MAPS_WORDS.add);
    expect(added.url).toBe(ADD);
  }, 30_000);

  it("MS5: step 1 names the site and its marking; a missing name is said at its field; Continue carries both to step 2, the plan", async () => {
    const page = await openPage(ADD, REC);
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(steps(page.html)).toEqual(ADD_WORDS.steps.map((s, i) => ({ text: `${i + 1}. ${s}`, current: i === 0 })));
    expect(mainActions(page.html)).toEqual([ADD_WORDS.continue]);
    const empty = await submit(page, { button: ADD_WORDS.continue }, { label: "" });
    expect(empty.status).toBe(422);
    await checkPage(empty);
    expect(doc(empty.html).querySelector(".govuk-error-summary a[href='#site-label']")?.textContent).toContain(ADD_WORDS.noName);
    expect(steps(empty.html).find((s) => s.current)?.text).toBe(`1. ${ADD_WORDS.steps[0]}`);
    const named = await submit(page, { button: ADD_WORDS.continue }, { label: "Harbour Road depot", marking: "OFFICIAL" });
    expect(named.status).toBe(200);
    await checkPage(named);
    expect(steps(named.html).find((s) => s.current)?.text).toBe(`2. ${ADD_WORDS.steps[1]}`);
    expect(value(named.html, "label")).toBe("Harbour Road depot");
    expect(value(named.html, "marking")).toBe("OFFICIAL");
    expect(doc(named.html).querySelector("main form[enctype='multipart/form-data'] input[type='file'][name='image']")).not.toBeNull();
    expect(mainText(named.html)).toContain(ADD_WORDS.planLede);
  }, 30_000);

  it("MS6: step 2 stores the plan and opens step 3 for it; no plan chosen is said at the plan's field", async () => {
    const page = await openPage(ADD, REC);
    const named = await submit(page, { button: ADD_WORDS.continue }, { label: "Harbour Road depot", marking: "OFFICIAL" });
    const none = await submitUpload(named, ADD_WORDS.continue, {});
    expect(none.status).toBe(422);
    await checkPage({ html: none.html, url: ADD });
    expect(doc(none.html).querySelector(".govuk-error-summary a[href='#site-image']")?.textContent).toContain(ADD_WORDS.noPlan);
    const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "plan.png", data: PNG });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe(PIN);
  }, 30_000);

  it("MS7: step 3 asks for three points; the keyboard's way places the plan's corners, and a press on the plan places the next point", async () => {
    const page = await openPage(PIN, REC);
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(steps(page.html).find((s) => s.current)?.text).toBe(`3. ${ADD_WORDS.steps[2]}`);
    for (const n of [1, 2, 3]) for (const f of ["x", "y", "where"]) expect(doc(page.html).querySelector(`main input[name='p${n}${f}']`), `p${n}${f}`).not.toBeNull();
    const pick = doc(page.html).querySelector("main input[type='image'][name='pick']");
    expect(pick?.getAttribute("tabindex")).toBe("-1");
    expect(mainActions(page.html)).toEqual([ADD_WORDS.checkFit]);
    expect(mainText(page.html)).toContain("0 of 3 on the plan, 0 of 3 on the map.");
    const corners = await submit(page, { button: ADD_WORDS.placeCorners }, {});
    expect(corners.status).toBe(200);
    await checkPage(corners);
    expect([1, 2, 3].map((n) => [value(corners.html, `p${n}x`), value(corners.html, `p${n}y`)])).toEqual([["0", "0"], ["400", "0"], ["400", "300"]]);
    expect(mainText(corners.html)).toContain(ADD_WORDS.cornersPlaced);
    // The scripts-off mouse: the browser sends the press's pixel as pick.x and pick.y with the form.
    const token = value(page.html, "_csrf") ?? "";
    const pressed = await request(page.app).post("/cases/sites").set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: token, case: "c-harbour", site: "site-new", action: "pin", p1x: "5", p1y: "6", p1where: "", p2x: "", p2y: "", p2where: "", p3x: "", p3y: "", p3where: "", "pick.x": "120", "pick.y": "80" }).toString());
    expect(pressed.status).toBe(200);
    expect([value(pressed.text, "p1x"), value(pressed.text, "p2x"), value(pressed.text, "p2y"), value(pressed.text, "p3x")]).toEqual(["5", "120", "80", ""]);
  }, 30_000);

  it("MS8: Check the fit draws the fit first; Save sends the picture's four corners, worked out again from the points, and Sites says so", async () => {
    const page = await openPage(PIN, REC);
    const checked = await submit(page, { button: ADD_WORDS.checkFit }, GOOD);
    expect(checked.status).toBe(200);
    await checkPage(checked);
    expect(steps(checked.html).find((s) => s.current)?.text).toBe(`4. ${ADD_WORDS.steps[3]}`);
    expect(text(doc(checked.html).querySelector("#site-fit"))).toContain(`${ADD_WORDS.furthest(0)} ${ADD_WORDS.furthestSays}`);
    expect(text(doc(checked.html).querySelector("#site-fit"))).toContain(`${ADD_WORDS.grades.good} ${ADD_WORDS.gradeSays.good}`);
    expect(page.conduit.sent.filter((s) => s.request.startsWith("PATCH"))).toEqual([]);
    expect(mainActions(checked.html)).toEqual([ADD_WORDS.save]);
    const saved = await submit(checked, { button: ADD_WORDS.save }, {});
    expect(saved.url).toBe(SITES);
    expect(mainText(saved.html)).toContain(MAPS_WORDS.added("Harbour Road depot"));
    const patch = page.conduit.sent.filter((s) => s.request === "PATCH /v1/investigations/c-harbour/sites/site-new/control-points");
    expect(patch).toHaveLength(1);
    const corners = (JSON.parse(patch[0]?.body ?? "{}") as { control_points: { px: number; py: number; lat: number; lon: number }[] }).control_points;
    expect(corners.map((c) => [c.px, c.py])).toEqual([[0, 0], [400, 0], [400, 300], [0, 300]]);
    // The plan is 0.5 m a pixel, north up, its top left at the synthetic place: its corners land there and 200 m by 150 m from it.
    expect(corners[0]?.lat).toBeCloseTo(LAT0, 6);
    expect(corners[0]?.lon).toBeCloseTo(LON0, 6);
    expect(corners[2]?.lat).toBeCloseTo(LAT0 - 150 * PER_M.lat, 6);
    expect(corners[2]?.lon).toBeCloseTo(LON0 + 200 * PER_M.lon, 6);
  }, 30_000);

  it("MS9: three points that place no plan, or a point out of the plan, are said at the point's field, and nothing is saved", async () => {
    const page = await openPage(PIN, REC);
    const cases: [Record<string, string>, string, string][] = [
      [{ ...GOOD, p2x: "999" }, ADD_WORDS.badPixel(2, 400, 300), "#p2x"],
      [{ ...GOOD, p3where: "north of the quay" }, ADD_WORDS.badWhere(3), "#p3where"],
      [{ ...GOOD, p2x: "200", p2y: "150", p2where: at(200, 150), p3x: "380", p3y: "285", p3where: at(380, 285), p1x: "20", p1y: "15", p1where: at(20, 15) }, ADD_WORDS.inALine, "#p1x"],
      [{ ...GOOD, p2where: GOOD.p3where, p3where: GOOD.p2where }, ADD_WORDS.mirrored, "#p1x"],
    ];
    for (const [fields, problem, href] of cases) {
      const sent = await submit(page, { button: ADD_WORDS.checkFit }, fields);
      expect(sent.status, problem).toBe(422);
      await checkPage(sent);
      expect(doc(sent.html).querySelector(`.govuk-error-summary a[href='${href}']`)?.textContent, problem).toContain(problem);
      expect(steps(sent.html).find((s) => s.current)?.text, problem).toBe(`3. ${ADD_WORDS.steps[2]}`);
    }
    // A save posted with points that place no plan is refused the same way: the fit is never taken from the page.
    const token = value(page.html, "_csrf") ?? "";
    const forged = await request(page.app).post("/cases/sites").set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: token, case: "c-harbour", site: "site-new", action: "save", ...GOOD, p2where: GOOD.p3where, p3where: GOOD.p2where }).toString());
    expect(forged.status).toBe(422);
    expect(page.conduit.sent.filter((s) => s.request.startsWith("PATCH"))).toEqual([]);
  }, 60_000);

  it("MS10: a reader who may not edit is told which right, with no form; a case the reader cannot open is a path nothing serves", async () => {
    const pin = await openPage(PIN, { recording: "b2-maps-sites-viewer" });
    expect(pin.status).toBe(403);
    await checkPage(pin);
    expect(mainText(pin.html)).toContain("“Add site plans”");
    expect(doc(pin.html).querySelector("main form")).toBeNull();
    const sites = await openPage(SITES, { recording: "b2-maps-sites-viewer" });
    expect(sites.status).toBe(200);
    expect(mainActions(sites.html)).toEqual([]);
    const elsewhere: OpenedPage = await openPage("/cases/sites?case=c-elsewhere&tab=map", REC);
    expect(elsewhere.status).toBe(404);
    expect(mainText(elsewhere.html)).not.toContain(MAPS_WORDS.chooseHeading);
  }, 30_000);
});
