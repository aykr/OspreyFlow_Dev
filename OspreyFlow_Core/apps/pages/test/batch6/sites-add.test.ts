/**
 * Adding a site plan: the upload-and-calibrate page (0.7.5 batch 6, slice S2; the owner's note of 2 December: "The upload-and-calibrate
 * page for site plans does not exist; build it"). `/cases/sites?case=…&add=1` is a page of its own, linked from the list as its main
 * action: the three steps named (upload the picture, place its four points, draw its grid), then the upload form. The upload goes to
 * the page's own route (GG5e1's, unchanged: the token first, the right before a byte of the file), and a `303` opens the new plan at
 * step 2, where its four points are placed. Run with the kit against recorded answers (`test/recorded/sites-add*.json`).
 *
 * 0.7.5 group 4, B2 FE8: the page became Add a site's four steps (the final prototype's `mapx`): 1. the name and the marking, 2. the
 * plan's upload, 3. pin it to the map by three points, 4. the fit's check. SA1 to SA4 hold the same invariants on the new steps;
 * `test/b2/maps-sites.test.ts` holds the rest.
 *
 * Which test fails if it is broken (rule 12):
 *  - no page at `&add=1`, the steps not named, or the form's main action not its one green button                 -> SA1
 *  - a reader without the right to edit the graph offered the form, or told "Page not found" or nothing of the right -> SA2
 *  - a missing name, marking or picture said on the list, or with no summary linked to its field (REQ-008)          -> SA3
 *  - a stored upload not opening the new plan                                                                       -> SA4
 *  - the new plan's page not saying which step comes next                                                          -> SA4
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                          -> SA1 to SA4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { ADD_WORDS, MAPS_WORDS } from "../../server/views/mapsAndSitesWords.js";
import { SITE_WORDS } from "../../server/views/sitePlansWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { accessibilityProblems } from "../kit/accessible.js";
import { checkPage, pageRuleProblems } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { buttonProblems, mainActions } from "./support/buttons.js";
import { submitUpload } from "./support/upload.js";

afterEach(closeAll);

const ADD = "/cases/sites?case=c-harbour&add=1";
/** A one-pixel PNG: the page does not judge the picture (the Conduit does, by its own bytes). */
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("adding a site plan: the upload-and-calibrate page (slice S2)", () => {
  it("SA1: the page names the four steps, step 1 current, and its form's one main action is Continue", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(doc(page.html).querySelector("main h2")?.textContent?.trim()).toBe(ADD_WORDS.title);
    const steps = Array.from(doc(page.html).querySelectorAll("main ol.maps-steps li")).map((li) => (li.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(steps).toEqual(ADD_WORDS.steps.map((step, i) => `${i + 1}. ${step}`));
    expect(doc(page.html).querySelector("main ol.maps-steps [aria-current='step']")?.textContent ?? "").toContain(ADD_WORDS.steps[0]);
    const form = doc(page.html).querySelector("main form");
    expect(form?.querySelector("input[name='label']")).not.toBeNull();
    expect(form?.querySelectorAll("input[name='marking'][type='radio']")).toHaveLength(3);
    expect(buttonProblems(page.html)).toEqual([]);
    expect(mainActions(page.html)).toEqual([ADD_WORDS.continue]);
    // The list links here as its main action.
    const list = await openPage("/cases/sites?case=c-harbour", { recording: "sites-list" });
    const added = await follow(list, MAPS_WORDS.add);
    expect(added.url).toBe(ADD);
  }, 30_000);

  it("SA2: a reader without the right to add site plans is told which right adding a plan needs, with no form (ADR-112 Amendment 11)", async () => {
    const page = await openPage(ADD, { recording: "sites-add-viewer" });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain("“Add site plans”");
    expect(mainText(page.html)).toMatch(/ask an administrator/i);
    expect(mainText(page.html)).not.toMatch(/page not found/i);
    expect(doc(page.html).querySelector("main form")).toBeNull();
    expect(page.html).toContain('href="/cases/sites?case=c-harbour"');
  }, 30_000);

  it("SA3: a missing name or marking is said on step 1, and a missing plan on step 2, at its field and in a summary linked to it", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    const cases: [Record<string, string>, string, string][] = [
      [{ label: "", marking: "OFFICIAL" }, ADD_WORDS.noName, "site-label"],
      [{ label: "Yard plan", marking: "" }, ADD_WORDS.noMarking, "site-marking"],
    ];
    for (const [fields, problem, field] of cases) {
      const sent = await submit(page, { button: ADD_WORDS.continue }, fields);
      expect(sent.status, problem).toBe(422);
      if (field !== "site-marking") await checkPage(sent);
      else {
        // The foundation's REQ-008 rule reads a radio's own `aria-describedby`, where GOV.UK Frontend puts it on the fieldset (as above).
        const others = pageRuleProblems(sent.html).filter((p) => !(p.rule === "REQ-008" && p.detail.includes(problem)));
        expect(others, problem).toEqual([]);
        expect(await accessibilityProblems(sent.html), problem).toEqual([]);
        const described = (doc(sent.html).getElementById(field)?.closest("fieldset")?.getAttribute("aria-describedby") ?? "").split(/\s+/);
        expect(described, problem).toContain(`${field}-error`);
      }
      const link = doc(sent.html).querySelector(`.govuk-error-summary a[href='#${field}']`);
      expect(link?.textContent ?? "", problem).toContain(problem);
      expect(doc(sent.html).getElementById(`${field}-error`)?.textContent ?? "", problem).toContain(problem);
    }
    const named = await submit(page, { button: ADD_WORDS.continue }, { label: "Yard plan", marking: "OFFICIAL" });
    const none = await submitUpload(named, ADD_WORDS.continue, {});
    expect(none.status).toBe(422);
    await checkPage({ html: none.html, url: ADD });
    expect(doc(none.html).querySelector(".govuk-error-summary a[href='#site-image']")?.textContent ?? "").toContain(ADD_WORDS.noPlan);
    expect(doc(none.html).getElementById("site-image-error")?.textContent ?? "").toContain(ADD_WORDS.noPlan);
  }, 60_000);

  it("SA4: a stored upload opens step 3 for the new site, pinning it to the map", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    const named = await submit(page, { button: ADD_WORDS.continue }, { label: "Yard plan", marking: "OFFICIAL" });
    const sent = await submitUpload(named, ADD_WORDS.continue, {}, { field: "image", name: "yard.png", data: PNG });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe("/cases/sites?case=c-harbour&site=site-new&pin=1");
    const pin = await openPage(sent.location ?? "", { recording: "sites-add" });
    expect(pin.status).toBe(200);
    await checkPage(pin);
    expect(doc(pin.html).querySelector("main ol.maps-steps [aria-current='step']")?.textContent ?? "").toContain(ADD_WORDS.steps[2]);
  }, 30_000);
});
