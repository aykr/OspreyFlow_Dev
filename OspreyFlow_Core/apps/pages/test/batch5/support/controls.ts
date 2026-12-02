/**
 * The Admin and account rows read from a served page (0.7.5 batch 5). Kept in this batch's own support so no two batches edit one file;
 * the REQ-002 check is batch 1's `buttonProblems` and batch 6's `support/buttons.ts`, word for word in its rule, for the conductor to
 * fold into the kit once the batches have landed.
 *
 *  - REQ-002 "Buttons are GOV.UK buttons: green for the main action of a form, grey for secondary actions, and one main action per
 *            form": every button in the main landmark is GOV.UK's, and no form holds two main (green) ones.
 *  - REQ-074 "Checkboxes are GOV.UK checkboxes": every checkbox in the main landmark is GOV.UK's, inside a GOV.UK checkboxes group.
 *  - REQ-012 "Controls carry a visible text label, with or in place of an icon. No control is an icon alone": every button and link in
 *            the main landmark has visible words of its own (a letter or a digit), not only a symbol or a picture.
 *  - REQ-003 disabled: no button in the main landmark is drawn disabled. GOV.UK's disabled button is its own colours at half opacity,
 *            which does not meet 4.5:1; the pages say which right an action needs instead (REQ-044), so none is needed.
 */
import { JSDOM } from "jsdom";

const isMain = (b: Element): boolean => b.classList.contains("govuk-button") && !b.classList.contains("govuk-button--secondary") && !b.classList.contains("govuk-button--warning");
const words = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** Every REQ-002 fault in a page's main landmark, in words. */
export function buttonProblems(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  const main = doc.querySelector("main");
  const found: string[] = [];
  for (const button of Array.from(main?.querySelectorAll("button, input[type=submit], input[type=button]") ?? [])) {
    if (button.closest(".govuk-tabs__list, details > summary")) continue;
    if (!button.classList.contains("govuk-button")) found.push(`"${words(button) || button.getAttribute("value")}" is not a GOV.UK button`);
  }
  for (const form of Array.from(main?.querySelectorAll("form") ?? [])) {
    const buttons = Array.from(form.querySelectorAll("button")).filter((b) => (b.getAttribute("type") ?? "submit") === "submit");
    const mains = buttons.filter(isMain);
    if (mains.length > 1) found.push(`a form with ${mains.length} main actions: ${mains.map(words).join(", ")}`);
    // A form's own action is its main one: green, or red where it destroys (GOV.UK's warning button). A form of grey buttons alone
    // has no main action (this batch's reading of "green for the main action of a form"), except a row's own action inside a table
    // cell, which is a secondary action of the page: a table of green buttons would give one page many main actions.
    const inRow = form.closest("td, th") !== null;
    if (!inRow && buttons.length > 0 && mains.length === 0 && !buttons.some((b) => b.classList.contains("govuk-button--warning"))) {
      found.push(`a form with no main action: ${buttons.map(words).join(", ")}`);
    }
  }
  return found;
}

/** The words of every main (green) button and button-drawn link in the page's main landmark. */
export function mainActions(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll("main button, main a.govuk-button")).filter(isMain).map(words);
}

/** Every REQ-074 fault: a checkbox in the main landmark that is not GOV.UK's. */
export function checkboxProblems(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll("main input[type=checkbox]"))
    .filter((box) => !box.classList.contains("govuk-checkboxes__input") || box.closest(".govuk-checkboxes") === null)
    .map((box) => `the checkbox "${box.getAttribute("name") ?? ""}" is not a GOV.UK checkbox`);
}

/**
 * Markup drawn as words: a component handed a page's markup that escaped it (`&lt;input …` shown to the person). Found building
 * Themes' link lists (slice A4), which the other checks passed because the escaped fields were simply absent.
 */
export function escapedMarkup(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  const said = (doc.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ");
  return [...said.matchAll(/<\/?(?:input|textarea|select|button|a|label|div|p|span|table|tr|td|th|ul|li|fieldset|legend)\b[^>]{0,40}/gi)].map((m) => `markup drawn as words: "${m[0]}"`);
}

/** Every REQ-012 fault, and every disabled button (REQ-003's disabled state). */
export function labelProblems(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  const found: string[] = [];
  for (const control of Array.from(doc.querySelectorAll("main button, main a[href], main input[type=submit]"))) {
    const said = control.tagName === "INPUT" ? (control.getAttribute("value") ?? "") : words(control);
    if (!/[\p{L}\p{N}]/u.test(said)) found.push(`a ${control.tagName.toLowerCase()} with no visible words ("${said}")`);
  }
  for (const button of Array.from(doc.querySelectorAll("main button[disabled], main button[aria-disabled=true], main .govuk-button--disabled"))) {
    found.push(`the button "${words(button)}" is drawn disabled`);
  }
  return found;
}
