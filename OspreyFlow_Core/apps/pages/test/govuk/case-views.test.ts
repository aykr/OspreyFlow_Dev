/**
 * A case's saved views on its page, on the GOV.UK tree (slice GR1d; ADR-144 decisions 1 to 5; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS
 * row `cases-and-views`; scenario CS's rows CS45 to CS61 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). The owner's rulings of
 * 26 November 2026 on GR1d's draft: every proposal (a) (D274); who made a view left out for 0.7.0 (D268); the address in the query form,
 * as a part of the case's page (GR1a's question 1 (a)). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this
 * file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real views
 * routes refuse, in their order (`casesConduit.ts`), and whose store a save, a share and a delete change.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a view added, missing, out of order, a column other than the five, a name that is not a link to GG2b's address   -> CS45
 *  - `chosen` said as the view's size, the first item not said                                                         -> CS46
 *  - a hidden item said, or counted                                                                                     -> CS47
 *  - a filter not said in words; a converted or merged view not said, or either's id anywhere on the page             -> CS48
 *  - the boards sentence or its link missing                                                                            -> CS49
 *  - a save that sends more than `name` and `filter`, or none, or no 303 and sentence after it                          -> CS50
 *  - a window ending before it starts sent, or said in the Conduit's words                                              -> CS51
 *  - no date, no name, a name too long, a date that is not one: sent, or not said against its field                     -> CS52
 *  - share offered on another's or a shared view, or more than one call                                                 -> CS53
 *  - a delete on the first click, or offered on another's view                                                          -> CS54
 *  - the views read before the case's gate, a refusal told apart, a hand post's refusal in the Conduit's words          -> CS55
 *  - a missing or wrong field read as empty                                                                             -> CS56
 *  - a field neither drawn, used nor left out; a left-out field that changes the page; a used field shown               -> CS57
 *  - a write without the anti-forgery token carried out                                                                 -> CS58
 *  - a read made twice, a read not made, a failed read drawn as no views                                                -> CS59
 *  - a stop out of order, a script, a handler, an inline style                                                          -> CS60
 * Every planted fault is the real page (or the real view) with one thing changed, run through the same function that finds nothing in
 * the real one (CS61, rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { CASE_FRAME_READS, FRAME_READS, GLASS_PLACE_HREFS, GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { utcStampOf } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { partGroups, partHrefs } from "../support/caseParts.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { FILTER_REQUIRED, INPUT_CENSUS, VIEWS_CENSUS, VIEWS_REQUIRED, viewsPart } from "../../server/views/caseViewsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_THE_CREATOR, VIEW_NOT_FOUND, byRole, casesConduit, caseViewOf, meOf, rightRefusal } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader, View } from "./casesConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PATH = "/cases";
const NOWHERE = "/nothing-is-served-here";
const pageOf = (id: string): string => `${PATH}?case=${encodeURIComponent(id)}`;
const askingOf = (id: string, view: string): string => `${pageOf(id)}&delete=${encodeURIComponent(view)}`;
/** GG2b's page of one view, in the query form (not built yet: the owner's ruling, 26 November 2026). */
const viewHrefOf = (id: string, view: string): string => `/cases/views?case=${encodeURIComponent(id)}&view=${encodeURIComponent(view)}`;
/** A view's own conversation on the Ask & Chat page (slice GA1d: "Ask about this view" on each row). */
const askAboutOf = (id: string, view: string): string => `/cases/ask?case=${encodeURIComponent(id)}&view=${encodeURIComponent(view)}`;
/** GG4a's boards page of a case, in the same query form. */
const boardsHrefOf = (id: string): string => `/cases/boards?case=${encodeURIComponent(id)}`;
/** A view's places on a map (slice C2). */
const mapOf = (id: string, view: string): string => `/cases/map?case=${encodeURIComponent(id)}&view=${encodeURIComponent(view)}`;

// ------------------------------------------------------------------------------------------------ the world

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
const ME = "acct-reader";
const OTHER = "acct-blake";

const CASES: Case[] = [
  {
    id: "c-harbour",
    name: "Wharf watch",
    created_at: "2026-08-01T09:05:00Z",
    created_by: OTHER,
    owning_unit: UNIT,
    domains: ["fibo"],
    datasets: [{ id: "ds-quay", name: "Quay ledger" }],
    brief: { priority: "Who moves the cargo at night?", requirements: [] },
  },
  { id: "c-ferry", name: "Quay routes", created_at: "2026-11-20T16:00:00Z", created_by: ME, owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  // R90: a case the reader holds no level on is another unit's (a same-unit case is the reader's role's level).
  { id: "c-unshared", name: "Unshared case", created_at: "2026-10-06T09:00:00Z", created_by: OTHER, owning_unit: "third-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  { id: "c-elsewhere", name: "Elsewhere case", created_at: "2026-10-05T09:00:00Z", created_by: OTHER, owning_unit: "other-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
];
// R90: a holder of read_cases is a Viewer of every case of their unit, and Author of the one they hold the grant for.
const LEVELS: Reader["levels"] = { "c-harbour": "viewer", "c-ferry": "author" };

const hidden = (label: string): { label: string; readers: string[] } => ({ label, readers: ["somebody-else"] });
const many = (n: number, label: (i: number) => string): { label: string }[] => Array.from({ length: n }, (_, i) => ({ label: label(i) }));

/** The store's views, by when they were saved; their names in an order no sort by name gives, either way. */
const VIEWS: View[] = [
  // The reader's own, private, three items they may all see.
  { id: "v-night", case_id: "c-harbour", name: "Night berths", created_by: ME, created_at: "2026-10-01T08:00:00Z", shared: false, items: [{ label: "Quay crane 4" }, { label: "Berth 9" }, { label: "Tug Marlin" }] },
  // Another's, shared: 40 chosen, 12 of them the reader may see; the first two hidden from them.
  {
    id: "v-manifests",
    case_id: "c-harbour",
    name: "Shared manifests",
    created_by: OTHER,
    created_at: "2026-10-03T08:00:00Z",
    shared: true,
    items: [hidden("Customs locker"), hidden("Sealed ledger"), { label: "Pier office" }, ...many(11, (i) => `Crate ${i + 1}`), ...Array.from({ length: 26 }, (_, i) => hidden(`Withheld crate ${i + 1}`))],
  },
  // The reader's own, shared, filtered.
  { id: "v-spring", case_id: "c-harbour", name: "Spring window", created_by: ME, created_at: "2026-10-05T08:00:00Z", shared: true, filter: { entity_types: ["Person", "Vehicle"], valid_from: "2026-03-01T00:00:00Z", valid_to: "2026-04-30T23:59:59Z" }, window: { valid_from: "2026-03-01T00:00:00Z", valid_to: null }, threshold: 0.8 },
  // Another's private view: never sent, never drawn.
  { id: "v-private", case_id: "c-harbour", name: "Blake's own notes", created_by: OTHER, created_at: "2026-10-04T08:00:00Z", shared: false, items: [{ label: "Dock gate" }] },
  // A board: never sent by the views route.
  { id: "v-board", case_id: "c-harbour", name: "Quay board", created_by: ME, created_at: "2026-10-06T08:00:00Z", shared: true, items: [], drawing: true },
  // The reader's own, converted from a retired case, nothing chosen.
  { id: "v-ferry", case_id: "c-harbour", name: "Ferry lens", created_by: ME, created_at: "2026-10-07T08:00:00Z", shared: false, items: [], converted_from_case: "c-retired" },
  // Another's shared merged drawing, every chosen item hidden from the reader.
  { id: "v-annex", case_id: "c-harbour", name: "Annex drawing", created_by: OTHER, created_at: "2026-10-09T08:00:00Z", shared: true, items: [hidden("Annex shed"), hidden("Annex yard")], merged_load: "load-8812" },
  // Another case's view, shared: not this case's.
  { id: "v-ferry-case", case_id: "c-ferry", name: "Ferry case's own", created_by: ME, created_at: "2026-10-02T08:00:00Z", shared: true, filter: { entity_types: null, valid_from: null, valid_to: "2026-01-31T23:59:59Z" } },
];
/** What the route sends this reader for the harbour case, in its order. */
const SENT = ["v-night", "v-manifests", "v-spring", "v-ferry", "v-annex"];

interface World {
  app: Express;
  conduit: CasesConduit;
  reader: Reader;
  cookie: string;
  csrf: string;
}

interface WorldOptions extends Partial<Omit<CasesConduitOptions, "readers">> {
  rights?: string[];
  levels?: Reader["levels"];
  conduitUrl?: string;
  unknownBearer?: boolean;
}

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: options.levels ?? LEVELS, hidden: [], account: ME };
  const { rights: _r, levels: _l, conduitUrl: _c, unknownBearer: _u, ...answers } = options;
  const conduit = await casesConduit(byRole({ readers: options.unknownBearer === true ? [] : [reader], cases: options.cases ?? CASES, views: options.views ?? VIEWS, ...answers }));
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: options.conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** A form of the page posted as the browser posts it: url-encoded, with the anti-forgery token unless told otherwise. */
const postAs = (w: World, fields: Record<string, string>, csrf: string | null = w.csrf) =>
  request(w.app)
    .post(PATH)
    .set("Cookie", w.cookie)
    .type("form")
    .send(csrf === null ? fields : { _csrf: csrf, ...fields });
const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: CasesConduit): string[] => calls(c).filter((call) => !call.startsWith("GET "));

/** The form's fields for a save: a name and a date window, typed as day, month and year. */
const saveFields = (over: Record<string, string> = {}): Record<string, string> => ({
  action: "save",
  case: "c-harbour",
  name: "Spring arrivals",
  "from-day": "1",
  "from-month": "3",
  "from-year": "2026",
  "to-day": "30",
  "to-month": "4",
  "to-year": "2026",
  ...over,
});

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
/** Text as a reader hears it: runs of space made one, and none before a colon (a visually hidden part of a name starts with one). */
const tidy = (text: string): string => text.replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => unescape(textOf(mainOf(html)));

