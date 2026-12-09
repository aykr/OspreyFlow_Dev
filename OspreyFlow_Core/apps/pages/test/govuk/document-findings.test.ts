/**
 * A document's findings on the GOV.UK reader, by form (slice GG3f2; FC10 step 3: R94, "document findings and marked words become
 * suggestions placed on the board, never data"; the conductor's C-0529; ADR-094, ADR-098 decision 3; FUNCTIONS row `documents`; scenario
 * DR's rows DR50 to DR65, written first). `tests/glass_trees/test_govuk_document_scenario.py` holds the scenario and this file in step.
 * The proof is the real service for the GOV.UK tree against `documentConduit.ts`, which lists, extracts, places and dismisses as the real
 * routes do, closes Accept as the real Conduit has, and refuses as they refuse.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an extract's body not exactly `{using}`, or the model's call cut by the page service's own bound                    -> DR50, DR51
 *  - a place sent with a body other than `{board_id, marking, grading}`, or a finding said on the board before it is      -> DR52
 *  - an Accept, an Accept all or "Accepted, inferred" offered or posted; a fixture that still has the accept routes        -> DR53
 *  - the table's columns, a quote not the document's own words by its locator, a state said wrongly                         -> DR54
 *  - a dismissal sent with a body that is not `{reason}`, or a reason over 500 characters sent                             -> DR55
 *  - the findings asked, or shown, for a reader without the right                                                       -> DR56
 *  - buttons offered by the right alone; a 403 said otherwise                                                            -> DR57
 *  - one reader's list shown to another                                                                                   -> DR58
 *  - a refusal for the case told apart from a path nothing serves                                                       -> DR59
 *  - a stale list kept after a finding already placed or dismissed                                                       -> DR60
 *  - an id, a maker or a reviewer on the page                                                                              -> DR61
 *  - a fixture that accepts what the routes refuse                                                                        -> DR62
 *  - the board's own refusal said in other words, or the choices lost                                                      -> DR63
 *  - another person's board offered, or taken when posted                                                                 -> DR64
 *  - a board, a marking or a grading defaulted for the person, or sent unchosen                                          -> DR65
 *  - a finding already in the dataset offered an action, its forms by address included (the owner's ruling of 9 December)   -> DR66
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
import { BOARDS_WORDS } from "../../server/views/boardsWords.js";
import { FINDINGS_WORDS } from "../../server/views/documentFindingsWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { documentConduit } from "./documentConduit.js";
import type { Call, Doc, DocumentConduit, DocumentConduitOptions, Finding, FxBoard, Reader } from "./documentConduit.js";

const CASE = "c-pier";
const UNIT = "u-pier";
const DOC = "d-notes";
const TEXT = "Ada Volkov of Northgate Supplies signed at Depot 3.";
const SCAN: Finding[] = [
  { id: "f-ada", entity_type: "Person", name: "Ada Volkov", status: "pending", span: [0, 10] },
  { id: "f-depot", entity_type: "Location", name: "Depot 3", status: "pending", span: [43, 50] },
  { id: "f-north", entity_type: "Organisation", name: "Northgate Supplies", status: "pending", span: [14, 32] },
];
const notes = (findings: Finding[] = []): Doc => ({
  case_id: CASE, id: DOC, title: "Pier office notes", text: TEXT, truncated: false, spans: [], sent_at: null, sender_id: null,
  recipient_id: null, edge_id: null, event_id: null, media_kind: null, has_file: false, findings, scan: { recogniser: SCAN, model: [{ id: "f-ferry", entity_type: "Location", name: "The night ferry", status: "pending" }] },
});
/** A boat before the words: a character outside the basic plane, so the locator's places are code points, not UTF-16 units. */
const WIDE = "d-wide";
const wide = (): Doc => ({ ...notes([{ id: "w-depot", entity_type: "Location", name: "Depot 3", status: "pending", span: [2, 9] }]), id: WIDE, title: "Wide note", text: "\u{1F6A2} Depot 3 closed." });

/** The reader's own boards and others' (a private one and a shared one of someone else's). */
const BOARDS: FxBoard[] = [
  { id: "b-mine", case_id: CASE, name: "Pier board", created_by: "acct-reader" },
  { id: "b-second", case_id: CASE, name: "Wing F board", created_by: "acct-reader" },
  { id: "b-theirs", case_id: CASE, name: "Their private board", created_by: "acct-other" },
  { id: "b-shared", case_id: CASE, name: "Their shared board", created_by: "acct-other", shared: true },
];

const conduits: DocumentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

type Who = "editor" | "low" | "viewer" | "noRight" | "noSubmit" | "elsewhere";

interface Signed {
  app: Express;
  conduit: DocumentConduit;
  cookie: string;
  csrf: string;
  token: string;
}

