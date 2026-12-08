/**
 * Drawing on a board on the GOV.UK pages, as scripts-off forms (slice GG4d; ADR-143 C7 and decisions 4 and 5; ADR-152 decisions 1, 4, 5, 6
 * and 12; FUNCTIONS row `drawing-boards`; scenario BD32 onward of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first from GG4d's draft on
 * every proposal (a): add an item, draw a link, change and withdraw an item). `tests/glass_trees/test_govuk_boards_scenario.py` holds the
 * scenario and this file in step.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses drawing as the real
 * routes do, in their order (`boardsConduit.ts`: the rights, the case's gate, the body with `extra="forbid"`, the board and its creator for
 * the board routes, the grade's scheme, the route's own checks; the item and its author for the item routes), records every call with its
 * body, and records one audit row for each write it carries out. The words asserted are written here, not read from the page's module, so
 * a changed word is a failure.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - drawing offered to a reader who may not draw, or a change offered for an item that is not theirs        -> BD32
 *  - a type's form drawn from another list than the board's own (markings from the ceiling, another scheme) -> BD33
 *  - a drawing form that reads the board's ceiling and cuts the markings it offers by it                      -> BD33
 *  - an add that sends more or other than `DrawnItemInput`'s fields, renders on the post, or says nothing   -> BD34
 *  - items drawn by form put on one place                                                                    -> BD35
 *  - a form sent that the route would refuse for a field the page can check                                 -> BD36
 *  - a refusal said in the Conduit's words, or the deployment's highest marking named                        -> BD37
 *  - a refusal only a change can meet said as the fallback sentence, or at another field                      -> BD37
 *  - a refused withdrawal drawn as another page, with no summary, a link to nothing or the Conduit's words    -> BD40
 *  - a link whose ends are not the board's items, or a link to itself sent                                   -> BD38
 *  - a change that sends what did not change, or offers a lower marking                                       -> BD39
 *  - a withdrawal not asked first, or whose banner drops what went with it (rule 2) or names what is hidden   -> BD40
 *  - another's board or item told other than as missing; a 403 for the right said in the Conduit's words     -> BD41
 *  - a drawing write without this session's anti-forgery token                                               -> BD42
 *  - a failed drawing write said as done                                                                     -> BD43
 *  - a drawing write asked twice, or read back                                                               -> BD44
 *  - a drawing control out of the page's order, unlabelled, or needing a script                              -> BD45
 *  - a fixture that grants what the real routes refuse, or refuses in another order                          -> BD46
 * Every planted fault is the real page or the real calls with one thing changed, run through the same function that finds nothing in
 * the real one (BD47, rule 15).
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { boardView } from "../../server/views/boardsWords.js";
import { LEVEL_REFUSAL, NOT_CREATOR, NOT_FOUND_BOARD, NOT_FOUND_CASE, boardsConduit, openedOf, rightRefusal } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Link, Reader } from "./boardsConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

// ------------------------------------------------------------------------------------------------ the words

const DRAW = "Draw on this board";
const ADD = "Add an item";
const LINK = "Draw a link";
const GOES = "Links and pictures drawn to it are withdrawn with it. Nothing is deleted.";
const OTHER_REFUSAL = "The board could not take that. Nothing was changed.";
const NOT_IN_MODEL = "That type is not in this case's model";
const ABOVE_YOU = "You cannot mark it higher than your own clearance";
const ABOVE_DEPLOYMENT = "above the highest marking this deployment holds";
const CANNOT_DRAW = "You cannot draw on this board";
const NEEDS_NOTE = "Give a source note: where this comes from.";
const PROMOTED = "This item has been promoted into a dataset: it is changed only by reverting its promotion";
const MERGED = "This drawing has been merged into a dataset: it is kept read-only";
const LINK_KEPT = "A drawn link's marking is not changed: withdraw it and draw it again";
const NO_DOCUMENT = "That document is not one this case holds";
/** Words only the route's own `detail` for those refusals holds (`services/api/boards.py`): none may reach a page. */
const ROUTES_WORDS = ["a drawn item needs a source note", "this item has been promoted", "this drawing has been merged", "kept read-only for its audit", "again at the marking it needs", "that document is not one"];

// ------------------------------------------------------------------------------------------------ the world

const PATH = "/cases/boards";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const listOf = (): string => `${PATH}?case=${CASE}`;
const boardOf = (boardId = "b-quay"): string => `${listOf()}&board=${encodeURIComponent(boardId)}`;
const addOf = (boardId = "b-quay"): string => `${boardOf(boardId)}&add=item`;
const addTypeOf = (type: string, boardId = "b-quay"): string => `${addOf(boardId)}&type=${encodeURIComponent(type)}`;
const linkOf = (boardId = "b-quay"): string => `${boardOf(boardId)}&add=link`;
const changeOf = (item: string, boardId = "b-quay"): string => `${boardOf(boardId)}&change=${encodeURIComponent(item)}`;
const withdrawOf = (item: string, boardId = "b-quay"): string => `${boardOf(boardId)}&withdraw=${encodeURIComponent(item)}`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Seen from the wall", source_document: null, asserted_by: author, item_id: item, board_id: board });

const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "n-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
  { id: "d-hidden", type: "Person", properties: { family_name: "Hidden" }, marking: "SECRET", drawn: drawnBy(ALEX, "i-hidden", "b-quay", "Hidden man") },
  { id: "d-other", type: "Person", properties: { family_name: "Other" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-other", "b-other", "Other man") },
  { id: "d-sensitive", type: "Person", properties: { family_name: "Lark" }, marking: "OFFICIAL-SENSITIVE", drawn: drawnBy(ALEX, "i-sensitive", "b-quay", "Lark") },
];
const LINKS: Link[] = [
  { id: "l-boards", type: "OWNS", source: "d-tall", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-boards", "b-quay", "Boards at night") },
  { id: "l-hidden", type: "KNOWS", source: "d-tall", target: "d-hidden", marking: "SECRET", drawn: drawnBy(ALEX, "i-l-hidden", "b-quay", "Meets") },
  { id: "l-elsewhere", type: "KNOWS", source: "d-tall", target: "d-other", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-l-other", "b-other", "Knows") },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: ["n-vessel", "d-crew", "d-hidden"], drawn: ["d-tall", "d-sensitive"] },
  { id: "b-other", case_id: CASE, name: "Other sketch", created_by: ALEX, created_at: "2026-11-11T09:30:00Z", shared: false, references: [], drawn: ["d-other"] },
  { id: "b-lone", case_id: CASE, name: "Lone sketch", created_by: ALEX, created_at: "2026-11-12T09:30:00Z", shared: false, references: [], drawn: [] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
  { id: "b-blake", case_id: CASE, name: "Blake's private board", created_by: BLAKE, created_at: "2026-10-22T08:00:00Z", shared: false, references: [], drawn: [] },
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
  as?: string;
}

const BOTH = ["investigate", "submit_data"];

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, viewerCases, as, ...rest } = options;
  const reader: Reader = { token, id: as ?? ALEX, unit: UNIT, rights: rights ?? BOTH, cases: [CASE], viewerCases: viewerCases ?? [], clearance: "OFFICIAL-SENSITIVE" };
  const conduitOptions: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: BOARDS, items: ITEMS, links: LINKS, ...rest };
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

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (tag: string, name: string): string | undefined => {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return found === undefined ? undefined : unescape(found);
};
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const h1Of = (html: string): string => unescape(textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(mainOf(html))?.[1] ?? ""));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const linksOf = (html: string): { href: string; text: string }[] =>
  [...mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ href: attr(m[1] as string, "href") ?? "", text: unescape(textOf(m[2] as string)) }));
const hrefOf = (html: string, text: string): string | undefined => linksOf(html).find((l) => l.text === text)?.href;

interface Form {
  method: string;
  action: string;
  hidden: Record<string, string>;
  inner: string;
}
function formsOf(html: string): Form[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((found) => {
    const inner = found[2] as string;
    const hidden = Object.fromEntries(
      [...inner.matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).filter((a) => attr(a, "type") === "hidden").map((a) => [attr(a, "name") ?? "", attr(a, "value") ?? ""]),
    );
    return { method: attr(found[1] as string, "method") ?? "", action: attr(found[1] as string, "action") ?? "", hidden, inner };
  });
}
const formFor = (html: string, action: string): Form | undefined => formsOf(html).find((f) => f.hidden["action"] === action);

/** The radios of a name, by value, with which is chosen. */
const radios = (form: Form | undefined, name: string): { value: string; checked: boolean }[] =>
  [...(form?.inner ?? "").matchAll(/<input\b([^>]*)>/g)]
    .map((m) => m[1] as string)
    .filter((a) => attr(a, "type") === "radio" && attr(a, "name") === name)
    .map((a) => ({ value: attr(a, "value") ?? "", checked: /\schecked\b/.test(a) }));
/** A choice's options, by value and words, with which is chosen: a select's options, or, for a short choice drawn as radios (0.7.5,
 * REQ-006), its radios with their labels' words (no "Choose": a radio group has no placeholder). */
