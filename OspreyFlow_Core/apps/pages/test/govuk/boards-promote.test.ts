/**
 * *Promote…* from a board, scripts off, and *Promotions from this board*, GOV.UK tree (slice GG4f3; ADR-143 decisions 8 and 10; ADR-145
 * decision 8; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `drawing-boards`; scenario BD86 onward, written first from GG4f3's draft on the
 * owner's standing (a), D274, and his ruling on its question 8b: the deployment's highest marking is never named).
 *
 * The proof is the real service started for the GOV.UK tree against the boards fixture Conduit, which answers the sheet, the promotion and
 * the board's promotions as the routes do, in their order. The words are written here; the shared ones (`STATUS_WORDS`, `addsInWords`,
 * `startingTicks`) are the shared package's, imported by the page and never written again.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - Promote offered without may_promote, or its sheet served                                 -> BD86
 *  - a failing item ticked, or what follows its items given a box                             -> BD87
 *  - a post with more than the ticked ids (`_csrf`, the following items)                      -> BD88
 *  - the banner read from the policy rather than the answer                                   -> BD89
 *  - what was left out cut (rule 2)                                                           -> BD90
 *  - a refused sheet with a button                                                            -> BD91
 *  - a failed check said as a missing board, or the ticks lost                                -> BD92
 *  - the Same sentence with no match decision                                                 -> BD93
 *  - more than 500 sent                                                                       -> BD94
 *  - a proposer's or reviewer's name, a reason, a revert command or an id drawn               -> BD95
 *  - the deployment's highest marking named                                                   -> BD96
 *  - another's sheet or a level too low said in words                                         -> BD97
 *  - a post without the token; a body read as empty; a field in the wrong census list          -> BD98
 *  - a control out of order, or a disabled box a stop                                         -> BD99
 *  - a fixture that grants what the real routes refuse                                        -> BD100
 * Each check is red against the real page or calls with one thing changed (BD101, rule 15).
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import * as Real from "@ospreyflow/glass-shared";
import { utcStampOf } from "@ospreyflow/glass-shared";

import type * as Stub from "../../server/types/glassShared.js";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { PROMOTION_CENSUS } from "../../server/views/boardsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_CREATOR, boardsConduit, promotionOf, rightRefusal } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Link, PromotionRecord, Reader } from "./boardsConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration promotion added to the package's
// own type, so that a shape the package changes and the declaration still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const PROMOTION_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.STATUS_WORDS, typeof Stub.STATUS_WORDS>,
  Conforms<typeof Real.addsInWords, typeof Stub.addsInWords>,
  Conforms<typeof Real.startingTicks, typeof Stub.startingTicks>,
] = [true, true, true];

const DEPLOYMENT = "above the highest marking this deployment holds";
const SAME_GOES = "A Same that goes into the dataset is read by every case that reads it.";
const TOO_MANY = "You can promote up to 500 items at once. Untick some and promote the rest after.";
const NONE_YET = "Nothing has been promoted from this board yet.";

const PATH = "/cases/boards";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const boardOf = (boardId = "b-quay"): string => `${PATH}?case=${CASE}&board=${encodeURIComponent(boardId)}`;
const sheetOf = (boardId = "b-quay"): string => `${boardOf(boardId)}&promote=1`;
const base = `/v1/investigations/${CASE}`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Gate log", source_document: null, asserted_by: author, item_id: item, board_id: board });
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "d-van", type: "Vehicle", properties: { name: "Grey van" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-van", "b-quay", "Grey van") },
  { id: "n-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "n-rory", type: "Person", properties: { given_names: "Rory", family_name: "Halloran" }, marking: "OFFICIAL" },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
];
const LINKS: Link[] = [
  { id: "l-boards", type: "OWNS", source: "d-tall", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-boards", "b-quay", "Boards at night") },
  { id: "l-tallvan", type: "KNOWS", source: "d-tall", target: "d-van", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tallvan", "b-quay", "Drives") },
  { id: "l-same", type: "SAME_AS", source: "d-tall", target: "n-rory", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-same", "b-quay", "Same as Rory") },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: true, references: ["n-vessel", "n-rory"], drawn: ["d-tall", "d-van"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
];
const PLAN = { dataset_name: "Port records", policy: "author_promotes" as const, problems: { "i-van": ["Not graded."] }, checks: [{ name: "marking", passed: true, words: "Every item is marked within the dataset's highest marking." }, { name: "graded", passed: false, words: "One item is not graded." }] };
const PAST: PromotionRecord[] = [
  { id: "p-old", board_id: "b-quay", status: "committed", nodes: 2, links: 1, marking: "OFFICIAL", left_out: [], proposed_at: "2026-11-20T09:00:00Z", dataset_name: "Port records" },
  { id: "p-rejected", board_id: "b-quay", status: "rejected", nodes: 1, links: 0, marking: "OFFICIAL", left_out: [], proposed_at: "2026-11-21T09:00:00Z", dataset_name: "Port records" },
  { id: "p-secret", board_id: "b-quay", status: "committed", nodes: 1, links: 0, marking: "SECRET", left_out: [], proposed_at: "2026-11-22T09:00:00Z", dataset_name: "Sealed records" },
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
  editorCases?: string[];
  as?: string;
}
const PROMOTES = ["investigate", "draw_on_boards", "promote_to_dataset"];

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, editorCases, as, ...rest } = options;
  const reader: Reader = { token, id: as ?? ALEX, unit: UNIT, rights: rights ?? PROMOTES, cases: [CASE], editorCases: editorCases ?? [], clearance: "OFFICIAL-SENSITIVE" };
  const conduitOptions: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: BOARDS, items: ITEMS, links: LINKS, promotion: PLAN, promotions: PAST, ...rest };
  const conduit = await boardsConduit(conduitOptions);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 4096, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options: conduitOptions, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** The sheet posted as a browser posts it: its hidden fields, then each ticked box's value under its one name. */
