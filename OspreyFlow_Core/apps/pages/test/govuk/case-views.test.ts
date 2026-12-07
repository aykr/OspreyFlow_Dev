/**
 * A case's saved views on its page, on the GOV.UK tree (slice GR1d; ADR-144 decisions 1 to 5; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS
 * row `cases-and-views`; scenario CS's rows CS45 to CS61 of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). FC1 (the owner's R96; the
 * conductor's ruling C-0154, Q1 (a)): the page lists and opens no saved view, and keeps only the save form the working-set cap's held
 * option opens (Q2). The rows that proved the list (CS45 to CS49, CS53, CS54 and CS57) now prove it gone, in the last describe. The owner's rulings of
 * 26 November 2026 on GR1d's draft: every proposal (a) (D274); who made a view left out for 0.7.0 (D268); the address in the query form,
 * as a part of the case's page (GR1a's question 1 (a)). `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this
 * file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real views
 * routes refuse, in their order (`casesConduit.ts`), and whose store a save changes.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a save that sends more than `name` and `filter`, or none, or no 303 and sentence after it                          -> CS50
 *  - a window ending before it starts sent, or said in the Conduit's words                                              -> CS51
 *  - no date, no name, a name too long, a date that is not one: sent, or not said against its field                     -> CS52
 *  - a refusal told apart, a hand post's refusal in the Conduit's words                                                 -> CS55
 *  - a missing or wrong field read as empty (the strict reader the save's answer and the map's choose still use)       -> CS56
 *  - a write without the anti-forgery token carried out                                                                 -> CS58
 *  - a read made twice or not made, a write's failure said as done                                                      -> CS59
 *  - a stop out of order, a script, a handler, an inline style                                                          -> CS60
 *  - a saved view read, listed or linked on the case's page; the save form or its anchor gone                           -> CS45
 *  - the case's views as a page of their own still answered                                                             -> CS46
 *  - a view saved not said with a link to its page                                                                      -> CS47
 *  - a link to a page the save's answer did not name, or a retired case's or a load's id drawn                         -> CS48
 *  - the list's whiteboards sentence back, or the case's whiteboards not linked                                        -> CS49
 *  - a share offered or sent                                                                                            -> CS53
 *  - a delete offered, asked or sent                                                                                    -> CS54
 *  - the census not the strict reader's, or a short answer read as a view                                              -> CS57
 * Every planted fault is the real page (or the real view) with one thing changed, run through the same function that finds nothing in
 * the real one (CS61, rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { FRAME_READS, GLASS_PLACE_HREFS, GLASS_PLACE_STOPS } from "../support/frameRead.js";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { partGroups, partHrefs } from "../support/caseParts.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { FILTER_REQUIRED, INPUT_CENSUS, VIEWS_CENSUS, VIEWS_REQUIRED, savedViewOf, viewsPart } from "../../server/views/caseViewsWords.js";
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
/** Words the page must never say: the Conduit's words, a hidden item's name, a board's, another's private view's, and "hidden". */
const NEVER_SAID = ["Value error", "Customs locker", "Sealed ledger", "Withheld crate", "Annex shed", "Annex yard", "Quay board", "Blake's own notes", "hidden", "Hidden"];
const neverProblems = (html: string): string[] => [
  ...NEVER_HELD.filter((word) => strip(html).includes(word)).map((word) => "the page holds " + JSON.stringify(word)),
  ...NEVER_SAID.filter((word) => unescape(textOf(strip(html))).includes(word)).map((word) => "the page says " + JSON.stringify(word)),
];

// ------------------------------------------------------------------------------------------------ what the page should draw

const byId = (id: string): View => VIEWS.find((v) => v.id === id) as View;
const sample: Reader = { token: "t", unit: UNIT, rights: ["investigate"], levels: LEVELS, account: ME };