const optionsOf = (form: Form | undefined, name: string): { value: string; text: string; selected: boolean }[] => {
  const inner = form?.inner ?? "";
  const select = new RegExp(`<select\\b[^>]*\\sname="${name.replace(".", "\\.")}"[^>]*>([\\s\\S]*?)</select>`).exec(inner)?.[1];
  if (select !== undefined) return [...select.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map((m) => ({ value: attr(m[1] as string, "value") ?? "", text: unescape(textOf(m[2] as string)), selected: /\sselected\b/.test(m[1] as string) }));
  return [...inner.matchAll(/<input\b([^>]*)>/g)]
    .map((m) => m[1] as string)
    .filter((a) => attr(a, "type") === "radio" && attr(a, "name") === name)
    .map((a) => {
      const label = new RegExp(`<label\\b[^>]*\\sfor="${attr(a, "id") ?? ""}"[^>]*>([\\s\\S]*?)</label>`).exec(inner)?.[1] ?? "";
      return { value: attr(a, "value") ?? "", text: unescape(textOf(label)).trim(), selected: /\schecked\b/.test(a) };
    });
};
/** Each choice drawn as radios: its legend's words, by the radios' name. */
function legends(form: Form | undefined): Record<string, string> {
  const dom = new JSDOM(`<form>${form?.inner ?? ""}</form>`);
  try {
    const out: Record<string, string> = {};
    for (const radio of Array.from(dom.window.document.querySelectorAll<HTMLInputElement>("input[type=radio]"))) {
      if (out[radio.name] !== undefined) continue;
      out[radio.name] = (radio.closest("fieldset")?.querySelector(":scope > legend")?.textContent ?? "").trim();
    }
    return out;
  } finally {
    dom.window.close();
  }
}
const valueOf = (form: Form | undefined, name: string): string | undefined => {
  const input = [...(form?.inner ?? "").matchAll(/<input\b([^>]*)>/g)].map((m) => m[1] as string).find((a) => attr(a, "name") === name && attr(a, "type") !== "radio");
  if (input !== undefined) return attr(input, "value") ?? "";
  const area = new RegExp(`<textarea\\b[^>]*\\sname="${name}"[^>]*>([\\s\\S]*?)</textarea>`).exec(form?.inner ?? "")?.[1];
  return area === undefined ? undefined : unescape(area);
};
/** Each labelled field of a form: its label's words, by the field's name. */
function labelled(form: Form | undefined): Record<string, string> {
  const inner = form?.inner ?? "";
  const out: Record<string, string> = {};
  for (const m of inner.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attrs = m[2] as string;
    if (attr(attrs, "type") === "hidden" || attr(attrs, "type") === "radio") continue;
    const id = attr(attrs, "id");
    const label = id === undefined ? undefined : new RegExp(`<label\\b[^>]*\\sfor="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(inner)?.[1];
    out[attr(attrs, "name") ?? ""] = label === undefined ? "" : unescape(textOf(label)).trim();
  }
  return out;
}

/** A part of the page with the `hidden` attribute (FE3's drop form, which only a script shows): never a stop, as in a browser. */
const HIDDEN_PART = /<(section|div|p)\b[^>]*\shidden\b[^>]*>[\s\S]*?<\/\1>/g;

/** Every stop of the page, in its order: a link, a button, a field that is not hidden. */
function stops(html: string): string[] {
  const found: string[] = [];
  for (const m of strip(html).replace(HIDDEN_PART, "").matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && attr(attrs, "type") === "hidden") continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    found.push(tag === "a" || tag === "button" ? `${tag}: ${unescape(textOf(m[3] ?? "")).trim()}` : `${tag}: ${attr(attrs, "name") ?? ""}${attr(attrs, "type") === "radio" ? `=${attr(attrs, "value") ?? ""}` : ""}`);
  }
  return found;
}

/** The banner the board's next view says, or `undefined`. */
const bannerOf = (html: string): string | undefined =>
  /<div class="govuk-notification-banner govuk-notification-banner--success" role="alert"[\s\S]*?<p class="govuk-notification-banner__heading">([\s\S]*?)<\/p>/.exec(mainOf(html))?.[1]?.trim().replace(/&#39;/g, "'");

/** The labels the reader's own items' summary list holds, in order. */
const ownListed = (html: string): string[] =>
  [...(/<dl class="board-mine">([\s\S]*?)<\/dl>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<dt>([\s\S]*?)<\/dt>/g)].map((m) => unescape(textOf(m[1] as string)).trim());

// ------------------------------------------------------------------------------------------------ the checks (BD47 plants on each)

/** Drawing offered as BD32 says: the section, its two links, and a Change and a Withdraw for each of `mine` and no other. */
function offeredProblems(html: string, mine: { label: string; item: string }[], link: boolean): string[] {
  const found: string[] = [];
  const text = mainText(html);
  if (!text.includes(DRAW)) found.push("no drawing section");
  if (hrefOf(html, ADD) !== addOf()) found.push(`Add an item goes to ${String(hrefOf(html, ADD))}`);
  if ((hrefOf(html, LINK) === linkOf()) !== link) found.push(`Draw a link is ${link ? "not " : ""}offered`);
  if (JSON.stringify(ownListed(html)) !== JSON.stringify(mine.map((m) => m.label))) found.push(`the reader's own items are ${JSON.stringify(ownListed(html))}`);
  for (const { label, item } of mine) {
    if (hrefOf(html, `Change ${label}`) !== changeOf(item)) found.push(`no Change for ${label}`);
    if (hrefOf(html, `Withdraw ${label}`) !== withdrawOf(item)) found.push(`no Withdraw for ${label}`);
  }
  const changes = linksOf(html).filter((l) => l.href.includes("&change=") || l.href.includes("&withdraw="));
  if (changes.length !== mine.length * 2) found.push(`${changes.length} change and withdraw links, not ${mine.length * 2}`);
  // Ids only in a link's query: never in the page's words.
  for (const id of ["i-tall", "i-crew", "d-tall", "acct-alex", "acct-blake"]) if (text.includes(id)) found.push(`the page says ${id}`);
  return found;
}

/** Nothing of drawing: no section, no drawing link, no form but GG4c's. */
function nothingOfferedProblems(html: string): string[] {
  const found: string[] = [];
  if (mainText(html).includes(DRAW)) found.push("a drawing section");
  if (linksOf(html).some((l) => /&(?:add|change|withdraw)=/.test(l.href))) found.push("a drawing link");
  return found;
}

/** One write, one call: the write's own, and its body exactly `want` (no other field, `_csrf` among them), as the person. */
function oneWriteProblems(calls: readonly Call[], line: string, want: unknown, token: string): string[] {
  if (JSON.stringify(lines(calls)) !== JSON.stringify([line])) return [`asked ${JSON.stringify(lines(calls))}, not just ${line}`];
  const call = calls[0] as Call;
  const found: string[] = [];
  let body: unknown;
  try {
    body = want === undefined ? undefined : JSON.parse(call.body);
  } catch {
    return ["the body is not JSON"];
  }
  if (want !== undefined && JSON.stringify(body) !== JSON.stringify(want)) found.push(`sent ${call.body}`);
  if (want === undefined && call.body !== "") found.push(`sent a body ${call.body}`);
  if (call.headers["authorization"] !== `Bearer ${token}`) found.push("not sent as the person");
  for (const header of ["cookie", "x-csrf-token", "origin", "referer"]) if (call.headers[header] !== undefined) found.push(`sent the browser's ${header}`);
  return found;
}

const redirectProblems = (res: { status: number; headers: Record<string, unknown> }, to: string): string[] =>
  res.status === 303 && res.headers["location"] === to ? [] : [`answered ${res.status} to ${String(res.headers["location"])}, not 303 to ${to}`];

/** The GOV.UK error summary saying `sentence`, above the heading, linking to a field of the form, the words kept, none of the Conduit's. */
function errorProblems(html: string, sentence: string, kept: Record<string, string> = {}, action?: string): string[] {
  const found: string[] = [];
  const main = mainOf(html);
  const summary = /<div class="govuk-error-summary"[^>]*>\s*<div role="alert">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(main)?.[1];
  if (summary === undefined) return ["there is no GOV.UK error summary"];
  if (!/<h2 class="govuk-error-summary__title">\s*There is a problem\s*<\/h2>/.test(summary)) found.push("the summary has no title");
  const said = [...summary.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)].map((m) => ({ id: m[1] as string, text: unescape(m[2] as string) }));
  if (!said.some((s) => s.text === sentence)) found.push(`the summary says ${JSON.stringify(said.map((s) => s.text))}, not ${JSON.stringify(sentence)}`);
  for (const s of said) if (!new RegExp(`\\sid="${s.id}"`).test(main)) found.push(`the summary links to #${s.id}, which is no field`);
  if (main.indexOf("govuk-error-summary") > main.indexOf("<h1")) found.push("the summary is not above the heading");
  if (!/<title>Error: /.test(html)) found.push("the title does not say there is an error");
  const form = action === undefined ? formsOf(html)[0] : formFor(html, action);
  for (const [name, value] of Object.entries(kept)) if (valueOf(form, name) !== value) found.push(`${name} holds ${JSON.stringify(valueOf(form, name))}, not the words typed`);
  if (/extra_forbidden|"loc"|Input should|String should|is above your own clearance|is not a type of this case|Value error|"error":/.test(main)) found.push("the Conduit's detail is shown");
  return found;
}

/** A refused write's page: the route's status, the error summary saying `sentence` and nothing else, linked to `anchor` alone, the words
 * kept, and none of the route's own words. The exact link is asked for: a code the page did not know would be said at another field. */
function refusedProblems(res: { status: number; text: string }, status: number, sentence: string, anchor: string, action: string, kept: Record<string, string> = {}): string[] {
  const found = errorProblems(res.text, sentence, kept, action);
  if (res.status !== status) found.push(`answered ${res.status}, not ${status}`);
  const summary = /<ul class="govuk-list govuk-error-summary__list">([\s\S]*?)<\/ul>/.exec(mainOf(res.text))?.[1] ?? "";
  const said = [...summary.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [m[1] as string, unescape(m[2] as string)]);
  if (JSON.stringify(said) !== JSON.stringify([[anchor, sentence]])) found.push(`the summary is ${JSON.stringify(said)}, not ${JSON.stringify([[anchor, sentence]])}`);
  for (const words of ROUTES_WORDS) if (mainText(res.text).includes(words)) found.push(`the route's words are shown: ${words}`);
  return found;
}

/** A refused withdrawal's page: the confirmation drawn again as it was asked (its words, its one button, which the summary links to, and
 * the same item in its form), under the refusal. */
function refusedWithdrawalProblems(res: { status: number; text: string }, sentence: string, item: string, label: string, csrf: string): string[] {
  const found = refusedProblems(res, 409, sentence, "#withdraw-it", "withdraw");
  if (h1Of(res.text) !== `Withdraw ${label}?`) found.push(`the heading is ${h1Of(res.text)}`);
  if (!mainText(res.text).includes(GOES)) found.push("the confirmation's words are gone");
  if (!/<button type="submit"[^>]*\sid="withdraw-it"[^>]*>[^<]*\S[^<]*<\/button>/.test(mainOf(res.text))) found.push("the summary's link is not the withdraw button");
  const hidden = formFor(res.text, "withdraw")?.hidden;
  if (JSON.stringify(hidden) !== JSON.stringify({ _csrf: csrf, action: "withdraw", item })) found.push(`the form holds ${JSON.stringify(hidden)}`);
  return found;
}

/** Alex's picture of a drawn item: a `DEPICTS` link from a document the board does not show to the item (`choose_picture`). */
const picture = (of: string, marking: Link["marking"]): Link => ({ id: "l-picture", type: "DEPICTS", source: "doc-photo", target: of, marking, picture: true, drawn: drawnBy(ALEX, "i-picture", "b-quay", "Photograph") });

/** Worlds where the route refuses any write to Alex's Tall man, as `_own_item` does. */
const tallAs = (state: Partial<Item>): WorldOptions => ({ items: ITEMS.map((i) => (i.id === "d-tall" ? { ...i, ...state } : i)) });
const noNote: WorldOptions = { items: ITEMS.map((i) => (i.id === "d-tall" ? { ...i, drawn: { ...(i.drawn as Assertion), source_note: null } } : i)) };

const notFoundProblems = (res: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  res.status === 404 && unknown.status === 404 && withoutNonce(res.text) === withoutNonce(unknown.text) ? [] : ["not the page of a path nothing serves"];

/** Every thing that would stop a keyboard or a browser with no script. */
function formProblems(html: string, csrf: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const form of formsOf(html)) {
    if (form.method !== "post") found.push(`a form with the method ${form.method}`);
    if (!form.action.startsWith(`${PATH}?case=`)) found.push(`a form to ${form.action}`);
    if (form.hidden["_csrf"] !== csrf) found.push("a form without this session's anti-forgery token");
    if (!/<button type="submit"[^>]*>[^<]+<\/button>/.test(form.inner)) found.push("a form with no submit button");
    for (const [name, label] of Object.entries(labelled(form))) if (label === "") found.push(`the field ${name} has no label`);
    for (const fieldset of form.inner.matchAll(/<fieldset\b[^>]*>([\s\S]*?)<\/fieldset>/g)) if (!/<legend\b[^>]*>[^<]*\S[\s\S]*?<\/legend>/.test(fieldset[1] as string)) found.push("a group without its legend");
    for (const radio of form.inner.matchAll(/<input\b([^>]*type="radio"[^>]*)>/g)) {
      const id = attr(radio[1] as string, "id");
      if (id === undefined || !new RegExp(`<label\\b[^>]*\\sfor="${id}"`).test(form.inner)) found.push("a radio with no label");
    }
  }
  for (const control of mainOf(page).matchAll(/<(button|input|select|textarea)\b([^>]*)>/g)) {
    const attrs = control[2] as string;
    if (/\sdisabled\b/.test(attrs)) found.push("a disabled control");
    if (attr(attrs, "tabindex") !== undefined) found.push("a control with its own tab stop");
  }
  if (/<(div|span)\b[^>]*\srole="button"/.test(page)) found.push("a thing made to look like a button");
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) if (attr(s[1] as string, "type") !== "application/json") found.push("a script");
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=|<style\b|javascript:/i.test(page)) found.push("an inline style or a javascript: address");
  return found;
}

