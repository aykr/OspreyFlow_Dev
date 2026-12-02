/**
 * Adding a file to a case on the GOV.UK tree, scripts off (slice GG3e; FUNCTIONS row `documents`; Scenario DR's adding rows, DR21 to
 * DR36, of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/test_govuk_document_scenario.py` holds the rows and this
 * file in step.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list, the real shared form translation
 * (`server/formUpload.ts`, which the `/v1` forwarder also calls), and a fixture Conduit that refuses what the real upload route refuses,
 * in its order (`documentConduit.ts`). Every file is synthetic (rule 9).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the form's body sent on as it came, another name, a field missing from the query, no 303 to the new document        -> DR21
 *  - the file held in the page's memory                                                                                    -> DR22
 *  - the token checked after the file, or in any part but the first                                                        -> DR23
 *  - a field after the file read and dropped, two files sent, a field the form has not sent on                             -> DR24
 *  - the cap checked after the stream                                                                                      -> DR25
 *  - a kind the reader cannot show said in the Conduit's words, or the name changed on the way                             -> DR26
 *  - the whole scheme offered, a marking chosen for the person                                                             -> DR27
 *  - a marking refusal shown raw, the legal basis lost                                                                     -> DR28
 *  - an empty legal basis sent on                                                                                          -> DR29
 *  - the 409s said by their status alone                                                                                   -> DR30
 *  - a refusal said in words that tell the case apart, a link offered to a Viewer                                          -> DR31
 *  - the browser's cookie, token or headers sent on                                                                        -> DR32
 *  - a 303 with no new document, a failure said as a success                                                               -> DR33
 *  - a fixture that accepts what the route refuses                                                                         -> DR34
 *  - a form not whole with scripts off, a stop out of order                                                                -> DR35
 *  - a second reader or a second list of upload routes                                                                     -> DR36
 */
import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import type { Express } from "express";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { FORM_UPLOAD_WORDS, UPLOAD_ROUTES } from "../../server/formUpload.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { readUploadForm } from "../../server/upload.js";
import { ADD_WORDS } from "../../server/views/documentWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { FRAME_READS } from "../support/frameRead.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { casesConduit } from "./casesConduit.js";
import {
  BAD_NAME_WORDS,
  CEILING,
  COMPOSITE_WORDS,
  EXTRACT_REFUSAL,
  LEVEL_TOO_LOW,
  NOT_FOUND_CASE,
  SCHEME,
  TYPE_WORDS,
  UPLOAD_LIMIT_WORDS,
  documentConduit,
} from "./documentConduit.js";
import type { Case, Doc, DocumentConduit, DocumentConduitOptions, Reader, Upload } from "./documentConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/document";
const NOWHERE = "/nothing-is-served-here";
const UNIT = "harbour-unit";
const CASE = "c-harbour";
const formOf = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}&add=1`;
const postOf = (caseId: string): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const LEGAL = "Synthetic: section 99 of a made-up Act, for this test alone";

// ------------------------------------------------------------------------------------------------ the world (synthetic, rule 9)

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

const CASES: Case[] = [
  { id: CASE, owning_unit: UNIT },
  { id: "c-ferry", owning_unit: UNIT },
  { id: "c-mixed", owning_unit: UNIT, reads: "composite" },
  { id: "c-drawn", owning_unit: UNIT, reads: "drawn" },
  { id: "c-away", owning_unit: "other-unit" },
];
const LEVELS: Reader["levels"] = { [CASE]: "editor", "c-ferry": "viewer", "c-mixed": "author", "c-drawn": "editor", "c-away": "author" };
/** OFFICIAL-SENSITIVE: the scheme's second marking. */
const CLEARANCE = 1;

interface World {
  app: Express;
  conduit: DocumentConduit;
  fixture: DocumentConduitOptions;
  reader: Reader;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<DocumentConduitOptions, "readers">> {
  rights?: string[];
  levels?: Reader["levels"];
  conduitUrl?: string;
  uploadMaxBytes?: number;
  timeoutSeconds?: number;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate", "extract_files"], levels: options.levels ?? LEVELS, clearance: CLEARANCE };
  const { rights: _r, levels: _l, conduitUrl: _c, uploadMaxBytes: _u, timeoutSeconds: _t, ...answers } = options;
  const fixture: DocumentConduitOptions = { readers: [reader], cases: options.cases ?? CASES, documents: options.documents ?? [], ...answers };
  const conduit = await documentConduit(fixture);
  stops.push(() => conduit.stop());
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: options.uploadMaxBytes ?? 8 * 1024 * 1024, upstreamTimeoutSeconds: options.timeoutSeconds ?? 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, fixture, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);

// ------------------------------------------------------------------------------------------------ a form, as a browser sends one

const BOUNDARY = "----synthetic-boundary-7f3a";
type Part = { name: string; value: string } | { name: string; filename: string; data: Buffer; type?: string };

/** A `multipart/form-data` body, its parts in the order given (a browser sends them in the form's order). */
function formBody(parts: readonly Part[]): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${BOUNDARY}\r\n`));
    if ("filename" in part) {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\nContent-Type: ${part.type ?? "application/octet-stream"}\r\n\r\n`));
      chunks.push(part.data, Buffer.from("\r\n"));
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`));
    }
  }
  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(chunks);
}