/** The case's page's stops, in order (CS60): the same function reads the real page and each planted one. */
const STOPS = [
  "#main",
  "/",
  // The frame's places (slice HM2): this reader's rights open the Glass.
  ...GLASS_PLACE_HREFS,
  "/account",
  "Sign out",
  // The page's contents (slice GR1e, the save form among them), the drawing boards and timeline links with the case's facts
  // (slices GG4a and GG3c), its settings (GR1f1) and the assessment's (slice AE1).
  "#about",
  "#parts",
  "#brief",
  "#history",
  "#saved-views",
  // The case's settings and access (slice GR1f1), with the case's facts; then every page the case has (slice C1). FC1: no view's row.
  `${pageOf("c-harbour")}&settings=1`,
  ...partHrefs("c-harbour", PAGES),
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
  // FC1 (C-0154, Q1 (a)): no saved view is read, so neither the views nor `GET /v1/me` (whose views were the reader's own).
  return [`GET /v1/investigations/${e}`, `GET /v1/investigations/${e}/brief`, `GET /v1/investigations/${e}/history`, "GET /v1/investigations", "GET /v1/me/rights", ...FRAME_READS];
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

describe("a case's save form on the GOV.UK tree (scenario CS, rows CS50 to CS61; FC1 took the list's rows away)", () => {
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
    expect(mainText(page.text)).toContain("This form saves a date window. It cannot choose entity types");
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
    expect(mainText(back.text)).toContain("Your view “Spring arrivals” was saved. Only you can see it.");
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

  it("CS55: refusals are the 404 page after the case's gate, a hand post's too", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    // No level, another unit, no such case: the case's gate refuses first, and nothing more is asked.
    for (const id of ["c-unshared", "c-elsewhere", "c-no-such-case"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, pageOf(id)), unknown), id).toEqual([]);
      expect(calls(w.conduit), id).toEqual([`GET /v1/investigations/${id}`]);
    }
    // A reader without the right to investigate: the case's page is the 404 page (CS7).
    const unrighted = await world({ rights: [] });
    // (The unknown path's page holds the session's anti-forgery token, so it is read in the same session.)
    const unknownToThem = await getAs(unrighted, NOWHERE);
    expect(refusalProblems(await getAs(unrighted, pageOf("c-harbour")), unknownToThem)).toEqual([]);
    expect(calls(unrighted.conduit).some((c) => c.includes("/views"))).toBe(false);
    // The save posted by hand by such a reader: the Conduit's 403, and the same 404 page with none of its words.
    unrighted.conduit.calls.splice(0);
    expect(refusalProblems(await postAs(unrighted, saveFields()), unknownToThem)).toEqual([]);
    expect(writes(unrighted.conduit)).toHaveLength(1);
    // A save for a case the reader may not see: the same page.
    expect(refusalProblems(await postAs(w, saveFields({ case: "c-unshared" })), unknown)).toEqual([]);
    // A form posted to any other address of the page is not the save form: the 404 page, and nothing is asked.
    for (const address of [pageOf("c-harbour"), `${PATH}?delete=v-night`]) {
      w.conduit.calls.splice(0);
      const res = await request(w.app).post(address).set("Cookie", w.cookie).type("form").send({ _csrf: w.csrf, ...saveFields() });
      expect(refusalProblems(res, unknown), address).toEqual([]);
      expect(calls(w.conduit), address).toEqual([]);
    }
    // A form that is not the save form (a share or a delete among them, which no page draws since FC1): the 404 page, and nothing is asked.
    for (const fields of <Record<string, string>[]>[{}, { action: "rename", case: "c-harbour", view: "v-night" }, { action: "share", case: "c-harbour", view: "v-night" }, { action: "delete", case: "c-harbour", view: "v-night" }, saveFields({ view: "v-night" }), saveFields({ case: "" }), saveFields({ case: "." }), saveFields({ case: "c-harbour/views" }), saveFields({ case: ".." }), { ...saveFields(), case: undefined as unknown as string }]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await postAs(w, fields), unknown), JSON.stringify(fields)).toEqual([]);
      expect(calls(w.conduit), JSON.stringify(fields)).toEqual([]);
    }
  });

  it("CS56: a view or a filter missing a field, or of the wrong shape, or /v1/me without its id, is not read (the strict reader)", () => {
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
  });

  it("CS58: the save form without the anti-forgery token, or with a wrong one, is refused and asks nothing", async () => {
    const w = await world();
    for (const fields of [saveFields()]) {
      for (const token of [null, "", "not-the-token", `${w.csrf}x`]) {
        w.conduit.calls.splice(0);
        const res = await postAs(w, fields, token);
        expect(res.status, `${fields.action} ${String(token)}`).toBe(403);
        expect(calls(w.conduit), `${fields.action} ${String(token)}`).toEqual([]);
      }
    }
  });

  it("CS59: one render asks each read once and nothing else, no saved view among them; a write asks its route alone; a failed write is said", async () => {
    const w = await world();
    await getAs(w, pageOf("c-harbour")).set("Origin", "http://example.invalid");
    expect(callProblems(calls(w.conduit), caseCalls("c-harbour"))).toEqual([]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      for (const header of ["cookie", "origin", "referer", "x-csrf-token"]) expect(call.headers[header], header).toBeUndefined();
    }
    // A form's own error redraws the page from its own reads, GG3e's rights read among them, and writes nothing. It answers 4xx, so the frame makes neither of its two (HM2).
    w.conduit.calls.splice(0);
    await postAs(w, saveFields({ name: "" }));
    expect(callProblems(calls(w.conduit), caseCalls("c-harbour").slice(0, -FRAME_READS.length))).toEqual([]);
    // A write asks its one route and nothing before it, and its body carries nothing of the form's but name and filter.
    w.conduit.calls.splice(0);
    await postAs(w, saveFields());
    expect(calls(w.conduit)).toEqual(["POST /v1/investigations/c-harbour/views"]);
    expect(w.conduit.calls[0]?.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
    // A views read or a `GET /v1/me` that would fail is never made, so it changes nothing (FC1).
    for (const options of [{ views_answer: { status: 500, body: { detail: "boom" } } }, { me_no_answer: true }] as WorldOptions[]) {
      const f = await world(options);
      expect((await getAs(f, pageOf("c-harbour"))).status, JSON.stringify(options)).toBe(200);
    }
    const ended = unescape(refusalWords(401, undefined, ""));
    // A write that the Conduit does not answer, or fails: said, and nothing is claimed done.
    for (const options of [{ write_answer: { status: 500, body: { detail: "boom" } } }, { conduitUrl: "http://127.0.0.1:9" }] as WorldOptions[]) {
      const f = await world(options);
      const res = await postAs(f, saveFields());
      expect(res.status, JSON.stringify(options)).toBe(502);
      expect(mainText(res.text)).not.toContain("was saved");
    }
    const ended401 = await world({ write_answer: { status: 401, body: { detail: "Not authenticated" } } });
    const res401 = await postAs(ended401, saveFields());
    expect(res401.status).toBe(401);
    expect(mainText(res401.text)).toContain(ended);
  });

  it("CS60: the case's page has its stops in order, and needs no script", async () => {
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
    // FC1: the saved views' heading and its save form's third-level one are one second-level heading, the form's.
    expect(headings(mainOf(page.text)).map((h) => h.level)).toEqual([1, 2, 2, 2, ...Array<number>(partGroups("c-harbour", PAGES)).fill(3), 2, 3, 3, 2, 2]);
    const failed = await postAs(w, saveFields({ name: "" }));
    expect(structureProblems(failed.text)).toEqual([]);
    expect(scriptsOffProblems(failed.text)).toEqual([]);
    for (const res of [page, failed]) expect(res.text).toMatch(/<script type="application\/json" id="page-data"[^>]*>\{"page":"cases"\}<\/script>/);
  });

  describe("CS61: each check is red against the real page with one thing changed", () => {
    it("CS61: the calls' check fails for the views read again or the rights not read; the refusal for the Conduit's words; scripts off for a script", async () => {
      // FC1: the views read put back, where the old page made it, is a call the page must not make.
      const withViews = [...caseCalls("c-harbour")];
      withViews.splice(4, 0, "GET /v1/investigations/c-harbour/views", "GET /v1/me");
      expect(callProblems(withViews, caseCalls("c-harbour"))).not.toEqual([]);
      expect(callProblems(caseCalls("c-harbour").slice(0, 4), caseCalls("c-harbour"))).not.toEqual([]);
      // The rights read before the case's gate: the order is the check's, not only the set.
      const early = [...caseCalls("c-harbour")];
      [early[0], early[4]] = [early[4] as string, early[0] as string];
      expect(callProblems(early, caseCalls("c-harbour"))).not.toEqual([]);
      const w = await world();
      const unknown = await getAs(w, NOWHERE);
      const refused = await postAs(w, saveFields({ case: "c-unshared" }));
      expect(refusalProblems(refused, unknown)).toEqual([]);
      expect(refusalProblems({ status: 404, text: refused.text.replace("</main>", "<p>investigation_not_found</p></main>") }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
      const real = (await getAs(w, pageOf("c-harbour"))).text;
      expect(scriptsOffProblems(real.replace("</main>", '<script src="/x.js"></script></main>'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace('<form method="post" action="/cases" novalidate>', '<form method="get" action="/cases" novalidate>'))).not.toEqual([]);
      // The page's own first button (the frame's Search, before the main landmark since FE1, is the frame's).
      expect(scriptsOffProblems(real.replace(/(<main\b[\s\S]*?)<button /, '$1<button onclick="x()" '))).not.toEqual([]);
      expect(structureProblems(real.replace(/<label\b[^>]*for="view-name"[^>]*>[\s\S]*?<\/label>/, ""))).not.toEqual([]);
      expect(structureProblems(real.replace("<h3", "<h4").replace("</h3>", "</h4>"))).not.toEqual([]);
      // A form out of the tab order, or a stop moved: the stops' order is compared whole, as CS60 compares it.
      expect(stopsProblems(real)).toEqual([]);
      expect(stopsProblems(real.replace(/<button type="submit"([^>]*>\s*Save the view)/, '<button type="submit" tabindex="-1"$1'))).not.toEqual([]);
      const settingsLink = /<a href="\/cases\?case=c-harbour&amp;settings=1">[^<]*<\/a>/.exec(real)?.[0] ?? "";
      expect(settingsLink).not.toBe("");
      expect(stopsProblems(real.replace(settingsLink, "").replace("</main>", `${settingsLink}</main>`))).not.toEqual([]);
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

    it("CS61: the reader fails for a missing field read as empty", () => {
      const body = SENT.map((id) => caseViewOf(byId(id), sample));
      const me = meOf(sample);
      // A reader that took a missing `threshold` as none: the real view given a default for it draws, where the real one refuses.
      const lenient = (b: Record<string, unknown>[]): unknown => viewsPart("c-harbour", b.map((row) => ({ threshold: null, ...row })), me);
      const without = body.map((row) => ({ ...row }));
      delete (without[0] as Record<string, unknown>)["threshold"];
      expect(viewsPart("c-harbour", without, me)).toBeUndefined();
      expect(lenient(without)).toBeDefined();
    });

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

// ------------------------------------------------------------------------------------------------ FC1 (R96, C-0154 Q1 (a))

/** FC1 (the owner's R96; the conductor's ruling C-0154, Q1 (a)): the case's page lists and opens no saved view, and keeps only the save
 * form the working-set cap's held option opens (Q2). Rows CS45 to CS49, CS53, CS54 and CS57 proved the list; they now prove it gone. */
describe("FC1: a case's page lists and opens no saved view; only the save form the cap's held option needs stays", () => {
  const VIEW_LINK = /\/cases\/views\?case=|[?&]view=|&amp;view=|[?&]delete=|&amp;delete=/;
  const statusOf = (html: string): string => /<p role="status">([\s\S]*?)<\/p>/.exec(mainOf(html))?.[1] ?? "";

  it("CS45: one render reads no saved view and draws none: no views heading, row, Ask or map link; the save form under #saved-views", async () => {
    const w = await world();
    const res = await getAs(w, pageOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual(caseCalls("c-harbour"));
    const main = mainOf(res.text);
    for (const stop of focusable(main)) expect(stop.href ?? "", JSON.stringify(stop)).not.toMatch(VIEW_LINK);
    for (const name of ["Night berths", "Shared manifests", "Spring window", "Ferry lens", "Annex drawing"]) expect(mainText(res.text), name).not.toContain(name);
    expect(headings(main).map((h) => h.text)).not.toContain("Saved views");
    expect(mainText(res.text)).not.toMatch(/No saved views|Saved views in this case/);
    // What Q2 holds: the form the cap's "Save a smaller view…" opens, at the same anchor.
    expect(/<h2 id="saved-views">([\s\S]*?)<\/h2>/.exec(main)?.[1]).toBe("Save a view of this case");
    expect(formsOf(res.text).find((f) => f.fields["action"] === "save")?.action).toBe(PATH);
    expect(main.indexOf('id="saved-views"')).toBeLessThan(main.indexOf('name="action" value="save"'));
  });

  it("CS46: the case's views as a page of their own (`/cases/views?case=<id>`) is the 404 page, and nothing is asked", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    w.conduit.calls.splice(0);
    expect(refusalProblems(await getAs(w, "/cases/views?case=c-harbour"), unknown)).toEqual([]);
    expect(calls(w.conduit)).toEqual([]);
  });

  it("CS47: a view saved is said once with its name and a link to the page it opens on, which the save's own answer names", async () => {
    const w = await world();
    const res = await postAs(w, saveFields());
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(pageOf("c-harbour"));
    const back = await getAs(w, pageOf("c-harbour"));
    expect(tidy(unescape(textOf(statusOf(back.text))))).toBe("Your view “Spring arrivals” was saved. Only you can see it. Open Spring arrivals");
    expect(focusable(statusOf(back.text)).map((s) => s.href)).toEqual([viewHrefOf("c-harbour", "v-made-1")]);
    expect(mainText((await getAs(w, pageOf("c-harbour"))).text)).not.toContain("was saved");
  });

  it("CS48: a save's answer that is not a view is said saved with no link; one carrying a retired case's or a load's id draws neither", async () => {
    const odd = await world({ write_answer: { status: 201, body: { id: 7 } } });
    expect((await postAs(odd, saveFields())).status).toBe(303);
    const said = statusOf((await getAs(odd, pageOf("c-harbour"))).text);
    expect(tidy(unescape(textOf(said)))).toBe("Your view was saved. Only you can see it.");
    expect(focusable(said)).toEqual([]);
    // A view the route answers with both ids (a converted, merged one): its name and its page, and neither id anywhere on the page.
    const both = caseViewOf({ ...byId("v-ferry"), merged_load: "load-8812" }, sample);
    const told = await world({ write_answer: { status: 201, body: both } });
    expect((await postAs(told, saveFields())).status).toBe(303);
    const page = await getAs(told, pageOf("c-harbour"));
    expect(focusable(statusOf(page.text)).map((s) => s.href)).toEqual([viewHrefOf("c-harbour", "v-ferry")]);
    for (const id of ["c-retired", "load-8812"]) expect(page.text, id).not.toContain(id);
  });

  it("CS49: no sentence about whiteboards beside a list; the case's whiteboards are a part of the case", async () => {
    const w = await world();
    const res = await getAs(w, pageOf("c-harbour"));
    expect(mainText(res.text)).not.toContain("Whiteboards are not listed here");
    expect(focusable(mainOf(res.text)).map((s) => s.href)).toContain("/cases/boards?case=c-harbour");
  });

  it("CS53: no share is offered, and a share posted is the 404 page with nothing sent", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    expect(formsOf(page.text).map((f) => f.fields["action"])).toEqual(["save"]);
    expect(mainText(page.text)).not.toMatch(/Share with the case|cannot be undone/);
    const unknown = await getAs(w, NOWHERE);
    for (const view of ["v-night", "v-ferry", "v-manifests"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await postAs(w, { action: "share", case: "c-harbour", view }), unknown), view).toEqual([]);
      expect(calls(w.conduit), view).toEqual([]);
    }
  });

  it("CS54: no delete is offered; the page that asked before a delete, and a delete posted, are the 404 page with nothing asked or sent", async () => {
    const w = await world();
    const page = await getAs(w, pageOf("c-harbour"));
    expect(mainText(page.text)).not.toMatch(/Delete/);
    const unknown = await getAs(w, NOWHERE);
    for (const view of ["v-night", "v-spring", "v-manifests"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, askingOf("c-harbour", view)), unknown), view).toEqual([]);
      expect(calls(w.conduit), view).toEqual([]);
      expect(refusalProblems(await postAs(w, { action: "delete", case: "c-harbour", view }), unknown), view).toEqual([]);
      expect(calls(w.conduit), view).toEqual([]);
    }
  });

  it("CS57: the census is the strict reader's: the save's answer missing any field it names is no view, and the page links nothing", async () => {
    expect([...VIEWS_REQUIRED].sort()).toEqual([...VIEWS_CENSUS.CaseView.drawn, ...VIEWS_CENSUS.CaseView.used, ...VIEWS_CENSUS.CaseView.left].sort());
    const whole = caseViewOf(byId("v-night"), sample);
    expect(savedViewOf("c-harbour", whole)).toEqual({ name: "Night berths", href: viewHrefOf("c-harbour", "v-night") });
    for (const field of VIEWS_REQUIRED) {
      const body = { ...whole };
      delete body[field];
      expect(savedViewOf("c-harbour", body), field).toBeUndefined();
    }
    // Through the service: an answer missing a field is said saved, unlinked.
    const { chosen: _chosen, ...short } = whole;
    const w = await world({ write_answer: { status: 201, body: short } });
    expect((await postAs(w, saveFields())).status).toBe(303);
    expect(focusable(statusOf((await getAs(w, pageOf("c-harbour"))).text))).toEqual([]);
  });
});