/** The saved views' part of a case's page: from its heading to the links back. */
function partOf(html: string): string {
  const main = mainOf(html);
  const start = main.indexOf(">Saved views</h2>");
  if (start === -1) return "";
  const end = main.indexOf(`<a href="/cases">`, start);
  return main.slice(start, end === -1 ? main.length : end);
}
const partText = (html: string): string => unescape(textOf(partOf(html)));

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
  name: string | undefined;
}

function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    // Out of the tab order: a stop no Tab reaches (found by planting `tabindex="-1"` on the share button, which CS60 did not see).
    if (/\stabindex="-1"/.test(attrs)) continue;
    const href = attr(attrs, "href");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: tidy(unescape(textOf(m[3] ?? ""))), name: attr(attrs, "name") });
  }
  return stops;
}

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: unescape(textOf(m[3] as string)).trim() }));

interface ViewRow {
  head: string;
  href: string | undefined;
  cells: string[];
  /** The row's raw cells, for the forms and links in them. */
  raw: string[];
}

function viewsTableOf(html: string): { caption: string; columns: string[]; rows: ViewRow[] } | undefined {
  const found = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(partOf(html));
  if (!found) return undefined;
  const inner = found[1] as string;
  const caption = unescape(textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? "")).trim();
  const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
  const columns = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => unescape(textOf(m[1] as string)).trim());
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
  const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => {
    const raw = [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1] as string);
    const link = /<a\b([^>]*)>([\s\S]*?)<\/a>/.exec(raw[0] ?? "");
    return {
      head: unescape(textOf(link?.[2] ?? raw[0] ?? "")).trim(),
      href: link ? unescape(attr(link[1] as string, "href") ?? "") : undefined,
      cells: raw.map((c) => unescape(textOf(c)).replace(/\s+/g, " ").trim()),
      raw,
    };
  });
  return { caption, columns, rows };
}

/** The forms of a page's main landmark: each one's method, action and fields (hidden or typed) by name. */
function formsOf(html: string): { method: string; action: string; fields: Record<string, string>; button: string }[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => {
    const fields: Record<string, string> = {};
    for (const input of (f[2] as string).matchAll(/<input\b([^>]*)>/g)) {
      const name = attr(input[1] as string, "name");
      if (name !== undefined) fields[name] = unescape(attr(input[1] as string, "value") ?? "");
    }
    const button = /<button\b[^>]*>([\s\S]*?)<\/button>/.exec(f[2] as string);
    return { method: attr(f[1] as string, "method") ?? "", action: attr(f[1] as string, "action") ?? "", fields, button: tidy(unescape(textOf(button?.[1] ?? ""))) };
  });
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order. */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) {
    if (attr(s[1] as string, "type") !== "application/json") found.push(`a script element that is not a data block: <script${s[1] as string}>`);
  }
  if (/\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  if (/<style\b/i.test(page)) found.push("a style element");
  if (/javascript:/i.test(page)) found.push("a javascript: address");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  for (const f of mainOf(page).matchAll(/<form\b([^>]*)>/g)) {
    if (attr(f[1] as string, "method") !== "post" || attr(f[1] as string, "action") !== PATH) found.push(`a form that does not post to ${PATH}: <form${f[1] as string}>`);
  }
  return found;
}

/** Every fault in a page's structure: one first-level heading, no skipped level, tables with captions and header cells. */
function structureProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push(`the main landmark has ${h.filter((x) => x.level === 1).length} headings of the first level, not one`);
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips from level ${before} to ${x.level}`);
  });
  for (const t of mainOf(page).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const inner = t[1] as string;
    if (!/<caption\b[^>]*>[^<]+/.test(inner)) found.push("a table has no caption");
    const heads = [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b([^>]*)>/g)];
    if (heads.length === 0 || heads.some((c) => attr(c[1] as string, "scope") !== "col")) found.push('a table has a column header that is not a th scope="col"');
    for (const row of (/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
      const first = /<(th|td)\b([^>]*)>/.exec(row[1] as string);
      if (!first || first[1] !== "th" || attr(first[2] as string, "scope") !== "row") found.push('a table row does not start with a th scope="row"');
    }
  }
  // Every field has a label, and every label a field.
  for (const input of mainOf(page).matchAll(/<input\b([^>]*)>/g)) {
    if (/\stype="hidden"/.test(input[1] as string)) continue;
    const id = attr(input[1] as string, "id");
    if (id === undefined || !new RegExp(`<label\\b[^>]*\\sfor="${id}"`).test(page)) found.push(`a field with no label: <input${input[1] as string}>`);
  }
  return found;
}

/** What a refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : [`the refusal (${refused.status}) is not the page of a path nothing serves`];

/** Identifiers the page must never hold, anywhere in it: an account id, the Conduit's codes, a retired case's or a load's id. */
const NEVER_HELD = ["acct-", "view_not_found", "not_the_views_creator", "right_required", "c-retired", "load-8812", "v-private", "v-board"];
const CONVERTED = "Made from the case this view replaced";
const MERGED = "A drawing merged into the dataset";
/** The retired case's id and the merging load's id the route sends of these views, anywhere in the page's bytes, comments included
 * (`neverProblems` reads the page with its comments taken out, so it would miss one left in a comment). */
const idProblems = (html: string): string[] => ["c-retired", "load-8812"].filter((id) => html.includes(id)).map((id) => `the page holds the id ${id}`);
/** Words the page must never say: the Conduit's words, a hidden item's name, a board's, another's private view's, and "hidden". */
const NEVER_SAID = ["Value error", "Customs locker", "Sealed ledger", "Withheld crate", "Annex shed", "Annex yard", "Quay board", "Blake's own notes", "hidden", "Hidden"];
const neverProblems = (html: string): string[] => [
  ...NEVER_HELD.filter((word) => strip(html).includes(word)).map((word) => "the page holds " + JSON.stringify(word)),
  ...NEVER_SAID.filter((word) => unescape(textOf(strip(html))).includes(word)).map((word) => "the page says " + JSON.stringify(word)),
];

// ------------------------------------------------------------------------------------------------ what the part should draw

const byId = (id: string): View => VIEWS.find((v) => v.id === id) as View;
const sample: Reader = { token: "t", unit: UNIT, rights: ["investigate"], levels: LEVELS, account: ME };

/** What the "What it shows" cell must say of a view, for the sample reader (who sees every item but the hidden ones). */
function showsOf(v: View): string {
  const wired = caseViewOf(v, { ...sample, token: "the-reader" }) as { chosen: number | null; first_item: string | null; converted_from_case: string | null; merged_load: string | null };
  const out: string[] = [];
  if (wired.chosen !== null) {
    out.push(wired.chosen === 0 ? "No items you can see" : wired.chosen === 1 ? "1 item you can see" : `${wired.chosen} items you can see`);
    if (wired.first_item !== null) out.push(`First: ${wired.first_item}`);
  }
  if (v.filter) {
    if (v.filter.entity_types !== null) out.push(`Entity types: ${v.filter.entity_types.join(", ")}`);
    const day = (iso: string): string => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
    const { valid_from: from, valid_to: to } = v.filter;
    if (from !== null && to !== null) out.push(`From ${day(from)} to ${day(to)}`);
    else if (from !== null) out.push(`From ${day(from)}`);
    else if (to !== null) out.push(`Up to ${day(to)}`);
  }
  // The two sentences, in the owner's words (28 November 2026): whether each field is there, never what it holds.
  if (wired.converted_from_case !== null) out.push(CONVERTED);
  if (wired.merged_load !== null) out.push(MERGED);
  return out.join(" ");
}

const COLUMNS = ["View", "Who sees it", "What it shows", "Saved", "What you can do"];

/** Every fault in the views' table as drawn against what was sent: the same function reads the real page and each planted one. */
function viewsProblems(html: string, caseId: string, sent: string[]): string[] {
  const table = viewsTableOf(html);
  if (!table) return ["the saved views have no table"];
  const found: string[] = [];
  if (table.caption !== "Saved views in this case") found.push(`the caption is ${JSON.stringify(table.caption)}`);
  if (JSON.stringify(table.columns) !== JSON.stringify(COLUMNS)) found.push(`the columns are ${JSON.stringify(table.columns)}`);
  if (table.rows.length !== sent.length) found.push(`${table.rows.length} rows were drawn for ${sent.length} views sent`);
  sent.forEach((id, i) => {
    const row = table.rows[i];
    const v = byId(id);
    if (!row) return;
    if (row.head !== v.name) found.push(`row ${i} is ${JSON.stringify(row.head)}, not ${JSON.stringify(v.name)}`);
    if (row.href !== viewHrefOf(caseId, id)) found.push(`row ${i}'s link is ${JSON.stringify(row.href)}, not ${viewHrefOf(caseId, id)}`);
    const who = v.shared ? "Shared with the case" : "Only you";
    if (row.cells[1] !== who) found.push(`row ${i} says ${JSON.stringify(row.cells[1])} of who sees it, not ${JSON.stringify(who)}`);
    if (row.cells[2] !== showsOf(v)) found.push(`row ${i} says ${JSON.stringify(row.cells[2])} of what it shows, not ${JSON.stringify(showsOf(v))}`);
    if (row.cells[3] !== utcStampOf(v.created_at)) found.push(`row ${i} says it was saved ${JSON.stringify(row.cells[3])}`);
  });
  return found;
}

