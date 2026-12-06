/**
 * The kit's every-page check (0.7.5 foundation, slice S5): the UX rows that hold on every page (UX_REQUIREMENTS_0.7.5.md section 1),
 * checked from what the page served, and the accessibility check with them. A batch calls `checkPage(page)` for each page it builds.
 *
 *  - REQ-010 one main heading in the main landmark.
 *  - REQ-006 a short list of choices is radios: no select of fewer than seven choices.
 *  - REQ-009 one typeface: no monospace text (`code`, `pre`, `kbd`, `samp`, a monospace style) unless it is a raw value shown on
 *            purpose, marked `data-raw`.
 *  - REQ-008 each link in an error summary goes to a field that shows its own message, and a field showing a message has the summary.
 *  - REQ-062 the product's name in neither the page title nor the header.
 *  - REQ-050 no word the glossary replaces (`apps/pages/glossary/`) in the page's visible words.
 *  - REQ-020 `announced(html)`: the words a screen reader is given when the page arrives (an alert, a status or a live region), for a
 *            batch's test of each action's result.
 *
 * Rows the components carry rather than a page check: REQ-001 and REQ-011 (the seam check, `seam.test.ts`), REQ-040 (`emptyState`),
 * REQ-044 (`problem`), REQ-077 (the frame), REQ-050 and REQ-051 (the glossary).
 */
import { JSDOM } from "jsdom";

import { loadGlossary } from "../../server/glossary.js";
import { accessibilityProblems } from "./accessible.js";
import type { OpenedPage } from "./page.js";

const PRODUCT = /ospreyflow/i;
const SHORT_SELECT = 7;
const GLOSSARY = loadGlossary();

export interface RuleProblem {
  rule: string;
  detail: string;
}

/** Every every-page rule `html` breaks. */
export function pageRuleProblems(html: string): RuleProblem[] {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const problems: RuleProblem[] = [];
    const main = doc.querySelector("main");
    const headings = main ? main.querySelectorAll("h1").length : 0;
    if (headings !== 1) problems.push({ rule: "REQ-010", detail: `the main landmark has ${headings} level-one headings, not one` });

    for (const select of Array.from(doc.querySelectorAll("select"))) {
      const choices = select.querySelectorAll("option").length;
      // A choice in a grid's cell is the one short select allowed (B2 FC13, Admin › Menu's grid of levels): its row and column say it.
      if (choices < SHORT_SELECT && select.closest("td") === null) problems.push({ rule: "REQ-006", detail: `the select "${select.getAttribute("name") ?? ""}" has ${choices} choices: use radios` });
    }

    for (const el of Array.from(doc.querySelectorAll("code, pre, kbd, samp, tt, [style*='monospace']"))) {
      if (el.closest("[data-raw]")) continue;
      problems.push({ rule: "REQ-009", detail: `monospace text: "${(el.textContent ?? "").trim().slice(0, 40)}"` });
    }

    const summaryLinks = Array.from(doc.querySelectorAll("[role='alert'] a[href^='#'], .govuk-error-summary a[href^='#']"));
    for (const link of summaryLinks) {
      const id = (link.getAttribute("href") ?? "").slice(1);
      const field = id ? doc.getElementById(id) : null;
      // A radio or a tick box names no message itself: GOV.UK Frontend puts `aria-describedby` on the fieldset that holds it.
      const group = field?.matches("input[type='radio'], input[type='checkbox']") ? field.closest("fieldset") : null;
      const describedBy = [field, group].flatMap((el) => (el?.getAttribute("aria-describedby") ?? "").split(/\s+/)).filter(Boolean);
      const message = describedBy.map((ref) => doc.getElementById(ref)).find((el) => el !== null && /-error$/.test(el.id) && (el.textContent ?? "").trim() !== "");
      if (!message) problems.push({ rule: "REQ-008", detail: `the summary's "${(link.textContent ?? "").trim()}" goes to no field showing its own message` });
    }
    const fieldMessages = Array.from(doc.querySelectorAll("[id$='-error']")).filter((el) => (el.textContent ?? "").trim() !== "");
    if (fieldMessages.length > 0 && summaryLinks.length === 0) {
      problems.push({ rule: "REQ-008", detail: `${fieldMessages.length} field message(s) and no error summary` });
    }

    const words = Array.from(doc.body.querySelectorAll("script, style, template")).reduce((text, el) => text.replace(el.textContent ?? "", " "), doc.body.textContent ?? "");
    for (const [word, term] of GLOSSARY.replaced) {
      if (new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u").test(words)) {
        problems.push({ rule: "REQ-050", detail: `"${word}": say "${term}"` });
      }
    }

    if (PRODUCT.test(doc.title)) problems.push({ rule: "REQ-062", detail: `the title "${doc.title}" names the product` });
    for (const header of Array.from(doc.querySelectorAll("header"))) {
      if (PRODUCT.test(header.textContent ?? "")) problems.push({ rule: "REQ-062", detail: "the header names the product" });
    }
    return problems;
  } finally {
    dom.window.close();
  }
}

/** The words a screen reader is given as the page arrives: an alert's, a status's or a live region's, joined. */
export function announced(html: string): string {
  const dom = new JSDOM(html);
  try {
    return Array.from(dom.window.document.querySelectorAll("[role='alert'], [role='status'], [aria-live='polite'], [aria-live='assertive']"))
      .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter((text) => text !== "")
      .join(" ");
  } finally {
    dom.window.close();
  }
}

/** Fails, listing each problem, when the page breaks an every-page rule or the accessibility check. */
export async function checkPage(page: Pick<OpenedPage, "html" | "url">): Promise<void> {
  const lines = pageRuleProblems(page.html).map((p) => `${p.rule}: ${p.detail}`);
  lines.push(...(await accessibilityProblems(page.html)).map((p) => `${p.rule}: ${p.help} at ${p.targets.join(", ")}`));
  if (lines.length > 0) throw new Error(`${page.url} breaks ${lines.length} every-page rule(s):\n${lines.join("\n")}`);
}
