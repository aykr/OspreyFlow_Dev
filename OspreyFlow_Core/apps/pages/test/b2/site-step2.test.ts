/**
 * Add a site, step 2 (SITE-STEP2, ADR-010 Amendment 3), with scripts off: the plan a PDF (its page by number), a PNG or JPEG or a
 * GeoTIFF, up to 50 MB; the page's own cap for this upload checked before the Conduit is called, at the size a person's upload
 * really has; *Page, for a PDF* checked and sent on; a plan the Conduit placed from its own coordinates opening at step 4 (Check),
 * one it could not opening at step 3 with the reason; the Conduit's refusal of a plan said at step 2's field, in its own words.
 *
 * Each case is `b2-maps-sites`' recording with the create route's answer the Conduit gives for it (`services/api/app.py`'s
 * `create_site`, as `test_site_plan_upload.py` holds it).
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ADD_WORDS } from "../../server/views/mapsAndSitesWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { OpenedPage, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { submitUpload } from "../batch6/support/upload.js";
import { request } from "../support/http.js";

afterEach(closeAll);

const ADD = "/cases/sites?case=c-harbour&add=1";
const PIN = "/cases/sites?case=c-harbour&site=site-new&pin=1";
const CHECK = "/cases/sites?case=c-harbour&site=site-new&check=1";
const CREATE = "POST /v1/investigations/c-harbour/sites";
const SITE = "GET /v1/investigations/c-harbour/sites/site-new";
const PDF = Buffer.from("%PDF-1.4\n% a plan of two pages\n", "latin1");
const MB = 1024 * 1024;

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** The four corners a GeoTIFF of 400 by 300 pixels gives, TL, TR, BR, BL (synthetic, about a place in open country). */
const CORNERS = [
  { px: 0, py: 0, lon: -1.2, lat: 51.45 },
  { px: 400, py: 0, lon: -1.19, lat: 51.45 },
  { px: 400, py: 300, lon: -1.19, lat: 51.444 },
  { px: 0, py: 300, lon: -1.2, lat: 51.444 },
];

/** `b2-maps-sites` with `answers` in place of its own for the same requests. */
function withAnswers(answers: { request: string; status: number; body: unknown }[]): Recording {
  const base = recording("b2-maps-sites");
  const taken = new Set(answers.map((a) => a.request));
  return { about: base.about, answers: [...base.answers.filter((a) => !taken.has(a.request)), ...answers] };
}

function created(over: Record<string, unknown>): Record<string, unknown> {
  const base = recording("b2-maps-sites").answers.find((a) => a.request === CREATE)?.body as Record<string, unknown>;
  return { ...base, placed_from_file: false, not_placed_why: null, ...over };
}

async function stepTwo(rec: Recording): Promise<OpenedPage> {
  const page = await openPage(ADD, { recording: rec });
  return submit(page, { button: ADD_WORDS.continue }, { label: "Harbour Road depot", marking: "OFFICIAL" });
}

