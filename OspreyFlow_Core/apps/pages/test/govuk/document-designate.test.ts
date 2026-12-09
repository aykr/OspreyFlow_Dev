/**
 * Marking words in a document as an entity, by form on the GOV.UK reader (slice GG3f1; ADR-098 decision 5; FUNCTIONS row `documents`;
 * scenario DR's rows DR37 to DR49, written first; the owner's answer D1 (a) of 29 November 2026: the words typed, the place found by the
 * server in its own read of the text, offsets never taken from the browser). `tests/glass_trees/test_govuk_document_scenario.py` holds
 * the scenario and this file in step. The proof is the real service for the GOV.UK tree against `documentConduit.ts`, which refuses as
 * the designations route does, and checks the words at the places it is sent in the text it gives that reader, counted in code points.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the body anything but `{entity_type, text, start, end}`, or "a suggestion now" not said, or a mark drawn in the text       -> DR37
 *  - places counted in UTF-16 units where the route counts code points                                                  -> DR38
 *  - the first place always sent where the words are in the text more than once                                        -> DR39
 *  - words not in the text sent, and the route's refusal drawn raw                                                      -> DR40
 *  - a browser's own offsets trusted                                                                                     -> DR41
 *  - words cut to fit, or sent when the route would refuse them                                                          -> DR42
 *  - the form offered without the right or the level; a 403 said otherwise                                              -> DR43
 *  - a refused read told apart from a path nothing serves                                                               -> DR44
 *  - places found in a read made once and shared                                                                         -> DR45
 *  - the route's refusal said in other words, or the words lost                                                         -> DR46
 *  - the new suggestion's id said, or the words said marked in the text                                                                                             -> DR47
 *  - a form that needs a script                                                                                           -> DR48 (and the keyboard specs)
 *  - a fixture that accepts any places                                                                                    -> DR49
 * Each check is a function of what the page answered and what the Conduit was asked, run on the real answer and on the real answer with
 * one thing changed (rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { MARK_WORDS, placesIn } from "../../server/views/documentMarkWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { documentConduit } from "./documentConduit.js";
import type { Call, Doc, DocumentConduit, Reader } from "./documentConduit.js";

const CASE = "c-docs";
const UNIT = "u-docs";
const ONCE = "The supplier Ada Volkov signed the order on the quay.";
const THRICE = "Ada Volkov met the supplier. Later Ada Volkov signed for delivery 88 at depot 3, and then Ada Volkov left by the night ferry.";
const ASTRAL = "\u{1F6A2} The vessel docked. Ada Volkov came ashore.";

const doc = (id: string, text: string, extra: Partial<Doc> = {}): Doc => ({
  case_id: CASE, id, title: "A note from the quay", text, truncated: false, spans: [], sent_at: null, sender_id: null, recipient_id: null, edge_id: null, event_id: null, media_kind: null, has_file: false, ...extra,
});

const conduits: DocumentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

type Who = "editor" | "viewer" | "noRight" | "low" | "elsewhere";

interface Signed {
  app: Express;
  conduit: DocumentConduit;
  cookie: string;
  csrf: string;
  token: string;
}

async function signedIn(who: Who = "editor", docs?: Doc[], extra: { designate_answer?: { status: number; body: unknown } } = {}): Promise<Signed> {
  const token = bearer();
  const readers: Record<Who, Reader> = {
    editor: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 2 },
    viewer: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "viewer" }, clearance: 2 },
    noRight: { token, unit: UNIT, rights: ["investigate"], levels: { [CASE]: "editor" }, clearance: 2 },
    low: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 0 },
    elsewhere: { token, unit: "u-other", rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 2 },
  };
  const conduit = await documentConduit({
    ...extra,
    readers: [readers[who]],
    cases: [{ id: CASE, owning_unit: UNIT }],
    documents: docs ?? [doc("d-once", ONCE), doc("d-thrice", THRICE), doc("d-astral", ASTRAL), doc("d-high", ONCE, { marking: 2 }), doc("d-split", "A long preamble for the cleared reader only. Ada Volkov.", { textBelow: { clearance: 1, text: "Ada Volkov." } })],
  });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), token };
}

const readerOf = (id: string): string => `/cases/document?case=${CASE}&document=${id}`;
const markOf = (id: string): string => `${readerOf(id)}&mark=1`;
const designations = (id: string): string => `/v1/investigations/${CASE}/documents/${id}/designations`;
const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, id: string, fields: [string, string][], csrf: string | null = w.csrf) =>
  request(w.app).post(readerOf(id)).set("Cookie", w.cookie).type("form").send(new URLSearchParams([...(csrf === null ? [] : [["_csrf", csrf] as [string, string]]), ...fields]).toString());
const mark = (w: Signed, id: string, words: string, type = "Person", extra: [string, string][] = []) => postAs(w, id, [["action", "mark"], ["words", words], ["type", type], ...extra]);
const posts = (calls: Call[]): Call[] => calls.filter((c) => c.method === "POST");

/** The one call's body, as the designations fixture recorded it, against what it must be. */
function bodyProblems(w: Signed, expected: Record<string, unknown>[]): string[] {
  const sent = w.conduit.designations.map((d) => d.body);
  return JSON.stringify(sent) === JSON.stringify(expected) ? [] : [`the bodies sent were ${JSON.stringify(sent)}, not ${JSON.stringify(expected)}`];
}

