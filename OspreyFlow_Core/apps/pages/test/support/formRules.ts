/**
 * The rules the UX review raised on the screens it covered, as a check of a served page (0.7.5 batch 3, REQ-072: "rule sets P1 to P5
 * are applied to the screens the review did not cover"; the lead's reading: every rule the review raised, applied to the timeline,
 * document, ownership and assessment pages). `checkPage` (`test/kit/pageRules.ts`) already holds the every-page rows and REQ-006 and
 * REQ-008; this adds the form rows it does not:
 *
 *  - REQ-002 one main (green) button per form: each form has at most one primary button, and every button is the pack's (a button
 *            drawn with the product's own `btn` class, or none, is neither main nor secondary);
 *  - REQ-005 GOV.UK form elements: every radio and checkbox is in a fieldset with a legend, and every visible field has a label;
 *  - REQ-058 internal and tool names kept off the screen: none of `INTERNAL_WORDS` in the page's visible words.
 *
 * `test/govuk/form-rules.test.ts` shows each one red against a planted fault of the shape a page writes (rule 15).
 */
import { JSDOM } from "jsdom";

import { accessibilityProblems } from "../kit/accessible.js";
import { pageRuleProblems } from "../kit/pageRules.js";

/** Words the review named as internal or tool names (REQ-058), and the ones these pages carried: none may be seen on a page. */
export const INTERNAL_WORDS: readonly RegExp[] = [
  /\bEdges?\b/,
  /\b[A-Z]+_[A-Z_]+\b/, // an edge type's code, such as MENTIONED_IN
  /\bmsisdn\b/i,
  /\bStanza\b/,
  /\bLit\b/,
  /\bAsserted\b/i,
  /\bConduit\b/,
  /\brecogniser\b/i,
  /\bprincipal\b/i,
  /\bEndpoint\b/,
  /\b[a-z]+_[a-z_]+\b/, // a code in snake case, such as right_required or extract_files
];

export interface FormProblem {
  rule: string;
  detail: string;
}

const PRIMARY = (b: Element): boolean => /\bgovuk-button\b/.test(b.className) && !/\bgovuk-button--(secondary|warning)\b/.test(b.className);

/** The visible words of the main landmark, scripts and styles left out. */
function mainWords(doc: Document): string {
  const main = doc.querySelector("main");
  if (!main) return "";
  const copy = main.cloneNode(true) as Element;
  for (const el of Array.from(copy.querySelectorAll("script, style, template, [hidden], .govuk-visually-hidden"))) el.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ");
}

/** Every review rule `html` breaks. */
export function formRuleProblems(html: string): FormProblem[] {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const problems: FormProblem[] = [];
    const main = doc.querySelector("main");
    if (!main) return [{ rule: "page", detail: "no main landmark" }];
    for (const form of Array.from(main.querySelectorAll("form"))) {
      const buttons = Array.from(form.querySelectorAll("button, input[type=submit]"));
      const primaries = buttons.filter(PRIMARY);
      if (primaries.length > 1) problems.push({ rule: "REQ-002", detail: `a form has ${primaries.length} main buttons: ${primaries.map((b) => (b.textContent ?? "").trim()).join(", ")}` });
      for (const b of buttons) {
        if (!/\bgovuk-button\b/.test(b.className)) problems.push({ rule: "REQ-002", detail: `the button "${(b.textContent ?? "").trim()}" is not the pack's button` });
      }
    }
    for (const input of Array.from(main.querySelectorAll("input[type=radio], input[type=checkbox]"))) {
      const legend = input.closest("fieldset")?.querySelector("legend");
      if (!legend || (legend.textContent ?? "").trim() === "") problems.push({ rule: "REQ-005", detail: `the choice "${input.getAttribute("value") ?? ""}" is in no fieldset with a legend` });
    }
    for (const field of Array.from(main.querySelectorAll("input:not([type=hidden]):not([type=submit]), select, textarea"))) {
      const id = field.getAttribute("id");
      const label = id ? doc.querySelector(`label[for="${id}"]`) : null;
      if (!label || (label.textContent ?? "").trim() === "") problems.push({ rule: "REQ-005", detail: `the field "${field.getAttribute("name") ?? ""}" has no label` });
    }
    const words = mainWords(doc);
    for (const word of INTERNAL_WORDS) {
      const found = word.exec(words);
      if (found) problems.push({ rule: "REQ-058", detail: `an internal name on the screen: "${found[0]}"` });
    }
    return problems;
  } finally {
    dom.window.close();
  }
}

/**
 * Whether the summary's link to `#id` goes to a choice of a group (radios or checkboxes) whose fieldset shows the group's own message:
 * GOV.UK's own pattern for a group's error (the summary links to the first choice; the message is the fieldset's, by its
 * `aria-describedby`). The kit's REQ-008 check looks for the message on the linked element itself, which a group never has, so
 * `checkPageWithGroups` takes such a link as kept, and only such a link.
 */
function groupMessageShown(doc: Document, id: string): boolean {
  const field = doc.getElementById(id);
  if (!field || field.tagName !== "INPUT" || !["radio", "checkbox"].includes((field as HTMLInputElement).type)) return false;
  const described = (field.closest("fieldset")?.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  return described.some((ref) => /-error$/.test(ref) && (doc.getElementById(ref)?.textContent ?? "").trim() !== "");
}

/** `checkPage`, with a summary's link to a group's first choice taken as kept when the group shows its own message (REQ-008). */
export async function checkPageWithGroups(page: { html: string; url: string }): Promise<void> {
  const dom = new JSDOM(page.html);
  let lines: string[];
  try {
    const doc = dom.window.document;
    const groupLinks = new Set(
      Array.from(doc.querySelectorAll(".govuk-error-summary a[href^='#']"))
        .filter((a) => groupMessageShown(doc, (a.getAttribute("href") ?? "").slice(1)))
        .map((a) => (a.textContent ?? "").trim()),
    );
    lines = pageRuleProblems(page.html)
      .filter((p) => !(p.rule === "REQ-008" && [...groupLinks].some((text) => p.detail === `the summary's "${text}" goes to no field showing its own message`)))
      .map((p) => `${p.rule}: ${p.detail}`);
  } finally {
    dom.window.close();
  }
  lines.push(...(await accessibilityProblems(page.html)).map((p) => `${p.rule}: ${p.help} at ${p.targets.join(", ")}`));
  if (lines.length > 0) throw new Error(`${page.url} breaks ${lines.length} every-page rule(s):\n${lines.join("\n")}`);
}

/** Fails, listing each problem, when the page breaks a review rule. */
export function checkForms(page: { html: string; url: string }): void {
  const lines = formRuleProblems(page.html).map((p) => `${p.rule}: ${p.detail}`);
  if (lines.length > 0) throw new Error(`${page.url} breaks ${lines.length} review rule(s):\n${lines.join("\n")}`);
}
