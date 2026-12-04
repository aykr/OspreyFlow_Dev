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
// Batch 9 (R52): the watched patterns are Alert rules over several items, the page's `part=several`.
const SEVERAL = `${PAGE}&part=several`;
const KEEP = { identifier: "07700 900123", "review-day": "1", "review-month": "3", "review-year": "2027" };

function within(html: string, run: (doc: Document) => unknown): unknown {
  const dom = new JSDOM(html);
  try {
    return run(dom.window.document);
  } finally {
    dom.window.close();
  }
}

describe("batch 4: watches and hotlists' UX rows", { timeout: 60_000 }, () => {
  it("B4W1 (REQ-057): each part says what it is in the first words after its heading (batch 9: a hotlist, and a rule over several items)", async () => {
    const page = await openPage(PAGE, { recording: REC });
    expect(page.status).toBe(200);
    const lede = within(page.html, (doc) => (doc.querySelector("main h1 ~ p")?.textContent ?? "").replace(/\s+/g, " ").trim()) as string;
    expect(lede).toMatch(/^A hotlist raises an alert when a value you are watching appears/);
    const several = await openPage(SEVERAL, { recording: REC });
    const severalLede = within(several.html, (doc) => (doc.querySelector("main h1 ~ p")?.textContent ?? "").replace(/\s+/g, " ").trim()) as string;
    expect(severalLede).toMatch(/^A rule over several items is drawn as a pattern/);
  });

  it("B4W2 (REQ-002, REQ-003): one main action per form, green; the hotlist form's check and a row's own change grey; none is disabled", async () => {
    const formsOf = (html: string): [string, boolean, boolean][][] =>
      within(html, (doc) =>
        Array.from(doc.querySelectorAll("main form")).map((f) => Array.from(f.querySelectorAll("button")).map((b) => [(b.textContent ?? "").replace(/\s+/g, " ").trim(), b.classList.contains("govuk-button"), b.classList.contains("govuk-button--secondary")])),
      ) as [string, boolean, boolean][][];
    // Batch 9 (R53): the hotlist form has two buttons: Check what it matches (grey, saves nothing) and Add to the hotlist (green).
    const hotlists = formsOf((await openPage(PAGE, { recording: REC })).html);
    expect(hotlists[0]).toEqual([["Check what it matches", true, true], ["Add to the hotlist", true, false]]);
    for (const buttons of hotlists.slice(1)) expect(buttons.map(([, govuk, grey]) => [buttons.length, govuk, grey])).toEqual([[1, true, true]]);
    const several = await openPage(SEVERAL, { recording: REC });
    const forms = formsOf(several.html);
    expect(forms.every((buttons) => buttons.length === 1)).toBe(true);
    const byWords = Object.fromEntries(forms.map((buttons) => [buttons[0]?.[0] ?? "", buttons[0]]));
    expect(byWords["Save as a rule"]).toEqual(["Save as a rule", true, false]);
    for (const [words, govuk, grey] of forms.flat()) if (words !== "Save as a rule") expect([words, govuk, grey]).toEqual([words, true, true]);
    for (const html of [several.html, (await openPage(PAGE, { recording: REC })).html]) expect(html).not.toMatch(/<button[^>]*\sdisabled/);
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
    expect(shape).toEqual({ nested: 0, unlabelled: 0, identifier: "Value", reviewLegend: "Review date" });
    await checkPage(page);
  });

  it("B4W4 (REQ-026): a number added to a hotlist is said, and its new row is pointed out", async () => {
    const page = await openPage(PAGE, { recording: REC });
    const added = await submit(page, { button: "Add to the hotlist" }, KEEP);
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
    const wrong = await submit(page, { button: "Add to the hotlist" }, { ...KEEP, "review-day": "first" });
    expect(wrong.status).toBe(400);
    expect(wrong.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    expect(wrong.html).toMatch(/<a href="#review-day">Enter a real review date<\/a>/);
    expect(wrong.html).toMatch(/id="review-error"/);
    await checkPage(wrong);
  });

  it("B4W6: with scripts off a saved pattern is saved as a rule over several items, and the page says so as it arrives", async () => {
    const page = await openPage(SEVERAL, { recording: REC });
    const watched = await submit(page, { button: "Save as a rule" }, { pattern: "pat-b4-2" });
    expect([watched.status, watched.url]).toEqual([200, `${SEVERAL}&done=watched`]);
    expect(announced(watched.html)).toContain("Saved as a rule.");
    await checkPage(watched);
  });
});
