/**
 * The document reader and its add-a-file form against the UX rows of 0.7.5 (batch 3, slice D1): every state through `checkPage` and the
 * review's rules (REQ-072), no internal name (REQ-058: a mark's type said in words, never `Endpoint` or `msisdn`), a refusal for want of a
 * right said in words (REQ-044), a document with nothing marked that says what to do next (REQ-040), each of the form's problems in the
 * summary and at its own field (REQ-008), and the template on the pack's components in `views/`.
 *
 * Which test fails if this is broken:
 *  - a state that breaks an every-page rule or a review rule                            -> DX1
 *  - a mark's type drawn as its code                                                    -> DX2
 *  - the reader's or the upload's 403 right_required, or the form asked without the right, drawn as "Page not found"; a 404 drawn
 *    otherwise                                                                          -> DX3
 *  - a document with nothing marked that offers no next step                            -> DX4
 *  - the form's problems in the summary but not at their fields                         -> DX5
 *  - the template still in tree-govuk/                                                  -> DX6
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FINDINGS_WORDS as W } from "../../server/views/documentFindingsWords.js";
import { ADD_WORDS, DOCUMENT_WORDS } from "../../server/views/documentWords.js";
import { MARK_WORDS } from "../../server/views/documentMarkWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms, checkPageWithGroups } from "../support/formRules.js";
import { csrfFromPage, request } from "../support/http.js";
import { textOf } from "../support/studioWorld.js";

afterEach(closeAll);
// Each state is drawn, then checked for accessibility: a case of several states takes some seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const CASE = "c-quay";
const READER = `/cases/document?case=${CASE}&document=d-gate`;
const ADD = `/cases/document?case=${CASE}&add=1`;
const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOUNDARY = "----kit-boundary";

const dom = (html: string): Document => new JSDOM(html).window.document;

/** The add form posted as a browser posts it, multipart, its token first, then the fields and the file. */
async function postAdd(page: OpenedPage, fields: Record<string, string>, file?: { name: string; data: Buffer }): Promise<OpenedPage> {
  const parts = [["_csrf", csrfFromPage(page.html)], ...Object.entries(fields)].map(([name, value]) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
  const chunks: Buffer[] = [Buffer.from(parts.join(""))];
  const named = file ?? { name: "", data: Buffer.alloc(0) };
  chunks.push(Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${named.name}"\r\nContent-Type: image/png\r\n\r\n`), named.data, Buffer.from(`\r\n--${BOUNDARY}--\r\n`));
  const res = await request(page.app).post(`/cases/document?case=${CASE}`).set("Cookie", page.cookie).set("Content-Type", `multipart/form-data; boundary=${BOUNDARY}`).send(Buffer.concat(chunks));
  return { ...page, url: `/cases/document?case=${CASE}`, status: res.status, html: res.text, text: textOf(res.text), res };
}

describe("the document reader and adding a file, and the UX rows (batch 3, slice D1)", () => {
  it("DX1: every state keeps the every-page rows and the review's rules", async () => {
    for (const [path, recording] of [
      [READER, "document-reader"],
      [READER, "document-no-marks"],
      [READER, "document-no-right"],
      [ADD, "document-add"],
      [ADD, "document-add-no-right"],
    ] as const) {
      const page = await openPage(path, { recording });
      await checkPage(page);
      checkForms(page);
    }
    const problems = await postAdd(await openPage(ADD, { recording: "document-add" }), { classification: "", legal_basis: "" });
    expect(problems.status).toBe(422);
    await checkPageWithGroups(problems);
    checkForms(problems);
  });

  it("DX2: each mark's type is said in words, never as the type's code", async () => {
    const page = await openPage(READER, { recording: "document-reader" });
    const types = Array.from(dom(page.html).querySelectorAll("main table tbody tr")).map((tr) => (tr.querySelectorAll("td")[0]?.textContent ?? "").trim());
    expect(types).toEqual(["Phone number or address", "Organisation", "Phone number"]);
    expect(page.text).not.toMatch(/\bEndpoint\b|\bmsisdn\b/);
  });

  it("DX3: a refusal for want of a right says which right and to ask an administrator; a document not there stays not found", async () => {
    const reader = await openPage(READER, { recording: "document-no-right" });
    expect(reader.status).toBe(403);
    expect(reader.text).toContain(RIGHT_NEEDED_WORDS.happened("investigate", DOCUMENT_WORDS.rightDoing));
    expect(reader.text).toContain(RIGHT_NEEDED_WORDS.todo);
    expect(reader.text).not.toContain("Page not found");
    const form = await openPage(ADD, { recording: "document-add-no-right" });
    expect(form.status).toBe(403);
    expect(form.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", ADD_WORDS.rightDoing));
    // The rights alone decide it: nothing of the case is asked.
    expect(form.calls).not.toContain("GET /v1/investigations");
    const upload = await postAdd(await openPage(ADD, { recording: "document-add" }), { classification: "OFFICIAL", legal_basis: "Consent of the harbour master" }, { name: "gate.png", data: Buffer.from("png") });
    expect(upload.status).toBe(403);
    expect(upload.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", ADD_WORDS.rightDoing));
    const gone = await openPage(READER, { recording: "document-gone" });
    expect(gone.status).toBe(404);
    expect(gone.text).toContain("Page not found");
  });

  it("DX4: a document with nothing marked says so and links to marking words in it", async () => {
    const page = await openPage(READER, { recording: "document-no-marks" });
    expect(page.text).toContain(DOCUMENT_WORDS.noMarks);
    // The next step is with the sentence that says nothing is marked (the empty state), not somewhere else on the page.
    const said = Array.from(dom(page.html).querySelectorAll("main p")).find((p) => (p.textContent ?? "").includes(DOCUMENT_WORDS.noMarks));
    expect(said?.querySelector("a")?.textContent).toBe(MARK_WORDS.link);
    const marked = await follow(page, MARK_WORDS.link);
    expect(marked.url).toBe(`${READER}&mark=1`);
    // The way to mark words is offered once.
    expect(Array.from(dom(page.html).querySelectorAll("main a")).filter((a) => a.textContent === MARK_WORDS.link)).toHaveLength(1);
  });

  it("DX5: each of the form's problems is in the summary, linked to its field, and said at that field", async () => {
    const page = await postAdd(await openPage(ADD, { recording: "document-add" }), { classification: "", legal_basis: "" });
    const doc = dom(page.html);
    const links = Array.from(doc.querySelectorAll(".govuk-error-summary a")).map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
    expect(links).toEqual([
      [ADD_WORDS.needMarking, "#marking"],
      [ADD_WORDS.needLegal, "#legal-basis"],
      [ADD_WORDS.needFile, "#file-to-add"],
    ]);
    expect(doc.getElementById("marking-error")?.textContent).toContain(ADD_WORDS.needMarking);
    expect(doc.getElementById("legal-basis-error")?.textContent).toContain(ADD_WORDS.needLegal);
    expect(doc.getElementById("file-to-add-error")?.textContent).toContain(ADD_WORDS.needFile);
    expect(page.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
  });

  it("DX6: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "document.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "document.njk"))).toBe(false);
  });
});

/**
 * Marking words as an entity (slice D2). Which test fails if this is broken:
 *  - a state of the form, its problems or its places that breaks an every-page rule or a review rule   -> DY1
 *  - "asserted" or "Endpoint" on the form; the notice of a mark that reads "as a Organisation"        -> DY2
 *  - no extract_files, or the route's 403 right_required, said without the right; a Viewer told nothing of the level -> DY3
 *  - marking, or choosing among the places, that needs a script                                       -> DY4
 *  - the template still in tree-govuk/                                                                -> DY5
 */
const MARK = `${READER}&mark=1`;

describe("marking words in a document, and the UX rows (batch 3, slice D2)", () => {
  it("DY1: the form, its problems, its places and its refusals keep the every-page rows and the review's rules", async () => {
    for (const recording of ["document-mark", "document-mark-no-right", "document-mark-viewer"]) {
      const page = await openPage(MARK, { recording });
      await checkPage(page);
      checkForms(page);
    }
    const form = await openPage(MARK, { recording: "document-mark" });
    const problems = await submit(form, { button: MARK_WORDS.find }, { words: "" });
    expect(problems.status).toBe(422);
    await checkPageWithGroups(problems);
    checkForms(problems);
    const places = await submit(form, { button: MARK_WORDS.find }, { words: "Harbour", type: "Organisation" });
    expect(places.status).toBe(200);
    await checkPage(places);
    checkForms(places);
    const unchosen = await submit(places, { button: MARK_WORDS.markPlace }, {});
    expect(unchosen.status).toBe(422);
    await checkPageWithGroups(unchosen);
  });

  it("DY2: no internal name on the form, and the mark's notice names the type in words", async () => {
    const form = await openPage(MARK, { recording: "document-mark" });
    expect(form.text).not.toMatch(/\basserted\b|\bEndpoint\b/i);
    const done = await submit(form, { button: MARK_WORDS.find }, { words: "Harbour Freight", type: "Organisation" });
    expect(done.url).toBe(READER);
    expect(done.text).toContain("The words are marked as an organisation.");
  });

  it("DY3: without extract_files, or refused it by the route, the right is named; a Viewer is told an editor marks words", async () => {
    const unrighted = await openPage(MARK, { recording: "document-mark-no-right" });
    expect(unrighted.status).toBe(403);
    expect(unrighted.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", MARK_WORDS.rightDoing));
    expect(unrighted.text).toContain(RIGHT_NEEDED_WORDS.todo);
    const refused = await submit(await openPage(MARK, { recording: "document-mark-refused" }), { button: MARK_WORDS.find }, { words: "Harbour Freight", type: "Person" });
    expect(refused.status).toBe(403);
    expect(refused.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", MARK_WORDS.rightDoing));
    const viewer = await openPage(MARK, { recording: "document-mark-viewer" });
    expect(viewer.text).toContain(MARK_WORDS.editorOnly);
    expect(viewer.text).not.toContain("Page not found");
  });

  it("DY4: with scripts off, words that are in the text twice are marked at the place chosen", async () => {
    const form = await openPage(MARK, { recording: "document-mark" });
    const places = await submit(form, { button: MARK_WORDS.find }, { words: "Harbour", type: "Location" });
    expect(places.text).toContain(MARK_WORDS.placesLede(2));
    const done = await submit(places, { button: MARK_WORDS.markPlace }, { place: "2" });
    expect(done.url).toBe(READER);
    expect(done.text).toContain("The words are marked as a location.");
  });

  it("DY5: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "document-mark.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "document-mark.njk"))).toBe(false);
  });
});

