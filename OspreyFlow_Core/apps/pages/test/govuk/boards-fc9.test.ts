/**
 * From the graph or the map to a board (B6, C3, FC9; the owner's R94 (2); the conductor's C-0525, as revised): *Add to the board* places
 * an existing item, or a link's two ends, on one of the person's own boards; *Attach evidence* draws a file on a board as a Document the
 * item is `MENTIONED_IN` (the page calls it Evidence). Both ask which board: the person's own, the one opened last first, and a new one
 * named inline (a difference from the single-board prototype, spec 02 §2.0b). Through the real app and the boards' fake Conduit
 * (`./boardsConduit.ts`), which refuses as `place_on_board` and `attach_evidence` do (rule 15).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - the chooser offering another person's board, or not naming the item from its own read          -> FN1
 *  - the board opened last not offered first                                                       -> FN2
 *  - Add to the board sending more than the one item, or not saying what was done                 -> FN3
 *  - a new board not made before the item is placed on it                                          -> FN4
 *  - nothing chosen, or a new board with no name, sent rather than said                           -> FN5
 *  - an item or link the reader may not see given a page (rule 3: the unknown path's page)         -> FN6
 *  - a link's chooser sending anything but the link                                               -> FN7
 *  - a person with no board left without a way to name one                                         -> FN8
 *  - Attach evidence's chooser not leading to the chosen board's own evidence form                 -> FN9
 *  - the evidence sent as anything but one upload of the file with the route's own query           -> FN10
 *  - a missing file or note sent, or the route's refusal not said in the page's words              -> FN11
 *  - the chooser offered to a person without Submit data                                           -> FN12
 *  - the fixture granting what place_on_board or attach_evidence refuses (rule 15)                 -> FN13
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { csrfFromPage, request } from "../support/http.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, Item, Link } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const LIST = `/cases/boards?case=${CASE}`;
const BOARD = `${LIST}&board=b-quay`;
const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" } as const;

const items = (): Item[] => [
  { id: "d-tall", type: "Person", properties: {}, marking: "OFFICIAL", drawn: { label: "Tall man", grading: GRADE, source_note: "Seen from the wall", source_document: null, asserted_by: ALEX, item_id: "i-tall", board_id: "b-quay" } },
  { id: "p-loaded", type: "Person", properties: { family_name: "Mercer" }, marking: "OFFICIAL" },
  { id: "p-secret", type: "Person", properties: { family_name: "Hidden" }, marking: "SECRET" },
];
const links = (): Link[] => [
  { id: "l-quay", type: "ASSOCIATE_OF", source: "d-tall", target: "p-loaded", marking: "OFFICIAL" },
  { id: "l-hidden", type: "ASSOCIATE_OF", source: "p-loaded", target: "p-secret", marking: "OFFICIAL" },
];
const boards = (): Board[] => [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: [], drawn: ["d-tall"] },
  { id: "b-older", case_id: CASE, name: "Older sketch", created_by: ALEX, created_at: "2026-11-01T09:30:00Z", shared: false, references: [], drawn: [] },
  { id: "b-theirs", case_id: CASE, name: "Their sketch", created_by: "acct-sam", created_at: "2026-11-05T09:30:00Z", shared: true, references: [], drawn: [] },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function open(path: string, rights: string[] = ["investigate", "submit_data"], given: { boards?: Board[] } = {}): Promise<OpenedPage> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE], viewerCases: [], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: given.boards ?? boards(),
    items: items(),
    links: links(),
    caseCeiling: "OFFICIAL-SENSITIVE",
  });
  conduits.push(conduit);
  return openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
}

const doc = (html: string): Document => new JSDOM(html).window.document;
const mainText = (html: string): string => (doc(html).querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const radiosOf = (html: string, name: string): string[] => {
  const d = doc(html);
  return Array.from(d.querySelectorAll(`main input[type=radio][name="${name}"]`)).map((i) => (d.querySelector(`label[for="${i.id}"]`)?.textContent ?? "").trim());
};
const calls = (path: string): { url: string; body: string; raw: Buffer }[] =>
  (conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && c.url.split("?")[0]?.endsWith(path)).map((c) => ({ url: c.url, body: c.body, raw: c.raw }));
const postAs = async (page: OpenedPage, path: string, fields: Record<string, string>): Promise<{ status: number; text: string; location?: string }> => {
  const res = await request(page.app).post(path).set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: csrfFromPage(page.html), ...fields }).toString());
  return { status: res.status, text: res.text, location: res.headers["location"] as string | undefined };
};
const getAs = async (page: OpenedPage, path: string): Promise<{ status: number; text: string }> => {
  const res = await request(page.app).get(path).set("Cookie", page.cookie);
  return { status: res.status, text: res.text };
};

describe("from the graph or the map to a board (R94 (2); FC9)", { timeout: 60_000 }, () => {
  it("FN1: Add to the board names the item from its own read and offers the person's own boards, and a new one", async () => {
    const page = await open(`${LIST}&place=p-loaded`);
    expect(page.status).toBe(200);
    expect(doc(page.html).querySelector("main h1")?.textContent?.trim()).toBe("Add Mercer to a board");
    expect(radiosOf(page.html, "board")).toEqual(["Quay sketch", "Older sketch", "A new board"]);
    expect(mainText(page.html)).toContain("Name of the new board");
    expect(mainText(page.html)).not.toContain("Their sketch");
    expect(calls("/nodes/p-loaded/documents")).toEqual([]);
    expect((conduits.at(-1)?.calls ?? []).some((c) => c.method === "GET" && c.url.endsWith("/nodes/p-loaded/documents"))).toBe(true);
    await checkPage(page);
  });

  it("FN2: the board the person opened last is offered first", async () => {
    const page = await open(`${LIST}&board=b-older`);
    expect(page.status).toBe(200);
    const chooser = await getAs(page, `${LIST}&place=p-loaded`);
    expect(chooser.status).toBe(200);
    expect(radiosOf(chooser.text, "board")).toEqual(["Older sketch", "Quay sketch", "A new board"]);
  });

  it("FN3: Add to the board sends one POST of exactly the item, then 303 to the board, which says it once; again, already there", async () => {
    const page = await open(`${LIST}&place=p-loaded`);
    const sent = await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board", board: "b-quay" });
    expect(sent.status).toBe(303);
    expect(sent.location).toBe(BOARD);
    expect(calls("/boards/b-quay/references").map((c) => JSON.parse(c.body) as unknown)).toEqual([{ node_id: "p-loaded" }]);
    expect(mainText((await getAs(page, BOARD)).text)).toContain("Mercer added to the board.");
    await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board", board: "b-quay" });
    expect(mainText((await getAs(page, BOARD)).text)).toContain("Mercer is already on the board.");
  });

  it("FN4: a new board is made, blank and named, before the item is placed on it", async () => {
    const page = await open(`${LIST}&place=p-loaded`);
    const sent = await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board", board: "new", name: "Wall sketch" });
    expect(sent.status).toBe(303);
    const made = calls("/boards");
    expect(made.map((c) => JSON.parse(c.body) as unknown)).toEqual([{ name: "Wall sketch", start: "blank" }]);
    const placed = (conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && /\/boards\/[^/]+\/references$/.test(c.url));
    expect(placed.length).toBe(1);
    expect(sent.location).toMatch(new RegExp(`^/cases/boards\\?case=${CASE}&board=`));
    expect(sent.location).not.toBe(BOARD);
  });

  it("FN5: nothing chosen, or a new board with no name, is said on the form and nothing is sent", async () => {
    const page = await open(`${LIST}&place=p-loaded`);
    const none = await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board" });
    expect(none.status).toBe(422);
    expect(mainText(none.text)).toContain("Choose a board, or a new one");
    const unnamed = await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board", board: "new", name: "  " });
    expect(unnamed.status).toBe(422);
    expect(mainText(unnamed.text)).toContain("Name the new board");
    expect((conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && c.url.startsWith("/v1/investigations")).map((c) => c.url)).toEqual([]);
  });

  it("FN6: an item or a link the reader may not see is the page of a path nothing serves (rule 3)", async () => {
    for (const asked of ["place=p-secret", "place=no-such", "place-link=l-hidden", "place-link=no-such", "evidence=p-secret"]) {
      const page = await open(`${LIST}&${asked}`);
      expect(page.status, asked).toBe(404);
      expect(mainText(page.html), asked).not.toContain("Hidden");
    }
  });

  it("FN7: a link's chooser places its two items, and sends exactly the link", async () => {
    const page = await open(`${LIST}&place-link=l-quay`);
    expect(page.status).toBe(200);
    expect(doc(page.html).querySelector("main h1")?.textContent?.trim()).toBe("Add this link to a board");
    expect(mainText(page.html)).toContain("Both of its items are placed on the board.");
    const sent = await postAs(page, `${LIST}&place-link=l-quay`, { action: "choose-board", board: "b-quay" });
    expect(sent.status).toBe(303);
    expect(calls("/boards/b-quay/references").map((c) => JSON.parse(c.body) as unknown)).toEqual([{ edge_id: "l-quay" }]);
  });

  it("FN8: a person with no board of their own is asked only to name one", async () => {
    const page = await open(`${LIST}&place=p-loaded`, undefined, { boards: [] });
    expect(page.status).toBe(200);
    expect(radiosOf(page.html, "board")).toEqual([]);
    expect(mainText(page.html)).toContain("You have no board in this case yet. Name one, and Mercer is placed on it.");
    const sent = await postAs(page, `${LIST}&place=p-loaded`, { action: "choose-board", board: "new", name: "First sketch" });
    expect(sent.status).toBe(303);
    expect(calls("/boards").length).toBe(1);
    await checkPage(page);
  });

  it("FN9: Attach evidence asks which board, then opens that board's own evidence form, naming the item", async () => {
    const page = await open(`${LIST}&evidence=p-loaded`);
    expect(page.status).toBe(200);
    expect(doc(page.html).querySelector("main h1")?.textContent?.trim()).toBe("Attach evidence to Mercer");
    const chosen = await postAs(page, `${LIST}&evidence=p-loaded`, { action: "choose-board", board: "b-quay" });
    expect(chosen.status).toBe(303);
    expect(chosen.location).toBe(`${BOARD}&evidence=p-loaded`);
    expect((conduits.at(-1)?.calls ?? []).filter((c) => c.method === "POST" && c.url.startsWith("/v1/investigations")).map((c) => c.url)).toEqual([]);
    const form = await open(`${BOARD}&evidence=p-loaded`);
    expect(form.status).toBe(200);
    const d = doc(form.html);
    expect(d.querySelector("main h1")?.textContent?.trim()).toBe("Attach evidence to Mercer");
    expect(d.querySelector("main form[enctype='multipart/form-data']")).not.toBeNull();
    expect(mainText(form.html)).toContain("What it shows");
    expect(radiosOf(form.html, "marking")).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    expect(mainText(form.html)).toContain("The file and what it shows are added to this case as Added, with your name. Another analyst verifies them before a data engineer can merge them.");
    await checkPage(form);
  });

  const evidenceFields = (page: OpenedPage, extra: Record<string, string> = {}): [string, string][] =>
    Object.entries({ _csrf: csrfFromPage(page.html), action: "attach-evidence", shows: "The cell door forced", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", ...extra });
  const upload = (page: OpenedPage, fields: [string, string][], file?: { name: string; data: Buffer }) => {
    let req = request(page.app).post(`${BOARD}&evidence=p-loaded`).set("Cookie", page.cookie);
    for (const [name, value] of fields) req = req.field(name, value);
    if (file !== undefined) req = req.attach("file", file.data, file.name);
    return req;
  };

  /** The evidence form's named parts in the page's own order, as a browser sends them (review3's S2): each field once, the file in its
   * place among them, so a form that put its file before its fields is refused here as BO10 found in a real browser. */
  const inFormOrder = (page: OpenedPage, values: Record<string, string>, file: { name: string; data: Buffer }) => {
    const form = doc(page.html).querySelector("main form[enctype='multipart/form-data']");
    const names = [...new Set(Array.from(form?.querySelectorAll("input[name], textarea[name], select[name]") ?? []).map((e) => e.getAttribute("name") ?? ""))];
    let req = request(page.app).post(`${BOARD}&evidence=p-loaded`).set("Cookie", page.cookie);
    for (const name of names) {
      if (name === "file") req = req.attach("file", file.data, file.name);
      else if (name === "_csrf") req = req.field("_csrf", csrfFromPage(page.html));
      else if (name === "action") req = req.field("action", "attach-evidence");
      else if (values[name] !== undefined) req = req.field(name, values[name] as string);
    }
    return req;
  };

  it("FN10: the evidence is one upload of the file, with the route's own query and nothing else, then 303 to the board, which says it", async () => {
    const page = await open(`${BOARD}&evidence=p-loaded`);
    const values = { shows: "The cell door forced", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1" };
    const sent = await inFormOrder(page, values, { name: "Cell door.png", data: Buffer.from("photo") });
    expect(sent.status).toBe(303);
    expect(sent.headers["location"]).toBe(BOARD);
    const posted = calls("/boards/b-quay/evidence");
    expect(posted.length).toBe(1);
    const query = Object.fromEntries(new URL(posted[0]?.url ?? "", "http://x").searchParams);
    expect(query).toEqual({ node: "p-loaded", name: "Cell door.png", marking: "OFFICIAL", shows: "The cell door forced", grading_source: "B", grading_intelligence: "2", grading_handling: "1" });
    expect(posted[0]?.raw.toString()).toBe("photo");
    const board = await getAs(page, BOARD);
    expect(mainText(board.text)).toContain("Evidence attached to Mercer. It's in Submitted data as Added.");
  });

  it("FN11: a missing file or note is said and nothing sent; the route's refusals are said in the page's words", async () => {
    const page = await open(`${BOARD}&evidence=p-loaded`);
    const noFile = await upload(page, evidenceFields(page));
    expect(noFile.status).toBe(422);
    expect(mainText(noFile.text)).toContain("Choose a file");
    const noNote = await upload(page, evidenceFields(page, { shows: "  " }), { name: "Cell door.png", data: Buffer.from("photo") });
    expect(noNote.status).toBe(422);
    expect(mainText(noNote.text)).toContain("Say what the file shows");
    expect(calls("/boards/b-quay/evidence")).toEqual([]);
    const tooHigh = await upload(page, evidenceFields(page, { marking: "SECRET" }), { name: "Cell door.png", data: Buffer.from("photo") });
    expect(tooHigh.status).toBe(409);
    expect(mainText(tooHigh.text)).toContain("You cannot mark it higher than this case may hold");
    const pdf = await upload(page, evidenceFields(page), { name: "notes.pdf", data: Buffer.from("%PDF") });
    expect(pdf.status).toBe(415);
    expect(mainText(pdf.text)).toContain("That file cannot be attached: choose a picture, a video or a text file.");
    expect(mainText(pdf.text)).toContain("The cell door forced");
  });

  it("FN12: a person without Submit data is told that right in place of the chooser, and offered no board", async () => {
    const page = await open(`${LIST}&place=p-loaded`, ["investigate"]);
    expect(page.status).toBe(403);
    expect(mainText(page.html)).toContain("To add to a board, you need the right to submit data.");
    expect(radiosOf(page.html, "board")).toEqual([]);
  });

  it("FN13: the fixture refuses as the routes do: another person's board, an unseen item or link end, a body naming two things", async () => {
    await open(BOARD);
    const conduit = conduits.at(-1) as BoardsConduit;
    const token = (conduit.calls.find((c) => typeof c.headers["authorization"] === "string")?.headers["authorization"] ?? "") as string;
    const post = async (path: string, body: unknown): Promise<{ status: number; json: unknown }> => {
      const res = await fetch(`${conduit.url}${path}`, { method: "POST", headers: { authorization: token, "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, json: await res.json() };
    };
    const at = `/v1/investigations/${CASE}/boards`;
    expect((await post(`${at}/b-theirs/references`, { node_id: "p-loaded" })).status).toBe(403);
    const hidden = await post(`${at}/b-quay/references`, { node_id: "p-secret" });
    const missing = await post(`${at}/b-quay/references`, { node_id: "no-such" });
    expect([hidden.status, JSON.stringify(hidden.json)]).toEqual([404, JSON.stringify(missing.json)]);
    expect((await post(`${at}/b-quay/references`, { edge_id: "l-hidden" })).status).toBe(404);
    expect((await post(`${at}/b-quay/references`, { node_id: "p-loaded", edge_id: "l-quay" })).status).toBe(422);
    const evidence = await fetch(`${conduit.url}${at}/b-quay/evidence?node=p-secret&name=x.png&marking=OFFICIAL&shows=s&grading_source=B&grading_intelligence=2&grading_handling=1`, { method: "POST", headers: { authorization: token }, body: "photo" });
    expect(evidence.status).toBe(404);
  });
});
