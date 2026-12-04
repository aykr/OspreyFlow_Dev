/**
 * A drawn item's picture on a board, GOV.UK tree (slice GG4f2; ADR-143 C17 and decision 7; ADR-152 decisions 5, 6 and 12; FUNCTIONS row
 * `drawing-boards`; scenario BD71 onward, written first from GG4f2's draft on the owner's standing (a), D274, and his ruling on its question
 * 3b: SE9g first, merged, its check not repeated here). Rules 3 and 7.
 *
 * The proof is the real service started for the GOV.UK tree against the boards fixture Conduit, which answers the pictures' routes and
 * refuses as they do, in their order, recording each call's bytes. The words are written here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an image whose address is not its own node's picture route, or a sign of a picture the reader may not see  -> BD71, BD72
 *  - an upload sent as anything but the file's bytes and the three query fields                              -> BD73
 *  - a file read before the anti-forgery token                                                                -> BD74
 *  - an upload or a choice sent that the page could see the route would refuse                               -> BD75
 *  - a refusal said in the Conduit's words                                                                    -> BD76
 *  - a choice's body with more than its two fields, or an empty choice drawn                                 -> BD77
 *  - another's board or item told other than as missing                                                       -> BD78
 *  - a picture's bytes read by the page's server                                                              -> BD79
 *  - a pictures body of the wrong shape drawn from                                                            -> BD80
 *  - the Conduit client changing a raw body                                                                   -> BD81
 *  - a fixture that grants what the real routes refuse                                                        -> BD83
 *  - a failed write said as done                                                                              -> BD84
 * Each check is red against the real page or calls with one thing changed (BD85, rule 15). Keyboard and scripts-off: BK12 and BO6 (BD82).
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { conduitFor } from "../../server/conduit.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_CREATOR, boardsConduit } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Reader } from "./boardsConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const ADDED = (label: string): string => `Picture added to ${label}.`;
const NOT_A_PICTURE = "That file is not a picture: choose a PNG, JPEG, WebP or GIF.";
const TOO_LARGE = "That file is larger than the upload limit.";
const NO_IMAGES = "No pictures on this board to choose from.";
const AT_LEAST = "It is marked at least as the picture already is.";

const PATH = "/cases/boards";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const boardOf = (boardId = "b-quay"): string => `${PATH}?case=${CASE}&board=${encodeURIComponent(boardId)}`;
const pictureOf = (item: string, boardId = "b-quay"): string => `${boardOf(boardId)}&picture=${encodeURIComponent(item)}`;
const fileRoute = (node: string, boardId = "b-quay"): string => `/v1/investigations/${CASE}/boards/${boardId}/nodes/${node}/picture`;
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001", "hex");

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Gate log", source_document: null, asserted_by: author, item_id: item, board_id: board });
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "d-lark", type: "Person", properties: { family_name: "Lark" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-lark", "b-quay", "Lark") },
  { id: "d-hid", type: "Person", properties: { family_name: "Hid" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-hid", "b-quay", "Quiet man") },
  { id: "d-van", type: "Vessel", properties: { name: "Grey van" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-van", "b-quay", "Grey van") },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
  { id: "doc-quay", type: "Document", properties: { title: "Quay photo", media_kind: "image", object_ref: "media/quay.png" }, marking: "OFFICIAL-SENSITIVE" },
  { id: "doc-lark", type: "Document", properties: { title: "Lark at the gate", media_kind: "image", object_ref: "media/lark.jpg" }, marking: "OFFICIAL" },
  { id: "doc-secret", type: "Document", properties: { title: "Sealed photo", media_kind: "image", object_ref: "media/sealed.png" }, marking: "SECRET" },
  { id: "doc-plan", type: "Document", properties: { title: "Plan scan", media_kind: "image", object_ref: "media/plan.pdf" }, marking: "OFFICIAL" },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: ["doc-quay", "doc-plan", "d-crew"], drawn: ["d-tall", "d-lark", "d-hid", "d-van"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
  { id: "b-bare", case_id: CASE, name: "Bare sketch", created_by: ALEX, created_at: "2026-11-12T09:30:00Z", shared: false, references: [], drawn: ["d-tall"] },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: BoardsConduit;
  options: BoardsConduitOptions;
  reader: Reader;
  cookie: string;
  csrf: string;
}
interface WorldOptions extends Partial<Omit<BoardsConduitOptions, "readers">> {
  rights?: string[];
  pageUploadMax?: number;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, pageUploadMax, ...rest } = options;
  const reader: Reader = { token, id: ALEX, unit: UNIT, rights: rights ?? ["investigate", "draw_on_boards"], cases: [CASE], clearance: "OFFICIAL-SENSITIVE" };
  const conduitOptions: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: BOARDS, items: ITEMS, links: [], pictures: { "d-lark": "doc-lark", "d-hid": "doc-secret" }, ...rest };
  const conduit = await boardsConduit(conduitOptions);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: pageUploadMax ?? 4096, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options: conduitOptions, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: World, path: string, fields: Record<string, string>) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(fields).toString());
/** A multipart form as a browser sends one with no script: its fields in order, then the file. */
function upload(w: World, fields: [string, string][], file?: { name: string; data: Buffer }, path = boardOf()) {
  let req = request(w.app).post(path).set("Cookie", w.cookie);
  for (const [name, value] of fields) req = req.field(name, value);
  if (file !== undefined) req = req.attach("file", file.data, file.name);
  return req;
}
const harbour = (w: World, extra: [string, string][] = [], file = { name: "harbour.png", data: PNG }, path = boardOf()) =>
  upload(w, [["_csrf", w.csrf], ["action", "upload-picture"], ["node", "d-tall"], ["marking", "OFFICIAL"], ["source_note", "Taken at the quay"], ...extra], file, path);

