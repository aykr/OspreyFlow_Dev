/**
 * Figures, the alert monitoring board, against the UX rows (0.7.5 batch 4, slice R6; REQ-072 read as batch 3 read it: every rule the review
 * raised, with the every-page rows). Through the kit: the page opened against `test/recorded/reports-figures.json`, every state through
 * `checkPage` and `checkForms`, its links and its filter taken with scripts off.
 *
 * Which test fails if a row is broken:
 *  - a state that breaks an every-page or a review rule (a short select, the product's own button, a raw table), or the template not on
 *    the pack                                                                                                                  -> RFG1
 *  - a refusal for want of `read_reports`, or of `read_report_feed` for the CSV, not said with the right named (REQ-044; R25)      -> RFG2
 *  - a case not there said as anything but not found (rule 3)                                                                   -> RFG3
 *  - nothing raised said with no next step and its link (REQ-040)                                                               -> RFG4
 *  - the places missing, or a period, the filter or the queue's link that does not work with scripts off                        -> RFG5
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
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

  // REQ-044 on Figures, the owner's ruling R25 of 3 December 2026 (ADR-152 I15 amended): both routes ask their right in the decorator,
  // before the case (`services/api/app.py`, `require_right(Right.READ_REPORTS)` and `require_right(Right.READ_REPORT_FEED)`), so the
  // refusal is true of the person whatever the case and is said with the right named. A missing case stays the one 404 (RFG3).
  it("RFG2: a reader without the right to read reports, or to download the figures, is told the right by name and to ask an administrator (REQ-044, R25)", async () => {
    const page = await openPage(at("case-locked"), { recording: REC });
    expect(page.status).toBe(403);
    expect(rightRefusal(page.html, "Read reports")).toBe(true);
    expect(isNotFound(page.html)).toBe(false);
    await checkPage(page);
    const csv = await openPage(at("case-locked", "&weeks=12&format=csv"), { recording: REC });
    expect(csv.status).toBe(403);
    expect(rightRefusal(csv.html, "Read report feed")).toBe(true);
    expect(csv.html).not.toMatch(/right_required|case-locked/);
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
    // The queue's link is drawn for a reader who can open the queue (hold review S3): the same world, its reader holding the gate.
    const rec = recording(REC);
    const gate = { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights: ["read_alert_queue", "triage_alerts", "read_reports", "read_data_feeds", "read_report_feed"] } } : a)) };
    const holder = await openPage(at("case-wing"), { recording: gate });
    expect((await follow(holder, "See every alert in the queue")).url).toBe("/alert-queue?case=case-wing");
  });
});
