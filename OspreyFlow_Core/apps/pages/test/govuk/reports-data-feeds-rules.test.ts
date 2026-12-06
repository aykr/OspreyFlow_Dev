/**
 * Data feeds against the UX rows (0.7.5 batch 4, slice R1; REQ-072 read as batch 3 read it: every rule the review raised, with the
 * every-page rows). Through the kit: the page opened against `test/recorded/reports-data-feeds.json`, every state through `checkPage`
 * and `checkForms`, its links followed with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (REQ-002, 005, 006, 008, 010, 050, 058), or the template not on the pack -> RDF1
 *  - a refusal for want of `read_data_feeds` said as not found, or the right not named (REQ-044)                                 -> RDF2
 *  - a case not there, or a refusal for the case's level, said as anything but not found (rule 3)                                -> RDF3
 *  - no feeds said with no next step and its link (REQ-040)                                                                       -> RDF4
 *  - the Reports places missing, or a place or the way back that does not work with scripts off                                  -> RDF5
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-data-feeds";
const at = (c: string): string => `/reports/data-feeds?case=${c}`;

afterEach(closeAll);

describe("Data feeds against the UX rows (batch 4, R1)", () => {
  it("RDF1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    for (const c of ["case-wing", "case-quiet", "case-locked"]) {
      const page = await openPage(at(c), { recording: REC });
      await checkPage(page);
      checkForms(page);
    }
    expect(existsSync(join(PAGES_DIR, "views", "data-feeds.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "data-feeds.njk"))).toBe(false);
    // Batch 9: the Reports places are Rules and alerts' tree, drawn by the pack's side navigation; batch 4's flat list is gone.
    expect(existsSync(join(PAGES_DIR, "views", "reports-nav.njk"))).toBe(false);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "reports-nav.njk"))).toBe(false);
    expect(existsSync(join(PAGES_DIR, "ui-contract", "sideNav.json"))).toBe(true);
  }, 30_000);

  it("RDF2: a reader without the right to read data feeds is told the right by name and to ask an administrator, never not found", async () => {
    const page = await openPage(at("case-locked"), { recording: REC });
    expect(page.status).toBe(403);
    expect(rightRefusal(page.html, "Read data feeds")).toBe(true);
    expect(page.text).not.toContain("not one you can open");
    expect(page.text).not.toContain("case-locked");
  });

  it("RDF3: a case that is not there, and a refusal that is not for a right, stay the one not-found page", async () => {
    for (const c of ["case-gone", "case-plain"]) {
      const page = await openPage(at(c), { recording: REC });
      expect(page.status, c).toBe(404);
      expect(isNotFound(page.html), c).toBe(true);
    }
  });

  it("RDF4: no feeds says what to do next: linked to Load data for a person whose rights open it, else who does it (R109)", async () => {
    const base = recording(REC);
    const rights = (base.answers.find((a) => a.request === "GET /v1/me/rights")?.body as { rights: string[] }).rights;
    const engineer = { answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights: [...rights, "edit_pipelines"] } }, ...base.answers.filter((a) => a.request !== "GET /v1/me/rights")] };
    const page = await openPage(at("case-quiet"), { recording: engineer });
    expect(page.status).toBe(200);
    expect(emptyNext(page.html, "No pipeline loads into this case's data yet.")).toBe("/studio"); // Load data carries no case (R102, FC14)
    const analyst = await openPage(at("case-quiet"), { recording: REC });
    expect(emptyNext(analyst.html, "No pipeline loads into this case's data yet.")).toBeNull();
    expect(analyst.text).toContain("A data engineer loads data for this case in Load data.");
  });

  it("RDF5: the Reports places are drawn, Data feeds the place the person is on, and Figures and the way back work with scripts off", async () => {
    const page = await openPage(at("case-wing"), { recording: REC });
    expect(reportsPlaces(page.html)).toEqual([
      { text: "Figures", href: "/reports?case=case-wing" },
      { text: "Trends", href: "/reports/trends?case=case-wing" },
      { text: "Packs", href: "/packs?case=case-wing" },
      { text: "Published", href: "/reports/published?case=case-wing" },
      { text: "Data feeds", href: null },
      // Merged with the dashboards builder: Dashboards, the place for holders of read_reports, last.
      { text: "Dashboards", href: "/reports/dashboards?case=case-wing" },
    ]);
    const figures = await follow(page, "Figures");
    expect(figures.status).toBe(200);
    expect(figures.text).toContain("Alert monitoring");
    const home = await follow(page, "Back to Home");
    expect(home.url).toBe("/");
  });
});
