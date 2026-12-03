/**
 * Sends a page's multipart form as a browser with scripts off does (0.7.5 batch 6): the kit's `submit` (`test/kit/scriptsOff.ts`, a
 * foundation file no batch edits) refuses a multipart form in words, and the site plan's upload is one. The form's own fields go first,
 * in the order served (so the anti-forgery token is the first part, as `upload.ts` requires), then the test's values over them, then
 * every file field. A file field with no file chosen goes as a browser sends it, an empty part with `filename=""` (built here by hand:
 * `form-data`, under supertest, leaves an empty file name out, which no browser does). The answer is returned as sent, not followed,
 * so a test can read a `303`'s address.
 */
import { randomBytes } from "node:crypto";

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
    const boundary = `----batch6${randomBytes(8).toString("hex")}`;
    const parts: Buffer[] = [];
    const field = (name: string, value: string): void => {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8"));
    };
    for (const el of Array.from(form.elements) as HTMLInputElement[]) {
      if (!el.name || el.type === "file" || el.tagName === "BUTTON" || el.name in fields) continue;
      if ((el.type === "radio" || el.type === "checkbox") && !el.checked) continue;
      field(el.name, el.value);
    }
    for (const [name, value] of Object.entries(fields)) field(name, value);
    for (const input of Array.from(form.querySelectorAll("input[type='file']")) as HTMLInputElement[]) {
      const chosen = file !== undefined && input.name === file.field ? file : { name: "", data: Buffer.alloc(0) };
      const type = chosen.name === "" ? "application/octet-stream" : "image/png";
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${input.name}"; filename="${chosen.name}"\r\nContent-Type: ${type}\r\n\r\n`, "utf8"), chosen.data, Buffer.from("\r\n"));
    }
    parts.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));
    const res = await request(page.app)
      .post(form.getAttribute("action") ?? page.url)
      .set("Cookie", page.cookie)
      .set("Content-Type", `multipart/form-data; boundary=${boundary}`)
      .send(Buffer.concat(parts));
    return { status: res.status, html: res.text, location: typeof res.headers["location"] === "string" ? res.headers["location"] : undefined };
  } finally {
    dom.window.close();
  }
}
