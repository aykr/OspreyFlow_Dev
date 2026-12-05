/**
 * Reading a served Admin page as facts, whatever the design system draws (0.7.5 batch 5). The Admin tests written for the tree's raw
 * templates read their markup with patterns (`<div class="notification-banner" role="status">`, `<input type="text" id=…`); once the
 * templates are on the pack's components (slices A2 to A14), the same facts are read from the page's DOM here, so each case keeps what
 * it asserts and stops pinning one design system's markup.
 */
import { JSDOM } from "jsdom";

/** An element's words, one space between, a line break read as a space (as the old readers' `textOf` read it). */
function words(el: Element | null | undefined): string {
  if (!el) return "";
  const copy = el.cloneNode(true) as Element;
  for (const br of Array.from(copy.querySelectorAll("br"))) br.replaceWith(" ");
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

function main(html: string): Document {
  return new JSDOM(html).window.document;
}

/** The main landmark, or the whole body when `html` is the landmark's inside alone (as the Admin tests' `mainOf` gives it). */
function scope(doc: Document): Element {
  return doc.querySelector("main") ?? doc.body;
}

/** Each body row of the main landmark's first table (or of the table captioned `caption`), as its cells' words. */
export function rowsIn(html: string, caption?: string): string[][] {
  const doc = main(html);
  const tables = Array.from(scope(doc).querySelectorAll("table"));
  const table = caption === undefined ? tables[0] : tables.find((t) => words(t.querySelector("caption")) === caption);
  return Array.from(table?.querySelectorAll("tbody tr") ?? []).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => words(c)));
}

/** The words of the success or information banner(s) in the main landmark, without the banner's own title. */
export function bannerWords(html: string): string[] {
  const doc = main(html);
  return Array.from(scope(doc).querySelectorAll(".govuk-notification-banner")).map((b) => words(b.querySelector(".govuk-notification-banner__content")));
}

/** The error summary's title and its items' words, or `null` when the page has none. */
export function errorSummaryOf(html: string): { title: string; items: { words: string; href: string | null }[] } | null {
  const doc = main(html);
  const summary = scope(doc).querySelector(".govuk-error-summary");
  if (summary === null) return null;
  return {
    title: words(summary.querySelector(".govuk-error-summary__title")),
    items: Array.from(summary.querySelectorAll(".govuk-error-summary__list li")).map((li) => ({ words: words(li), href: li.querySelector("a")?.getAttribute("href") ?? null })),
  };
}

/** A field's own message (its `<id>-error`), without the hidden "Error:" GOV.UK puts before it. */
export function fieldError(html: string, id: string): string | null {
  const el = main(html).getElementById(`${id}-error`);
  return el === null ? null : words(el).replace(/^Error:\s*/, "");
}

/** The text field (or textarea) whose id is `id`: its name, value and label's words, or `null`. */
export function fieldOf(html: string, id: string): { name: string; value: string; label: string; type: string } | null {
  const doc = main(html);
  const el = doc.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
  if (el === null || !["INPUT", "TEXTAREA"].includes(el.tagName)) return null;
  return { name: el.getAttribute("name") ?? "", value: el.value, label: words(doc.querySelector(`label[for="${id}"]`)), type: el.tagName === "TEXTAREA" ? "textarea" : (el.getAttribute("type") ?? "text") };
}

/** The radios (or checkboxes) named `name`: each value, its label's words, whether it is chosen and whether it is disabled, in page order. */
export function choicesOf(html: string, name: string): { value: string; label: string; checked: boolean; disabled: boolean }[] {
  const doc = main(html);
  return Array.from(scope(doc).querySelectorAll(`input[name="${name}"]`))
    .filter((i) => ["radio", "checkbox"].includes(i.getAttribute("type") ?? ""))
    .map((i) => ({ value: i.getAttribute("value") ?? "", label: words(doc.querySelector(`label[for="${i.id}"]`)), checked: (i as HTMLInputElement).checked, disabled: (i as HTMLInputElement).disabled }));
}

/** Every fieldset's legend in the main landmark, in page order. */
export function legendsIn(html: string): string[] {
  return Array.from(scope(main(html)).querySelectorAll("legend")).map((l) => words(l));
}

