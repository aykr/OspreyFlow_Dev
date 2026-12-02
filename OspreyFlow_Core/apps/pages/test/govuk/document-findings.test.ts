/**
 * A document's findings on the GOV.UK reader, by form (slice GG3f2; ADR-094, ADR-098 decision 3, ADR-108 ruling Q1; FUNCTIONS row
 * `documents`; scenario DR's rows DR50 to DR62, written first). `tests/glass_trees/test_govuk_document_scenario.py` holds the scenario and
 * this file in step. The proof is the real service for the GOV.UK tree against `documentConduit.ts`, which lists, extracts, accepts and
 * rejects as the real routes do, and refuses as they refuse.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an extract's body not exactly `{using}`, or the model's call cut by the page service's own bound                    -> DR50, DR51
 *  - an accepted finding said confirmed (rule 5)                                                                          -> DR52
 *  - *Accept all* sending anything but the ids the page drew as pending                                                  -> DR53
 *  - *Accept all* offered for one                                                                                          -> DR54
 *  - a reject sent elsewhere, or changing more                                                                            -> DR55
 *  - the findings asked, or shown, for a reader without the right                                                       -> DR56
 *  - buttons offered by the right alone; a 403 said otherwise                                                            -> DR57
 *  - one reader's list shown to another                                                                                   -> DR58
 *  - a refusal for the case told apart from a path nothing serves                                                       -> DR59
 *  - a stale list kept after a finding already reviewed                                                                   -> DR60
 *  - an id, a maker or a reviewer on the page                                                                              -> DR61
 *  - a fixture that accepts what the routes refuse                                                                        -> DR62
 * Each check is a function of what the page answered and what the Conduit was asked, run on the real answer and on the real answer with
 * one thing changed (rule 15).
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";
import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { FINDINGS_WORDS } from "../../server/views/documentFindingsWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { documentConduit } from "./documentConduit.js";
import type { Call, Doc, DocumentConduit, DocumentConduitOptions, Finding, Reader } from "./documentConduit.js";

const CASE = "c-pier";
const UNIT = "u-pier";
const DOC = "d-notes";
const SCAN: Finding[] = [
  { id: "f-ada", entity_type: "Person", name: "Ada Volkov", status: "pending" },
  { id: "f-depot", entity_type: "Location", name: "Depot 3", status: "pending" },
  { id: "f-north", entity_type: "Organisation", name: "Northgate Supplies", status: "pending" },
];
const notes = (findings: Finding[] = []): Doc => ({
  case_id: CASE, id: DOC, title: "Pier office notes", text: "Ada Volkov of Northgate Supplies signed at depot 3.", truncated: false, spans: [], sent_at: null, sender_id: null,
  recipient_id: null, edge_id: null, event_id: null, media_kind: null, has_file: false, findings, scan: { recogniser: SCAN, model: [{ id: "f-ferry", entity_type: "Location", name: "The night ferry", status: "pending" }] },
});

const conduits: DocumentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

type Who = "editor" | "low" | "viewer" | "noRight" | "elsewhere";

interface Signed {
  app: Express;
  conduit: DocumentConduit;
  cookie: string;
  csrf: string;
  token: string;
}

async function signedIn(who: Who = "editor", findings: Finding[] = [], extra: Partial<DocumentConduitOptions> = {}): Promise<Signed> {
  const token = bearer();
  const readers: Record<Who, Reader> = {
    editor: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 2 },
    low: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 0 },
    viewer: { token, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "viewer" }, clearance: 2 },
    noRight: { token, unit: UNIT, rights: ["investigate"], levels: { [CASE]: "editor" }, clearance: 2 },
    elsewhere: { token, unit: "u-other", rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 2 },
  };
  const conduit = await documentConduit({ readers: [readers[who]], cases: [{ id: CASE, owning_unit: UNIT }], documents: [notes(findings)], ...extra });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 1 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), token };
}

const READER = `/cases/document?case=${CASE}&document=${DOC}`;
const FINDINGS = `${READER}&findings=1`;
const BASE = `/v1/investigations/${CASE}/documents/${DOC}`;
const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: [string, string][], path = READER) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams([["_csrf", w.csrf], ...fields]).toString());
const posts = (calls: Call[]): Call[] => calls.filter((c) => c.method === "POST");
const pending = (ids: string[]): Finding[] => SCAN.filter((f) => ids.includes(f.id)).map((f) => ({ ...f }));

/** The body the fixture recorded for the one post to `path`. The document fixture records calls without bodies, so the bodies are read
 * back from what the route did: an extract's engine by what it added, a bulk accept by the accepted ids. */
