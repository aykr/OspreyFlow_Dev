/**
 * Batch 4 (0.7.5): watches and hotlists' UX rows (UX_REQUIREMENTS_0.7.5.md section 2, "Watches and hotlists"), through the kit:
 *  - REQ-002 GOV.UK buttons, one main action per form; REQ-003 the pack's buttons, none disabled.
 *  - REQ-005 GOV.UK form elements: labels, hints, every group with its visible legend, no fieldset in a fieldset.
 *  - REQ-006 a short list of choices is radios (`checkPage`); REQ-007 a number is typed in a text field the service checks, never a
 *    field with arrows.
 *  - REQ-026 after a number is added to a hotlist, the new row is pointed out.
 *  - REQ-057 "watch" is explained where it is first met.
 * And REQ-058 (no tool name such as "MSISDN"), every state through `checkPage`, each form with scripts off.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const REC = "b4-watches";
const PAGE = "/watches?case=case-b4";
const KEEP = { identifier: "07700 900123", "review-day": "1", "review-month": "3", "review-year": "2027" };

function within(html: string, run: (doc: Document) => unknown): unknown {
  const dom = new JSDOM(html);
  try {
    return run(dom.window.document);
  } finally {
    dom.window.close();
  }
}

describe("batch 4: watches and hotlists' UX rows", () => {
  it("B4W1 (REQ-057): 'watch' is explained in the first words after the page's heading", async () => {
    const page = await openPage(PAGE, { recording: REC });
    expect(page.status).toBe(200);
    const lede = within(page.html, (doc) => (doc.querySelector("main h1 ~ p")?.textContent ?? "").replace(/\s+/g, " ").trim()) as string;
    expect(lede).toMatch(/^A watch runs one of your saved patterns/);
    expect(lede).toMatch(/raises an alert/);
  });

  it("B4W2 (REQ-002, REQ-003): every form has one button; the page's two main forms' are green, a row's own change is grey; none is disabled", async () => {
    const page = await openPage(PAGE, { recording: REC });
    const forms = within(page.html, (doc) =>
      Array.from(doc.querySelectorAll("main form")).map((f) => Array.from(f.querySelectorAll("button")).map((b) => [(b.textContent ?? "").replace(/\s+/g, " ").trim(), b.classList.contains("govuk-button"), b.classList.contains("govuk-button--secondary")])),
    ) as [string, boolean, boolean][][];
    expect(forms.every((buttons) => buttons.length === 1)).toBe(true);
    const byWords = Object.fromEntries(forms.map((buttons) => [buttons[0]?.[0] ?? "", buttons[0]]));
    expect(byWords["Watch it"]).toEqual(["Watch it", true, false]);
    expect(byWords["Keep the hotlist"]).toEqual(["Keep the hotlist", true, false]);
    for (const [words, govuk, grey] of forms.flat()) if (!["Watch it", "Keep the hotlist"].includes(words)) expect([words, govuk, grey]).toEqual([words, true, true]);
    expect(page.html).not.toMatch(/<button[^>]*\sdisabled/);
  });

  it("B4W3 (REQ-005, REQ-006, REQ-007, REQ-058): GOV.UK form elements, no field with arrows, no tool name, and every every-page rule", async () => {
    const page = await openPage(PAGE, { recording: REC });
    expect(page.html).not.toMatch(/type="number"/);
    expect(page.text).not.toMatch(/MSISDN/i);
    const shape = within(page.html, (doc) => ({
      nested: doc.querySelectorAll("main fieldset fieldset").length,
      unlabelled: Array.from(doc.querySelectorAll("main fieldset")).filter((f) => !f.querySelector(":scope > legend")).length,
      identifier: (doc.querySelector("label[for='identifier']")?.textContent ?? "").trim(),
      reviewLegend: (doc.querySelector("main fieldset:has(#review-day) > legend")?.textContent ?? "").trim(),
    }));
    expect(shape).toEqual({ nested: 0, unlabelled: 0, identifier: "Phone number, email address or account number", reviewLegend: "Review date" });
    await checkPage(page);
  });

  it("B4W4 (REQ-026): a number added to a hotlist is said, and its new row is pointed out", async () => {
    const page = await openPage(PAGE, { recording: REC });
    const added = await submit(page, { button: "Keep the hotlist" }, KEEP);
    expect(added.status).toBe(200);
    expect(added.url).toBe(`${PAGE}&done=hotlist&added=hl-b4-1`);
    expect(announced(added.html)).toContain("07700 900123 is on your hotlists.");
    const row = within(added.html, (doc) => {
      const tr = doc.getElementById("hotlist-hl-b4-1");
      return tr ? (tr.textContent ?? "").replace(/\s+/g, " ").trim() : "";
    }) as string;
    expect(row).toMatch(/^07700 900123 Just added/);
    expect(added.html).toMatch(/<a [^>]*href="#hotlist-hl-b4-1"/);
    await checkPage(added);
  });

  it("B4W5 (REQ-007, REQ-008): a review day that is not a number is said in the summary and at the date, and nothing is kept", async () => {
    const page = await openPage(PAGE, { recording: REC });
    const wrong = await submit(page, { button: "Keep the hotlist" }, { ...KEEP, "review-day": "first" });
    expect(wrong.status).toBe(400);
    expect(wrong.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    expect(wrong.html).toMatch(/<a href="#review-day">Enter a real review date<\/a>/);
    expect(wrong.html).toMatch(/id="review-error"/);
    await checkPage(wrong);
  });

  it("B4W6: with scripts off a saved pattern is watched, and the page says so as it arrives", async () => {
    const page = await openPage(PAGE, { recording: REC });
    const watched = await submit(page, { button: "Watch it" }, { pattern: "pat-b4-2" });
    expect([watched.status, watched.url]).toEqual([200, `${PAGE}&done=watched`]);
    expect(announced(watched.html)).toContain("Watched.");
    await checkPage(watched);
  });
});