const lines = (calls: readonly Call[]): string[] => calls.map((c) => `${c.method} ${c.url}`);
const writes = (calls: readonly Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const base = `/v1/investigations/${CASE}`;

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescape(found);
};
const images = (html: string): { src: string; alt: string }[] =>
  [...mainOf(html).matchAll(/<img\b([^>]*)>/g)].map((m) => ({ src: attr(m[1] as string, "src") ?? "", alt: attr(m[1] as string, "alt") ?? "" }));
const formsOf = (html: string): { attrs: string; inner: string; hidden: Record<string, string> }[] =>
  [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => ({
    attrs: f[1] as string,
    inner: f[2] as string,
    hidden: Object.fromEntries([...(f[2] as string).matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).filter((a) => attr(a, "type") === "hidden").map((a) => [attr(a, "name") ?? "", attr(a, "value") ?? ""])),
  }));
const formFor = (html: string, action: string) => formsOf(html).find((f) => f.hidden["action"] === action);
const radios = (inner: string | undefined, name: string): string[] =>
  [...(inner ?? "").matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).filter((a) => attr(a, "type") === "radio" && attr(a, "name") === name).map((a) => attr(a, "value") ?? "");
const bannerOf = (html: string): string | undefined =>
  /<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<p class="govuk-notification-banner__heading">([\s\S]*?)<\/p>/.exec(mainOf(html))?.[1]?.trim();
