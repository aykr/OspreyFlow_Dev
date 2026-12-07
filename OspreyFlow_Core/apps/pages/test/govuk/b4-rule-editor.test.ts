/**
 * Batch 4 (0.7.5): the rules editor's UX rows (UX_REQUIREMENTS_0.7.5.md section 2, "Rules"), through the kit, as a rule author:
 *  - REQ-002: GOV.UK buttons, one main action per form.
 *  - REQ-003: button labels readable in every state: the pack's button (the foundation's contrast check, `test/kit/contrast.test.ts`);
 *    here, that no button is drawn by hand and none is disabled.
 *  - REQ-005: GOV.UK form elements and layout: labels, hints, grouped fields with a visible legend, no fieldset inside a fieldset.
 *  - REQ-027: after a rule is submitted, the screen says what was created and where to find it.
 * And every state through `checkPage`, and the whole walk with scripts off.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { OpenedPage, Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const REC = "b4-rule-editor";
const NEW = "/rules?case=case-b4&new=1";

function formsOf(html: string): { buttons: string[]; secondary: number; nestedFieldsets: number; legends: number; fieldsets: number }[] {
  const dom = new JSDOM(html);
  try {
    return Array.from(dom.window.document.querySelectorAll("main form")).map((form) => ({
      buttons: Array.from(form.querySelectorAll("button")).map((b) => b.className),
      secondary: form.querySelectorAll("button.govuk-button--secondary").length,
      nestedFieldsets: form.querySelectorAll("fieldset fieldset").length,
      legends: form.querySelectorAll("fieldset > legend").length,
      fieldsets: form.querySelectorAll("fieldset").length,
    }));
  } finally {
    dom.window.close();
  }
}

/** ADR-146 Amendment 8 (R109): a case with one dataset opens the frame on it; the recording's case has one. */
async function frame(): Promise<OpenedPage> {
  return openPage(NEW, { recording: REC });
}

/** The recording with the case reading a second dataset, so the dataset is chosen first, from the case's own. */
function twoDatasets(): Recording {
  const base = recording(REC);
  const request = "GET /v1/investigations/case-b4/rules/datasets";
  const offers = base.answers.find((a) => a.request === request)?.body as Record<string, unknown>[];
  return { answers: [{ request, status: 200, body: [...offers, { ...offers[0], id: "ds-b4-radio", name: "Harbour radio log" }] }, ...base.answers.filter((a) => a.request !== request)] };
}

describe("batch 4: the rules editor's UX rows", () => {
  it("B4E1: choosing the dataset (a case with two) is one GOV.UK form, one main button, and passes every every-page rule; scripts off it opens the frame", async () => {
    const choose = await openPage(NEW, { recording: twoDatasets() });
    expect(choose.status).toBe(200);
    const forms = formsOf(choose.html);
    expect(forms).toHaveLength(1);
    expect(forms[0]?.buttons).toHaveLength(1);
    expect(forms[0]?.buttons[0]).toMatch(/\bgovuk-button\b/);
    expect(forms[0]?.secondary).toBe(0);
    await checkPage(choose);
    const opened = await submit(choose, { button: "Continue" }, { dataset: "ds-b4" });
    expect([opened.status, opened.url]).toEqual([200, `${NEW}&dataset=ds-b4`]);
  });

  it("B4E2 (REQ-002, REQ-003, REQ-005): the frame is GOV.UK form elements: every group with its legend, no fieldset in a fieldset, one main button, none disabled", async () => {
    const page = await frame();
    const [form] = formsOf(page.html);
    expect(form?.nestedFieldsets).toBe(0);
    expect(form?.legends).toBe(form?.fieldsets);
    expect(form?.buttons).toHaveLength(1);
    expect(form?.secondary).toBe(0);
    expect(page.html).not.toMatch(/<button[^>]*\sdisabled/);
    expect(page.html).toMatch(/<input[^>]*id="name"[^>]*aria-describedby="name-hint"/);
    await checkPage(page);
  });

  it("B4E3 (REQ-027): a saved rule's page says what was made and where to find it, and says it to a screen reader", async () => {
    const page = await frame();
    const saved = await submit(page, { button: "Save as a draft" }, { name: "Night calls to the harbour", subject: "Phone", severity: "high" });
    expect(saved.status).toBe(200);
    expect(saved.url).toBe("/rules?case=case-b4&draft=rule-b4-1&done=saved");
    const said = announced(saved.html);
    expect(said).toContain("“Night calls to the harbour” is saved as a draft.");
    // Batch 9: the place's list is All alert rules.
    expect(said).toContain("You will find it in All alert rules");
    expect(saved.html).toMatch(/You will find it in <a [^>]*href="\/rules\?case=case-b4"[^>]*>All alert rules<\/a>/);
    await checkPage(saved);
  });

  it("B4E4 (REQ-008): a frame sent without a name says so in the error summary and at the field", async () => {
    const page = await frame();
    const wrong = await submit(page, { button: "Save as a draft" }, { name: "", subject: "Phone" });
    expect(wrong.status).toBe(400);
    expect(wrong.html).toMatch(/<a href="#name">Enter the rule&#39;s name<\/a>/);
    expect(wrong.html).toMatch(/id="name-error"/);
    await checkPage(wrong);
  });
});
