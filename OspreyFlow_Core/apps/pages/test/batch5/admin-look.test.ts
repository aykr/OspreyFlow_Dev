/**
 * Admin, every section, on the design-system pack (0.7.5 batch 5, slices A1 to A14): its templates in `views/admin/`, written against the
 * pack's named components with no design system's class of their own, and the workbook's rows for "Admin (all sections)" read from
 * each page as served:
 *
 *  - REQ-002: GOV.UK buttons; one green main action a form, grey for the rest (red where the action destroys);
 *  - REQ-003: no button drawn disabled (GOV.UK's disabled colours fail 4.5:1; contrast of the rest is the kit's `contrast.ts`, AL4);
 *  - REQ-012: no control without visible words;
 *  - REQ-074: GOV.UK checkboxes;
 *  - REQ-072 (rule sets P1 to P5 on the screens the review did not cover): the kit's every-page check, `checkPage`.
 *
 * Every page is opened through the kit against the section's recording (`test/recorded/admin-<section>.json`, captured from the
 * section's own fixture by `record-admin.test.ts`): the section's page and every page one or two links into it.
 *
 * Which test fails if it is broken (rule 12):
 *  - an Admin template left in the tree's legacy folder, or a `govuk-` class written into one in `views/admin/`        -> AL1
 *  - a page breaking an every-page rule, or a raw button, a grey-only form, two green buttons in one form, a non-GOV.UK
 *    checkbox, a control with no words, a disabled button or markup drawn as words, on any section's page or
 *    sub-page                                                                                                         -> AL2 (one case a section)
 *  - the index breaking the same                                                                                      -> AL3
 *  - text on a section's page failing WCAG 2.2 AA contrast with the stylesheet the build writes                        -> AL4
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { builtStylesheet, contrastProblems, saidOf } from "../kit/contrast.js";
import { buttonProblems, checkboxProblems, escapedMarkup, labelProblems } from "./support/controls.js";

afterEach(closeAll);

const at = (path: string): URL => new URL(`../../${path}`, import.meta.url);
const classesIn = (path: string): string[] => [...readFileSync(at(path), "utf8").matchAll(/\bgovuk-[a-z0-9_-]+/g)].map((m) => m[0]);

export const SECTIONS = ["people", "roles", "datasets", "connections", "operations", "system", "models", "maps", "grading-scheme", "audit", "demo-packs", "dashboards", "themes"] as const;

/** The pages a section's recording was captured from: its "Pages opened". */
export function pagesOf(section: string): string[] {
  const about = recording(`admin-${section}`).about ?? "";
  return (about.split("Pages opened: ")[1] ?? "").split(" ").filter((p) => p.startsWith("/admin"));
}

async function problemsOn(path: string, rec: string): Promise<string[]> {
  const page = await openPage(path, { recording: rec });
  const found: string[] = [];
  if (page.status >= 400) found.push(`answered ${page.status}`);
  try {
    await checkPage(page);
  } catch (error) {
    found.push((error as Error).message);
  }
  found.push(...buttonProblems(page.html), ...checkboxProblems(page.html), ...labelProblems(page.html), ...escapedMarkup(page.html));
  return found.map((p) => `${path}: ${p}`);
}

describe("Admin on the design-system pack", () => {
  it("AL1: every Admin template is in views/admin/ and writes no govuk- class of its own", () => {
    expect(existsSync(at("tree-govuk/admin")) ? readdirSync(at("tree-govuk/admin")) : []).toEqual([]);
    const moved = readdirSync(at("views/admin")).filter((f) => f.endsWith(".njk"));
    expect(moved.length).toBeGreaterThanOrEqual(19);
    for (const template of moved) expect(classesIn(`views/admin/${template}`), template).toEqual([]);
  });

  for (const section of SECTIONS) {
    it(`AL2 ${section}: REQ-002, REQ-003, REQ-012, REQ-074 and the every-page rules on each of its pages`, async () => {
      const pages = pagesOf(section);
      expect(pages.length).toBeGreaterThan(0);
      const found: string[] = [];
      for (const path of pages) found.push(...(await problemsOn(path, `admin-${section}`)));
      expect(found).toEqual([]);
    }, 120_000);
  }

  it("AL3: the index keeps the same rules", async () => {
    expect(await problemsOn("/admin", "admin-index")).toEqual([]);
  });
});

describe("Admin's text contrast, with the stylesheet the build writes", () => {
  let css = "";
  beforeAll(async () => {
    css = await builtStylesheet();
  }, 120_000);

  it("AL4 (REQ-003): each section's own page", async () => {
    const found: string[] = [];
    for (const section of SECTIONS) {
      const page = await openPage(`/admin?section=${section}`, { recording: `admin-${section}` });
      found.push(...saidOf(await contrastProblems(page.html, css)).map((p) => `${section}: ${p}`));
    }
    expect(found).toEqual([]);
  }, 300_000);
});