function errorSaid(html: string): string[] {
  const summary = /<div class="govuk-error-summary"[^>]*>\s*<div role="alert">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(mainOf(html))?.[1] ?? "";
  return [...summary.matchAll(/<a href="#[^"]+">([^<]+)<\/a>/g)].map((m) => unescape(m[1] as string));
}
const notFoundProblems = (res: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  res.status === 404 && unknown.status === 404 && withoutNonce(res.text) === withoutNonce(unknown.text) ? [] : ["not the page of a path nothing serves"];

// ------------------------------------------------------------------------------------------------ the checks (BD85 plants on each)

/** The images a board shows: one for each node the route names, its address that node's own picture route, its words its label. */
function imageProblems(html: string, want: { node: string; label: string }[]): string[] {
  const found: string[] = [];
  const got = images(html);
  const expected = want.map((w) => ({ src: fileRoute(w.node), alt: `Picture of ${w.label}` }));
  if (JSON.stringify(got) !== JSON.stringify(expected)) found.push(`the images are ${JSON.stringify(got)}`);
  if (/data:image|base64,/.test(mainOf(html))) found.push("a picture's bytes are in the page");
  if (/no picture|without a picture|picture withheld|placeholder/i.test(mainText(html))) found.push("a sign of a picture the reader does not see");
  return found;
}

/** The upload's one call: a PUT of the file's bytes raw, with only the three query fields. */
function uploadCallProblems(calls: readonly Call[], node: string, query: Record<string, string>, data: Buffer, token: string): string[] {
  const route = fileRoute(node);
  if (calls.length !== 1 || calls[0]?.method !== "PUT" || (calls[0]?.url ?? "").split("?")[0] !== route) return [`asked ${JSON.stringify(lines(calls))}, not one PUT ${route}`];
  const call = calls[0] as Call;
  const found: string[] = [];
  const sent = Object.fromEntries(new URLSearchParams(call.url.split("?")[1] ?? ""));
  if (JSON.stringify(sent) !== JSON.stringify(query)) found.push(`the query is ${JSON.stringify(sent)}`);
  if (!call.raw.equals(data)) found.push(`the body is ${call.raw.length} bytes, not the file's ${data.length}`);
  if (call.headers["authorization"] !== `Bearer ${token}`) found.push("not sent as the person");
  if (/^application\/json|^multipart/.test(String(call.headers["content-type"]))) found.push(`sent as ${String(call.headers["content-type"])}`);
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("a drawn item's picture on a board, GOV.UK tree (scenario BD, slice GG4f2)", () => {
  it("BD71: the pictures the route names are images, each its own node's picture route through the forwarder, read once", async () => {
    const w = await world({ pictures: { "d-lark": "doc-lark", "d-tall": "doc-quay", "d-hid": "doc-secret" } });
    const res = await getAs(w, boardOf());
    expect(res.status).toBe(200);
    expect(imageProblems(res.text, [{ node: "d-tall", label: "Tall man" }, { node: "d-lark", label: "Lark" }])).toEqual([]);
    expect(lines(w.conduit.calls).filter((l) => l.includes("pictures"))).toEqual([`GET ${base}/boards/b-quay/pictures`]);
  });

  it("BD72: a node with no picture, and one whose picture the reader may not see, have no image and no sign of one; a failed read says so", async () => {
    const w = await world();
    const res = await getAs(w, boardOf());
    // Lark's picture is shown; Quiet man's is SECRET (the route leaves it out); Tall man has none.
    expect(imageProblems(res.text, [{ node: "d-lark", label: "Lark" }])).toEqual([]);
    expect(mainText(res.text)).not.toContain("Sealed photo");
    for (const options of [{ pictures_answer: { status: 500, body: {} } }, { pictures_no_answer: true }] as WorldOptions[]) {
      const f = await world(options);
      const page = await getAs(f, boardOf());
      expect(page.status).toBe(200);
      expect(images(page.text)).toEqual([]);
      expect(mainText(page.text)).toContain("The pictures could not be read just now.");
    }
    const none = await world({ pictures: {} });
    const bare = mainOf((await getAs(none, boardOf())).text);
    expect(bare).not.toMatch(/<img|Pictures on this board/);
  });

  it("BD73: the upload sends one PUT of the file's bytes raw with name, marking and source_note alone; 303; the banner once", async () => {
    const w = await world();
    const board = await getAs(w, boardOf());
    expect(board.text).toContain(`href="${pictureOf("i-tall").replaceAll("&", "&amp;")}"`);
    const page = await getAs(w, pictureOf("i-tall"));
    expect(page.status).toBe(200);
    const form = formFor(page.text, "upload-picture");
    expect(form?.attrs).toMatch(/enctype="multipart\/form-data"/);
    // The anti-forgery token is the form's first part, and every field comes before the file.
    expect(/<input\b[^>]*>/.exec(form?.inner ?? "")?.[0]).toContain('name="_csrf"');
    expect((form?.inner ?? "").indexOf('type="file"')).toBeGreaterThan((form?.inner ?? "").indexOf('name="source_note"'));
    w.conduit.calls.splice(0);
    const res = await harbour(w);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(boardOf());
    expect(uploadCallProblems(w.conduit.calls, "d-tall", { name: "harbour.png", marking: "OFFICIAL", source_note: "Taken at the quay" }, PNG, w.reader.token)).toEqual([]);
    expect(w.conduit.audits.map((a) => a.action)).toEqual(["set_drawn_picture"]);
    const after = await getAs(w, boardOf());
    expect(bannerOf(after.text)).toBe(ADDED("Tall man"));
    expect(images(after.text).map((i) => i.alt)).toContain("Picture of Tall man");
    expect(bannerOf((await getAs(w, boardOf())).text)).toBeUndefined();
  });

  it("BD74: an upload whose anti-forgery token is not the first part is refused before the file is read, and nothing is sent", async () => {
    const w = await world();
    for (const fields of [
      [["action", "upload-picture"], ["_csrf", w.csrf], ["node", "d-tall"], ["marking", "OFFICIAL"], ["source_note", "x"]],
      [["action", "upload-picture"], ["node", "d-tall"]],
      [["_csrf", "not-the-token"], ["action", "upload-picture"], ["node", "d-tall"]],
    ] as [string, string][][]) {
      const res = await upload(w, fields, { name: "harbour.png", data: PNG });
      expect(res.status, JSON.stringify(fields)).toBe(403);
    }
    expect(lines(w.conduit.calls)).toEqual([]);
  });

  it("BD75: no note, no marking or no file, and a choice with no picture or marking, are the error summary with the words kept; nothing sent", async () => {
    for (const [extra, file, sentence] of [
      [[["source_note", " "]], { name: "harbour.png", data: PNG }, "Give a source note: where this comes from."],
      [[["marking", ""]], { name: "harbour.png", data: PNG }, "Choose a handling marking"],
      [[], undefined, "Choose a picture to upload"],
      [[], { name: "harbour.png", data: Buffer.alloc(0) }, "Choose a picture to upload"],
    ] as [[string, string][], { name: string; data: Buffer } | undefined, string][]) {
      const w = await world();
      await getAs(w, pictureOf("i-tall"));
      w.conduit.calls.splice(0);
      const fields: [string, string][] = [["_csrf", w.csrf], ["action", "upload-picture"], ["node", "d-tall"], ["marking", "OFFICIAL"], ["source_note", "Taken at the quay"]];
      const merged = fields.map(([k, v]) => [k, extra.find((e) => e[0] === k)?.[1] ?? v] as [string, string]);
      const res = await upload(w, merged, file);
      expect(res.status, sentence).toBe(422);
      expect(errorSaid(res.text), sentence).toEqual([sentence]);
      expect(writes(w.conduit.calls), sentence).toEqual([]);
      if (!extra.some((e) => e[0] === "source_note")) expect(mainOf(res.text)).toContain("Taken at the quay");
    }
    const w = await world();
    for (const [fields, sentence] of [[{ document: "" }, "Choose one of the board's pictures"], [{ marking: "" }, "Choose a handling marking"]] as [Record<string, string>, string][]) {
      const res = await postAs(w, boardOf(), { _csrf: w.csrf, action: "choose-picture", node: "d-tall", document: "doc-quay", marking: "OFFICIAL", ...fields });
      expect(errorSaid(res.text), sentence).toEqual([sentence]);
    }
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("BD76: the route's refusals of an upload are the page's sentences, the note and the marking kept", async () => {
    const cases: [WorldOptions, [string, string][], { name: string; data: Buffer } | undefined, string][] = [
      [{}, [], { name: "plan.pdf", data: PNG }, NOT_A_PICTURE],
      [{ uploadLimit: 8 }, [], { name: "harbour.png", data: PNG }, TOO_LARGE],
      [{}, [["node", "d-van"]], { name: "harbour.png", data: PNG }, "A Vessel cannot have a picture of its own"],
      [{ noMediaStore: true }, [], { name: "harbour.png", data: PNG }, "Pictures cannot be stored here."],
      [{}, [["marking", "SECRET"]], { name: "harbour.png", data: PNG }, "You cannot mark it higher than your own clearance"],
    ];
    for (const [options, extra, file, sentence] of cases) {
      const w = await world(options);
      const node = extra.find((e) => e[0] === "node")?.[1] ?? "d-tall";
      await getAs(w, pictureOf(node === "d-van" ? "i-van" : "i-tall"));
      const fields: [string, string][] = [["_csrf", w.csrf], ["action", "upload-picture"], ["node", node], ["marking", extra.find((e) => e[0] === "marking")?.[1] ?? "OFFICIAL"], ["source_note", "Taken at the quay"]];
      const res = await upload(w, fields, file);
      expect(errorSaid(res.text), sentence).toEqual([sentence]);
      expect(mainOf(res.text), sentence).toContain("Taken at the quay");
      expect(mainText(res.text), sentence).not.toMatch(/is not a picture \(a png|cannot be uploaded\.|pictures cannot be stored here$|is above your own clearance/);
      expect(w.conduit.audits).toEqual([]);
    }
    // Over the page's own limit: refused before it is sent, in the same words.
    const w = await world({ pageUploadMax: 8 });
    const res = await harbour(w);
    expect(mainText(res.text)).toContain(TOO_LARGE);
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("BD77: a choice of the board's own image Documents sends one POST of document_id and marking; an empty board offers none", async () => {
    const w = await world();
    const page = await getAs(w, pictureOf("i-tall"));
    expect(mainText(page.text)).toContain(AT_LEAST);
    const choose = formFor(page.text, "choose-picture");
    // The board's image Documents, by title; their ids only in the radios' values.
    expect(radios(choose?.inner, "document")).toEqual(["doc-quay", "doc-plan"]);
    expect(mainText(page.text)).toContain("Quay photo");
    w.conduit.calls.splice(0);
    const res = await postAs(w, boardOf(), { ...(choose?.hidden ?? {}), document: "doc-quay", marking: "OFFICIAL" });
    expect(res.status).toBe(303);
    expect(lines(w.conduit.calls)).toEqual([`POST ${fileRoute("d-tall")}`]);
    expect(w.conduit.calls[0]?.body).toBe(JSON.stringify({ document_id: "doc-quay", marking: "OFFICIAL" }));
    // Marked at least as the picture is: the route's own doing, never the page's.
    expect(w.conduit.audits).toEqual([{ action: "choose_drawn_picture", board_id: "b-quay", item_id: "i-tall", classification: "OFFICIAL-SENSITIVE", document_id: "doc-quay" }]);
    expect(bannerOf((await getAs(w, boardOf())).text)).toBe(ADDED("Tall man"));
    // The scan whose file is not a picture: SE9g's refusal, said in the page's words; the page does not repeat the check.
    const plan = await postAs(w, boardOf(), { ...(choose?.hidden ?? {}), document: "doc-plan", marking: "OFFICIAL" });
    expect(errorSaid(plan.text)).toEqual(["That is not one of this board's pictures"]);
    const bare = await getAs(w, pictureOf("i-tall", "b-bare"));
    expect(mainText(bare.text)).toContain(NO_IMAGES);
    expect(formFor(bare.text, "choose-picture")).toBeUndefined();
  });

  it("BD78: someone else's board, someone else's item, and a node not on the board are the board's 404 page", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    expect(notFoundProblems(await getAs(w, pictureOf("i-crew")), unknown)).toEqual([]);
    expect(notFoundProblems(await getAs(w, pictureOf("i-crew", "b-shift")), unknown)).toEqual([]);
    expect(notFoundProblems(await getAs(w, pictureOf("i-none")), unknown)).toEqual([]);
    for (const [path, node] of [[boardOf("b-shift"), "d-crew"], [boardOf(), "d-crew"], [boardOf(), "d-none"]] as const) {
      const before = w.conduit.calls.length;
      expect(notFoundProblems(await postAs(w, path, { _csrf: w.csrf, action: "choose-picture", node, document: "doc-quay", marking: "OFFICIAL" }), unknown), `${path} ${node}`).toEqual([]);
      expect(w.conduit.calls.length - before).toBe(1);
      expect(notFoundProblems(await upload(w, [["_csrf", w.csrf], ["action", "upload-picture"], ["node", node], ["marking", "OFFICIAL"], ["source_note", "x"]], { name: "a.png", data: PNG }, path), unknown), `${path} ${node}`).toEqual([]);
    }
    expect(w.conduit.audits).toEqual([]);
    // A multipart post that is not the upload: a path nothing serves, the file unread.
    const res = await upload(w, [["_csrf", w.csrf], ["action", "share"]], { name: "a.png", data: PNG });
    expect(notFoundProblems(res, unknown)).toEqual([]);
  });

  it("BD79: one render of a board with two pictures asks the picture route nothing; no picture bytes are in the page", async () => {
    const w = await world({ pictures: { "d-lark": "doc-lark", "d-tall": "doc-quay" } });
    const res = await getAs(w, boardOf());
    // A picture's own file route (`.../nodes/{id}/picture`), never the list (`.../pictures`), which the board reads once.
    expect(lines(w.conduit.calls).filter((l) => /\/picture(?:\?|$)/.test(l))).toEqual([]);
    expect(images(res.text)).toHaveLength(2);
    expect(mainOf(res.text)).not.toMatch(/data:|base64/);
  });

  it("BD80: a pictures body that is not a map of text to text, or names a node the board does not show, draws no image", async () => {
    for (const body of [{ pictures: "all" }, { pictures: { "d-lark": 7 } }, {}, { pictures: { "d-elsewhere": "doc-lark" } }]) {
      const w = await world({ pictures_answer: { status: 200, body } });
      const res = await getAs(w, boardOf());
      expect(images(res.text), JSON.stringify(body)).toEqual([]);
      expect(mainText(res.text), JSON.stringify(body)).toContain("The pictures could not be read just now.");
    }
  });

  it("BD81: the Conduit client sends a raw body as given, its bytes unchanged and its content type named, with no JSON header", async () => {
    const seen: { type: string | undefined; body: Buffer }[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seen.push({ type: req.headers["content-type"], body: Buffer.concat(chunks) });
        res.end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const conduit = await conduitFor({ conduitUrl: url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 }, { accessToken: "t", refreshToken: "r", accessTokenExpiresAt: Date.now() + 600_000 } as never);
      const bytes = Buffer.from([0, 255, 1, 254, 10, 13, 0x89]);
      await conduit({ method: "PUT", path: "/v1/x", query: { name: "a.png" }, raw: { data: bytes, contentType: "application/octet-stream" } });
      expect(seen[0]?.type).toBe("application/octet-stream");
      expect(seen[0]?.body.equals(bytes)).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("BD82: the picture page is native fields, radios and buttons, each labelled, in the page's order, with no script", async () => {
    const w = await world();
    const page = await getAs(w, pictureOf("i-tall"));
    const main = mainOf(page.text);
    const stopsOf = [...main.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>|<(input|textarea)\b([^>]*)>/g)].flatMap((m) => {
      if (m[1] !== undefined) return [`${m[1]}: ${unescape(textOf(m[2] as string)).trim()}`];
      const a = m[4] as string;
      return attr(a, "type") === "hidden" ? [] : [`${m[3] as string}: ${attr(a, "name") ?? ""}${attr(a, "type") === "radio" ? `=${attr(a, "value") ?? ""}` : ""}`];
    });
    expect(stopsOf).toEqual([
      "input: marking=OFFICIAL", "input: marking=OFFICIAL-SENSITIVE", "textarea: source_note", "input: file", "button: Upload the picture",
      "input: document=doc-quay", "input: document=doc-plan", "input: marking=OFFICIAL", "input: marking=OFFICIAL-SENSITIVE", "button: Use this picture",
      "a: Cancel and go back to the board", "a: Back to Home",
    ]);
    for (const id of [...main.matchAll(/<(?:input|textarea)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1] as string)) expect(main, id).toMatch(new RegExp(`<label\\b[^>]*for="${id}"`));
    for (const tag of strip(page.text).matchAll(/<script\b([^>]*)>/g)) expect(attr(tag[1] as string, "type")).toBe("application/json");
    expect(strip(page.text)).not.toMatch(/\son[a-z]+\s*=|\sstyle\s*=|tabindex="[1-9]/i);
  });

  it("BD83: the fixture refuses as the routes do, in their order", async () => {
    const w = await world();
    const t = w.reader.token;
    const ask = async (method: string, path: string, body?: Buffer | string, type?: string) => {
      const res = await fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${t}`, ...(type ? { "Content-Type": type } : {}) }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : new Uint8Array(body) }) });
      const text = await res.text();
      let json: unknown = text;
      try {
        json = JSON.parse(text);
      } catch {
        /* a picture's bytes */
      }
      return { status: res.status, body: json as { error?: string; detail?: unknown } };
    };
    const put = (node: string, q: string, body: Buffer = PNG, board = "b-quay") => ask("PUT", `${fileRoute(node, board)}?${q}`, body, "application/octet-stream");
    const good = "name=a.png&marking=OFFICIAL&source_note=n";
    expect((await put("d-tall", "marking=OFFICIAL&source_note=n")).status).toBe(422);
    expect((await put("d-tall", "name=a.pdf&marking=OFFICIAL&source_note=n", PNG, "b-none")).status).toBe(415);
    expect((await put("d-tall", good, PNG, "b-none")).status).toBe(404);
    expect((await put("d-crew", good, PNG, "b-shift")).body).toEqual(NOT_CREATOR);
    expect((await put("d-tall", "name=a.png&marking=OFFICIAL&source_note=%20")).body.error).toBe("no_source");
    expect((await put("d-crew", good)).body.error).toBe("not_your_item");
    expect((await put("n-none", good)).body.error).toBe("item_not_found");
    expect((await put("d-van", good)).body.error).toBe("no_picture_for_this_type");
    expect((await put("d-tall", "name=a.png&marking=SECRET&source_note=n")).body.error).toBe("above_your_clearance");
    const choose = (body: unknown) => ask("POST", fileRoute("d-tall"), JSON.stringify(body), "application/json");
    expect((await choose({ document_id: "doc-quay", marking: "OFFICIAL", _csrf: "t" })).status).toBe(422);
    expect((await choose({ document_id: "doc-plan", marking: "OFFICIAL" })).body.error).toBe("not_a_picture");
    expect((await choose({ document_id: "doc-secret", marking: "OFFICIAL" })).body.error).toBe("not_a_picture");
    expect((await choose({ document_id: "doc-quay", marking: "TOP" })).body.error).toBe("not_a_marking");
    expect(w.conduit.audits).toEqual([]);
    expect((await choose({ document_id: "doc-quay", marking: "OFFICIAL" })).status).toBe(201);
    expect((await put("d-tall", good)).status).toBe(201);
    expect(w.conduit.audits.map((a) => [a.action, a.classification])).toEqual([["choose_drawn_picture", "OFFICIAL-SENSITIVE"], ["set_drawn_picture", "OFFICIAL"]]);
    const shown = await ask("GET", `${base}/boards/b-quay/pictures`);
    expect(Object.keys((shown.body as unknown as { pictures: Record<string, string> }).pictures).sort()).toEqual(["d-lark", "d-tall"]);
    expect((await ask("GET", fileRoute("d-hid"))).status).toBe(404);
  });

  it("BD84: a failed upload or choice says nothing has changed (502), with no banner; a 401 says to sign in again", async () => {
    for (const options of [{ write_no_answer: true }, { write_answer: { status: 500, body: {} } }] as WorldOptions[]) {
      const w = await world(options);
      await getAs(w, pictureOf("i-tall"));
      for (const res of [await harbour(w), await postAs(w, boardOf(), { _csrf: w.csrf, action: "choose-picture", node: "d-tall", document: "doc-quay", marking: "OFFICIAL" })]) {
        expect(res.status).toBe(502);
        expect(mainOf(res.text)).toMatch(/could not be read[^<]*nothing has changed/i);
      }
      delete w.options.write_answer;
      delete w.options.write_no_answer;
      expect(bannerOf((await getAs(w, boardOf())).text)).toBeUndefined();
    }
    const ended = await world({ write_answer: { status: 401, body: {} } });
    expect((await harbour(ended)).status).toBe(401);
  });

  describe("BD85: each check is red against the real page or calls with one thing changed", () => {
    it("BD85: the image check fails for an address from the Document's id, a placeholder, the bytes inlined", async () => {
      const w = await world();
      const real = (await getAs(w, boardOf())).text;
      const want = [{ node: "d-lark", label: "Lark" }];
      expect(imageProblems(real, want)).toEqual([]);
      const src = fileRoute("d-lark");
      for (const planted of [
        real.replace(`src="${src}"`, `src="/v1/documents/doc-lark/file"`),
        real.replace("</main>", "<p>Quiet man has no picture</p></main>"),
        real.replace(`src="${src}"`, 'src="data:image/png;base64,iVBOR"'),
      ]) {
        expect(planted).not.toBe(real);
        expect(imageProblems(planted, want)).not.toEqual([]);
      }
    });

    it("BD85: the upload's check fails for the envelope as the body, an extra query field, a JSON body", async () => {
      const w = await world();
      await harbour(w);
      const real = w.conduit.calls.slice();
      const q = { name: "harbour.png", marking: "OFFICIAL", source_note: "Taken at the quay" };
      expect(uploadCallProblems(real, "d-tall", q, PNG, w.reader.token)).toEqual([]);
      const call = real[0] as Call;
      expect(uploadCallProblems([{ ...call, raw: Buffer.concat([Buffer.from("--boundary\r\n"), PNG]) }], "d-tall", q, PNG, w.reader.token)).not.toEqual([]);
      expect(uploadCallProblems([{ ...call, url: `${call.url}&_csrf=x` }], "d-tall", q, PNG, w.reader.token)).not.toEqual([]);
      expect(uploadCallProblems([{ ...call, headers: { ...call.headers, "content-type": "multipart/form-data; boundary=x" } }], "d-tall", q, PNG, w.reader.token)).not.toEqual([]);
    });
  });
});