/** What each row must offer: share on the reader's own private view, delete on each of the reader's own, nothing on another's. */
function offerProblems(html: string, caseId: string, sent: string[]): string[] {
  const table = viewsTableOf(html);
  if (!table) return ["the saved views have no table"];
  const found: string[] = [];
  sent.forEach((id, i) => {
    const v = byId(id);
    const raw = table.rows[i]?.raw[4] ?? "";
    const shares = formsOf(`<main>${raw}</main>`).filter((f) => f.fields["action"] === "share");
    const deletes = focusable(raw).filter((s) => s.href === askingOf(caseId, id));
    const mine = v.created_by === ME;
    if (shares.length !== (mine && !v.shared ? 1 : 0)) found.push(`row ${i} (${v.name}) offers ${shares.length} share buttons`);
    for (const f of shares) if (f.fields["view"] !== id || f.fields["case"] !== caseId || f.method !== "post" || f.action !== PATH) found.push(`row ${i}'s share form is ${JSON.stringify(f)}`);
    if (deletes.length !== (mine ? 1 : 0)) found.push(`row ${i} (${v.name}) offers ${deletes.length} delete links`);
    if (!mine && (/<form\b|<button\b/.test(raw) || /delete=/.test(raw))) found.push(`row ${i} (${v.name}), another's view, offers a control`);
  });
  return found;
}

/** What the boards sentence must be (CS49): said, with its link to the case's boards page. */
const boardsProblems = (html: string, caseId: string): string[] => {
  const found: string[] = [];
  if (!partText(html).includes("Whiteboards are not listed here.")) found.push("the boards sentence is not said");
  if (!focusable(partOf(html)).some((s) => s.href === boardsHrefOf(caseId))) found.push("the part has no link to the case's boards page");
  return found;
};

/** The case's page's stops, in order (CS60): the same function reads the real page and each planted one. */
const STOPS = [
  "#main",
  "/",
  // The frame's places (slice HM2): this reader's rights open the Glass.
  ...GLASS_PLACE_HREFS,
  "/account",
  "Sign out",
  // The page's contents (slice GR1e, the saved views among them), the drawing boards and timeline links with the case's facts
  // (slices GG4a and GG3c), its settings (GR1f1) and the assessment's (slice AE1).
  "#about",
  "#parts",
  "#brief",
  "#history",
  "#saved-views",
  // The case's settings and access (slice GR1f1), with the case's facts; then every page the case has (slice C1).
  `${pageOf("c-harbour")}&settings=1`,
  ...partHrefs("c-harbour", PAGES),
  viewHrefOf("c-harbour", "v-night"),
  // Slice GA1d: each row's link to the view's own conversation, first in its last cell.
  askAboutOf("c-harbour", "v-night"),
  mapOf("c-harbour", "v-night"),
  "Share with the case: Night berths",
  askingOf("c-harbour", "v-night"),
  viewHrefOf("c-harbour", "v-manifests"),
  askAboutOf("c-harbour", "v-manifests"),
  mapOf("c-harbour", "v-manifests"),
  viewHrefOf("c-harbour", "v-spring"),
  askAboutOf("c-harbour", "v-spring"),
  mapOf("c-harbour", "v-spring"),
  askingOf("c-harbour", "v-spring"),
  viewHrefOf("c-harbour", "v-ferry"),
  askAboutOf("c-harbour", "v-ferry"),
  mapOf("c-harbour", "v-ferry"),
  "Share with the case: Ferry lens",
  askingOf("c-harbour", "v-ferry"),
  viewHrefOf("c-harbour", "v-annex"),
  askAboutOf("c-harbour", "v-annex"),
  mapOf("c-harbour", "v-annex"),
  boardsHrefOf("c-harbour"),
  "name",
  "from-day",
  "from-month",
  "from-year",
  "to-day",
  "to-month",
  "to-year",
  "Save the view",
  PATH,
  "/",
  ...FOOTER_HREFS,
];
const stopsProblems = (html: string): string[] => {
  const stops = focusable(html).map((s) => s.href ?? s.name ?? s.text);
  return JSON.stringify(stops) === JSON.stringify(STOPS) ? [] : [`the stops are ${JSON.stringify(stops)}`];
};

/** The calls one render of a case's page must make, and no others: the person's rights last (slice GG4h, the Ownership page's link;
 * changed only for that read). */
const caseCalls = (id: string): string[] => {
  const e = encodeURIComponent(id);
  // The last but two is whether "Add a file" is offered (slice GG3e); the GOV.UK frame's own two reads follow (FRM1).
  return [`GET /v1/investigations/${e}`, `GET /v1/investigations/${e}/brief`, `GET /v1/investigations/${e}/history`, "GET /v1/investigations", `GET /v1/investigations/${e}/views`, "GET /v1/me", "GET /v1/me/rights", ...FRAME_READS];
};
const askingCalls = (id: string): string[] => {
  const e = encodeURIComponent(id);
  return [`GET /v1/investigations/${e}`, `GET /v1/investigations/${e}/brief`, `GET /v1/investigations/${e}/views`, "GET /v1/me", ...CASE_FRAME_READS];
};
const callProblems = (made: string[], want: string[]): string[] => (JSON.stringify(made) === JSON.stringify(want) ? [] : [`the page asked ${JSON.stringify(made)}, not ${JSON.stringify(want)}`]);

/** The error summary's items (each a link to a field) and the messages beside the fields. */
function problemsSaid(html: string): { summary: { text: string; href: string }[]; beside: Record<string, string> } {
  const main = mainOf(html);
  const box = /<div\b[^>]*role="alert"[^>]*>([\s\S]*?)<\/div>/.exec(main)?.[1] ?? "";
  const summary = [...box.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({ text: unescape(textOf(m[2] as string)).trim(), href: attr(m[1] as string, "href") ?? "" }));
  const beside: Record<string, string> = {};
  for (const m of main.matchAll(/<p\b[^>]*id="([a-z-]+)-error"[^>]*>([\s\S]*?)<\/p>/g)) beside[m[1] as string] = unescape(textOf(m[2] as string)).replace(/^\s*Error:\s*/, "").trim();
  return { summary, beside };
}

// ------------------------------------------------------------------------------------------------ the cases

