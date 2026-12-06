/**
 * The case's search panel on the GOV.UK tree, read-only and complete with scripts off (slice GG3a; ADR-152 decisions 1, 3, 4, 5, 6, 7
 * and 12; ADR-149; FUNCTIONS row `search`; scenario SP of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_search_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real route
 * refuses and filters each reader's records before it counts them (`searchConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a result missing, added or re-ordered, a label not the route's node's, a dataset not by its name, the words not kept  -> SP1
 *  - the second page not asked for, a "Next" drawn from anything but `more`                                                -> SP2
 *  - a limited result drawn with no sentence, or the sentence under the table                                             -> SP3
 *  - a count that is not exact said as bare                                                                               -> SP4
 *  - anything the page adds for a reader of lower clearance: a count, a name, a dataset, a date, a second read             -> SP5
 *  - a refused search shown as no results, the words or the filters lost                                                  -> SP6
 *  - no level, another unit, no case, no right to investigate told apart, or told in other words than an unknown path's   -> SP7
 *  - two calls for one search, a call on a first visit, the browser's headers sent on, a write to the page                -> SP8
 *  - a failed read drawn as an empty table or as no results, an ended session not said                                    -> SP9
 *  - a missing required field read as empty                                                                               -> SP10
 *  - a node's identifier anywhere on the page, a dataset's or the case's outside an address                               -> SP11
 *  - the frame's markup without the hooks PL8's attach function reads, a frame control, an inline style                   -> SP12
 *  - PL8 gaining a `search` panel while SP12 still says it has none (its fold, move or resize then reaches this slot)     -> SP12
 *  - a field with no label, a submit button out of the tab order, a skipped heading                                       -> SP13
 *  - a script, a handler, an inline style                                                                                 -> SP14
 *  - a field neither drawn nor named as left out, a left-out field that changes the page                                  -> SP15
 *  - the page in the Default tree, left out of the route list, the page choosing or sorting what the route sent           -> SP16
 * Every planted fault is the real page (or the real view, or the real file) with one thing changed, run through the same function that
 * finds nothing in the real one (SP17, rule 15).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import { TYPOLOGY_LABELS, attachPanelFrame, createPanelFrameStore } from "@ospreyflow/glass-shared";
import type { PanelFrameRoot } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import type * as Stub from "../../server/types/glassShared.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { CENSUS, PAGE_SIZE, REQUIRED, SEARCH_WORDS, readResponse } from "../../server/views/searchWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { FRAME_READS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import {
  DATES_BACKWARDS,
  LIMITED_REASON,
  NOT_A_DATASET,
  NOT_FOUND_CASE,
  TOO_DEEP,
  UNKNOWN_BEARER,
  nodeBody,
  rightRefusal,
  searchConduit,
} from "./searchConduit.js";
import type { Hit, Reader, SearchCase, SearchConduit, SearchConduitOptions } from "./searchConduit.js";
import { closedAddress } from "./pageChecks.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds the declaration the search page added to the
// package's own type, so that a shape the package changes and the stub still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const SEARCH_STUB_CONFORMS_TO_THE_PACKAGE: [Conforms<typeof Real.TYPOLOGY_LABELS, typeof Stub.TYPOLOGY_LABELS>] = [true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/search";
const NOWHERE = "/nothing-is-served-here";

type Params = Record<string, string | string[]>;

/** An address of the page: the case, then what the form sends. */
function pageOf(caseId: string, params: Params = {}): string {
  const query = new URLSearchParams({ case: caseId });
  for (const [key, value] of Object.entries(params)) for (const each of Array.isArray(value) ? value : [value]) query.append(key, each);
  return `${PATH}?${query.toString()}`;
}

/** REQ-013: a date of the filter as the form sends it, its day, month and year (`from-day`, `from-month`, `from-year`, and `to-…`). */
const dated = (end: "from" | "to", day: string, month: string, year: string): Params => ({ [`${end}-day`]: day, [`${end}-month`]: month, [`${end}-year`]: year });
const DATE_FIELDS = ["from-day", "from-month", "from-year", "to-day", "to-month", "to-year"];

// ------------------------------------------------------------------------------------------------ the world

const conduits: SearchConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
const TYPOLOGY = Object.keys(TYPOLOGY_LABELS)[0] as string;

const hit = (over: Partial<Hit> & Pick<Hit, "records" | "type">): Hit => ({
  band: "name_words",
  why: "Every word of the name",
  field: null,
  date: null,
  datasets: ["ds-quay"],
  clearance: 1,
  terms: ["kestrel"],
  ...over,
});

/** Five results in an order no sort gives: not by label, type or date, either way. */
const FIVE: Hit[] = [
  hit({ records: [{ id: "nd-7f3a-vessel", type: "Organisation", properties: { name: "Kestrel Holdings", org_ref: "ORG-1" } }], type: "Organisation", field: "Name" }),
  hit({
    // Two records the case reads as one entity: one result, named from its first.
    records: [
      { id: "nd-1c9e-person", type: "Person", properties: { family_name: "Ashdown", given_names: "Robin" } },
      { id: "nd-8b2d-second", type: "Person", properties: { family_name: "Zzz", given_names: "Second record" } },
    ],
    type: "Person",
    band: "name_sounds",
    why: "Sounds like 'kestrel'",
    field: "Family name",
    date: "2026-03-01",
    datasets: ["ds-quay", "ds-gate"],
  }),
  hit({
    records: [{ id: "nd-0aa1-memo", type: "Document", properties: { title: "Harbour memo" } }],
    type: "Document",
    band: "mention_phrase",
    why: "Mentions the phrase",
    passage: [
      { text: "seen with ", match: false },
      { text: "Kestrel", match: true },
      { text: " at the <b>quay</b>", match: false },
    ],
    date: "2026-01-05",
    datasets: ["ds-gate"],
  }),
  hit({ records: [{ id: "nd-5d44-alert", type: "Alert", properties: { typology: TYPOLOGY } }], type: "Alert", date: "2026-02-02", datasets: ["ds-layer"] }),
  hit({ records: [{ id: "nd-9e0f-bare", type: "Device", properties: {} }], type: "Device", datasets: ["ds-quay", "ds-layer"] }),
];

/** Twenty-three results, so there is a second page; named downwards, so a sort by name would show. */
const MANY: Hit[] = Array.from({ length: 23 }, (_, i) =>
  hit({
    records: [{ id: `nd-berth-${String(i)}`, type: "Organisation", properties: { name: `Berth operator ${String(40 - i)}` } }],
    type: "Organisation",
    date: "2026-04-01",
    terms: ["berth"],
  }),
);

/** The leak test's world, in small: hidden records made to look like visible ones (the same names, words in text, a later date, a
 * group of their own and a dataset only they are in), above the lower reader's clearance. */
const SEEN: Hit[] = [
  hit({ records: [{ id: "nd-smythe", type: "Person", properties: { family_name: "Smythe", given_names: "John" } }], type: "Person", date: "2026-01-05", terms: ["smyth"] }),
  hit({ records: [{ id: "nd-smyth-co", type: "Organisation", properties: { name: "Smythe Shipping" } }], type: "Organisation", terms: ["smyth"] }),
];
const HIDDEN: Hit[] = [
  hit({ records: [{ id: "nd-hidden-smythe", type: "Person", properties: { family_name: "Smythe", given_names: "Hidden" } }], type: "Person", date: "2026-09-09", clearance: 2, datasets: ["ds-gate"], terms: ["smyth"] }),
  hit({
    records: [{ id: "nd-hidden-memo", type: "Document", properties: { title: "Withheld note on Smythe" } }],
    type: "Document",
    passage: [{ text: "Smythe", match: true }],
    clearance: 2,
    datasets: ["ds-gate"],
    terms: ["smyth"],
  }),
];
const LEAK_ORDER: Hit[] = [HIDDEN[0] as Hit, SEEN[0] as Hit, HIDDEN[1] as Hit, SEEN[1] as Hit];

const DATASETS = [
  { id: "ds-quay", name: "Quay ledger" },
  { id: "ds-gate", name: "Gate camera log" },
];
const caseOf = (id: string, hits: Hit[], owning_unit = UNIT): SearchCase => ({ id, owning_unit, datasets: DATASETS, unnamed: ["ds-layer"], hits });
const CASES: SearchCase[] = [caseOf("c-harbour", FIVE), caseOf("c-many", MANY), caseOf("c-leak", LEAK_ORDER), caseOf("c-elsewhere", FIVE, "other-unit"), caseOf("c-unshared", FIVE)];
const LEVELS: Reader["levels"] = { "c-harbour": "author", "c-many": "viewer", "c-leak": "viewer", "c-elsewhere": "author" };

interface World {
  app: Express;
  conduit: SearchConduit;
  reader: Reader;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<SearchConduitOptions, "readers">> {
  rights?: string[];
  clearance?: number;
  tree?: "govuk";
  conduitUrl?: string;
  unknownBearer?: boolean;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: LEVELS, clearance: options.clearance ?? 1 };
  const { rights: _r, clearance: _k, tree: _t, conduitUrl: _c, unknownBearer: _u, ...answers } = options;
  const conduit = await searchConduit({ readers: options.unknownBearer === true ? [] : [reader], cases: options.cases ?? CASES, ...answers });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: options.tree ?? "govuk",
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, reader, cookie, csrf: csrfFromPage(home.text) };
}

