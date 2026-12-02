/**
 * Sends a page's multipart form as a browser with scripts off does (0.7.5 batch 6): the kit's `submit` (`test/kit/scriptsOff.ts`, a
 * foundation file no batch edits) refuses a multipart form in words, and the site plan's upload is one. The form's own fields go first,
 * in the order served (so the anti-forgery token is the first part, as `upload.ts` requires), then the test's values over them, then the
 * file. The answer is returned as sent, not followed, so a test can read a `303`'s address.
 */
import { JSDOM } from "jsdom";

import type { OpenedPage } from "../../kit/page.js";
import { request } from "../../support/http.js";

export async function submitUpload(page: OpenedPage, button: string, fields: Record<string, string>, file?: { field: string; name: string; data: Buffer }): Promise<{ status: number; html: string; location: string | undefined }> {
  const dom = new JSDOM(page.html);
  try {
    const pressed = Array.from(dom.window.document.querySelectorAll("button")).find((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim() === button);
    const form = pressed?.form;
    if (!form) throw new Error(`${page.url}: no button "${button}" in a form`);
    if ((form.getAttribute("enctype") ?? "").toLowerCase() !== "multipart/form-data") throw new Error(`${page.url}: the form of "${button}" is not multipart`);
    let req = request(page.app).post(form.getAttribute("action") ?? page.url).set("Cookie", page.cookie);
    for (const el of Array.from(form.elements) as HTMLInputElement[]) {
      if (!el.name || el.type === "file" || el.tagName === "BUTTON" || el.name in fields) continue;
      if ((el.type === "radio" || el.type === "checkbox") && !el.checked) continue;
      req = req.field(el.name, el.value);
    }
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    if (file) req = req.attach(file.field, file.data, { filename: file.name, contentType: "image/png" });
    const res = await req;
    return { status: res.status, html: res.text, location: typeof res.headers["location"] === "string" ? res.headers["location"] : undefined };
  } finally {
    dom.window.close();
  }
}
