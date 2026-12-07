/**
 * The case map on the design-system pack (0.7.5 batch 6, slice M5): its templates in `views/`, written against the pack's named
 * components with no design system's class of their own (the foundation's rule: "never a `govuk-` class in a page template"), and
 * REQ-002's buttons. Run with the kit against answers recorded from the case map's fixture Conduit (`test/recorded/map-depots.json`;
 * with the heat and hotspot answers since A1, `map-depots-heat.json`).
 *
 * The reading taken for REQ-002 on this page (recorded in the batch report): each form has one main action, and the page's own main
 * action is "Draw boundary" (REQ-066), so it is the one green button in the page; the place search, the gazetteers' Add and Remove and
 * the map's zoom buttons are the page's secondary actions, grey.
 *
 * Which test fails if it is broken (rule 12):
 *  - a `govuk-` class written into one of the map's templates, or the template left in the tree's legacy folder     -> ML1
 *  - a button that is not GOV.UK's, a form with two main actions, or a green button besides "Draw boundary"          -> ML2
 *  - the check itself passing a form with two green buttons or a raw button                                         -> ML3 (planted)
 */
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { buttonProblems, mainActions } from "./support/buttons.js";

afterEach(closeAll);

const MAP = "/cases/map?case=k-depots&graph=now";
const at = (path: string): URL => new URL(`../../${path}`, import.meta.url);
const classesIn = (path: string): string[] => [...readFileSync(at(path), "utf8").matchAll(/\bgovuk-[a-z0-9_-]+/g)].map((m) => m[0]);

describe("the case map on the design-system pack (slice M5)", () => {
  it("ML1: the map's templates are in views/ and write no govuk- class of their own", () => {
    expect(existsSync(at("tree-govuk/case-map.njk"))).toBe(false);
    // `map-choose.njk` went with the choice of a saved view (C-0154, Q3).
    for (const template of ["views/case-map.njk"]) {
      expect(existsSync(at(template)), template).toBe(true);
      expect(classesIn(template), template).toEqual([]);
    }
  });

  it("ML2 (REQ-002): every button is GOV.UK's, one main action a form, and 'Draw boundary' is the page's one green button", async () => {
    const page = await openPage(MAP, { recording: "map-depots-heat" });
    expect(page.status).toBe(200);
    await checkPage(page);
    // The reader holds run_pipelines, so the gazetteers' Add and Remove forms are drawn too.
    expect(page.html).toContain('name="gazetteer"');
    expect(buttonProblems(page.html)).toEqual([]);
    expect(mainActions(page.html)).toEqual(["Draw boundary"]);
  }, 30_000);

  it("ML3: the check finds a form with two main actions, and a button that is not GOV.UK's", () => {
    const planted = `<main><form><button class="govuk-button">Save</button><button class="govuk-button">Send</button></form><button class="btn">Zoom in</button></main>`;
    expect(buttonProblems(planted)).toEqual(['"Zoom in" is not a GOV.UK button', "a form with 2 main actions: Save, Send"]);
    expect(mainActions(planted)).toEqual(["Save", "Send"]);
  });
});
