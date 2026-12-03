/**
 * REQ-002, read from a served page (0.7.5 batch 6): "Buttons are GOV.UK buttons: green for the main action of a form, grey for
 * secondary actions, and one main action per form." The same rule as batch 1's `studio-buttons.test.ts` `buttonProblems`, kept in
 * this batch's own support so no two batches edit one file; the conductor may fold the two into the kit once both have landed.
 */
import { JSDOM } from "jsdom";

const isMain = (b: Element): boolean => b.classList.contains("govuk-button") && !b.classList.contains("govuk-button--secondary") && !b.classList.contains("govuk-button--warning");

/** Every REQ-002 fault in a page's main landmark, in words: a button that is not GOV.UK's, or a form with more than one main action. */
export function buttonProblems(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  const main = doc.querySelector("main");
  const found: string[] = [];
  for (const button of Array.from(main?.querySelectorAll("button") ?? [])) {
    if (button.closest(".govuk-tabs__list, details > summary")) continue;
    if (!button.classList.contains("govuk-button")) found.push(`"${(button.textContent ?? "").trim()}" is not a GOV.UK button`);
  }
  for (const form of Array.from(main?.querySelectorAll("form") ?? [])) {
    const mains = Array.from(form.querySelectorAll("button")).filter(isMain);
    if (mains.length > 1) found.push(`a form with ${mains.length} main actions: ${mains.map((b) => (b.textContent ?? "").trim()).join(", ")}`);
  }
  return found;
}

/** The words of every main (green) button and button-drawn link in the page's main landmark. */
export function mainActions(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll("main button, main a.govuk-button"))
    .filter(isMain)
    .map((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim());
}