/** A synthetic PNG of `size` bytes: a PNG's signature, then a fixed pattern. */
const pngOf = (size: number): Buffer => {
  const data = Buffer.alloc(size, 0x5a);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  return data;
};

/** The form the page draws, filled in: the token first, then the marking, the legal basis and the file. */
const filled = (w: World, file: { filename: string; data: Buffer } | undefined, over: { classification?: string; legal?: string } = {}): Part[] => [
  { name: "_csrf", value: w.csrf },
  ...(over.classification === "" ? [] : [{ name: "classification", value: over.classification ?? "OFFICIAL" }]),
  { name: "legal_basis", value: over.legal ?? LEGAL },
  { name: "file", filename: file?.filename ?? "", data: file?.data ?? Buffer.alloc(0) },
];

const post = (w: World, parts: readonly Part[], caseId = CASE) =>
  request(w.app).post(postOf(caseId)).set("Cookie", w.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(formBody(parts));

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => textOf(mainOf(html));

/** What the refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : ["the refusal is not the page of a path nothing serves"];

/** The add form as drawn: its action, its fields in order, the markings offered and which is chosen, the legal basis's value. */
function formOn(html: string): { action: string | undefined; enctype: string | undefined; fields: string[]; markings: { value: string; checked: boolean }[]; legal: string | undefined } | undefined {
  const found = /<form\b([^>]*)>([\s\S]*?)<\/form>/g;
  for (const m of mainOf(html).matchAll(found)) {
    const attrs = m[1] as string;
    if (attr(attrs, "enctype") !== "multipart/form-data") continue;
    const inner = m[2] as string;
    const inputs = [...inner.matchAll(/<(input|button)\b([^>]*)>/g)].map((i) => ({ tag: i[1] as string, attrs: i[2] as string }));
    return {
      action: attr(attrs, "action") === undefined ? undefined : unescape(attr(attrs, "action") as string),
      enctype: attr(attrs, "enctype"),
      fields: inputs.filter((i) => i.tag === "input").map((i) => attr(i.attrs, "name") ?? ""),
      markings: inputs.filter((i) => attr(i.attrs, "name") === "classification").map((i) => ({ value: attr(i.attrs, "value") ?? "", checked: /\schecked\b/.test(i.attrs) })),
      legal: inputs.find((i) => attr(i.attrs, "name") === "legal_basis")?.attrs.match(/\svalue="([^"]*)"/)?.[1],
    };
  }
  return undefined;
}

/** The error summary's lines and where each links. */
const summaryOf = (html: string): { text: string; href: string | undefined }[] =>
  [...(/<div role="alert"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => ({
    text: textOf(m[1] as string),
    href: /href="([^"]*)"/.exec(m[1] as string)?.[1],
  }));

/** Every fault in what reached the Conduit for one upload against the file sent (DR21): the body is the file's bytes, whole, and the
 * query is the form's fields and the file's own name, and nothing else. */
function uploadProblems(uploads: readonly Upload[], file: { filename: string; data: Buffer }, classification: string, legal: string): string[] {
  const found: string[] = [];
  if (uploads.length !== 1) return [`the Conduit was sent ${uploads.length} uploads, not one`];
  const up = uploads[0] as Upload;
  if (!up.complete) found.push("the upload did not arrive whole");
  if (up.bytes !== file.data.length) found.push(`the Conduit got ${up.bytes} bytes, the file has ${file.data.length}`);
  const keys = [...up.query.keys()].sort();
  if (JSON.stringify(keys) !== JSON.stringify(["classification", "legal_basis", "name"])) found.push(`the query names ${JSON.stringify(keys)}`);
  if (up.query.get("name") !== file.filename) found.push(`the name sent is ${JSON.stringify(up.query.get("name"))}, not the file's own`);
  if (up.query.get("classification") !== classification) found.push("the marking sent is not the one chosen");
  if (up.query.get("legal_basis") !== legal) found.push("the legal basis sent is not the one given");
  if (up.headers["content-type"] !== "application/octet-stream") found.push(`the body was sent as ${String(up.headers["content-type"])}`);
  return found;
}

