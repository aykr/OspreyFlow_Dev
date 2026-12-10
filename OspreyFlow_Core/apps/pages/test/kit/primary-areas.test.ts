/**
 * R223 (P6): one primary (green) button in each working area, over the pages the capture of 10 December found with more than one that
 * the first pass left (Connection strength's recording is a golden world, held in `primary-buttons.spec.ts`'s sibling below). The check is
 * `primaryAreas.ts`'s, counting the page's main region or each `data-working-area` block. Which test fails if it is broken: a second
 * primary button drawn in a page's area                                                              -> PA1 (each page below)
 * the check itself blind to a second primary (rule 15)                                               -> PA0
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { builtStylesheet } from "./contrast.js";
import { crowdedAreas } from "./primaryAreas.js";
import { closeAll, openPage } from "./page.js";

afterEach(closeAll);

let css = "";
beforeAll(async () => {
  css = await builtStylesheet();
}, 120_000);

/** `[name, path, recording]` for each page this file holds to the rule. */
export const PAGES: readonly (readonly [string, string, string])[] = [
  ["Admin: audit", "/admin?section=audit", "admin-audit"],
  ["Admin: connections", "/admin?section=connections", "admin-connections"],
  ["Admin: dashboards", "/admin?section=dashboards", "admin-dashboards"],
  ["Admin: datasets", "/admin?section=datasets", "admin-datasets"],
  ["Admin: demo packs", "/admin?section=demo-packs", "admin-demo-packs"],
  ["Admin: grading scheme", "/admin?section=grading-scheme", "admin-grading-scheme"],
  ["Admin: maps", "/admin?section=maps", "admin-maps"],
  ["Admin: models", "/admin?section=models", "admin-models"],
  ["Admin: operations", "/admin?section=operations", "admin-operations"],
  ["Admin: people", "/admin?section=people", "admin-people"],
  ["Admin: roles", "/admin?section=roles", "admin-roles"],
  ["Admin: system", "/admin?section=system", "admin-system"],
  ["Admin: themes", "/admin?section=themes", "admin-themes"],
  ["Admin: a person", "/admin?section=people&person=p-alex", "admin-people"],
  ["Sites", "/cases/sites?case=c-harbour", "sites-list"],
  ["Trends", "/reports/trends?case=case-estuary", "reports-trends"],
  ["Whiteboards", "/cases/boards?case=c-quay", "batch8-boards"],
  ["A new rule", "/rules?case=case-b9&new=1&dataset=ds-b9", "b9-rule-new"],
  ["A rule's draft", "/rules?case=case-b4&draft=rule-b4-1", "b4-rule-editor"],
  ["A dossier's item", "/cases/dossier?case=c-quay&node=n-crane", "dossier-item"],
];

describe("PA0: the check sees a second primary (rule 15)", () => {
  it("PA0: two primary buttons in main are one crowded area; a secondary beside a primary is not", async () => {
    const page = (inner: string): string => `<!doctype html><html><head><title>t</title></head><body><main>${inner}</main></body></html>`;
    const two = page('<button class="govuk-button">Save</button><button class="govuk-button">Send</button>');
    expect(await crowdedAreas(two, css)).toEqual(["Save | Send"]);
    const one = page('<button class="govuk-button">Save</button><button class="govuk-button govuk-button--secondary">Send</button><button class="govuk-button govuk-button--warning">Delete</button>');
    expect(await crowdedAreas(one, css)).toEqual([]);
    const apart = page('<div data-working-area><button class="govuk-button">Save</button></div><div data-working-area><button class="govuk-button">Send</button></div>');
    expect(await crowdedAreas(apart, css)).toEqual([]);
  }, 60_000);
});

describe("PA1: one primary button in each working area of the pages the first pass left", () => {
  it.each(PAGES)("%s", async (_name, path, rec) => {
    const page = await openPage(path, { recording: rec });
    expect(page.status, path).toBe(200);
    expect(await crowdedAreas(page.html, css)).toEqual([]);
  }, 60_000);
});

describe("PA2: Connection strength (its world is a golden Conduit, so its template is read as it is written)", () => {
  // Rendered, the page holds the override form, one approve form for each waiting version, and the wizard's single form: each form that
  // draws a primary and shares the page with another is its own working area (`data-working-area`), so no area holds two.
  const template = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tree-govuk", "connection-strength.njk"), "utf8");
  const postForms = template.split("<form").slice(1).map((f) => f.slice(0, f.indexOf("</form>")));
  it("PA2: each post form that draws a primary button on the page's list view is a working area of its own", () => {
    const withPrimary = postForms.filter((f) => /method="post"/.test(f) && /class="govuk-button"/.test(f) && /name="action" value="(approve)"|choosable/.test(f));
    expect(withPrimary.length).toBeGreaterThan(1);
    for (const form of withPrimary) expect(form.slice(0, 40), form.slice(0, 80)).toContain("data-working-area");
  });
});

describe("PA3: the pages whose forms are tasks of their own (Dossiers, the case brief, the sites' map choice)", () => {
  // A page of several independent forms (Mark supported and Publish; the brief's priority, add, change and attach; the map to use apart
  // from Add a site) reads as one area per form: each form that draws a primary is a `data-working-area`.
  const here = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "views");
  it.each([["dossiers.njk", 2], ["case-brief.njk", 4]] as const)("PA3: %s marks each of its primary forms as an area of its own", (name, least) => {
    const forms = readFileSync(join(here, name), "utf8").split("<form").slice(1).map((f) => f.slice(0, f.indexOf("</form>")));
    const own = forms.filter((f) => /method="post"/.test(f) && f.includes("button({") && !/kind: "(secondary|warning)"/.test(f));
    expect(own.length).toBeGreaterThanOrEqual(least);
    for (const form of own) expect(form.slice(0, 40), form.slice(0, 90)).toContain("data-working-area");
  });
});

describe("PA3b: the sites page's map choice is an area apart from Add a site", () => {
  it("PA3b: the form that uses a map is a working area of its own", () => {
    const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "views", "maps-sites.njk"), "utf8");
    const at = text.indexOf("mw.use");
    expect(text.slice(text.lastIndexOf("<form", at), text.lastIndexOf("<form", at) + 40)).toContain("data-working-area");
  });
});
