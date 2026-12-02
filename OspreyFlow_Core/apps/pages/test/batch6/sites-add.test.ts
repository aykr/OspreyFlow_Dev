/**
 * Adding a site plan: the upload-and-calibrate page (0.7.5 batch 6, slice S2; the owner's note of 2 December: "The upload-and-calibrate
 * page for site plans does not exist; build it"). `/cases/sites?case=…&add=1` is a page of its own, linked from the list as its main
 * action: the three steps named (upload the picture, place its four points, draw its grid), then the upload form. The upload goes to
 * the page's own route (GG5e1's, unchanged: the token first, the right before a byte of the file), and a `303` opens the new plan at
 * step 2, where its four points are placed. Run with the kit against recorded answers (`test/recorded/sites-add*.json`).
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

import { SITE_ADD_WORDS, SITE_LIST_WORDS } from "../../server/views/batch6SitesWords.js";
import { SITE_WORDS } from "../../server/views/sitePlansWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { accessibilityProblems } from "../kit/accessible.js";
import { checkPage, pageRuleProblems } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { buttonProblems, mainActions } from "./support/buttons.js";
import { submitUpload } from "./support/upload.js";

afterEach(closeAll);

const ADD = "/cases/sites?case=c-harbour&add=1";
/** A one-pixel PNG: the page does not judge the picture (the Conduit does, by its own bytes). */
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("adding a site plan: the upload-and-calibrate page (slice S2)", () => {
  it("SA1: the page names the three steps, step 1 first, and the upload form's one main action is 'Upload and continue'", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(doc(page.html).querySelector("main h1")?.textContent?.trim()).toBe(SITE_ADD_WORDS.title);
    const steps = Array.from(doc(page.html).querySelectorAll("#site-add-steps li")).map((li) => (li.textContent ?? "").replace(/\s+/g, " ").trim());
    expect(steps).toEqual([SITE_ADD_WORDS.steps[0], SITE_ADD_WORDS.steps[1], SITE_ADD_WORDS.steps[2]]);
    expect(doc(page.html).querySelector("#site-add-steps [aria-current='step']")?.textContent ?? "").toContain(SITE_ADD_WORDS.steps[0]);
    const form = doc(page.html).querySelector("main form[enctype='multipart/form-data']");
    expect(form?.querySelector("input[name='label']")).not.toBeNull();
    expect(form?.querySelectorAll("input[name='marking'][type='radio']")).toHaveLength(3);
    expect(form?.querySelector("input[type='file'][name='image']")).not.toBeNull();
    expect(buttonProblems(page.html)).toEqual([]);
    expect(mainActions(page.html)).toEqual([SITE_ADD_WORDS.upload]);
    // The list links here as its main action.
    const list = await openPage("/cases/sites?case=c-harbour", { recording: "sites-list" });
    const added = await follow(list, SITE_LIST_WORDS.add);
    expect(added.url).toBe(ADD);
  }, 30_000);

  it("SA2: a reader without the right to edit the graph is told which right adding a plan needs, with no form", async () => {
    const page = await openPage(ADD, { recording: "sites-add-viewer" });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain("“Edit graph”");
    expect(mainText(page.html)).toMatch(/ask an administrator/i);
    expect(mainText(page.html)).not.toMatch(/page not found/i);
    expect(doc(page.html).querySelector("main form")).toBeNull();
    expect(page.html).toContain('href="/cases/sites?case=c-harbour"');
  }, 30_000);

  it("SA3: a missing name, marking or picture is said on this page, at its field and in a summary linked to it", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    const cases: [Record<string, string>, boolean, string, string][] = [
      [{ label: "" , marking: "OFFICIAL" }, true, SITE_WORDS.noLabel, "site-label"],
      [{ label: "Yard plan" }, true, SITE_WORDS.noMarking, "site-marking"],
      [{ label: "Yard plan", marking: "OFFICIAL" }, false, SITE_WORDS.noFile, "site-image"],
    ];
    for (const [fields, withFile, problem, field] of cases) {
      const sent = await submitUpload(page, SITE_ADD_WORDS.upload, fields, withFile ? { field: "image", name: "yard.png", data: PNG } : undefined);
      expect(sent.status, problem).toBe(422);
      if (field !== "site-marking") await checkPage({ html: sent.html, url: ADD });
      else {
        // The foundation's REQ-008 rule reads a radio's own `aria-describedby`, where GOV.UK Frontend puts it on the fieldset. Batches 1
        // and 2 each fix the kit identically (`pageRules.ts`, blob a7fbe8192); batch 6 may not edit that shared file, so until one of
        // them lands, this case checks every other rule, and REQ-008 through the radios' fieldset itself.
        const others = pageRuleProblems(sent.html).filter((p) => !(p.rule === "REQ-008" && p.detail.includes(problem)));
        expect(others, problem).toEqual([]);
        expect(await accessibilityProblems(sent.html), problem).toEqual([]);
        const described = (doc(sent.html).getElementById(field)?.closest("fieldset")?.getAttribute("aria-describedby") ?? "").split(/\s+/);
        expect(described, problem).toContain(`${field}-error`);
      }
      expect(doc(sent.html).querySelector("main h1")?.textContent?.trim(), problem).toBe(SITE_ADD_WORDS.title);
      const link = doc(sent.html).querySelector(`.govuk-error-summary a[href='#${field}']`);
      expect(link?.textContent ?? "", problem).toContain(problem);
      expect(doc(sent.html).getElementById(`${field}-error`)?.textContent ?? "", problem).toContain(problem);
    }
  }, 60_000);

  it("SA4: a stored upload opens the new plan, which says step 2 of 3 is to place its four points", async () => {
    const page = await openPage(ADD, { recording: "sites-add" });
    const sent = await submitUpload(page, SITE_ADD_WORDS.upload, { label: "Yard plan", marking: "OFFICIAL" }, { field: "image", name: "yard.png", data: PNG });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe("/cases/sites?case=c-harbour&site=site-new");
    const plan = await openPage(sent.location ?? "", { recording: "sites-add" });
    expect(plan.status).toBe(200);
    await checkPage(plan);
    expect(mainText(plan.html)).toContain(SITE_ADD_WORDS.nextStep(2));
  }, 30_000);
});