/** Nothing of the browser's at the Conduit (DR32). */
function headerProblems(up: Upload, token: string, csrf: string): string[] {
  const found: string[] = [];
  if (up.headers["authorization"] !== `Bearer ${token}`) found.push("the call is not the person's");
  for (const name of ["cookie", "origin", "referer", "x-csrf-token", "x-forwarded-for", "user-agent-of-the-browser"]) if (up.headers[name] !== undefined) found.push(`the browser's ${name} was sent on`);
  if (up.url.includes(csrf) || up.url.includes("_csrf")) found.push("the anti-forgery token was sent on");
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("adding a file to a case, on the GOV.UK tree, scripts off (scenario DR, rows DR21 to DR36)", () => {
  it("DR21: one file, its marking and legal basis: the raw bytes to the route with the fields as the query; a 303 to the new document", async () => {
    const w = await world();
    const form = await getAs(w, formOf(CASE));
    expect(form.status).toBe(200);
    expect(formOn(form.text)?.action).toBe(postOf(CASE));
    expect(formOn(form.text)?.fields).toEqual(["_csrf", "classification", "classification", "legal_basis", "file"]);
    w.conduit.calls.splice(0);
    const file = { filename: "harbour-gate.png", data: pngOf(3 * 1024 * 1024) };
    const res = await post(w, filled(w, file));
    expect(res.status).toBe(303);
    expect(uploadProblems(w.conduit.uploads, file, "OFFICIAL", LEGAL)).toEqual([]);
    const kept = w.fixture.documents.find((d) => d.title === file.filename) as Doc;
    expect(res.headers["location"]).toBe(`${PATH}?case=${CASE}&document=${encodeURIComponent(kept.id)}`);
    expect(Buffer.compare(kept.file?.bytes ?? Buffer.alloc(0), file.data)).toBe(0);
    const reader = await getAs(w, res.headers["location"] as string);
    expect(reader.status).toBe(200);
    expect(mainOf(reader.text)).toContain(`<p role="status">${ADD_WORDS.added}</p>`);
    expect(ADD_WORDS.added).toBe("The file was added to the case.");
    // Said once.
    expect(mainOf((await getAs(w, res.headers["location"] as string)).text)).not.toContain(ADD_WORDS.added);
    // The multipart body sent on as it came is seen: the Conduit's byte count is the form's, not the file's.
    const asItCame: Upload = { ...(w.conduit.uploads[0] as Upload), bytes: formBody(filled(w, file)).length };
    expect(uploadProblems([asItCame], file, "OFFICIAL", LEGAL)).not.toEqual([]);
  });

  it("DR22: a 200 MB file passes through, and the page's server half does not hold it", async () => {
    const SIZE = 200 * 1024 * 1024;
    const w = await world({ uploadMaxBytes: 256 * 1024 * 1024, max_upload_bytes: 256 * 1024 * 1024 });
    const growth = await memoryGrowthOf(w.app, postOf(CASE), w.cookie, w.csrf, SIZE);
    expect(w.conduit.uploads[0]?.bytes).toBe(SIZE);
    expect(w.conduit.uploads[0]?.complete).toBe(true);
    expect(growth.status).toBe(303);
    expect(growth.bytes, `grew by ${Math.round(growth.bytes / 1e6)} MB`).toBeLessThan(64 * 1024 * 1024);
    // The check fails for a server that holds the file (readUploadForm, the Studio's reader, in the page's place).
    const holding = express();
    holding.use((req, _res, next) => {
      (req as unknown as { session: unknown }).session = { auth: { csrfToken: "held-token" } };
      next();
    });
    holding.post(postOf(CASE).split("?")[0] as string, (req, res) => {
      readUploadForm(req, { auth: { csrfToken: "held-token" } as never, maxBytes: 256 * 1024 * 1024, maxFiles: 1, stallMs: 60_000, tooLarge: "x", tooMany: "y" })
        .then(() => res.status(303).end())
        .catch(() => res.status(500).end());
    });
    const held = await memoryGrowthOf(holding, postOf(CASE), "", "held-token", SIZE);
    expect(held.bytes, `grew by ${Math.round(held.bytes / 1e6)} MB`).toBeGreaterThan(150 * 1024 * 1024);
  }, 180_000);

  it("DR23: a token missing, wrong or not the first part is refused 403 before a byte of the file is read, and nothing is sent", async () => {
    const w = await world();
    const file = { filename: "gate.png", data: pngOf(64 * 1024) };
    const form = filled(w, file);
    const cases: [string, Part[]][] = [
      ["no token", form.slice(1)],
      ["another token", [{ name: "_csrf", value: "not-the-session-token" }, ...form.slice(1)]],
      ["the token after a field", [form[1] as Part, form[0] as Part, ...form.slice(2)]],
      ["the token after the file", [...form.slice(1), form[0] as Part]],
    ];
    for (const [label, parts] of cases) {
      const res = await post(w, parts);
      expect(res.status, label).toBe(403);
      expect(mainText(res.text), label).toContain("This request could not be checked, so it was not carried out.");
      expect(w.conduit.uploads, label).toEqual([]);
    }
    // The token in the header and none in the form: taken.
    const header = await request(w.app).post(postOf(CASE)).set("Cookie", w.cookie).set("X-CSRF-Token", w.csrf).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(formBody(form.slice(1)));
    expect(header.status).toBe(303);
    expect(w.conduit.uploads.filter((u) => u.complete)).toHaveLength(1);
  });

  it("DR24: a field after the file, two files, or a field the form has not are refused in words, and no whole upload reaches the Conduit", async () => {
    const w = await world();
    const file = { filename: "gate.png", data: pngOf(64 * 1024) };
    const form = filled(w, file);
    // Every field before the file, and one more after it.
    const after = await post(w, [...form, { name: "legal_basis", value: "a second basis" }]);
    expect(after.status).toBe(422);
    expect(mainText(after.text)).toContain(FORM_UPLOAD_WORDS.fieldsFirst);
    const two = await post(w, [...form, { name: "file", filename: "second.png", data: pngOf(1024) }]);
    expect(two.status).toBe(422);
    expect(mainText(two.text)).toContain(FORM_UPLOAD_WORDS.oneFile);
    expect(w.conduit.uploads.filter((u) => u.complete)).toEqual([]);
    expect(w.fixture.documents).toEqual([]);
    for (const extra of ["holder", "handling_code", "name"]) {
      const res = await post(w, [form[0] as Part, form[1] as Part, form[2] as Part, { name: extra, value: "n-somebody" }, form[3] as Part]);
      expect(res.status, extra).toBe(422);
      expect(mainText(res.text), extra).toContain(FORM_UPLOAD_WORDS.unreadable);
    }
    expect(w.conduit.uploads.filter((u) => u.complete)).toEqual([]);
  });

  it("DR25: a declared length over the cap is 413 before the body is read, the Conduit not called; a stream past it is 413 as it goes", async () => {
    const w = await world({ uploadMaxBytes: 1024 * 1024 });
    // Declared at 3 MB; only the form's first parts are sent, and the answer comes before the rest would be read.
    const start = formBody(filled(w, { filename: "big.png", data: Buffer.alloc(0) })).subarray(0, 400);
    const res = await declaredPost(w.app, postOf(CASE), w.cookie, start, 3 * 1024 * 1024);
    expect(res.status).toBe(413);
    expect(mainText(res.text)).toContain(UPLOAD_LIMIT_WORDS);
    expect(w.conduit.uploads).toEqual([]);
    // (Refused before a field is read, so there is no legal basis to keep: the form is drawn empty.)
    expect(formOn(res.text)?.legal).toBe("");
    // No declared length: cut as it streams, with the fields read and kept.
    const streamed = await chunkedPost(w.app, postOf(CASE), w.cookie, formBody(filled(w, { filename: "big.png", data: pngOf(2 * 1024 * 1024) })));
    expect(streamed.status).toBe(413);
    expect(streamed.text).toContain(UPLOAD_LIMIT_WORDS);
    expect(formOn(streamed.text)?.legal).toBe(LEGAL);
    expect(w.conduit.uploads.filter((u) => u.complete)).toEqual([]);
  });

  it("DR26: an .html, an .svg and a .pdf are refused by the route and said in the page's words, under the file's own name; nothing kept", async () => {
    const w = await world();
    for (const filename of ["notes.html", "map.svg", "statement.pdf"]) {
      w.conduit.uploads.splice(0);
      const res = await post(w, filled(w, { filename, data: Buffer.from("<synthetic/>") }));
      expect(res.status, filename).toBe(415);
      expect(mainText(res.text), filename).toContain(ADD_WORDS.kind);
      expect(mainText(res.text), filename).not.toContain(TYPE_WORDS);
      expect(w.conduit.uploads[0]?.query.get("name"), filename).toBe(filename);
    }
    expect(ADD_WORDS.kind).toBe("Add an image, a film or a .txt file");
    expect(w.fixture.documents).toEqual([]);
  });

  it("DR27: the markings offered are the scheme's at or below the reader's clearance, in its order, none chosen; no handling code", async () => {
    const w = await world();
    const res = await getAs(w, formOf(CASE));
    expect(formOn(res.text)?.markings).toEqual([
      { value: "OFFICIAL", checked: false },
      { value: "OFFICIAL-SENSITIVE", checked: false },
    ]);
    expect(SCHEME.slice(0, CLEARANCE + 1)).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    expect(mainOf(res.text)).not.toContain("handling_code");
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`).sort()).toEqual(["GET /v1/handling-scheme", "GET /v1/investigations", "GET /v1/me", "GET /v1/me/rights", ...FRAME_READS].sort());
    // The full scheme offered is seen.
    const whole = res.text.replace('value="OFFICIAL-SENSITIVE">', 'value="OFFICIAL-SENSITIVE"><input type="radio" name="classification" value="SECRET">');
    expect(formOn(whole)?.markings.map((m) => m.value)).not.toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
  });

  it("DR28: a marking above the reader, or above the deployment, posted by hand is the route's refusal in words, the legal basis kept", async () => {
    const w = await world();
    const file = { filename: "gate.png", data: pngOf(1024) };
    const above = await post(w, filled(w, file, { classification: "SECRET" }));
    expect(above.status).toBe(422);
    expect(mainText(above.text)).toContain(ADD_WORDS.marking);
    expect(mainText(above.text)).not.toContain("could not read yourself");
    expect(formOn(above.text)?.legal).toBe(LEGAL);
    const ceiling = await post(w, filled(w, file, { classification: "TOP SECRET" }));
    expect(ceiling.status).toBe(422);
    expect(mainText(ceiling.text)).toContain(ADD_WORDS.ceiling);
    expect(mainText(ceiling.text)).not.toContain(CEILING);
    expect(formOn(ceiling.text)?.legal).toBe(LEGAL);
    expect(w.fixture.documents).toEqual([]);
  });

  it("DR29: no legal basis, no marking, no file: the error summary, each linked to its field, and nothing is sent", async () => {
    const w = await world();
    const res = await post(w, filled(w, undefined, { classification: "", legal: "   " }));
    expect(res.status).toBe(422);
    expect(summaryOf(res.text)).toEqual([
      { text: ADD_WORDS.needMarking, href: "#marking" },
      { text: ADD_WORDS.needLegal, href: "#legal-basis" },
      { text: ADD_WORDS.needFile, href: "#file-to-add" },
    ]);
    expect(w.conduit.uploads).toEqual([]);
    const legalOnly = await post(w, filled(w, { filename: "gate.png", data: pngOf(1024) }, { legal: "" }));
    expect(summaryOf(legalOnly.text)).toEqual([{ text: ADD_WORDS.needLegal, href: "#legal-basis" }]);
    expect(w.conduit.uploads).toEqual([]);
  });

  it("DR30: a combined dataset, a drawn one, a full working set and another 409 are each said apart", async () => {
    const file = { filename: "gate.png", data: pngOf(1024) };
    const w = await world();
    const mixed = await post(w, filled(w, file), "c-mixed");
    expect(mixed.status).toBe(409);
    expect(mainText(mixed.text)).toContain(ADD_WORDS.composite);
    expect(mainText(mixed.text)).not.toContain(COMPOSITE_WORDS);
    const drawn = await post(w, filled(w, file), "c-drawn");
    expect(mainText(drawn.text)).toContain(ADD_WORDS.drawn);
    w.fixture.upload_answer = { status: 409, body: { error: "limit_exceeded", cap_kind: "nodes", cap: 5000, would_be: 5001, options: ["save_as_view", "filter", "promote_to_batch"] } };
    const full = await post(w, filled(w, file));
    expect(mainText(full.text)).toContain(ADD_WORDS.limit);
    w.fixture.upload_answer = { status: 409, body: { detail: "A file with that name is already here." } };
    const named = await post(w, filled(w, file));
    expect(mainText(named.text)).toContain("A file with that name is already here.");
    const said = [mixed, drawn, full, named].map((r) => summaryOf(r.text)[0]?.text);
    expect(new Set(said).size).toBe(4);
  });

  it("DR31: a Viewer and another unit's case: no link and no form, a hand post the 404 page; without extract_files, the right in words", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    const file = { filename: "gate.png", data: pngOf(1024) };
    for (const caseId of ["c-ferry", "c-away", "c-nobody"]) {
      expect(refusalProblems(await getAs(w, formOf(caseId)), unknown), caseId).toEqual([]);
      expect(refusalProblems(await post(w, filled(w, file), caseId), unknown), caseId).toEqual([]);
    }
    // Without extract_files: since 0.7.5 (REQ-044, slice D1) the form and the route's 403 right_required name the right (a 403), never
    // "Page not found"; it is true of the person whatever the case. document-ux.test.ts DX3 holds the words.
    const unrighted = await world({ rights: ["investigate"] });
    for (const res of [await getAs(unrighted, formOf(CASE)), await post(unrighted, filled(unrighted, file))]) {
      expect(res.status).toBe(403);
      expect(mainText(res.text)).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", ADD_WORDS.rightDoing));
      expect(mainText(res.text)).not.toContain("Page not found");
    }
    expect(unrighted.fixture.documents).toEqual([]);
    // The query of the form's address: a document beside add, add other than 1, add twice: the 404 page, nothing asked.
    for (const query of [`?case=${CASE}&add=2`, `?case=${CASE}&add=1&add=1`, `?case=${CASE}&add=1&document=d-1`, "?add=1"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, `${PATH}${query}`), unknown), query).toEqual([]);
      expect(w.conduit.calls, query).toEqual([]);
    }
    // A post that is not a multipart form, and a post with a query other than the case alone: the 404 page.
    const plain = await request(w.app).post(postOf(CASE)).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf });
    expect(refusalProblems(plain, unknown)).toEqual([]);
    expect(refusalProblems(await request(w.app).post(`${postOf(CASE)}&document=d-1`).set("Cookie", w.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(formBody(filled(w, file))), unknown)).toEqual([]);
    // The case page offers the link to an Editor holding extract_files, and to no one else (GR1a's page, its own fixture).
    expect(await addLinkOffered(["investigate", "extract_files"], "editor")).toBe(true);
    expect(await addLinkOffered(["investigate", "extract_files"], "viewer")).toBe(false);
    expect(await addLinkOffered(["investigate"], "author")).toBe(false);
  });

  it("DR32: nothing of the browser's reaches the Conduit: not its token, cookie, origin, referrer or headers", async () => {
    const w = await world();
    const res = await request(w.app)
      .post(postOf(CASE))
      .set("Cookie", w.cookie)
      .set("Origin", "http://example.invalid")
      .set("Referer", "http://example.invalid/x")
      .set("X-Forwarded-For", "203.0.113.9")
      .set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`)
      .send(formBody(filled(w, { filename: "gate.png", data: pngOf(1024) })));
    expect(res.status).toBe(303);
    expect(headerProblems(w.conduit.uploads[0] as Upload, w.reader.token, w.csrf)).toEqual([]);
    expect(headerProblems({ ...(w.conduit.uploads[0] as Upload), headers: { ...(w.conduit.uploads[0] as Upload).headers, cookie: w.cookie } }, w.reader.token, w.csrf)).not.toEqual([]);
  });

  it("DR33: no answer is 502, a silence past the timeout 504, each nothing added; a store that cannot be written 503; never a 303", async () => {
    const file = { filename: "gate.png", data: pngOf(1024) };
    const closed = await world({ conduitUrl: await closedAddress() });
    const unreached = await post(closed, filled(closed, file));
    expect(unreached.status).toBe(502);
    expect(mainText(unreached.text)).toContain(ADD_WORDS.nothingAdded);
    const silent = await world({ upload_silent: true, timeoutSeconds: 1 });
    const timed = await post(silent, filled(silent, file));
    expect(timed.status).toBe(504);
    expect(mainText(timed.text)).toContain(ADD_WORDS.nothingAdded);
    const full = await world({ upload_answer: { status: 503, body: { detail: "The store cannot be written." } } });
    const unkept = await post(full, filled(full, file));
    expect(unkept.status).toBe(503);
    expect(mainText(unkept.text)).toContain(ADD_WORDS.notWritable);
    for (const res of [unreached, timed, unkept]) expect(res.headers["location"]).toBeUndefined();
    // A 200 whose body names no document is not a success.
    const odd = await world({ upload_answer: { status: 200, body: { delta: {} } } });
    const noId = await post(odd, filled(odd, file));
    expect(noId.status).toBe(502);
    expect(noId.headers["location"]).toBeUndefined();
  }, 30_000);

  it("DR34: the fixture refuses as the route does, in its order", async () => {
    const w = await world({ rights: ["investigate"] });
    const at = (caseId: string, query: Record<string, string>): string => `${w.conduit.url}/v1/investigations/${caseId}/documents?${new URLSearchParams(query).toString()}`;
    const full = { name: "gate.png", classification: "OFFICIAL", legal_basis: LEGAL };
    const send = async (url: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(url, { method: "POST", body: new Uint8Array(pngOf(16)), ...init });
      return { status: res.status, body: await res.json() };
    };
    const as = (token: string): RequestInit => ({ headers: { Authorization: `Bearer ${token}` } });
    expect((await send(at(CASE, full), { method: "PUT" })).status).toBe(405);
    expect((await send(at(CASE, full))).status).toBe(401);
    // The right first, before the case's gate and the query.
    expect(await send(at("c-nobody", {}), as(w.reader.token))).toEqual({ status: 403, body: EXTRACT_REFUSAL });
    const r = await world();
    const t = r.reader.token;
    const at2 = (caseId: string, query: Record<string, string>): string => `${r.conduit.url}/v1/investigations/${caseId}/documents?${new URLSearchParams(query).toString()}`;
    // The case's gate before the composite, the query and the body.
    expect(await send(at2("c-away", {}), as(t))).toEqual({ status: 404, body: NOT_FOUND_CASE });
    expect(await send(at2("c-ferry", {}), as(t))).toEqual({ status: 403, body: { detail: LEVEL_TOO_LOW } });
    expect((await send(at2("c-mixed", {}), as(t))).body).toMatchObject({ error: "composite_read_only" });
    expect((await send(at2("c-drawn", {}), as(t))).body).toMatchObject({ error: "drawn_not_loaded" });
    expect((await send(at2(CASE, { name: "gate.png", classification: "OFFICIAL" }), as(t))).status).toBe(422);
    // The name and the type: a plain detail, no error.
    expect(await send(at2(CASE, { ...full, name: ".hidden.png" }), as(t))).toEqual({ status: 400, body: { detail: BAD_NAME_WORDS } });
    expect(await send(at2(CASE, { ...full, name: "notes.html" }), as(t))).toEqual({ status: 415, body: { detail: TYPE_WORDS } });
    // The ceiling before the body; the reader's own marking after it.
    expect((await send(at2(CASE, { ...full, classification: "TOP SECRET" }), as(t))).body).toMatchObject({ error: "above_the_deployments_highest_marking" });
    expect((await send(at2(CASE, { ...full, classification: "SECRET" }), as(t))).body).toMatchObject({ error: "upload_refused" });
    expect((await send(at2(CASE, { ...full, classification: "NOT A MARKING" }), as(t))).body).toMatchObject({ error: "upload_refused" });
    const kept = await send(at2(CASE, full), as(t));
    expect(kept.status).toBe(200);
    expect(Object.keys(kept.body as object).sort()).toEqual(["delta", "document_id"]);
  });

  it("DR35: the form is whole, its stops in order: the file after the marking and the legal basis, and the send button last", async () => {
    const w = await world();
    const res = await getAs(w, formOf(CASE));
    expect(headingsOf(res.text)).toEqual([{ level: 1, text: ADD_WORDS.title }]);
    const stops = [...mainOf(res.text).matchAll(/<(a|input|button)\b([^>]*)>([^<]*)/g)]
      .filter((m) => !(m[1] === "input" && attr(m[2] as string, "type") === "hidden"))
      .map((m) => (m[1] === "a" ? `a: ${textOf(m[3] as string)}` : m[1] === "button" ? `button: ${textOf(m[3] as string)}` : `input: ${attr(m[2] as string, "id") ?? ""}`));
    // The radios component names the first choice by the group's id, the next "-2" (0.7.5 batch 3, slice D1).
    expect(stops).toEqual(["input: marking", "input: marking-2", "input: legal-basis", "input: file-to-add", "button: Add the file", "a: Back to the case", "a: Back to Home"]);
    expect(/<[^>]*\sstyle\s*=/.test(res.text)).toBe(false);
    expect([...strip(res.text).matchAll(/<script\b([^>]*)>/g)].every((s) => attr(s[1] as string, "type") === "application/json")).toBe(true);
    // Each field has its label.
    for (const id of ["marking", "marking-2", "legal-basis", "file-to-add"]) expect(mainOf(res.text), id).toMatch(new RegExp(`<label[^>]*for="${id}"`));
  });

  it("DR36: one reader and one allow-list: the page and the forwarder both call translateFormUpload, whose table is the only one", () => {
    const sources = ["server/document.ts", "server/forward.ts", "server/formUpload.ts"].map((name) => ({ name, text: read(PAGES_DIR, name) }));
    expect(oneTranslationProblems(sources)).toEqual([]);
    // Planted: the page with a reader of its own, and the forwarder with its own route table.
    const planted = (name: string, change: (text: string) => string) => sources.map((s) => (s.name === name ? { ...s, text: change(s.text) } : s));
    expect(oneTranslationProblems(planted("server/document.ts", (t) => t.replace("translateFormUpload(", "readMultipart(")))).not.toEqual([]);
    expect(oneTranslationProblems(planted("server/forward.ts", (t) => `${t}\nconst UPLOAD_ROUTES = [];\n`))).not.toEqual([]);
    expect(UPLOAD_ROUTES.some((route) => route.method === "POST" && route.path.test(`/v1/investigations/${CASE}/documents`))).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------ helpers the cases share

const headingsOf = (html: string): { level: number; text: string }[] =>
  [...mainOf(html).matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[2] as string) })).filter((h) => h.level === 1);

/** One translation: the page and the forwarder call `translateFormUpload`, neither reads a multipart body itself, and only
 * `formUpload.ts` declares the upload routes. */
function oneTranslationProblems(sources: readonly { name: string; text: string }[]): string[] {
  const found: string[] = [];
  for (const s of sources) {
    if (s.name === "server/formUpload.ts") continue;
    if (!/translateFormUpload\(/.test(s.text)) found.push(`${s.name} does not call translateFormUpload`);
    if (/readMultipart\(|readUploadForm\(/.test(s.text)) found.push(`${s.name} reads a multipart body itself`);
    if (/const UPLOAD_ROUTES\b/.test(s.text)) found.push(`${s.name} declares its own upload routes`);
  }
  return found;
}

async function closedAddress(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

/** Listens on a free port and gives the address, stopped after the case. */
async function listening(app: Express): Promise<string> {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stops.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A post that declares `declared` bytes and sends only `start`: what the page answers before it reads the rest. */
async function declaredPost(app: Express, path: string, cookie: string, start: Buffer, declared: number): Promise<{ status: number; text: string }> {
  const [host, port] = (await listening(app)).split(":");
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host, port, path, method: "POST", headers: { Cookie: cookie, "Content-Type": `multipart/form-data; boundary=${BOUNDARY}`, "Content-Length": String(declared) } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => {
        resolve({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("utf8") });
        req.destroy();
      });
    });
    req.on("error", reject);
    req.write(start);
  });
}

/** A form posted with no declared length (chunked), as a browser streaming it might. */
async function chunkedPost(app: Express, path: string, cookie: string, body: Buffer): Promise<{ status: number; text: string }> {
  const [host, port] = (await listening(app)).split(":");
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host, port, path, method: "POST", headers: { Cookie: cookie, "Content-Type": `multipart/form-data; boundary=${BOUNDARY}`, "Transfer-Encoding": "chunked" } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("utf8") }));
    });
    req.on("error", reject);
    for (let at = 0; at < body.length; at += 64 * 1024) req.write(body.subarray(at, at + 64 * 1024));
    req.end();
  });
}