const rawGet = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** GG2f1b: each hit's *Add to the case's graph* form, for an Editor, taken out of a page before SP's own readers look at it: its form, its
 * call (the case list's level read) and its words are `graph-seed.test.ts`'s (GW126 to GW136, SP18), which holds them exactly. */
const withoutAdds = (html: string): string => html.replace(/<form method="post" action="[^"]*" class="search-add">[\s\S]*?<\/form>/g, "");
const LEVEL_READ = "GET /v1/investigations";
/** A page as SP's readers read it: with each hit's add form set aside (above). */
async function getAs(w: World, path: string): Promise<{ status: number; text: string; headers: Record<string, string> }> {
  const res = await rawGet(w, path);
  return { status: res.status, text: withoutAdds(res.text), headers: res.headers as Record<string, string> };
}
const calls = (c: SearchConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`).filter((call) => call !== LEVEL_READ);
const searchCall = (id: string): string => `POST /v1/investigations/${encodeURIComponent(id)}/search`;
const sentTo = (c: SearchConduit): unknown => JSON.parse(c.calls[0]?.body ?? "null") as unknown;

/** `n` datasets that are no case's, as an address would name them. The route's model takes at most 200 (`SearchFilters.datasets`). */
const manyDatasets = (n: number): string[] => Array.from({ length: n }, (_, i) => `ds-many-${String(i + 1).padStart(3, "0")}`);

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => unescape(textOf(mainOf(html)));

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: unescape(textOf(m[3] as string)) }));

interface Row {
  head: string;
  cells: string[];
}

function tableOf(html: string): { caption: string; columns: string[]; rows: Row[] } | undefined {
  const found = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(mainOf(html));
  if (!found) return undefined;
  const inner = found[1] as string;
  const caption = unescape(textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""));
  const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
  const allColumns = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => unescape(textOf(m[1] as string)));
  // FE5 (R97): How are these connected?'s Choose box is each row's first cell when results are drawn, its column header said to a screen
  // reader alone; the result's name stays the row's header (`search-connect.test.ts` CN1 holds the box itself). Set aside here, so
  // every other check reads the row as before.
  const chooses = allColumns[0] === "Choose";
  const columns = chooses ? allColumns.slice(1) : allColumns;
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
  const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => {
    const all = [...(row[1] as string).matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/g)].map((c) => unescape(textOf(c[2] as string)));
    const cells = chooses ? all.slice(1) : all;
    return { head: cells[0] ?? "", cells: cells.slice(1) };
  });
  return { caption, columns, rows };
}

const labelsOf = (html: string): string[] => tableOf(html)?.rows.map((r) => r.head) ?? [];

interface Field {
  tag: string;
  attrs: string;
  name: string;
  type: string;
  value: string;
  checked: boolean;
  id: string;
  label: string;
}

/** The search form's controls, each with its label's words. */
function fieldsOf(html: string): Field[] {
  const main = mainOf(html);
  const labels = new Map([...main.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)].map((m) => [attr(m[1] as string, "for") ?? "", unescape(textOf(m[2] as string))]));
  return [...main.matchAll(/<(input|select|textarea|button)\b([^>]*)>/g)].map((m) => {
    const attrs = m[2] as string;
    const id = attr(attrs, "id") ?? "";
    return {
      tag: m[1] as string,
      attrs,
      name: attr(attrs, "name") ?? "",
      type: attr(attrs, "type") ?? "",
      value: unescape(attr(attrs, "value") ?? ""),
      checked: /\schecked\b/.test(attrs),
      id,
      label: labels.get(id) ?? "",
    };
  });
}
/** FE5 (R97): How are these connected?'s own GET form and each row's Choose cell, held by `search-connect.test.ts` (CN1 to CN3), set
 * aside so the checks here read the search form alone, as the Add forms are (GG2f1b). Only that form, by its id, and only a cell that is
 * a `choose` box and nothing else. */
const withoutConnect = (html: string): string =>
  html
    .replace(/<form method="get" action="\/cases\/search" id="search-connect"[^>]*>[\s\S]*?<\/form>/g, "")
    .replace(/<td\b[^>]*>\s*<div class="govuk-checkboxes govuk-checkboxes--small"[^>]*><div class="govuk-checkboxes__item"><input\b[^>]*\sname="choose"[^>]*><label\b[^>]*>[\s\S]*?<\/label><\/div><\/div>\s*<\/td>/g, "");
const named = (html: string, name: string): Field[] => fieldsOf(withoutConnect(html)).filter((f) => f.name === name);
const wordsKept = (html: string): string | undefined => named(html, "q")[0]?.value;
const optionsOf = (html: string, name: string): { value: string; checked: boolean; label: string }[] =>
  named(html, name).map(({ value, checked, label }) => ({ value, checked, label }));

const linkTo = (html: string, text: string): string | undefined => {
  for (const m of mainOf(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    if (unescape(textOf(m[2] as string)) === text) return unescape(attr(m[1] as string, "href") ?? "");
  }
  return undefined;
};

// ------------------------------------------------------------------------------------------------ the checks

const LABELS_OF_FIVE = ["Kestrel Holdings", "Ashdown, Robin", "Harbour memo", `${TYPOLOGY_LABELS[TYPOLOGY] as string} alert`, "No name"];
/** The five rows as the page must draw them: written out here, never worked out by the page's own code. */
const ROWS_OF_FIVE: Row[] = [
  { head: LABELS_OF_FIVE[0] as string, cells: ["Organisation", "Every word of the name (Name)", "No passage", "No date", "Quay ledger"] },
  { head: LABELS_OF_FIVE[1] as string, cells: ["Person", "Sounds like 'kestrel' (Family name)", "No passage", "2026-03-01", "Quay ledger Gate camera log"] },
  { head: LABELS_OF_FIVE[2] as string, cells: ["Document", "Mentions the phrase", "seen with Kestrel at the <b>quay</b>", "2026-01-05", "Gate camera log"] },
  { head: LABELS_OF_FIVE[3] as string, cells: ["Alert", "Every word of the name", "No passage", "2026-02-02", "A dataset not named here"] },
  { head: LABELS_OF_FIVE[4] as string, cells: ["Device", "Every word of the name", "No passage", "No date", "Quay ledger A dataset not named here"] },
];
const COLUMNS = ["Result", "Type", "Why it matched", "Passage", "Date", "Datasets"];

function resultsProblems(html: string, query: string, want: Row[]): string[] {
  const table = tableOf(html);
  if (!table) return ["there is no table of results"];
  const found: string[] = [];
  if (table.caption !== `Results for ‘${query}’`) found.push(`the caption is ${JSON.stringify(table.caption)}`);
  if (JSON.stringify(table.columns) !== JSON.stringify(COLUMNS)) found.push(`the columns are ${JSON.stringify(table.columns)}`);
  if (table.rows.length !== want.length) found.push(`${table.rows.length} rows were drawn for ${want.length} results`);
  want.forEach((row, i) => {
    if (JSON.stringify(table.rows[i]) !== JSON.stringify(row)) found.push(`row ${i} is ${JSON.stringify(table.rows[i])}, not ${JSON.stringify(row)}`);
  });
  if (wordsKept(html) !== query) found.push(`the form keeps ${JSON.stringify(wordsKept(html))}, not the words searched for`);
  return found;
}

/** "Next page" exactly while `more`, "Previous page" exactly past the first. */
function pagerProblems(html: string, page: number, more: boolean): string[] {
  const found: string[] = [];
  if ((linkTo(html, "Next page") !== undefined) !== more) found.push(`"Next page" is ${more ? "missing though more is true" : "drawn though more is false"}`);
  if ((linkTo(html, "Previous page") !== undefined) !== page > 1) found.push(`"Previous page" is wrong on page ${page}`);
  return found;
}

function limitedProblems(html: string, reason: string): string[] {
  const main = unescape(mainOf(html));
  const at = main.indexOf(reason);
  if (at === -1) return ["the limited reason is not on the page"];
  if (!mainText(html).includes(`${SEARCH_WORDS.limited} ${reason}`)) return ["the result is not said to be limited"];
  const table = main.indexOf("<table");
  return table !== -1 && at > table ? ["the limited reason is under the table"] : [];
}

/** Every count on the page of an inexact search is said "about", and none of an exact one. */
function countProblems(html: string, exact: boolean, total: string, counted: string[]): string[] {
  const text = mainText(html);
  const found: string[] = [];
  if (!text.includes(`Found ${exact ? "" : "about "}${total}`)) found.push(`the total is not said as ${exact ? total : `about ${total}`}`);
  if (exact && /\babout \d/.test(text)) found.push("an exact count is said as about");
  for (const label of optionsOf(html, "group").concat(optionsOf(html, "dataset")).map((o) => o.label)) {
    const count = /\((about )?[\d,]+\)$/.exec(label);
    if (count && (count[1] !== undefined) === exact) found.push(`the count in ${JSON.stringify(label)} is wrong for counts_exact ${String(exact)}`);
  }
  for (const label of counted) {
    if (!optionsOf(html, "group").concat(optionsOf(html, "dataset")).some((o) => o.label === label)) found.push(`no option reads ${JSON.stringify(label)}`);
  }
  return found;
}

/** A refused search: said in the error summary (GOV.UK's pattern) with a link to the field, and never as a result. */
function errorProblems(html: string, message: string, field: string): string[] {
  const main = mainOf(html);
  const found: string[] = [];
  const summary = /<div class="govuk-error-summary"[^>]*>\s*<div role="alert">([\s\S]*?)<\/ul>/.exec(main)?.[1] ?? "";
  if (!unescape(textOf(summary)).includes("There is a problem")) found.push("there is no error summary");
  if (!summary.includes(`<a href="#${field}">`) || !unescape(textOf(summary)).includes(message)) found.push(`the summary does not say ${JSON.stringify(message)} with a link to #${field}`);
  // The words' box is the frame's Search since the governing prototype (6 December 2026): it is on the page, not in the main landmark.
  if (!new RegExp(`\\sid="${field}"`).test(field === "case-bar-q" ? strip(html) : main)) found.push(`nothing on the page has the id ${field}`);
  if (/<table\b/.test(main)) found.push("a refused search draws a table");
  if (mainText(html).includes(SEARCH_WORDS.none) || /Found (about )?\d/.test(mainText(html))) found.push("a refused search is said as a result");
  if (!/<title>Error: /.test(html)) found.push("the title does not say there is an error");
  return found;
}

/** What the refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : ["the refusal is not the page of a path nothing serves"];

const callProblems = (made: string[], want: string[]): string[] => (JSON.stringify(made) === JSON.stringify(want) ? [] : [`the page asked ${JSON.stringify(made)}, not ${JSON.stringify(want)}`]);

function failedProblems(html: string): string[] {
  const found: string[] = [];
  if (!/<p role="alert">[^<]*could not be read/.test(mainOf(html))) found.push("the failure is not said as an alert");
  if (/<table|<th\b|<caption/.test(mainOf(html))) found.push("a failed read draws a table or part of one");
  if (mainText(html).includes(SEARCH_WORDS.none) || /Found (about )?\d/.test(mainText(html))) found.push("a failed read is said as a result");
  return found;
}

/** No node's identifier anywhere. A dataset's or the case's only in an address: a link's, or what the form sends as the next one. */
function idProblems(html: string, nodeIds: string[], addressIds: string[]): string[] {
  // FE5 (R97): a result's Choose box holds its item's id as its value, which leaves the page only as the graph's address
  // (`/cases/graph?…&choose=<id>`, `server/searchConnect.ts`), as an Editor's Add form already held it (GG2f1b). So an item's id may be
  // in a `choose` box's value and nowhere else: never in a cell, a word or any other field.
  const unchosen = html.replace(/<input\b[^>]*>/g, (tag) => (/\sname="choose"/.test(tag) && /\stype="checkbox"/.test(tag) ? tag.replace(/\svalue="[^"]*"/, "") : tag));
  const found = nodeIds.filter((id) => unchosen.includes(id)).map((id) => `the page holds the record's identifier ${id}`);
  const outside = strip(html)
    .replace(/<a\b[^>]*>/g, (tag) => tag.replace(/\shref="[^"]*"/, ""))
    .replace(/<input\b[^>]*>/g, (tag) => (/\sname="(?:case|dataset)"/.test(tag) ? tag.replace(/\svalue="[^"]*"/, "").replace(/\s(?:id|name)="[^"]*"/g, "") : tag));
  for (const id of addressIds) if (outside.includes(id)) found.push(`the identifier ${id} is on the page outside an address`);
  return found;
}

// ------------------------------------------------------------------------------------------------ the frame's markup

interface Written {
  element: El;
  what: string;
  value: string;
}

/** The little of an element `attachPanelFrame` reads (`PanelFrameElement`), made from the page's own markup, writing down every write. */
class El {
  children: El[] = [];
  parent: El | null = null;
  constructor(
    readonly tag: string,
    readonly attrs: Map<string, string>,
    readonly written: Written[],
  ) {}
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.written.push({ element: this, what: name, value });
    this.attrs.set(name, value);
  }
  get hidden(): boolean {
    return this.attrs.has("hidden");
  }
  set hidden(value: boolean) {
    this.written.push({ element: this, what: "hidden", value: String(value) });
    if (value) this.attrs.set("hidden", "");
    else this.attrs.delete("hidden");
  }
  classList = {
    toggle: (name: string, force?: boolean): boolean => {
      this.written.push({ element: this, what: `class ${name}`, value: String(force) });
      return force === true;
    },
  };
  private matches(selector: string): boolean {
    const m = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (!m) throw new Error(`the stand-in does not read the selector ${selector}`);
    return this.attrs.has(m[1] as string) && (m[2] === undefined || this.attrs.get(m[1] as string) === m[2]);
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parent?.closest(selector) ?? null);
  }
  contains(other: El | null): boolean {
    return other !== null && (other === this || this.contains(other.parent));
  }
  append(...nodes: El[]): void {
    this.written.push({ element: this, what: "append", value: String(nodes.length) });
  }
  querySelectorAll(selector: string): El[] {
    return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

const VOID = new Set(["input", "br", "meta", "link", "hr", "img"]);

function treeOf(html: string): { root: El; written: Written[] } {
  const written: Written[] = [];
  const root = new El("main", new Map(), written);
  let at = root;
  for (const m of mainOf(html).matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const [, closing, tag = "", rest = ""] = m;
    if (closing === "/") {
      at = at.parent ?? root;
      continue;
    }
    const attrs = new Map([...rest.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map((a) => [a[1] as string, a[2] ?? ""]));
    const element = new El(tag, attrs, written);
    element.parent = at;
    at.children.push(element);
    if (!VOID.has(tag)) at = element;
  }
  return { root, written };
}

/** The scripts-off frame: the side frame in its normal state holding the one search slot, open, its header and body, no control. */
function frameProblems(html: string): string[] {
  const found: string[] = [];
  const { root, written } = treeOf(html);
  const frames = root.querySelectorAll('[data-panel-frame="side"]');
  if (frames.length !== 1) return [`the page has ${frames.length} side frames, not one`];
  const frame = frames[0] as El;
  if (frame.getAttribute("data-panel-mode") !== "normal") found.push("the frame is not in its normal state");
  const slots = frame.querySelectorAll('[data-panel-slot="search"]');
  if (slots.length !== 1) return [...found, `the frame has ${slots.length} search slots, not one`];
  const slot = slots[0] as El;
  if (slot.getAttribute("data-id") !== "search") found.push('the slot has no data-id="search"');
  if (slot.getAttribute("data-folded") !== "false") found.push("the panel is not open");
  const header = slot.querySelectorAll('[data-panel-header="search"]')[0];
  if (!header || header.querySelectorAll("[data-panel-body]").length > 0 || !header.children.some((c) => c.tag === "h1")) found.push("the panel has no header holding its heading");
  const body = slot.querySelectorAll('[data-panel-body="search"]')[0];
  if (!body) return [...found, "the panel has no body"];
  if (body.hidden) found.push("the panel's body is hidden");
  if (!body.children.some(function holds(c: El): boolean { return c.tag === "form" || c.children.some(holds); })) found.push("the panel's body does not hold the search form");
  if (root.querySelectorAll("[data-action]").length + root.querySelectorAll("[data-sash]").length > 0) found.push("the page draws a frame control");
  if (/\sstyle\s*=/i.test(html)) found.push("an inline style attribute");
  return [...found, ...attachProblems(html)];
}

/**
 * What PL8's own attach function does with the page's own markup: it reaches the frame, the slot and the body by their hooks (it
 * draws on each), and what it draws there for a new store is what the server wrote. **It does not show that PL8 knows this panel**:
 * for an id it does not know it draws open and shown whatever the slot is called (`pl8Problems` pins that `search` is such an id),
 * so the slot's name is held by `frameProblems`' own look at the markup and by nothing here.
 */
function attachProblems(html: string): string[] {
  const { root, written } = treeOf(html);
  // What the server wrote on each element, kept before the attach writes over it.
  const elements = (from: El): El[] => from.children.flatMap((child) => [child, ...elements(child)]);
  const wrote = new Map(elements(root).map((element) => [element, new Map(element.attrs)]));
  const store = createPanelFrameStore({ viewport: () => ({ windowHeight: 900, workWidth: 1400 }) });
  const detach = attachPanelFrame(root as unknown as PanelFrameRoot, store);
  detach();
  store.destroy();
  const found: string[] = [];
  const mode = written.find((w) => w.what === "data-panel-mode");
  if (!mode) found.push("PL8's attach finds no frame to draw on");
  else if (wrote.get(mode.element)?.get("data-panel-mode") !== mode.value) found.push("PL8's attach draws another mode than the page wrote");
  const fold = written.find((w) => w.what === "data-folded");
  if (!fold) found.push("PL8's attach finds no slot to draw on");
  else if (wrote.get(fold.element)?.get("data-folded") !== fold.value) found.push("PL8's attach draws another fold than the page wrote");
  const shown = written.find((w) => w.what === "hidden");
  if (!shown) found.push("PL8's attach finds no body to draw on");
  else if (String(wrote.get(shown.element)?.has("hidden") ?? false) !== shown.value) found.push("PL8's attach draws the body otherwise than the page wrote");
  return found;
}

/** What PL8's store holds and does for a panel of this id. For one it does not know: no place in its order, and no fold. */
function pl8Problems(id: string): string[] {
  const store = createPanelFrameStore({ viewport: () => ({ windowHeight: 900, workWidth: 1400 }) });
  const found: string[] = [];
  if ((store.getState().order as string[]).includes(id)) found.push(`PL8's order holds a ${id} panel`);
  const before = JSON.stringify(store.getState().folded);
  store.actions.toggleFold(id as Parameters<typeof store.actions.toggleFold>[0]);
  if (JSON.stringify(store.getState().folded) !== before) found.push(`PL8 folds a ${id} panel`);
  store.destroy();
  return found;
}

/** Every fault in the page's structure and form that a keyboard or a screen reader would meet (SP13). */
function formProblems(html: string): string[] {
  // Each hit's Add to the case's graph (GG2f1b) is a form of its own, held by `graph-seed.test.ts`; the search form is held here.
  html = withoutConnect(html.replace(/<form method="post" action="[^"]*" class="search-add">[\s\S]*?<\/form>/g, ""));
  const page = strip(html);
  const main = mainOf(html);
  const found: string[] = [];
  const forms = [...main.matchAll(/<form\b([^>]*)>/g)].map((f) => `${attr(f[1] as string, "method") ?? ""} ${attr(f[1] as string, "action") ?? ""}`);
  if (JSON.stringify(forms) !== JSON.stringify([`get ${PATH}`])) found.push(`the main landmark's forms are ${JSON.stringify(forms)}, not one GET to the page`);
  const fields = fieldsOf(html);
  if (named(html, "case").length !== 1 || named(html, "case")[0]?.type !== "hidden") found.push("the case is not one hidden field");
  for (const field of fields) {
    if (field.tag === "input" && field.type !== "hidden" && field.label === "") found.push(`the field ${field.name} has no label`);
    if (/\stabindex=/.test(field.attrs)) found.push(`the field ${field.name || field.tag} sets a tab stop of its own`);
    if (/\sdisabled\b/.test(field.attrs)) found.push(`the field ${field.name || field.tag} is disabled`);
    if (/\smaxlength=/.test(field.attrs)) found.push(`the field ${field.name} cuts what is typed`);
    if (field.name === "page" || field.name === "_csrf") found.push(`the search form sends ${field.name}`);
  }
  const buttons = fields.filter((f) => f.tag === "button");
  if (buttons.length !== 1 || buttons[0]?.type !== "submit") found.push("the form has not exactly one submit button");
  const h = headings(main);
  if (h.filter((x) => x.level === 1).length !== 1) found.push("the main landmark has not exactly one heading of the first level");
  h.forEach((x, i) => {
    if (x.level > (h[i - 1]?.level ?? 0) + 1) found.push(`the heading ${JSON.stringify(x.text)} skips a level`);
  });
  const first = /<(a|button|input)\b([^>]*)>([\s\S]*?)<\/\1>/.exec(page);
  if (first?.[1] !== "a" || attr(first[2] as string, "href") !== "#main") found.push("the first stop is not the skip link");
  for (const t of main.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const inner = t[1] as string;
    if (textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? "") === "") found.push("a table has no caption");
    const heads = [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b([^>]*)>/g)];
    if (heads.length === 0 || heads.some((c) => attr(c[1] as string, "scope") !== "col")) found.push('a column header is not a th scope="col"');
    const rows = [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)];
    if (rows.length === 0) found.push("a table has no row");
    for (const row of rows) if (!/^\s*<th\b[^>]*\sscope="row"/.test(row[1] as string)) found.push('a row does not start with a th scope="row"');
  }
  return found;
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order (SP14). */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) {
    if (attr(s[1] as string, "type") !== "application/json") found.push(`a script element that is not a data block: <script${s[1] as string}>`);
  }
  if (/<[^>]*\son[a-z]+\s*=\s*"/i.test(page)) found.push("an event-handler attribute");
  if (/<[^>]*\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  if (/<style\b/i.test(page)) found.push("a style element");
  if (/href="\s*javascript:/i.test(page)) found.push("a javascript: address");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

// ------------------------------------------------------------------------------------------------ the bodies, for the census and the reader

const censusNode = (id: string, name: string): Record<string, unknown> => nodeBody({ id, type: "Organisation", properties: { name } }, ["ds-quay"]);

function censusBody(): Record<string, unknown> {
  return {
    nodes: [censusNode("n-one", "Kestrel Holdings"), censusNode("n-two", "Spare Wharf")],
    query: "kestrel",
    source: "index",
    limited: true,
    limited_reason: "A reason for the census.",
    total: 5,
    counts_exact: true,
    groups: [{ key: "Organisation", label: "Organisations", count: 3 }],
    filters: { datasets: [{ id: "ds-quay", name: "Quay ledger", count: 3 }], dates: { earliest: "2026-01-05", latest: "2026-03-01" } },
    page: 1,
    page_size: 20,
    more: false,
    results: [
      {
        node_ids: ["n-one"],
        type: "Organisation",
        match: { band: "name_words", why: "Every word of the name", field: "Name" },
        passage: [{ text: "Kestrel", match: true }],
        date: "2026-03-01",
        datasets: ["ds-quay"],
        is_document: false,
      },
    ],
  };
}

/** A different valid value for each field of each model: a drawn field must change the page with it, a left-out field must not. */
const OTHER: Record<string, Record<string, unknown>> = {
  SearchPageResponse: {
    nodes: [censusNode("n-one", "Renamed Holdings"), censusNode("n-two", "Spare Wharf")],
    query: "wharf",
    source: "fallback",
    limited: false,
    limited_reason: "Another reason.",
    total: 99,
    counts_exact: false,
    groups: [{ key: "Person", label: "People", count: 1 }],
    filters: { datasets: [], dates: null },
    page: 2,
    page_size: 7,
    more: true,
    results: [],
  },
  SearchResult: {
    node_ids: ["n-two"],
    type: "Person",
    match: { band: "name_exact", why: "Exact name", field: null },
    passage: [],
    date: "2025-01-01",
    datasets: ["ds-unknown"],
    is_document: true,
  },
  SearchMatch: { band: "name_exact", why: "Exact name", field: "Registration" },
  PassagePart: { text: "Wharf", match: false },
  SearchGroup: { key: "Vessel", label: "Vessels", count: 8 },
  OfferedFilters: { datasets: [], dates: null },
  DatasetFilter: { id: "ds-renamed", name: "Renamed ledger", count: 9 },
  DateSpan: { earliest: "2025-05-05", latest: "2027-07-07" },
  Node: {
    id: "n-renamed",
    type: "Alert",
    properties: { name: "Renamed Holdings" },
    provenance: { state: "inferred" },
    handling: { classification: "SECRET" },
    resolution: { cluster_id: "cluster-nine" },
    audit: { created_by: "someone-else" },
    datasets: ["ds-another"],
  },
};

/** The body with one field of one model changed (or removed, `value` undefined): the first of each list. */
function withField(model: string, field: string, value: unknown): Record<string, unknown> {
  const body = censusBody();
  const first = (list: unknown): Record<string, unknown> => (list as Record<string, unknown>[])[0] as Record<string, unknown>;
  const filters = body["filters"] as Record<string, unknown>;
  const targets: Record<string, () => Record<string, unknown>> = {
    SearchPageResponse: () => body,
    SearchResult: () => first(body["results"]),
    SearchMatch: () => first(body["results"])["match"] as Record<string, unknown>,
    PassagePart: () => first(first(body["results"])["passage"]),
    SearchGroup: () => first(body["groups"]),
    OfferedFilters: () => filters,
    DatasetFilter: () => first(filters["datasets"]),
    DateSpan: () => filters["dates"] as Record<string, unknown>,
    Node: () => first(body["nodes"]),
  };
  const target = (targets[model] as () => Record<string, unknown>)();
  if (value === undefined) delete target[field];
  else target[field] = value;
  return body;
}

/** The page as the real service draws it from this body (the fixture serves it through its real refusals). */
async function drawn(body: unknown): Promise<{ status: number; main: string; text: string }> {
  const w = await world({ answer: { status: 200, body } });
  const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
  return { status: res.status, main: mainOf(res.text), text: res.text };
}

type Census = Record<string, { readonly drawn: readonly string[]; readonly left: readonly string[] }>;

async function censusProblems(census: Census): Promise<string[]> {
  const found: string[] = [];
  const base = await drawn(censusBody());
  if (base.status !== 200) return [`the page answered ${base.status}`];
  for (const [model, { drawn: drawnFields, left }] of Object.entries(census)) {
    const fields = [...drawnFields, ...left];
    if (JSON.stringify(Object.keys(OTHER[model] ?? {}).sort()) !== JSON.stringify([...fields].sort())) found.push(`the census of ${model} is not the fields the test can change`);
    for (const field of fields) {
      const moved = (await drawn(withField(model, field, (OTHER[model] as Record<string, unknown>)[field]))).main !== base.main;
      if (drawnFields.includes(field) && !moved) found.push(`${model}.${field} is drawn but changes nothing`);
      if (!drawnFields.includes(field) && moved) found.push(`${model}.${field} is left out but changes the page`);
    }
  }
  return found;
}

// ------------------------------------------------------------------------------------------------ the sources

const SOURCES = ["server/search.ts", "server/views/searchWords.ts", "views/search.njk"];
const sourcesOfThePage = (): { name: string; text: string }[] => SOURCES.map((name) => ({ name, text: read(PAGES_DIR, name) }));
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{#[\s\S]*?#\}/gm, "");
/** The page does not choose what is drawn: no call in its code removes, cuts, sorts or turns a result round (decision 5, rule 3). */
const CHOOSING = /\.(?:filter|slice|splice|sort|toSorted|reverse|toReversed|shift|pop)\s*\(|\b(?:continue|break)\s*;|\|\s*(?:sort|reverse|first|last|batch|slice|reject|select|selectattr|rejectattr|truncate)\b/;
const choosingProblems = (sources: { name: string; text: string }[]): string[] =>
  sources.filter((s) => CHOOSING.test(withoutComments(s.text))).map((s) => `${s.name} chooses what is drawn: ${CHOOSING.exec(withoutComments(s.text))?.[0] ?? ""}`);
const AMERICAN = /\b(?:color|colors|organization|organizations|center|centers|authorize|authorized|behavior|license|licenses|analyze|favorite|catalog)\b/i;

// ------------------------------------------------------------------------------------------------ the cases

describe("the case's search panel on the GOV.UK tree (scenario SP)", () => {
  it("SP1: five results are a table in the route's order, each named from its node, with type, match, passage, date and datasets by name, the words kept", async () => {
    const w = await world();
    const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
    expect(res.status).toBe(200);
    expect(resultsProblems(res.text, "kestrel", ROWS_OF_FIVE)).toEqual([]);
    // The matched part of a passage is marked, and what a record holds is text, never markup.
    expect(mainOf(res.text)).toContain("<mark>Kestrel</mark>");
    expect(mainOf(res.text)).not.toContain("<b>quay</b>");
    // A merged result is one row, named from its first record.
    expect(res.text).not.toContain("Second record");
    expect(mainText(res.text)).toContain("Found 5 results.");
    expect(mainText(res.text)).toContain("The matches are dated from 2026-01-05 to 2026-03-01.");
    expect(sentTo(w.conduit)).toEqual({ query: "kestrel", group: null, filters: {}, page: 1, page_size: PAGE_SIZE });
    expect(PAGE_SIZE).toBe(20);
    // The form offers what the route offers: its groups and its datasets, in its order, with its counts.
    expect(optionsOf(res.text, "group")).toEqual([
      { value: "", checked: true, label: "All (5)" },
      { value: "Alert", checked: false, label: "Alerts (1)" },
      { value: "Device", checked: false, label: "Devices (1)" },
      { value: "Document", checked: false, label: "Documents (1)" },
      { value: "Organisation", checked: false, label: "Organisations (1)" },
      { value: "Person", checked: false, label: "People (1)" },
    ]);
    expect(optionsOf(res.text, "dataset")).toEqual([
      { value: "ds-quay", checked: false, label: "Quay ledger (3)" },
      { value: "ds-gate", checked: false, label: "Gate camera log (2)" },
    ]);
  });

  it("SP1: a record with no family name, name or title is named by its normalised value, else by what identifies it, never as No name", async () => {
    // The last steps of the React canvas's chain (`labelChoices.ts`, `defaultLabel`): each record holds the one property that names it.
    const nameless: Hit[] = [
      hit({ records: [{ id: "nd-3b70-address", type: "Address", properties: { value_normalised: "12 quay road" } }], type: "Address" }),
      hit({ records: [{ id: "nd-6a2f-handset", type: "Device", properties: { imei: "356000000000001" } }], type: "Device" }),
    ];
    const w = await world({ cases: [caseOf("c-harbour", nameless)] });
    const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
    expect(res.status).toBe(200);
    expect(labelsOf(res.text)).toEqual(["12 quay road", "356000000000001"]);
  });

  it("SP1: the group, the datasets and the dates are sent to the route and kept in the form", async () => {
    const w = await world();
    // REQ-013: each date as the form sends it, a day, a month and a year; the route is sent the one date it always was.
    const dates = { "from-day": "1", "from-month": "1", "from-year": "2026", "to-day": "31", "to-month": "12", "to-year": "2026" };
    const res = await getAs(w, pageOf("c-harbour", { q: "kestrel", group: "Person", dataset: ["ds-gate", "ds-quay"], ...dates }));
    expect(res.status).toBe(200);
    expect(sentTo(w.conduit)).toEqual({ query: "kestrel", group: "Person", filters: { datasets: ["ds-gate", "ds-quay"], date_from: "2026-01-01", date_to: "2026-12-31" }, page: 1, page_size: PAGE_SIZE });
    expect(labelsOf(res.text)).toEqual(["Ashdown, Robin"]);
    expect(optionsOf(res.text, "group").filter((o) => o.checked).map((o) => o.value)).toEqual(["Person"]);
    expect(optionsOf(res.text, "dataset").filter((o) => o.checked).map((o) => o.value)).toEqual(["ds-quay", "ds-gate"]);
    expect(Object.keys(dates).map((name) => named(res.text, name)[0]?.value)).toEqual(Object.values(dates));
    // Nothing typed in a date: no date is sent.
    w.conduit.calls.splice(0);
    await getAs(w, pageOf("c-harbour", { q: "kestrel", "from-day": "", "from-month": "", "from-year": "" }));
    expect((sentTo(w.conduit) as { filters: unknown }).filters).toEqual({});
    expect(mainText(res.text)).toContain("in all groups. This table lists one group: People.");
    // A chosen group and dataset the answer no longer offers stay chosen, so that sending the form again asks the same.
    const gone = await getAs(w, pageOf("c-harbour", { q: "memo-that-is-not-there", group: "mentions", dataset: "ds-gate" }));
    expect(optionsOf(gone.text, "group").filter((o) => o.checked)).toEqual([{ value: "mentions", checked: true, label: "Mentioned in documents" }]);
    expect(optionsOf(gone.text, "dataset")).toEqual([{ value: "ds-gate", checked: true, label: "A dataset you chose (1), not offered with these results" }]);
  });

  it("SP2: the second page is the route's second page, and Next is drawn only while the route says more", async () => {
    const w = await world();
    const chosen: Params = { q: "berth", group: "Organisation", dataset: "ds-quay", ...dated("from", "1", "1", "2026"), ...dated("to", "", "", "") };
    const first = await getAs(w, pageOf("c-many", chosen));
    expect(labelsOf(first.text)).toEqual(MANY.slice(0, 20).map((h) => h.records[0]?.properties["name"]));
    expect(pagerProblems(first.text, 1, true)).toEqual([]);
    const next = linkTo(first.text, "Next page") as string;
    expect(Object.fromEntries(new URL(next, "https://osprey.test").searchParams)).toEqual({ case: "c-many", q: "berth", group: "Organisation", dataset: "ds-quay", ...dated("from", "1", "1", "2026"), page: "2" });
    w.conduit.calls.splice(0);
    const second = await getAs(w, next);
    expect((sentTo(w.conduit) as { page: number }).page).toBe(2);
    expect(labelsOf(second.text)).toEqual(MANY.slice(20).map((h) => h.records[0]?.properties["name"]));
    expect(pagerProblems(second.text, 2, false)).toEqual([]);
    expect(mainText(second.text)).toContain("Page 2");
    const previous = new URL(linkTo(second.text, "Previous page") as string, "https://osprey.test");
    expect([previous.pathname, previous.searchParams.get("page"), previous.searchParams.get("q")]).toEqual([PATH, "1", "berth"]);
    // The form starts a new search at the first page.
    expect(named(second.text, "page")).toEqual([]);
    // A total far above what is shown is no reason for a Next: only `more` is.
    const w2 = await world({ answer: { status: 200, body: { ...censusBody(), total: 1000, more: false } } });
    expect(pagerProblems((await getAs(w2, pageOf("c-harbour", { q: "kestrel" }))).text, 1, false)).toEqual([]);
    // A page past the end says so, with the way back.
    const past = await getAs(w, pageOf("c-many", { q: "berth", page: "5" }));
    expect(mainText(past.text)).toContain("There are no results on this page.");
    expect(pagerProblems(past.text, 5, false)).toEqual([]);
    expect(mainOf(past.text)).not.toMatch(/<table/);
  });

  it("SP3: a limited result is said in words with the route's reason, above the table, and above no results too", async () => {
    const w = await world({ fallback: true });
    const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
    expect(res.status).toBe(200);
    expect(tableOf(res.text)?.rows).toHaveLength(5);
    expect(limitedProblems(res.text, LIMITED_REASON)).toEqual([]);
    const withDate = await getAs(w, pageOf("c-harbour", { q: "kestrel", ...dated("from", "1", "1", "2026") }));
    expect(limitedProblems(withDate.text, `${LIMITED_REASON} The date filter is not applied.`)).toEqual([]);
    const none = await getAs(w, pageOf("c-harbour", { q: "zzzz" }));
    expect(limitedProblems(none.text, LIMITED_REASON)).toEqual([]);
    expect(mainText(none.text)).toContain("No results match this search.");
    expect(mainOf(none.text)).not.toMatch(/<table/);
    // The fallback offers its datasets with no count, and no dates.
    expect(optionsOf(res.text, "dataset").map((o) => o.label)).toEqual(["Quay ledger", "Gate camera log"]);
    expect(mainText(res.text)).not.toContain("The matches are dated");
    const whole = await getAs(await world(), pageOf("c-harbour", { q: "kestrel" }));
    expect(mainText(whole.text)).not.toContain(SEARCH_WORDS.limited);
  });

  it("SP4: a count that is not exact is said as about N, in the total, each group and each dataset; an exact one is bare", async () => {
    const inexact = await getAs(await world({ inexact: true }), pageOf("c-harbour", { q: "kestrel" }));
    expect(countProblems(inexact.text, false, "5 results", ["All (about 5)", "People (about 1)", "Quay ledger (about 3)"])).toEqual([]);
    const exact = await getAs(await world(), pageOf("c-harbour", { q: "kestrel" }));
    expect(countProblems(exact.text, true, "5 results", ["All (5)", "People (1)", "Quay ledger (3)"])).toEqual([]);
    const one = await getAs(await world(), pageOf("c-harbour", { q: "kestrel", dataset: "ds-gate", ...dated("from", "1", "2", "2026") }));
    expect(mainText(one.text)).toContain("Found 1 result.");
  });

  it("SP5: a reader of lower clearance gets the page of a world that never held what they may not read: no count, name, dataset or date of it", async () => {
    const lower = await world({ clearance: 1 });
    const seen = await getAs(lower, pageOf("c-leak", { q: "smyth" }));
    expect(callProblems(calls(lower.conduit), [searchCall("c-leak"), ...FRAME_READS])).toEqual([]);
    const without = await world({ clearance: 1, cases: [caseOf("c-leak", SEEN)] });
    const pruned = await getAs(without, pageOf("c-leak", { q: "smyth" }));
    const same = (html: string): string => mainOf(withoutNonce(html));
    expect(same(seen.text)).toBe(same(pruned.text));
    expect(labelsOf(seen.text)).toEqual(["Smythe, John", "Smythe Shipping"]);
    expect(mainText(seen.text)).toContain("Found 2 results.");
    for (const word of ["Hidden", "Withheld note", "Gate camera log", "2026-09-09", "Documents", "nd-hidden"]) expect(seen.text.includes(word), word).toBe(false);
    // The same search by the more cleared reader holds them, so the two worlds differ where they should.
    const higher = await world({ clearance: 2 });
    const all = await getAs(higher, pageOf("c-leak", { q: "smyth" }));
    expect(labelsOf(all.text)).toEqual(["Smythe, Hidden", "Smythe, John", "Withheld note on Smythe", "Smythe Shipping"]);
    expect(mainText(all.text)).toContain("Found 4 results.");
    expect(callProblems(calls(higher.conduit), [searchCall("c-leak"), ...FRAME_READS])).toEqual([]);
  });

  it("SP6: a search the route refuses (422) is said in the form's error summary, with the words kept, never as no results", async () => {
    const long = "k".repeat(201);
    const refusals: { params: Params; message: string; field: string }[] = [
      { params: { q: "" }, message: "Enter the words to search for", field: "case-bar-q" },
      { params: { q: long }, message: "The words to search for must be 200 characters or fewer", field: "case-bar-q" },
      { params: { q: "kestrel", ...dated("from", "yesterday", "", "") }, message: "The From date must be a real date, for example 30 11 2026", field: "search-from-day" },
      { params: { q: "kestrel", ...dated("from", "31", "2", "2026") }, message: "The From date must be a real date, for example 30 11 2026", field: "search-from-day" },
      { params: { q: "kestrel", ...dated("to", "1", "13", "2026") }, message: "The To date must be a real date, for example 30 11 2026", field: "search-to-day" },
      { params: { q: "kestrel", ...dated("from", "1", "2", "2026"), ...dated("to", "1", "1", "2026") }, message: "The date filter ends before it starts", field: "search-from-day" },
      { params: { q: "kestrel", dataset: "ds-not-the-cases" }, message: "A chosen dataset is not one of this case's datasets. Untick it and search again.", field: "search-datasets" },
      { params: { q: "kestrel", dataset: manyDatasets(201) }, message: "Choose fewer datasets", field: "search-datasets" },
      { params: { q: "kestrel", page: "51" }, message: "Results are listed 1000 deep at most; narrow the search to see further", field: "case-bar-q" },
      { params: { q: "kestrel", page: "zz" }, message: "That page of results cannot be asked for", field: "case-bar-q" },
      { params: { q: "kestrel", page: "0" }, message: "That page of results cannot be asked for", field: "case-bar-q" },
      { params: { q: "kestrel", group: "g".repeat(101) }, message: "Choose a group from the list", field: "search-group" },
    ];
    for (const { params, message, field } of refusals) {
      const w = await world();
      const res = await getAs(w, pageOf("c-harbour", params));
      expect(res.status, message).toBe(422);
      expect(errorProblems(res.text, message, field), message).toEqual([]);
      expect(wordsKept(res.text), message).toBe(params["q"]);
      for (const name of DATE_FIELDS) expect(named(res.text, name)[0]?.value, message).toBe(params[name] ?? "");
      if (typeof params["group"] === "string") expect(optionsOf(res.text, "group").filter((o) => o.checked).map((o) => o.value), message).toEqual([params["group"]]);
      if (params["dataset"] !== undefined) {
        const asked = [params["dataset"]].flat();
        expect(optionsOf(res.text, "dataset").filter((o) => o.checked).map((o) => o.value), message).toEqual(asked);
        // Every one chosen goes to the route, which does the refusing: the page cuts no list to fit (rule 2).
        expect((sentTo(w.conduit) as { filters: { datasets: string[] } }).filters.datasets, message).toEqual(asked);
      }
      expect(callProblems(calls(w.conduit), [searchCall("c-harbour")]), message).toEqual([]);
      // The route's words that would name an identifier are not passed on.
      expect(mainText(res.text), message).not.toContain(NOT_A_DATASET);
      expect(mainText(res.text), message).not.toContain("ds-not-the-cases");
    }
    // The route's own strings are what the page was written against.
    expect(TOO_DEEP).toContain("1000 deep");
    expect(DATES_BACKWARDS).toBe("the date filter ends before it starts");
    // A 422 of a shape the page does not know is still said as a refusal; one about the words that is neither too short nor too long
    // is said of the words.
    const unknownRefusal = "The search was refused. Check the words and the filters, then search again.";
    const shapes: { body: unknown; message: string }[] = [
      { body: { detail: "something new about nd-secret-9" }, message: unknownRefusal },
      { body: { detail: [{ type: "new", loc: ["body", "new"] }] }, message: unknownRefusal },
      { body: { detail: [] }, message: unknownRefusal },
      { body: "not json", message: unknownRefusal },
      { body: { detail: [{ type: "string_unicode", loc: ["body", "query"], msg: "nd-secret-9" }] }, message: "The words to search for were refused" },
    ];
    for (const { body, message } of shapes) {
      const res = await getAs(await world({ answer: { status: 422, body } }), pageOf("c-harbour", { q: "kestrel" }));
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(errorProblems(res.text, message, "case-bar-q"), JSON.stringify(body)).toEqual([]);
      expect(res.text).not.toContain("nd-secret-9");
    }
    // Every line the page can say of a refusal is one a case above asks for: a new line with no case fails here.
    const lines = Object.values(SEARCH_WORDS.errors).map((line) => (typeof line === "function" ? line(200) : line));
    expect([...new Set([...refusals, ...shapes].map((each) => each.message).filter((said) => lines.includes(said)))].sort()).toEqual([...lines].sort());
    // Twelve worlds, each a server and a page: past five seconds in a loaded run.
  }, 30_000);

  it("SP7: no level, another unit, no such case, a level too low: the very page of a path nothing serves; no right to investigate: said, alike for every case", async () => {
    // REQ-044 (0.7.5): the want of the right is said in words with whom to ask, a 403, never the 404 page. The route checks it before
    // the case, so a case of the person's, another unit's and none are answered alike: nothing of the case is told (rule 3).
    const unrighted = await world({ rights: [] });
    const said = new Set<string>();
    for (const id of ["c-harbour", "c-elsewhere", "c-no-such-case"]) {
      const res = await getAs(unrighted, pageOf(id, { q: "kestrel" }));
      expect(res.status, id).toBe(403);
      expect(mainText(res.text), id).toContain("Searching a case needs the right to investigate, which your account does not hold. Ask an administrator to give you the right to investigate.");
      said.add(mainText(res.text).replaceAll(id, "CASE"));
    }
    expect(said.size).toBe(1);
    for (const [options, id] of [
      [{}, "c-unshared"],
      [{}, "c-elsewhere"],
      [{}, "c-no-such-case"],
      [{ answer: { status: 403, body: { detail: "this needs the viewer level on the case" } } }, "c-harbour"],
      [{ answer: { status: 409, body: { detail: "conflict" } } }, "c-harbour"],
    ] as [WorldOptions, string][]) {
      const w = await world(options);
      const unknown = await getAs(w, NOWHERE);
      expect(unknown.status).toBe(404);
      for (const params of [{ q: "kestrel" }, { q: "" }]) {
        // A search refused by its body is refused by the gate first, as the real route does it: still the 404.
        if (params.q === "" && options.answer) continue;
        w.conduit.calls.splice(0);
        const res = await getAs(w, pageOf(id, params));
        expect(refusalProblems(res, unknown), `${id} ${JSON.stringify(options)} ${params.q}`).toEqual([]);
        expect(callProblems(calls(w.conduit), [searchCall(id)])).toEqual([]);
      }
    }
  });

  it("SP7: a case that is not one plain value, or a repeated field, is the same page and asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const query of [
      "?q=kestrel",
      "?case=&q=kestrel",
      "?case=c-harbour&case=c-many&q=kestrel",
      "?case=.&q=kestrel",
      "?case=..&q=kestrel",
      "?case=%2E%2E&q=kestrel",
      "?case=c-harbour%2Fsearch&q=kestrel",
      "?case=..%2Fc-harbour&q=kestrel",
      "?case=c-harbour/views&q=kestrel",
      "?case=c-harbour&q=a&q=b",
      "?case=c-harbour&q=a&group=Person&group=Alert",
      "?case=c-harbour&q=a&from-day=1&from-day=2",
      "?case=c-harbour&q=a&from-month=1&from-month=2",
      "?case=c-harbour&q=a&to-year=2026&to-year=2027",
      "?case=c-harbour&q=a&page=1&page=2",
    ]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, `${PATH}${query}`);
      expect.soft(refusalProblems(res, unknown), query).toEqual([]);
      expect.soft(calls(w.conduit), query).toEqual([]);
    }
  });

  it("SP8: one search is one POST, as the person with nothing of the browser's; a first visit asks nothing; nothing else is answered", async () => {
    const w = await world();
    await rawGet(w, pageOf("c-harbour", { q: "kestrel" })).set("Origin", "http://example.invalid").set("Referer", "http://example.invalid/x");
    expect(callProblems(calls(w.conduit), [searchCall("c-harbour"), ...FRAME_READS])).toEqual([]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      // The search sends JSON; GG2f1b's level read and the frame's two reads (GETs) send no body.
      if (call.method === "POST") expect(call.headers["content-type"]).toBe("application/json");
      for (const header of ["cookie", "origin", "referer", "x-csrf-token", "x-forwarded-for"]) expect(call.headers[header], header).toBeUndefined();
    }
    // A first visit, with no words yet: the empty form, and the Conduit is not asked. It is the same page whatever case is named, so it
    // says nothing of whether the case is there (the search is where the Conduit decides).
    w.conduit.calls.splice(0);
    const mine = await getAs(w, pageOf("c-harbour"));
    expect(mine.status).toBe(200);
    // The frame's two reads, which name no case, are made by every page that is drawn (FR27): nothing else.
    expect(calls(w.conduit)).toEqual([...FRAME_READS]);
    expect([wordsKept(mine.text), optionsOf(mine.text, "group"), optionsOf(mine.text, "dataset")]).toEqual(["", [], []]);
    expect(mainOf(mine.text)).not.toMatch(/<table|error-summary/);
    for (const other of ["c-unshared", "c-no-such-case"]) {
      const theirs = await getAs(w, pageOf(other));
      expect(withoutNonce(theirs.text).replaceAll(other, "c-harbour"), other).toBe(withoutNonce(mine.text));
    }
    // Three pages drawn since the search (this case, one not shared, one that is not there): the frame's two reads each, alike.
    expect(calls(w.conduit)).toEqual([...FRAME_READS, ...FRAME_READS, ...FRAME_READS]);
    // From here on nothing at all is asked: no session, no such path, and no method the page does not take.
    w.conduit.calls.splice(0);
    const unsigned = await request(w.app).get(pageOf("c-harbour", { q: "kestrel" }));
    expect([unsigned.status, unsigned.headers["location"]]).toEqual([302, "/session/sign-in"]);
    const unknown = await getAs(w, NOWHERE);
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const res = await request(w.app)[method](pageOf("c-harbour", { q: "kestrel" })).set("Cookie", w.cookie).set("X-CSRF-Token", w.csrf).type("form").send({ _csrf: w.csrf });
      expect(res.status, method).toBe(unknown.status);
    }
    expect(calls(w.conduit)).toEqual([]);
  });

  it("SP9: a Conduit that gives no answer or fails is could not be read (502), never an empty table; an ended session says to sign in again (401)", async () => {
    const failures: WorldOptions[] = [
      { answer: { status: 500, body: { detail: "boom" } } },
      { answer: { status: 503, body: { detail: "down" } } },
      { answer: { status: 200, body: "not json" } },
      { answer: { status: 201, body: censusBody() } },
      { no_answer: true },
      { conduitUrl: await closedAddress() },
    ];
    for (const options of failures) {
      const w = await world(options);
      const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(failedProblems(res.text), JSON.stringify(options)).toEqual([]);
      expect(mainText(res.text)).toContain(SEARCH_WORDS.unreadable);
      expect(wordsKept(res.text)).toBe("kestrel");
    }
    const ended = refusalWords(401, undefined, "");
    for (const options of [{ unknownBearer: true }, { answer: { status: 401, body: { detail: "Not authenticated" } } }] as WorldOptions[]) {
      const res = await getAs(await world(options), pageOf("c-harbour", { q: "kestrel" }));
      expect(res.status).toBe(401);
      expect(mainText(res.text)).toContain(unescape(ended));
      expect(mainOf(res.text)).not.toMatch(/<table|<form/);
    }
  });

  it("SP10: a body missing any field the route's models send, or of the wrong shape, is the could-not-be-read page, never no results", async () => {
    expect(readResponse(censusBody())).toBeDefined();
    expect(Object.keys(REQUIRED).sort()).toEqual(["DatasetFilter", "DateSpan", "Node", "OfferedFilters", "PassagePart", "SearchGroup", "SearchMatch", "SearchPageResponse", "SearchResult"]);
    let tried = 0;
    for (const [model, fields] of Object.entries(REQUIRED)) {
      for (const field of fields as readonly string[]) {
        expect(readResponse(withField(model, field, undefined)), `${model}.${field} removed`).toBeUndefined();
        // A value no field of these models has.
        expect(readResponse(withField(model, field, [{ wrong: true }])), `${model}.${field} of the wrong shape`).toBeUndefined();
        tried += 1;
      }
    }
    expect(tried).toBe(43);
    const wrong: [string, string, unknown][] = [
      ["SearchPageResponse", "source", "cache"],
      ["SearchPageResponse", "total", -1],
      ["SearchPageResponse", "total", 1.5],
      ["SearchPageResponse", "page", 0],
      ["SearchPageResponse", "limited", "no"],
      ["SearchResult", "node_ids", []],
      // A result naming a record the answer does not hold is never drawn without it.
      ["SearchResult", "node_ids", ["n-one", "n-not-sent"]],
      ["SearchMatch", "band", "guess"],
      ["SearchGroup", "count", "3"],
      ["DatasetFilter", "count", "3"],
      ["DateSpan", "earliest", 2026],
    ];
    for (const [model, field, value] of wrong) expect(readResponse(withField(model, field, value)), `${model}.${field} = ${JSON.stringify(value)}`).toBeUndefined();
    for (const top of [null, {}, "x", [], [null]]) expect(readResponse(top)).toBeUndefined();
    for (const [model, field] of [["SearchPageResponse", "results"], ["SearchPageResponse", "more"], ["SearchResult", "datasets"], ["SearchMatch", "why"], ["Node", "properties"], ["OfferedFilters", "dates"]] as const) {
      const page = await drawn(withField(model, field, undefined));
      expect(page.status, `${model}.${field}`).toBe(502);
      expect(failedProblems(page.text), `${model}.${field}`).toEqual([]);
    }
  });

  it("SP11: no record's identifier is on the page, and a dataset's or the case's only in an address", async () => {
    const nodeIds = FIVE.flatMap((h) => h.records.map((r) => r.id));
    for (const options of [{}, { fallback: true }] as WorldOptions[]) {
      const w = await world(options);
      for (const params of [{ q: "kestrel" }, { q: "kestrel", dataset: ["ds-gate", "ds-quay"] }, { q: "kestrel", ...dated("from", "1", "2", "2026"), ...dated("to", "1", "1", "2026"), dataset: "ds-gate" }] as Params[]) {
        const res = await getAs(w, pageOf("c-harbour", params));
        expect(idProblems(res.text, nodeIds, ["c-harbour", "ds-quay", "ds-gate", "ds-layer"]), JSON.stringify(params)).toEqual([]);
        expect(res.text).not.toContain("loader-fixture");
        expect(res.text).not.toContain("synthetic.csv");
      }
    }
    expect(linkTo((await getAs(await world(), pageOf("c-harbour"))).text, "Back to this case")).toBe("/cases/graph?case=c-harbour"); // the R54 fixes' review, N3
  });

  it("SP12: the panel is PL8's scripts-off frame: its hooks, the panel open in its normal state, no control and no inline style", async () => {
    const w = await world();
    for (const path of [pageOf("c-harbour"), pageOf("c-harbour", { q: "kestrel" }), pageOf("c-harbour", { q: "" })]) {
      expect(frameProblems((await getAs(w, path)).text), path).toEqual([]);
    }
    // The limit of what the attach shows, pinned: PL8 has no `search` panel (spec/02's side column holds four others). The day it
    // gains one this is red, and SP12's row and the scenario's open question are read again: a new panel would start folded.
    expect(pl8Problems("search")).toEqual([]);
  });

  it("SP13: the form is a plain GET with every field labelled and one submit button in the page's order, the table with its headers", async () => {
    const w = await world();
    for (const path of [pageOf("c-harbour"), pageOf("c-harbour", { q: "kestrel" }), pageOf("c-many", { q: "berth", page: "2" }), pageOf("c-harbour", { q: "" })]) {
      expect(formProblems((await getAs(w, path)).text), path).toEqual([]);
    }
    const res = await getAs(w, pageOf("c-harbour", { q: "kestrel" }));
    // The words are the frame's Search's since the governing prototype (6 December 2026): the page's own fields are its filters.
    expect(fieldsOf(withoutConnect(res.text)).filter((f) => f.type !== "hidden").map((f) => f.name || f.tag)).toEqual([
      "group", "group", "group", "group", "group", "group",
      "dataset", "dataset",
      ...DATE_FIELDS,
      "button",
    ]);
  });

  it("SP14: with scripts off the page is whole: no script but the data block, no handler, no inline style, no unsafe-inline in its policy", async () => {
    const w = await world();
    for (const path of [pageOf("c-harbour"), pageOf("c-harbour", { q: "kestrel" }), pageOf("c-harbour", { q: "" })]) {
      const res = await getAs(w, path);
      expect(scriptsOffProblems(res.text), path).toEqual([]);
      expect(res.text).toMatch(/<script type="application\/json" id="page-data"[^>]*>\{"page":"search"\}<\/script>/);
      expect(res.headers["content-security-policy"]).not.toContain("unsafe-inline");
    }
  });

  it("SP15: every field of the route's answer is drawn or named as left out; a drawn field changes the page and a left-out one does not", async () => {
    expect(await censusProblems(CENSUS)).toEqual([]);
    // Each field of the census draws the whole page, through the pack's components since 0.7.5: past five seconds in a loaded run.
  }, 30_000);

  it("SP18: Add to the case's graph is on each hit for an Editor or above, a post with the token and the hit's node; a Viewer has none", async () => {
    const w = await world();
    const author = await rawGet(w, `${PATH}?case=c-harbour&q=kestrel`);
    const forms = [...mainOf(author.text).matchAll(/<form method="post" action="([^"]*)" class="search-add">([\s\S]*?)<\/form>/g)];
    expect(forms.length).toBeGreaterThan(0);
    for (const form of forms) {
      expect((form[1] as string).replace(/&amp;/g, "&")).toBe("/cases/search?case=c-harbour&q=kestrel");
      expect(form[2]).toMatch(/<input type="hidden" name="_csrf" value="[^"]+">/);
      expect(form[2]).toMatch(/<input type="hidden" name="node" value="[^"]+">/);
    }
    const viewer = await rawGet(w, `${PATH}?case=c-many&q=berth`);
    expect(mainOf(viewer.text)).not.toMatch(/class="search-add"/);
  });

  it("SP16: the GOV.UK tree serves the page; the list names it; the page chooses nothing and its words are British", async () => {
    const page = PAGES.find((p) => p.path === PATH);
    // GG2f1b: the page answers POST too, its one write (each hit's Add to the case's graph, `graphSeed.ts`).
    expect([page?.id, page?.trees, page?.methods]).toEqual(["search", ["govuk"], ["GET", "POST"]]);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/search$/m);
    const sources = sourcesOfThePage();
    for (const s of sources) expect([...withoutComments(s.text).matchAll(new RegExp(AMERICAN.source, "gi"))].map((m) => m[0]), s.name).toEqual([]);
    expect(choosingProblems(sources)).toEqual([]);
  });

  describe("SP17: each check is red against the real page with one thing changed", () => {
    const rowsOf = (html: string): string[] => [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "").matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
    const planted = (real: string, plants: [string, string][], problems: (html: string) => string[]): void => {
      expect(problems(real)).toEqual([]);
      for (const [label, html] of plants) {
        expect(html, label).not.toBe(real);
        expect(problems(html), label).not.toEqual([]);
      }
    };

    it("SP17: results sorted, skipped or added; a Next drawn from the total", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour", { q: "kestrel" }))).text;
      const rows = rowsOf(real);
      expect(rows).toHaveLength(5);
      const withRows = (next: string[]): string => real.replace(/(<tbody\b[^>]*>)[\s\S]*?(<\/tbody>)/, (_whole, open: string, close: string) => `${open}${next.join("\n")}${close}`);
      planted(
        real,
        [
          ["sorted by the page", withRows([rows[1] as string, rows[3] as string, rows[2] as string, rows[0] as string, rows[4] as string])],
          ["a result skipped", withRows(rows.slice(1))],
          ["a result drawn twice", withRows([...rows, rows[0] as string])],
          ["a dataset's name left out", real.replace("<li>Gate camera log</li>", "")],
          // The words the page keeps (its filters' form), not the frame's box above the main landmark.
          ["the words lost", real.replace(/(<main\b[\s\S]*?)value="kestrel"/, '$1value=""')],
        ],
        (html) => resultsProblems(html, "kestrel", ROWS_OF_FIVE),
      );
      planted(real, [["a Next from the total", real.replace("</table>", `</table><a href="${PATH}?page=2">Next page</a>`)]], (html) => pagerProblems(html, 1, false));
    });

    it("SP17: a limited table with no sentence or the sentence under it; a bare total for an inexact count", async () => {
      const real = (await getAs(await world({ fallback: true }), pageOf("c-harbour", { q: "kestrel" }))).text;
      const sentence = /<p class="search-limited">[\s\S]*?<\/p>/.exec(real)?.[0] ?? "";
      expect(sentence).not.toBe("");
      planted(real, [["no sentence", real.replace(sentence, "")], ["the sentence under the table", real.replace(sentence, "").replace("</table>", `</table>${sentence}`)]], (html) => limitedProblems(html, LIMITED_REASON));
      const inexact = (await getAs(await world({ inexact: true }), pageOf("c-harbour", { q: "kestrel" }))).text;
      planted(
        inexact,
        [
          ["the bare total", inexact.replace("Found about 5", "Found 5")],
          ["a bare group count", inexact.replace("People (about 1)", "People (1)")],
        ],
        (html) => countProblems(html, false, "5 results", []),
      );
    });

    it("SP17: a 422 shown as no results; the 403 passed through; a second POST; an empty table for a failure; a record's id in a cell", async () => {
      const w = await world();
      const refused = (await getAs(w, pageOf("c-harbour", { q: "" }))).text;
      planted(
        refused,
        [
          ["a 422 shown as no results", refused.replace(/<div class="govuk-error-summary"[\s\S]*?<\/ul>/, `<p>${SEARCH_WORDS.none}</p>`)],
          ["an empty table", refused.replace("</main>", "<table></table></main>")],
        ],
        (html) => errorProblems(html, "Enter the words to search for", "case-bar-q"),
      );
      const over = (await getAs(w, pageOf("c-harbour", { q: "kestrel", dataset: manyDatasets(201) }))).text;
      planted(
        over,
        [
          ["too many datasets said as an unknown refusal", over.replaceAll("Choose fewer datasets", SEARCH_WORDS.errors.other)],
          ["the summary's link to a field that is not on the page", over.replace('href="#search-datasets"', 'href="#search-filters"')],
          ["the part of the form the link is about gone", over.replace('id="search-datasets"', 'id="search-filters"')],
        ],
        (html) => errorProblems(html, "Choose fewer datasets", "search-datasets"),
      );
      const unknown = await getAs(w, NOWHERE);
      const gone = await getAs(w, pageOf("c-unshared", { q: "kestrel" }));
      expect(refusalProblems(gone, unknown)).toEqual([]);
      expect(refusalProblems({ status: 403, text: gone.text }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 404, text: gone.text.replace("</main>", `<p>${NOT_FOUND_CASE.error}</p></main>`) }, unknown)).not.toEqual([]);
      expect(callProblems([searchCall("c-harbour"), searchCall("c-harbour")], [searchCall("c-harbour")])).not.toEqual([]);
      const failed = (await getAs(await world({ answer: { status: 500, body: {} } }), pageOf("c-harbour", { q: "kestrel" }))).text;
      planted(
        failed,
        [
          ["an empty table", failed.replace("</main>", `<table><caption>x</caption><tbody></tbody></table></main>`)],
          ["said as no results", failed.replace("</main>", `<p>${SEARCH_WORDS.none}</p></main>`)],
        ],
        failedProblems,
      );
      const real = (await getAs(w, pageOf("c-harbour", { q: "kestrel" }))).text;
      planted(
        real,
        [
          ["a record's id in a cell", real.replace('<td class="govuk-table__cell">Organisation</td>', '<td class="govuk-table__cell">Organisation nd-7f3a-vessel</td>')],
          ["a record's id in a hook", real.replace(/<tbody\b[^>]*>\s*<tr class="govuk-table__row">/, '<tbody><tr class="govuk-table__row" data-id="nd-0aa1-memo">')],
          ["a dataset's id as its name", real.replace("<li>Quay ledger</li>", "<li>ds-quay</li>")],
        ],
        (html) => idProblems(html, ["nd-7f3a-vessel", "nd-0aa1-memo"], ["c-harbour", "ds-quay"]),
      );
    });

    it("SP17: a style on the frame, a hook missing, a frame control; a submit out of the tab order; a script", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour", { q: "kestrel" }))).text;
      planted(
        real,
        [
          ["a style attribute", real.replace('data-panel-frame="side"', 'data-panel-frame="side" style="width: 300px"')],
          ["no frame hook", real.replace('data-panel-frame="side"', "")],
          ["no slot hook", real.replace('data-panel-slot="search"', "")],
          ["no data-id", real.replace(' data-id="search"', "")],
          ["no header hook", real.replace('data-panel-header="search"', "")],
          ["no body hook", real.replace('data-panel-body="search"', "")],
          ["a folded panel", real.replace('data-folded="false"', 'data-folded="true"')],
          ["a collapsed frame", real.replace('data-panel-mode="normal"', 'data-panel-mode="collapsed"')],
          ["a frame control", real.replace("</h1>", '</h1><button type="button" data-action="toggle-fold" data-panel="search">Fold</button>')],
        ],
        frameProblems,
      );
      planted(
        real,
        [
          // The search form's own button, not the layout's sign-out, which comes first on the page.
          ["the submit out of the tab order", real.replace('<button type="submit" data-prevent-double-click="true" class="govuk-button" data-module="govuk-button"', '<button type="submit" tabindex="-1" data-prevent-double-click="true" class="govuk-button" data-module="govuk-button"')],
          ["a button that submits nothing", real.replace('<button type="submit" data-prevent-double-click="true" class="govuk-button" data-module="govuk-button"', '<button type="button" data-prevent-double-click="true" class="govuk-button" data-module="govuk-button"')],
          // The page's own fields (its filters): the words' box is the frame's, checked by the frame's own checks.
          ["a field with no label", real.replace(/<label class="govuk-label govuk-checkboxes__label" for="search-datasets">[\s\S]*?<\/label>/, "")],
          ["a field cut", real.replace('id="search-from-day"', 'id="search-from-day" maxlength="200"')],
          // The page's own form (its filters), not the frame's Search above the main landmark.
          ["a POST form", real.replace(/(<main\b[\s\S]*?)method="get"/, '$1method="post"')],
          ["a table with no caption", real.replace(/<caption[\s\S]*?<\/caption>/, "")],
          ["a skipped heading", real.replace("</h1>", "</h1><h3>Skipped</h3>")],
        ],
        formProblems,
      );
      planted(
        real,
        [
          ["a script", real.replace("</main>", '<script src="/x.js"></script></main>')],
          ["a handler", real.replace("<form", '<form onsubmit="x()"')],
          ["a style", real.replace("<table", '<table style="color: red"')],
        ],
        scriptsOffProblems,
      );
    });

    it("SP17: each of the attach's claims is red alone; its blindness to an unknown slot's name; PL8's pin for a panel it knows", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour", { q: "kestrel" }))).text;
      /** The page with its panel called `id` in every hook that names it. */
      const calledBy = (id: string): string => real.replace(/(data-id|data-panel-slot|data-panel-header|data-panel-body)="search"/g, `$1="${id}"`);
      expect(attachProblems(real)).toEqual([]);
      // Against the attach alone, so that no look at the markup is what turns red, and each for its own reason.
      const plants: [string, string, string][] = [
        ["no frame hook", real.replace('data-panel-frame="side"', ""), "PL8's attach finds no frame to draw on"],
        ["a collapsed frame", real.replace('data-panel-mode="normal"', 'data-panel-mode="collapsed"'), "PL8's attach draws another mode than the page wrote"],
        ["no slot hook", real.replace('data-panel-slot="search"', ""), "PL8's attach finds no slot to draw on"],
        ["a slot written folded", real.replace('data-folded="false"', 'data-folded="true"'), "PL8's attach draws another fold than the page wrote"],
        ["no body hook", real.replace('data-panel-body="search"', ""), "PL8's attach finds no body to draw on"],
        ["a body written hidden", real.replace('data-panel-body="search"', 'data-panel-body="search" hidden'), "PL8's attach draws the body otherwise than the page wrote"],
        // A panel PL8 does know, and starts folded: the attach shuts what the page wrote open.
        ["the slot called a panel PL8 folds", calledBy("metrics"), "PL8's attach draws another fold than the page wrote"],
      ];
      for (const [label, html, problem] of plants) {
        expect(html, label).not.toBe(real);
        expect(attachProblems(html), label).toContain(problem);
      }
      // What the attach cannot see, said rather than claimed: another unknown name draws just the same. Only the markup's own check sees it.
      expect(calledBy("zzz")).not.toBe(real);
      expect(attachProblems(calledBy("zzz"))).toEqual([]);
      expect(frameProblems(calledBy("zzz"))).not.toEqual([]);
      // The pin is red for a panel PL8 knows.
      expect(pl8Problems("metrics")).toEqual(["PL8's order holds a metrics panel", "PL8 folds a metrics panel"]);
      // And what this slot would cost beside PL8's own: the attach orders a side frame only when it knows every slot in it. Two of
      // its panels, written out of order, are put in order; the same two with this page's slot beside them are left as written.
      const reordered = (slots: string[]): boolean => {
        const frame = `<main><div data-panel-frame="side">${slots.map((id) => `<section data-panel-slot="${id}"></section>`).join("")}</div></main>`;
        const { root, written } = treeOf(frame);
        const store = createPanelFrameStore({ viewport: () => ({ windowHeight: 900, workWidth: 1400 }) });
        attachPanelFrame(root as unknown as PanelFrameRoot, store)();
        store.destroy();
        return written.some((w) => w.what === "append");
      };
      expect(reordered(["metrics", "inspector"])).toBe(true);
      expect(reordered(["metrics", "inspector", "search"])).toBe(false);
    });

    it("SP17: the census fails for a left-out field claimed as drawn and a drawn one claimed as left out; the source check for a sort or a filter", async () => {
      const moved = (model: keyof typeof CENSUS, field: string, to: "drawn" | "left"): Census => {
        const { drawn: d, left: l } = CENSUS[model] as { drawn: readonly string[]; left: readonly string[] };
        const without = (list: readonly string[]): string[] => list.filter((f) => f !== field);
        return { ...CENSUS, [model]: to === "drawn" ? { drawn: [...d, field], left: without(l) } : { drawn: without(d), left: [...l, field] } };
      };
      expect(await censusProblems(moved("Node", "handling", "drawn"))).toEqual(["Node.handling is drawn but changes nothing"]);
      expect(await censusProblems(moved("SearchPageResponse", "limited_reason", "left"))).toEqual(["SearchPageResponse.limited_reason is left out but changes the page"]);
      const sources = sourcesOfThePage();
      const change = (name: string, add: (text: string) => string): { name: string; text: string }[] => sources.map((s) => (s.name === name ? { ...s, text: add(s.text) } : s));
      expect(choosingProblems(change("server/views/searchWords.ts", (t) => `${t}\nexport const x = [].sort();\n`))).not.toEqual([]);
      expect(choosingProblems(change("server/search.ts", (t) => `${t}\nexport const y = [].filter(Boolean);\n`))).not.toEqual([]);
      expect(choosingProblems(change("views/search.njk", (t) => `${t}\n{% for r in view.rows | sort(attribute="label") %}{% endfor %}`))).not.toEqual([]);
      // P5 (set aside: the five-second default under load). Each field of the census draws the whole page, through the pack's
      // components since 0.7.5: about four and a half seconds alone, so past five in a loaded run.
    }, 30_000);

    it("SP17: the fixture Conduit refuses what the real route refuses, in its order", async () => {
      const w = await world({ rights: [] });
      const ask = async (path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${w.conduit.url}${path}`, init);
        return { status: res.status, body: await res.json() };
      };
      const post = (token: string | undefined, body: unknown): RequestInit => ({
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify(body),
      });
      const route = "/v1/investigations/c-harbour/search";
      expect(await ask("/v1/search", post(w.reader.token, { query: "a" }))).toMatchObject({ status: 500 });
      expect(await ask(route)).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
      expect(await ask(route, post(undefined, {}))).toEqual({ status: 401, body: { detail: "Not authenticated" } });
      expect(await ask(route, post("someone-else", {}))).toEqual({ status: 401, body: { detail: UNKNOWN_BEARER } });
      // The right before the case, and both before the body.
      expect(await ask("/v1/investigations/c-no-such-case/search", post(w.reader.token, { query: "" }))).toEqual({ status: 403, body: rightRefusal("investigate") });
      const w2 = await world();
      const ask2 = async (id: string, body: unknown): Promise<{ status: number; detail: unknown }> => {
        const res = await fetch(`${w2.conduit.url}/v1/investigations/${id}/search`, post(w2.reader.token, body));
        return { status: res.status, detail: ((await res.json()) as { detail?: unknown }).detail };
      };
      for (const id of ["c-unshared", "c-elsewhere", "c-no-such-case"]) expect(await ask2(id, { query: "" }), id).toMatchObject({ status: 404 });
      for (const body of [{}, { query: "" }, { query: "k".repeat(201) }, { query: "a", page: 0 }, { query: "a", page_size: 51 }, { query: "a", filters: { date_from: "soon" } }]) {
        expect((await ask2("c-harbour", body)).status, JSON.stringify(body)).toBe(422);
      }
      expect(await ask2("c-harbour", { query: "a", filters: { datasets: ["ds-x"] } })).toEqual({ status: 422, detail: `${NOT_A_DATASET}ds-x` });
      // 201 datasets is the model's refusal; 200 pass it, and the service refuses them as not the case's.
      expect(await ask2("c-harbour", { query: "a", filters: { datasets: manyDatasets(201) } })).toMatchObject({ status: 422, detail: [{ type: "too_long", loc: ["body", "filters", "datasets"] }] });
      expect(await ask2("c-harbour", { query: "a", filters: { datasets: manyDatasets(200) } })).toEqual({ status: 422, detail: `${NOT_A_DATASET}${manyDatasets(200).join(", ")}` });
      expect(await ask2("c-harbour", { query: "a", page: 51, page_size: 20 })).toEqual({ status: 422, detail: TOO_DEEP });
      expect(await ask2("c-harbour", { query: "a", filters: { date_from: "2026-02-01", date_to: "2026-01-01" } })).toEqual({ status: 422, detail: DATES_BACKWARDS });
      expect((await ask2("c-harbour", { query: "k".repeat(200), page: 50, page_size: 20 })).status).toBe(200);
    });
  });
});