describe("a case's saved views on the GOV.UK tree (scenario CS, rows CS45 to CS61)", () => {
  it("CS45: the views are a table in the order sent, each name a link to its view's page, who sees it and when it was saved", async () => {
    const w = await world();
    const res = await getAs(w, pageOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(viewsProblems(res.text, "c-harbour", SENT)).toEqual([]);
    expect(headings(mainOf(res.text)).find((h) => h.text === "Saved views")).toEqual({ level: 2, text: "Saved views" });
    // Not another's private view, not a board, not another case's view: the Conduit's list, nothing added.
    expect(partText(res.text)).not.toMatch(/Blake's own notes|Quay board|Ferry case's own/);
    expect(neverProblems(res.text)).toEqual([]);
    // The part comes after the brief and before the links back.
    const text = mainText(res.text);
    expect(text.indexOf("Brief")).toBeLessThan(text.indexOf("Saved views"));
    expect(text.indexOf("Saved views")).toBeLessThan(text.indexOf("Back to your cases"));
    // Another case's page lists that case's views alone.
    expect(viewsTableOf((await getAs(w, pageOf("c-ferry"))).text)?.rows.map((r) => r.head)).toEqual(["Ferry case's own"]);
    // A case with no view: one sentence, no table.
    const empty = await world({ views: [] });
    const none = await getAs(empty, pageOf("c-harbour"));
    expect(partText(none.text)).toContain("No saved views in this case yet.");
    expect(partOf(none.text)).not.toMatch(/<table|<caption|<th\b/);
  });

  it("CS46: a view of chosen nodes says how many this reader may see now, never its size, and the first of them by name", async () => {
    const w = await world();
    const rows = viewsTableOf((await getAs(w, pageOf("c-harbour"))).text)?.rows ?? [];
    expect(rows[0]?.cells[2]).toBe("3 items you can see First: Quay crane 4");
    // 40 chosen, 12 of them this reader's to see: the route's `chosen`, and the first they may see (the first two are hidden from them).
    expect(rows[1]?.cells[2]).toBe("12 items you can see First: Pier office");
    expect(rows[1]?.cells[2]).not.toMatch(/40/);
    const one = await world({ views: [{ id: "v-one", case_id: "c-harbour", name: "One", created_by: ME, created_at: "2026-10-01T08:00:00Z", shared: false, items: [{ label: "Lone tug" }] }] });
    expect(viewsTableOf((await getAs(one, pageOf("c-harbour"))).text)?.rows[0]?.cells[2]).toBe("1 item you can see First: Lone tug");
  });

  it("CS47: a view sent with no first item says no first item, and nothing of hidden ones", async () => {
    const w = await world();
    const rows = viewsTableOf((await getAs(w, pageOf("c-harbour"))).text)?.rows ?? [];
    // Every chosen item of the merged drawing is hidden from this reader: no first item, no count but `chosen`'s 0.
    expect(rows[4]?.cells[2]).toBe(`No items you can see ${MERGED}`);
    expect(rows[4]?.cells[2]).not.toMatch(/First|hidden|2/);
    expect(rows[3]?.cells[2]).toBe(`No items you can see ${CONVERTED}`);
  });

  it("CS48: a filtered view says its filter in words, a converted or merged one says so in words, and neither id is on the page", async () => {
    const w = await world();
    const rows = viewsTableOf((await getAs(w, pageOf("c-harbour"))).text)?.rows ?? [];
    expect(rows[2]?.cells[2]).toBe("Entity types: Person, Vehicle From 1 March 2026 to 30 April 2026");
    const ends: [View["filter"], string][] = [
      [{ entity_types: null, valid_from: "2026-03-01T00:00:00Z", valid_to: null }, "From 1 March 2026"],
      [{ entity_types: null, valid_from: null, valid_to: "2026-04-30T23:59:59Z" }, "Up to 30 April 2026"],
      [{ entity_types: ["Vessel"], valid_from: null, valid_to: null }, "Entity types: Vessel"],
      // A time near midnight is said as its day in UTC, never the reader's local day.
      [{ entity_types: null, valid_from: "2026-03-01T23:30:00Z", valid_to: null }, "From 1 March 2026"],
    ];
    for (const [filter, said] of ends) {
      const one = await world({ views: [{ id: "v-f", case_id: "c-harbour", name: "Filtered", created_by: ME, created_at: "2026-10-01T08:00:00Z", shared: false, ...(filter ? { filter } : {}) }] });
      expect(viewsTableOf((await getAs(one, pageOf("c-harbour"))).text)?.rows[0]?.cells[2], said).toBe(said);
    }
    // The converted and merged views (the owner, 28 November 2026): the route sends the retired case's id and the load's id to every
    // reader of a shared view, and the page says each in words, on its own row alone, and draws neither id.
    const res = await getAs(w, pageOf("c-harbour"));
    expect(rows.map((r) => r.cells[2]?.includes(CONVERTED))).toEqual([false, false, false, true, false]);
    expect(rows.map((r) => r.cells[2]?.includes(MERGED))).toEqual([false, false, false, false, true]);
    expect(idProblems(res.text)).toEqual([]);
    // Nor on the page that asks before the converted view is deleted, nor on the case's page drawn again after a form's error.
    expect(idProblems((await getAs(w, askingOf("c-harbour", "v-ferry"))).text)).toEqual([]);
    expect(idProblems((await postAs(w, saveFields({ name: "" }))).text)).toEqual([]);
    // Another's shared view, filtered, converted and merged at once: its filter, then both sentences, and neither id.
    const both = await world({
      views: [{ id: "v-b", case_id: "c-harbour", name: "Both", created_by: OTHER, created_at: "2026-10-01T08:00:00Z", shared: true, filter: { entity_types: ["Vessel"], valid_from: null, valid_to: null }, converted_from_case: "c-retired", merged_load: "load-8812" }],
    });
    const drawn = await getAs(both, pageOf("c-harbour"));
    expect(viewsTableOf(drawn.text)?.rows[0]?.cells[2]).toBe(`Entity types: Vessel ${CONVERTED} ${MERGED}`);
    expect(idProblems(drawn.text)).toEqual([]);
  });

  it("CS49: the part says whiteboards are not listed here, with a link to the case's boards page, and lists no board", async () => {
    const w = await world();
    const res = await getAs(w, pageOf("c-harbour"));
    expect(boardsProblems(res.text, "c-harbour")).toEqual([]);
    expect(viewsTableOf(res.text)?.rows.map((r) => r.head)).not.toContain("Quay board");
    const none = await world({ views: [] });
    expect(focusable(partOf((await getAs(none, pageOf("c-harbour"))).text)).map((s) => s.href)).toContain(boardsHrefOf("c-harbour"));
  });

  it("CS50: the save form sends one POST with name and filter alone, then a 303 back with the sentence, once", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    const form = formsOf(page.text).find((f) => f.fields["action"] === "save");
    expect(form).toBeDefined();
    expect(form?.method).toBe("post");
    expect(form?.action).toBe(PATH);
    expect(form?.fields["_csrf"]).toBe(w.csrf);
    expect(form?.fields["case"]).toBe("c-harbour");
    expect(Object.keys(form?.fields ?? {}).sort()).toEqual(["_csrf", "action", "case", "from-day", "from-month", "from-year", "name", "to-day", "to-month", "to-year"]);
    expect(form?.button).toBe("Save the view");
    expect(partText(page.text)).toContain("This form saves a date window. It cannot choose entity types");
    w.conduit.calls.splice(0);
    const res = await postAs(w, saveFields());
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(pageOf("c-harbour"));
    expect(writes(w.conduit)).toEqual(["POST /v1/investigations/c-harbour/views"]);
    const sent = JSON.parse(w.conduit.calls.at(-1)?.body ?? "{}") as Record<string, unknown>;
    expect(sent).toEqual({ name: "Spring arrivals", filter: { valid_from: "2026-03-01T00:00:00Z", valid_to: "2026-04-30T23:59:59Z" } });
    expect(Object.keys(sent).sort()).toEqual([...INPUT_CENSUS.CaseViewInput.sent].sort());
    expect("node_ids" in sent).toBe(false);
    const back = await getAs(w, pageOf("c-harbour"));
    expect(mainText(back.text)).toContain("Your view was saved. Only you can see it until you share it with the case.");
    expect(viewsTableOf(back.text)?.rows.at(-1)?.cells.slice(0, 3)).toEqual(["Spring arrivals", "Only you", "From 1 March 2026 to 30 April 2026"]);
    // The sentence is said once: the next render does not say it again, and another case's page never did.
    expect(mainText((await getAs(w, pageOf("c-harbour"))).text)).not.toContain("Your view was saved.");
    // A start alone, or an end alone, sends that end alone.
    for (const [over, filter] of [
      [{ "to-day": "", "to-month": "", "to-year": "" }, { valid_from: "2026-03-01T00:00:00Z" }],
      [{ "from-day": "", "from-month": "", "from-year": "" }, { valid_to: "2026-04-30T23:59:59Z" }],
    ] as const) {
      w.conduit.calls.splice(0);
      expect((await postAs(w, saveFields(over))).status).toBe(303);
      expect(JSON.parse(w.conduit.calls.at(-1)?.body ?? "{}")).toEqual({ name: "Spring arrivals", filter });
    }
  });

  it("CS51: a window that ends before it starts is said against the end date, what was typed is kept, and nothing is sent", async () => {
    const w = await world();
    const res = await postAs(w, saveFields({ "to-day": "28", "to-month": "2" }));
    expect(res.status).toBe(422);
    expect(writes(w.conduit)).toEqual([]);
    const said = problemsSaid(res.text);
    expect(said.summary).toEqual([{ text: "The end date must be the same as or after the start date", href: "#to-day" }]);
    expect(said.beside).toEqual({ to: "The end date must be the same as or after the start date" });
    expect(mainText(res.text)).toContain("There is a problem");
    expect(res.text).toMatch(/<title>Error: /);
    const form = formsOf(res.text).find((f) => f.fields["action"] === "save");
    expect(form?.fields).toMatchObject({ name: "Spring arrivals", "to-day": "28", "to-month": "2", "to-year": "2026", "from-day": "1" });
    // A 422 from the Conduit (one the page did not foresee) is said in the page's words, never the Conduit's.
    const refused = await world({ write_answer: { status: 422, body: { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, the window ends before it starts", input: null }] } } });
    const late = await postAs(refused, saveFields());
    expect(late.status).toBe(422);
    expect(mainText(late.text)).toContain("The view could not be saved as it was given. Check the name and the dates, and try again.");
    expect(neverProblems(late.text)).toEqual([]);
  });

  it("CS52: no date, a date that is not one, no name or a name too long is said against its field, and nothing is sent", async () => {
    const w = await world();
    const cases: [Record<string, string>, { text: string; href: string }[]][] = [
      [{ "from-day": "", "from-month": "", "from-year": "", "to-day": "", "to-month": "", "to-year": "" }, [{ text: "Enter a start date, an end date, or both", href: "#from-day" }]],
      [{ "from-day": "31", "from-month": "2" }, [{ text: "The start date must be a real date", href: "#from-day" }]],
      [{ "to-year": "26" }, [{ text: "The end date must be a real date", href: "#to-day" }]],
      [{ "from-month": "" }, [{ text: "The start date must be a real date", href: "#from-day" }]],
      [{ name: "" }, [{ text: "Enter a name for the view", href: "#view-name" }]],
      [{ name: "   " }, [{ text: "Enter a name for the view", href: "#view-name" }]],
      [{ name: "x".repeat(201) }, [{ text: "The name must be 200 characters or fewer", href: "#view-name" }]],
      [{ name: "", "to-day": "40" }, [{ text: "Enter a name for the view", href: "#view-name" }, { text: "The end date must be a real date", href: "#to-day" }]],
    ];
    for (const [over, summary] of cases) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, saveFields(over));
      expect(res.status, JSON.stringify(over)).toBe(422);
      expect(problemsSaid(res.text).summary, JSON.stringify(over)).toEqual(summary);
      expect(writes(w.conduit), JSON.stringify(over)).toEqual([]);
    }
    expect((await postAs(w, saveFields({ name: "x".repeat(200) }))).status).toBe(303);
    // Counted as the model counts: 200 characters outside the basic plane (400 UTF-16 units) is a name it takes (the review).
    expect((await postAs(w, saveFields({ name: "🚢".repeat(200) }))).status).toBe(303);
    expect((await postAs(w, saveFields({ name: "🚢".repeat(201) }))).status).toBe(422);
  });

  it("CS53: share is offered on the reader's own private views alone, sends one call, and says it is shared", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    expect(offerProblems(page.text, "c-harbour", SENT)).toEqual([]);
    expect(partText(page.text)).toContain("Sharing a view with the case cannot be undone");
    const share = formsOf(page.text).find((f) => f.fields["action"] === "share" && f.fields["view"] === "v-night");
    expect(share?.button).toBe("Share with the case: Night berths");
    expect(share?.fields["_csrf"]).toBe(w.csrf);
    w.conduit.calls.splice(0);
    const res = await postAs(w, { action: "share", case: "c-harbour", view: "v-night" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(pageOf("c-harbour"));
    expect(calls(w.conduit)).toEqual(["POST /v1/investigations/c-harbour/views/v-night/share"]);
    const back = await getAs(w, pageOf("c-harbour"));
    expect(mainText(back.text)).toContain("Your view is now shared with the case.");
    expect(viewsTableOf(back.text)?.rows[0]?.cells[1]).toBe("Shared with the case");
    expect(formsOf(back.text).filter((f) => f.fields["action"] === "share").map((f) => f.fields["view"])).toEqual(["v-ferry"]);
  });

  it("CS54: delete asks first on a page of its own, and only its button sends one DELETE, then says it was deleted", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    const link = focusable(partOf(page.text)).find((s) => s.href === askingOf("c-harbour", "v-spring"));
    expect(link?.text).toBe("Delete Spring window");
    w.conduit.calls.splice(0);
    const asking = await getAs(w, askingOf("c-harbour", "v-spring"));
    expect(asking.status).toBe(200);
    expect(writes(w.conduit)).toEqual([]);
    expect(callProblems(calls(w.conduit), askingCalls("c-harbour"))).toEqual([]);
    expect(headings(mainOf(asking.text))[0]).toEqual({ level: 1, text: "Delete the view “Spring window”?" });
    expect(mainText(asking.text)).toContain("Deleting a view deletes nothing else: what was drawn on it stays on the case.");
    const forms = formsOf(asking.text);
    expect(forms).toHaveLength(1);
    expect(forms[0]?.fields).toEqual({ _csrf: w.csrf, action: "delete", case: "c-harbour", view: "v-spring" });
    expect(forms[0]?.button).toBe("Delete the view");
    expect(focusable(mainOf(asking.text)).map((s) => s.href ?? s.text)).toEqual(["Delete the view", pageOf("c-harbour")]);
    w.conduit.calls.splice(0);
    const res = await postAs(w, { action: "delete", case: "c-harbour", view: "v-spring" });
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(pageOf("c-harbour"));
    expect(calls(w.conduit)).toEqual(["DELETE /v1/investigations/c-harbour/views/v-spring"]);
    const back = await getAs(w, pageOf("c-harbour"));
    expect(mainText(back.text)).toContain("Your view was deleted. Nothing else was deleted with it.");
    expect(viewsTableOf(back.text)?.rows.map((r) => r.head)).not.toContain("Spring window");
    // The asking page is the 404 page for another's view, another's private view, a view not there, and an empty or dot view.
    const unknown = await getAs(w, NOWHERE);
    for (const view of ["v-manifests", "v-private", "v-board", "v-gone", "v-ferry-case"]) {
      expect(refusalProblems(await getAs(w, askingOf("c-harbour", view)), unknown), view).toEqual([]);
    }
    for (const query of ["&delete=", "&delete=.", "&delete=..", "&delete=v-night&delete=v-ferry"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, `${pageOf("c-harbour")}${query}`), unknown), query).toEqual([]);
      expect(calls(w.conduit), query).toEqual([]);
    }
    expect(refusalProblems(await getAs(w, `${PATH}?delete=v-night`), unknown)).toEqual([]);
    // Nor with New case's address: a `delete` there is a `delete` with no case, and nothing is asked.
    w.conduit.calls.splice(0);
    expect(refusalProblems(await getAs(w, `${PATH}?new=1&delete=v-night`), unknown)).toEqual([]);
    expect(calls(w.conduit)).toEqual([]);
  });

  it("CS55: refusals are the 404 page after the case's gate, a hand post's too, and another's shared view is said in the page's words", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    // No level, another unit, no such case: the case's gate refuses first, and the views are never asked.
    for (const id of ["c-unshared", "c-elsewhere", "c-no-such-case"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, pageOf(id)), unknown), id).toEqual([]);
      expect(calls(w.conduit), id).toEqual([`GET /v1/investigations/${id}`]);
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, askingOf(id, "v-night")), unknown), id).toEqual([]);
      expect(calls(w.conduit), id).toEqual([`GET /v1/investigations/${id}`]);
    }
    // A reader without the right to investigate: the case's page is the 404 page (CS7), and the views are not asked.
    const unrighted = await world({ rights: [] });
    // (The unknown path's page holds the session's anti-forgery token, so it is read in the same session.)
    const unknownToThem = await getAs(unrighted, NOWHERE);
    expect(refusalProblems(await getAs(unrighted, pageOf("c-harbour")), unknownToThem)).toEqual([]);
    // The page that asks before a delete is the same 404 page for them, even for their own view (found by the review: it read no brief).
    expect(refusalProblems(await getAs(unrighted, askingOf("c-harbour", "v-night")), unknownToThem)).toEqual([]);
    expect(calls(unrighted.conduit).some((c) => c.includes("/views"))).toBe(false);
    // Each form posted by hand by such a reader: the Conduit's 403, and the same 404 page with none of its words.
    for (const fields of [saveFields(), { action: "share", case: "c-harbour", view: "v-night" }, { action: "delete", case: "c-harbour", view: "v-night" }]) {
      unrighted.conduit.calls.splice(0);
      const res = await postAs(unrighted, fields);
      expect(refusalProblems(res, unknownToThem), fields.action).toEqual([]);
      expect(writes(unrighted.conduit), fields.action).toHaveLength(1);
    }
    // A form for a case the reader may not see, and for a view they may not see or that is gone: the same page.
    for (const fields of [
      saveFields({ case: "c-unshared" }),
      { action: "share", case: "c-elsewhere", view: "v-night" },
      { action: "delete", case: "c-no-such-case", view: "v-night" },
      { action: "share", case: "c-harbour", view: "v-private" },
      { action: "delete", case: "c-harbour", view: "v-gone" },
    ]) {
      expect(refusalProblems(await postAs(w, fields), unknown), JSON.stringify(fields)).toEqual([]);
    }
    // Another's shared view: the reader can see it, so the page says why, in its own words.
    for (const action of ["share", "delete"]) {
      const res = await postAs(w, { action, case: "c-harbour", view: "v-manifests" });
      expect(res.status, action).toBe(403);
      expect(mainText(res.text), action).toContain("Only the person who saved a view can share or delete it.");
      expect(neverProblems(res.text), action).toEqual([]);
    }
    // The page that asks before a delete, for a view holding a slash: the 404 page, and nothing is asked.
    w.conduit.calls.splice(0);
    expect(refusalProblems(await getAs(w, askingOf("c-harbour", "v-night/share")), unknown)).toEqual([]);
    expect(calls(w.conduit)).toEqual([]);
    // A form posted to any other address of the page is none of the views': the 404 page, and nothing is asked.
    for (const address of [pageOf("c-harbour"), `${PATH}?delete=v-night`]) {
      const res = await request(w.app).post(address).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, action: "share", case: "c-harbour", view: "v-night" });
      expect(refusalProblems(res, unknown), address).toEqual([]);
      expect(calls(w.conduit), address).toEqual([]);
    }
    // A form that is none of the views': the 404 page, and nothing is asked.
    for (const fields of <Record<string, string>[]>[{}, { action: "rename", case: "c-harbour", view: "v-night" }, { action: "share", case: "c-harbour" }, { action: "share", case: "c-harbour", view: "" }, { action: "share", case: "c-harbour", view: "." }, { action: "delete", case: "c-harbour", view: ".." }, { action: "delete", case: "c-harbour", view: "v-night/share" }, { action: "share", case: "c-harbour/views", view: "v-night" }, { action: "share", view: "v-night" }, { action: "share", case: "..", view: "v-night" }]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await postAs(w, fields), unknown), JSON.stringify(fields)).toEqual([]);
      expect(calls(w.conduit), JSON.stringify(fields)).toEqual([]);
    }
  });

  it("CS56: a view or a filter missing a field, or of the wrong shape, or /v1/me without its id, is the could-not-be-read page", async () => {
    const body = (): Record<string, unknown>[] => SENT.map((id) => caseViewOf(byId(id), sample));
    const me = meOf(sample);
    expect(viewsPart("c-harbour", body(), me)).toBeDefined();
    expect([...VIEWS_REQUIRED].sort()).toEqual(["case_id", "chosen", "converted_from_case", "created_at", "created_by", "drawing", "filter", "first_item", "id", "merged_load", "name", "shared", "threshold", "window"]);
    expect([...FILTER_REQUIRED].sort()).toEqual(["entity_types", "valid_from", "valid_to"]);
    let tried = 0;
    for (const field of VIEWS_REQUIRED) {
      for (const index of [0, 2]) {
        const b = body();
        delete (b[index] as Record<string, unknown>)[field];
        expect(viewsPart("c-harbour", b, me), `${field} removed from view ${index}`).toBeUndefined();
        const shaped = body();
        (shaped[index] as Record<string, unknown>)[field] = { wrong: true };
        expect(viewsPart("c-harbour", shaped, me), `${field} of the wrong shape, view ${index}`).toBeUndefined();
        tried += 1;
      }
    }
    expect(tried).toBe(28);
    for (const field of FILTER_REQUIRED) {
      const b = body();
      delete ((b[2] as Record<string, unknown>)["filter"] as Record<string, unknown>)[field];
      expect(viewsPart("c-harbour", b, me), `filter.${field} removed`).toBeUndefined();
      const shaped = body();
      ((shaped[2] as Record<string, unknown>)["filter"] as Record<string, unknown>)[field] = 7;
      expect(viewsPart("c-harbour", shaped, me), `filter.${field} of the wrong shape`).toBeUndefined();
    }
    const wrong: [number, string, unknown][] = [
      [0, "chosen", -1],
      [0, "chosen", 1.5],
      [0, "chosen", "3"],
      [0, "created_at", "yesterday"],
      [0, "shared", "no"],
      [0, "drawing", null],
      [2, "window", { valid_from: "soon", valid_to: null }],
      [2, "window", { valid_to: null }],
      [2, "threshold", "high"],
      [2, "filter", { entity_types: [7], valid_from: null, valid_to: null }],
      [2, "filter", { entity_types: null, valid_from: "not a time", valid_to: null }],
      // Neither a view of chosen nodes nor a filtered one, or both at once: not a view the route sends.
      [0, "filter", { entity_types: null, valid_from: "2026-01-01T00:00:00Z", valid_to: null }],
      [2, "chosen", 4],
    ];
    for (const [index, field, value] of wrong) {
      const b = body();
      (b[index] as Record<string, unknown>)[field] = value;
      expect(viewsPart("c-harbour", b, me), `${field} = ${JSON.stringify(value)}`).toBeUndefined();
    }
    const neither = body();
    (neither[2] as Record<string, unknown>)["filter"] = null;
    expect(viewsPart("c-harbour", neither, me)).toBeUndefined();
    // A filter with no choice made, and a field neither model declares (both forbid one): not what the route sends (the review).
    const empty = body();
    (empty[2] as Record<string, unknown>)["filter"] = { entity_types: null, valid_from: null, valid_to: null };
    expect(viewsPart("c-harbour", empty, me)).toBeUndefined();
    const extra = body();
    (extra[0] as Record<string, unknown>)["colour"] = "red";
    expect(viewsPart("c-harbour", extra, me)).toBeUndefined();
    const extraFilter = body();
    ((extraFilter[2] as Record<string, unknown>)["filter"] as Record<string, unknown>)["places"] = [];
    expect(viewsPart("c-harbour", extraFilter, me)).toBeUndefined();
    for (const top of [null, {}, "x", [null], [7]]) expect(viewsPart("c-harbour", top, me), JSON.stringify(top)).toBeUndefined();
    for (const wrongMe of [null, {}, { id: 7 }, { id: "" }, "acct-reader", []]) expect(viewsPart("c-harbour", body(), wrongMe), JSON.stringify(wrongMe)).toBeUndefined();
    // Through the service: a missing field is the case's could-not-be-read page, never no views.
    const b = body();
    delete (b[1] as Record<string, unknown>)["chosen"];
    const w = await world({ views_answer: { status: 200, body: b } });
    const res = await getAs(w, pageOf("c-harbour"));
    expect(res.status).toBe(502);
    expect(mainText(res.text)).toContain("This case could not be read just now.");
    expect(mainText(res.text)).not.toContain("No saved views");
  });

  it("CS57: every field of the views' models is drawn, used, left out, sent or never sent; each class behaves as it says", async () => {
    expect(Object.keys(VIEWS_CENSUS).sort()).toEqual(["CaseView", "ViewFilter"]);
    expect(Object.keys(INPUT_CENSUS).sort()).toEqual(["CaseViewInput", "ViewFilter"]);
    expect(await viewsCensusProblems(VIEWS_CENSUS)).toEqual([]);
  });

  it("CS58: a form of the views without the anti-forgery token, or with a wrong one, is refused and asks nothing", async () => {
    const w = await world();
    for (const fields of [saveFields(), { action: "share", case: "c-harbour", view: "v-night" }, { action: "delete", case: "c-harbour", view: "v-night" }]) {
      for (const token of [null, "", "not-the-token", `${w.csrf}x`]) {
        w.conduit.calls.splice(0);
        const res = await postAs(w, fields, token);
        expect(res.status, `${fields.action} ${String(token)}`).toBe(403);
        expect(calls(w.conduit), `${fields.action} ${String(token)}`).toEqual([]);
      }
    }
  });

  it("CS59: one render asks each read once and nothing else; a write asks its route alone; a failed read of the views or of /v1/me is said", async () => {
    const w = await world();
    await getAs(w, pageOf("c-harbour")).set("Origin", "http://example.invalid");
    expect(callProblems(calls(w.conduit), caseCalls("c-harbour"))).toEqual([]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      for (const header of ["cookie", "origin", "referer", "x-csrf-token"]) expect(call.headers[header], header).toBeUndefined();
    }
    w.conduit.calls.splice(0);
    await getAs(w, askingOf("c-harbour", "v-night"));
    expect(callProblems(calls(w.conduit), askingCalls("c-harbour"))).toEqual([]);
    // A form's own error redraws the page from its own reads, GG3e's rights read among them, and writes nothing. It answers 4xx, so the frame makes neither of its two (HM2).
    w.conduit.calls.splice(0);
    await postAs(w, saveFields({ name: "" }));
    expect(callProblems(calls(w.conduit), caseCalls("c-harbour").slice(0, -FRAME_READS.length))).toEqual([]);
    // A write asks its one route and nothing before it, and its body carries nothing of the form's but name and filter.
    w.conduit.calls.splice(0);
    await postAs(w, { action: "delete", case: "c-harbour", view: "v-ferry" });
    expect(calls(w.conduit)).toEqual(["DELETE /v1/investigations/c-harbour/views/v-ferry"]);
    expect(w.conduit.calls[0]?.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
    // A failed read of the views or of /v1/me: the case could not be read, and nothing of the views is drawn.
    const failures: WorldOptions[] = [
      { views_answer: { status: 500, body: { detail: "boom" } } },
      { views_answer: { status: 200, body: "not json" } },
      { views_no_answer: true },
      { me_answer: { status: 503, body: { detail: "down" } } },
      { me_answer: { status: 200, body: { roles: [] } } },
      { me_no_answer: true },
    ];
    for (const options of failures) {
      const f = await world(options);
      for (const path of [pageOf("c-harbour"), askingOf("c-harbour", "v-night")]) {
        const res = await getAs(f, path);
        expect(res.status, `${path} ${JSON.stringify(options)}`).toBe(502);
        expect(mainText(res.text)).toContain("This case could not be read just now.");
        expect(mainText(res.text)).not.toMatch(/No saved views|Night berths/);
      }
    }
    const ended = unescape(refusalWords(401, undefined, ""));
    for (const options of [{ views_answer: { status: 401, body: { detail: "Not authenticated" } } }, { me_answer: { status: 401, body: { detail: "Not authenticated" } } }] as WorldOptions[]) {
      const f = await world(options);
      const res = await getAs(f, pageOf("c-harbour"));
      expect(res.status).toBe(401);
      expect(mainText(res.text)).toContain(ended);
    }
    // A write that the Conduit does not answer, or fails: said, and nothing is claimed done.
    for (const options of [{ write_answer: { status: 500, body: { detail: "boom" } } }, { conduitUrl: "http://127.0.0.1:9" }] as WorldOptions[]) {
      const f = await world(options);
      const res = await postAs(f, { action: "share", case: "c-harbour", view: "v-night" });
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(mainText(res.text)).not.toContain("now shared");
    }
    const ended401 = await world({ write_answer: { status: 401, body: { detail: "Not authenticated" } } });
    const res401 = await postAs(ended401, { action: "share", case: "c-harbour", view: "v-night" });
    expect(res401.status).toBe(401);
    expect(mainText(res401.text)).toContain(ended);
  });

  it("CS60: the case's page and the asking page have their stops in order, and neither needs a script", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    expect(structureProblems(page.text)).toEqual([]);
    expect(scriptsOffProblems(page.text)).toEqual([]);
    expect(stopsProblems(page.text)).toEqual([]);
    expect(STOPS).toEqual([
      "#main",
      "/",
      ...GLASS_PLACE_HREFS,
      "/account",
      "Sign out",
      "#about",
      "#parts",
      "#brief",
      "#history",
      "#saved-views",
      `${pageOf("c-harbour")}&settings=1`,
      ...partHrefs("c-harbour", PAGES),
      viewHrefOf("c-harbour", "v-night"),
      // Slice GA1d: each row's link to the view's own conversation, first in its last cell.
      askAboutOf("c-harbour", "v-night"),
      mapOf("c-harbour", "v-night"),
      "Share with the case: Night berths",
      askingOf("c-harbour", "v-night"),
      viewHrefOf("c-harbour", "v-manifests"),
      askAboutOf("c-harbour", "v-manifests"),
      mapOf("c-harbour", "v-manifests"),
      viewHrefOf("c-harbour", "v-spring"),
      askAboutOf("c-harbour", "v-spring"),
      mapOf("c-harbour", "v-spring"),
      askingOf("c-harbour", "v-spring"),
      viewHrefOf("c-harbour", "v-ferry"),
      askAboutOf("c-harbour", "v-ferry"),
      mapOf("c-harbour", "v-ferry"),
      "Share with the case: Ferry lens",
      askingOf("c-harbour", "v-ferry"),
      viewHrefOf("c-harbour", "v-annex"),
      askAboutOf("c-harbour", "v-annex"),
      mapOf("c-harbour", "v-annex"),
      boardsHrefOf("c-harbour"),
      "name",
      "from-day",
      "from-month",
      "from-year",
      "to-day",
      "to-month",
      "to-year",
      "Save the view",
      PATH,
      "/",
      ...FOOTER_HREFS,
    ]);
    expect(headings(mainOf(page.text)).map((h) => h.level)).toEqual([1, 2, 2, 2, ...Array<number>(partGroups("c-harbour", PAGES)).fill(3), 2, 3, 3, 2, 2, 3]);
    const asking = await getAs(w, askingOf("c-harbour", "v-night"));
    expect(structureProblems(asking.text)).toEqual([]);
    expect(scriptsOffProblems(asking.text)).toEqual([]);
    const failed = await postAs(w, saveFields({ name: "" }));
    expect(structureProblems(failed.text)).toEqual([]);
    expect(scriptsOffProblems(failed.text)).toEqual([]);
    for (const res of [page, asking, failed]) expect(res.text).toMatch(/<script type="application\/json" id="page-data"[^>]*>\{"page":"cases"\}<\/script>/);
  });

  describe("CS61: each check is red against the real page with one thing changed", () => {
    it("CS61: the views' checks fail for a view added, `chosen` as the size, a first item said hidden, the boards sentence gone", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour"))).text;
      expect(viewsProblems(real, "c-harbour", SENT)).toEqual([]);
      const rowsOf = (html: string): string[] => [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(partOf(html))?.[1] ?? "").matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
      const rows = rowsOf(real);
      expect(rows).toHaveLength(5);
      // The run of rows as served, first row's start to last row's end (GOV.UK's table puts whitespace between them).
      const run = real.slice(real.indexOf(rows[0] as string), real.indexOf(rows[rows.length - 1] as string) + (rows[rows.length - 1] as string).length);
      const withRows = (next: string[]): string => real.replace(run, next.join("\n"));
      const plants: [string, string][] = [
        // Another's private view added by the page from another read: a real row renamed, put after the others.
        ["another's private view added", withRows([...rows, (rows[1] as string).replace("Shared manifests", "Blake&#39;s own notes")])],
        ["a row skipped", withRows([rows[0] as string, rows[2] as string, rows[3] as string, rows[4] as string])],
        ["the rows sorted by name", withRows([rows[4] as string, rows[3] as string, rows[0] as string, rows[1] as string, rows[2] as string])],
        ["`chosen` said as the view's size", real.replace("12 items you can see", "A view of 12 items")],
        ["a shared view said as private", real.replace(/(Shared manifests<\/a><\/th>\s*<td\b[^>]*>\s*)Shared with the case/, "$1Only you")],
        ["the name not a link to the view's page", real.replace(/<a href="\/cases\/views\?case=c-harbour&amp;view=v-night">Night berths<\/a>/, "Night berths")],
        ["the view's link to the case's page", real.replace("/cases/views?case=c-harbour&amp;view=v-night", "/cases?case=c-harbour")],
      ];
      for (const [label, html] of plants) {
        expect(html, label).not.toBe(real);
        expect(viewsProblems(html, "c-harbour", SENT).length + neverProblems(html).length, label).toBeGreaterThan(0);
      }
      // The Annex drawing's row, as GOV.UK's table draws it (slice C7): its "shows" cell's sentence changed in place.
      const annex = /(>Annex drawing<\/a><\/th>\s*<td\b[^>]*>\s*Shared with the case\s*<\/td>\s*<td\b[^>]*>)<p>No items you can see<\/p>/;
      for (const to of ["<p>No items you can see (2 hidden)</p>", "<p>1 hidden item</p>"]) {
        const planted = real.replace(annex, `$1${to}`);
        expect(planted, to).not.toBe(real);
        expect(neverProblems(planted), to).not.toEqual([]);
      }
      const noBoards = real.replace(/<p>Whiteboards are not listed here\. <a[^>]*>[^<]*<\/a><\/p>/, "");
      expect(noBoards).not.toBe(real);
      expect(boardsProblems(real, "c-harbour")).toEqual([]);
      expect(boardsProblems(noBoards, "c-harbour")).not.toEqual([]);
    });

    it("CS61: the converted and merged checks fail for a sentence left out, and for either id drawn in words, an attribute or a comment", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour"))).text;
      expect(viewsProblems(real, "c-harbour", SENT)).toEqual([]);
      expect(idProblems(real)).toEqual([]);
      for (const sentence of [CONVERTED, MERGED]) {
        const planted = real.replace(`<p>${sentence}</p>`, "");
        expect(planted, sentence).not.toBe(real);
        expect(viewsProblems(planted, "c-harbour", SENT), sentence).toHaveLength(1);
      }
      for (const [sentence, id] of [[CONVERTED, "c-retired"], [MERGED, "load-8812"]] as const) {
        const plants = [
          real.replace(`<p>${sentence}</p>`, `<p>${sentence}: ${id}</p>`),
          real.replace(`<p>${sentence}</p>`, `<p data-from="${id}">${sentence}</p>`),
          real.replace(`<p>${sentence}</p>`, `<p>${sentence}</p><!-- ${id} -->`),
        ];
        for (const planted of plants) {
          expect(planted, id).not.toBe(real);
          expect(idProblems(planted), id).toEqual([`the page holds the id ${id}`]);
        }
      }
    });

    it("CS61: the offer's check fails for share on another's view or on a shared one, and for delete on another's", async () => {
      const w = await world();
      const real = (await getAs(w, pageOf("c-harbour"))).text;
      expect(offerProblems(real, "c-harbour", SENT)).toEqual([]);
      const share = /<form method="post" action="\/cases">(?:(?!<\/form>)[\s\S])*?value="v-night"(?:(?!<\/form>)[\s\S])*?<\/form>/.exec(partOf(real))?.[0] ?? "";
      expect(share).toContain('value="share"');
      const deleteLink = /<a href="\/cases\?case=c-harbour&amp;delete=v-night">[\s\S]*?<\/a>/.exec(real)?.[0] ?? "";
      expect(deleteLink).not.toBe("");
      const manifestsCell = /(Shared manifests<\/a><\/th>(?:\s*<td\b[^>]*>[\s\S]*?<\/td>){3}\s*<td\b[^>]*>)/;
      const springCell = /(Spring window<\/a><\/th>(?:\s*<td\b[^>]*>[\s\S]*?<\/td>){3}\s*<td\b[^>]*>)/;
      const plants: [string, string][] = [
        ["share on another's view", real.replace(manifestsCell, `$1${share.replace(/v-night/g, "v-manifests")}`)],
        ["share on one's own shared view", real.replace(springCell, `$1${share.replace(/v-night/g, "v-spring")}`)],
        ["delete on another's view", real.replace(manifestsCell, `$1${deleteLink.replace(/v-night/g, "v-manifests")}`)],
        ["share taken off one's own private view", real.replace(share, "")],
        ["delete taken off one's own view", real.replace(deleteLink, "")],
      ];
      for (const [label, html] of plants) {
        expect(html, label).not.toBe(real);
        expect(offerProblems(html, "c-harbour", SENT), label).not.toEqual([]);
      }
    });

    it("CS61: the calls' check fails for the views read twice or not read; the refusal for the Conduit's words; scripts off for a script", async () => {
      expect(callProblems([...caseCalls("c-harbour"), "GET /v1/investigations/c-harbour/views"], caseCalls("c-harbour"))).not.toEqual([]);
      expect(callProblems(caseCalls("c-harbour").slice(0, 4), caseCalls("c-harbour"))).not.toEqual([]);
      // The views read before the case's gate: the order is the check's, not only the set.
      const early = [...caseCalls("c-harbour")];
      [early[0], early[4]] = [early[4] as string, early[0] as string];
      expect(callProblems(early, caseCalls("c-harbour"))).not.toEqual([]);
      const w = await world();
      const unknown = await getAs(w, NOWHERE);
      const refused = await postAs(w, { action: "share", case: "c-harbour", view: "v-private" });
      expect(refusalProblems(refused, unknown)).toEqual([]);
      expect(refusalProblems({ status: 404, text: refused.text.replace("</main>", "<p>view_not_found</p></main>") }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
      const real = (await getAs(w, pageOf("c-harbour"))).text;
      expect(scriptsOffProblems(real.replace("</main>", '<script src="/x.js"></script></main>'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace('<form method="post" action="/cases">', '<form method="get" action="/cases">'))).not.toEqual([]);
      // The page's own first button (the frame's Search, before the main landmark since FE1, is the frame's).
      expect(scriptsOffProblems(real.replace(/(<main\b[\s\S]*?)<button /, '$1<button onclick="x()" '))).not.toEqual([]);
      expect(structureProblems(real.replace(/<label\b[^>]*for="view-name"[^>]*>[\s\S]*?<\/label>/, ""))).not.toEqual([]);
      expect(structureProblems(real.replace("<h3", "<h4").replace("</h3>", "</h4>"))).not.toEqual([]);
      // A form out of the tab order, or a stop moved: the stops' order is compared whole, as CS60 compares it.
      expect(stopsProblems(real)).toEqual([]);
      expect(stopsProblems(real.replace(/<button type="submit"([^>]*>\s*Share with the case)/, '<button type="submit" tabindex="-1"$1'))).not.toEqual([]);
      const boardsLink = /<a href="\/cases\/boards[^>]*>See this case[^<]*<\/a>/.exec(real)?.[0] ?? "";
      expect(boardsLink).not.toBe("");
      expect(stopsProblems(real.replace(boardsLink, "").replace("</main>", `${boardsLink}</main>`))).not.toEqual([]);
    });

    it("CS61: the error check fails for a window sent, the Conduit's 422 shown, a form with no date sent", async () => {
      const w = await world();
      const real = await postAs(w, saveFields({ "to-day": "28", "to-month": "2" }));
      expect(problemsSaid(real.text).summary).toHaveLength(1);
      expect(problemsSaid(real.text.replace(/<div\b[^>]*role="alert"[\s\S]*?<\/div>/, "")).summary).toEqual([]);
      expect(problemsSaid(real.text.replace('href="#to-day"', 'href="#from-day"')).summary[0]?.href).toBe("#from-day");
      expect(neverProblems(real.text.replace("</main>", "<p>Value error, the window ends before it starts</p></main>"))).not.toEqual([]);
      expect(writes(w.conduit)).toEqual([]);
    });

    // The census renders the page once per field: about 1 to 2 s alone, past Vitest's default 5 s in a full run on a loaded machine (slice GRAPH2). No speed is asserted here.
    it("CS61: the reader fails for a missing field read as empty, and the census for a used field shown or a field in the wrong class", async () => {
      const body = SENT.map((id) => caseViewOf(byId(id), sample));
      const me = meOf(sample);
      // A reader that took a missing `threshold` as none: the real view given a default for it draws, where the real one refuses.
      const lenient = (b: Record<string, unknown>[]): unknown => viewsPart("c-harbour", b.map((row) => ({ threshold: null, ...row })), me);
      const without = body.map((row) => ({ ...row }));
      delete (without[0] as Record<string, unknown>)["threshold"];
      expect(viewsPart("c-harbour", without, me)).toBeUndefined();
      expect(lenient(without)).toBeDefined();
      const moved = (field: string, from: "drawn" | "used" | "left", to: "drawn" | "used" | "left"): ViewsCensus => {
        const c = VIEWS_CENSUS.CaseView;
        const lists: Record<string, string[]> = { drawn: [...c.drawn], used: [...c.used], left: [...c.left] };
        lists[from] = (lists[from] as string[]).filter((f) => f !== field);
        (lists[to] as string[]).push(field);
        return { ...VIEWS_CENSUS, CaseView: { drawn: lists["drawn"] as string[], used: lists["used"] as string[], left: lists["left"] as string[] } };
      };
      expect(await viewsCensusProblems(moved("window", "left", "drawn"))).toContain("CaseView.window is drawn but changes nothing");
      expect(await viewsCensusProblems(moved("shared", "drawn", "left"))).toContain("CaseView.shared is left out but changes the page");
      expect(await viewsCensusProblems(moved("created_by", "used", "left"))).toContain("CaseView.created_by is left out but changes the page");
      for (const field of ["converted_from_case", "merged_load"]) {
        expect(await viewsCensusProblems(moved(field, "used", "left"))).toContain(`CaseView.${field} is left out but changes the page`);
      }
      expect(await viewsCensusProblems(moved("name", "drawn", "used"))).toContain("CaseView.name is used but its value is on the page");
      // Each census renders the page several times, each render with the frame's own two reads (HM2, SB2): past the default 5 s here.
    }, 30_000);

    it("CS61: the fixture Conduit refuses what the real views routes refuse, in their order", async () => {
      const w = await world({ rights: [] });
      const ask = async (path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${w.conduit.url}${path}`, init);
        return { status: res.status, body: res.status === 204 ? null : await res.json() };
      };
      const as = { headers: { Authorization: `Bearer ${w.reader.token}`, "Content-Type": "application/json" } };
      expect(await ask("/v1/investigations/c-harbour/views")).toEqual({ status: 401, body: { detail: "Not authenticated" } });
      expect(await ask("/v1/me", { method: "POST", ...as })).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
      expect(await ask("/v1/investigations/c-harbour/views", { method: "PUT", ...as })).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
      expect(await ask("/v1/investigations/c-harbour/views/v-night/share", { method: "GET", ...as })).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
      // The right before the case's gate: no level and no right is the right's refusal.
      expect(await ask("/v1/investigations/c-no-such-case/views", { method: "POST", body: "{}", ...as })).toEqual({ status: 403, body: rightRefusal("investigate") });
      // Listing needs only the level: a reader without the right is listed to.
      expect((await ask("/v1/investigations/c-harbour/views", as)).status).toBe(200);
      expect(await ask("/v1/investigations/c-unshared/views", as)).toEqual({ status: 404, body: { error: "investigation_not_found" } });
      const w2 = await world();
      const as2 = { headers: { Authorization: `Bearer ${w2.reader.token}`, "Content-Type": "application/json" } };
      const ask2 = async (path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${w2.conduit.url}${path}`, init);
        return { status: res.status, body: res.status === 204 ? null : await res.json() };
      };
      // The case's gate before the body.
      expect((await ask2("/v1/investigations/c-elsewhere/views", { method: "POST", body: "{}", ...as2 })).status).toBe(404);
      const refusedBody = async (body: unknown): Promise<string> => {
        const r = await ask2("/v1/investigations/c-harbour/views", { method: "POST", body: JSON.stringify(body), ...as2 });
        expect(r.status, JSON.stringify(body)).toBe(422);
        return ((r.body as { detail: { msg: string }[] }).detail[0] as { msg: string }).msg;
      };
      expect(await refusedBody({ name: "N", node_ids: [], filter: { valid_from: "2026-01-01T00:00:00Z" } })).toContain("exactly one");
      expect(await refusedBody({ name: "N" })).toContain("exactly one");
      expect(await refusedBody({ name: "", filter: { valid_from: "2026-01-01T00:00:00Z" } })).toContain("1 to 200");
      expect(await refusedBody({ name: "N", filter: {} })).toContain("choose entity types, a date window, or both");
      expect(await refusedBody({ name: "N", filter: { valid_from: "2026-02-01T00:00:00Z", valid_to: "2026-01-01T00:00:00Z" } })).toContain("the window ends before it starts");
      expect(await refusedBody({ name: "N", filter: { valid_from: "soon" } })).toContain("datetime");
      expect(await refusedBody({ name: "N", filter: { valid_from: "2026-01-01T00:00:00Z" }, colour: "red" })).toContain("Extra inputs");
      expect(await refusedBody({ name: "N", filter: { valid_from: "2026-01-01T00:00:00Z", places: [] } })).toContain("Extra inputs");
      // The view after the case: another's private view and a board are not found; another's shared view is not theirs to change.
      expect(await ask2("/v1/investigations/c-harbour/views/v-private/share", { method: "POST", ...as2 })).toEqual({ status: 404, body: VIEW_NOT_FOUND });
      // The lookup has no drawing filter, as the store's has none: the reader's own board is theirs to delete here.
      expect((await ask2("/v1/investigations/c-harbour/views/v-board", { method: "DELETE", ...as2 })).status).toBe(204);
      expect(await ask2("/v1/investigations/c-ferry/views/v-night", { method: "DELETE", ...as2 })).toEqual({ status: 404, body: VIEW_NOT_FOUND });
      expect(await ask2("/v1/investigations/c-harbour/views/v-manifests/share", { method: "POST", ...as2 })).toEqual({ status: 403, body: NOT_THE_CREATOR });
      // What it sends: the reader's own and the shared, never a board or another's private one, in the store's order.
      const listed = (await ask2("/v1/investigations/c-harbour/views", as2)).body as { id: string; chosen: number | null; first_item: string | null }[];
      expect(listed.map((v) => v.id)).toEqual(SENT);
      expect(listed.map((v) => v.chosen)).toEqual([3, 12, null, 0, 0]);
      expect(listed.map((v) => v.first_item)).toEqual(["Quay crane 4", "Pier office", null, null, null]);
      expect((await ask2("/v1/investigations/c-harbour/views/v-night", as2)).status).toBe(500);
    });
  });
});

