/**
 * A board's drawn watches and *Looks like a loaded item*, decided by form, on the GOV.UK pages (slice GG4f1; ADR-143 decision 6 and
 * Amendment 2 decision 8; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `drawing-boards`; scenario BD56 onward, written first from GG4f1's
 * draft on the owner's standing (a), D274). Rules 2, 3, 5 and 6.
 *
 * The proof is the real service started for the GOV.UK tree against the boards fixture Conduit (`boardsConduit.ts`), which answers the
 * matches, the drawn watches and `/v1/me` as the routes do and refuses a decision in the route's order. The words are written here.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - an `inferred` suggestion said as fact, or the loaded item told by more than its name        -> BD56
 *  - `more` dropped (rule 2)                                                                       -> BD57
 *  - an empty list drawn                                                                           -> BD58
 *  - a decision sent before its page asks, with more than its three fields, or `same` as text      -> BD59, BD60
 *  - a decision offered to a reader who may not draw                                               -> BD61
 *  - another's decision, or a gone item, told other than as missing                                -> BD62
 *  - a marking refusal said in the Conduit's words, or a marking named                             -> BD63
 *  - a decision without this session's anti-forgery token                                          -> BD64
 *  - a watch's owner printed, "you" decided by anything but the watch's owner, a withheld watch told -> BD65
 *  - a read per item, or a part that fails drawn as empty                                          -> BD66
 *  - a body of the wrong shape read as empty, or a field in the wrong census list                 -> BD67
 *  - a fixture that grants what the real routes refuse                                             -> BD69
 * Each check is red against the real page or calls with one thing changed (BD70, rule 15). The keyboard and scripts-off cases are
 * `keyboard/boards.spec.ts` BK11 and `scripts-off/boards.spec.ts` BO5 (BD68).
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { MATCH_CENSUS } from "../../server/views/boardsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { LEVEL_REFUSAL, NOT_CREATOR, NOT_FOUND_BOARD, boardsConduit, rightRefusal } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Reader } from "./boardsConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const TAG = "Suggested, not yet decided";
const MORE = "More drawn items may match than are shown here.";
const NONE = "No drawn item on this board looks like an item already in the case's data.";
const DOES_NOTHING = "A suggestion does nothing by itself. Same keeps a link in this case; nothing is merged.";
const YOURS = "Yes: you are alerted when a load looks like it";

const PATH = "/cases/boards";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const boardOf = (boardId = "b-quay"): string => `${PATH}?case=${CASE}&board=${encodeURIComponent(boardId)}`;
const decideOf = (same: boolean, drawn: string, loaded: string, boardId = "b-quay"): string =>
  `${boardOf(boardId)}&decide=${same ? "same" : "different"}&drawn=${encodeURIComponent(drawn)}&loaded=${encodeURIComponent(loaded)}`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Gate log", source_document: null, asserted_by: author, item_id: item, board_id: board });
const ITEMS: Item[] = [
  { id: "d-halloran", type: "Person", properties: { family_name: "Halloran", passport_number: "P-000123" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-halloran", "b-quay", "R. Halloran") },
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
  { id: "n-rory", type: "Person", properties: { given_names: "Rory", family_name: "Halloran", passport_number: "P-000123" }, marking: "OFFICIAL-SENSITIVE" },
  { id: "n-tallis", type: "Person", properties: { family_name: "Tallis" }, marking: "OFFICIAL" },
  { id: "n-secret", type: "Person", properties: { family_name: "Talman" }, marking: "SECRET" },
  { id: "n-crewe", type: "Person", properties: { family_name: "Crewe" }, marking: "OFFICIAL" },
];
const MATCHES = [
  { drawn: "d-halloran", loaded: "n-rory", score: 1, why: "the same passport_number" },
  { drawn: "d-tall", loaded: "n-tallis", score: 0.8, why: "a name alike" },
  { drawn: "d-tall", loaded: "n-secret", score: 0.9, why: "a name alike" },
  { drawn: "d-crew", loaded: "n-crewe", score: 0.86, why: "a name alike" },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: ["d-crew"], drawn: ["d-halloran", "d-tall"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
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
  viewerCases?: string[];
  clearance?: Reader["clearance"];
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, viewerCases, clearance, ...rest } = options;
  const reader: Reader = { token, id: ALEX, unit: UNIT, rights: rights ?? ["investigate", "draw_on_boards"], cases: [CASE], viewerCases: viewerCases ?? [], clearance: clearance ?? "OFFICIAL-SENSITIVE" };
  const conduitOptions: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: BOARDS, items: ITEMS, links: [], matches: MATCHES, unwatched: ["d-tall"], ...rest };
  const conduit = await boardsConduit(conduitOptions);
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
  return { app, conduit, options: conduitOptions, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: World, path: string, fields: Record<string, string>) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(new URLSearchParams(fields).toString());
const lines = (calls: readonly Call[]): string[] => calls.map((c) => `${c.method} ${c.url}`);
const writes = (calls: readonly Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const base = `/v1/investigations/${CASE}`;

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
const formsOf = (html: string): { action: string; hidden: Record<string, string> }[] =>
  [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => ({
    action: attr(f[1] as string, "action") ?? "",
    hidden: Object.fromEntries([...(f[2] as string).matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).filter((a) => attr(a, "type") === "hidden").map((a) => [attr(a, "name") ?? "", attr(a, "value") ?? ""])),
  }));
const bannerOf = (html: string): string | undefined =>
  /<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<p class="govuk-notification-banner__heading">([\s\S]*?)<\/p>/.exec(mainOf(html))?.[1]?.trim().replace(/&#39;/g, "'");

/** The part *Looks like a loaded item*: its main HTML, from its heading to the next second-level heading. */
const matchPart = (html: string): string => /<h2>Suggested matches in the case&#39;s data<\/h2>([\s\S]*?)(?=<h2>|$)/.exec(mainOf(html))?.[1] ?? "";
/** Each suggestion said: its sentence and whether it carries the tag. */
const said = (html: string): { text: string; tagged: boolean }[] =>
  [...matchPart(html).matchAll(/<li class="board-match">([\s\S]*?)<\/li>/g)].map((m) => ({
    text: unescape(textOf((m[1] as string).replace(/<strong class="govuk-tag govuk-tag--grey">[\s\S]*?<\/strong>/, "").replace(/<a\b[\s\S]*?<\/a>/g, ""))).trim(),
    tagged: new RegExp(`<strong class="govuk-tag govuk-tag--grey">\\s*${TAG}\\s*</strong>`).test(m[1] as string),
  }));
