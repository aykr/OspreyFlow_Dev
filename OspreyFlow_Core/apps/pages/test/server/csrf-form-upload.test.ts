/**
 * The anti-forgery boundary of a browser's form upload, at both of its call sites (slice GG3e; the owner's answer of 29 November 2026 to
 * GG3e's question 3, (a), and its conditions). The `/v1` forwarder (`forward.ts`) and the document page's server half (`document.ts`)
 * both read a `multipart/form-data` post with one shared function, `translateFormUpload` (`formUpload.ts`): this file sends each the
 * same forms, through the real service, and holds both to the same rules.
 *
 *  - the token is the form's FIRST part and right, or the post is refused 403 and nothing reaches the Conduit (no field is taken and no
 *    byte of a file is read without it): missing, wrong, after a field, after the file;
 *  - the token is never sent on: not in the query, not in the body;
 *  - every field comes before the file: one after it is refused, and no whole upload reaches the Conduit;
 *  - a declared length over the upload cap is refused 413 before the body is read, and the Conduit is not contacted;
 *  - the forwarder translates a form for the Conduit's upload routes only (the one allow-list): any other is 415, and 403 first while the
 *    token is still to be checked.
 *
 * `forward.test.ts` and `csrf.test.ts` are unchanged by GG3e. A planted fault in `translateFormUpload` turns `forward.test.ts` red for
 * most of these rules, but not for the token in a later part nor for the declared length; `csrf.test.ts` never reaches the function (it
 * sends no multipart body and no `/v1` path). This file is the one that is red for every one of them (the report's plant table).
 * Every file is synthetic (rule 9). Every port is a free one (port 0).
 */
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { CSRF_REFUSED } from "../../server/csrf.js";
import { FORM_UPLOAD_WORDS } from "../../server/formUpload.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { documentConduit } from "../govuk/documentConduit.js";
import type { DocumentConduit, Reader } from "../govuk/documentConduit.js";

const UNIT = "harbour-unit";
const CASE = "c-harbour";
const BOUNDARY = "----synthetic-boundary-c5e1";
const CAP = 64 * 1024;

const conduits: DocumentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world() {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 1 };
  const conduit = await documentConduit({ readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], documents: [] });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: CAP, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const csrf = csrfFromPage((await request(app).get("/").set("Cookie", cookie)).text);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf };
}

type Part = { name: string; value: string } | { name: string; filename: string; data: Buffer };
function body(parts: readonly Part[]): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${BOUNDARY}\r\n`));
    if ("filename" in part) chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: image/png\r\n\r\n`), part.data, Buffer.from("\r\n"));
    else chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`));
  }
  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(chunks);
}

/** The two call sites: where each posts the same form. */
const SITES = {
  forwarder: `/v1/investigations/${CASE}/documents`,
  page: `/cases/document?case=${CASE}`,
} as const;
type Site = keyof typeof SITES;

const file: Part = { name: "file", filename: "gate.png", data: Buffer.alloc(1024, 0x5a) };
const marking: Part = { name: "classification", value: "OFFICIAL" };
const legal: Part = { name: "legal_basis", value: "Synthetic: a made-up power, for this test alone" };
const token = (value: string): Part => ({ name: "_csrf", value });

async function send(site: Site, parts: readonly Part[], declared?: number) {
  const w = await world();
  const payload = body(parts.map((p) => ("value" in p && p.name === "_csrf" && p.value === "@session" ? token(w.csrf) : p)));
  let r = request(w.app).post(SITES[site]).set("Cookie", w.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`);
  if (declared !== undefined) r = r.set("Content-Length", String(declared));
  const res = await r.send(declared !== undefined ? payload.subarray(0, Math.min(payload.length, 300)) : payload).catch((error: unknown) => ({ status: -1, text: String(error), headers: {} as Record<string, string> }));
  return { res, w };
}

/** What a refusal of `status` at `site` must look like, and that nothing whole reached the Conduit. */
function refusedProblems(site: Site, res: { status: number; text: string }, status: number, words: string, conduit: DocumentConduit, contacted: boolean): string[] {
  const found: string[] = [];
  if (res.status !== status) found.push(`${site} answered ${res.status}, not ${status}`);
  if (!res.text.replace(/&#39;/g, "'").includes(words)) found.push(`${site} did not say ${JSON.stringify(words)}`);
  if (conduit.uploads.some((u) => u.complete)) found.push(`${site} let a whole upload reach the Conduit`);
  if (!contacted && conduit.uploads.length > 0) found.push(`${site} contacted the Conduit`);
  return found;
}

describe.each(Object.keys(SITES) as Site[])("a form upload through the %s: one reader, one boundary", (site) => {
  it("the token is required, as the form's first part, and right: else 403 and nothing reaches the Conduit", async () => {
    for (const [label, parts] of [
      ["no token", [marking, legal, file]],
      ["a wrong token", [token("not-the-session-token"), marking, legal, file]],
      ["the token after a field", [marking, token("@session"), legal, file]],
      ["the token after the file", [marking, legal, file, token("@session")]],
    ] as const) {
      const { res, w } = await send(site, parts);
      const words = site === "forwarder" ? CSRF_REFUSED : "This request could not be checked, so it was not carried out.";
      expect(refusedProblems(site, res, 403, words, w.conduit, false), label).toEqual([]);
    }
  });

  it("the token is never sent on, and a whole form arrives as the file's bytes", async () => {
    const { res, w } = await send(site, [token("@session"), marking, legal, file]);
    expect(res.status).toBe(site === "forwarder" ? 200 : 303);
    const up = w.conduit.uploads[0];
    expect(up?.complete).toBe(true);
    expect(up?.bytes).toBe(1024);
    expect([...(up?.query.keys() ?? [])].sort()).toEqual(["classification", "legal_basis", "name"]);
    expect(up?.url).not.toContain(w.csrf);
    expect(up?.headers["x-csrf-token"]).toBeUndefined();
  });

  it("every field before the file: one after it is refused, and no whole upload reaches the Conduit", async () => {
    const { res, w } = await send(site, [token("@session"), marking, legal, file, { name: "legal_basis", value: "late" }]);
    expect(refusedProblems(site, res, 422, FORM_UPLOAD_WORDS.fieldsFirst, w.conduit, true)).toEqual([]);
  });

  it("a declared length over the cap is 413 before the body is read, and the Conduit is not contacted", async () => {
    const { res, w } = await send(site, [token("@session"), marking, legal, file], CAP + 2 * 1024 * 1024);
    expect(refusedProblems(site, res, 413, "That file is larger than the upload limit.", w.conduit, false)).toEqual([]);
  });
});

describe("the one allow-list", () => {
  it("the forwarder translates a form for the Conduit's upload routes only: any other is 415, or 403 while the token is unchecked", async () => {
    const w = await world();
    const elsewhere = `/v1/investigations/${CASE}/sites`;
    const withToken = await request(w.app).post(elsewhere).set("Cookie", w.cookie).set("X-CSRF-Token", w.csrf).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(body([marking, file]));
    expect(withToken.status).toBe(415);
    const unchecked = await request(w.app).post(elsewhere).set("Cookie", w.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(body([token(w.csrf), marking, file]));
    expect(unchecked.status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });
});