// ------------------------------------------------------------------------------------------------ the census (CS57)

type ViewsCensus = { CaseView: { drawn: readonly string[]; used: readonly string[]; left: readonly string[] }; ViewFilter: { drawn: readonly string[]; used: readonly string[]; left: readonly string[] } };

/** A different valid value for each field of `CaseView` and `ViewFilter`, keeping the view a valid one of its kind. */
const OTHER_VALUE: Record<string, Record<string, unknown>> = {
  CaseView: {
    id: "v-renamed",
    case_id: "c-other",
    name: "Renamed view",
    created_by: OTHER,
    created_at: "2025-01-03T04:05:00Z",
    shared: true,
    chosen: 7,
    first_item: "Another first",
    filter: null,
    window: { valid_from: "2025-01-01T00:00:00Z", valid_to: null },
    threshold: 0.3,
    drawing: true,
    converted_from_case: "c-another-retired",
    merged_load: "load-another",
  },
  ViewFilter: { entity_types: ["Vessel"], valid_from: "2025-05-05T00:00:00Z", valid_to: "2025-06-06T00:00:00Z" },
};

/** Every field the census says is drawn that changes nothing, left out that changes the page, or used that is shown: the same function
 * reads the real census and each planted one (CS61). A view of chosen nodes is changed for `CaseView` (the first row), and the filtered
 * one for `ViewFilter` (the third); `filter` itself is changed on the filtered row, to another filter. */
