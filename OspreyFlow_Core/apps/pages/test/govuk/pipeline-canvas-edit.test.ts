/// <reference lib="dom" />
/**
 * Editing on the pipeline canvas, parts 1 and 2, on the GOV.UK tree (slices IS4g2a, IS4g2b (its dots and lines) and IS4g2c (items and links); ADR-140 Amendment 23 points 1 and 9;
 * `spec/09_INGEST_STUDIO.md` §1.5, items 1 and 2; Scenario PC, rows PC14 to PC21 and PC24).
 *
 * In the editor (`&view=edit`) the canvas draws the working copy, and `modules/pipeline-canvas.ts` adds a palette beside it and
 * the gestures: an item dragged onto the canvas, or Entered from the palette, adds a box; the arrow keys choose a box, Enter opens
 * its drawer and Delete removes it. **The module sends no request of its own**: each gesture fills the editor's own form and
 * submits it as a person pressing its button would, so the gate, the rights and the access tests are the forms' (IS4c's). Here
 * the service runs in Node and the module in a jsdom window of its own, on the page the service drew (jsdom is the workspace's,
 * hoisted; this package does not declare it); `requestSubmit` is caught, and the fields it would send are posted to the service
 * as a browser would post them.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a request of the module's own, or a drop that adds anything but the form's fields                               -> PC14
 *  - the keyboard's path posting other fields than the pointer's, or saying nothing before Enter                      -> PC15
 *  - a step joined to a box the person did not name                                                                   -> PC16
 *  - Delete acting without the form, or with no refusal said                                                          -> PC17
 *  - Sources in the palette for a person without the right to add files                                               -> PC18
 *  - the module loaded for a viewer, or on the read-only page                                                         -> PC19
 *  - a forged drop added                                                                                              -> PC20
 *  - an item only in the palette, or one missing from it                                                              -> PC21
 *  - an inline script, style or handler, or a module from elsewhere                                                   -> PC24
 *  - a side guessed, or a line sent by the module itself                                                              -> PC25
 *  - the second press acting with nothing held                                                                       -> PC26
 *  - Escape leaving the dot held                                                                                     -> PC27
 *  - only one order of presses accepted                                                                              -> PC28
 *  - a cycle's refusal swallowed                                                                                     -> PC29
 *  - the wrong line removed                                                                                          -> PC30
 *  - an unlabelled dot, or a source with an input                                                                    -> PC31
 *  - a forged line taken                                                                                             -> PC32
 *  - an item's choice made for the person                                                                           -> PC35
 *  - a save sent with an item that has no choice                                                                     -> PC36
 *  - the link form not sent with the one type allowed                                                                -> PC37
 *  - the first of two types taken, as React does                                                                     -> PC38
 *  - a link sent where no type fits                                                                                  -> PC39
 *  - the finish warning left drawn, or the change not said                                                           -> PC40
 *  - a forged type added                                                                                             -> PC41
 *  - the canvas's route reading anything, or sending anywhere but the editor                                         -> PC42
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CASE_ID, PIPELINE_ID, TEMPLATE, editor, editorCase, editorConduit, supplierOrders } from "../support/pipelineEditorConduit.js";
import { ALL_RIGHTS, textOf, world } from "../support/studioWorld.js";
import type { World } from "../support/studioWorld.js";
import type { Person } from "../support/fakeConduit.js";

const MODULE_FILE = "pipeline-canvas-0123abcd.js";
// The names alone are read (which module a page loads); the folder is empty, so no file is served.
const ASSETS = { dir: mkdtempSync(join(tmpdir(), "ospreyflow-pages-canvas-edit-")), manifest: { "pages.css": "pages-0123abcd.css", "modules/pipeline-canvas.ts": MODULE_FILE } };

const open: World[] = [];
async function make(me: Person = editor()): Promise<World> {
  const w = await world(me, [], { tree: "govuk", conduit: editorConduit, assets: ASSETS });
  open.push(w);
  return w;
}

const PIPELINE = `/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}`;
const EDIT = `${PIPELINE}&view=edit`;
type Graph = { nodes: { id: string; kind: string; label: string; config?: Record<string, unknown> }[]; edges: { source: string; target: string }[] };

/** What the module asked for: each form it submitted, with the fields a browser would send (the submitter's name and value too). */
interface Sent {
  fields: [string, string][];
}
let sent: Sent[] = [];
/** Any request the module made of its own (it must make none). */
let own: string[] = [];

/** The browser's names the module and these cases use, taken from the page's own jsdom window while it is loaded. */
const BROWSER = ["window", "document", "navigator", "Node", "Element", "HTMLElement", "SVGElement", "HTMLFormElement", "HTMLButtonElement", "HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLOptGroupElement", "Event", "KeyboardEvent", "FocusEvent", "MouseEvent"];
// jsdom has no types in this package; it is the workspace's own, read by name.
const JSDOM_NAME = "jsdom";
const REAL_FETCH = globalThis.fetch;
type Dom = { window: Window & typeof globalThis };

beforeEach(() => {
  sent = [];
  own = [];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.resetModules();
  while (open.length > 0) await open.pop()?.stop();
});

