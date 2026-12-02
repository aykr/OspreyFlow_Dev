/**
 * Figures, the alert monitoring board, against the UX rows (0.7.5 batch 4, slice R6; REQ-072 read as batch 3 read it: every rule the review
 * raised, with the every-page rows). Through the kit: the page opened against `test/recorded/reports-figures.json`, every state through
 * `checkPage` and `checkForms`, its links and its filter taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (a short select, the product's own button, a raw table), or the template not on
 *    the pack                                                                                                                  -> RFG1
 *  - a refusal for want of `read_reports`, or of `read_report_feed` for the CSV, answered as anything but the one 404 (ADR-152 I15)  -> RFG2
 *  - a case not there said as anything but not found (rule 3)                                                                   -> RFG3
 *  - nothing raised said with no next step and its link (REQ-040)                                                               -> RFG4
 *  - the places missing, or a period, the filter or the queue's link that does not work with scripts off                        -> RFG5
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";
import { emptyNext, isNotFound, reportsPlaces, rightRefusal } from "../support/reportsRules.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REC = "reports-figures";
const at = (c: string, more = ""): string => `/reports?case=${c}${more}`;

afterEach(closeAll);

async function keeps(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  await checkPage(page);
  checkForms(page);
}

describe("Figures against the UX rows (batch 4, R6)", () => {
  it("RFG1: every state keeps the every-page and review rules, on the pack's components in views/", async () => {
    for (const path of [at("case-wing"), at("case-wing", "&from=alert-1"), at("case-quiet"), at("case-busy")]) {
      await keeps(await openPage(path, { recording: REC }));
    }
    expect(existsSync(join(PAGES_DIR, "views", "alert-monitoring.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "alert-monitoring.njk"))).toBe(false);
  }, 30_000);

  // REQ-044 is not applied here: ADR-152 invariant I15 (the owner's ruling of 24 November 2026, item 7, corrected 25 November) holds that a
  // reader without read_reports gets the page a missing report gets, a 404, and names its test
  // (`alert-monitoring.test.ts`, test_the_dashboard_page_answers_a_reader_without_read_reports_as_a_missing_report). An accepted decision
  // is not worked round (CLAUDE.md): the conflict is reported for the owner, and this case holds the page to I15 meanwhile, the download's
  // refusal with it (AM16), so the page has one answer for every refusal.
  it("RFG2: a reader without the right to read reports, or to download the figures, gets the one not-found page (ADR-152 I15), naming no right", async () => {
    const page = await openPage(at("case-locked"), { recording: REC });
    expect(page.status).toBe(404);
    expect(isNotFound(page.html)).toBe(true);
    expect(rightRefusal(page.html, "Read reports")).toBe(false);
    const csv = await openPage(at("case-locked", "&weeks=12&format=csv"), { recording: REC });
    expect(csv.status).toBe(404);
    expect(isNotFound(csv.html)).toBe(true);
  });

  it("RFG3: a case that is not there stays the one not-found page", async () => {
    const page = await openPage(at("case-gone"), { recording: REC });
    expect(page.status).toBe(404);
    expect(isNotFound(page.html)).toBe(true);
  });

  it("RFG4: nothing raised in the period says what to do next, linked: see what raises alerts in the case", async () => {
    const page = await openPage(at("case-quiet"), { recording: REC });
    expect(emptyNext(page.html, "No alerts were raised in this period.")).toBe("/rules?case=case-quiet");
  });

  it("RFG5: the places are drawn, and a period, the filter and the queue's link work with scripts off", async () => {
    const page = await openPage(at("case-wing"), { recording: REC });
    expect(reportsPlaces(page.html).map((p) => [p.text, p.href])).toEqual([
      ["Figures", null],
      ["Trends", "/reports/trends?case=case-wing"],
      ["Packs", "/packs?case=case-wing"],
      ["Published", "/reports/published?case=case-wing"],
      ["Data feeds", "/reports/data-feeds?case=case-wing"],
      ["Dashboards", "/reports/dashboards?case=case-wing"], // merged with the dashboards builder: its place, last
    ]);
    const four = await follow(page, "Last 4 weeks");
    expect(four.status).toBe(200);
    expect(four.url).toContain("weeks=4");
    const shown = await submit(page, { button: "Show" }, {});
    expect(shown.status).toBe(200);
    expect(shown.url).toMatch(/^\/reports\?case=case-wing&weeks=12/);
    expect((await follow(page, "See every alert in the queue")).url).toBe("/alert-queue?case=case-wing");
  });
});