// ------------------------------------------------------------------------------------------------ the posts

/** The add form's own fields, as a browser posts it: its hidden fields, then what the person typed. */
async function addItem(w: World, type: string, typed: Record<string, string>, boardId = "b-quay") {
  const page = await getAs(w, addTypeOf(type, boardId));
  const form = formFor(page.text, "add-item");
  if (form === undefined) throw new Error(`no add form for ${type}: ${page.status}`);
  w.conduit.calls.splice(0);
  return postAs(w, form.action, { ...form.hidden, ...typed });
}
const ASHDOWN = { label: "J. Ashdown", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Gate log, 4 November", "property.family_name": "Ashdown" };

async function drawLink(w: World, typed: Record<string, string>) {
  const page = await getAs(w, linkOf());
  const form = formFor(page.text, "draw-link");
  if (form === undefined) throw new Error(`no link form: ${page.status}`);
  w.conduit.calls.splice(0);
  return postAs(w, form.action, { ...form.hidden, ...typed });
}
const KNOWS_LINK = { type: "OWNS", source: "d-sensitive", target: "n-vessel", label: "Owns it", marking: "OFFICIAL-SENSITIVE", "grade.source": "C", "grade.intelligence": "3", "grade.handling": "1", source_note: "Harbour log" };

async function change(w: World, item: string, typed: Record<string, string>) {
  const page = await getAs(w, changeOf(item));
  const form = formFor(page.text, "change");
  if (form === undefined) throw new Error(`no change form: ${page.status}`);
  const kept: Record<string, string> = { label: valueOf(form, "label") ?? "", source_note: "" };
  const marking = radios(form, "marking").find((r) => r.checked)?.value;
  if (marking !== undefined) kept["marking"] = marking;
  for (const part of ["source", "intelligence", "handling"]) kept[`grade.${part}`] = optionsOf(form, `grade.${part}`).find((o) => o.selected)?.value ?? "";
  w.conduit.calls.splice(0);
  return postAs(w, form.action, { ...form.hidden, ...kept, ...typed });
}

// ------------------------------------------------------------------------------------------------ the cases

describe("drawing on a board on the GOV.UK tree (scenario BD, slice GG4d)", () => {
  it("BD32: drawing is offered where the board says may_draw, for the reader's own items alone; nothing of it to any other reader", async () => {
    const w = await world();
    const res = await getAs(w, boardOf());
    expect(res.status).toBe(200);
    // Tall man and Lark are Alex's, drawn on this board; Night crew is Blake's, a reference here; Hidden man is not sent.
    expect(offeredProblems(res.text, [{ label: "Tall man", item: "i-tall" }, { label: "Lark", item: "i-sensitive" }], true)).toEqual([]);
    // The board, then (since GG4f1) its matches, the case's drawn watches and the person's own id.
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, `GET ${base}/boards/b-quay/matches`, `GET ${base}/drawn-watches`, "GET /v1/me", `GET ${base}/boards/b-quay/pictures`, `GET ${base}/boards/b-quay/promotions`, ...CASE_FRAME_READS]);
    // A board showing one item or none offers no link.
    expect(hrefOf((await getAs(w, boardOf("b-lone"))).text, LINK)).toBeUndefined();
    // Blake's shared board, to Alex; Alex's own board, to Alex without the right to draw: nothing, and no drawing page.
    const unknown = await getAs(w, NOWHERE);
    expect(nothingOfferedProblems((await getAs(w, boardOf("b-shift"))).text)).toEqual([]);
    const unrighted = await world({ rights: ["investigate"] });
    expect(nothingOfferedProblems((await getAs(unrighted, boardOf())).text)).toEqual([]);
    for (const path of [addOf("b-shift"), addTypeOf("Person", "b-shift"), linkOf("b-shift"), changeOf("i-crew", "b-shift"), withdrawOf("i-crew", "b-shift")]) {
      expect(notFoundProblems(await getAs(w, path), unknown), path).toEqual([]);
    }
    // Each 404 compared with the same session's own: the layout's sign-out carries the session's token.
    const unrightedUnknown = await getAs(unrighted, NOWHERE);
    for (const path of [addOf(), linkOf(), changeOf("i-tall"), withdrawOf("i-tall")]) expect(notFoundProblems(await getAs(unrighted, path), unrightedUnknown), path).toEqual([]);
    // Another's item on the reader's own board: no change and no withdrawal page either.
    for (const path of [changeOf("i-crew"), withdrawOf("i-crew"), changeOf("i-hidden"), changeOf("i-none")]) expect(notFoundProblems(await getAs(w, path), unknown), path).toEqual([]);
  });

  it("BD33: Add an item lists the case's types as links, then the type's form from the board's own lists and the ontology's required properties", async () => {
    const w = await world();
    const choose = await getAs(w, addOf());
    expect(choose.status).toBe(200);
    expect(h1Of(choose.text)).toBe("Add an item to this board");
    expect(linksOf(choose.text).filter((l) => l.href.includes("&type=")).map((l) => [l.text, l.href])).toEqual(["Person", "Vessel", "Organisation"].map((t) => [t, addTypeOf(t)]));
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, ...CASE_FRAME_READS]);
    w.conduit.calls.splice(0);
    const page = await getAs(w, addTypeOf("Person"));
    expect(page.status).toBe(200);
    expect(h1Of(page.text)).toBe("New Person");
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`, "GET /v1/ontology", ...CASE_FRAME_READS]);
    const form = formFor(page.text, "add-item");
    expect(form?.action).toBe(boardOf());
    expect(labelled(form)).toEqual({ label: "The person's name", "property.family_name": "Family name", source_note: "Source note" });
    // A grade's parts are short choices, so radios, each with its legend (0.7.5 batch 3, REQ-006: they were selects of six).
    expect(legends(form)).toEqual({ marking: "Handling marking", "grade.source": "Source", "grade.intelligence": "Intelligence", "grade.handling": "Handling" });
    // The board's markings, cut to the reader, none chosen: never the ceiling's list (SECRET is the case's ceiling, above Alex).
    // That no form reads the ceiling the answer names is the next case's.
    expect(radios(form, "marking")).toEqual([{ value: "OFFICIAL", checked: false }, { value: "OFFICIAL-SENSITIVE", checked: false }]);
    expect(optionsOf(form, "grade.source").map((o) => o.value)).toEqual(["A", "B", "C", "D", "E"]);
    expect(mainText(page.text)).toContain("Grading (5x5x5)");
    // A deployment grading in its own scheme: its grades, never the built-in ones.
    const own = await world({ grading: { scheme: "admiralty-4", source: ["S1", "S2"], intelligence: ["I1"], handling: ["H1", "H2"] } });
    const ownForm = formFor((await getAs(own, addTypeOf("Vessel"))).text, "add-item");
    expect(optionsOf(ownForm, "grade.source").map((o) => o.value)).toEqual(["S1", "S2"]);
    expect(optionsOf(ownForm, "grade.handling").map((o) => o.value)).toEqual(["H1", "H2"]);
    expect(ownForm?.hidden["scheme"]).toBe("admiralty-4");
    expect(labelled(ownForm)["property.name"]).toBe("Name");
    // A type with no required property has no property field; a type not in the model is the board's 404 page, asked nothing more.
    expect(Object.keys(labelled(formFor((await getAs(w, addTypeOf("Organisation"))).text, "add-item"))).filter((k) => k.startsWith("property."))).toEqual([]);
    const unknown = await getAs(w, NOWHERE);
    w.conduit.calls.splice(0);
    expect(notFoundProblems(await getAs(w, addTypeOf("Spaceship")), unknown)).toEqual([]);
    expect(lines(w.conduit.calls)).toEqual([`GET ${base}/boards/b-quay`]);
  });

  it("BD33: each drawing form offers the board's markings whatever ceiling its answer names: the ceiling is never read", async () => {
    const real = await world();
    const quay = real.options.boards.find((b) => b.id === "b-quay") as Board;
    const opened = openedOf(quay, real.reader, real.options, UNIT);
    const drawn = boardView(CASE, "b-quay", opened)?.draw;
    expect(drawn?.markings).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"]);
    // A probe, not an answer the route would send (its markings are already cut by the ceiling): the ceiling alone is changed, below,
    // above and absent, so a page that cut the markings by it, applying a level of its own (rule 3), would offer something else.
    for (const ceiling of [null, "OFFICIAL", "SECRET", "TOP-SECRET"]) {
      expect(boardView(CASE, "b-quay", { ...opened, ceiling })?.draw, String(ceiling)).toEqual(drawn);
      const w = await world({ board_answer: { status: 200, body: { ...opened, ceiling } } });
      for (const [path, action, chosen] of [[addTypeOf("Person"), "add-item", undefined], [linkOf(), "draw-link", undefined], [changeOf("i-tall"), "change", "OFFICIAL"]] as const) {
        const offered = radios(formFor((await getAs(w, path)).text, action), "marking");
        expect(offered, `${action} ${String(ceiling)}`).toEqual(["OFFICIAL", "OFFICIAL-SENSITIVE"].map((value) => ({ value, checked: value === chosen })));
      }
    }
  });

  it("BD34: adding J. Ashdown sends one POST of exactly DrawnItemInput's fields, then 303 to the board, the item listed and the banner said once", async () => {
    const w = await world();
    const res = await addItem(w, "Person", ASHDOWN);
    expect(redirectProblems(res, boardOf())).toEqual([]);
    const want = { type: "Person", label: "J. Ashdown", marking: "OFFICIAL", grading: GRADE, source_note: "Gate log, 4 November", properties: { family_name: "Ashdown" }, x: 0.15, y: 0.15 };
    expect(oneWriteProblems(w.conduit.calls, `POST ${base}/boards/b-quay/items`, want, w.reader.token)).toEqual([]);
    expect(w.conduit.audits).toEqual([{ action: "draw_item", board_id: "b-quay", item_id: "i-drawn-1", type: "Person", classification: "OFFICIAL" }]);
    w.conduit.calls.splice(0);
    const board = await getAs(w, boardOf());
    expect(bannerOf(board.text)).toBe("J. Ashdown added to the board, with a watch for it.");
    expect(mainText(board.text)).toContain("J. Ashdown");
    expect(ownListed(board.text)).toEqual(["Tall man", "Lark", "J. Ashdown"]);
    // Said once; a reload sends nothing; the drawing pages never say it.
    const again = await getAs(w, boardOf());
    expect(bannerOf(again.text)).toBeUndefined();
    expect(writes(w.conduit.calls)).toEqual([]);
    // An address alone cannot make the page say it.
    expect(bannerOf((await getAs(w, `${boardOf()}&said=J.%20Ashdown`)).text)).toBeUndefined();
  });

  it("BD35: three items drawn by form one after another get three distinct places; a place that is not one is no form of the page's", async () => {
    const w = await world();
    for (const label of ["One", "Two", "Three"]) expect((await addItem(w, "Organisation", { ...ASHDOWN, label, "property.family_name": "" }, "b-lone")).status, label).toBe(303);
    const places = w.conduit.calls.length === 0 ? [] : (w.options.boards.find((b) => b.id === "b-lone")?.layout ?? {});
    const at = Object.values(places).map((p) => `${p.x},${p.y}`);
    expect(at).toHaveLength(3);
    expect(new Set(at).size).toBe(3);
    // Each free of the board's other places too: the quay board's layout holds its items in a row at 0.5 down.
    const quay = await world();
    await addItem(quay, "Organisation", { ...ASHDOWN, "property.family_name": "" });
    const sent = JSON.parse((quay.conduit.calls[0] as Call).body) as { x: number; y: number };
    expect(sent.y).not.toBe(0.5);
    const unknown = await getAs(w, NOWHERE);
    for (const [x, y] of [["-1", "0.2"], ["0.2", "2"], ["a", "0.2"], ["", ""]] as const) {
      w.conduit.calls.splice(0);
      const form = formFor((await getAs(w, addTypeOf("Organisation"))).text, "add-item") as Form;
      w.conduit.calls.splice(0);
      expect(notFoundProblems(await postAs(w, boardOf(), { ...form.hidden, ...ASHDOWN, x, y }), unknown), `${x},${y}`).toEqual([]);
      expect(writes(w.conduit.calls)).toEqual([]);
    }
  });

  it("BD36: the page's own checks, before anything is sent: label, note, marking, grade and a required property, each in the error summary", async () => {
    const cases: [string, Record<string, string>, string, string][] = [
      ["no label", { label: "" }, "Enter the person's name, in 1 to 200 characters", "label"],
      ["a label too long", { label: "a".repeat(201) }, "Enter the person's name, in 1 to 200 characters", "label"],
      ["no note", { source_note: "  " }, NEEDS_NOTE, "source_note"],
      ["a note too long", { source_note: "n".repeat(2001) }, "Keep the source note to 2,000 characters", "source_note"],
      ["no marking", { marking: "" }, "Choose a handling marking", "label"],
      ["a grade part not chosen", { "grade.intelligence": "" }, "Choose a grade for each of source, intelligence and handling", "label"],
      ["the family name empty", { "property.family_name": "" }, "A Person needs its family name.", "label"],
    ];
    for (const [label, typed, sentence, kept] of cases) {
      const w = await world();
      const fields = { ...ASHDOWN, ...typed };
      const res = await addItem(w, "Person", fields);
      expect(res.status, label).toBe(422);
      expect(errorProblems(res.text, sentence, { [kept]: fields[kept as keyof typeof fields] as string }, "add-item"), label).toEqual([]);
      expect(writes(w.conduit.calls), label).toEqual([]);
      expect(formFor(res.text, "add-item")?.hidden["_csrf"], label).toBe(w.csrf);
    }
  });

  it("BD37: each refusal of the route, posted by hand, is the page's own sentence, the words kept; the deployment's highest marking never named", async () => {
    const hand: [string, WorldOptions, Record<string, string>, string][] = [
      ["a type not in the model", {}, { type: "Spaceship" }, NOT_IN_MODEL],
      ["a marking above the reader's clearance", {}, { marking: "SECRET" }, ABOVE_YOU],
      ["a grade of another scheme", {}, { scheme: "admiralty-4", "grade.source": "S1" }, "Grade it in this deployment's grading scheme"],
      ["a marking not of the scheme", {}, { marking: "TOP-SECRET" }, "Choose a handling marking from the list"],
      ["above the case's ceiling", { caseCeiling: "OFFICIAL" }, { marking: "OFFICIAL-SENSITIVE" }, "You cannot mark it higher than this case may hold"],
      ["above the deployment's highest", { deploymentTop: "OFFICIAL" }, { marking: "OFFICIAL-SENSITIVE" }, `You cannot mark it ${ABOVE_DEPLOYMENT}`],
      ["a property the type has not", {}, { "property.wingspan": "4" }, "One of its details is not one that type of item takes, or is not of the right kind"],
    ];
    for (const [label, options, typed, sentence] of hand) {
      const w = await world(options);
      const fields = { ...ASHDOWN, ...typed };
      const res = await addItem(w, "Person", fields);
      expect(errorProblems(res.text, sentence, { label: "J. Ashdown", source_note: "Gate log, 4 November" }, "add-item"), label).toEqual([]);
      expect(w.conduit.audits, label).toEqual([]);
      // The deployment's highest marking is named nowhere on the page.
      if (options.deploymentTop !== undefined) expect(mainText(res.text).includes("highest marking, OFFICIAL"), label).toBe(false);
    }
    // A grade outside a built-in scheme never reaches the route: its request model refuses it first, a `422` list at `body.grading`
    // (`Grading._in_its_scheme`). It is the same sentence, at the grade, over each of the three forms that send one.
    const outside: [string, string, (w: World) => ReturnType<typeof change>, string][] = [
      ["add-item", "#item-grade-source", (w) => addItem(w, "Person", { ...ASHDOWN, "grade.source": "Z" }), "J. Ashdown"],
      ["draw-link", "#link-grade-source", (w) => drawLink(w, { ...KNOWS_LINK, "grade.source": "Z" }), "Owns it"],
      ["change", "#change-grade-source", (w) => change(w, "i-tall", { label: "Taller man", "grade.source": "Z" }), "Taller man"],
    ];
    for (const [action, anchor, send, label] of outside) {
      const w = await world();
      const res = await send(w);
      expect(refusedProblems(res, 422, "Grade it in this deployment's grading scheme", anchor, action, { label }), action).toEqual([]);
      expect(writes(w.conduit.calls), action).toHaveLength(1);
      expect(w.conduit.audits, action).toEqual([]);
    }
    // A code the page has no sentence for, and a 422 it cannot read: "The board could not take that."
    for (const answer of [{ status: 409, body: { error: "something_new", detail: "x" } }, { status: 422, body: { detail: [{ type: "x", loc: ["body", "icon"], msg: "x" }] } }]) {
      const w = await world({ write_answer: answer });
      const res = await addItem(w, "Person", ASHDOWN);
      expect(errorProblems(res.text, OTHER_REFUSAL, { label: "J. Ashdown" }, "add-item"), JSON.stringify(answer)).toEqual([]);
    }
  });

  it("BD38: Draw a link offers the board's link types and its items as the ends; one POST, then 303, listed; an item to itself is never sent", async () => {
    const w = await world();
    const page = await getAs(w, linkOf());
    expect(page.status).toBe(200);
    const form = formFor(page.text, "draw-link");
    expect(optionsOf(form, "type").map((o) => o.value)).toEqual(["KNOWS", "OWNS"]);
    // The ends: the items the board shows, by their names; their ids only in the options' values.
    expect(optionsOf(form, "source").map((o) => [o.value, o.text])).toEqual([["n-vessel", "Morning Star"], ["d-crew", "Night crew"], ["d-tall", "Tall man"], ["d-sensitive", "Lark"]]);
    expect(optionsOf(form, "target")).toEqual(optionsOf(form, "source"));
    expect(mainText(page.text)).not.toMatch(/d-tall|n-vessel|d-hidden|Hidden man/);
    const res = await drawLink(w, KNOWS_LINK);
    expect(redirectProblems(res, boardOf())).toEqual([]);
    const want = { type: "OWNS", source: "d-sensitive", target: "n-vessel", label: "Owns it", marking: "OFFICIAL-SENSITIVE", grading: { scheme: "5x5x5", source: "C", intelligence: "3", handling: "1" }, source_note: "Harbour log" };
    expect(oneWriteProblems(w.conduit.calls, `POST ${base}/boards/b-quay/links`, want, w.reader.token)).toEqual([]);
    const board = await getAs(w, boardOf());
    expect(bannerOf(board.text)).toBe("Owns it drawn.");
    expect(mainText(board.text)).toContain("Owns it");
    // To itself: said, never sent. The route's own refusals in words.
    const self = await drawLink(w, { ...KNOWS_LINK, target: "d-sensitive" });
    expect(errorProblems(self.text, "A link joins two different items: choose another item at one end", { label: "Owns it" }, "draw-link")).toEqual([]);
    expect(writes(w.conduit.calls)).toEqual([]);
    for (const [typed, sentence] of [
      [{ type: "KNOWS", target: "n-vessel" }, "That type of link cannot join these two kinds of item"],
      [{ source: "d-hidden" }, "Both ends of a link must be items shown on this board"],
      [{ type: "OWNS", label: "Again" }, "A link of that type is already drawn between these two items"],
      [{ type: "" }, "Choose a type of link"],
      [{ source: "" }, "Choose an item at each end of the link"],
    ] as [Record<string, string>, string][]) {
      const res2 = await drawLink(w, { ...KNOWS_LINK, ...typed });
      expect(errorProblems(res2.text, sentence, {}, "draw-link"), sentence).toEqual([]);
    }
  });

  it("BD39: Change sends one PATCH of only what changed, offers only markings at or above the item's own, and says a lower one in words", async () => {
    const w = await world();
    const page = await getAs(w, changeOf("i-tall"));
    expect(page.status).toBe(200);
    expect(h1Of(page.text)).toBe("Change Tall man");
    const form = formFor(page.text, "change");
    expect(valueOf(form, "label")).toBe("Tall man");
    expect(valueOf(form, "source_note")).toBe("");
    expect(mainText(page.text)).not.toContain("Seen from the wall");
    expect(radios(form, "marking")).toEqual([{ value: "OFFICIAL", checked: true }, { value: "OFFICIAL-SENSITIVE", checked: false }]);
    // Lark is marked OFFICIAL-SENSITIVE: OFFICIAL is never offered.
    expect(radios(formFor((await getAs(w, changeOf("i-sensitive"))).text, "change"), "marking")).toEqual([{ value: "OFFICIAL-SENSITIVE", checked: true }]);
    const res = await change(w, "i-tall", { label: "Tall man, limping" });
    expect(redirectProblems(res, boardOf())).toEqual([]);
    expect(oneWriteProblems(w.conduit.calls, `PATCH ${base}/board-items/i-tall`, { label: "Tall man, limping" }, w.reader.token)).toEqual([]);
    expect(bannerOf((await getAs(w, boardOf())).text)).toBe("Tall man, limping changed.");
    // The marking raised and a note typed: those two alone.
    const raised = await change(w, "i-tall", { marking: "OFFICIAL-SENSITIVE", source_note: "Second sighting" });
    expect(raised.status).toBe(303);
    expect(JSON.parse((w.conduit.calls[0] as Call).body)).toEqual({ marking: "OFFICIAL-SENSITIVE", source_note: "Second sighting" });
    // Nothing changed: said, nothing sent. A lower marking by hand: the route's refusal in words.
    const same = await change(w, "i-sensitive", {});
    expect(errorProblems(same.text, "Change something, or go back to the board", {}, "change")).toEqual([]);
    expect(writes(w.conduit.calls)).toEqual([]);
    const lower = await change(w, "i-sensitive", { marking: "OFFICIAL" });
    expect(errorProblems(lower.text, "A drawn item's marking is never lowered: to mark it lower, withdraw it and draw it again", { label: "Lark" }, "change")).toEqual([]);
    expect(w.conduit.audits.map((a) => a.changed)).toEqual([["label"], ["marking", "source_note"]]);
  });

  it("BD37: each refusal only a change can meet is its own sentence over the change form, linked to its field, the words kept, sent once", async () => {
    // The last two cannot come of this page's own form (it offers no change of a link and sends no document), so the fixture's checks
    // pass and the answer is the route's own, in its shape, in place of carrying the change out.
    const cases: [string, WorldOptions, number, string, string][] = [
      ["an old item with no note, no note typed", noNote, 422, NEEDS_NOTE, "#change-note"],
      ["a promoted item", tallAs({ promoted: true }), 409, PROMOTED, "#change-label"],
      ["a merged drawing", tallAs({ merged: true }), 409, MERGED, "#change-label"],
      ["a link's marking", { write_answer: { status: 409, body: { error: "link_marking_kept", detail: "a drawn link's marking is not changed: withdraw it and draw it again at the marking it needs" } } }, 409, LINK_KEPT, "#change-marking"],
      ["a document not held", { write_answer: { status: 422, body: { error: "no_such_document", detail: "that document is not one this case holds" } } }, 422, NO_DOCUMENT, "#change-note"],
    ];
    for (const [label, options, status, sentence, anchor] of cases) {
      const w = await world(options);
      const res = await change(w, "i-tall", { label: "Taller man" });
      expect(refusedProblems(res, status, sentence, anchor, "change", { label: "Taller man" }), label).toEqual([]);
      expect(h1Of(res.text), label).toBe("Change Tall man");
      expect(lines(w.conduit.calls), label).toEqual([`PATCH ${base}/board-items/i-tall`, `GET ${base}/boards/b-quay`]);
      expect(w.conduit.audits, label).toEqual([]);
      expect(bannerOf((await getAs(w, boardOf())).text), label).toBeUndefined();
    }
    // The old item gains its note at its next change: one typed is sent, and the change is taken.
    const gains = await world(noNote);
    expect((await change(gains, "i-tall", { label: "Taller man", source_note: "From the gate log" })).status).toBe(303);
    expect(JSON.parse((gains.conduit.calls[0] as Call).body)).toEqual({ label: "Taller man", source_note: "From the gate log" });
  });

  it("BD40: Withdraw asks first; one POST; the item gone; the banner names what the route says went with it, and nothing hidden", async () => {
    const w = await world();
    const asked = await getAs(w, withdrawOf("i-tall"));
    expect(asked.status).toBe(200);
    expect(h1Of(asked.text)).toBe("Withdraw Tall man?");
    expect(mainText(asked.text)).toContain(GOES);
    // No count and no name of what goes with it.
    expect(mainText(asked.text)).not.toMatch(/Boards at night|Knows|Meets|\b[0-9]+ links?\b/);
    expect(writes(w.conduit.calls)).toEqual([]);
    const form = formFor(asked.text, "withdraw");
    expect(form?.hidden).toEqual({ _csrf: w.csrf, action: "withdraw", item: "i-tall" });
    w.conduit.calls.splice(0);
    const res = await postAs(w, form?.action ?? "", form?.hidden ?? {});
    expect(redirectProblems(res, boardOf())).toEqual([]);
    expect(oneWriteProblems(w.conduit.calls, `POST ${base}/board-items/i-tall/withdraw`, undefined, w.reader.token)).toEqual([]);
    // The audit names all three links; the reader is told the two they may see: one on this board, one on another.
    expect(w.conduit.audits).toEqual([{ action: "withdraw_drawn_item", item_id: "i-tall", nodes: ["d-tall"], links: ["l-boards", "l-hidden", "l-elsewhere"] }]);
    const board = await getAs(w, boardOf());
    expect(bannerOf(board.text)).toBe("Tall man withdrawn, with 2 links drawn to it (Boards at night, 1 on another board). It is kept in the audit.");
    expect(bannerOf(board.text)).not.toMatch(/Meets|3 links/);
    // Gone from every table: the links table says none is shown (the banner alone names it).
    expect(mainText(board.text)).toContain("No links are shown on this board.");
    expect(ownListed(board.text)).toEqual(["Lark"]);
    // An item with no link: its banner says so plainly.
    await getAs(w, withdrawOf("i-sensitive"));
    await postAs(w, boardOf(), { _csrf: w.csrf, action: "withdraw", item: "i-sensitive" });
    expect(bannerOf((await getAs(w, boardOf())).text)).toBe("Lark withdrawn. It is kept in the audit.");
    // A withdrawal the route refuses: the confirmation again under the refusal, linked to its button, and nothing said as done.
    for (const [state, sentence] of [[{ promoted: true }, PROMOTED], [{ merged: true }, MERGED]] as [Partial<Item>, string][]) {
      const kept = await world(tallAs(state));
      const again = formFor((await getAs(kept, withdrawOf("i-tall"))).text, "withdraw");
      kept.conduit.calls.splice(0);
      const refused = await postAs(kept, again?.action ?? "", again?.hidden ?? {});
      expect(refusedWithdrawalProblems(refused, sentence, "i-tall", "Tall man", kept.csrf), sentence).toEqual([]);
      expect(formProblems(refused.text, kept.csrf), sentence).toEqual([]);
      expect(lines(kept.conduit.calls), sentence).toEqual([`POST ${base}/board-items/i-tall/withdraw`, `GET ${base}/boards/b-quay`]);
      expect(kept.conduit.audits, sentence).toEqual([]);
      const still = await getAs(kept, boardOf());
      expect(bannerOf(still.text), sentence).toBeUndefined();
      expect(ownListed(still.text), sentence).toEqual(["Tall man", "Lark"]);
    }
    // A picture goes with its node, named apart from the drawn links (`Withdrawn.pictures`), and is said as "and its picture": with
    // links, and with none. One the reader may not see goes too, and is said in nothing (rule 3).
    const pictures: [string, Link, string, string][] = [
      ["with links", picture("d-tall", "OFFICIAL"), "i-tall", "Tall man withdrawn, with 2 links drawn to it (Boards at night, 1 on another board) and its picture. It is kept in the audit."],
      ["with no link", picture("d-sensitive", "OFFICIAL"), "i-sensitive", "Lark withdrawn and its picture. It is kept in the audit."],
      ["one the reader may not see", picture("d-sensitive", "SECRET"), "i-sensitive", "Lark withdrawn. It is kept in the audit."],
    ];
    for (const [label, link, item, sentence] of pictures) {
      const held = await world({ links: [...LINKS, link] });
      await getAs(held, withdrawOf(item));
      expect((await postAs(held, boardOf(), { _csrf: held.csrf, action: "withdraw", item })).status, label).toBe(303);
      // The audit names the picture, seen or not.
      expect(held.conduit.audits[0]?.links, label).toContain("l-picture");
      expect(bannerOf((await getAs(held, boardOf())).text), label).toBe(sentence);
    }
  });

  it("BD41: another's board or item, or none, posted by hand, is a missing board's page; a 403 for the right or level is the page's own words", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    const posts: [string, Record<string, string>][] = [
      [boardOf("b-shift"), { action: "add-item", ...ASHDOWN, type: "Person", x: "0.15", y: "0.15", scheme: "5x5x5" }],
      [boardOf("b-blake"), { action: "draw-link", ...KNOWS_LINK, scheme: "5x5x5" }],
      [boardOf("b-none"), { action: "add-item", ...ASHDOWN, type: "Person", x: "0.15", y: "0.15", scheme: "5x5x5" }],
      [boardOf(), { action: "change", item: "i-crew", label: "Mine now", "was.label": "Night crew", scheme: "5x5x5" }],
      [boardOf(), { action: "withdraw", item: "i-crew" }],
      [boardOf(), { action: "withdraw", item: "i-none" }],
    ];
    for (const [path, fields] of posts) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, path, { _csrf: w.csrf, ...fields });
      expect(notFoundProblems(res, unknown), `${path} ${fields["action"] ?? ""}`).toEqual([]);
      expect(writes(w.conduit.calls)).toHaveLength(1);
    }
    expect(w.conduit.audits).toEqual([]);
    for (const options of [{ rights: ["investigate"] }, { viewerCases: [CASE] }] as WorldOptions[]) {
      const o = await world(options);
      const res = await postAs(o, boardOf(), { _csrf: o.csrf, action: "withdraw", item: "i-tall" });
      expect(res.status, JSON.stringify(options)).toBe(403);
      expect(h1Of(res.text)).toBe(CANNOT_DRAW);
      expect(mainText(res.text)).not.toMatch(/right_required|draw_on_boards|editor access|this account has/);
    }
    // A post naming no drawing write of the page, or two values at once: a path nothing serves, asking nothing.
    w.conduit.calls.splice(0);
    for (const [path, fields] of [
      [boardOf(), { action: "draw" }],
      [`${boardOf()}&add=item`, { action: "withdraw", item: "i-tall" }],
      [listOf(), { action: "withdraw", item: "i-tall" }],
      [boardOf(), { action: "withdraw", item: "" }],
      [boardOf(), { action: "withdraw", item: "a/b" }],
    ] as [string, Record<string, string>][]) {
      expect(notFoundProblems(await postAs(w, path, { _csrf: w.csrf, ...fields }), unknown), `${path} ${JSON.stringify(fields)}`).toEqual([]);
    }
    for (const path of [`${addOf()}&change=i-tall`, `${boardOf()}&add=board`, `${addOf()}&type=Person&type=Vessel`, `${linkOf()}&type=Person`, `${boardOf()}&withdraw=i-tall&delete=confirm`]) {
      expect(notFoundProblems(await getAs(w, path), unknown), path).toEqual([]);
    }
    expect(lines(w.conduit.calls)).toEqual([]);
  });

  it("BD42: a drawing post without this session's anti-forgery token is refused before anything is asked", async () => {
    const w = await world();
    const other = await world();
    for (const fields of [{ action: "add-item", ...ASHDOWN }, { action: "draw-link", ...KNOWS_LINK }, { action: "change", item: "i-tall", label: "x" }, { action: "withdraw", item: "i-tall" }] as Record<string, string>[]) {
      for (const token of [undefined, other.csrf, ""]) {
        const res = await postAs(w, boardOf(), token === undefined ? fields : { _csrf: token, ...fields });
        expect(res.status, `${fields["action"] ?? ""} ${String(token)}`).toBe(403);
        expect(mainText(res.text)).toContain("This request could not be checked");
      }
      const unsigned = await request(w.app).post(boardOf()).type("form").send(new URLSearchParams({ _csrf: w.csrf, ...fields }).toString());
      expect(unsigned.status).toBe(403);
    }
    expect(lines(w.conduit.calls)).toEqual([]);
  });

  it("BD43: a failed drawing write says nothing has changed (502), with no banner; a 401 says to sign in again; an unreadable form page draws no form", async () => {
    for (const options of [{ write_no_answer: true }, { write_answer: { status: 500, body: { detail: "boom" } } }, { write_answer: { status: 503, body: "down" } }] as WorldOptions[]) {
      const w = await world(options);
      for (const post of [() => addItem(w, "Person", ASHDOWN), () => postAs(w, boardOf(), { _csrf: w.csrf, action: "withdraw", item: "i-tall" })]) {
        const res = await post();
        expect(res.status, JSON.stringify(options)).toBe(502);
        expect(res.headers["location"]).toBeUndefined();
        expect(mainOf(res.text)).toMatch(/<p role="alert">[^<]*could not be read[^<]*nothing has changed/i);
      }
      delete w.options.write_answer;
      delete w.options.write_no_answer;
      expect(bannerOf((await getAs(w, boardOf())).text)).toBeUndefined();
    }
    const ended = await world({ write_answer: { status: 401, body: { detail: "Not authenticated" } } });
    const res = await postAs(ended, boardOf(), { _csrf: ended.csrf, action: "withdraw", item: "i-tall" });
    expect(res.status).toBe(401);
    expect(mainText(res.text)).toMatch(/Sign in again/);
    for (const options of [{ ontology_answer: { status: 500, body: {} } }, { ontology_answer: { status: 200, body: { entity_types: "all" } } }, { ontology_no_answer: true }] as WorldOptions[]) {
      const o = await world(options);
      const page = await getAs(o, addTypeOf("Person"));
      expect(page.status, JSON.stringify(options)).toBe(502);
      expect(formsOf(page.text)).toEqual([]);
    }
    const ungraded = await world({ board_answer: undefined });
    ungraded.options.grading = { scheme: "5x5x5", source: [], intelligence: ["1"], handling: ["1"] };
    expect((await getAs(ungraded, linkOf())).status).toBe(502);
  });

  it("BD44: a drawing write that is taken asks the Conduit once, its own call; a refusal reads the board once to draw the form again, never sending twice", async () => {
    const w = await world();
    for (const [post, want] of [
      [() => addItem(w, "Person", ASHDOWN), `POST ${base}/boards/b-quay/items`],
      [() => drawLink(w, KNOWS_LINK), `POST ${base}/boards/b-quay/links`],
      [() => change(w, "i-tall", { label: "Taller man" }), `PATCH ${base}/board-items/i-tall`],
    ] as const) {
      const res = await post();
      expect(res.status).toBe(303);
      expect(lines(w.conduit.calls)).toEqual([want]);
    }
    w.conduit.calls.splice(0);
    await postAs(w, boardOf(), { _csrf: w.csrf, action: "withdraw", item: "i-tall" });
    expect(lines(w.conduit.calls)).toEqual([`POST ${base}/board-items/i-tall/withdraw`]);
    const refused = await addItem(w, "Person", { ...ASHDOWN, marking: "SECRET" });
    expect(refused.status).toBe(409);
    expect(lines(w.conduit.calls)).toEqual([`POST ${base}/boards/b-quay/items`, `GET ${base}/boards/b-quay`, "GET /v1/ontology"]);
    expect(w.conduit.calls.every((c) => !c.body.includes(w.csrf) && !c.url.includes(w.csrf))).toBe(true);
  });

  it("BD45: every drawing page is native controls in the page's order, each labelled, and whole with scripts off", async () => {
    const w = await world();
    const board = await getAs(w, boardOf());
    expect(stops(board.text).slice(5, -FOOTER_TAB_STOPS.length)).toEqual([
      // FE3 (R94): Arrange above the picture, its two choices as radios and its button. The drop's form below the board is hidden until
      // a script shows it, so it is no stop (the next assertion shows it is there).
      "input: layout=tidy",
      "input: layout=organic",
      "input: layout=hierarchy",
      "input: layout=cluster",
      "input: layout=circle",
      "input: top=0",
      "input: top=1",
      "input: top=2",
      "input: top=3",
      "button: Arrange",
      "a: Add an item",
      "a: Draw a link",
      // FC8 part 2: Same as…, offered where Draw a link is.
      "a: Same as…",
      "a: Change Tall man",
      "a: Picture Tall man",
      "a: Withdraw Tall man",
      "a: Change Lark",
      "a: Picture Lark",
      "a: Withdraw Lark",
      "button: Share with the case",
      "a: Delete this board",
      "a: Back to this case's boards",
      "a: Back to Home",
    ]);
    // The hidden drop form is set aside only while hidden: shown, its fields are stops after the board's.
    const shown = board.text.replace('<section class="board-drop" id="board-drop" hidden ', '<section class="board-drop" id="board-drop" ');
    expect(shown).not.toBe(board.text);
    expect(stops(shown)).toEqual(expect.arrayContaining(["input: file", "button: Attach the picture"]));
    const item = await getAs(w, addTypeOf("Person"));
    expect(stops(item.text).slice(5, -FOOTER_TAB_STOPS.length)).toEqual([
      "input: label",
      "input: property.family_name",
      "input: marking=OFFICIAL",
      "input: marking=OFFICIAL-SENSITIVE",
      // A grade's parts are radios since 0.7.5 (batch 3, REQ-006): each choice a control; a browser makes each group one tab stop.
      ...["A", "B", "C", "D", "E"].map((g) => `input: grade.source=${g}`),
      ...["1", "2", "3", "4", "5"].map((g) => `input: grade.intelligence=${g}`),
      ...["1", "2", "3", "4", "5"].map((g) => `input: grade.handling=${g}`),
      "textarea: source_note",
      "button: Add to board",
      "a: Cancel and go back to the board",
      "a: Back to Home",
    ]);
    const pages = [board, item, await getAs(w, addOf()), await getAs(w, linkOf()), await getAs(w, changeOf("i-tall")), await getAs(w, withdrawOf("i-tall")), await addItem(w, "Person", { ...ASHDOWN, label: "" })];
    for (const page of pages) expect(formProblems(page.text, w.csrf)).toEqual([]);
    expect(stops((await getAs(w, withdrawOf("i-tall"))).text).slice(5, -FOOTER_TAB_STOPS.length)).toEqual(["button: Withdraw it", "a: Cancel and go back to the board", "a: Back to Home"]);
  });

  it("BD46: the fixture's opened board offers the markings within the case's ceiling and the reader's clearance alone, and tells the ceiling no higher", async () => {
    // `markings=self.markings_up_to(ceiling, principal)`, `ceiling=self.ceiling_told(ceiling, principal)` (`boards.py`; GG4j).
    const cases: [WorldOptions, string[]][] = [
      [{}, ["OFFICIAL", "OFFICIAL-SENSITIVE"]],
      [{ caseCeiling: "OFFICIAL" }, ["OFFICIAL"]],
    ];
    for (const [options, markings] of cases) {
      const w = await world(options);
      const quay = w.options.boards.find((b) => b.id === "b-quay") as Board;
      const opened = openedOf(quay, w.reader, w.options, UNIT);
      expect({ markings: opened["markings"], ceiling: opened["ceiling"] }, JSON.stringify(options)).toEqual({ markings, ceiling: markings.at(-1) });
    }
  });

  it("BD46: the fixture refuses drawing as the routes do, in their order", async () => {
    const w = await world();
    const ask = async (conduit: BoardsConduit, token: string | undefined, method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${conduit.url}${path}`, {
        method,
        headers: { ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      return { status: res.status, body: text === "" ? null : JSON.parse(text) };
    };
    const item = { type: "Person", label: "x", marking: "OFFICIAL", grading: GRADE, source_note: "n", properties: { family_name: "X" }, x: 0.2, y: 0.2 };
    const code = (answer: { status: number; body: unknown }): string => {
      const body = answer.body as { error?: string; detail?: { type: string; loc: string[] }[] };
      return `${answer.status} ${body.error ?? body.detail?.map((d) => `${d.type} ${d.loc.join(".")}`)[0] ?? ""}`;
    };
    const unrighted = await world({ rights: [] });
    const viewer = await world({ viewerCases: [CASE] });
    const routes: [string, string][] = [["POST", `${base}/boards/b-quay/items`], ["POST", `${base}/boards/b-quay/links`], ["PATCH", `${base}/board-items/i-tall`], ["POST", `${base}/board-items/i-tall/withdraw`]];
    for (const [method, path] of routes) {
      expect((await ask(w.conduit, undefined, method, path)).status).toBe(401);
      expect(await ask(unrighted.conduit, unrighted.reader.token, method, path.replace(CASE, "c-none"), { _csrf: "t" })).toEqual({ status: 403, body: rightRefusal("submit_data") });
      expect(await ask(w.conduit, w.reader.token, method, path.replace(CASE, "c-none"), { _csrf: "t" })).toEqual({ status: 404, body: NOT_FOUND_CASE });
      expect(await ask(viewer.conduit, viewer.reader.token, method, path, { _csrf: "t" })).toEqual({ status: 403, body: LEVEL_REFUSAL });
      expect((await ask(w.conduit, w.reader.token, method === "PATCH" ? "POST" : "PATCH", path)).status).toBe(405);
    }
    // The body before the board; then the board before its creator; then the grade; then the route's own order.
    const items = `${base}/boards/b-quay/items`;
    expect(code(await ask(w.conduit, w.reader.token, "POST", `${base}/boards/b-none/items`, { ...item, _csrf: "t" }))).toBe("422 extra_forbidden body._csrf");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, source_note: " " }))).toBe("422 value_error body");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, label: "a".repeat(201) }))).toBe("422 string_too_long body.label");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, grading: { ...GRADE, colour: "red" } }))).toBe("422 extra_forbidden body.grading.colour");
    expect(await ask(w.conduit, w.reader.token, "POST", `${base}/boards/b-blake/items`, item)).toEqual({ status: 404, body: NOT_FOUND_BOARD });
    expect(await ask(w.conduit, w.reader.token, "POST", `${base}/boards/b-shift/items`, { ...item, type: "Spaceship" })).toEqual({ status: 403, body: NOT_CREATOR });
    // A grade the model takes and the deployment's scheme does not: a scheme file's, or the other built-in one's.
    const otherScheme = { scheme: "3x5x2", source: "A", intelligence: "2", handling: "P" };
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, type: "Spaceship", grading: otherScheme }))).toBe("422 grading_scheme");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, type: "Spaceship", grading: { ...GRADE, scheme: "admiralty-4", source: "Z" } }))).toBe("422 grading_scheme");
    // A grade of a built-in scheme outside its parts is the body's refusal (`Grading._in_its_scheme`, as FastAPI sends it): before the
    // board, the item and the note's own check, for each of the three bodies; a grade naming no scheme is a 5x5x5 one.
    const outside: [string, string, unknown][] = [
      ["POST", `${base}/boards/b-none/items`, { ...item, grading: { ...GRADE, source: "Z" } }],
      ["POST", items, { ...item, source_note: " ", grading: { ...GRADE, intelligence: "9" } }],
      ["POST", items, { ...item, grading: { source: "B", intelligence: "2", handling: "P" } }],
      ["POST", items, { ...item, grading: { ...otherScheme, handling: "3" } }],
      ["POST", `${base}/boards/b-none/links`, { type: "OWNS", source: "d-tall", target: "n-vessel", label: "x", marking: "OFFICIAL", grading: { ...GRADE, handling: "P" }, source_note: "n" }],
      ["PATCH", `${base}/board-items/i-none`, { grading: { ...GRADE, source: "Z" } }],
    ];
    for (const [method, path, body] of outside) {
      expect(code(await ask(w.conduit, w.reader.token, method, path, body)), JSON.stringify(body)).toBe("422 value_error body.grading");
    }
    expect(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-none`, { grading: { ...GRADE, source: "Z" } })).toEqual({
      status: 422,
      body: { detail: [{ type: "value_error", loc: ["body", "grading"], msg: "Value error, source 'Z' is not a grade of 5x5x5" }] },
    });
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, type: "Spaceship", marking: "SECRET" }))).toBe("422 not_in_the_model");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, properties: {}, marking: "SECRET" }))).toBe("422 not_a_property");
    expect(code(await ask(w.conduit, w.reader.token, "POST", items, { ...item, marking: "SECRET" }))).toBe("409 above_your_clearance");
    const links = `${base}/boards/b-quay/links`;
    const link = { type: "OWNS", source: "d-tall", target: "n-vessel", label: "x", marking: "OFFICIAL", grading: GRADE, source_note: "n" };
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, { ...link, type: "MARRIED", source: "d-tall", target: "d-tall" }))).toBe("422 not_in_the_model");
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, { ...link, target: "d-tall" }))).toBe("422 same_item");
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, { ...link, target: "d-hidden" }))).toBe("422 ends_not_on_the_board");
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, { ...link, type: "KNOWS", marking: "SECRET" }))).toBe("422 wrong_ends");
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, { ...link, marking: "SECRET" }))).toBe("409 above_your_clearance");
    expect(code(await ask(w.conduit, w.reader.token, "POST", links, link))).toBe("409 already_drawn");
    // The item routes: the grade, then the item before its author, then the marking never lowered, then the ceiling, then the note.
    const tall = `${base}/board-items/i-tall`;
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-none`, { grading: otherScheme }))).toBe("422 grading_scheme");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-hidden`, { label: "x" }))).toBe("404 item_not_found");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-crew`, { marking: "OFFICIAL" }))).toBe("403 not_your_item");
    expect(code(await ask(w.conduit, w.reader.token, "POST", `${base}/board-items/i-crew/withdraw`))).toBe("403 not_your_item");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-sensitive`, { marking: "OFFICIAL" }))).toBe("409 marking_never_lowered");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", tall, { marking: "SECRET" }))).toBe("409 above_your_clearance");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", `${base}/board-items/i-boards`, { marking: "OFFICIAL-SENSITIVE" }))).toBe("409 link_marking_kept");
    expect(code(await ask(w.conduit, w.reader.token, "PATCH", tall, { _csrf: "t" }))).toBe("422 extra_forbidden body._csrf");
    const noted = await world({ items: ITEMS.map((i) => (i.id === "d-tall" ? { ...i, drawn: { ...(i.drawn as Assertion), source_note: null } } : i)) });
    expect(code(await ask(noted.conduit, noted.reader.token, "PATCH", tall, { label: "y" }))).toBe("422 no_source");
    const promoted = await world({ items: ITEMS.map((i) => (i.id === "d-tall" ? { ...i, promoted: true } : i)) });
    expect(code(await ask(promoted.conduit, promoted.reader.token, "POST", `${tall}/withdraw`))).toBe("409 promoted");
    // A merged drawing is kept read-only, for a change and a withdrawal alike: asked after the author and after a promotion.
    const merged = await world({ items: ITEMS.map((i) => (i.id === "d-tall" || i.id === "d-crew" ? { ...i, merged: true } : i.id === "d-sensitive" ? { ...i, merged: true, promoted: true } : i)) });
    expect(code(await ask(merged.conduit, merged.reader.token, "PATCH", tall, { label: "y" }))).toBe("409 drawing_merged");
    expect(code(await ask(merged.conduit, merged.reader.token, "POST", `${tall}/withdraw`))).toBe("409 drawing_merged");
    expect(code(await ask(merged.conduit, merged.reader.token, "POST", `${base}/board-items/i-crew/withdraw`))).toBe("403 not_your_item");
    expect(code(await ask(merged.conduit, merged.reader.token, "POST", `${base}/board-items/i-sensitive/withdraw`))).toBe("409 promoted");
    expect(merged.conduit.audits).toEqual([]);
    expect(w.conduit.audits).toEqual([]);
    // What passes is carried out once each; the withdrawal names to the reader only the links they may see.
    expect((await ask(w.conduit, w.reader.token, "POST", items, item)).status).toBe(201);
    expect((await ask(w.conduit, w.reader.token, "PATCH", tall, { label: "y" })).status).toBe(200);
    expect(await ask(w.conduit, w.reader.token, "POST", `${tall}/withdraw`)).toEqual({ status: 200, body: { nodes: ["d-tall"], links: ["l-boards", "l-elsewhere"], pictures: [], watches_ended: 3 } });
    expect(w.conduit.audits.map((a) => a.action)).toEqual(["draw_item", "edit_drawn_item", "withdraw_drawn_item"]);
    expect((await ask(w.conduit, w.reader.token, "GET", "/v1/ontology")).status).toBe(200);
    expect((await ask(w.conduit, undefined, "GET", "/v1/ontology")).status).toBe(401);
  });

  describe("BD47: each check is red against the real page or calls with one thing changed", () => {
    it("BD47: the offer's, the write's and the redirect's checks fail for another's item offered, the form passed through, a render on the post", async () => {
      const w = await world();
      const page = (await getAs(w, boardOf())).text;
      const mine = [{ label: "Tall man", item: "i-tall" }, { label: "Lark", item: "i-sensitive" }];
      expect(offeredProblems(page, mine, true)).toEqual([]);
      expect(offeredProblems(page.replace(/(<dl class="board-mine">[\s\S]*?)<\/dl>/, `$1<dt>Night crew</dt><dd><a href="${changeOf("i-crew").replaceAll("&", "&amp;")}">Change</a></dd></dl>`), mine, true)).not.toEqual([]);
      expect(offeredProblems(page.replace("</main>", "<p>i-tall</p></main>"), mine, true)).not.toEqual([]);
      expect(nothingOfferedProblems(page)).not.toEqual([]);
      const res = await addItem(w, "Person", ASHDOWN);
      const real = w.conduit.calls.slice();
      const want = { type: "Person", label: "J. Ashdown", marking: "OFFICIAL", grading: GRADE, source_note: "Gate log, 4 November", properties: { family_name: "Ashdown" }, x: 0.15, y: 0.15 };
      const line = `POST ${base}/boards/b-quay/items`;
      expect(oneWriteProblems(real, line, want, w.reader.token)).toEqual([]);
      const call = real[0] as Call;
      expect(oneWriteProblems([{ ...call, body: JSON.stringify({ ...want, _csrf: w.csrf }) }], line, want, w.reader.token)).not.toEqual([]);
      expect(oneWriteProblems([call, { ...call, method: "GET" }], line, want, w.reader.token)).not.toEqual([]);
      expect(oneWriteProblems([{ ...call, body: JSON.stringify({ ...want, x: 0, y: 0 }) }], line, want, w.reader.token)).not.toEqual([]);
      expect(redirectProblems(res, boardOf())).toEqual([]);
      expect(redirectProblems({ status: 200, headers: {} }, boardOf())).not.toEqual([]);
    });

    it("BD47: the error's check fails for no summary, the words lost, the Conduit's detail, a summary linking to no field", async () => {
      const w = await world();
      const real = (await addItem(w, "Person", { ...ASHDOWN, source_note: "" })).text;
      expect(errorProblems(real, NEEDS_NOTE, { label: "J. Ashdown" }, "add-item")).toEqual([]);
      for (const planted of [
        real.replace('class="govuk-error-summary"', 'class="notice"'),
        real.replace('value="J. Ashdown"', 'value=""'),
        real.replace("</main>", "<p>Value error, give a source note</p></main>"),
        real.replace(/href="#item-note"/, 'href="#nowhere"'),
        real.replace(`>${NEEDS_NOTE}<`, ">Something went wrong<"),
      ]) {
        expect(planted).not.toBe(real);
        expect(errorProblems(planted, NEEDS_NOTE, { label: "J. Ashdown" }, "add-item")).not.toEqual([]);
      }
    });

    it("BD47: a refused change's and withdrawal's checks fail for the fallback sentence, another field, no summary, a link to nothing, the route's words", async () => {
      const w = await world(noNote);
      const changed = await change(w, "i-tall", { label: "Taller man" });
      const changeCheck = (res: { status: number; text: string }): string[] => refusedProblems(res, 422, NEEDS_NOTE, "#change-note", "change", { label: "Taller man" });
      expect(changeCheck(changed)).toEqual([]);
      const promoted = await world(tallAs({ promoted: true }));
      const withdrawn = await postAs(promoted, boardOf(), { _csrf: promoted.csrf, action: "withdraw", item: "i-tall" });
      const withdrawCheck = (res: { status: number; text: string }): string[] => refusedWithdrawalProblems(res, PROMOTED, "i-tall", "Tall man", promoted.csrf);
      expect(withdrawCheck(withdrawn)).toEqual([]);
      const planted: [typeof changeCheck, { status: number; text: string }, string | RegExp, string][] = [
        // What a code with no sentence of its own is said as, at the field it is said at.
        [changeCheck, changed, `href="#change-note">${NEEDS_NOTE}<`, `href="#change-label">${OTHER_REFUSAL}<`],
        [changeCheck, changed, 'href="#change-note"', 'href="#change-label"'],
        [changeCheck, changed, "</main>", "<p>a drawn item needs a source note; a document of the case may be added to it</p></main>"],
        [withdrawCheck, withdrawn, 'class="govuk-error-summary"', 'class="notice"'],
        [withdrawCheck, withdrawn, 'href="#withdraw-it"', 'href="#nowhere"'],
        [withdrawCheck, withdrawn, ' id="withdraw-it"', ""],
        [withdrawCheck, withdrawn, GOES, ""],
        [withdrawCheck, withdrawn, 'name="item" value="i-tall"', 'name="item" value="i-sensitive"'],
        [withdrawCheck, withdrawn, "</main>", "<p>this item has been promoted into a dataset: it is changed only by reverting its promotion</p></main>"],
        [withdrawCheck, withdrawn, /<title>Error: /, "<title>"],
      ];
      for (const [check, real, from, to] of planted) {
        // The apostrophes of the page's words are escaped in what it sends; these plants hold none.
        const text = real.text.replace(from, to);
        expect(text, String(from)).not.toBe(real.text);
        expect(check({ status: real.status, text }), `${String(from)} -> ${to}`).not.toEqual([]);
      }
      expect(changeCheck({ status: 200, text: changed.text })).not.toEqual([]);
      expect(withdrawCheck({ status: 404, text: withdrawn.text })).not.toEqual([]);
    });

    it("BD47: the form's check fails for a field without its label, a radio without one, a button out of the tab order, a script", async () => {
      const w = await world();
      const page = (await getAs(w, addTypeOf("Person"))).text;
      expect(formProblems(page, w.csrf)).toEqual([]);
      for (const planted of [
        page.replace('for="item-label"', 'for="other"'),
        page.replace('for="item-marking"', 'for="other"'),
        // The form's own button, in the main landmark (the layout's sign-out comes first in the page, outside it).
        // (The pack's button since 0.7.5, M4: the first button after the page's heading, below the frame's case bar: batch 8.)
        page.replace(/(<main\b[\s\S]*?<h1\b[\s\S]*?<button type="submit")/, '$1 tabindex="-1"'),
        page.replace(`name="_csrf" value="${w.csrf}">\n<input type="hidden" name="action" value="add-item"`, 'name="_csrf" value="">\n<input type="hidden" name="action" value="add-item"'),
        page.replace("</main>", '<script src="/x.js"></script></main>'),
        page.replace(/<legend\b[^>]*>[\s\S]*?<\/legend>/, ""),
      ]) {
        expect(planted).not.toBe(page);
        expect(formProblems(planted, w.csrf)).not.toEqual([]);
      }
    });

    it("BD47: the refusals' and the withdrawal's checks fail for the markings from the ceiling, the lower ones offered, a withdrawal said alone", async () => {
      const w = await world();
      const form = formFor((await getAs(w, addTypeOf("Person"))).text, "add-item") as Form;
      const ceilingList = { ...form, inner: form.inner.replace("</fieldset>", '<input class="govuk-radios__input" id="item-marking-9" name="marking" type="radio" value="SECRET"><label for="item-marking-9">SECRET</label></fieldset>') };
      expect(radios(ceilingList, "marking").map((r) => r.value)).not.toEqual(radios(form, "marking").map((r) => r.value));
      const notFound = await getAs(w, NOWHERE);
      const cannot = await postAs(await world({ rights: ["investigate"] }), boardOf(), { _csrf: "", action: "withdraw", item: "i-tall" });
      expect(notFoundProblems({ status: 403, text: notFound.text }, notFound)).not.toEqual([]);
      expect(notFoundProblems(cannot, notFound)).not.toEqual([]);
      await postAs(w, boardOf(), { _csrf: w.csrf, action: "withdraw", item: "i-tall" });
      const said = bannerOf((await getAs(w, boardOf())).text) ?? "";
      expect(said).toMatch(/with 2 links/);
      expect("Tall man withdrawn. It is kept in the audit.").not.toBe(said);
      const named = (await world({ deploymentTop: "OFFICIAL" }));
      const above = (await addItem(named, "Person", { ...ASHDOWN, marking: "OFFICIAL-SENSITIVE" })).text;
      expect(errorProblems(above, `You cannot mark it ${ABOVE_DEPLOYMENT}`, {}, "add-item")).toEqual([]);
      expect(errorProblems(above.replace(ABOVE_DEPLOYMENT, "above this deployment's highest marking, OFFICIAL"), `You cannot mark it ${ABOVE_DEPLOYMENT}`, {}, "add-item")).not.toEqual([]);
    });
  });
});