describe("Add a site, step 2 (SITE-STEP2)", () => {
  it("SS1: step 2 says what a plan may be, as the prototype words it, and offers Page, for a PDF, 1 by default", async () => {
    const named = await stepTwo(recording("b2-maps-sites"));
    const main = doc(named.html).querySelector("main");
    expect(text(main)).toContain("A PDF (choose the page), or a PNG or JPEG image, up to 50 MB.");
    expect(text(main)).toContain("A GeoPDF or GeoTIFF that already holds map coordinates is placed for you; any other plan you pin by three points in the next step.");
    const page = main?.querySelector("input[name='page']");
    expect(page?.getAttribute("value")).toBe("1");
    expect(page?.getAttribute("inputmode")).toBe("numeric");
    expect(text(main?.querySelector("label[for='site-page']"))).toBe(ADD_WORDS.page);
    await checkPage({ html: named.html, url: ADD });
  }, 30_000);

  it("SS2: the page given is sent on with the plan; a plan placed from its own coordinates opens step 4, which says so", async () => {
    const rec = withAnswers([
      { request: CREATE, status: 201, body: created({ control_points: CORNERS, placed_from_file: true }) },
      { request: SITE, status: 200, body: created({ control_points: CORNERS }) },
    ]);
    const named = await stepTwo(rec);
    const sent = await submitUpload(named, ADD_WORDS.continue, { page: "2" }, { field: "image", name: "plan.pdf", data: PDF });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe(CHECK);
    const body = named.conduit.sent.find((s) => s.request === CREATE)?.body ?? "";
    expect(body).toMatch(/name="page"\r\n\r\n2\r\n/);
    const check = await openPage(CHECK, { recording: rec });
    expect(check.status).toBe(200);
    expect(text(doc(check.html).querySelector("main"))).toContain(ADD_WORDS.placedFromFile);
    // Step 4 (Check), its Save and its way back to the points, drawn from the stored corners.
    expect(Array.from(doc(check.html).querySelectorAll("main ol.maps-steps li")).map((li) => li.getAttribute("aria-current"))).toEqual([null, null, null, "step"]);
    expect(Array.from(doc(check.html).querySelectorAll("main button")).map((b) => text(b))).toContain(ADD_WORDS.save);
    await checkPage({ html: check.html, url: CHECK });
  }, 30_000);

  it("SS3: a PDF or TIFF the Conduit could not place opens step 3, which says why", async () => {
    const rec = withAnswers([{ request: CREATE, status: 201, body: created({ not_placed_why: "The file holds no map coordinates." }) }]);
    const named = await stepTwo(rec);
    const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "plan.pdf", data: PDF });
    expect(sent.location).toBe(`${PIN}&unplaced=1`);
    const pin = await openPage(`${PIN}&unplaced=1`, { recording: rec });
    expect(text(doc(pin.html).querySelector("main"))).toContain(ADD_WORDS.notPlaced);
  }, 30_000);

  it("SS3b: step 3 says the Conduit's own reason the plan was not placed, once, and never in the address (the review's S4)", async () => {
    // A GeoTIFF in a system this service does not know: the file does hold coordinates, so step 3 must not say it holds none.
    const why = "The file names a coordinate system this service does not know (EPSG:9999).";
    const rec = withAnswers([{ request: CREATE, status: 201, body: created({ not_placed_why: why }) }]);
    const named = await stepTwo(rec);
    const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "plan.tif", data: PDF });
    expect(sent.location).toBe(`${PIN}&unplaced=1`);
    expect(sent.location).not.toContain("9999");
    // Followed as the browser follows it, with the same session.
    const pin = await request(named.app).get(sent.location as string).set("Cookie", named.cookie);
    expect(pin.status).toBe(200);
    const main = text(doc(pin.text).querySelector("main"));
    expect(main).toContain(why);
    expect(main).toContain(ADD_WORDS.pinByThree);
    expect(main).not.toContain(ADD_WORDS.notPlaced);
    await checkPage({ html: pin.text, url: sent.location as string });
    // Said once: the same address again says the general words, as a reload by anyone would.
    const again = await request(named.app).get(sent.location as string).set("Cookie", named.cookie);
    expect(text(doc(again.text).querySelector("main"))).not.toContain(why);
    expect(text(doc(again.text).querySelector("main"))).toContain(ADD_WORDS.notPlaced);
  }, 30_000);

  it("SS4: a page that is not a whole number from 1 is said at its field, and the Conduit is not asked", async () => {
    for (const given of ["0", "two", "1.5", "-3"]) {
      const named = await stepTwo(recording("b2-maps-sites"));
      const sent = await submitUpload(named, ADD_WORDS.continue, { page: given }, { field: "image", name: "plan.pdf", data: PDF });
      expect(sent.status, given).toBe(422);
      expect(doc(sent.html).querySelector(".govuk-error-summary a[href='#site-page']")?.textContent, given).toContain(ADD_WORDS.badPage);
      expect(named.conduit.sent.filter((s) => s.request === CREATE), given).toEqual([]);
    }
  }, 60_000);

  it("SS5: the Conduit's refusal of a plan is said at step 2's field in its own words: a page past the end at the page", async () => {
    const words = "This PDF has 2 pages: give a page from 1 to 2.";
    const rec = withAnswers([{ request: CREATE, status: 422, body: { error: "no_such_page", detail: words } }]);
    const named = await stepTwo(rec);
    const sent = await submitUpload(named, ADD_WORDS.continue, { page: "3" }, { field: "image", name: "plan.pdf", data: PDF });
    expect(sent.status).toBe(422);
    expect(doc(sent.html).querySelector(".govuk-error-summary a[href='#site-page']")?.textContent).toContain(words);
    // Step 2 again, carrying the name and the marking, the page as given.
    expect(doc(sent.html).querySelector("main input[name='label']")?.getAttribute("value")).toBe("Harbour Road depot");
    expect(doc(sent.html).querySelector("main input[name='page']")?.getAttribute("value")).toBe("3");
  }, 30_000);

  it("SS6: no plan, an unreadable PDF and a TIFF it cannot draw are said at the plan's field in the Conduit's words", async () => {
    for (const [error, words] of [
      ["not_a_plan", "The file is not a plan this service reads. Send a PDF, a PNG or JPEG image, or a GeoTIFF."],
      ["unreadable_pdf", "The PDF could not be opened. It may be damaged, or protected by a password."],
      ["tiff_not_drawable", "The TIFF is compressed in a way this service cannot read."],
      ["plan_too_large", "The plan is larger than 50 MB."],
      // The review's S1: a PNG or JPEG over the pixel cap, refused from its header.
      ["image_too_large", "The image has 10,000,000,000 pixels, more than the 100,000,000 this service draws."],
    ] as const) {
      const rec = withAnswers([{ request: CREATE, status: error === "plan_too_large" ? 413 : 422, body: { error, detail: words } }]);
      const named = await stepTwo(rec);
      const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "plan.bin", data: PDF });
      expect(sent.status, error).toBe(error === "plan_too_large" ? 413 : 422);
      expect(doc(sent.html).querySelector(".govuk-error-summary a[href='#site-image']")?.textContent, error).toContain(words);
    }
  }, 60_000);

  it("SS7: a plan over 50 MB is refused by the page as it arrives, at its real size, and the Conduit is not asked", async () => {
    const named = await stepTwo(recording("b2-maps-sites"));
    const over = Buffer.alloc(50 * MB + 1, 0x20);
    PDF.copy(over, 0);
    const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "plan.pdf", data: over });
    expect(sent.status).toBe(413);
    expect(text(doc(sent.html).querySelector("main"))).toContain("50 MB");
    expect(named.conduit.sent.filter((s) => s.request === CREATE)).toEqual([]);
    // Exactly 50 MB goes through to the Conduit.
    const named2 = await stepTwo(recording("b2-maps-sites"));
    const atCap = await submitUpload(named2, ADD_WORDS.continue, {}, { field: "image", name: "plan.pdf", data: over.subarray(0, 50 * MB) });
    expect(atCap.status).toBe(303);
  }, 120_000);
});