/** The page in a window of its own, and the module run on it, as a browser would run it once the page has loaded. */
async function load(html: string): Promise<void> {
  const { JSDOM } = (await import(JSDOM_NAME)) as { JSDOM: new (html: string, options: object) => Dom };
  const dom = new JSDOM(html.replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/g, ""), { url: "https://pages.example.org/studio/pipelines" });
  const win = dom.window;
  for (const name of BROWSER) vi.stubGlobal(name, name === "window" ? win : (win as unknown as Record<string, unknown>)[name]);
  win.HTMLFormElement.prototype.requestSubmit = function (this: HTMLFormElement, submitter?: HTMLElement | null) {
    const fields: [string, string][] = [];
    for (const el of Array.from(this.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement)[]) {
      if (!el.name || el.disabled) continue;
      if (el instanceof win.HTMLButtonElement) continue;
      if (el instanceof win.HTMLInputElement && (el.type === "checkbox" || el.type === "radio") && !el.checked) continue;
      fields.push([el.name, el.value]);
    }
    if (submitter instanceof win.HTMLButtonElement && submitter.name) fields.push([submitter.name, submitter.value]);
    sent.push({ fields });
  };
  win.HTMLFormElement.prototype.submit = function () {
    own.push("a form submitted without its button");
  };
  // The service shares this process and asks the fake Conduit on the loopback address; anything else is the module's own.
  const refuse = (what: string) => (url: unknown, init?: RequestInit) => {
    const address = url instanceof Request ? url.url : String(url);
    if (/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(address)) return REAL_FETCH(url as Parameters<typeof fetch>[0], init);
    own.push(`${what} ${address}`);
    return Promise.reject(new Error("the module must send no request of its own"));
  };
  vi.stubGlobal("fetch", refuse("fetch"));
  Object.defineProperty(win, "fetch", { configurable: true, value: refuse("fetch") });
  class NoXhr {
    open(method: string, url: string): void {
      own.push(`xhr ${method} ${url}`);
    }
    send(): void {}
  }
  vi.stubGlobal("XMLHttpRequest", NoXhr);
  Object.defineProperty(win, "XMLHttpRequest", { configurable: true, value: NoXhr });
  Object.defineProperty(win.navigator, "sendBeacon", { configurable: true, value: (url: string) => own.push(`beacon ${url}`) });
  vi.resetModules();
  await import("../../modules/pipeline-canvas.js");
}

