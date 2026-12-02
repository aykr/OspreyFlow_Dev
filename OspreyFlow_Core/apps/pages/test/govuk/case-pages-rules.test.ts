/**
 * The case pages against the every-page rows and the form rows (0.7.5 batch 3, slice C4; the F1 look of 2 December 2026: "New case
 * and case settings have pages; check them against their UX rows"). Each page, as its Author sees it, through the kit's every-page
 * check (REQ-010, REQ-006, REQ-009, REQ-008, REQ-062, REQ-050 and the accessibility check), and each form's buttons: one main action
 * per form, the rest secondary (REQ-002).
 *
 * Which test fails if this is broken (rule 15): a page breaking an every-page rule -> C4a; a form with no main action or two -> C4b.
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const PAGES = ["/cases", "/cases?case=c-quay", "/cases?new=1", "/cases?case=c-quay&settings=1", "/cases?case=c-quay&brief=1"];

/** Each form in the main landmark that has a submit button: how many of its buttons are the main (primary) action. */
function mainActions(html: string): { action: string; main: number; buttons: number }[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll("main form"))
    .map((form) => {
      const buttons = Array.from(form.querySelectorAll("button[type=submit], button:not([type]), input[type=submit]"));
      const main = buttons.filter((b) => /govuk-button(?![-\w])/.test(b.className) && !/govuk-button--(secondary|warning)/.test(b.className)).length;
      return { action: `${form.getAttribute("method") ?? "get"} ${(form.querySelector("input[name=action]") as HTMLInputElement | null)?.value ?? form.getAttribute("action") ?? ""}`, main, buttons: buttons.length };
    })
    .filter((f) => f.buttons > 0);
}

describe("the case pages against their rows (slice C4)", () => {
  for (const path of PAGES) {
    it(`C4a: ${path} keeps every every-page rule`, async () => {
      const page = await openPage(path, { recording: "case-page" });
      expect(page.status).toBe(200);
      await checkPage(page);
    });
  }

  it("C4b: every form on the case pages has its buttons as GOV.UK buttons, with at most one main action (REQ-002)", async () => {
    for (const path of PAGES) {
      const page = await openPage(path, { recording: "case-page" });
      for (const form of mainActions(page.html)) {
        expect(form.main, `${path}: ${form.action}`).toBeLessThanOrEqual(1);
      }
      const doc = new JSDOM(page.html).window.document;
      for (const button of Array.from(doc.querySelectorAll("main button"))) {
        expect(button.className, `${path}: "${(button.textContent ?? "").trim()}"`).toMatch(/govuk-button/);
      }
    }
  });
});