/** The drawn items table's Watched column, by the item's label. */
const watched = (html: string): Record<string, string> => {
  const table = /<caption\b[^>]*>Drawn items on this board<\/caption>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  return Object.fromEntries(
    [...table.matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>([\s\S]*?)<p>[\s\S]*?<\/th>([\s\S]*?)<\/tr>/g)].map((r) => {
      const cells = [...(r[2] as string).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => unescape(textOf(c[1] as string)).trim());
      return [unescape(textOf(r[1] as string)).trim(), cells[3] ?? "(no cell)"];
    }),
  );
};

// ------------------------------------------------------------------------------------------------ the checks (BD70 plants on each)

function suggestionProblems(html: string, want: string[]): string[] {
  const found: string[] = [];
  const got = said(html);
  if (JSON.stringify(got.map((s) => s.text)) !== JSON.stringify(want)) found.push(`the suggestions said are ${JSON.stringify(got.map((s) => s.text))}`);
  if (got.some((s) => !s.tagged)) found.push("a suggestion without its tag (an inferred suggestion said as fact)");
  // The loaded item's id, sources, datasets and other properties: nowhere but a decision's own link query.
  const outsideLinks = mainOf(html).replace(/ href="[^"]*&amp;decide=[^"]*"/g, "");
  for (const word of ["n-rory", "n-tallis", "P-000123", "ds-ledger", "doc-ledger", "passport_number\"", "n-secret", "Talman"]) if (outsideLinks.includes(word)) found.push(`the page shows ${word}`);
  return found;
}

function decisionCallProblems(calls: readonly Call[], want: { drawn: string; loaded: string; same: boolean }, token: string): string[] {
  const line = `POST ${base}/boards/b-quay/matches`;
  if (JSON.stringify(lines(calls)) !== JSON.stringify([line])) return [`asked ${JSON.stringify(lines(calls))}, not just ${line}`];
  const call = calls[0] as Call;
  const found: string[] = [];
  if (call.body !== JSON.stringify(want)) found.push(`sent ${call.body}`);
  if (call.headers["authorization"] !== `Bearer ${token}`) found.push("not sent as the person");
  return found;
}

