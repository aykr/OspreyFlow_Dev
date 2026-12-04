/**
 * Batch 2 (0.7.5): defining a new link type, a page of its own that works with scripts off (the owner's ruling of 1 December: build
 * the four functions that had no page; backlog B11; R9: the form asks for its name and its "from" and "to" entity types).
 *
 *   GET  /cases/link-types?case=<id>                     the case's link types, in plain words, and the way to define one
 *   GET  /cases/link-types?case=<id>&new=1[&link=<id>]   the form; opened from a link, its ends' types are chosen already
 *   POST /cases/link-types?case=<id>                     one POST .../link-types, then a 303 to the list, which says it once
 *
 * The read of one link's ends (`GET .../links/{id}/ends`) does not exist in the Conduit: its answer's shape is written first, in
 * `test/recorded/link-types.json`, and the route is listed for the security batch. Opened with the kit against recorded answers.
 *
 * Which test fails if it is broken (rule 12):
 *  - the list shows an internal type name, or no way to define one to a reader who may                     -> B2T1
 *  - a reader without the right, or below Editor, is told "Page not found", not what they lack (REQ-044)     -> B2T2, B2T3
 *  - the form breaks an every-page rule, has more than one main action, or needs a script                    -> B2T4
 *  - the proposal sends anything but the five fields, a code the person typed, or no visible result (REQ-020) -> B2T5
 *  - a missing field is not said in the summary and at the field, or something is sent anyway (REQ-008)    -> B2T6
 *  - the route's refusal is lost, or what was typed is lost with it                                          -> B2T7
 *  - opened from a link, its ends are not chosen; a link that cannot be read tells whether it exists         -> B2T8, B2T9
 *  - a case the reader may not open is said as anything but a path not served                               -> B2T10
 *  - the graph page offers the way here to a reader the route would refuse                                   -> B2T11
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { announced, checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { bodyConduit, closeBodies, forwardTo } from "./bodyConduit.js";

afterEach(closeAll);
afterEach(closeBodies);

const LIST = "/cases/link-types?case=c-harbour";
const NEW = "/cases/link-types?case=c-harbour&new=1";

const withAnswers = (name: string, ...answers: Answer[]): Recording => {
  const base = recording(name);
  return { ...base, answers: [...answers, ...base.answers] };
};
const rights = (...held: string[]): Answer => ({ request: "GET /v1/me/rights", status: 200, body: { rights: held } });
const level = (lvl: string): Answer => ({ request: "GET /v1/investigations", status: 200, body: [{ id: "c-harbour", name: "Harbour inquiry", level: lvl }] });
const mainOf = (html: string): Element => new JSDOM(html).window.document.querySelector("main") as Element;
const mainText = (html: string): string => (mainOf(html).textContent ?? "").replace(/\s+/g, " ");
const linksIn = (html: string): [string, string][] => Array.from(mainOf(html).querySelectorAll("a")).map((a) => [(a.textContent ?? "").trim(), a.getAttribute("href") ?? ""]);
const checked = (html: string, name: string): string[] => Array.from(mainOf(html).querySelectorAll<HTMLInputElement>(`input[name='${name}']`)).filter((i) => i.checked).map((i) => i.value);

describe("the case's link types", () => {
  it("B2T1: lists the case's types in plain words, proposed ones marked, and offers to define one", async () => {
    const page = await openPage(LIST, { recording: "link-types" });
    expect(page.status).toBe(200);
    await checkPage(page);
    const text = mainText(page.html);
    expect(text).toContain("Knows");
    expect(text).toContain("Supplies");
    expect(text).toMatch(/Supplies[^]*Proposed in this case/);
    // REQ-058: the stored names are never on the screen.
    expect(text).not.toMatch(/\bKNOWS\b|\bSUPPLIES\b/);
    expect(linksIn(page.html)).toContainEqual(["Define a new link type", NEW]);
  });

  it("B2T2: without propose_types the list offers no form, and the form's address says which right is needed, a 403", async () => {
    const list = await openPage(LIST, { recording: withAnswers("link-types", rights("investigate")) });
    expect(list.status).toBe(200);
    expect(linksIn(list.html).map(([, href]) => href)).not.toContain(NEW);
    const page = await openPage(NEW, { recording: withAnswers("link-types", rights("investigate")) });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain("You need the right to propose link types to define a new link type.");
    expect(page.text).not.toContain("Page not found");
    expect(mainOf(page.html).querySelector("form")).toBeNull();
  });

  it("B2T3: a Viewer of the case who holds the right is told an Editor's level is needed, a 403", async () => {
    const page = await openPage(NEW, { recording: withAnswers("link-types", level("viewer")) });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(mainText(page.html)).toContain("You need to be an Editor of this case to define a new link type.");
  });
});

describe("the form", () => {
  it("B2T4: asks for its name in plain words, its from and to types and why, with one main action, and keeps every rule", async () => {
    const page = await openPage(NEW, { recording: "link-types" });
    expect(page.status).toBe(200);
    await checkPage(page);
    const main = mainOf(page.html);
    // The page's own form: the case bar above it is the frame's (0.7.5 batch 8).
    const form = main.querySelector("form:not([data-case-bar])");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.querySelector("input[name='label'][type='text']")).not.toBeNull();
    for (const end of ["from", "to"]) {
      expect(Array.from(form?.querySelectorAll<HTMLInputElement>(`input[name='${end}'][type='checkbox']`) ?? []).map((i) => i.value)).toEqual(["Person", "Organisation", "Vessel"]);
    }
    expect(form?.querySelector("textarea[name='reason']")).not.toBeNull();
    // REQ-002: one main action on the form.
    expect(Array.from(form?.querySelectorAll("button") ?? []).map((b) => (b.textContent ?? "").trim())).toEqual(["Propose the link type"]);
  });

  it("B2T5: sends the five fields as the route takes them, the name made from the words typed, and the list says it once", async () => {
    const conduit = await bodyConduit(recording("link-types"));
    const form = await openPage(NEW, { recording: "link-types", app: { forward: forwardTo(conduit) } });
    const done = await submit(form, { button: "Propose the link type" }, { label: "Known to", from: "Person", to: "Organisation", reason: "The harbour master knows the company's staff." });
    expect(conduit.unrecorded).toEqual([]);
    // One proposal, of exactly the route's fields: the name made from the words typed, never the anti-forgery token.
    expect(conduit.sent.filter((s) => s.request.startsWith("POST "))).toEqual([
      { request: "POST /v1/investigations/c-harbour/link-types", body: { name: "KNOWN_TO", label: "Known to", from_types: ["Person"], to_types: ["Organisation"], reason: "The harbour master knows the company's staff." } },
    ]);
    expect(done.url).toBe(LIST);
    expect(done.status).toBe(200);
    expect(announced(done.html)).toContain("Known to is proposed. You can use it in this case now. A data engineer of the case's dataset decides whether it joins the model.");
    // Said once: the list opened again does not say it.
    const again = await follow(done, "Define a new link type");
    expect(announced(again.html)).not.toContain("is proposed");
  });

  it("B2T6: with nothing filled in, each missing field is said in the summary and at the field, a 422, and nothing is sent", async () => {
    const form = await openPage(NEW, { recording: "link-types" });
    const page = await submit(form, { button: "Propose the link type" }, {});
    expect(page.status).toBe(422);
    await checkPage(page);
    expect(form.conduit.calls).not.toContain("POST /v1/investigations/c-harbour/link-types");
    const main = mainOf(page.html);
    for (const id of ["label", "from", "to", "reason"]) expect(main.querySelector(`#${id}-error`)?.textContent ?? "", id).not.toBe("");
  });

  it("B2T7: the route's refusal is said in its own words, at the name, with what was typed kept", async () => {
    const refusal: Answer = { request: "POST /v1/investigations/c-harbour/link-types", status: 422, body: { error: "proposal_refused", detail: "KNOWN_TO is already offered in this case: use it instead." } };
    const form = await openPage(NEW, { recording: withAnswers("link-types", refusal) });
    const page = await submit(form, { button: "Propose the link type" }, { label: "Known to", from: "Person", to: ["Organisation", "Vessel"], reason: "Because." });
    expect(page.status).toBe(422);
    await checkPage(page);
    expect(mainOf(page.html).querySelector("#label-error")?.textContent).toContain("A link type of this name is already offered in this case: use it instead.");
    expect(mainOf(page.html).querySelector<HTMLInputElement>("input[name='label']")?.value).toBe("Known to");
    expect(checked(page.html, "to")).toEqual(["Organisation", "Vessel"]);
    expect(mainOf(page.html).querySelector("textarea[name='reason']")?.textContent).toBe("Because.");
  });
});

describe("opened from a link", () => {
  it("B2T8: the link's ends' types are chosen already, and the page says so", async () => {
    const page = await openPage(`${NEW}&link=l-quay`, { recording: "link-types" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.calls).toContain("GET /v1/investigations/c-harbour/links/l-quay/ends");
    expect(checked(page.html, "from")).toEqual(["Person"]);
    expect(checked(page.html, "to")).toEqual(["Organisation"]);
    expect(mainText(page.html)).toContain("For the link you chose, from a Person to an Organisation.");
    expect(mainOf(page.html).querySelector("input[type='hidden'][name='link']")).toBeNull();
  });

  it("B2T9: a link that cannot be read, whether it is missing or hidden, gives the same words, and the form stands with nothing chosen", async () => {
    for (const status of [404, 403]) {
      const gone: Answer = { request: "GET /v1/investigations/c-harbour/links/l-quay/ends", status, body: { detail: "Not Found" } };
      const page = await openPage(`${NEW}&link=l-quay`, { recording: withAnswers("link-types", gone) });
      expect(page.status, String(status)).toBe(200);
      expect(mainText(page.html)).toContain("The link's ends could not be filled in: choose them below.");
      expect(checked(page.html, "from")).toEqual([]);
    }
  });

  it("B2T10: a case the reader may not open is the page of a path nothing serves, and nothing more is asked", async () => {
    const page = await openPage(NEW, { recording: withAnswers("link-types", { request: "GET /v1/investigations/c-harbour", status: 404, body: { detail: "Not Found" } }) });
    expect(page.status).toBe(404);
    expect(page.calls).toEqual(["GET /v1/investigations/c-harbour"]);
  });
});

describe("the way here from the graph", () => {
  it("B2T11: the graph page offers 'Define a new link type' to an Editor holding propose_types, and to no one else", async () => {
    const graph = (...answers: Answer[]): Recording => withAnswers("graph", ...answers);
    const may = await openPage("/cases/graph?case=c-harbour", { recording: graph(rights("investigate", "propose_types")) });
    expect(linksIn(may.html)).toContainEqual(["Define a new link type", NEW]);
    const noRight = await openPage("/cases/graph?case=c-harbour", { recording: graph(rights("investigate")) });
    expect(linksIn(noRight.html).map(([, href]) => href)).not.toContain(NEW);
    const viewer = await openPage("/cases/graph?case=c-harbour", { recording: graph(rights("investigate", "propose_types"), level("viewer")) });
    expect(linksIn(viewer.html).map(([, href]) => href)).not.toContain(NEW);
  });

  it("B2T12: a link open in the inspector, with scripts off, offers to define a new type for that link, its ends then chosen", async () => {
    const linkReads: Answer[] = [
      { request: "GET /v1/investigations/c-harbour/links/l-quay/history", status: 200, body: { link_id: "l-quay", entries: [] } },
      { request: "GET /v1/investigations/c-harbour/links/l-quay/events", status: 200, body: { link_id: "l-quay", total: 0, offset: 0, limit: 50, events: [], noun: "events" } },
      { request: "GET /v1/investigations/c-harbour/links/l-quay/notes", status: 200, body: [] },
    ];
    const may = await openPage("/cases/graph?case=c-harbour&link=l-quay", { recording: withAnswers("graph", rights("investigate", "propose_types"), ...linkReads) });
    expect(may.status).toBe(200);
    const slot = mainOf(may.html).querySelector("#inspector-define");
    expect(Array.from(slot?.querySelectorAll("a") ?? []).map((a) => [(a.textContent ?? "").trim(), a.getAttribute("href")])).toEqual([["Define a new link type for this link", `${NEW}&link=l-quay`]]);
    const noRight = await openPage("/cases/graph?case=c-harbour&link=l-quay", { recording: withAnswers("graph", ...linkReads) });
    expect(mainOf(noRight.html).querySelector("#inspector-define")).toBeNull();
  });
});