const box = (key: string): SVGElement => {
  const found = document.querySelector<SVGElement>(`figure.pipeline-canvas [data-key="${key}"]`);
  if (found === null) throw new Error(`no box ${key}`);
  return found;
};
const palette = (): HTMLElement | null => document.querySelector<HTMLElement>(".pipeline-palette");
const item = (label: string): HTMLButtonElement => {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-palette button[data-add]")).find((b) => b.textContent?.trim() === label);
  if (found === undefined) throw new Error(`no palette item ${label}`);
  return found;
};
const describedAs = (b: HTMLElement): string =>
  (b.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ")
    .trim();
function drag(from: HTMLElement, onto: Element): void {
  from.dispatchEvent(new Event("dragstart", { bubbles: true }));
  const over = new Event("dragover", { bubbles: true, cancelable: true });
  onto.dispatchEvent(over);
  expect(over.defaultPrevented, "the canvas must take a drop").toBe(true);
  onto.dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
  from.dispatchEvent(new Event("dragend", { bubbles: true }));
}
const key = (on: Element, name: string): void => void on.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
const last = (): Record<string, string> => {
  const s = sent.at(-1);
  if (s === undefined) throw new Error("the module submitted no form");
  return Object.fromEntries(s.fields);
};
/** The fields pressing the Add form's own button sends with the given choices, read from the page itself. */
function addFormSends(choices: Record<string, string>): Record<string, string> {
  const form = document.getElementById("add-what")?.closest("form") as HTMLFormElement;
  const out: Record<string, string> = {};
  for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement)[]) {
    if (!el.name || el instanceof HTMLButtonElement) continue;
    // A choice among few is radios (REQ-006; batch 1, slice 17): chosen as a select is.
    out[el.name] = el instanceof HTMLSelectElement || el.type === "radio" ? (choices[el.name] ?? "") : el.value;
  }
  return { ...out, action: "add" };
}
async function post(w: World, fields: Record<string, string>): Promise<{ status: number; text: string }> {
  const { _csrf: _ignored, ...rest } = fields;
  const res = await w.post("/studio/pipelines", rest);
  return { status: res.status, text: res.text };
}
const decode = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const workingOf = (html: string): Graph => JSON.parse(decode(/<input type="hidden" name="working" value="([^"]*)">/.exec(html)?.[1] ?? "null")) as Graph;
const statusOf = (html: string): string => textOf(/<div class="govuk-inset-text" role="status">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "");
const alertOf = (html: string): string => textOf(/<div class="govuk-error-summary" role="alert">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");

// The first case also loads jsdom, which takes seconds on a loaded machine.
describe("editing on the pipeline canvas: the palette, adding, choosing and removing (Scenario PC)", { timeout: 30_000 }, () => {
  it("PC14: Filter dragged onto the Join submits the Add form with Filter reading the Join, and nothing of its own; the Filter comes back chosen and focused", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    drag(item("Filter"), box("step:join_suppliers"));
    expect(own).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(last()).toEqual(addFormSends({ add: "step:filter", reads: "join_suppliers" }));
    // Posted as the browser would post it: the Filter is in the working copy, reading the Join, chosen, and said.
    const after = await post(w, last());
    expect(after.status).toBe(200);
    const added = workingOf(after.text).nodes.filter((n) => n.kind === "filter" && n.id !== "filter_open");
    expect(added).toHaveLength(1);
    const id = (added[0] as { id: string }).id;
    expect(workingOf(after.text).edges).toContainEqual({ source: "join_suppliers", target: id });
    expect(after.text).toMatch(new RegExp(`<figure class="pipeline-canvas"[^>]*data-focus="step:${id}"`));
    expect(after.text).toMatch(new RegExp(`class="[^"]*pipeline-canvas__box--chosen[^"]*"[^>]*data-key="step:${id}"`));
    expect(statusOf(after.text)).toBe("Added a Filter reading Orders with suppliers.");
    // The module, run on the page that came back, gives the new box the focus.
    await load(after.text);
    expect(document.activeElement?.getAttribute("data-key")).toBe(`step:${id}`);
    expect(own).toEqual([]);
  });

  it("PC15: with the Join chosen, Enter on Filter sends the same fields, and says so before it is pressed", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    box("step:join_suppliers").dispatchEvent(new FocusEvent("focus"));
    // The item's description is its tooltip (slice 9), then what pressing it adds.
    expect(describedAs(item("Filter"))).toMatch(/ Adds a Filter reading Orders with suppliers$/);
    // Enter on a button is its click.
    item("Filter").click();
    expect(own).toEqual([]);
    expect(last()).toEqual(addFormSends({ add: "step:filter", reads: "join_suppliers" }));
  });

  it("PC16: dropped on empty canvas with nothing chosen, Reads is empty and the page's refusal is said; no box is guessed", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    expect(describedAs(item("Filter"))).toMatch(/ Adds a Filter reading nothing yet: choose a box on the canvas first$/);
    drag(item("Filter"), document.querySelector("figure.pipeline-canvas svg") as Element);
    expect(last()).toEqual(addFormSends({ add: "step:filter", reads: "" }));
    const after = await post(w, last());
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("Reads: that is not one the Studio offers, so the step was not changed.");
    expect(workingOf(after.text)).toEqual(workingOf(page));
  });

  it("PC17: Delete on a source a step reads submits Remove for it, and Remove's refusal is said; nothing changes", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    const orders = box("step:orders");
    orders.dispatchEvent(new FocusEvent("focus"));
    key(orders, "Delete");
    expect(own).toEqual([]);
    expect(last()["action"]).toBe("remove:orders");
    // The carried fields are the editor's own (the working copy and what it began from), and no field is invented.
    const carried = ["_csrf", "case", "pipeline", "working", "base", "changes", "template", "baseTemplate", "unmapped"];
    expect(Object.keys(last()).sort()).toEqual([...carried, "action"].sort());
    const after = await post(w, last());
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("Orders cannot be removed while a step reads it: change that step first.");
    expect(workingOf(after.text)).toEqual(workingOf(page));
  });

  it("PC17b: the arrow keys move the choice in the list's order, Enter opens the chosen box's drawer by the list's own button", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const order = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-editor__steps button, .pipeline-editor__targets button")).map((b) => b.value);
    const drawn = Array.from(document.querySelectorAll<SVGElement>("figure.pipeline-canvas [data-open]"));
    expect(drawn.length).toBeGreaterThan(5);
    // One box of the drawing is a tab stop (the chosen one, or the first), and every other is not.
    expect(drawn.filter((b) => b.getAttribute("tabindex") === "0")).toHaveLength(1);
    const first = drawn.find((b) => b.getAttribute("tabindex") === "0") as SVGElement;
    first.dispatchEvent(new FocusEvent("focus"));
    key(first, "ArrowRight");
    const next = document.activeElement as Element;
    const at = (b: Element): number => order.indexOf(b.getAttribute("data-open") ?? "");
    expect(at(next)).toBeGreaterThan(at(first));
    expect(order.slice(at(first) + 1, at(next)).every((v) => !drawn.some((b) => b.getAttribute("data-open") === v))).toBe(true);
    key(next, "ArrowLeft");
    expect(document.activeElement).toBe(first);
    key(first, "Enter");
    expect(last()["action"]).toBe(first.getAttribute("data-open"));
    // Every box's link goes to an entry of the editor's list (the end box to the load's), never to nowhere.
    for (const b of Array.from(document.querySelectorAll<SVGElement>("figure.pipeline-canvas [data-key]"))) {
      const href = b.getAttribute("href") ?? "";
      expect(href, b.getAttribute("data-key") ?? "").toMatch(/^#edit-/);
      expect(document.getElementById(href.slice(1)), href).not.toBeNull();
    }
  });

  it("PC14b: only an add moves the focus: a drawer opened, or settings applied, keep the person's place", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const filter = box("step:filter_open");
    filter.dispatchEvent(new FocusEvent("focus"));
    key(filter, "Enter");
    const opened = await post(w, last());
    expect(opened.status).toBe(200);
    expect(opened.text).toContain('aria-label="Settings of Open orders"');
    expect(opened.text).not.toContain("data-focus=");
    // The opened box is still the chosen one, outlined.
    expect(opened.text).toMatch(/class="[^"]*pipeline-canvas__box--chosen[^"]*"[^>]*data-key="step:filter_open"/);
  });

  it("PC18: a person without the right to add files has no Sources in the palette, as the form has none", async () => {
    const withRight = await make();
    await load((await withRight.get(EDIT)).text);
    expect(Array.from(document.querySelectorAll(".pipeline-palette summary")).map((h) => h.textContent?.replace(/ \(\d+\)$/, "").trim())).toContain("Sources");
    const w = await make(editor({ rights: [...ALL_RIGHTS.filter((r) => r !== "add_ingest_files"), "verify_pipelines"] }));
    await load((await w.get(EDIT)).text);
    expect(palette()).not.toBeNull();
    expect(Array.from(document.querySelectorAll(".pipeline-palette summary")).map((h) => h.textContent?.replace(/ \(\d+\)$/, "").trim())).not.toContain("Sources");
    expect(document.querySelector(".pipeline-palette button[data-add^='source:']")).toBeNull();
  });

  it("PC19: a viewer, and the read-only page, load no module and draw no palette", async () => {
    const w = await make();
    const script = `<script type="module" src="/assets/pages/${MODULE_FILE}"></script>`;
    expect((await w.get(EDIT)).text).toContain(script);
    const readOnly = (await w.get(PIPELINE)).text;
    expect(readOnly).not.toContain(MODULE_FILE);
    expect(readOnly).not.toContain("data-editing");
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    const viewed = (await viewer.get(EDIT)).text;
    expect(viewed).not.toContain(MODULE_FILE);
    await load(viewed);
    expect(palette()).toBeNull();
    expect(sent).toEqual([]);
  });

  it("PC20: a drop forged to name a source of another dataset is the form's own refusal, and nothing is added", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    // The module sends no value the form does not offer: an item forged in the page is not sent at all.
    const forged = item("Deliveries");
    forged.setAttribute("data-add", "source:src-of-another-dataset");
    drag(forged, box("step:join_suppliers"));
    expect(sent).toEqual([]);
    // And the same post forged outside the page (a real drop's fields, its value changed) is the form's own refusal.
    forged.setAttribute("data-add", "source:src-deliveries");
    drag(forged, box("step:join_suppliers"));
    expect(last()["add"]).toBe("source:src-deliveries");
    const fields = { ...last(), add: "source:src-of-another-dataset" };
    const after = await post(w, fields);
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("What to add: that is not one the Studio offers, so the step was not changed.");
    expect(workingOf(after.text)).toEqual(workingOf(page));
  });

  it("PC21: the palette's groups and items are exactly the Add form's, in its order", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const form = Array.from(document.querySelectorAll<HTMLOptGroupElement>("#add-what optgroup")).map((g) => [g.label, Array.from(g.querySelectorAll("option")).map((o) => [o.value, o.textContent?.trim()])]);
    // Since batch 1, slice 9 the palette folds the form's groups into four (PC45): its items are still exactly the form's, in its order.
    const drawn = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-palette button[data-add]")).map((b) => [b.getAttribute("data-add"), b.textContent?.trim()]);
    expect(form.length).toBeGreaterThan(2);
    expect(drawn).toEqual(form.flatMap(([, options]) => options as [string, string][]));
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-palette button[data-add]"))) {
      expect(b.type).toBe("button");
      expect(b.getAttribute("draggable")).toBe("true");
    }
  });

  it("PC24: no inline script, style or handler; the module is the page's own file, and the policy allows nothing else", async () => {
    const w = await make();
    const res = await w.get(EDIT);
    expect(res.text).not.toMatch(/\son[a-z]+\s*=/i);
    expect(res.text).not.toMatch(/\sstyle\s*=/i);
    for (const s of res.text.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? []) {
      expect(s).toMatch(/^<script type="application\/json"[^>]*>[^<]*<\/script>$|^<script type="module" src="\/assets\/pages\/[^"]+"><\/script>$/);
    }
    const csp = String(res.headers["content-security-policy"] ?? "");
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(csp).not.toContain("unsafe-inline");
    // The words the module says are the server's, in the figure's data, never written in the module.
    expect(res.text).toMatch(/<figure class="pipeline-canvas"[^>]*data-words="/);
  });
});