const promote = (w: World, ticked: string[], path = boardOf()) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send([`_csrf=${encodeURIComponent(w.csrf)}`, "action=promote", ...ticked.map((t) => `item=${encodeURIComponent(t)}`)].join("&"));
const lines = (calls: readonly Call[]): string[] => calls.map((c) => `${c.method} ${c.url}`);
const writes = (calls: readonly Call[]): Call[] => calls.filter((c) => c.method !== "GET");

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const h1Of = (html: string): string => unescape(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(html))?.[1] ?? ""));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescape(found);
};
const linksOf = (html: string): { href: string; text: string }[] =>
  [...mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ href: attr(m[1] as string, "href") ?? "", text: unescape(textOf(m[2] as string)).trim() }));
/** The sheet's boxes: each one's value, label, whether ticked and whether disabled, with what is said beside it. */
const boxes = (html: string): { value: string; label: string; ticked: boolean; disabled: boolean; why: string }[] =>
  [...mainOf(html).matchAll(/<div class="govuk-checkboxes__item">([\s\S]*?)<\/div>/g)].map((m) => {
    const inner = m[1] as string;
    const input = /<input\b([^>]*)>/.exec(inner)?.[1] ?? "";
    return {
      value: attr(input, "value") ?? "",
      label: unescape(textOf(/<label\b[^>]*>([\s\S]*?)<\/label>/.exec(inner)?.[1] ?? "")).trim(),
      ticked: /\schecked\b/.test(input),
      disabled: /\sdisabled\b/.test(input),
      why: unescape(textOf(/<p\b[^>]*>([\s\S]*?)<\/p>/.exec(inner)?.[1] ?? "")).trim(),
    };
  });