async function viewsCensusProblems(census: ViewsCensus): Promise<string[]> {
  const found: string[] = [];
  const draw = async (change?: (rows: Record<string, unknown>[]) => void): Promise<string> => {
    const rows = SENT.map((id) => caseViewOf(byId(id), { ...sample, token: "fixed" }));
    change?.(rows);
    const w = await world({ views_answer: { status: 200, body: rows } });
    const res = await getAs(w, pageOf("c-harbour"));
    if (res.status !== 200) found.push(`the page answered ${res.status}`);
    // Each world is a session of its own, with its own anti-forgery token in the forms: not a field of the views.
    return partOf(res.text).replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
  };
  const base = await draw();
  for (const model of ["CaseView", "ViewFilter"] as const) {
    const { drawn, used, left } = census[model];
    const fields = [...drawn, ...used, ...left];
    if (JSON.stringify(Object.keys(OTHER_VALUE[model] ?? {}).sort()) !== JSON.stringify([...fields].sort())) found.push(`the census of ${model} is not the fields the test can change`);
    for (const field of fields) {
      const value = (OTHER_VALUE[model] as Record<string, unknown>)[field];
      const changed = await draw((rows) => {
        if (model === "ViewFilter") ((rows[2] as Record<string, unknown>)["filter"] as Record<string, unknown>)[field] = value;
        else if (field === "filter") (rows[2] as Record<string, unknown>)["filter"] = OTHER_VALUE["ViewFilter"];
        else (rows[0] as Record<string, unknown>)[field] = value;
      });
      const moved = changed !== base;
      if (drawn.includes(field) && !moved) found.push(`${model}.${field} is drawn but changes nothing`);
      if (left.includes(field) && moved) found.push(`${model}.${field} is left out but changes the page`);
      if (used.includes(field) && !moved) found.push(`${model}.${field} is used but changes nothing`);
      if (used.includes(field) && typeof value === "string" && changed.includes(value)) found.push(`${model}.${field} is used but its value is on the page`);
      if (used.includes(field) && typeof value === "string" && base.includes(String(caseViewOf(byId(SENT[0] as string), sample)[field]))) found.push(`${model}.${field} is used but its value is on the page`);
    }
  }
  return found;
}