// ------------------------------------------------------------------------------------------------ the dots (slice IS4g2b)

/** A box's dot: its output, its input, or a Join's left or right input. */
const dot = (key: string, kind: "out" | "in", side?: "left" | "right"): Element => {
  const found = document.querySelector(`figure.pipeline-canvas [data-dot="${kind}"][data-box="${key}"]${side === undefined ? "" : `[data-side="${side}"]`}`);
  if (found === null) throw new Error(`no ${kind} dot${side === undefined ? "" : ` (${side})`} on ${key}`);
  return found;
};
const press = (on: Element, name = "Enter"): void => key(on, name);
/** What the module said in the canvas's own status region. */
const canvasSaid = (): string => document.querySelector("figure.pipeline-canvas [role='status']")?.textContent?.trim() ?? "";
/** The fields pressing the line form's own button sends with the given choices, read from the page itself. */
function lineFormSends(choices: { from: string; to: string; side: string }): Record<string, string> {
  const form = document.getElementById("line-from")?.closest("form") as HTMLFormElement;
  const out: Record<string, string> = {};
  for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement)[]) {
    if (!el.name || el instanceof HTMLButtonElement) continue;
    out[el.name] = el instanceof HTMLSelectElement || el.type === "radio" ? ((choices as Record<string, string>)[el.name] ?? "") : el.value;
  }
  return { ...out, action: "line" };
}
const configOf = (html: string, id: string): Record<string, unknown> => workingOf(html).nodes.find((n) => n.id === id)?.config ?? {};

