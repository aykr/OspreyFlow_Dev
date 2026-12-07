/**
 * The site plans on the design-system pack (0.7.5 batch 6, slice S4): their templates in `views/`, written against the pack's named
 * components with no design system's class of their own, and REQ-002's buttons on every state that draws a form or a button: the
 * list, the add page, a plan with no points (the points' step), and a plan with its points (the map's turn buttons and the grid).
 * Run with the kit against recorded answers.
 *
 * REQ-002's reading on these pages: each form's own action is its one green button ("Add a site plan" on the list, "Upload and
 * continue", "Next point" or "Save the four points", "Draw the grid"); the map's turn and tilt buttons are grey.
 *
 * Which test fails if it is broken (rule 12):
 *  - a `govuk-` class written into one of the sites' templates, or the template left in the tree's legacy folder   -> SK1
 *  - a button that is not GOV.UK's, or a form with two main actions, on any of the four states                     -> SK2
 *  - any of these pages breaking an every-page rule (the kit's `checkPage`)                                         -> SK2
 */
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { buttonProblems, mainActions } from "./support/buttons.js";

afterEach(closeAll);

const at = (path: string): URL => new URL(`../../${path}`, import.meta.url);
const classesIn = (path: string): string[] => [...readFileSync(at(path), "utf8").matchAll(/\bgovuk-[a-z0-9_-]+/g)].map((m) => m[0]);

describe("the site plans on the design-system pack (slice S4)", () => {
  it("SK1: the sites' templates are in views/ and write no govuk- class of their own", () => {
    expect(existsSync(at("tree-govuk/site-plans.njk"))).toBe(false);
    for (const template of ["views/site-plans.njk", "views/maps-sites.njk"]) {
      expect(existsSync(at(template)), template).toBe(true);
      expect(classesIn(template), template).toEqual([]);
    }
  });

  it("SK2 (REQ-002): the list, the add page and a plan with and without its points: GOV.UK buttons, one main action a form", async () => {
    const states: [string, string, string[]][] = [
      // B2 FE8: Maps and sites' Sites tab, step 1 of Add a site, and a site not yet pinned (its one action, Pin it to the map).
      ["/cases/sites?case=c-harbour", "sites-list", ["Add a site"]],
      ["/cases/sites?case=c-harbour&add=1", "sites-add", ["Continue"]],
      ["/cases/sites?case=c-harbour&site=site-new", "sites-add", ["Pin it to the map"]],
      ["/cases/sites?case=c-harbour&site=site-new&pin=1", "sites-add", ["Check the fit"]],
      ["/cases/sites?case=c-harbour&site=site-north", "sites-plan-placed", ["Draw the grid"]],
    ];
    for (const [path, rec, main] of states) {
      const page = await openPage(path, { recording: rec });
      expect(page.status, path).toBe(200);
      await checkPage(page);
      expect(buttonProblems(page.html), path).toEqual([]);
      expect(mainActions(page.html), path).toEqual(main);
    }
  }, 60_000);
});