const follows = (html: string): string[] =>
  [...(/<h2>Goes with its items<\/h2>\s*<ul class="govuk-list">([\s\S]*?)<\/ul>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => unescape(textOf(m[1] as string)).trim());
const bannerOf = (html: string): string | undefined => {
  const banner = /<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<div class="govuk-notification-banner__content">([\s\S]*?)<\/div>\s*<\/div>/.exec(mainOf(html))?.[1];
  return banner === undefined ? undefined : unescape(textOf(banner)).replace(/\s+/g, " ").trim();
};
function errorSaid(html: string): string[] {
  const summary = /<div class="govuk-error-summary"[^>]*>\s*<div role="alert">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(mainOf(html))?.[1] ?? "";
  return [...summary.matchAll(/<a href="#[^"]+">([^<]+)<\/a>/g)].map((m) => unescape(m[1] as string));
}
/** The *Promotions from this board* table's rows: what it added, its status, the dataset, when. */
const promotionRows = (html: string): string[][] => {
  const table = /<caption\b[^>]*>Promotions from this board<\/caption>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  return [...table.matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)].map((r) => [unescape(textOf(r[1] as string)).trim(), ...[...(r[2] as string).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => unescape(textOf(c[1] as string)).trim())]);
};
const notFoundProblems = (res: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  res.status === 404 && unknown.status === 404 && withoutNonce(res.text) === withoutNonce(unknown.text) ? [] : ["not the page of a path nothing serves"];

// ------------------------------------------------------------------------------------------------ the checks (BD101 plants on each)

/** The sheet: a box for each item that does not follow, ticked as `startingTicks` ticks, one with a problem disabled and said. */
function sheetProblems(html: string): string[] {
  const found: string[] = [];
  const got = boxes(html);
  const want = [
    { value: "i-tall", label: "Item: Tall man (Person, OFFICIAL)", ticked: true, disabled: false, why: "" },
    { value: "i-van", label: "Item: Grey van (Vehicle, OFFICIAL)", ticked: false, disabled: true, why: "Cannot go: Not graded." },
  ];
  if (JSON.stringify(got) !== JSON.stringify(want)) found.push(`the boxes are ${JSON.stringify(got)}`);
  if (JSON.stringify(follows(html)) !== JSON.stringify(["Link: Boards at night (OWNS, OFFICIAL)", "Link: Drives (KNOWS, OFFICIAL)", "Match decision: Same as Rory (SAME_AS, OFFICIAL)"])) found.push(`what follows is ${JSON.stringify(follows(html))}`);
  return found;
}

/** The promotion's one call: exactly the ticked ids. */
function promoteCallProblems(calls: readonly Call[], ticked: string[], token: string): string[] {
  const line = `POST ${base}/boards/b-quay/promotions`;
  if (JSON.stringify(lines(calls)) !== JSON.stringify([line])) return [`asked ${JSON.stringify(lines(calls))}, not just ${line}`];
  const call = calls[0] as Call;
  const found: string[] = [];
  if (call.body !== JSON.stringify({ item_ids: ticked })) found.push(`sent ${call.body}`);
  if (call.headers["authorization"] !== `Bearer ${token}`) found.push("not sent as the person");
  return found;
}

/** The board's promotions: never a name, a reason, a command or an id. */
function promotionsProblems(html: string): string[] {
  // A load's id is matched where a word starts: FE3's drop form posts `action=upload-picture`, whose "upload-picture" holds "load-p".
  const main = mainOf(html);
  return ["Pat Proposer", "Robin Reviewer", "acct-", "ospreyflow revert-load", "load-p", "Not graded enough", "p-old", "ds-port"]
    .filter((word) => (word === "load-p" ? /(?<![A-Za-z])load-p/.test(main) : main.includes(word)))
    .map((word) => `the page shows ${word}`);
}

/** The deployment's highest marking, named nowhere. */
const deploymentProblems = (html: string, marking: string): string[] =>
  new RegExp(`highest marking, ${marking}|highest, ${marking}`).test(mainText(html)) ? [`the page names the deployment's highest marking, ${marking}`] : [];

// ------------------------------------------------------------------------------------------------ the cases

describe("Promote… and Promotions from this board, GOV.UK tree (scenario BD, slice GG4f3)", () => {
  it("BD86: Promote… is offered where the board says may_promote, and its sheet is no one else's", async () => {
    const w = await world();
    const board = await getAs(w, boardOf());
    expect(linksOf(board.text).find((l) => l.text === "Promote…")?.href).toBe(sheetOf());
    w.conduit.calls.splice(0);
    const sheet = await getAs(w, sheetOf());
    expect(sheet.status).toBe(200);
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, `GET ${base}/boards/b-quay/promotion-sheet`, ...CASE_FRAME_READS]);
    for (const options of [{ rights: ["investigate", "draw_on_boards"] }, { editorCases: [CASE] }] as WorldOptions[]) {
      const o = await world(options);
      const unknown = await getAs(o, NOWHERE);
      expect(linksOf((await getAs(o, boardOf())).text).some((l) => l.text === "Promote…"), JSON.stringify(options)).toBe(false);
      o.conduit.calls.splice(0);
      expect(notFoundProblems(await getAs(o, sheetOf()), unknown), JSON.stringify(options)).toEqual([]);
      expect(lines(o.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`]);
    }
    expect(linksOf((await getAs(w, boardOf("b-shift"))).text).some((l) => l.text === "Promote…")).toBe(false);
  });

  it("BD87: the sheet's boxes, ticked by startingTicks, the failing one disabled and said, what follows with no box, the checks", async () => {
    const w = await world();
    const sheet = await getAs(w, sheetOf());
    expect(h1Of(sheet.text)).toBe("Promote into Port records");
    expect(sheetProblems(sheet.text)).toEqual([]);
    const text = mainText(sheet.text);
    expect(text).toContain("Passed Every item is marked within the dataset's highest marking.");
    expect(text).toContain("Not passed One item is not graded.");
    expect(text).toContain("One load into Port records, recorded as analyst_drawn.");
    expect(text).toContain("you promote it");
  });

  it("BD88: promoting sends one POST of exactly the ticked ids, then 303, and the board says what went, once", async () => {
    const w = await world();
    await getAs(w, sheetOf());
    w.conduit.calls.splice(0);
    const res = await promote(w, ["i-tall"]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(boardOf());
    expect(promoteCallProblems(w.conduit.calls, ["i-tall"], w.reader.token)).toEqual([]);
    const board = await getAs(w, boardOf());
    // Tall man, its link to a loaded vessel and its match decision go; the link to Grey van, whose end does not go, is left out.
    expect(bannerOf(board.text)).toBe("Promoted into Port records. What went: 1 item and 2 links. Left out, and why Drives One of its ends does not go.");
    expect(bannerOf((await getAs(w, boardOf())).text)).toBeUndefined();
  });

  // FE3 (the Undo review's S1): a promotion is the last thing done on the board, so the Arrange before it is no longer Undo's.
  it("BD88a: a promotion after an Arrange leaves nothing to undo", async () => {
    const w = await world();
    const arranged = await request(w.app).post(boardOf()).set("Cookie", w.cookie).type("form").send(new URLSearchParams({ _csrf: w.csrf, action: "arrange", layout: "tidy", top: "0" }).toString());
    expect(arranged.status).toBe(303);
    expect((await getAs(w, boardOf())).text).toContain('id="board-undo"');
    await getAs(w, sheetOf());
    expect((await promote(w, ["i-tall"])).status).toBe(303);
    expect((await getAs(w, boardOf())).text).not.toContain('id="board-undo"');
  });

  it("BD89: a promotion sent for review is said from the answer's status, never the sheet's policy", async () => {
    const reviews = await world({ promotion: { ...PLAN, policy: "second_person_reviews" } });
    await getAs(reviews, sheetOf());
    await promote(reviews, ["i-tall"]);
    expect(bannerOf((await getAs(reviews, boardOf())).text)).toMatch(/^Sent for review into Port records\./);
    // The answer says committed, whatever the policy said.
    const committed = await world({ promotion: { ...PLAN, policy: "second_person_reviews" }, promote_answer: { status: 201, body: promotionOf({ ...(PAST[0] as PromotionRecord), id: "p-new", status: "committed", nodes: 1, links: 0 }) } });
    await promote(committed, ["i-tall"]);
    expect(bannerOf((await getAs(committed, boardOf())).text)).toMatch(/^Promoted into Port records\. What went: 1 item\./);
  });

  it("BD90: every item of left_out is listed with its reason, none cut", async () => {
    const leftOut = Array.from({ length: 30 }, (_, i) => ({ item_id: `i-${i}`, label: `Item ${i}`, why: `Reason ${i}.` }));
    const w = await world({ promote_answer: { status: 201, body: promotionOf({ ...(PAST[0] as PromotionRecord), id: "p-new", nodes: 1, links: 0, left_out: leftOut }) } });
    await promote(w, ["i-tall"]);
    const said = bannerOf((await getAs(w, boardOf())).text) ?? "";
    for (const l of leftOut) expect(said, l.label).toContain(`${l.label} ${l.why}`);
  });

  it("BD91: a refused sheet says the route's words and has no form or button; a 409 on the post says the route's words", async () => {
    const w = await world({ promotion: { ...PLAN, refused: "This case reads no dataset to promote into: add one in Case settings." } });
    const sheet = await getAs(w, sheetOf());
    expect(mainText(sheet.text)).toContain("This case reads no dataset to promote into: add one in Case settings.");
    expect(mainOf(sheet.text)).not.toMatch(/<form|<button/);
    const res = await promote(w, ["i-tall"]);
    expect(errorSaid(res.text)).toEqual(["This case reads no dataset to promote into: add one in Case settings."]);
    expect(w.conduit.audits).toEqual([]);
  });

  it("BD92: check_failed and nothing_goes are the route's words above the sheet drawn again, the ticks kept; nothing promoted", async () => {
    const w = await world();
    const res = await promote(w, ["i-van"]);
    expect(res.status).toBe(422);
    expect(errorSaid(res.text)).toEqual(["Grey van cannot be promoted: Not graded."]);
    expect(sheetProblems(res.text)).not.toEqual([]);
    expect(boxes(res.text).find((b) => b.value === "i-tall")?.ticked).toBe(false);
    const nothing = await world({ promote_answer: { status: 422, body: { error: "nothing_goes", detail: "Nothing ticked can be promoted: see what was left out and why." } } });
    const again = await promote(nothing, ["i-tall"]);
    expect(errorSaid(again.text)).toEqual(["Nothing ticked can be promoted: see what was left out and why."]);
    expect(boxes(again.text).find((b) => b.value === "i-tall")?.ticked).toBe(true);
    expect(w.conduit.audits).toEqual([]);
  });

  it("BD93: the warnings in a GOV.UK warning text; the Same sentence only when a match decision goes", async () => {
    const w = await world({ promotion: { ...PLAN, warnings: ["Tall man looks like a loaded item no one has decided on."] } });
    const sheet = mainOf((await getAs(w, sheetOf())).text);
    expect(sheet).toMatch(/<div class="govuk-warning-text">[\s\S]*Tall man looks like a loaded item no one has decided on\./);
    expect(unescape(textOf(sheet))).toContain(SAME_GOES);
    const without = await world({ links: LINKS.filter((l) => l.id !== "l-same") });
    expect(mainText((await getAs(without, sheetOf())).text)).not.toContain(SAME_GOES);
  });

  it("BD94: more than 500 ticked by hand is said before anything is sent; none ticked too", async () => {
    const w = await world();
    const many = Array.from({ length: 501 }, (_, i) => `i-${i}`);
    const res = await request(w.app).post(boardOf()).set("Cookie", w.cookie).type("form").send([`_csrf=${encodeURIComponent(w.csrf)}`, "action=promote", ...many.map((t) => `item=${t}`)].join("&"));
    expect(errorSaid(res.text)).toEqual([`${TOO_MANY} (501 ticked)`]);
    expect(writes(w.conduit.calls)).toEqual([]);
    const none = await promote(w, []);
    expect(errorSaid(none.text)).toEqual(["Tick at least one item to promote"]);
    expect(writes(w.conduit.calls)).toEqual([]);
  });

  it("BD95: the board's promotions, for any reader, in the route's order: what, status, dataset, when; no name, reason, command or id", async () => {
    const w = await world({ as: BLAKE });
    const res = await getAs(w, boardOf());
    expect(promotionRows(res.text)).toEqual([
      ["2 items and 1 link", "Committed", "Port records", utcStampOf("2026-11-20T09:00:00Z")],
      ["1 item", "Rejected", "Port records", utcStampOf("2026-11-21T09:00:00Z")],
    ]);
    expect(promotionsProblems(res.text)).toEqual([]);
    expect(mainText(res.text)).not.toContain("Sealed records");
    const none = await world({ promotions: [] });
    const page = await getAs(none, boardOf());
    expect(mainText(page.text)).toContain(NONE_YET);
    expect(promotionRows(page.text)).toEqual([]);
  });

  it("BD96: the deployment's highest marking is named nowhere: problems, checks, warnings, refusals and the write's refusal", async () => {
    const named = "above this deployment's highest marking, OFFICIAL-SENSITIVE.";
    const w = await world({
      deploymentTop: "OFFICIAL",
      items: ITEMS.map((i) => (i.id === "d-tall" ? { ...i, marking: "OFFICIAL-SENSITIVE" } : i)),
      promotion: { ...PLAN, problems: { "i-van": [named] }, checks: [{ name: "ceiling", passed: false, words: `One item is ${named}` }], warnings: [`A link is ${named}`] },
    });
    const sheet = await getAs(w, sheetOf());
    expect(deploymentProblems(sheet.text, "OFFICIAL-SENSITIVE")).toEqual([]);
    expect(mainText(sheet.text)).toContain(DEPLOYMENT);
    const write = await promote(w, ["i-tall"]);
    expect(deploymentProblems(write.text, "OFFICIAL")).toEqual([]);
    expect(errorSaid(write.text)).toEqual([`This would write something marked ${DEPLOYMENT}, so nothing was written.`]);
    const failed = await promote(w, ["i-van"]);
    expect(deploymentProblems(failed.text, "OFFICIAL-SENSITIVE")).toEqual([]);
    expect(errorSaid(failed.text)).toEqual([`Grey van cannot be promoted: ${DEPLOYMENT}.`]);
  });

  it("BD97: another's sheet, a level too low, and an item not on the sheet are the board's 404 page; the right wanting is said (REQ-044)", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    expect(notFoundProblems(await getAs(w, sheetOf("b-shift")), unknown)).toEqual([]);
    expect(notFoundProblems(await promote(w, ["i-crew"], boardOf("b-shift")), unknown)).toEqual([]);
    expect(notFoundProblems(await promote(w, ["i-nowhere"]), unknown)).toEqual([]);
    const o = await world({ editorCases: [CASE] });
    expect(notFoundProblems(await promote(o, ["i-tall"]), await getAs(o, NOWHERE))).toEqual([]);
    // 0.7.5 batch 3, REQ-044 (the F1 look's finding 3): the right wanting is said in words, with whom to ask, never as a missing page.
    const unrighted = await world({ rights: ["investigate", "draw_on_boards"] });
    const refused = await promote(unrighted, ["i-tall"]);
    expect(refused.status).toBe(403);
    expect(mainOf(refused.text)).toContain("You need the right to promote to a dataset. Ask an administrator to give it to you.");
    expect(mainOf(refused.text)).not.toMatch(/promote_to_dataset|right_required/);
    expect(w.conduit.audits).toEqual([]);
  });

  it("BD98: a post without the token is refused; a body missing a field is could-not-be-read; each census field where it belongs", async () => {
    const w = await world();
    const unsigned = await request(w.app).post(boardOf()).set("Cookie", w.cookie).type("form").send("action=promote&item=i-tall");
    expect(unsigned.status).toBe(403);
    expect(writes(w.conduit.calls)).toEqual([]);
    const ask = async (path: string): Promise<Record<string, unknown>> => (await (await fetch(`${w.conduit.url}${path}`, { headers: { Authorization: `Bearer ${w.reader.token}` } })).json()) as Record<string, unknown>;
    const sheet = await ask(`${base}/boards/b-quay/promotion-sheet`);
    const list = await ask(`${base}/boards/b-quay/promotions`);
    const pageOf = async (options: WorldOptions, path: string): Promise<string> => mainOf((await getAs(await world(options), path)).text).replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
    const realSheet = await pageOf({ sheet_answer: { status: 200, body: sheet } }, sheetOf());
    const realList = await pageOf({ promotions_answer: { status: 200, body: list } }, boardOf());
    const OTHER: Record<string, Record<string, unknown>> = {
      PromotionSheet: { board_id: "b-other", dataset_id: "ds-other", dataset_name: "Other records", highest_marking: "SECRET", policy: "second_person_reviews", items: [], checks: [], warnings: ["A warning."], recorded_as: "Recorded otherwise.", refused: "Refused here." },
      SheetItem: { item_id: "i-other", element_id: "e-other", kind: "picture", type: "Organisation", label: "Another", marking: "OFFICIAL-SENSITIVE", follows: true, source: "s-other", target: "t-other", problems: ["A problem."] },
      PromotionCheck: { name: "other", passed: false, words: "Other words." },
      Promotion: { id: "p-x", load_id: "load-x", trigger: "layer_merge", dataset_id: "ds-x", dataset_name: "Other records", case_id: "c-x", case_name: "Other case", board_id: "b-other", proposed_by: "acct-x", proposed_by_name: "Someone Else", proposed_at: "2025-01-01T00:00:00Z", status: "reverted", reviewed_by: "acct-y", reviewed_by_name: "Another Person", reviewed_at: "2025-01-02T00:00:00Z", reason: "Other reason", nodes: 7, links: 3, left_out: [{ item_id: "i-z", label: "Z", why: "W" }], revert_command: "other command", may_review: true, why_not: "Other why" },
    };
    const found: string[] = [];
    for (const [model, lists] of Object.entries(PROMOTION_CENSUS)) {
      if (model === "LeftOut") continue;
      const drawn: readonly string[] = lists.drawn;
      const checked: readonly string[] = lists.checked;
      const left: readonly string[] = lists.left;
      for (const field of [...drawn, ...checked, ...left]) {
        const value = (OTHER[model] as Record<string, unknown>)[field];
        const s = structuredClone(sheet) as { items: Record<string, unknown>[]; checks: Record<string, unknown>[] } & Record<string, unknown>;
        const l = structuredClone(list) as { promotions: Record<string, unknown>[] };
        if (model === "PromotionSheet") s[field] = value;
        if (model === "SheetItem") (s.items[0] as Record<string, unknown>)[field] = value;
        if (model === "PromotionCheck") (s.checks[0] as Record<string, unknown>)[field] = value;
        if (model === "Promotion") (l.promotions[0] as Record<string, unknown>)[field] = value;
        const onSheet = model !== "Promotion";
        const changed = onSheet ? await pageOf({ sheet_answer: { status: 200, body: s } }, sheetOf()) : await pageOf({ promotions_answer: { status: 200, body: l } }, boardOf());
        const real = onSheet ? realSheet : realList;
        const unread = /could not be read just now/.test(changed) && !/could not be read just now/.test(real);
        if (drawn.includes(field) && (changed === real || unread)) found.push(`${model}.${field} is drawn but changes no page that is still drawn`);
        if (checked.includes(field) && !unread) found.push(`${model}.${field} is checked but the page still draws from it`);
        if (left.includes(field) && changed !== real) found.push(`${model}.${field} is left out but changes the page`);
      }
    }
    expect(found).toEqual([]);
    for (const body of [{ ...sheet, items: "x" }, { ...sheet, policy: "anyone" }]) expect(await pageOf({ sheet_answer: { status: 200, body } }, sheetOf())).toMatch(/could not be read just now/);
    expect(await pageOf({ promotions_answer: { status: 200, body: { promotions: [{ status: "committed" }] } } }, boardOf())).toContain("The promotions from this board could not be read just now.");
  }, 30_000); // a long walk of posts, past the 5 s default under load (as GRAPH2's three on main, ffab1b56c)

  it("BD99: the sheet is native boxes and a button in the page's order, a disabled box no stop, with no script", async () => {
    const w = await world();
    const main = mainOf((await getAs(w, sheetOf())).text);
    const stops = [...main.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>|<input\b([^>]*)>/g)].flatMap((m) => {
      if (m[1] !== undefined) return [`${m[1]}: ${unescape(textOf(m[2] as string)).trim()}`];
      const a = m[3] as string;
      return attr(a, "type") === "hidden" || /\sdisabled\b/.test(a) ? [] : [`input: ${attr(a, "value") ?? ""}`];
    });
    expect(stops).toEqual(["input: i-tall", "button: Promote", "a: Cancel and go back to the board", "a: Back to Home"]);
    expect(main).toMatch(/<label\b[^>]*for="promote-i-tall"/);
    expect(strip(main)).not.toMatch(/<script\b|\son[a-z]+\s*=|\sstyle\s*=/i);
  });

  it("BD100: the fixture refuses as the routes do, in their order, and lists only what the reader is cleared for", async () => {
    const w = await world();
    const t = w.reader.token;
    const ask = async (token: string, method: string, path: string, body?: unknown) => {
      const res = await fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: res.status, body: JSON.parse((await res.text()) || "null") as { error?: string } };
    };
    const sheetPath = `${base}/boards/b-quay/promotion-sheet`;
    const postPath = `${base}/boards/b-quay/promotions`;
    expect((await ask(t, "POST", sheetPath)).status).toBe(405);
    const unrighted = await world({ rights: ["investigate"] });
    expect((await fetch(`${unrighted.conduit.url}${postPath}`, { method: "POST", headers: { Authorization: `Bearer ${unrighted.reader.token}`, "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json()))).toEqual(rightRefusal("promote_to_dataset"));
    const editor = await world({ editorCases: [CASE] });
    expect((await fetch(`${editor.conduit.url}${sheetPath}`, { headers: { Authorization: `Bearer ${editor.reader.token}` } })).status).toBe(403);
    expect((await ask(t, "POST", postPath, { item_ids: ["i-tall"], _csrf: "t" })).status).toBe(422);
    expect((await ask(t, "POST", postPath, { item_ids: Array.from({ length: 501 }, (_, i) => `i-${i}`) })).status).toBe(422);
    expect(await ask(t, "GET", `${base}/boards/b-shift/promotion-sheet`)).toEqual({ status: 403, body: NOT_CREATOR });
    expect((await ask(t, "POST", postPath, { item_ids: ["i-nowhere"] })).body).toEqual({ error: "item_not_found" });
    expect((await ask(t, "POST", postPath, { item_ids: ["i-van"] })).body.error).toBe("check_failed");
    expect(w.conduit.audits).toEqual([]);
    expect((await ask(t, "POST", postPath, { item_ids: ["i-tall"] })).status).toBe(201);
    expect(w.conduit.audits.map((a) => a.action)).toEqual(["promote_drawn_items"]);
    const listed = (await ask(t, "GET", postPath)).body as unknown as { promotions: { id: string }[] };
    expect(listed.promotions.map((p) => p.id)).toEqual(["p-old", "p-rejected", "p-1"]);
  });

  describe("BD101: each check is red against the real page or calls with one thing changed", () => {
    it("BD101: the sheet's check fails for a failing item ticked, a follower given a box; the call's for _csrf or a follower in the body", async () => {
      const w = await world();
      const real = (await getAs(w, sheetOf())).text;
      expect(sheetProblems(real)).toEqual([]);
      for (const planted of [
        real.replace(/(value="i-van")( disabled)/, "$1 checked$2"),
        real.replace(/<li>Link: Drives \(KNOWS, OFFICIAL\)<\/li>/, ""),
      ]) {
        expect(planted).not.toBe(real);
        expect(sheetProblems(planted)).not.toEqual([]);
      }
      await promote(w, ["i-tall"]);
      const call = w.conduit.calls.find((c) => c.method === "POST") as Call;
      expect(promoteCallProblems([call], ["i-tall"], w.reader.token)).toEqual([]);
      expect(promoteCallProblems([{ ...call, body: JSON.stringify({ item_ids: ["i-tall"], _csrf: w.csrf }) }], ["i-tall"], w.reader.token)).not.toEqual([]);
      expect(promoteCallProblems([{ ...call, body: JSON.stringify({ item_ids: ["i-tall", "i-boards"] }) }], ["i-tall"], w.reader.token)).not.toEqual([]);
    });

    it("BD101: the promotions' check fails for a name or a command drawn; the deployment's for its marking named", async () => {
      const w = await world();
      const real = (await getAs(w, boardOf())).text;
      expect(promotionsProblems(real)).toEqual([]);
      expect(promotionsProblems(real.replace("</main>", "<p>Pat Proposer</p></main>"))).not.toEqual([]);
      expect(promotionsProblems(real.replace("</main>", "<p>ospreyflow revert-load load-p-old</p></main>"))).not.toEqual([]);
      // FE3 review M2: a load's id alone, in the shapes a page would carry it, caught by "load-p" and by nothing else.
      expect(promotionsProblems(real.replace("</main>", "<p>load-p7</p></main>"))).toEqual(["the page shows load-p"]);
      expect(promotionsProblems(real.replace("</main>", '<p><a href="/promotions?load=load-p7">The load</a></p></main>'))).toEqual(["the page shows load-p"]);
      expect(deploymentProblems(real.replace("</main>", "<p>above this deployment's highest marking, SECRET.</p></main>"), "SECRET")).not.toEqual([]);
    });
  });
});