describe("editing on the pipeline canvas: boxes joined by their dots (Scenario PC)", { timeout: 30_000 }, () => {
  it("PC25: dragged from the output of Suppliers to the right input of the Join, the line form is sent with From, To and the side", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const from = dot("step:suppliers", "out");
    const to = dot("step:join_suppliers", "in", "right");
    from.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    document.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 40, clientY: 40 }));
    to.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    expect(own).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(last()).toEqual(lineFormSends({ from: "suppliers", to: "join_suppliers", side: "right" }));
    const after = await post(w, last());
    expect(after.status).toBe(200);
    expect(configOf(after.text, "join_suppliers")["right"]).toBe("suppliers");
    // Released anywhere but a dot, nothing is sent.
    from.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    document.querySelector("figure.pipeline-canvas svg")?.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
    expect(sent).toHaveLength(1);
  });

  it("PC26: by keyboard, Enter on the Filter's output holds it and says so; Enter on an item's input sends the line form into the items", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const out = dot("step:filter_open", "out");
    press(out);
    expect(sent).toEqual([]);
    expect(out.getAttribute("aria-pressed")).toBe("true");
    expect(canvasSaid()).toBe("Output of Open orders chosen: now choose an input, or press Escape.");
    press(dot("item:1", "in"));
    expect(own).toEqual([]);
    expect(last()).toEqual(lineFormSends({ from: "filter_open", to: "targets", side: "" }));
  });

  it("PC27: Enter on a dot, then Escape: nothing is sent, and the dot is let go and said", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const out = dot("step:orders", "out");
    press(out);
    press(out, "Escape");
    expect(sent).toEqual([]);
    expect(out.getAttribute("aria-pressed")).toBe("false");
    expect(canvasSaid()).toBe("Output of Orders let go: nothing was joined.");
    // A dot let go joins nothing when the next is pressed: it is held afresh.
    press(dot("step:lookup_depot", "in"));
    expect(sent).toEqual([]);
    // And the held dot pressed again lets it go.
    press(dot("step:lookup_depot", "in"));
    expect(sent).toEqual([]);
    expect(canvasSaid()).toBe("Input of Depot names let go: nothing was joined.");
  });

  it("PC28: an input pressed first, then an output, makes the same line", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    press(dot("step:lookup_depot", "in"));
    expect(canvasSaid()).toBe("Input of Depot names chosen: now choose an output, or press Escape.");
    press(dot("step:orders", "out"));
    expect(last()).toEqual(lineFormSends({ from: "orders", to: "lookup_depot", side: "" }));
  });

  it("PC29: a line that would make a cycle is the form's refusal naming both boxes, and nothing changes", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    press(dot("step:dedupe_orders", "out"));
    press(dot("step:filter_open", "in"));
    expect(last()).toEqual(lineFormSends({ from: "dedupe_orders", to: "filter_open", side: "" }));
    const after = await post(w, last());
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("A line from One row an order to Open orders is refused: One row an order already reads Open orders, so the line would make a cycle.");
    expect(workingOf(after.text)).toEqual(workingOf(page));
  });

  it("PC30: with the Join chosen, L says each line into it in turn, and Delete removes the line said", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const join = box("step:join_suppliers");
    join.dispatchEvent(new FocusEvent("focus"));
    press(join, "l");
    expect(canvasSaid()).toBe("Line 1 of 2 into Orders with suppliers, from Orders. Press L for the next, Delete to remove it, or Escape.");
    press(join, "l");
    expect(canvasSaid()).toBe("Line 2 of 2 into Orders with suppliers, from Suppliers. Press L for the next, Delete to remove it, or Escape.");
    press(join, "Delete");
    expect(own).toEqual([]);
    expect(last()["action"]).toBe("unline:join_suppliers:suppliers");
    const after = await post(w, last());
    expect(after.status).toBe(200);
    expect(configOf(after.text, "join_suppliers")["right"]).toBe("");
    expect(configOf(after.text, "join_suppliers")["left"]).toBe("orders");
    expect(statusOf(after.text)).toBe("Removed the line from Suppliers to Orders with suppliers.");
    // Escape stops the listing: Delete then removes the box, as before.
    await load(after.text);
    const filter = box("step:filter_open");
    filter.dispatchEvent(new FocusEvent("focus"));
    press(filter, "l");
    press(filter, "Escape");
    press(filter, "Delete");
    expect(last()["action"]).toBe("remove:filter_open");
  });

  it("PC31: every dot is a labelled button naming its box and side; a source has no input, a Join two", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const dots = Array.from(document.querySelectorAll("figure.pipeline-canvas [data-dot]"));
    expect(dots.length).toBeGreaterThan(10);
    for (const d of dots) {
      expect(d.getAttribute("role")).toBe("button");
      expect(d.getAttribute("tabindex")).toBe("0");
      expect(d.getAttribute("aria-label") ?? "").toMatch(/^(Output|Input|Left input|Right input|Link dot) of .+$/);
    }
    expect(dot("step:orders", "out").getAttribute("aria-label")).toBe("Output of Orders");
    expect(document.querySelector('[data-dot="in"][data-box="step:orders"]')).toBeNull();
    expect(dot("step:join_suppliers", "in", "left").getAttribute("aria-label")).toBe("Left input of Orders with suppliers");
    expect(dot("step:join_suppliers", "in", "right").getAttribute("aria-label")).toBe("Right input of Orders with suppliers");
    expect(document.querySelectorAll('[data-dot="in"][data-box="step:join_suppliers"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-dot="in"][data-box="step:union_all"]')).toHaveLength(1);
  });

  it("PC32: a line forged to a box of another pipeline is the form's refusal, and nothing changes", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    press(dot("step:orders", "out"));
    press(dot("step:lookup_depot", "in"));
    const after = await post(w, { ...last(), to: "derive_of_another_pipeline" });
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("That box is not in this pipeline.");
    expect(workingOf(after.text)).toEqual(workingOf(page));
  });
});