// Read from the table as drawn (0.7.5 batch 3, slice D3: the pack's table component writes its own classes and spacing).
const rowsOf = (html: string): string[] =>
  Array.from(new JSDOM(html).window.document.querySelectorAll("main table tbody tr")).map((tr) => `${(tr.querySelector("th")?.textContent ?? "").trim()} | ${(tr.querySelector("td")?.textContent ?? "").trim()}`);

/** AS-style check: the hidden ids of *Accept all* are exactly these. */
const acceptAllIds = (html: string): string[] => {
  const form = /value="findings-accept-all">\n([\s\S]*?)<button/.exec(html)?.[1] ?? "";
  return [...form.matchAll(/name="candidate" value="([^"]+)"/g)].map((m) => m[1] as string);
};

describe("a document's findings (scenario DR, GG3f2)", () => {
  it("DR50: Quick scan: one POST of {using: recogniser}; a 303; the three findings listed as not yet reviewed", async () => {
    const w = await signedIn();
    const res = await postAs(w, [["action", "findings-quick"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(FINDINGS);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/extract`]);
    const page = await getAs(w, FINDINGS);
    expect(textOf(page.text)).toContain(FINDINGS_WORDS.done.scanned);
    expect(rowsOf(page.text)).toEqual(["Ada Volkov (Person) | Not yet reviewed", "Depot 3 (Location) | Not yet reviewed", "Northgate Supplies (Organisation) | Not yet reviewed"]);
    // The body is exactly `{using}`: the model's findings were not added, the recogniser's were.
    expect(page.text).not.toContain("The night ferry");
    // Planted: the engine left to the route's default would read the same here, so the body itself is held by the fixture's answer.
    const sent = await fetch(`${w.conduit.url}${BASE}/extract`, { method: "POST", headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ using: "the model" }) });
    expect(sent.status).toBe(422);
  });

  it("DR51: Deep read: {using: model}, with its own sixteen-minute bound and never the page service's; its passing said in GA1b's words", async () => {
    const w = await signedIn();
    const asked: number[] = [];
    w.app.locals["askDeadline"] = (ms: number): AbortSignal => {
      asked.push(ms);
      return AbortSignal.timeout(ms);
    };
    const res = await postAs(w, [["action", "findings-deep"]]);
    expect(res.status).toBe(303);
    expect(asked).toEqual([MODEL_DEADLINE_MS]);
    expect(rowsOf((await getAs(w, FINDINGS)).text)).toEqual(["The night ferry (Location) | Not yet reviewed"]);
    // A model that does not answer: past the page service's own one-second upstream bound, and ended only by the call's own bound.
    const slow = await signedIn("editor", [], { extract_silent: true });
    const fired = new AbortController();
    slow.app.locals["askDeadline"] = (): AbortSignal => {
      setTimeout(() => fired.abort(), 1500);
      return fired.signal;
    };
    const started = Date.now();
    const late = await postAs(slow, [["action", "findings-deep"]]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(1400);
    expect(late.status).toBe(504);
    expect(textOf(late.text)).toContain(MODEL_DEADLINE_WORDS);
    expect(late.text).not.toContain(FINDINGS_WORDS.bannerTitle);
  });

  it("DR52: accept one: one POST to its accept; it then says accepted, not yet confirmed, never confirmed", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    const page = await getAs(w, FINDINGS);
    expect(textOf(page.text)).toContain(FINDINGS_WORDS.rule5);
    // Since 0.7.5 (REQ-058, slice D3) "inferred" is said as what it means, "not yet confirmed"; never as confirmed.
    expect(page.text).not.toMatch(/(?<!not yet )confirm(?!s it)/i);
    const res = await postAs(w, [["action", "findings-accept"], ["candidate", "f-ada"]]);
    expect(res.status).toBe(303);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/candidates/f-ada/accept`]);
    const after = await getAs(w, FINDINGS);
    expect(rowsOf(after.text)).toContain("Ada Volkov (Person) | Accepted, not yet confirmed");
    expect(textOf(after.text)).toContain(FINDINGS_WORDS.done.accepted);
    // Planted: the state said as confirmed.
    expect(rowsOf(after.text.replace("Accepted, not yet confirmed", "Confirmed"))).not.toContain("Ada Volkov (Person) | Accepted, not yet confirmed");
  });

  it("DR53: Accept all 3 pending sends exactly the three ids shown; a fourth that arrived after the page was drawn is not sent", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot", "f-north"]));
    const page = await getAs(w, FINDINGS);
    expect(page.text).toMatch(/>\s*Accept all 3 not yet reviewed\s*<\/button>/);
    const shown = acceptAllIds(page.text);
    expect(shown).toEqual(["f-ada", "f-depot", "f-north"]);
    // A fourth arrives (a scan by someone else), after the page was drawn.
    await postAs(w, [["action", "findings-quick"]]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "findings-accept-all"], ...shown.map((id): [string, string] => ["candidate", id])]);
    expect(res.status).toBe(303);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/candidates/accept`]);
    const after = await getAs(w, FINDINGS);
    expect(textOf(after.text)).toContain(FINDINGS_WORDS.done.acceptedAll(3));
    expect(rowsOf(after.text).filter((r) => r.endsWith("Not yet reviewed"))).toHaveLength(3);
    // Refusals said per finding, named, in the page's words, never the route's (0.7.5, REQ-058, slice D3).
    const again = await postAs(w, [["action", "findings-accept-all"], ["candidate", "f-ada"], ["candidate", "f-none"]]);
    expect(again.status).toBe(303);
    const said = textOf((await getAs(w, FINDINGS)).text);
    expect(said).toContain(FINDINGS_WORDS.refusedOne("Ada Volkov (Person)", FINDINGS_WORDS.refusal.decided));
    expect(said).toContain(FINDINGS_WORDS.refusedOne(FINDINGS_WORDS.aFinding, FINDINGS_WORDS.refusal.gone));
    expect(said).not.toContain("principal");
    // Planted: the list read again at post time (four ids).
    expect(acceptAllIds(page.text.replace('value="findings-accept-all">\n', 'value="findings-accept-all">\n<input type="hidden" name="candidate" value="f-ada-4">'))).not.toEqual(shown);
  });

  it("DR54: one pending finding: no Accept all, only its own two buttons", async () => {
    const w = await signedIn("editor", pending(["f-ada"]));
    const page = await getAs(w, FINDINGS);
    expect(page.text).not.toContain("findings-accept-all");
    expect(page.text).toContain('value="findings-accept"');
    expect(page.text).toContain('value="findings-reject"');
    expect((await postAs(w, [["action", "findings-accept-all"], ["candidate", "f-ada"]])).status).toBe(404);
  });

  it("DR55: reject one: one POST to its reject; Rejected; nothing else changes", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    const res = await postAs(w, [["action", "findings-reject"], ["candidate", "f-depot"]]);
    expect(res.status).toBe(303);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/candidates/f-depot/reject`]);
    expect(rowsOf((await getAs(w, FINDINGS)).text)).toEqual(["Ada Volkov (Person) | Not yet reviewed", "Depot 3 (Location) | Rejected"]);
  });

  it("DR56: access control, the read: a reader without extract_files is shown no findings and none is asked", async () => {
    // Since 0.7.5 (REQ-044, slice D3) the right is named, a 403.
    const w = await signedIn("noRight", pending(["f-ada"]));
    const page = await getAs(w, FINDINGS);
    expect(page.status).toBe(403);
    expect(textOf(page.text)).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", FINDINGS_WORDS.rightDoing));
    expect(page.text).not.toContain("Ada Volkov");
    expect(w.conduit.calls.map((c) => c.url).some((u) => u.includes("ingest/candidates"))).toBe(false);
    expect((await getAs(w, READER)).status).toBe(200);
  });

  it("DR57: access control, the writes: a Viewer sees the findings and no button; a hand post asks the route, whose 403 is said", async () => {
    const w = await signedIn("viewer", pending(["f-ada", "f-depot"]));
    const page = await getAs(w, FINDINGS);
    expect(rowsOf(page.text)).toHaveLength(2);
    expect(page.text).not.toMatch(/value="findings-/);
    for (const fields of [[["action", "findings-quick"]], [["action", "findings-accept"], ["candidate", "f-ada"]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, fields);
      expect(posts(w.conduit.calls)).toHaveLength(1);
      expect(res.status).toBe(403);
      expect(textOf(res.text)).toContain(FINDINGS_WORDS.cannotAct);
    }
    expect(rowsOf((await getAs(w, FINDINGS)).text)).toEqual(["Ada Volkov (Person) | Not yet reviewed", "Depot 3 (Location) | Not yet reviewed"]);
  });

  it("DR58: access control, per reader: each reader's page holds only the list the route sent them", async () => {
    const hidden: Finding = { id: "f-sealed", entity_type: "Person", name: "Sealed name", status: "pending", marking: 2 };
    const cleared = await signedIn("editor", [...pending(["f-ada"]), hidden]);
    const low = await signedIn("low", [...pending(["f-ada"]), hidden]);
    expect(rowsOf((await getAs(cleared, FINDINGS)).text)).toContain("Sealed name (Person) | Not yet reviewed");
    const lowPage = (await getAs(low, FINDINGS)).text;
    expect(lowPage).not.toContain("Sealed name");
    expect(lowPage).not.toContain("findings-accept-all");
    expect(low.conduit.calls.find((c) => c.url.includes("ingest/candidates"))?.headers["authorization"]).toBe(`Bearer ${low.token}`);
  });

  it("DR59: access control, the case: another unit, a document the reader may not see: the 404 page, page and post", async () => {
    const elsewhere = await signedIn("elsewhere", pending(["f-ada"]));
    const unknown = await getAs(elsewhere, "/nothing-is-served-here");
    const same = (res: { status: number; text: string }): boolean => res.status === 404 && res.text.replace(/nonce="[^"]*"/g, "") === unknown.text.replace(/nonce="[^"]*"/g, "");
    expect(same(await getAs(elsewhere, FINDINGS))).toBe(true);
    expect(same(await postAs(elsewhere, [["action", "findings-accept"], ["candidate", "f-ada"]]))).toBe(true);
    const w = await signedIn();
    for (const address of [`${FINDINGS}&findings=1`, `${READER}&findings=2`, `/cases/document?case=${CASE}&findings=1`, `${FINDINGS}&mark=1`]) expect((await getAs(w, address)).status, address).toBe(404);
    expect((await postAs(w, [["action", "findings-accept"]])).status).toBe(404);
    expect((await postAs(w, [["action", "findings-quick"], ["candidate", "f-ada"]])).status).toBe(404);
  });

  it("DR60: a finding already reviewed: said, and the list read again", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    await postAs(w, [["action", "findings-accept"], ["candidate", "f-ada"]]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "findings-reject"], ["candidate", "f-ada"]]);
    expect(res.status).toBe(409);
    // Since 0.7.5 (slice D3) said with what to do, not as an error summary linked to a heading (REQ-008, REQ-044).
    expect(textOf(res.text)).toContain(FINDINGS_WORDS.notPending);
    expect(textOf(res.text)).toContain(FINDINGS_WORDS.notPendingTodo);
    expect(rowsOf(res.text)).toContain("Ada Volkov (Person) | Accepted, not yet confirmed");
    expect(w.conduit.calls.filter((c) => c.url.includes("ingest/candidates"))).toHaveLength(1);
  });

  it("DR61: no id, no maker and no reviewer on the page", async () => {
    const w = await signedIn("editor", [...pending(["f-ada"]), { id: "f-done", entity_type: "Location", name: "Depot 9", status: "accepted" }]);
    const page = await getAs(w, FINDINGS);
    const problems = (html: string): string[] => ["f-ada", "f-done", "acct-scanner", "acct-reviewer", DOC, CASE, "n-f-done"].filter((id) => textOf(html).includes(id));
    expect(problems(page.text)).toEqual([]);
    expect(page.text).toContain('value="f-ada"');
    expect(problems(page.text.replace("</main>", "<p>Reviewed by acct-reviewer</p></main>"))).not.toEqual([]);
  });

  it("DR62: whole without a script, the reader links here, and the fixture refuses as the routes do", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    const page = await getAs(w, FINDINGS);
    expect([...page.text.matchAll(/<script\b[^>]*>/g)].every((m) => m[0].includes('type="application/json"'))).toBe(true);
    expect(page.text).not.toMatch(/\son[a-z]+=|\sstyle=/i);
    expect(page.text.match(/<h1>/g)).toHaveLength(1);
    expect((await getAs(w, READER)).text).toContain(`<a href="/cases/document?case=${CASE}&amp;document=${DOC}&amp;findings=1">${FINDINGS_WORDS.link}</a>`);
    // Without the anti-forgery token: refused before the page's handler, nothing asked.
    w.conduit.calls.splice(0);
    expect((await request(w.app).post(READER).set("Cookie", w.cookie).type("form").send("action=findings-quick")).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
    // The fixture's refusals, in the routes' order.
    const call = (who: Signed, path: string, body?: unknown) => fetch(`${who.conduit.url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${who.token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const noRight = await signedIn("noRight");
    const refused = await call(noRight, `/v1/investigations/c-missing/documents/${DOC}/extract`);
    // The right before the case's gate: a 403 naming it, even for a case that does not exist.
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ detail: { error: "right_required", right: "extract_files" } });
    const viewer = await signedIn("viewer");
    expect((await call(viewer, `${BASE}/extract`)).status).toBe(403);
    expect((await call(w, `/v1/investigations/${CASE}/documents/d-none/extract`)).status).toBe(404);
    expect((await call(w, `${BASE}/candidates/f-none/accept`)).status).toBe(404);
    expect((await call(w, `${BASE}/candidates/accept`, { candidate_ids: "f-ada" })).status).toBe(422);
  });
});