/**
 * A document's findings (slice D3). Which test fails if this is broken:
 *  - a state of the findings that breaks an every-page rule or a review rule                            -> DZ1
 *  - Accept and Reject not the same kind of control, or a control that does not say which finding        -> DZ2 (REQ-073)
 *  - a finding's type as its code, the tools named, "inferred", or a refused finding in the route's words  -> DZ3 (REQ-058)
 *  - no extract_files, or the route's 403 right_required, said without the right                          -> DZ4 (REQ-044)
 *  - a document with no findings that offers no next step                                                 -> DZ5 (REQ-040)
 *  - a finding decided by someone else said in an error summary linked to no field                        -> DZ6 (REQ-008, REQ-044)
 *  - accepting, rejecting, accepting all or scanning that needs a script                                  -> DZ7
 *  - the template still in tree-govuk/                                                                    -> DZ8
 */
const FINDINGS = `${READER}&findings=1`;

describe("a document's findings, and the UX rows (batch 3, slice D3)", () => {
  it("DZ1: every state of the findings keeps the every-page rows and the review's rules", async () => {
    for (const recording of ["document-findings", "document-findings-none", "document-findings-viewer", "document-findings-no-right"]) {
      const page = await openPage(FINDINGS, { recording });
      await checkPage(page);
      checkForms(page);
    }
    const page = await openPage(FINDINGS, { recording: "document-findings" });
    for (const button of [W.accept, W.reject, W.acceptAll(2), W.quick]) {
      const done = await submit(page, { button }, {});
      expect(done.status, button).toBe(200);
      await checkPage(done);
      checkForms(done);
    }
    for (const recording of ["document-findings-decided", "document-findings-refused"]) {
      const at = await openPage(FINDINGS, { recording });
      const done = await submit(at, { button: recording.endsWith("decided") ? W.accept : W.quick }, {});
      await checkPage(done);
      checkForms(done);
    }
  });

  it("DZ2: Accept and Reject are the same kind of control, each saying which finding it is for", async () => {
    const doc = dom((await openPage(FINDINGS, { recording: "document-findings" })).html);
    const controls = Array.from(doc.querySelectorAll("main table button"));
    expect(controls.map((b) => (b.textContent ?? "").trim())).toEqual([W.accept, W.reject, W.accept, W.reject]);
    for (const b of controls) expect(b.className, b.textContent ?? "").toMatch(/\bgovuk-button--secondary\b/);
    expect(controls.map((b) => b.getAttribute("aria-label"))).toEqual(["Accept Ada Volkov (Person)", "Reject Ada Volkov (Person)", "Accept 07700 900123 (Phone number)", "Reject 07700 900123 (Phone number)"]);
  });

  it("DZ3: findings, their states and a refused one are said in words, with no tool or code named", async () => {
    const page = await openPage(FINDINGS, { recording: "document-findings" });
    const heads = Array.from(dom(page.html).querySelectorAll("main table tbody th")).map((th) => (th.textContent ?? "").trim());
    expect(heads).toEqual(["Ada Volkov (Person)", "07700 900123 (Phone number)", "Harbour Freight (Organisation)", "Pier 4 (Location)"]);
    expect(page.text).not.toMatch(/recogniser|language model|\binferred\b|msisdn|·/i);
    const bulk = await submit(page, { button: W.acceptAll(2) }, {});
    expect(bulk.text).toContain("07700 900123 (Phone number): it has already been reviewed, or you may not review it.");
    expect(bulk.text).not.toMatch(/principal|no such pending finding/);
  });

  it("DZ4: without extract_files, or refused it by the route, the right is named", async () => {
    const unrighted = await openPage(FINDINGS, { recording: "document-findings-no-right" });
    expect(unrighted.status).toBe(403);
    expect(unrighted.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", W.rightDoing));
    const refused = await submit(await openPage(FINDINGS, { recording: "document-findings-refused" }), { button: W.quick }, {});
    expect(refused.status).toBe(403);
    expect(refused.text).toContain(RIGHT_NEEDED_WORDS.happened("extract_files", W.rightDoing));
    expect(refused.text).toContain(RIGHT_NEEDED_WORDS.todo);
  });

  it("DZ5: a document with no findings says so, with the way to look for them beside it", async () => {
    const page = await openPage(FINDINGS, { recording: "document-findings-none" });
    const doc = dom(page.html);
    const said = Array.from(doc.querySelectorAll("main p")).find((p) => (p.textContent ?? "").includes(W.noFindings));
    const next = said?.querySelector("a");
    expect(next?.textContent).toBe(W.noFindingsNext);
    expect(doc.querySelector(`main ${next?.getAttribute("href") ?? "#none"}`)?.textContent).toBe(W.scanHeading);
  });

  it("DZ6: a finding someone else decided first is said in plain words with what to do, not as an error of a field", async () => {
    const done = await submit(await openPage(FINDINGS, { recording: "document-findings-decided" }), { button: W.accept }, {});
    expect(done.status).toBe(409);
    const alert = dom(done.html).querySelector("main [role=alert]");
    expect(alert?.textContent).toContain(W.notPending);
    expect(alert?.textContent).toContain(W.notPendingTodo);
    expect(dom(done.html).querySelector(".govuk-error-summary")).toBeNull();
  });

  it("DZ7: with scripts off, a finding is accepted and rejected, all accepted, and the document scanned", async () => {
    const page = await openPage(FINDINGS, { recording: "document-findings" });
    expect((await submit(page, { button: W.accept }, {})).text).toContain(W.done.accepted);
    expect((await submit(page, { button: W.reject }, {})).text).toContain(W.done.rejected);
    expect((await submit(page, { button: W.quick }, {})).text).toContain(W.done.scanned);
    expect((await submit(page, { button: W.acceptAll(2) }, {})).text).toContain(W.done.acceptedAll(1));
  });

  it("DZ8: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "document-findings.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "document-findings.njk"))).toBe(false);
  });
});