// ------------------------------------------------------------------------------------------------ items and links (slice IS4g2c)

type Template = { entities: { ref: string; type: string; on_match?: string | null }[]; edges: { type: string; from: string; to: string }[] };
const templateOf = (html: string): Template => JSON.parse(decode(/<input type="hidden" name="template" value="([^"]*)">/.exec(html)?.[1] ?? "null")) as Template;
const DELIVERY = { ref: "delivery", pole_class: "Event", type: "Delivery", match_on: null, on_match: "create", properties: {} };
/** "Supplier orders" with a Delivery item beside the Organisation and the Depot. */
const withDelivery = (): Person =>
  editor({
    pipelines: [
      supplierOrders({ row_template: { entities: [...(TEMPLATE.entities as unknown[]), DELIVERY], edges: TEMPLATE.edges } }),
    ],
  });
const linkDot = (key: string): Element => {
  const found = document.querySelector(`figure.pipeline-canvas [data-dot="link"][data-box="${key}"]`);
  if (found === null) throw new Error(`no link dot on ${key}`);
  return found;
};
const putsOf = (w: World): unknown[] => w.conduit.calls.filter((c) => c.method === "PUT");

describe("editing on the pipeline canvas: items dropped and links drawn (Scenario PC)", { timeout: 30_000 }, () => {
  it("PC35: Organisation dragged onto the items' column submits the Domain model form; the new item's drawer is open and Choose is drawn on it", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    drag(item("Organisation"), box("item:2"));
    expect(own).toEqual([]);
    expect(last()).toEqual(addFormSends({ add: "item:Organisation", reads: "" }));
    const after = await post(w, last());
    expect(after.status).toBe(200);
    const added = templateOf(after.text).entities.filter((e) => !templateOf(page).entities.some((x) => x.ref === e.ref));
    expect(added).toHaveLength(1);
    const ref = (added[0] as { ref: string }).ref;
    // No choice is made for the person.
    expect(added[0]?.on_match ?? null).toBeNull();
    expect(after.text).toContain(`aria-label="Settings of ${ref}"`);
    const drawn = new RegExp(`<a class="([^"]*)"[^>]*data-key="item:3"[^>]*>\\s*<title>([^<]*)</title>`).exec(after.text);
    expect(drawn?.[1]).toContain("pipeline-canvas__box--unchosen");
    expect(decode(drawn?.[2] ?? "")).toContain("Choose: use it, or create; use it only; create");
    expect(textOf(after.text)).toContain("Choose its match");
  });

  it("PC36: Save while an item has no choice is refused in words naming the item, and nothing is sent", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    item("Organisation").click();
    const added = await post(w, last());
    const ref = templateOf(added.text).entities.at(-1)?.ref ?? "";
    await load(added.text);
    const save = document.querySelector<HTMLButtonElement>("button[name='action'][value='save']") as HTMLButtonElement;
    save.form?.requestSubmit(save);
    const before = putsOf(w).length;
    const after = await post(w, last());
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain(`Choose what happens when a record matches ${ref} before saving: use it, or create; use it only; or create.`);
    expect(putsOf(w).length).toBe(before);
  });

  it("PC37: a link drawn from Delivery to Organisation, one type allowed, submits the link form with it", async () => {
    const w = await make(withDelivery());
    await load((await w.get(EDIT)).text);
    press(linkDot("item:3"));
    expect(canvasSaid()).toBe("Link dot of delivery chosen: now choose another item's link dot, or press Escape.");
    press(linkDot("item:1"));
    expect(own).toEqual([]);
    expect(last()).toMatchObject({ action: "addlink", link_from: "delivery", link_to: "org", link_type: "SUPPLIED_BY" });
    const after = await post(w, last());
    expect(after.status).toBe(200);
    expect(templateOf(after.text).edges).toContainEqual(expect.objectContaining({ type: "SUPPLIED_BY", from: "delivery", to: "org" }));
  });

  it("PC38: two types allowed: the link form opens with From and To set, and the type is the person's to choose", async () => {
    const w = await make(withDelivery());
    await load((await w.get(EDIT)).text);
    press(linkDot("item:3"));
    press(linkDot("item:2"));
    expect(last()).toMatchObject({ action: "add", add: "link", link_from: "delivery", link_to: "depot" });
    expect(last()).not.toHaveProperty("link_type");
    const after = await post(w, last());
    expect(after.status).toBe(200);
    const radios = [...after.text.matchAll(/<input class="govuk-radios__input" id="f-link_type-[^"]*" name="link_type" type="radio" value="([^"]*)"([^>]*)>/g)];
    expect(radios.map((r) => r[1]).sort()).toEqual(["COLLECTED_FROM", "DELIVERED_TO"]);
    expect(radios.some((r) => (r[2] ?? "").includes("checked"))).toBe(false);
    expect(templateOf(after.text).edges).toHaveLength(1);
  });

  it("PC39: no type allowed: React's sentence, and nothing sent", async () => {
    const w = await make(withDelivery());
    await load((await w.get(EDIT)).text);
    press(linkDot("item:2"));
    press(linkDot("item:1"));
    expect(sent).toEqual([]);
    expect(canvasSaid()).toBe("No ontology edge type connects these two entity types.");
  });

  it("PC40: the first item added to a pipeline that writes nothing takes the drawn warning away, and says it now finishes in an item", async () => {
    const w = await make(editor({ pipelines: [supplierOrders({ row_template: { entities: [], edges: [] } })] }));
    const page = (await w.get(EDIT)).text;
    expect(page).toContain('class="pipeline-canvas__warning"');
    await load(page);
    item("Organisation").click();
    const after = await post(w, last());
    expect(after.status).toBe(200);
    expect(after.text).not.toContain('class="pipeline-canvas__warning"');
    expect(statusOf(after.text)).toBe("Added an Organisation. This pipeline now finishes in an item, so once it is saved it may be tested.");
  });

  it("PC41: an item of a type the domain model does not offer, forged, is the form's refusal, and nothing is added", async () => {
    const w = await make();
    const page = (await w.get(EDIT)).text;
    await load(page);
    item("Organisation").click();
    const after = await post(w, { ...last(), add: "item:Another_datasets_draft_type" });
    expect(after.status).toBe(422);
    expect(alertOf(after.text)).toContain("That type is not one the domain model offers.");
    expect(templateOf(after.text)).toEqual(templateOf(page));
  });

  it("PC42: the canvas's own route opens the pipeline's editor and reads nothing itself", async () => {
    const w = await make();
    const before = w.conduit.calls.length;
    const res = await w.get(`/studio/pipelines/canvas?case=${CASE_ID}&pipeline=${PIPELINE_ID}`);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/studio/pipelines?case=${CASE_ID}&pipeline=${PIPELINE_ID}&view=edit#editor`);
    expect(w.conduit.calls.length).toBe(before);
    // An address that names no pipeline, or one that is not a plain name, goes to the Pipelines page, never elsewhere.
    expect((await w.get(`/studio/pipelines/canvas?case=${CASE_ID}`)).headers["location"]).toBe(`/studio/pipelines?case=${CASE_ID}`);
    expect((await w.get("/studio/pipelines/canvas?case=..%2F..&pipeline=https%3A%2F%2Felsewhere.example")).headers["location"]).toBe("/studio/pipelines");
    // A viewer is sent on too, and the editor says why it is not drawn for them (the editor's own check).
    const viewer = await make(editor({ cases: [editorCase({ level: "viewer" })] }));
    const sentOn = (await viewer.get(`/studio/pipelines/canvas?case=${CASE_ID}&pipeline=${PIPELINE_ID}`)).headers["location"] as string;
    const page = await viewer.get(sentOn.replace(/#.*$/, ""));
    expect(page.text).not.toContain("data-editing");
    expect(page.text).not.toContain(MODULE_FILE);
  });
});

describe("the palette in four collapsible groups, with counts and tooltips (batch 1, slice 9; the design's §5.4; gaps row 30)", { timeout: 30_000 }, () => {
  const groups = (): HTMLDetailsElement[] => Array.from(document.querySelectorAll<HTMLDetailsElement>(".pipeline-palette details.pipeline-palette__group"));
  const summaryOf = (g: HTMLDetailsElement): string => g.querySelector("summary")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const formValues = (): string[] => Array.from(document.querySelectorAll<HTMLOptionElement>("#add-what option")).map((o) => o.value);

  it("PC45: four groups, each folding by its own summary and counting its items; every item of the Add form once, in its order", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const drawn = groups();
    const values = drawn.map((g) => Array.from(g.querySelectorAll<HTMLButtonElement>("button[data-add]")).map((b) => b.getAttribute("data-add") ?? ""));
    expect(drawn.map(summaryOf)).toEqual([
      `Sources (${values[0]?.length})`,
      `Transformations (${values[1]?.length})`,
      `Domain model: items (${values[2]?.length})`,
      `Domain model: links (${values[3]?.length})`,
    ]);
    expect(values.every((v) => v.length > 0)).toBe(true);
    expect(values.flat()).toEqual(formValues());
    expect(values[0]?.every((v) => v.startsWith("source:"))).toBe(true);
    expect(values[1]?.every((v) => v.startsWith("step:"))).toBe(true);
    expect(values[2]?.every((v) => v.startsWith("item:"))).toBe(true);
    expect(values[3]).toEqual(["link"]);
    expect(drawn.every((g) => g.open)).toBe(true);
  });

  it("PC46: each item has a tooltip saying what it is, read by a screen reader through the item's description, shown on focus and pointing, put away by Escape", async () => {
    const w = await make();
    await load((await w.get(EDIT)).text);
    const filter = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-palette button[data-add='step:filter']"))[0] as HTMLButtonElement;
    const tip = document.getElementById((filter.getAttribute("aria-describedby") ?? "").split(" ")[0] ?? "");
    expect(tip?.getAttribute("role")).toBe("tooltip");
    expect(tip?.textContent).toBe("Filter: keeps the rows that pass every test you set, and says how many of how many it kept.");
    expect(describedAs(filter)).toContain("keeps the rows that pass every test you set");
    const org = Array.from(document.querySelectorAll<HTMLButtonElement>(".pipeline-palette button[data-add^='item:']"))[0] as HTMLButtonElement;
    expect(document.getElementById((org.getAttribute("aria-describedby") ?? "").split(" ")[0] ?? "")?.textContent).toMatch(/^An item of the domain model: .+, a kind of .+\.$/);
    filter.focus();
    filter.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(filter.hasAttribute("data-tip-away")).toBe(true);
    filter.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    expect(filter.hasAttribute("data-tip-away")).toBe(false);
  });

  it("PC47: a group folded away stays folded when the page is drawn again; the others stay as they were", async () => {
    const w = await make();
    const html = (await w.get(EDIT)).text;
    await load(html);
    const steps = groups()[1] as HTMLDetailsElement;
    steps.open = false;
    steps.dispatchEvent(new Event("toggle"));
    const kept = Object.fromEntries(Object.keys(window.sessionStorage).map((k) => [k, window.sessionStorage.getItem(k)]));
    await load(html);
    for (const [k, v] of Object.entries(kept)) window.sessionStorage.setItem(k, v ?? "");
    vi.resetModules();
    document.querySelector(".pipeline-palette")?.remove();
    await import("../../modules/pipeline-canvas.js");
    expect(groups().map((g) => g.open)).toEqual([true, false, true, true]);
  });
});