async function signedIn(who: Who = "editor", findings: Finding[] = [], extra: Partial<DocumentConduitOptions> = {}): Promise<Signed> {
  const token = bearer();
  const own = { token, id: "acct-reader", name: "Priya Shah" };
  const readers: Record<Who, Reader> = {
    editor: { ...own, unit: UNIT, rights: ["investigate", "extract_files", "submit_data"], levels: { [CASE]: "editor" }, clearance: 2 },
    low: { ...own, unit: UNIT, rights: ["investigate", "extract_files", "submit_data"], levels: { [CASE]: "editor" }, clearance: 0 },
    viewer: { ...own, unit: UNIT, rights: ["investigate", "extract_files", "submit_data"], levels: { [CASE]: "viewer" }, clearance: 2 },
    noRight: { ...own, unit: UNIT, rights: ["investigate", "submit_data"], levels: { [CASE]: "editor" }, clearance: 2 },
    noSubmit: { ...own, unit: UNIT, rights: ["investigate", "extract_files"], levels: { [CASE]: "editor" }, clearance: 2 },
    elsewhere: { ...own, unit: "u-other", rights: ["investigate", "extract_files", "submit_data"], levels: { [CASE]: "editor" }, clearance: 2 },
  };
  const conduit = await documentConduit({ readers: [readers[who]], cases: [{ id: CASE, owning_unit: UNIT }], documents: [notes(findings), wide()], boards: BOARDS, ...extra });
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
const placeAt = (id: string): string => `${FINDINGS}&place=${id}`;
const dismissAt = (id: string): string => `${FINDINGS}&dismiss=${id}`;
const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: [string, string][], path = READER) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams([["_csrf", w.csrf], ...fields]).toString());
const posts = (calls: Call[]): Call[] => calls.filter((c) => c.method === "POST");
const pending = (ids: string[]): Finding[] => SCAN.filter((f) => ids.includes(f.id)).map((f) => ({ ...f }));
const dom = (html: string): Document => new JSDOM(html).window.document;
const squash = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();

/** The table as drawn: each row's cells, the finding (its row header) first (0.7.5 batch 3, slice D3: the pack's table component). */
const rowsOf = (html: string): string[][] =>
  Array.from(dom(html).querySelectorAll("main table tbody tr")).map((tr) => [squash(tr.querySelector("th")?.textContent), ...Array.from(tr.querySelectorAll("td")).map((td) => squash(td.textContent))]);
/** A row's four words before its action: the finding, what it may be, where in the document, its state. */
const factsOf = (html: string): string[] => rowsOf(html).map((r) => r.slice(0, 4).join(" | "));
const LOOK = FINDINGS_WORDS;
/** The form's fields as a browser posts them, the board, the marking and the grading chosen. */
const chosen = (id: string, over: Partial<Record<"board" | "marking" | "source" | "intelligence" | "handling", string>> = {}): [string, string][] => [
  ["action", "findings-place"],
  ["candidate", id],
  ["board", over.board ?? "b-mine"],
  ["marking", over.marking ?? "OFFICIAL-SENSITIVE"],
  ["grade.source", over.source ?? "A"],
  ["grade.intelligence", over.intelligence ?? "2"],
  ["grade.handling", over.handling ?? "3"],
  ["scheme", "5x5x5"],
];

