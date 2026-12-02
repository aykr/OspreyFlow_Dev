/**
 * The test kit's scripts-off pass (0.7.5 foundation, slice K3): take a page's action as a browser with scripts off does.
 *
 * `submit` finds the form that holds the named submit button, sends the form's own fields as served (hidden ones, the
 * anti-forgery token among them, checked boxes and chosen options) with the test's values over them, by the form's own
 * method and action, and follows the redirect. `follow` follows a link by its words. Each fails, naming what is missing,
 * where only a script could have done it: a button of `type="button"`, a field the served form does not have, a link to
 * `#` or to `javascript:`.
 */
import { JSDOM } from "jsdom";

import { request } from "../support/http.js";
import type { OpenedPage } from "./page.js";
import { textOf } from "../support/studioWorld.js";

const MAX_REDIRECTS = 5;
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

const words = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();

function isSubmit(el: Element): boolean {
  if (el.tagName === "BUTTON") return (el.getAttribute("type") ?? "submit").toLowerCase() === "submit";
  if (el.tagName === "INPUT") return ["submit", "image"].includes((el.getAttribute("type") ?? "").toLowerCase());
  return false;
}

function label(el: Element): string {
  return el.tagName === "INPUT" ? (el.getAttribute("value") ?? "").trim() : words(el);
}

/** Every redirect followed by GET, as a browser does after a form or a 303. */
async function settle(page: OpenedPage, first: Awaited<ReturnType<ReturnType<typeof request>["get"]>>, url: string): Promise<OpenedPage> {
  let res = first;
  let at = url;
  for (let i = 0; i < MAX_REDIRECTS && res.status >= 300 && res.status < 400 && res.headers["location"]; i++) {
    const next = new URL(String(res.headers["location"]), `https://pages.test${at}`);
    at = next.pathname + next.search;
    res = await request(page.app).get(at).set("Cookie", page.cookie);
  }
  return { ...page, url: at, status: res.status, html: res.text, text: textOf(res.text), res };
}

/** Submits the form holding the submit button whose words are `form.button`, with `fields` over the form's own values. */
export async function submit(page: OpenedPage, form: { button: string }, fields: Record<string, string | string[]>): Promise<OpenedPage> {
  const dom = new JSDOM(page.html);
  try {
    const document = dom.window.document;
    const buttons = Array.from(document.querySelectorAll("button, input[type=submit], input[type=image]")).filter((b) => label(b) === form.button);
    const button = buttons.find(isSubmit);
    if (!button) throw new Error(`${page.url}: no submit button "${form.button}" works without a script (${buttons.length} button(s) of those words found)`);
    const owner = (button as HTMLButtonElement).form;
    if (!owner) throw new Error(`${page.url}: the button "${form.button}" is in no form`);
    const action = owner.getAttribute("action");
    if (action !== null && /^\s*javascript:/i.test(action)) throw new Error(`${page.url}: the form of "${form.button}" goes nowhere without a script`);
    const method = (owner.getAttribute("method") ?? "get").toLowerCase();
    const enctype = (owner.getAttribute("enctype") ?? "").toLowerCase();
    if (enctype === "multipart/form-data") throw new Error(`${page.url}: the kit does not yet send a multipart form ("${form.button}")`);

    const controls = Array.from(owner.elements) as Control[];
    const names = new Set(controls.map((c) => c.name).filter((n) => n));
    for (const name of Object.keys(fields)) {
      if (!names.has(name)) throw new Error(`${page.url}: the form of "${form.button}" has no field "${name}"`);
    }
    const body = new URLSearchParams();
    for (const c of controls) {
      if (!c.name || c.name in fields || c.disabled) continue;
      if (c.tagName === "BUTTON" || (c.tagName === "INPUT" && ["submit", "image", "button", "reset", "file"].includes((c as HTMLInputElement).type))) continue;
      if (c.tagName === "INPUT" && ["checkbox", "radio"].includes((c as HTMLInputElement).type) && !(c as HTMLInputElement).checked) continue;
      if (c.tagName === "SELECT") {
        for (const o of Array.from((c as HTMLSelectElement).selectedOptions)) body.append(c.name, o.value);
        continue;
      }
      body.append(c.name, c.value);
    }
    for (const [name, value] of Object.entries(fields)) for (const v of Array.isArray(value) ? value : [value]) body.append(name, v);
    const pressed = button as HTMLButtonElement;
    if (pressed.name) body.append(pressed.name, pressed.value);

    const target = new URL(action || page.url, `https://pages.test${page.url}`);
    const at = target.pathname + target.search;
    if (method === "get") {
      const query = new URL(target);
      query.search = body.toString();
      const res = await request(page.app).get(query.pathname + query.search).set("Cookie", page.cookie);
      return settle(page, res, query.pathname + query.search);
    }
    const res = await request(page.app).post(at).set("Cookie", page.cookie).type("form").send(body.toString());
    return settle(page, res, at);
  } finally {
    dom.window.close();
  }
}

/** Follows the link whose words are `linkWords`. */
export async function follow(page: OpenedPage, linkWords: string): Promise<OpenedPage> {
  const dom = new JSDOM(page.html);
  try {
    const links = Array.from(dom.window.document.querySelectorAll("a")).filter((a) => words(a) === linkWords);
    if (links.length === 0) throw new Error(`${page.url}: no link "${linkWords}"`);
    const href = links[0]?.getAttribute("href") ?? "";
    if (href === "" || href.startsWith("#") || /^\s*javascript:/i.test(href)) throw new Error(`${page.url}: the link "${linkWords}" goes nowhere without a script`);
    const target = new URL(href, `https://pages.test${page.url}`);
    if (target.host !== "pages.test") throw new Error(`${page.url}: the link "${linkWords}" leaves the service (${target.host})`);
    const res = await request(page.app).get(target.pathname + target.search).set("Cookie", page.cookie);
    return settle(page, res, target.pathname + target.search);
  } finally {
    dom.window.close();
  }
}