describe("source and join boxes listing their columns (batch 1, slice 10; the design's §5.4; gaps row 32)", { timeout: 30_000 }, () => {
  const boxHtml = (html: string, key: string): string => {
    const at = html.indexOf(`data-key="${key}"`);
    if (at < 0) return "";
    return html.slice(at, html.indexOf("</a>", at));
  };
  const columnsIn = (html: string, key: string): string[] =>
    [...boxHtml(html, key).matchAll(/<text class="pipeline-canvas__column"[^>]*>([^<]*)<\/text>/g)].map((x) => decode(x[1] as string));
  const dotsIn = (html: string, key: string): number => [...boxHtml(html, key).matchAll(/<circle class="pipeline-canvas__column-dot"/g)].length;
  const SUPPLIERS_PROFILE = {
    rows_sampled: 4,
    sample_is_whole_source: true,
    values_masked: false,
    columns: [
      { name: "code", sample_size: 4, null_count: 0, distinct_count: 4, inferred_type: "string", type_confidence: 1, sample_values: [], pattern_matches: [] },
      { name: "supplier_name", sample_size: 4, null_count: 0, distinct_count: 4, inferred_type: "string", type_confidence: 1, sample_values: [], pattern_matches: [] },
    ],
    anomalies: [],
  };

  it("PC48: the pipeline's own source lists its sample's columns, a registered source its profile's, each with a column dot; one not read lists none", async () => {
    const { seedPreview, deliveryRow } = await import("../support/pipelineEditorConduit.js");
    const { seed, source } = await import("./studioSourcesConduit.js");
    const graph = JSON.parse(JSON.stringify(supplierOrders()["pipeline"])) as Graph;
    for (const n of graph.nodes) if (n.id === "suppliers") n.config = { ...n.config, source_id: "src-suppliers" };
    const me = seedPreview(
      editor({ pipelines: [supplierOrders({ pipeline: graph })], sources: [seed(source({ id: "src-suppliers", name: "Suppliers", location: "suppliers.csv" }), { profile: SUPPLIERS_PROFILE })] }),
      { rows: [deliveryRow(0)] },
    );
    const w = await make(me);
    const html = (await w.get(EDIT)).text;
    expect(columnsIn(html, "step:orders")).toEqual(["order_ref", "supplier_code", "quantity", "status"]);
    expect(dotsIn(html, "step:orders")).toBe(4);
    expect(columnsIn(html, "step:suppliers")).toEqual(["code", "supplier_name"]);
    // Without a registered source of its own, a second source's columns are not read, and none is drawn.
    const plain = await make(seedPreview(editor(), { rows: [deliveryRow(0)] }));
    expect(columnsIn((await plain.get(EDIT)).text, "step:suppliers")).toEqual([]);
  });

  it("PC49: a Join with both its sides joined lists the columns it gives; a box with more than eight says how many more, never cut silently", async () => {
    const { seedPreview, deliveryRow } = await import("../support/pipelineEditorConduit.js");
    const many = Array.from({ length: 11 }, (_, i) => `col_${i + 1}`);
    const me = seedPreview(editor(), { rows: [deliveryRow(0)], staging: { join_suppliers: { step: "join_suppliers", problems: [], columns: many, rows: [], rows_sampled: 1, values_masked: false } } });
    const w = await make(me);
    const html = (await w.get(EDIT)).text;
    expect(columnsIn(html, "step:join_suppliers")).toEqual([...many.slice(0, 8), "and 3 more columns"]);
  });

  it("PC50: the canvas's words say each box's columns, so the drawing's text equivalent holds them too", async () => {
    const { seedPreview, deliveryRow } = await import("../support/pipelineEditorConduit.js");
    const w = await make(seedPreview(editor(), { rows: [deliveryRow(0)] }));
    const html = (await w.get(EDIT)).text;
    const said = [...(/<ul class="govuk-list pipeline-canvas__said">([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1] as string));
    expect(said).toContain("Orders has the columns order_ref, supplier_code, quantity, status.");
  });
});
