/**
 * REQ-002 on the Studio's pages (batch 1; the UX rows of every Studio page in the owner's workbook of 1 December): buttons are GOV.UK
 * buttons, green for the main action of a form, grey for its secondary actions, and one main action per form. Each page is opened
 * as the Studio's tests open it, against the fake Conduit, and every form is read.
 *
 * Which test fails if it is broken (rule 12):
 *  - a form with two main (green) actions, or a button that is not a GOV.UK button                  -> BT1, per page
 *  - the check itself passing a form with two green buttons, or a raw button                       -> BT2 (red, planted)
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { reader } from "../support/datasetMapFixture.js";
import { CASE_ID, DATASET, person, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import { editorConduit, editor, PIPELINE_ID } from "../support/pipelineEditorConduit.js";

const open: World[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()?.stop();
});

/** Every REQ-002 fault in a page's main landmark, in words: a form with more than one main action, or a button not GOV.UK's. */
export function buttonProblems(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  const main = doc.querySelector("main");
  const found: string[] = [];
  for (const button of Array.from(main?.querySelectorAll("button") ?? [])) {
    if (button.closest(".govuk-tabs__list, details > summary")) continue;
    if (!button.classList.contains("govuk-button")) found.push(`"${(button.textContent ?? "").trim()}" is not a GOV.UK button`);
  }
  for (const form of Array.from(main?.querySelectorAll("form") ?? [])) {
    const main_ = Array.from(form.querySelectorAll("button.govuk-button")).filter((b) => !b.classList.contains("govuk-button--secondary") && !b.classList.contains("govuk-button--warning"));
    if (main_.length > 1) found.push(`a form with ${main_.length} main actions: ${main_.map((b) => (b.textContent ?? "").trim()).join(", ")}`);
  }
  return found;
}

/** A Model page whose draft is the person's own: its save, discard and the two add forms are drawn. */
async function modelWithDraft(): Promise<World> {
  const w = await world(person({ id: "alice-1" }), [], { tree: "govuk" });
  const version = (over: Record<string, unknown>) => ({ dataset_id: "harbour-extract", version: 2, state: "draft", packs: {}, extensions: [], reference_lists: [], created_at: "2026-11-20T09:30:00Z", created_by: "alice-1", made_live_at: null, made_live_by: null, reverted_from: null, revision: "rev-1", ...over });
  w.conduit.models.set("harbour-extract", { live: version({ version: 1, state: "live" }), draft: version({}) } as never);
  return w;
}

/**
 * The Studio's pages as their own tests open them, each in a state that draws its forms. Pages this sweep does not reach with a form
 * (the Studio's home, Pipelines' list, Runs, Load rules' list, Screening lists and Sources, which draw links and no button in these
 * states) are named in batch 1's ready report, not counted here.
 */
const PAGES: [string, () => Promise<World>][] = [
  ["/studio/model", modelWithDraft],
  ["/studio/dataset-map", () => world(reader(), [], { tree: "govuk" })],
  ["/studio/dataset-map&chosen=pipeline:r-depot-visits", () => world(reader(), [], { tree: "govuk", conduit: editorConduit })],
  [`/studio/pipelines&pipeline=${PIPELINE_ID}&view=edit`, () => world(editor(), [], { tree: "govuk", conduit: editorConduit })],
  ["/studio/connect", () => world(person(), [], { tree: "govuk" })],
  ["/studio/releases", () => world(person(), [], { tree: "govuk" })],
];

describe("REQ-002 on the Studio's pages (batch 1)", () => {
  for (const [path, make] of PAGES) {
    it(`BT1: ${path}: one main action per form, every button GOV.UK's`, async () => {
      const w = await make();
      open.push(w);
      const [base, rest] = path.split("&", 2) as [string, string | undefined];
      const res = await w.get(`${base}?dataset=${DATASET}${rest === undefined ? "" : `&${path.slice(base.length + 1)}`}`);
      expect(res.status).toBeLessThan(500);
      // Not vacuous (rule 15): the page as opened has forms with buttons in its main landmark.
      expect(new JSDOM(res.text).window.document.querySelectorAll("main form button").length).toBeGreaterThan(0);
      expect(buttonProblems(res.text)).toEqual([]);
    });
  }

  it("BT2: the check finds a form with two green buttons, and a raw button", () => {
    const page = (inner: string) => `<html><body><main>${inner}</main></body></html>`;
    expect(buttonProblems(page('<form><button class="govuk-button">Save</button><button class="govuk-button">Delete</button></form>'))).toEqual(["a form with 2 main actions: Save, Delete"]);
    expect(buttonProblems(page("<form><button>Go</button></form>"))).toEqual(['"Go" is not a GOV.UK button']);
    expect(buttonProblems(page('<form><button class="govuk-button">Save</button><button class="govuk-button govuk-button--secondary">Cancel</button></form>'))).toEqual([]);
  });
});