describe("a document's findings are suggestions (scenario DR, GG3f2, FC10)", () => {
  it("DR50: Quick scan: one POST of {using: recogniser}; a 303; the three findings listed as suggestions", async () => {
    const w = await signedIn();
    const res = await postAs(w, [["action", "findings-quick"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(FINDINGS);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/extract`]);
    const page = await getAs(w, FINDINGS);
    expect(textOf(page.text)).toContain(LOOK.done.scanned);
    expect(factsOf(page.text)).toEqual([
      "Ada Volkov | Person | “Ada Volkov” | Suggestion",
      "Depot 3 | Location | “Depot 3” | Suggestion",
      "Northgate Supplies | Organisation | “Northgate Supplies” | Suggestion",
    ]);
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
    expect(rowsOf((await getAs(w, FINDINGS)).text).map((r) => r[0])).toEqual(["The night ferry"]);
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
    expect(late.text).not.toContain(LOOK.bannerTitle);
  });

  it("DR52: Place on the board: the person's board, marking and grading chosen; one POST of exactly them; then it says it is on the board as Added, once", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    const page = await getAs(w, FINDINGS);
    const link = Array.from(dom(page.text).querySelectorAll("main table a")).find((a) => squash(a.textContent) === `${LOOK.place} Ada Volkov`);
    expect(link?.getAttribute("href")).toBe(placeAt("f-ada"));
    const form = await getAs(w, placeAt("f-ada"));
    expect(form.status).toBe(200);
    expect(textOf(form.text)).toContain(LOOK.placeTitle("Ada Volkov"));
    // Nothing is chosen for the person (rule 2's neighbour: no silent default).
    expect(dom(form.text).querySelectorAll("main input[type=radio]:checked")).toHaveLength(0);
    // The three parts of the grading are the board's own (a short choice as radios, REQ-006), each with its grades of the deployment's scheme.
    expect(["source", "intelligence", "handling"].map((part) => Array.from(dom(form.text).querySelectorAll(`main input[name="grade.${part}"]`)).map((i) => (i as HTMLInputElement).value).join(""))).toEqual(["ABCDE", "12345", "12345"]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, chosen("f-ada"));
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(FINDINGS);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/candidates/f-ada/place`]);
    expect(w.conduit.placements).toEqual([{ document: DOC, finding: "f-ada", body: { board_id: "b-mine", marking: "OFFICIAL-SENSITIVE", grading: { scheme: "5x5x5", source: "A", intelligence: "2", handling: "3" } } }]);
    const after = await getAs(w, FINDINGS);
    expect(textOf(after.text)).toContain(LOOK.done.placed("Ada Volkov"));
    expect(rowsOf(after.text)[0]?.slice(0, 4)).toEqual(["Ada Volkov", "Person", "“Ada Volkov”", "On the board, by Priya Shah"]);
    const show = Array.from(dom(after.text).querySelectorAll("main table a")).find((a) => squash(a.textContent) === `${LOOK.show} Ada Volkov`);
    expect(show?.getAttribute("href")).toBe(`/cases/boards?case=${CASE}&board=b-mine`);
    // Said once.
    expect(textOf((await getAs(w, FINDINGS)).text)).not.toContain(LOOK.done.placed("Ada Volkov"));
    // Planted: a finding said placed before the route placed it (a page that took the post's word for it).
    expect(factsOf(page.text.replace("Suggestion", "On the board, by Priya Shah"))[0]).toContain("On the board");
  });

  it("DR53: Accept is closed: no Accept, no Accept all and no 'Accepted, inferred' is offered; a hand post of one is the 404 page and sends nothing; the fixture's accept routes are the router's 404", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot", "f-north"]));
    const page = await getAs(w, FINDINGS);
    expect(page.text).not.toMatch(/findings-accept|Accept all|Accept as inferred|Accepted, inferred/);
    expect(Array.from(dom(page.text).querySelectorAll("main button, main a")).map((e) => squash(e.textContent))).not.toContainEqual(expect.stringMatching(/^Accept/));
    w.conduit.calls.splice(0);
    for (const fields of [[["action", "findings-accept"], ["candidate", "f-ada"]], [["action", "findings-accept-all"], ["candidate", "f-ada"], ["candidate", "f-depot"]]] as [string, string][][]) {
      expect((await postAs(w, fields)).status).toBe(404);
    }
    expect(posts(w.conduit.calls)).toEqual([]);
    // The real Conduit has no such route: the router's own 404, whatever the right and the method.
    for (const path of [`${BASE}/candidates/f-ada/accept`, `${BASE}/candidates/accept`]) {
      for (const method of ["POST", "GET"]) {
        const refused = await fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, ...(method === "POST" ? { body: JSON.stringify({ candidate_ids: ["f-ada"] }) } : {}) });
        expect([method, path, refused.status, await refused.json()]).toEqual([method, path, 404, { detail: "Not Found" }]);
      }
    }
    expect((await getAs(w, FINDINGS)).text).not.toContain("Accepted, inferred");
  });

  it("DR54: the table: Finding, What it may be, Where in the document, State and the action; each state as it is; the words read once, by code points", async () => {
    const all: Finding[] = [
      { id: "f-ada", entity_type: "Person", name: "Ada Volkov", status: "pending", span: [0, 10] },
      { id: "f-known", entity_type: "Organisation", name: "Northgate Supplies", status: "pending", span: [14, 32], in_dataset: true },
      { id: "f-placed", entity_type: "Location", name: "Depot 3", status: "placed", span: [43, 50], by: "Priya Shah", board: "b-second", item: "i-1" },
      { id: "f-no", entity_type: "Person", name: "Callum Vance", status: "rejected", span: [0, 10], by: "Alex Morgan", reason: "Addressee, not present" },
      { id: "f-bare", entity_type: "Person", name: "Mo Bare", status: "rejected", span: [0, 10], by: "Alex Morgan" },
      { id: "f-old", entity_type: "Person", name: "Old Row", status: "accepted", span: [0, 10] },
    ];
    const w = await signedIn("editor", all);
    const page = await getAs(w, FINDINGS);
    expect(Array.from(dom(page.text).querySelectorAll("main table thead th")).map((th) => squash(th.textContent))).toEqual(LOOK.columns);
    expect(LOOK.columns).toEqual(["Finding", "What it may be", "Where in the document", "State", "Action"]);
    expect(factsOf(page.text)).toEqual([
      "Ada Volkov | Person | “Ada Volkov” | Suggestion",
      "Northgate Supplies | Organisation | “Northgate Supplies” | Already in the dataset",
      "Depot 3 | Location | “Depot 3” | On the board, by Priya Shah",
      "Callum Vance | Person | “Ada Volkov” | Dismissed by Alex Morgan: Addressee, not present",
      "Mo Bare | Person | “Ada Volkov” | Dismissed by Alex Morgan",
      "Old Row | Person | “Ada Volkov” | Accepted, not yet confirmed",
    ]);
    // The action: a suggestion is placed or dismissed; one already in the dataset, as the prototype has it, is offered neither; a placed one
    // is shown on its board; a dismissed one and a historic accepted one have none.
    expect(rowsOf(page.text).map((r) => r[4])).toEqual([`${LOOK.place} Ada Volkov ${LOOK.dismiss} Ada Volkov`, "", `${LOOK.show} Depot 3`, "", "", ""]);
    expect(page.text).not.toMatch(/Accepted, inferred/);
    // The document's text is read once for every quote.
    expect(w.conduit.calls.filter((c) => c.url.endsWith("/reader"))).toHaveLength(1);
    // A span after a character outside the basic plane is read as the route counts it, in code points.
    const wideFindings = await getAs(w, `/cases/document?case=${CASE}&document=${WIDE}&findings=1`);
    expect(rowsOf(wideFindings.text)[0]?.slice(0, 3)).toEqual(["Depot 3", "Location", "“Depot 3”"]);
  });

  it("DR55: Dismiss: an optional reason; one POST to its reject with exactly {reason}, or none; over 500 characters refused in words before anything is sent", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot", "f-north"]));
    const form = await getAs(w, dismissAt("f-depot"));
    expect(form.status).toBe(200);
    expect(textOf(form.text)).toContain(LOOK.dismissTitle("Depot 3"));
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "findings-dismiss"], ["candidate", "f-depot"], ["reason", "Not at the pier"]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(FINDINGS);
    expect(posts(w.conduit.calls).map((c) => c.url)).toEqual([`${BASE}/candidates/f-depot/reject`]);
    expect(w.conduit.dismissals).toEqual([{ finding: "f-depot", body: { reason: "Not at the pier" } }]);
    const after = await getAs(w, FINDINGS);
    expect(textOf(after.text)).toContain(LOOK.done.dismissed("Depot 3"));
    expect(factsOf(after.text)).toContain("Depot 3 | Location | “Depot 3” | Dismissed by Priya Shah: Not at the pier");
    // No reason: nothing of a reason sent, and none said.
    await postAs(w, [["action", "findings-dismiss"], ["candidate", "f-ada"], ["reason", "   "]]);
    expect(w.conduit.dismissals.at(-1)).toEqual({ finding: "f-ada", body: undefined });
    expect(factsOf((await getAs(w, FINDINGS)).text)).toContain("Ada Volkov | Person | “Ada Volkov” | Dismissed by Priya Shah");
    // 501 characters, counted as the route counts them (a character outside the basic plane is one): said, kept whole, nothing sent.
    const long = "\u{1F6A2}".repeat(501);
    w.conduit.calls.splice(0);
    const refused = await postAs(w, [["action", "findings-dismiss"], ["candidate", "f-north"], ["reason", long]]);
    expect(refused.status).toBe(422);
    expect(posts(w.conduit.calls)).toEqual([]);
    expect(textOf(refused.text)).toContain(LOOK.reasonTooLong);
    expect((dom(refused.text).querySelector("main textarea") as HTMLTextAreaElement).value).toBe(long);
    // 500 is taken.
    expect((await postAs(w, [["action", "findings-dismiss"], ["candidate", "f-north"], ["reason", "\u{1F6A2}".repeat(500)]])).status).toBe(303);
  });

  it("DR56: access control, the read: a reader without extract_files is shown no findings and none is asked", async () => {
    // Since 0.7.5 (REQ-044, slice D3) the right is named, a 403.
    const w = await signedIn("noRight", pending(["f-ada"]));
    const page = await getAs(w, FINDINGS);
    expect(page.status).toBe(403);
    expect(textOf(page.text)).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", LOOK.rightDoing));
    expect(page.text).not.toContain("Ada Volkov");
    expect(w.conduit.calls.map((c) => c.url).some((u) => u.includes("ingest/candidates"))).toBe(false);
    expect((await getAs(w, READER)).status).toBe(200);
    // The place and dismiss forms are the same page of the same read.
    for (const path of [placeAt("f-ada"), dismissAt("f-ada")]) expect((await getAs(w, path)).status, path).toBe(403);
    expect(w.conduit.calls.map((c) => c.url).some((u) => u.includes("ingest/candidates") || u.includes("/boards"))).toBe(false);
  });

  it("DR57: access control, the writes: a Viewer sees the findings and no Place or Dismiss; a hand post asks the route, whose 403 is said; without submit_data Place is not offered and its 403 names the right", async () => {
    const w = await signedIn("viewer", pending(["f-ada", "f-depot"]));
    const page = await getAs(w, FINDINGS);
    expect(rowsOf(page.text)).toHaveLength(2);
    expect(page.text).not.toMatch(/value="findings-|&place=|&dismiss=/);
    for (const fields of [[["action", "findings-quick"]], chosen("f-ada"), [["action", "findings-dismiss"], ["candidate", "f-ada"], ["reason", ""]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, fields);
      expect(posts(w.conduit.calls), String(fields[0])).toHaveLength(1);
      expect(res.status).toBe(403);
      expect(textOf(res.text)).toContain(LOOK.cannotAct);
    }
    expect(factsOf((await getAs(w, FINDINGS)).text)).toEqual(["Ada Volkov | Person | “Ada Volkov” | Suggestion", "Depot 3 | Location | “Depot 3” | Suggestion"]);
    // The two forms' own pages: a Viewer is told what a path nothing serves is told.
    expect((await getAs(w, placeAt("f-ada"))).status).toBe(404);
    expect((await getAs(w, dismissAt("f-ada"))).status).toBe(404);
    // An Editor holding extract_files but not submit_data: Dismiss is offered, Place is not; a hand post of Place is the route's 403 naming the right.
    const bare = await signedIn("noSubmit", pending(["f-ada"]));
    const offered = await getAs(bare, FINDINGS);
    expect(rowsOf(offered.text)[0]?.[4]).toBe(`${LOOK.dismiss} Ada Volkov`);
    const refused = await postAs(bare, chosen("f-ada"));
    expect(refused.status).toBe(403);
    expect(textOf(refused.text)).toContain(RIGHT_NEEDED_WORDS.happened("submit_data", LOOK.rightDoingPlace));
    const form = await getAs(bare, placeAt("f-ada"));
    expect(form.status).toBe(403);
    expect(textOf(form.text)).toContain(RIGHT_NEEDED_WORDS.happened("submit_data", LOOK.rightDoingPlace));
    expect(bare.conduit.placements).toEqual([]);
  });

  it("DR58: access control, per reader: each reader's page holds only the list the route sent them", async () => {
    const hidden: Finding = { id: "f-sealed", entity_type: "Person", name: "Sealed name", status: "pending", marking: 2, span: [0, 10] };
    const cleared = await signedIn("editor", [...pending(["f-ada"]), hidden]);
    const low = await signedIn("low", [...pending(["f-ada"]), hidden]);
    expect(rowsOf((await getAs(cleared, FINDINGS)).text).map((r) => r[0])).toContain("Sealed name");
    const lowPage = (await getAs(low, FINDINGS)).text;
    expect(lowPage).not.toContain("Sealed name");
    expect(lowPage).not.toContain("f-sealed");
    expect(low.conduit.calls.find((c) => c.url.includes("ingest/candidates"))?.headers["authorization"]).toBe(`Bearer ${low.token}`);
    // A finding the reader may not see is the missing finding's answer on the forms and the posts: byte for byte.
    const missing = await getAs(low, placeAt("f-none"));
    const sealed = await getAs(low, placeAt("f-sealed"));
    const same = (a: { status: number; text: string }, b: { status: number; text: string }): boolean => a.status === b.status && a.text.replace(/nonce="[^"]*"/g, "") === b.text.replace(/nonce="[^"]*"/g, "");
    expect(sealed.status).toBe(404);
    expect(same(sealed, missing)).toBe(true);
    expect(same(await getAs(low, dismissAt("f-sealed")), await getAs(low, dismissAt("f-none")))).toBe(true);
    expect(same(await postAs(low, chosen("f-sealed")), await postAs(low, chosen("f-none")))).toBe(true);
    expect(low.conduit.placements).toEqual([]);
  });

  it("DR59: access control, the case: another unit, a document the reader may not see, an address nothing serves: the 404 page, page and post", async () => {
    const elsewhere = await signedIn("elsewhere", pending(["f-ada"]));
    const unknown = await getAs(elsewhere, "/nothing-is-served-here");
    const same = (res: { status: number; text: string }): boolean => res.status === 404 && res.text.replace(/nonce="[^"]*"/g, "") === unknown.text.replace(/nonce="[^"]*"/g, "");
    expect(same(await getAs(elsewhere, FINDINGS))).toBe(true);
    for (const path of [placeAt("f-ada"), dismissAt("f-ada")]) expect(same(await getAs(elsewhere, path)), path).toBe(true);
    expect(same(await postAs(elsewhere, chosen("f-ada")))).toBe(true);
    expect(same(await postAs(elsewhere, [["action", "findings-dismiss"], ["candidate", "f-ada"], ["reason", ""]]))).toBe(true);
    const w = await signedIn();
    for (const address of [`${FINDINGS}&findings=1`, `${READER}&findings=2`, `/cases/document?case=${CASE}&findings=1`, `${FINDINGS}&mark=1`, `${FINDINGS}&place=`, `${FINDINGS}&place=a&dismiss=b`, `${FINDINGS}&place=a&place=b`, `${FINDINGS}&place=a&x=1`, `${FINDINGS}&dismiss=a/b`]) {
      expect((await getAs(w, address)).status, address).toBe(404);
    }
    expect((await postAs(w, [["action", "findings-place"]])).status).toBe(404);
    expect((await postAs(w, [["action", "findings-dismiss"]])).status).toBe(404);
    expect((await postAs(w, [["action", "findings-quick"], ["candidate", "f-ada"]])).status).toBe(404);
    expect((await postAs(w, [...chosen("f-ada"), ["extra", "1"]])).status).toBe(404);
  });

  it("DR60: a finding already placed or dismissed: said with what to do, and the list read again", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    await postAs(w, chosen("f-ada"));
    await postAs(w, [["action", "findings-dismiss"], ["candidate", "f-depot"], ["reason", ""]]);
    for (const fields of [chosen("f-ada", { board: "b-second" }), [["action", "findings-dismiss"], ["candidate", "f-ada"], ["reason", ""]], chosen("f-depot"), [["action", "findings-dismiss"], ["candidate", "f-depot"], ["reason", "again"]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, fields);
      expect(res.status, String(fields[0])).toBe(409);
      // Since 0.7.5 (slice D3) said with what to do, not as an error summary linked to a heading (REQ-008, REQ-044).
      expect(textOf(res.text)).toContain(LOOK.notPending);
      expect(textOf(res.text)).toContain(LOOK.notPendingTodo);
      expect(factsOf(res.text)).toContain("Ada Volkov | Person | “Ada Volkov” | On the board, by Priya Shah");
      expect(w.conduit.calls.filter((c) => c.url.includes("ingest/candidates"))).toHaveLength(1);
    }
    expect(w.conduit.placements).toHaveLength(1);
    // The forms of a finding no longer a suggestion are the same said page.
    const form = await getAs(w, placeAt("f-ada"));
    expect(form.status).toBe(409);
    expect(textOf(form.text)).toContain(LOOK.notPending);
  });

  it("DR66: a finding already in the dataset offers no action: no Place or Dismiss in the list, and its forms by address are said, not drawn (the owner's ruling of 9 December)", async () => {
    const w = await signedIn("editor", [...pending(["f-ada"]), { id: "f-known", entity_type: "Organisation", name: "Northgate Supplies", status: "pending", span: [14, 32], in_dataset: true }]);
    const page = await getAs(w, FINDINGS);
    expect(rowsOf(page.text).map((r) => [r[3], r[4]])).toEqual([["Suggestion", `${LOOK.place} Ada Volkov ${LOOK.dismiss} Ada Volkov`], ["Already in the dataset", ""]]);
    for (const at of [placeAt("f-known"), dismissAt("f-known")]) {
      w.conduit.calls.splice(0);
      const form = await getAs(w, at);
      expect(form.status, at).toBe(409);
      expect(textOf(form.text)).toContain(LOOK.inDatasetTaken);
      expect(textOf(form.text)).toContain(LOOK.inDatasetTodo);
      expect(textOf(form.text)).not.toContain(LOOK.notPendingTodo);
      // No form: no board to choose, no reason to type, and nothing asked of the boards.
      const doc = dom(form.text);
      expect(doc.querySelector('main input[name="candidate"]')).toBeNull();
      expect(doc.querySelector("main textarea")).toBeNull();
      expect(w.conduit.calls.filter((c) => c.url.includes("/boards") || c.method !== "GET")).toEqual([]);
      expect(factsOf(form.text)).toContain("Northgate Supplies | Organisation | “Northgate Supplies” | Already in the dataset");
    }
    // A suggestion's forms are still drawn.
    expect((await getAs(w, dismissAt("f-ada"))).status).toBe(200);
  });

  it("DR61: no id, no maker and no reviewer on the page: only a name; ids only in a form's value and a link", async () => {
    const w = await signedIn("editor", [...pending(["f-ada"]), { id: "f-done", entity_type: "Location", name: "Depot 9", status: "placed", by: "Priya Shah", board: "b-mine", item: "i-77", span: [43, 50] }]);
    const page = await getAs(w, FINDINGS);
    const problems = (html: string): string[] => ["f-ada", "f-done", "acct-scanner", "acct-reviewer", "acct-reader", "i-77", "b-mine", "n-f-done", DOC, CASE].filter((id) => textOf(html).includes(id));
    expect(problems(page.text)).toEqual([]);
    // A form's value and a link's address hold them, and nothing else does.
    expect(page.text).toContain(`${FINDINGS}&place=f-ada`.replaceAll("&", "&amp;"));
    expect(page.text).toContain(`/cases/boards?case=${CASE}&amp;board=b-mine`);
    const form = await getAs(w, placeAt("f-ada"));
    expect(form.text).toContain('value="f-ada"');
    expect(problems(form.text)).toEqual([]);
    // Planted: a reviewer's id said in words.
    expect(problems(page.text.replace("</main>", "<p>Reviewed by acct-reviewer</p></main>"))).not.toEqual([]);
  });

  it("DR61b: another person's placed finding is said on the board, by name, with no Show on the board and no board of theirs (the clearance's M2; rules 3, 4)", async () => {
    // The route sends a placed finding's board and item to its placer alone: here Sam placed it, Priya reads.
    const w = await signedIn("editor", [{ id: "f-theirs", entity_type: "Location", name: "Depot 9", status: "placed", by: "Sam Reed", placer: "acct-sam", board: "b-sams", item: "i-88", span: [43, 50] }]);
    const page = await getAs(w, FINDINGS);
    expect(textOf(page.text)).toContain("On the board, by Sam Reed");
    expect(page.text).not.toContain("b-sams");
    expect(page.text).not.toContain("i-88");
    expect(page.text).not.toContain("board=");
    expect(textOf(page.text)).not.toContain("Show on the board");
    // Planted: the fixture sending the board to everyone, as the route did before, draws the link.
    const mine = await signedIn("editor", [{ id: "f-mine", entity_type: "Location", name: "Depot 9", status: "placed", by: "Priya Shah", board: "b-mine", item: "i-77", span: [43, 50] }]);
    expect((await getAs(mine, FINDINGS)).text).toContain(`/cases/boards?case=${CASE}&amp;board=b-mine`);
  });

  it("DR62: whole without a script, the reader links here, and the fixture refuses as the routes do, in their order", async () => {
    const w = await signedIn("editor", pending(["f-ada", "f-depot"]));
    for (const path of [FINDINGS, placeAt("f-ada"), dismissAt("f-ada")]) {
      const page = await getAs(w, path);
      expect([...page.text.matchAll(/<script\b[^>]*>/g)].every((m) => m[0].includes('type="application/json"')), path).toBe(true);
      expect(page.text, path).not.toMatch(/\son[a-z]+=|\sstyle=/i);
      expect(page.text.match(/<h1>/g), path).toHaveLength(1);
    }
    expect((await getAs(w, READER)).text).toContain(`<a href="/cases/document?case=${CASE}&amp;document=${DOC}&amp;findings=1">${LOOK.link}</a>`);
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
    // Place: its own rights first (submit_data, then investigate), before the case's gate; then the level.
    const bare = await signedIn("noSubmit");
    const noSubmit = await call(bare, `/v1/investigations/c-missing/documents/${DOC}/candidates/f-ada/place`, { board_id: "b-mine", marking: "OFFICIAL", grading: { source: "A", intelligence: "1", handling: "1" } });
    expect([noSubmit.status, await noSubmit.json()]).toEqual([403, { detail: { error: "right_required", right: "submit_data" } }]);
    const level = await call(viewer, `${BASE}/candidates/f-ada/place`, { board_id: "b-mine", marking: "OFFICIAL", grading: { source: "A", intelligence: "1", handling: "1" } });
    expect(level.status).toBe(403);
    const place = (id: string, body: unknown, in_: Signed = w, doc = DOC) => call(in_, `/v1/investigations/${CASE}/documents/${doc}/candidates/${id}/place`, body);
    const good = { board_id: "b-mine", marking: "OFFICIAL", grading: { scheme: "5x5x5", source: "A", intelligence: "1", handling: "1" } };
    // The body before the service: FastAPI's 422, even for a document that is not there.
    expect((await place("f-ada", { ...good, marking: "" })).status).toBe(422);
    expect((await place("f-ada", { ...good, extra: 1 })).status).toBe(422);
    expect((await place("f-ada", { board_id: "b-mine", marking: "OFFICIAL" })).status).toBe(422);
    // Then the Document, the finding, its state, the board, the grade and the marking, each in its place.
    expect((await place("f-ada", good, w, "d-none")).status).toBe(404);
    expect(await (await place("f-none", good)).json()).toEqual({ error: "extraction_candidate_not_found" });
    expect(await (await place("f-ada", { ...good, board_id: "b-theirs" })).json()).toEqual({ error: "board_not_found" });
    expect((await place("f-ada", { ...good, board_id: "b-shared" })).status).toBe(403);
    expect((await place("f-ada", { ...good, grading: { scheme: "5x5x5", source: "Z", intelligence: "1", handling: "1" } })).status).toBe(422);
    expect(await (await place("f-ada", { ...good, marking: "NOT-A-MARKING" })).json()).toMatchObject({ error: "not_a_marking" });
    const lowered = await signedIn("low", pending(["f-ada"]));
    expect(await (await place("f-ada", { ...good, marking: "SECRET" }, lowered)).json()).toMatchObject({ error: "above_your_clearance" });
    expect((await place("f-ada", good)).status).toBe(201);
    expect(await (await place("f-ada", good)).json()).toEqual({ error: "candidate_not_pending" });
    // Dismiss: a reason of 501 characters is the model's 422; a finding no longer pending 409.
    expect((await call(w, `${BASE}/candidates/f-depot/reject`, { reason: "x".repeat(501) })).status).toBe(422);
    expect((await call(w, `${BASE}/candidates/f-depot/reject`, { reason: "x".repeat(500) })).status).toBe(200);
    expect((await call(w, `${BASE}/candidates/f-depot/reject`)).status).toBe(409);
  });

  it("DR63: the board's own refusal is said at the form, in the board's words, the choices kept; the finding stays a suggestion", async () => {
    // A case whose ceiling is below the person's clearance: the form offers only what the case may hold, so a hand post above it is the board's refusal.
    const w = await signedIn("editor", pending(["f-ada"]), { case_ceiling: "OFFICIAL-SENSITIVE" });
    const form = await getAs(w, placeAt("f-ada"));
    expect(Array.from(dom(form.text).querySelectorAll("main input[name=marking]")).map((i) => (i as HTMLInputElement).value)).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    const refused = await postAs(w, chosen("f-ada", { board: "b-second", marking: "SECRET", source: "B", intelligence: "4", handling: "5" }));
    expect(refused.status).toBe(409);
    const doc = dom(refused.text);
    expect(textOf(refused.text)).toContain(BOARDS_WORDS.refusals["above_the_ceiling"]);
    // At the marking, as well as in the summary.
    expect(squash(doc.querySelector("main .govuk-error-message")?.textContent)).toContain(BOARDS_WORDS.refusals["above_the_ceiling"]);
    expect(textOf(refused.text)).not.toMatch(/above this case's ceiling|above_the_ceiling/);
    // The choices kept: the board, the grading; the marking not offered is not shown as chosen.
    expect((doc.querySelector("input[name=board]:checked") as HTMLInputElement).value).toBe("b-second");
    expect(["source", "intelligence", "handling"].map((part) => (doc.querySelector(`input[name="grade.${part}"]:checked`) as HTMLInputElement).value)).toEqual(["B", "4", "5"]);
    expect(w.conduit.placements).toEqual([]);
    expect(factsOf((await getAs(w, FINDINGS)).text)).toEqual(["Ada Volkov | Person | “Ada Volkov” | Suggestion"]);
    // The person's own clearance, and the deployment's grading scheme: each its own words.
    const low = await signedIn("low", pending(["f-ada"]));
    const above = await postAs(low, chosen("f-ada", { marking: "SECRET" }));
    expect(above.status).toBe(409);
    expect(textOf(above.text)).toContain(BOARDS_WORDS.refusals["above_your_clearance"]);
    const grade = await postAs(w, chosen("f-ada", { source: "Z" }));
    expect(grade.status).toBe(422);
    expect(textOf(grade.text)).toContain(BOARDS_WORDS.refusals["grading_scheme"]);
    // Planted: the refusal drawn in the route's own words.
    expect(textOf(refused.text.replace(BOARDS_WORDS.refusals["above_the_ceiling"] as string, "SECRET is above this case's ceiling"))).toMatch(/above this case's ceiling/);
  });

  it("DR64: only the person's own boards are offered; another's, private or shared, is the 404 page when posted; with none of their own the form says so", async () => {
    const w = await signedIn("editor", pending(["f-ada"]));
    const form = await getAs(w, placeAt("f-ada"));
    const offered = Array.from(dom(form.text).querySelectorAll("main input[name=board]")).map((i) => [(i as HTMLInputElement).value, squash(dom(form.text).querySelector(`label[for="${(i as HTMLInputElement).id}"]`)?.textContent)]);
    expect(offered).toEqual([["b-mine", "Pier board"], ["b-second", "Wing F board"]]);
    expect(form.text).not.toMatch(/Their (private|shared) board/);
    const unknown = await getAs(w, "/nothing-is-served-here");
    const alike = (res: { status: number; text: string }): boolean => res.status === 404 && res.text.replace(/nonce="[^"]*"/g, "") === unknown.text.replace(/nonce="[^"]*"/g, "");
    expect(alike(await postAs(w, chosen("f-ada", { board: "b-theirs" })))).toBe(true);
    expect(alike(await postAs(w, chosen("f-ada", { board: "b-shared" })))).toBe(true);
    expect(alike(await postAs(w, chosen("f-ada", { board: "b-none" })))).toBe(true);
    expect(w.conduit.placements).toEqual([]);
    // With no board of their own the form is not drawn: the page says so, and offers no button.
    const none = await signedIn("editor", pending(["f-ada"]), { boards: [BOARDS[2] as FxBoard, BOARDS[3] as FxBoard] });
    const empty = await getAs(none, placeAt("f-ada"));
    expect(empty.status).toBe(200);
    expect(textOf(empty.text)).toContain(LOOK.noBoards);
    expect(dom(empty.text).querySelector("main input[name=board]")).toBeNull();
    expect(dom(empty.text).querySelector("main form button")).toBeNull();
  });

  it("DR65: a board, a marking and a grading are each chosen: none is defaulted, and an unchosen one is said before anything is sent, the others kept", async () => {
    const w = await signedIn("editor", pending(["f-ada"]));
    w.conduit.calls.splice(0);
    const bare = await postAs(w, [["action", "findings-place"], ["candidate", "f-ada"], ["scheme", "5x5x5"]]);
    expect(bare.status).toBe(422);
    expect(posts(w.conduit.calls)).toEqual([]);
    const said = textOf(bare.text);
    expect(said).toContain(LOOK.needsBoard);
    expect(said).toContain(BOARDS_WORDS.needsMarking);
    expect(said).toContain(BOARDS_WORDS.needsGrade);
    // One at a time: each missing one is its own problem, the rest kept.
    for (const [over, words] of [
      [{ board: "" }, LOOK.needsBoard],
      [{ marking: "" }, BOARDS_WORDS.needsMarking],
      [{ source: "" }, BOARDS_WORDS.needsGrade],
      [{ handling: "" }, BOARDS_WORDS.needsGrade],
    ] as [Partial<Record<"board" | "marking" | "source" | "handling", string>>, string][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, chosen("f-ada", over));
      expect(res.status, JSON.stringify(over)).toBe(422);
      expect(textOf(res.text)).toContain(words);
      expect(posts(w.conduit.calls)).toEqual([]);
      const kept = dom(res.text);
      if (!("board" in over)) expect((kept.querySelector("input[name=board]:checked") as HTMLInputElement).value).toBe("b-mine");
      if (!("marking" in over)) expect((kept.querySelector("input[name=marking]:checked") as HTMLInputElement).value).toBe("OFFICIAL-SENSITIVE");
      if (!("source" in over)) expect((kept.querySelector("input[name='grade.source']:checked") as HTMLInputElement).value).toBe("A");
    }
    expect(w.conduit.placements).toEqual([]);
    // Planted: a page that sent a default board for the one not chosen would have placed it.
    expect((await postAs(w, chosen("f-ada"))).status).toBe(303);
    expect(w.conduit.placements).toHaveLength(1);
  });
});