// A full collection on demand, for DR22's measure: what is still held, not what is dead and not yet collected.
setFlagsFromString("--expose-gc");
const collect = runInNewContext("gc") as () => void;

/**
 * Posts a form whose file is `size` synthetic bytes, written as it goes from one reused chunk (so the sender holds nothing), and gives the
 * most the process's heap and buffers grew by while it went through, sampled as it streams: each sample after a full collection, since
 * uncollected chunks alone came to 47 to 95 MB on a busy Mac (200 to 800 MB streamed, no larger for a larger file; slice GRAPH2). The last
 * sample of the send is taken just before the closing boundary, so a server that holds the file is always seen holding nearly all of it.
 */
async function memoryGrowthOf(app: Express, path: string, cookie: string, csrf: string, size: number): Promise<{ status: number; bytes: number }> {
  const [host, port] = (await listening(app)).split(":");
  const used = (): number => {
    collect();
    const m = process.memoryUsage();
    return m.heapUsed + m.arrayBuffers;
  };
  const head = Buffer.from(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="_csrf"\r\n\r\n${csrf}\r\n` +
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="classification"\r\n\r\nOFFICIAL\r\n` +
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="legal_basis"\r\n\r\n${LEGAL}\r\n` +
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="long-film.mp4"\r\nContent-Type: video/mp4\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
  const chunk = Buffer.alloc(256 * 1024, 0x61);
  const before = used();
  let most = 0;
  const sample = (): void => {
    most = Math.max(most, used() - before);
  };
  const timer = setInterval(sample, 100);
  try {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        { host, port, path, method: "POST", headers: { Cookie: cookie, "Content-Type": `multipart/form-data; boundary=${BOUNDARY}`, "Content-Length": String(head.length + size + tail.length) } },
        (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        },
      );
      req.on("error", reject);
      let sent = 0;
      const pump = (): void => {
        while (sent < size) {
          const n = Math.min(chunk.length, size - sent);
          sent += n;
          if (!req.write(n === chunk.length ? chunk : chunk.subarray(0, n))) {
            req.once("drain", pump);
            return;
          }
        }
        sample();
        req.end(tail);
      };
      req.write(head);
      pump();
    });
    sample();
    return { status, bytes: most };
  } finally {
    clearInterval(timer);
  }
}

/** Whether GR1a's case page offers "Add a file" to a reader with these rights and this level (its own fixture, `casesConduit.ts`). */
async function addLinkOffered(rights: string[], level: "viewer" | "editor" | "author"): Promise<boolean> {
  const token = bearer();
  const cases = await casesConduit({
    readers: [{ token, unit: UNIT, rights, levels: { [CASE]: level } }],
    cases: [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
  });
  stops.push(() => cases.stop());
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: cases.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const page = await request(app).get(`/cases?case=${CASE}`).set("Cookie", cookie);
  if (page.status !== 200) throw new Error(`the case page answered ${page.status}`);
  return mainOf(page.text).includes(`<a href="${formOf(CASE).replace(/&/g, "&amp;")}">${ADD_WORDS.link}</a>`);
}
