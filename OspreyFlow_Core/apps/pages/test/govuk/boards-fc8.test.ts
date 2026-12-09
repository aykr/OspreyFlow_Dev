/**
 * The board is where data is submitted (B6, C3, FC8 part 1; the owner's R94 and R127 Q3): every board write asks `submit_data`, and
 * `draw_on_boards` and `promote_to_dataset` are no rights at all. The board's *Promote…* sheet is gone with them: each item drawn is
 * submitted data, verified by another person and merged from Load data. A promotion already in flight is still listed and decided
 * (R127 Q2). Through the real app and the boards' fake Conduit (`./boardsConduit.ts`), which refuses as the routes do (rule 15).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - a holder of Submit data refused a board, or the page asking a retired right for one         -> FB1
 *  - a person without Submit data told a right that no longer exists                              -> FB2
 *  - Promote… offered on a board, or its sheet still a page                                       -> FB3
 *  - Same as… not offered where drawing is, or its page not two of the board's items              -> FB4
 *  - Same as… sending more than the two items, or not saying what was done                         -> FB5
 *  - the same item twice, or none, sent rather than said                                          -> FB6
 *  - the fixture granting what board_same_as refuses (rule 15)                                    -> FB7
 *  - no way on the link form to name a new kind of link                                           -> FB8
 *  - a new kind sent as anything but the type and new_type, its name and reason                   -> FB9
 *  - a type chosen and a new one named, or no reason, sent; the route's refusal not said          -> FB10
 *  - the fixture granting a new kind the route refuses (rule 15)                                  -> FB11
 *  - the case's own Link types page, or its link, still served                                    -> FB12
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { csrfFromPage, request } from "../support/http.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, Item } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const LIST = `/cases/boards?case=${CASE}`;
const BOARD = `${LIST}&board=b-quay`;

const ITEMS: Item[] = [
  {
    id: "d-tall",
    type: "Person",
    properties: {},
    marking: "OFFICIAL",
    drawn: { label: "Tall man", grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "Seen from the wall", source_document: null, asserted_by: ALEX, item_id: "i-tall", board_id: "b-quay" },
  },
  {
    id: "d-short",
    type: "Person",
    properties: {},
    marking: "OFFICIAL",
    drawn: { label: "Short man", grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "Seen at the gate", source_document: null, asserted_by: ALEX, item_id: "i-short", board_id: "b-quay" },
  },
  {
    id: "d-elsewhere",
    type: "Person",
    properties: {},
    marking: "OFFICIAL",
    drawn: { label: "Elsewhere", grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "Another board", source_document: null, asserted_by: ALEX, item_id: "i-elsewhere", board_id: "b-other" },
  },
];
const BOARDS: Board[] = [{ id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: [], drawn: ["d-tall", "d-short"] }];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

let lastToken = "";
async function open(path: string, rights: string[]): Promise<OpenedPage> {
  const token = bearer();
  lastToken = token;
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE], viewerCases: [], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: [],
  });
  conduits.push(conduit);
  return openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
}

const mainText = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const mainLinks = (html: string): string[] => Array.from(new JSDOM(html).window.document.querySelectorAll("main a")).map((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim());

describe("the board is where data is submitted (R94, R127 Q3; FC8)", { timeout: 60_000 }, () => {
  it("FB1: a holder of Submit data and investigate is offered a new board, with no other right asked", async () => {
    const page = await open(LIST, ["investigate", "submit_data"]);
    expect(page.status).toBe(200);
    expect(new JSDOM(page.html).window.document.querySelector("main form:not([data-case-bar])")).not.toBeNull();
    expect(mainText(page.html)).not.toContain("you need the right");
    await checkPage(page);
  });

  it("FB2: a person without Submit data is told that right, and never the retired one", async () => {
    const page = await open(LIST, ["investigate"]);
    expect(page.status).toBe(200);
    expect(mainText(page.html)).toContain("To make a board here, you need the right to submit data.");
    expect(mainText(page.html)).not.toContain("draw on boards");
  });

  it("FB3: a board offers no Promote…, and the sheet's address is the unknown path's page", async () => {
    // Even for a token still naming the retired right, as one issued before FC8 might.
    const rights = ["investigate", "submit_data", "promote_to_dataset"];
    const board = await open(BOARD, rights);
    expect(board.status).toBe(200);
    expect(mainLinks(board.html).some((words) => words.startsWith("Promote"))).toBe(false);
    const sheet = await open(`${BOARD}&promote=1`, rights);
    expect(sheet.status).toBe(404);
  });

  const sameAsPage = `${BOARD}&add=same-as`;
  // Each choice as the page draws one of fewer than seven (REQ-006): a group of radios, its name and each label in order.
  const fieldsOf = (html: string): string[] => {
    const d = new JSDOM(html).window.document;
    const names = [...new Set(Array.from(d.querySelectorAll("main input[type=radio]")).map((i) => i.getAttribute("name") ?? ""))];
    return names.map((n) => `${n}: ${Array.from(d.querySelectorAll(`main input[type=radio][name="${n}"]`)).map((i) => (d.querySelector(`label[for="${i.id}"]`)?.textContent ?? "").trim()).join(", ")}`);
  };
  const postAs = async (page: OpenedPage, fields: Record<string, string>): Promise<{ status: number; text: string; location?: string }> => {
    const res = await request(page.app).post(BOARD).set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: csrfFromPage(page.html), ...fields }).toString());
    return { status: res.status, text: res.text, location: res.headers["location"] as string | undefined };
  };
  const sameAsCalls = (): { body: unknown }[] => (conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && c.url.endsWith("/same-as")).map((c) => ({ body: JSON.parse(c.body) as unknown }));

  it("FB4: Same as… is offered where drawing is, and its page chooses two of the board's own items by name", async () => {
    const board = await open(BOARD, ["investigate", "submit_data"]);
    expect(mainLinks(board.html)).toContain("Same as…");
    const page = await open(sameAsPage, ["investigate", "submit_data"]);
    expect(page.status).toBe(200);
    expect(fieldsOf(page.html)).toEqual(["a: Tall man, Short man", "b: Tall man, Short man"]);
    expect(mainText(page.html)).toContain("Each stays as it is. The link is submitted for another person to check.");
    await checkPage(page);
    // Not to a reader who may not draw here.
    expect(mainLinks((await open(BOARD, ["investigate"])).html)).not.toContain("Same as…");
  });

  it("FB5: Same as… sends one POST of exactly the two items, then 303 to the board, which says it once", async () => {
    const page = await open(sameAsPage, ["investigate", "submit_data"]);
    const sent = await postAs(page, { action: "same-as", a: "d-tall", b: "d-short" });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe(BOARD);
    expect(sameAsCalls()).toEqual([{ body: { a: "d-tall", b: "d-short" } }]);
  });

  it("FB6: the same item twice, or none chosen, is said on the form and nothing is sent", async () => {
    const page = await open(sameAsPage, ["investigate", "submit_data"]);
    for (const [fields, words] of [
      [{ action: "same-as", a: "d-tall", b: "d-tall" }, "Choose two different items"],
      [{ action: "same-as", a: "", b: "d-short" }, "Choose the two items that are the same"],
    ] as const) {
      const said = await postAs(page, { ...fields });
      expect(said.status).toBe(422);
      expect(mainText(said.text)).toContain(words);
    }
    expect(sameAsCalls()).toEqual([]);
  });

  it("FB7: the fixture refuses as board_same_as does: the right, the body, an item off the board", async () => {
    const ask = async (rights: string[], body: unknown): Promise<[number, unknown]> => {
      await open(BOARD, rights);
      const res = await fetch(`${conduits.at(-1)?.url ?? ""}/v1/investigations/${CASE}/boards/b-quay/same-as`, { method: "POST", headers: { Authorization: `Bearer ${lastToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return [res.status, await res.json()];
    };
    const both = ["investigate", "submit_data"];
    expect(await ask(["investigate"], { a: "d-tall", b: "d-short" })).toEqual([403, { detail: { error: "right_required", right: "submit_data" } }]);
    expect((await ask(both, { a: "d-tall", b: "d-tall" }))[0]).toBe(422);
    expect((await ask(both, { a: "d-tall", b: "d-short", extra: 1 }))[0]).toBe(422);
    expect(await ask(both, { a: "d-tall", b: "d-elsewhere" })).toEqual([404, { error: "item_not_found" }]);
    expect((await ask(both, { a: "d-tall", b: "d-short" }))[0]).toBe(201);
    expect(conduits.at(-1)?.audits.map((a) => a.action)).toEqual(["board_same_as"]);
  });

  const linkPage = `${BOARD}&add=link`;
  const linkCalls = (): unknown[] => (conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && c.url.endsWith("/links")).map((c) => JSON.parse(c.body) as unknown);
  const linkFields = (extra: Record<string, string>): Record<string, string> => ({
    action: "draw-link", scheme: "5x5x5", source: "d-tall", target: "d-short", label: "Met at the gate", marking: "OFFICIAL",
    "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Gate log", ...extra,
  });

  it("FB8: the link form offers a new kind of link: its name and why no kind fits", async () => {
    const page = await open(linkPage, ["investigate", "submit_data"]);
    expect(page.status).toBe(200);
    const d = new JSDOM(page.html).window.document;
    expect(d.querySelector("main input[name=new_type_name]")).not.toBeNull();
    expect(d.querySelector("main textarea[name=new_type_reason]")).not.toBeNull();
    expect(mainText(page.html)).toContain("Or a new kind of link");
    await checkPage(page);
  });

  it("FB9: a new kind sends one POST of the type as its name and new_type with its name and reason, then 303 to the board", async () => {
    const page = await open(linkPage, ["investigate", "submit_data"]);
    const sent = await postAs(page, linkFields({ new_type_name: "MET_AT_NIGHT", new_type_reason: "No kind says they met at night." }));
    expect(sent.status).toBe(303);
    expect(linkCalls()).toEqual([{
      type: "MET_AT_NIGHT", source: "d-tall", target: "d-short", label: "Met at the gate", marking: "OFFICIAL",
      grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "Gate log",
      new_type: { name: "MET_AT_NIGHT", reason: "No kind says they met at night." },
    }]);
  });

  it("FB10: a type chosen and a new one named, or a new one with no reason, is said and nothing is sent; the route's refusal is said", async () => {
    const page = await open(linkPage, ["investigate", "submit_data"]);
    for (const [fields, words] of [
      [linkFields({ type: "KNOWS", new_type_name: "MET_AT_NIGHT", new_type_reason: "Why." }), "Choose a type, or name a new one, not both"],
      [linkFields({ new_type_name: "MET_AT_NIGHT", new_type_reason: "  " }), "Say why no kind of link fits"],
    ] as const) {
      const said = await postAs(page, { ...fields });
      expect(said.status).toBe(422);
      expect(mainText(said.text)).toContain(words);
    }
    expect(linkCalls()).toEqual([]);
    const refused = await postAs(page, linkFields({ new_type_name: "met at night", new_type_reason: "Why." }));
    expect(refused.status).toBe(422);
    expect(mainText(refused.text)).toContain("A type name is three or more capital letters");
  });

  it("FB11: the fixture refuses a new kind as the route does: the type not the new one, its name, its reason", async () => {
    const ask = async (body: unknown): Promise<[number, unknown]> => {
      await open(BOARD, ["investigate", "submit_data"]);
      const res = await fetch(`${conduits.at(-1)?.url ?? ""}/v1/investigations/${CASE}/boards/b-quay/links`, { method: "POST", headers: { Authorization: `Bearer ${lastToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return [res.status, await res.json()];
    };
    const base = { source: "d-tall", target: "d-short", label: "x", marking: "OFFICIAL", grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "n" };
    expect((await ask({ ...base, type: "KNOWS", new_type: { name: "MET_AT_NIGHT", reason: "r" } }))[0]).toBe(422);
    const name = await ask({ ...base, type: "met", new_type: { name: "met", reason: "r" } });
    expect(name[0]).toBe(422);
    expect((name[1] as { error?: string }).error).toBe("proposal_refused");
    const reason = await ask({ ...base, type: "MET_AT_NIGHT", new_type: { name: "MET_AT_NIGHT", reason: "" } });
    expect((reason[1] as { error?: string }).error).toBe("proposal_refused");
    expect((await ask({ ...base, type: "MET_AT_NIGHT", new_type: { name: "MET_AT_NIGHT", reason: "r" } }))[0]).toBe(201);
    expect(conduits.at(-1)?.audits.map((a) => a.action)).toEqual(["link_type_propose", "draw_link"]);
  });

  it("FB12: the case's own Link types page is a path nothing serves, and the case's page no longer offers it (a new kind is the board's)", async () => {
    const casePage = await openPage("/cases?case=c-quay", { recording: "case-page" });
    expect(casePage.status).toBe(200);
    expect(mainLinks(casePage.html)).not.toContain("Link types in this case");
    const gone = await openPage("/cases/link-types?case=c-quay", { recording: "case-page" });
    expect(gone.status).toBe(404);
  });
});
