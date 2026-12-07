/**
 * Trends against the UX rows (0.7.5 batch 4, slice R5; REQ-072 read as batch 3 read it: every rule the review raised, with the every-page
 * rows). Through the kit: the page opened against `test/recorded/reports-trends.json`, every state through `checkPage` and `checkForms`, its
 * forms and links taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (a short select, the pack's buttons and fields, a legend for each group, no internal
 *    name), or the template not on the pack                                                                                     -> RTR1
 *  - a refusal for want of `run_analysis` said as not found, or the right not named (REQ-044)                                      -> RTR2
 *  - a case not there said as anything but not found (rule 3)                                                                     -> RTR3
 *  - no saved trend, or no dossier to cite a trend in (FC7), said with no next step and its link (REQ-040)                                   -> RTR4
 *  - a problem of the builder not in a summary linked to its field, or the field without its own message (REQ-008); the period not
 *    checked as a number in a text field (REQ-007)                                                                                   -> RTR5
 *  - the places missing, or a link or a form that does not work with scripts off                                                   -> RTR6
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms, checkPageWithGroups } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-trends";
const list = (c = "case-estuary"): string => `/reports/trends?case=${c}`;
const trend = (t: string, more = "", c = "case-estuary"): string => `/reports/trends?case=${c}&trend=${t}${more}`;
const build = (c = "case-estuary"): string => `/reports/trends?case=${c}&new=1`;
const stepTwo = `${build()}&next=1&title=Meetings+by+week&source=events&types=MET`;

afterEach(closeAll);

async function keeps(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  await checkPageWithGroups(page);
  checkForms(page);
}

/** Each link of the error summary, and whether the field it goes to (or its group's fieldset) says its own message. */
function summaryLinks(html: string): { href: string; fieldSays: boolean }[] {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const says = (el: Element | null | undefined): boolean =>
      (el?.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => doc.getElementById(id)).some((m) => m !== null && /-error$/.test(m.id) && (m.textContent ?? "").trim() !== "");
    return Array.from(doc.querySelectorAll("main .govuk-error-summary a[href^='#']")).map((a) => {
      const href = a.getAttribute("href") ?? "";
      const field = doc.getElementById(href.slice(1));
      return { href, fieldSays: says(field) || says(field?.closest("fieldset")) };
    });
  } finally {
    dom.window.close();
  }
}

describe("Trends against the UX rows (batch 4, R5)", () => {
  it("RTR1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    const paths = [list(), list("case-quiet"), list("case-locked"), trend("trend-ferry"), trend("trend-ferry", "", "case-bare"), trend("trend-ferry", "&delete=1"), trend("trend-busy"), build(), stepTwo];
    for (const path of paths) await keeps(await openPage(path, { recording: REC }));
    const second = await openPage(stepTwo, { recording: REC });
    const previewed = await submit(second, { button: "Preview" }, {});
    expect(previewed.status).toBe(200);
    await keeps(previewed);
    expect(existsSync(join(PAGES_DIR, "views", "trends.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "trends.njk"))).toBe(false);
  }, 60_000);

  it("RTR2: a reader without the right to run analyses is told the right by name and to ask an administrator", async () => {
    for (const path of [list("case-locked"), trend("trend-ferry", "", "case-locked"), build("case-locked")]) {
      const page = await openPage(path, { recording: REC });
      expect(page.status, path).toBe(403);
      expect(rightRefusal(page.html, "Run analysis"), path).toBe(true);
    }
  });

  it("RTR3: a case that is not there stays the one not-found page", async () => {
    const page = await openPage(list("case-gone"), { recording: REC });
    expect(page.status).toBe(404);
    expect(isNotFound(page.html)).toBe(true);
  });

  it("RTR4: no saved trend links to build one, and no dossier to cite a trend in links to the Dossiers", async () => {
    expect(emptyNext((await openPage(list("case-quiet"), { recording: REC })).html, "No trends are saved in this case yet.")).toBe("/reports/trends?case=case-quiet&new=1");
    expect(emptyNext((await openPage(trend("trend-ferry", "", "case-bare"), { recording: REC })).html, "Start a dossier in this case's Dossiers")).toBe("/cases/dossiers?case=case-bare");
  });

  it("RTR5: the builder's problems are in a summary, each linked to its field, and said at the field; the period is a text field checked as a number", async () => {
    const first = await submit(await openPage(build(), { recording: REC }), { button: "Next" }, { title: "" });
    expect(first.status).toBe(400);
    expect(summaryLinks(first.html)).toEqual([{ href: "#trend-title", fieldSays: true }, { href: "#types", fieldSays: true }]);
    await keeps(first);
    const second = await openPage(stepTwo, { recording: REC });
    expect(second.html).toMatch(/<input\b[^>]*id="trend-weeks"[^>]*type="text"[^>]*inputmode="numeric"/);
    const wrong = await submit(second, { button: "Preview" }, { weeks: "twelve" });
    expect(wrong.status).toBe(400);
    expect(summaryLinks(wrong.html)).toEqual([{ href: "#trend-weeks", fieldSays: true }]);
    await keeps(wrong);
  }, 30_000);

  it("RTR6: the places are drawn, and a trend, its delete question and the builder's steps work with scripts off", async () => {
    const page = await openPage(list(), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Reports", "/reports/canvas?case=case-estuary"],
      ["Figures", "/reports?case=case-estuary"],
      ["Trends", null],
      ["Published", "/reports/published?case=case-estuary"],
      ["Data feeds", "/reports/data-feeds?case=case-estuary"],
      ["Dashboards", "/reports/dashboards?case=case-estuary"], // merged with the dashboards builder: its place, last
    ]);
    const opened = await follow(page, "Ferry crossings");
    expect(opened.status).toBe(200);
    const asked = await follow(opened, "Delete Ferry crossings");
    expect(asked.text).toContain("Yes, delete it");
    const builder = await follow(page, "New trend");
    const next = await submit(builder, { button: "Next" }, { title: "Meetings by week", types: "MET" });
    expect(next.status).toBe(200);
    expect(next.text).toContain("How to count it");
  });
});