/** The legend of the fieldset that holds the control named `name`. */
export function legendOf(html: string, name: string): string {
  const doc = main(html);
  return words(scope(doc).querySelector(`input[name="${name}"]`)?.closest("fieldset")?.querySelector("legend"));
}

/** Every button in the main landmark: its words and its kind ("main", "secondary" or "warning"). */
export function buttonsIn(html: string): { words: string; kind: "main" | "secondary" | "warning" }[] {
  return Array.from(scope(main(html)).querySelectorAll("button")).map((b) => ({
    words: words(b),
    kind: b.classList.contains("govuk-button--warning") ? "warning" : b.classList.contains("govuk-button--secondary") ? "secondary" : "main",
  }));
}

/** The column headings of the main landmark's first table (or of the table captioned `caption`). */
export function headsIn(html: string, caption?: string): string[] {
  const doc = main(html);
  const tables = Array.from(scope(doc).querySelectorAll("table"));
  const table = caption === undefined ? tables[0] : tables.find((t) => words(t.querySelector("caption")) === caption);
  return Array.from(table?.querySelectorAll("thead th") ?? []).map((th) => words(th));
}

/** Every table in the main landmark: its caption, headings and rows' words. */
export function tablesIn(html: string): { caption: string; heads: string[]; rows: string[][] }[] {
  return Array.from(scope(main(html)).querySelectorAll("table")).map((t) => ({
    caption: words(t.querySelector("caption")),
    heads: Array.from(t.querySelectorAll("thead th")).map((th) => words(th)),
    rows: Array.from(t.querySelectorAll("tbody tr")).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => words(c))),
  }));
}

/**
 * The labels of a form's own fields and its fieldsets' legends, in page order: a field's label when its control's id matches `ids`
 * (a radio's or a checkbox's own label is a choice, not a field, and is left out), and every legend.
 */
export function fieldLabelsIn(html: string, ids: RegExp): string[] {
  const doc = main(html);
  return Array.from(scope(doc).querySelectorAll("label, legend"))
    .filter((el) => {
      if (el.tagName === "LEGEND") return true;
      const target = doc.getElementById(el.getAttribute("for") ?? "");
      return ids.test(el.getAttribute("for") ?? "") && target !== null && !["radio", "checkbox"].includes(target.getAttribute("type") ?? "");
    })
    .map((el) => words(el));
}

/** Every form in the main landmark: its method, action, the names of its fields (hidden ones too) and of its visible inputs. */
export function formsIn(html: string): { method: string; action: string; fields: string[]; inputs: string[] }[] {
  return Array.from(scope(main(html)).querySelectorAll("form")).map((f) => ({
    method: (f.getAttribute("method") ?? "get").toLowerCase(),
    action: f.getAttribute("action") ?? "",
    fields: Array.from(f.querySelectorAll("input, select, textarea")).map((i) => i.getAttribute("name") ?? "").filter((n) => n !== ""),
    inputs: Array.from(f.querySelectorAll("input:not([type=hidden]), select, textarea")).map((i) => i.getAttribute("name") ?? "").filter((n) => n !== ""),
  }));
}

/**
 * Every one-of-many choice in the main landmark, a radio group or a select alike (Admin draws a short list as radios and a long one as
 * a select: REQ-006, `views/admin/choose.njk`): its label (the legend, or the select's label), its field's name and its options' words.
 */
export function choiceGroupsIn(html: string): { label: string; name: string; options: string[] }[] {
  const doc = main(html);
  const groups: { label: string; name: string; options: string[] }[] = [];
  for (const group of Array.from(scope(doc).querySelectorAll("select, fieldset"))) {
    if (group.tagName === "SELECT") {
      groups.push({ label: words(doc.querySelector(`label[for="${group.id}"]`)), name: group.getAttribute("name") ?? "", options: Array.from(group.querySelectorAll("option")).map((o) => words(o)) });
      continue;
    }
    const radios = Array.from(group.querySelectorAll("input[type=radio]"));
    if (radios.length === 0 || group.querySelector("fieldset") !== null) continue;
    groups.push({ label: words(group.querySelector("legend")), name: radios[0]?.getAttribute("name") ?? "", options: radios.map((r) => words(doc.querySelector(`label[for="${r.id}"]`))) });
  }
  return groups;
}