const notFoundProblems = (res: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  res.status === 404 && unknown.status === 404 && withoutNonce(res.text) === withoutNonce(unknown.text) ? [] : ["not the page of a path nothing serves"];

function errorSaid(html: string): string[] {
  const summary = /<div class="govuk-error-summary"[^>]*>\s*<div role="alert">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(mainOf(html))?.[1] ?? "";
  return [...summary.matchAll(/<a href="#[^"]+">([^<]+)<\/a>/g)].map((m) => unescape(m[1] as string));
}

// ------------------------------------------------------------------------------------------------ the cases

describe("a board's drawn watches and its matches on the GOV.UK tree (scenario BD, slice GG4f1)", () => {
  it("BD56: each suggestion is the React panel's sentence with its grey tag; the loaded item by its name alone; one hidden by its marking is not there", async () => {
    const w = await world();
    const res = await getAs(w, boardOf());
    expect(res.status).toBe(200);
    expect(suggestionProblems(res.text, ["R. Halloran may be the same as Rory Halloran, an item in the case's data (the same passport number, 100%)", "Tall man may be the same as Tallis, an item in the case's data (a name alike, 80%)"])).toEqual([]);
  });

  it("BD57: the route's more is said as the React sentence, and nothing promises the next ones", async () => {
    const w = await world({ matchesMore: true });
    const part = unescape(textOf(matchPart((await getAs(w, boardOf())).text)));
    expect(part).toContain(MORE);
    expect(part).not.toMatch(/next|after deciding|then more/i);
    expect(unescape(textOf(matchPart((await getAs(await world(), boardOf())).text)))).not.toContain(MORE);
  });

  it("BD58: no suggestion is a sentence and no list; the panel's sentence is said either way", async () => {
    const w = await world({ matches: [] });
    const part = matchPart((await getAs(w, boardOf())).text);
    expect(unescape(textOf(part))).toContain(NONE);
    expect(part).not.toMatch(/<ul|<li/);
    expect(unescape(textOf(part))).toContain(DOES_NOTHING);
    expect(unescape(textOf(matchPart((await getAs(await world(), boardOf())).text)))).toContain(DOES_NOTHING);
  });

  it("BD59: Same asks first, then one POST of exactly drawn, loaded and same: true, then 303, the banner once, the pair no longer suggested", async () => {
    const w = await world();
    const board = await getAs(w, boardOf());
    const same = linksOf(board.text).find((l) => l.text === "Same: R. Halloran is Rory Halloran");
    expect(same?.href).toBe(decideOf(true, "d-halloran", "n-rory"));
    w.conduit.calls.splice(0);
    const asked = await getAs(w, same?.href ?? "");
    expect(asked.status).toBe(200);
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, `GET ${base}/boards/b-quay/matches`, ...CASE_FRAME_READS]);
    expect(h1Of(asked.text)).toBe("R. Halloran is Rory Halloran?");
    expect(mainText(asked.text)).toContain("R. Halloran is Rory Halloran: this keeps a link in this case. Nothing is merged and neither item is changed. It cannot be undone here; withdrawing the drawn item takes it with it.");
    const form = formsOf(asked.text)[0];
    expect(form?.hidden).toEqual({ _csrf: w.csrf, action: "decide-match", drawn: "d-halloran", loaded: "n-rory", same: "true" });
    w.conduit.calls.splice(0);
    const res = await postAs(w, form?.action ?? "", form?.hidden ?? {});
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(boardOf());
    expect(decisionCallProblems(w.conduit.calls, { drawn: "d-halloran", loaded: "n-rory", same: true }, w.reader.token)).toEqual([]);
    expect(w.conduit.audits).toEqual([{ action: "decide_board_match", board_id: "b-quay", drawn: "d-halloran", loaded: "n-rory", same: true }]);
    const after = await getAs(w, boardOf());
    expect(bannerOf(after.text)).toBe("Kept: R. Halloran is Rory Halloran. Nothing is merged.");
    expect(said(after.text).map((s) => s.text)).not.toContain("R. Halloran may be the same as Rory Halloran, an item in the case's data (the same passport number, 100%)");
    expect(bannerOf((await getAs(w, boardOf())).text)).toBeUndefined();
  });

  // FE3 (the Undo review's S1): a match decided is the last thing done on the board, so the Arrange before it is no longer Undo's.
  it("BD59a: a match decided after an Arrange leaves nothing to undo", async () => {
    const w = await world();
    expect((await postAs(w, boardOf(), { _csrf: w.csrf, action: "arrange", layout: "tidy", top: "0" })).status).toBe(303);
    expect((await getAs(w, boardOf())).text).toContain('id="board-undo"');
    const asked = await getAs(w, decideOf(true, "d-halloran", "n-rory"));
    const form = formsOf(asked.text)[0];
    expect((await postAs(w, form?.action ?? "", form?.hidden ?? {})).status).toBe(303);
    expect((await getAs(w, boardOf())).text).not.toContain('id="board-undo"');
  });

  it("BD60: Not the same sends same: false as a JSON boolean, and the banner says they are kept apart", async () => {
    const w = await world();
    const asked = await getAs(w, decideOf(false, "d-tall", "n-tallis"));
    expect(h1Of(asked.text)).toBe("Tall man and Tallis are not the same?");
    const form = formsOf(asked.text)[0];
    w.conduit.calls.splice(0);
    await postAs(w, form?.action ?? "", form?.hidden ?? {});
    expect(decisionCallProblems(w.conduit.calls, { drawn: "d-tall", loaded: "n-tallis", same: false }, w.reader.token)).toEqual([]);
    expect(bannerOf((await getAs(w, boardOf())).text)).toBe("Kept apart: Tall man and Tallis are not the same.");
  });

  it("BD61: a reader of a shared board that is not theirs sees the suggestions and no decision, form or decision page", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    const shift = await getAs(w, boardOf("b-shift"));
    expect(said(shift.text).map((s) => s.text)).toEqual(["Night crew may be the same as Crewe, an item in the case's data (a name alike, 86%)"]);
    expect(linksOf(shift.text).filter((l) => l.href.includes("&decide="))).toEqual([]);
    expect(formsOf(shift.text)).toEqual([]);
    expect(notFoundProblems(await getAs(w, decideOf(true, "d-crew", "n-crewe", "b-shift")), unknown)).toEqual([]);
    // And the creator without the right to draw.
    const unrighted = await world({ rights: ["investigate"] });
    expect(linksOf((await getAs(unrighted, boardOf())).text).filter((l) => l.href.includes("&decide="))).toEqual([]);
  });

  it("BD62: another's decision, a gone drawn item, a loaded item the reader may not see, and a pair not suggested are the board's 404 page", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const [path, fields] of [
      [boardOf("b-shift"), { drawn: "d-crew", loaded: "n-crewe", same: "true" }],
      [boardOf(), { drawn: "d-gone", loaded: "n-rory", same: "true" }],
      [boardOf(), { drawn: "d-tall", loaded: "n-secret", same: "true" }],
    ] as [string, Record<string, string>][]) {
      w.conduit.calls.splice(0);
      expect(notFoundProblems(await postAs(w, path, { _csrf: w.csrf, action: "decide-match", ...fields }), unknown), JSON.stringify(fields)).toEqual([]);
      expect(writes(w.conduit.calls)).toHaveLength(1);
    }
    for (const path of [decideOf(true, "d-tall", "n-secret"), decideOf(true, "d-tall", "n-rory"), `${decideOf(true, "d-tall", "n-tallis")}&decide=same`, `${boardOf()}&decide=maybe&drawn=d-tall&loaded=n-tallis`, `${boardOf()}&decide=same&drawn=d-tall`]) {
      expect(notFoundProblems(await getAs(w, path), unknown), path).toEqual([]);
    }
    for (const same of ["yes", "", "TRUE"]) expect(notFoundProblems(await postAs(w, boardOf(), { _csrf: w.csrf, action: "decide-match", drawn: "d-tall", loaded: "n-tallis", same }), unknown), same).toEqual([]);
    expect(w.conduit.audits).toEqual([]);
  });

  it("BD63: a marking the route refuses is said on the decision page in the page's words, naming no marking, and nothing is written", async () => {
    // Rory Halloran is OFFICIAL-SENSITIVE and R. Halloran OFFICIAL: the link is marked OFFICIAL-SENSITIVE, the stricter of the two.
    for (const [options, sentence] of [
      [{ caseCeiling: "OFFICIAL" }, "These two together are marked higher than this case may hold"],
      [{ deploymentTop: "OFFICIAL" }, "These two together are marked above the highest marking this deployment holds"],
      // The stricter of two markings the reader may see is within their clearance, so the route's own check of it is reached only by a
      // refusal the fixture is told to give: its sentence is still the page's.
      [{ write_answer: { status: 409, body: { error: "above_your_clearance", detail: "OFFICIAL-SENSITIVE is above your own clearance, OFFICIAL" } } }, "These two together are marked higher than you may mark a link"],
    ] as [WorldOptions, string][]) {
      const w = await world(options);
      await getAs(w, decideOf(true, "d-halloran", "n-rory"));
      const res = await postAs(w, boardOf(), { _csrf: w.csrf, action: "decide-match", drawn: "d-halloran", loaded: "n-rory", same: "true" });
      expect(errorSaid(res.text), sentence).toEqual([sentence]);
      expect(h1Of(res.text)).toBe("R. Halloran is Rory Halloran?");
      expect(mainText(res.text)).not.toMatch(/is above|ceiling, OFFICIAL|highest marking, OFFICIAL|clearance, OFFICIAL/);
      expect(w.conduit.audits).toEqual([]);
    }
  });

  it("BD64: a decision without this session's anti-forgery token is refused before anything is asked", async () => {
    const w = await world();
    const other = await world();
    for (const token of [undefined, other.csrf, ""]) {
      const fields = { action: "decide-match", drawn: "d-tall", loaded: "n-tallis", same: "true" };
      const res = await postAs(w, boardOf(), token === undefined ? fields : { _csrf: token, ...fields });
      expect(res.status).toBe(403);
    }
    expect(lines(w.conduit.calls)).toEqual([]);
  });

  it("BD65: Watched says yes to the watch's owner by the reader's own id, Yes to any other reader, nothing for none, and no owner or id", async () => {
    const w = await world();
    const res = await getAs(w, boardOf());
    // R. Halloran is Alex's, watched; Tall man's watch has ended; Night crew is Blake's, a reference here: "Yes" to Alex, its board's creator.
    expect(watched(res.text)).toEqual({ "R. Halloran": YOURS, "Tall man": "", "Night crew": "Yes" });
    expect(mainOf(res.text)).not.toMatch(/acct-|ds-ledger|w-i-/);
    // "You" is the watch's owner against /v1/me's id, never the board's creator: a /v1/me naming another id says "Yes" alone.
    const other = await world({ me_answer: { status: 200, body: { id: "acct-someone", clearance: "OFFICIAL", org_unit: UNIT, roles: [], receivable_handling_codes: [] } } });
    expect(watched((await getAs(other, boardOf())).text)).toEqual({ "R. Halloran": "Yes", "Tall man": "", "Night crew": "Yes" });
    // A watch the route withholds (its item hidden from the reader) is in no cell and no count.
    const hidden = await world({ clearance: "OFFICIAL", items: ITEMS.map((i) => (i.id === "d-crew" ? { ...i, marking: "OFFICIAL-SENSITIVE" } : i)) });
    const page = await getAs(hidden, boardOf());
    expect(watched(page.text)).toEqual({ "R. Halloran": YOURS, "Tall man": "" });
    expect(mainText(page.text)).not.toMatch(/\b2 watch|\b1 watch|watches/i);
  });

  it("BD66: one render asks the board, its matches, the drawn watches and /v1/me once each; a part that fails says so and the rest is drawn", async () => {
    const w = await world();
    await getAs(w, boardOf());
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, `GET ${base}/boards/b-quay/matches`, `GET ${base}/drawn-watches`, "GET /v1/me", `GET ${base}/boards/b-quay/pictures`, `GET ${base}/boards/b-quay/promotions`, ...CASE_FRAME_READS]);
    for (const options of [{ matches_answer: { status: 500, body: {} } }, { matches_no_answer: true }, { matches_answer: { status: 200, body: { suggestions: "x", more: false } } }] as WorldOptions[]) {
      const f = await world(options);
      const res = await getAs(f, boardOf());
      expect(res.status, JSON.stringify(options)).toBe(200);
      expect(unescape(textOf(matchPart(res.text)))).toContain("The suggestions could not be read just now.");
      expect(said(res.text)).toEqual([]);
      expect(mainText(res.text)).toContain("R. Halloran");
    }
    for (const options of [{ watches_answer: { status: 500, body: {} } }, { me_no_answer: true }, { me_answer: { status: 200, body: { id: 7 } } }] as WorldOptions[]) {
      const f = await world(options);
      const res = await getAs(f, boardOf());
      expect(res.status, JSON.stringify(options)).toBe(200);
      expect(mainText(res.text)).toContain("Whether items are watched could not be read just now.");
      expect(Object.values(watched(res.text))).toEqual(["", "", ""]);
    }
    for (const options of [{ matches_answer: { status: 401, body: {} } }, { me_answer: { status: 401, body: {} } }] as WorldOptions[]) {
      const res = await getAs(await world(options), boardOf());
      expect(res.status).toBe(401);
      expect(mainText(res.text)).toMatch(/Sign in again/);
    }
  });

  it("BD67: a body of the wrong shape is that part's could-not-be-read sentence; each field of the matches' census is where it belongs", async () => {
    const w = await world();
    const ask = async (path: string): Promise<unknown> => (await fetch(`${w.conduit.url}${path}`, { headers: { Authorization: `Bearer ${w.reader.token}` } })).json();
    const matches = (await ask(`${base}/boards/b-quay/matches`)) as { suggestions: Record<string, unknown>[]; more: boolean };
    const watches = (await ask(`${base}/drawn-watches`)) as Record<string, unknown>[];
    const me = (await ask("/v1/me")) as Record<string, unknown>;
    const page = async (m: unknown, ws: unknown, who: unknown): Promise<string> => {
      const f = await world({ matches_answer: { status: 200, body: m }, watches_answer: { status: 200, body: ws }, me_answer: { status: 200, body: who } });
      // Each page is a session of its own: its forms' anti-forgery token is set aside, and nothing else.
      return mainOf((await getAs(f, boardOf())).text).replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
    };
    const real = await page(matches, watches, me);
    const OTHER: Record<string, Record<string, unknown>> = {
      MatchSuggestions: { suggestions: [], more: true },
      MatchSuggestion: { drawn: "d-tall", loaded: { ...(matches.suggestions[1]?.["loaded"] as object) }, score: 0.5, why: "a guess", state: "confirmed" },
      DrawnWatch: { id: "w-other", item_id: "i-other", element_id: "d-tall", case_id: "c-other", dataset_id: "ds-other", owner: BLAKE, created_at: "2025-01-01T00:00:00Z", ended_at: "2025-01-02T00:00:00Z", kind: "watch" },
      MeResponse: { id: BLAKE, clearance: "SECRET", org_unit: "other-unit", roles: ["admin"], receivable_handling_codes: ["H9"] },
    };
    const found: string[] = [];
    for (const [model, lists] of Object.entries(MATCH_CENSUS)) {
      const drawn: readonly string[] = lists.drawn;
      const checked: readonly string[] = lists.checked;
      const left: readonly string[] = lists.left;
      for (const field of [...drawn, ...checked, ...left]) {
        const value = (OTHER[model] as Record<string, unknown>)[field];
        const m = structuredClone(matches);
        const ws = structuredClone(watches);
        const who = structuredClone(me);
        if (model === "MatchSuggestions") (m as Record<string, unknown>)[field] = value;
        if (model === "MatchSuggestion") (m.suggestions[0] as Record<string, unknown>)[field] = value;
        if (model === "DrawnWatch") (ws[0] as Record<string, unknown>)[field] = value;
        if (model === "MeResponse") who[field] = value;
        const changed = await page(m, ws, who);
        const unread = /could not be read just now/.test(changed) && !/could not be read just now/.test(real);
        if (drawn.includes(field) && (changed === real || unread)) found.push(`${model}.${field} is drawn but changes no page that is still drawn`);
        if (checked.includes(field) && !unread) found.push(`${model}.${field} is checked but the page still draws from it`);
        if (left.includes(field) && changed !== real) found.push(`${model}.${field} is left out but changes the page`);
      }
    }
    expect(found).toEqual([]);
    // A suggestion of a drawn item the board does not show, and one field missing of each model.
    expect(await page({ ...matches, suggestions: [{ ...matches.suggestions[0], drawn: "d-elsewhere" }] }, watches, me)).toContain("The suggestions could not be read just now.");
    for (const [m, ws, who] of [
      [{ more: false }, watches, me],
      [{ ...matches, suggestions: [{ ...matches.suggestions[0], why: undefined }] }, watches, me],
      [matches, [{ ...watches[0], owner: undefined }], me],
      [matches, watches, { ...me, id: undefined }],
    ] as [unknown, unknown, unknown][]) {
      expect(await page(m, ws, who)).toMatch(/could not be read just now/);
    }
  });

  it("BD68: the decisions and their page are native links, a form and a button in the page's order, with no script", async () => {
    const w = await world();
    const board = await getAs(w, boardOf());
    const decisions = linksOf(board.text).filter((l) => l.href.includes("&decide=")).map((l) => l.text);
    expect(decisions).toEqual(["Same: R. Halloran is Rory Halloran", "Not the same: R. Halloran and Rory Halloran", "Same: Tall man is Tallis", "Not the same: Tall man and Tallis"]);
    const asked = await getAs(w, decideOf(true, "d-tall", "n-tallis"));
    const main = mainOf(asked.text);
    expect([...main.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => `${m[1] as string}: ${unescape(textOf(m[2] as string)).trim()}`)).toEqual(["button: Yes, they are the same", "a: Cancel and go back to the board", "a: Back to Home"]);
    expect(main).toMatch(/<form method="post" action="[^"]+">/);
    for (const page of [board.text, asked.text]) {
      for (const s2 of strip(page).matchAll(/<script\b([^>]*)>/g)) expect(attr(s2[1] as string, "type")).toBe("application/json");
      expect(strip(page)).not.toMatch(/\son[a-z]+\s*=|\sstyle\s*=|tabindex="[1-9]/i);
    }
  });

  it("BD69: the fixture refuses as the routes do, in their order, cuts at twenty with more, and leaves out a decided pair", async () => {
    const w = await world();
    const ask = async (token: string | undefined, method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${w.conduit.url}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: res.status, body: JSON.parse((await res.text()) || "null") };
    };
    const matches = `${base}/boards/b-quay/matches`;
    const t = w.reader.token;
    const good = { drawn: "d-tall", loaded: "n-tallis", same: true };
    expect((await ask(undefined, "GET", matches)).status).toBe(401);
    expect((await ask(t, "PUT", matches)).status).toBe(405);
    const unrighted = await world({ rights: [] });
    expect(await ask(unrighted.reader.token, "GET", matches.replace(w.conduit.url, ""))).toEqual({ status: 401, body: { detail: "token is missing required claim: subject ('sub')" } });
    expect((await fetch(`${unrighted.conduit.url}${matches}`, { headers: { Authorization: `Bearer ${unrighted.reader.token}` } })).status).toBe(403);
    expect(await (await fetch(`${unrighted.conduit.url}${matches}`, { method: "POST", headers: { Authorization: `Bearer ${unrighted.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ _csrf: "t" }) })).json()).toEqual(rightRefusal("draw_on_boards"));
    const viewer = await world({ viewerCases: [CASE] });
    expect((await fetch(`${viewer.conduit.url}${matches}`, { headers: { Authorization: `Bearer ${viewer.reader.token}` } })).status).toBe(200);
    expect(await (await fetch(`${viewer.conduit.url}${matches}`, { method: "POST", headers: { Authorization: `Bearer ${viewer.reader.token}`, "Content-Type": "application/json" }, body: JSON.stringify(good) })).json()).toEqual(LEVEL_REFUSAL);
    expect((await ask(t, "POST", `${base}/boards/b-none/matches`, { ...good, _csrf: "t" })).status).toBe(422);
    expect(await ask(t, "POST", `${base}/boards/b-none/matches`, good)).toEqual({ status: 404, body: NOT_FOUND_BOARD });
    expect(await ask(t, "POST", `${base}/boards/b-shift/matches`, { ...good, drawn: "d-none" })).toEqual({ status: 403, body: NOT_CREATOR });
    expect(await ask(t, "POST", matches, { ...good, drawn: "d-crew" })).toEqual({ status: 404, body: { error: "item_not_found" } });
    expect(await ask(t, "POST", matches, { ...good, loaded: "n-secret" })).toEqual({ status: 404, body: { error: "item_not_found" } });
    expect(await ask(t, "POST", matches, { ...good, loaded: "d-halloran" })).toEqual({ status: 404, body: { error: "item_not_found" } });
    expect((await ask(t, "POST", matches, { ...good, same: "maybe" })).status).toBe(422);
    expect(w.conduit.audits).toEqual([]);
    expect((await ask(t, "POST", matches, { ...good, same: "false" })).status).toBe(201);
    expect(w.conduit.audits.map((a) => a.same)).toEqual([false]);
    const after = (await ask(t, "GET", matches)).body as { suggestions: { drawn: string; loaded: { id: string } }[] };
    expect(after.suggestions.map((s) => `${s.drawn}:${s.loaded.id}`)).toEqual(["d-halloran:n-rory"]);
    const many = await world({ matches: Array.from({ length: 21 }, (_, i) => ({ drawn: "d-tall", loaded: "n-tallis", score: 0.8, why: `alike ${i}` })) });
    const cut = (await (await fetch(`${many.conduit.url}${matches}`, { headers: { Authorization: `Bearer ${many.reader.token}` } })).json()) as { suggestions: unknown[]; more: boolean };
    expect([cut.suggestions.length, cut.more]).toEqual([20, true]);
  });

  describe("BD70: each check is red against the real page or calls with one thing changed", () => {
    it("BD70: the suggestions' check fails for the tag left out, the loaded node's id printed, a suggestion dropped", async () => {
      const w = await world();
      const real = (await getAs(w, boardOf())).text;
      const want = ["R. Halloran may be the same as Rory Halloran, an item in the case's data (the same passport number, 100%)", "Tall man may be the same as Tallis, an item in the case's data (a name alike, 80%)"];
      expect(suggestionProblems(real, want)).toEqual([]);
      for (const planted of [
        real.replace(new RegExp(`<strong class="govuk-tag govuk-tag--grey">\\s*${TAG}\\s*</strong>`), ""),
        real.replace("</main>", "<p>n-rory</p></main>"),
        real.replace(/<li class="board-match">[\s\S]*?<\/li>/, ""),
      ]) {
        expect(planted).not.toBe(real);
        expect(suggestionProblems(planted, want)).not.toEqual([]);
      }
    });

    it("BD70: the decision's check fails for _csrf in the body, same as text, a second call", async () => {
      const w = await world();
      await getAs(w, decideOf(true, "d-tall", "n-tallis"));
      w.conduit.calls.splice(0);
      await postAs(w, boardOf(), { _csrf: w.csrf, action: "decide-match", drawn: "d-tall", loaded: "n-tallis", same: "true" });
      const real = w.conduit.calls.slice();
      const want = { drawn: "d-tall", loaded: "n-tallis", same: true };
      expect(decisionCallProblems(real, want, w.reader.token)).toEqual([]);
      const call = real[0] as Call;
      expect(decisionCallProblems([{ ...call, body: JSON.stringify({ ...want, _csrf: w.csrf }) }], want, w.reader.token)).not.toEqual([]);
      expect(decisionCallProblems([{ ...call, body: JSON.stringify({ ...want, same: "true" }) }], want, w.reader.token)).not.toEqual([]);
      expect(decisionCallProblems([call, call], want, w.reader.token)).not.toEqual([]);
    });

    it("BD70: the watched check fails for the owner printed, and you decided by the board's creator", async () => {
      const w = await world();
      const real = (await getAs(w, boardOf())).text;
      expect(watched(real)["Night crew"]).toBe("Yes");
      const planted = real.replace(/(<th scope="row"[^>]*>Night crew<p>[\s\S]*?<\/th>(?:\s*<td\b[^>]*>[\s\S]*?<\/td>){3}\s*)<td\b([^>]*)>Yes<\/td>/, `$1<td$2>${YOURS}</td>`);
      expect(planted).not.toBe(real);
      expect(watched(planted)["Night crew"]).not.toBe("Yes");
      expect(real.replace("</main>", `<p>${BLAKE}</p></main>`)).toMatch(/acct-/);
    });
  });
});