/** Where words are in a text, counted as Python counts it (code points): the route's own check. */
const pointsOf = (text: string, words: string, nth = 0): { start: number; end: number } => {
  const found = placesIn(text, words)[nth];
  if (found === undefined) throw new Error("no such place");
  return { start: found.start, end: found.end };
};

describe("marking words in a document as an entity (scenario DR, GG3f1)", () => {
  it("DR37: an Editor marks words once in the text: one POST of exactly the four fields; a 303 back to the mark page, which says the words are a suggestion now; nothing is marked in the text", async () => {
    const w = await signedIn();
    const form = await getAs(w, markOf("d-once"));
    expect(form.status).toBe(200);
    // The radios component's label (0.7.5 batch 3, slice D2): the first choice is named by the group's id.
    expect(form.text).toMatch(/for="mark-type">\s*A person\s*<\/label>/);
    const res = await mark(w, "d-once", "Ada Volkov");
    expect(res.status).toBe(303);
    // FC10 (R94): the person stays on the mark page, and what they marked is a suggestion, never data.
    expect(res.headers["location"]).toBe(markOf("d-once"));
    const at = ONCE.indexOf("Ada Volkov");
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 }])).toEqual([]);
    const again = await getAs(w, markOf("d-once"));
    expect(textOf(again.text)).toContain(MARK_WORDS.suggested("Ada Volkov"));
    expect(MARK_WORDS.suggested("Ada Volkov")).toBe("Ada Volkov is a suggestion now.");
    // Said once; and the old words, "marked as a person", are said nowhere.
    expect(textOf((await getAs(w, markOf("d-once"))).text)).not.toContain("is a suggestion now");
    expect(textOf(again.text)).not.toContain("The words are marked");
    // The reader's text has no mark: a suggestion is no node and draws no span (the route answers `{suggestion_id}`).
    const reader = await getAs(w, readerOf("d-once"));
    expect(reader.text).not.toContain("<mark>");
    expect(textOf(reader.text)).not.toContain("is a suggestion now");
    // Planted: the body with a field of the page's own.
    expect(bodyProblems({ ...w, conduit: { ...w.conduit, designations: [{ document: "d-once", body: { entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10, view: "x" } }] } }, [{ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 }])).not.toEqual([]);
  });

  it("DR38: places counted in code points, as the route counts them, past a character outside the basic plane", async () => {
    const w = await signedIn();
    const res = await mark(w, "d-astral", "Ada Volkov");
    expect(res.status).toBe(303);
    const points = Array.from(ASTRAL);
    const start = points.join("").indexOf("Ada Volkov");
    const inPoints = Array.from(ASTRAL.slice(0, start)).length;
    expect(inPoints).toBe(start - 1);
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", start: inPoints, end: inPoints + 10 }])).toEqual([]);
    // Planted: the UTF-16 place, which the route (and the fixture) refuses.
    const refused = await fetch(`${w.conduit.url}${designations("d-astral")}`, { method: "POST", headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ entity_type: "Person", text: "Ada Volkov", start, end: start + 10 }) });
    expect(refused.status).toBe(422);
  });

  it("DR39: words in the text three times: three places offered with their context; the chosen one sent", async () => {
    const w = await signedIn();
    const res = await mark(w, "d-thrice", "Ada Volkov", "Person");
    expect(res.status).toBe(200);
    expect(textOf(res.text)).toContain("Those words are in the document 3 times. Choose the place you mean.");
    // The radios component's labels (slice D2): the first choice is named by the group's id, the words in quotation marks.
    const labels = [...res.text.matchAll(/for="mark-place(?:-\d)?">([\s\S]*?)<\/label>/g)].map((m) => textOf(m[1] as string).replace(/\s+/g, " ").trim());
    expect(labels).toHaveLength(3);
    expect(labels[1]).toContain("Later “Ada Volkov” signed for delivery 88");
    expect(posts(w.conduit.calls)).toEqual([]);
    const chosen = await postAs(w, "d-thrice", [["action", "mark-place"], ["words", "Ada Volkov"], ["type", "Person"], ["place", "2"]]);
    expect(chosen.status).toBe(303);
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", ...pointsOf(THRICE, "Ada Volkov", 1) }])).toEqual([]);
    // Nothing chosen, or a place that is not there: said, nothing sent.
    for (const place of [undefined, "4"]) {
      const fields: [string, string][] = [["action", "mark-place"], ["words", "Ada Volkov"], ["type", "Person"], ...(place === undefined ? [] : [["place", place] as [string, string]])];
      const again = await postAs(w, "d-thrice", fields);
      expect(again.status).toBe(422);
      expect(again.text).toContain('<a href="#mark-place">Choose the place you mean.</a>');
    }
    expect(w.conduit.designations).toHaveLength(1);
    // Planted: the first place always sent.
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", ...pointsOf(THRICE, "Ada Volkov", 0) }])).not.toEqual([]);
  });

  it("DR40: words not in the text: said, nothing sent", async () => {
    const w = await signedIn();
    const res = await mark(w, "d-once", "Bea Nowak");
    expect(res.status).toBe(422);
    expect(res.text).toContain('<a href="#mark-words">Those words are not in this document.</a>');
    expect(res.text).toContain(">Bea Nowak</textarea>");
    expect(posts(w.conduit.calls)).toEqual([]);
  });

  it("DR41: a hand post's own start and end are never read; the server's own place is sent", async () => {
    const w = await signedIn();
    const res = await mark(w, "d-once", "Ada Volkov", "Person", [["start", "0"], ["end", "10"]]);
    expect(res.status).toBe(303);
    const at = ONCE.indexOf("Ada Volkov");
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 }])).toEqual([]);
    // Planted: the browser's place trusted.
    expect(bodyProblems(w, [{ entity_type: "Person", text: "Ada Volkov", start: 0, end: 10 }])).not.toEqual([]);
  });

  it("DR42: 501 characters, empty words, no type: said before sending, the words kept whole", async () => {
    const w = await signedIn();
    const long = "x".repeat(501);
    for (const [words, type, said, field] of [[long, "Person", MARK_WORDS.tooLong, "mark-words"], ["  ", "Person", MARK_WORDS.enterWords, "mark-words"], ["Ada Volkov", "", MARK_WORDS.chooseType, "mark-type"], ["Ada Volkov", "Vessel", MARK_WORDS.chooseType, "mark-type"]] as [string, string, string, string][]) {
      const res = await mark(w, "d-once", words, type);
      expect(res.status, said).toBe(422);
      expect(res.text).toContain(`<a href="#${field}">${said}</a>`);
      if (words === long) expect(res.text).toContain(`>${long}</textarea>`);
    }
    expect(posts(w.conduit.calls)).toEqual([]);
  });

  it("DR43: access control, the write: no form for a Viewer or an Editor without the right; a hand post is the route's 403 in words", async () => {
    // Since 0.7.5 (REQ-044, slice D2) the right not held is named, and the level is said apart from it, each a 403 (document-ux.test.ts DY3).
    const said = { viewer: MARK_WORDS.editorOnly, noRight: RIGHT_NEEDED_WORDS.happened("extract_files", MARK_WORDS.rightDoing) } as Record<string, string>;
    for (const who of ["viewer", "noRight"] as Who[]) {
      const w = await signedIn(who);
      const form = await getAs(w, markOf("d-once"));
      expect(form.status, who).toBe(403);
      expect(form.text, who).not.toContain('name="words"');
      expect(textOf(form.text)).toContain(said[who]);
      const res = await mark(w, "d-once", "Ada Volkov");
      expect(posts(w.conduit.calls).map((c) => c.url), who).toEqual([designations("d-once")]);
      expect(res.status).toBe(403);
      expect(textOf(res.text)).toContain(said[who]);
      expect(w.conduit.designations).toEqual([]);
    }
    // Planted: the form offered without the right (the same check, on the viewer's page with the form put in).
    const viewer = await signedIn("viewer");
    const page = (await getAs(viewer, markOf("d-once"))).text;
    const offersForm = (html: string): boolean => /name="words"/.test(html) && !textOf(html).includes(MARK_WORDS.editorOnly);
    expect(offersForm(page)).toBe(false);
    expect(offersForm(page.replace(MARK_WORDS.editorOnly.replace(/'/g, "&#39;"), '<textarea name="words"></textarea>'))).toBe(true);
  });

  it("DR44: access control, the read: a document the reader may not see, another case's, a missing one, no level: the 404 page, page and post", async () => {
    const low = await signedIn("low");
    const unknown = await getAs(low, "/nothing-is-served-here");
    const same = (res: { status: number; text: string }): boolean => res.status === 404 && res.text.replace(/nonce="[^"]*"/g, "") === unknown.text.replace(/nonce="[^"]*"/g, "");
    expect(same(await getAs(low, markOf("d-high")))).toBe(true);
    expect(same(await mark(low, "d-high", "Ada Volkov"))).toBe(true);
    expect(same(await getAs(low, markOf("d-none")))).toBe(true);
    const elsewhere = await signedIn("elsewhere");
    expect((await getAs(elsewhere, markOf("d-once"))).status).toBe(404);
    expect((await mark(elsewhere, "d-once", "Ada Volkov")).status).toBe(404);
    expect(posts(elsewhere.conduit.calls)).toEqual([]);
    // Bad addresses: the 404 page, nothing asked.
    const w = await signedIn();
    for (const address of [`${markOf("d-once")}&mark=1`, `/cases/document?case=${CASE}&mark=1`, `${readerOf("d-once")}&mark=2`, `${markOf("d-once")}&add=1`]) expect((await getAs(w, address)).status, address).toBe(404);
    expect(w.conduit.calls.filter((c) => c.url.includes("reader"))).toEqual([]);
  });

  it("DR45: access control, per reader: the places are found in the person's own read, each time", async () => {
    const cleared = await signedIn("editor");
    const low = await signedIn("low");
    await mark(cleared, "d-split", "Ada Volkov");
    await mark(low, "d-split", "Ada Volkov");
    const long = "A long preamble for the cleared reader only. Ada Volkov.";
    expect(bodyProblems(cleared, [{ entity_type: "Person", text: "Ada Volkov", ...pointsOf(long, "Ada Volkov") }])).toEqual([]);
    expect(bodyProblems(low, [{ entity_type: "Person", text: "Ada Volkov", start: 0, end: 10 }])).toEqual([]);
    // Each post read the document again, as its own person.
    for (const w of [cleared, low]) expect(w.conduit.calls.filter((c) => c.url.endsWith("/reader")).map((c) => c.headers["authorization"])).toEqual([`Bearer ${w.token}`]);
    // Planted: offsets from one read shared between readers.
    expect(bodyProblems(low, [{ entity_type: "Person", text: "Ada Volkov", ...pointsOf(long, "Ada Volkov") }])).not.toEqual([]);
  });

  it("DR46: the route's designation_refused is its own sentence, the words and the type kept", async () => {
    const w = await signedIn("editor", undefined, { designate_answer: { status: 422, body: { error: "designation_refused", detail: "the words are not at that place in the text" } } });
    const res = await mark(w, "d-once", "Ada Volkov", "Organisation");
    expect(res.status).toBe(422);
    expect(res.text).toContain('<a href="#mark-words">the words are not at that place in the text</a>');
    expect(res.text).toContain(">Ada Volkov</textarea>");
    expect(res.text).toMatch(/value="Organisation" checked>/);
    // A 422 with no sentence of the route's: the page's words. A failure: nothing was marked.
    const odd = await signedIn("editor", undefined, { designate_answer: { status: 422, body: { detail: [{ type: "missing" }] } } });
    expect(textOf((await mark(odd, "d-once", "Ada Volkov")).text)).toContain(MARK_WORDS.refused);
    const broken = await signedIn("editor", undefined, { designate_answer: { status: 503, body: {} } });
    const failed = await mark(broken, "d-once", "Ada Volkov");
    expect(failed.status).toBe(502);
    expect(textOf(failed.text)).toContain(MARK_WORDS.failed);
    // Planted: the refusal drawn in other words.
    expect(res.text.replaceAll("the words are not at that place in the text", "Something went wrong")).not.toContain("the words are not at that place");
  });

  it("DR47: no id in the page's words: not the suggestion's, the document's or the case's", async () => {
    const w = await signedIn();
    await mark(w, "d-once", "Ada Volkov");
    const pages = [(await getAs(w, markOf("d-once"))).text, (await getAs(w, readerOf("d-once"))).text, (await getAs(w, markOf("d-thrice"))).text, (await mark(w, "d-thrice", "Ada Volkov")).text];
    const problems = (html: string): string[] => ["s-marked-1", "d-once", "d-thrice", CASE].filter((id) => textOf(html).includes(id));
    for (const html of pages) expect(problems(html)).toEqual([]);
    expect(problems(pages[0] + "s-marked-1")).not.toEqual([]);
  });

  it("DR48: whole without a script: the forms are plain HTML, every field labelled, no script but the data block", async () => {
    const w = await signedIn();
    for (const html of [(await getAs(w, markOf("d-once"))).text, (await mark(w, "d-thrice", "Ada Volkov")).text]) {
      expect([...html.matchAll(/<script\b[^>]*>/g)].every((m) => m[0].includes('type="application/json"'))).toBe(true);
      expect(html).not.toMatch(/\son[a-z]+=|\sstyle=/i);
      for (const id of [...html.matchAll(/<(?:input|textarea) class="[^"]*" id="([^"]+)"/g)].map((m) => m[1])) expect(html).toContain(`for="${id}"`);
      expect(html.match(/<h1>/g)).toHaveLength(1);
    }
    // Without its anti-forgery token: refused before the page's handler, nothing asked.
    w.conduit.calls.splice(0);
    expect((await postAs(w, "d-once", [["action", "mark"], ["words", "Ada Volkov"], ["type", "Person"]], null)).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });

  it("DR49: the fixture refuses as the route does, in its order", async () => {
    const w = await signedIn();
    const call = (body: unknown, token = w.token, id = "d-once") =>
      fetch(`${w.conduit.url}${designations(id)}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const at = ONCE.indexOf("Ada Volkov");
    expect((await call({ entity_type: "Person", text: "Ada Volkov", start: at + 1, end: at + 11 })).status).toBe(422);
    expect((await call({ entity_type: "Person", text: "", start: 0, end: 1 })).status).toBe(422);
    expect((await call({ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 }, "unknown")).status).toBe(401);
    expect((await call({ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 }, w.token, "d-none")).status).toBe(404);
    const noRight = await signedIn("noRight");
    const refused = await fetch(`${noRight.conduit.url}/v1/investigations/c-missing/documents/d-once/designations`, { method: "POST", headers: { Authorization: `Bearer ${noRight.token}`, "Content-Type": "application/json" }, body: "{}" });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ detail: { error: "right_required", right: "extract_files" } });
    const viewer = await signedIn("viewer");
    expect((await fetch(`${viewer.conduit.url}${designations("d-once")}`, { method: "POST", headers: { Authorization: `Bearer ${viewer.token}`, "Content-Type": "application/json" }, body: "{}" })).status).toBe(403);
    // A mark kept is answered `{suggestion_id}` and added to the document's findings as a suggestion, never a node (FC10).
    const kept = await call({ entity_type: "Person", text: "Ada Volkov", start: at, end: at + 10 });
    expect(kept.status).toBe(200);
    expect(await kept.json()).toEqual({ suggestion_id: "s-marked-1" });
    // The places finder is held to the route's own check over the real texts: every place it finds is the words, in code points.
    for (const text of [ONCE, THRICE, ASTRAL]) for (const p of placesIn(text, "Ada Volkov")) expect(Array.from(text).slice(p.start, p.end).join("")).toBe("Ada Volkov");
  });
});
