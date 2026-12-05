/**
 * A case's settings and access as a GOV.UK page, read-only (slice GR1f1; ADR-052 §4, §5 and §7; ADR-099 Amendments 6, 11 and 12;
 * ADR-126 Amendment 2; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row `cases-and-views`; scenario CS's rows CS62 to CS73 of
 * `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). Every question of GR1f1's draft (a), on the owner's standing word; his answer of
 * 27 November 2026 to its question 8 (the two Author-only reads stay as the Conduit serves them; SE9h, merged since, audits them).
 * `tests/glass_trees/test_govuk_cases_scenario.py` holds the scenario and this file in step: each case's id is a row of the scenario.
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real access
 * and case-datasets routes refuse, in their order (`casesConduit.ts`): the access read's right before the case's gate, the case's gate
 * before either answer, and no dataset to a reader holding no right.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the grants sorted, reversed or cut; a name ignored, an id drawn beside a name; a team said as an account; no unit line  -> CS62
 *  - an Editor shown another reader's grants; a read sent with another reader's bearer                                     -> CS63
 *  - the access read's 403 said as a failure, or the reader's level not drawn                                              -> CS64
 *  - a dataset by its name alone, a whole ULID, a composite not said, a dataset field the census leaves out drawn          -> CS65
 *  - an empty dataset list said as none                                                                                    -> CS66
 *  - the domains' sentence missing, a form, a button or a field offered                                                    -> CS67
 *  - a read before the case's gate, a query the page does not answer read anyway, a POST answered                          -> CS68
 *  - a read made twice, not made, out of order; a failure drawn as a part of the page; the case's page reading more        -> CS69
 *  - a missing or wrong field read as empty, a level not in `AccessLevel` drawn                                            -> CS70
 *  - a field neither drawn nor left out; a left-out field that changes the page; a drawn one that does not                 -> CS71
 *  - a skipped heading, a table without a caption, a script, a stop out of order, the settings link out of the case's page -> CS72
 * Every planted fault is the real page (or the real view) with one thing changed, run through the same function that finds nothing in
 * the real one (CS73, rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { FROM_THE_DATASET, LEVEL_WORDS, datasetLabel, domainLabels } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import type { IdentityProvider } from "../../server/identity.js";
import { PAGES } from "../../server/pageList.js";
import { partHrefs } from "../support/caseParts.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ACCESS_REQUIRED, DATASET_REQUIRED, SETTINGS_CENSUS, SETTINGS_WORDS, settingsHref, settingsView } from "../../server/views/caseSettingsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { FRAME_READS, GLASS_PLACE_HREFS } from "../support/frameRead.js";
import { bearer, textOf } from "../support/studioWorld.js";
import { NOT_FOUND_CASE, accessOf, casesConduit, datasetOf, investigationOf, listingOf, rightRefusal } from "./casesConduit.js";
import type { Case, CasesConduit, CasesConduitOptions, Reader } from "./casesConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PATH = "/cases";
const NOWHERE = "/nothing-is-served-here";
const pageOf = (id: string): string => `${PATH}?case=${encodeURIComponent(id)}`;
const settingsOf = (id: string): string => `${pageOf(id)}&settings=1`;

// ------------------------------------------------------------------------------------------------ the world (synthetic throughout)

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

const UNIT = "harbour-unit";
/** A dataset id of twelve characters or fewer is drawn whole; a ULID by its last five. */
const SHORT_ID = "enron-quay";
const ULID = "01JD3QZ8M5X7K2P4N6R8T0V9WB";

const CASES: Case[] = [
  {
    id: "c-harbour",
    name: "Wharf watch",
    created_at: "2026-08-01T09:05:00Z",
    created_by: "acct-author",
    owning_unit: UNIT,
    domains: ["fibo"],
    datasets: [{ id: SHORT_ID, name: "Quay ledger" }],
    brief: { priority: "", requirements: [] },
    // Kept out of order: the store sends them by account id, which is neither this order nor any order of what is drawn.
    access: {
      unit_level: "viewer",
      grants: { "acct-zed": "editor", "acct-author": "author", "team:analysts": "viewer", "acct-anon": "viewer" },
      names: { "acct-zed": "Zed Example", "acct-author": "Avery Author" },
    },
  },
  {
    id: "c-composite",
    name: "Port composite case",
    created_at: "2026-09-01T09:05:00Z",
    created_by: "acct-author",
    owning_unit: UNIT,
    domains: [],
    datasets: [{ id: ULID, name: "Port composite", kind: "composite", members: ["ds-member-a", "ds-member-b", "ds-member-c"] }],
    brief: { priority: "", requirements: [] },
    access: { unit_level: null, grants: { "acct-author": "author" }, names: { "acct-author": "Avery Author" } },
  },
  { id: "c-unshared", name: "Unshared case", created_at: "2026-10-06T09:00:00Z", created_by: "acct-zed", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
  { id: "c-elsewhere", name: "Elsewhere case", created_at: "2026-10-05T09:00:00Z", created_by: "acct-zed", owning_unit: "other-unit", domains: [], datasets: [], brief: { priority: "", requirements: [] } },
];

type Who = "author" | "editor" | "viewer" | "noRight";
const READERS: Record<Who, Omit<Reader, "token">> = {
  author: { unit: UNIT, rights: ["investigate", "share_case"], levels: { "c-harbour": "author", "c-composite": "author", "c-elsewhere": "author" }, account: "acct-author" },
  editor: { unit: UNIT, rights: ["investigate", "share_case"], levels: { "c-harbour": "editor" }, account: "acct-zed" },
  viewer: { unit: UNIT, rights: ["investigate"], levels: { "c-harbour": "viewer" }, account: "acct-anon" },
  noRight: { unit: UNIT, rights: [], levels: { "c-harbour": "viewer" }, account: "acct-anon" },
};

/** The ids and names of everyone else who holds a level on the harbour case: none of them may reach a reader not sent the grants. */
const OTHERS = ["acct-zed", "Zed Example", "acct-anon", "team:analysts", "analysts", "Avery Author"];

interface Session {
  cookie: string;
  csrf: string;
  token: string;
}

interface World {
  app: Express;
  conduit: CasesConduit;
  /** Signs a reader in (a session of their own, with their own bearer). */
  as(who: Who): Promise<Session>;
}

async function world(answers: Partial<Omit<CasesConduitOptions, "readers">> = {}, conduitUrl?: string): Promise<World> {
  const readers: Reader[] = [];
  const tokens = new Map<Who, string>();
  for (const who of Object.keys(READERS) as Who[]) {
    const token = bearer();
    tokens.set(who, token);
    readers.push({ token, ...READERS[who], levels: { ...READERS[who].levels } });
  }
  const conduit = await casesConduit({ readers, cases: CASES, ...answers });
  conduits.push(conduit);
  let next = "";
  const provider: IdentityProvider = {
    async signIn() {
      return { subject: `sub-${next.slice(-6)}`, displayName: "Alex Example", accessToken: next, refreshToken: `refresh-${next}`, idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000 };
    },
  };
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: provider,
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduitUrl ?? conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const as = async (who: Who): Promise<Session> => {
    next = tokens.get(who) as string;
    const res = await request(app).get("/session/sign-in");
    if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
    const cookie = cookieFrom(res);
    const home = await request(app).get("/").set("Cookie", cookie);
    conduit.calls.splice(0);
    return { cookie, csrf: csrfFromPage(home.text), token: next };
  };
  return { app, conduit, as };
}

const getAs = (w: World, s: Session, path: string) => request(w.app).get(path).set("Cookie", s.cookie);
const calls = (c: CasesConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
/** One render's reads: GR1f1's four, then the rights (slice GR1f3: whether a change of what the case reads is offered). The case's
 * Author holding the right to share cases is offered the change, so `GET /v1/datasets` follows for them (`case-datasets-change.test.ts`). */
const FOUR = (id: string): string[] => [`GET /v1/investigations/${id}`, "GET /v1/investigations", `GET /v1/investigations/${id}/datasets`, `GET /v1/investigations/${id}/access`, "GET /v1/me/rights"];
const OFFERED = (id: string): string[] => [...FOUR(id), "GET /v1/datasets"];

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const tidy = (text: string): string => text.replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1").trim();
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => unescape(textOf(mainOf(html)));

/** One part of the settings page: from its heading (by its id) to the next heading of the second level. */
function partOf(html: string, id: string): string {
  const main = mainOf(html);
  const start = main.indexOf(`<h2 id="${id}">`);
  if (start === -1) return "";
  const end = main.indexOf("<h2", start + 4);
  const next = main.indexOf('<p><a href="', start);
  const stop = [end, next].filter((i) => i !== -1);
  return main.slice(start, stop.length > 0 ? Math.min(...stop) : main.length);
}
const partText = (html: string, id: string): string => tidy(unescape(textOf(partOf(html, id))));

/** A description list's pairs, in order, as "term: description". */
const pairsOf = (html: string): string[] => [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => `${tidy(unescape(textOf(m[1] as string)))}: ${tidy(unescape(textOf(m[2] as string)))}`);
const itemsOf = (html: string): string[] => [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => tidy(unescape(textOf(m[1] as string))));

function tableOf(html: string): { caption: string; columns: string[]; rows: string[][]; rowHeads: boolean } | undefined {
  const found = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(html);
  if (!found) return undefined;
  const inner = found[1] as string;
  const caption = tidy(unescape(textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? "")));
  const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
  const columns = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => tidy(unescape(textOf(m[1] as string))));
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
  const trs = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => r[1] as string);
  const rows = trs.map((tr) => [...tr.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => tidy(unescape(textOf(c[1] as string)))));
  const rowHeads = trs.every((tr) => /^\s*<th\b[^>]*\sscope="row"/.test(tr));
  return { caption, columns, rows, rowHeads };
}

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}

function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    if (/\stabindex="-1"/.test(attrs)) continue;
    const href = attr(attrs, "href");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: tidy(unescape(textOf(m[3] ?? ""))) });
  }
  return stops;
}

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: unescape(textOf(m[3] as string)).trim() }));

// ------------------------------------------------------------------------------------------------ the checks, each returning what is wrong

/** "Who can open this case": the reader's level and, for an Author, the unit's line, as pairs, and the grants' table as rows. */
function accessProblems(html: string, pairs: string[], rows: string[][] | undefined): string[] {
  const found: string[] = [];
  const part = partOf(html, "access");
  if (part === "") return ["no part headed Who can open this case"];
  if (headings(part)[0]?.text !== SETTINGS_WORDS.accessHeading) found.push("the access part is not headed in the React panel's words");
  const said = pairsOf(part);
  if (JSON.stringify(said) !== JSON.stringify(pairs)) found.push(`the access part says ${JSON.stringify(said)}, not ${JSON.stringify(pairs)}`);
  const table = tableOf(part);
  if (rows === undefined) {
    if (table !== undefined) found.push("the access part draws a table of grants for a reader the Conduit sent none");
    return found;
  }
  if (table === undefined) return [...found, "the access part draws no table of grants"];
  if (table.caption !== SETTINGS_WORDS.grantsCaption) found.push(`the grants' caption is ${JSON.stringify(table.caption)}`);
  if (JSON.stringify(table.columns) !== JSON.stringify(SETTINGS_WORDS.grantsColumns)) found.push(`the grants' columns are ${JSON.stringify(table.columns)}`);
  if (!table.rowHeads) found.push('a grant\'s row does not start with a th scope="row"');
  if (JSON.stringify(table.rows) !== JSON.stringify(rows)) found.push(`the grants are ${JSON.stringify(table.rows)}, not ${JSON.stringify(rows)}`);
  return found;
}

/** "Data this case reads": the items, in order, or "None shown". */
function datasetsProblems(html: string, items: string[]): string[] {
  const part = partOf(html, "datasets");
  if (part === "") return ["no part headed Data this case reads"];
  const found: string[] = [];
  if (headings(part)[0]?.text !== SETTINGS_WORDS.datasetsHeading) found.push("the datasets' part is not headed in the React panel's words");
  const listed = itemsOf(part);
  if (items.length === 0) {
    const text = partText(html, "datasets");
    if (listed.length > 0) found.push(`an empty answer is drawn as a list: ${JSON.stringify(listed)}`);
    if (!text.endsWith(SETTINGS_WORDS.noDatasets)) found.push(`an empty answer says ${JSON.stringify(text)}, not ${JSON.stringify(SETTINGS_WORDS.noDatasets)}`);
    return found;
  }
  if (JSON.stringify(listed) !== JSON.stringify(items)) found.push(`the datasets are ${JSON.stringify(listed)}, not ${JSON.stringify(items)}`);
  return found;
}

/** "Domain models": the labels and the shared sentence, and nothing that offers a change. */
function domainsProblems(html: string, labels: string): string[] {
  const part = partOf(html, "domains");
  if (part === "") return ["no part headed Domain models"];
  const found: string[] = [];
  const paragraphs = [...part.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => tidy(unescape(textOf(m[1] as string))));
  if (JSON.stringify(paragraphs) !== JSON.stringify([labels, SETTINGS_WORDS.domainsFrom])) found.push(`the domains' part says ${JSON.stringify(paragraphs)}`);
  return found;
}

/** The settings page offers nothing: no form, no button, no field in its main landmark. */
function controlProblems(html: string): string[] {
  const main = mainOf(html);
  return [/<form\b/, /<button\b/, /<input\b/, /<select\b/, /<textarea\b/].filter((re) => re.test(main)).map((re) => `the main landmark holds ${re.source.slice(1)}`);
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
  }
  return found;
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
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

/** The settings page's stops: the skip link, the sign-out, back to the case, to the cases, Home. */
// "Back to the case" opens the case's graph, which every reader of the case may open (the sweep, B8S1).
const SETTINGS_STOPS = (id: string): string[] => ["#main", "/", ...GLASS_PLACE_HREFS, "/account", "Sign out", `/cases/graph?case=${id}`, PATH, "/", ...FOOTER_HREFS];
function stopsProblems(html: string, expected: string[]): string[] {
  const got = focusable(html).map((s) => s.href ?? s.text);
  return JSON.stringify(got) === JSON.stringify(expected) ? [] : [`the stops are ${JSON.stringify(got)}, not ${JSON.stringify(expected)}`];
}

/** The case's page links to its settings page, as a stop after its drawing boards' link and the three that follow it. */
function linkProblems(casePage: string, id: string): string[] {
  const stops = focusable(casePage);
  // With the case's facts, after the contents' last link (the saved views'), then every page the case has (slice C1).
  const contentsEnd = stops.findIndex((s) => s.href === "#saved-views");
  const settings = stops.findIndex((s) => s.href === settingsOf(id));
  if (settings === -1) return ["the case's page has no stop that links to its settings page"];
  const found: string[] = [];
  if (stops[settings]?.text !== SETTINGS_WORDS.link) found.push(`the settings link says ${JSON.stringify(stops[settings]?.text)}`);
  if (contentsEnd === -1 || settings !== contentsEnd + 1 || stops[settings + 1]?.href !== partHrefs(id, PAGES)[0]) {
    found.push("the settings link is not the stop after the contents and before the case's pages");
  }
  return found;
}

/** What a refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : [`the refusal (${refused.status}) is not the page of a path nothing serves`];

// ------------------------------------------------------------------------------------------------ what the harbour case's Author is shown

const AUTHOR_PAIRS = [`${SETTINGS_WORDS.yourLevel}: Author`, `${SETTINGS_WORDS.unit}: Viewer`];
/** The store's order, by account id: acct-anon, acct-author, acct-zed, team:analysts. No sort of what is drawn gives it, either way. */
const AUTHOR_ROWS = [
  ["acct-anon", "Viewer"],
  ["Avery Author", "Author"],
  ["Zed Example", "Editor"],
  ["Team: analysts", "Viewer"],
];

/** The bodies the census changes one field at a time: what the fixture sends the harbour case's Author, and the composite's dataset. */
const author = { ...READERS.author, token: "t" } as Reader;
const ACCESS_BODY = accessOf(CASES[0] as Case, "author");
const DATASET_BODY = datasetOf({ ...(CASES[1] as Case).datasets[0]!, owning_unit: UNIT });

describe("a case's settings and access on the GOV.UK tree (GR1f1)", () => {
  it("CS62: the Author is shown the unit's line and every grant in the Conduit's order, by name, else by id, a team as a team", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(accessProblems(res.text, AUTHOR_PAIRS, AUTHOR_ROWS)).toEqual([]);
    // A named grantee is drawn by name alone: its id is nowhere on the page.
    expect(res.text).not.toContain("acct-zed");
    expect(res.text).not.toContain("acct-author");
    // Any order the Conduit sends is kept: here the reverse of the store's.
    const reversed = { ...ACCESS_BODY, grants: Object.fromEntries(Object.entries(ACCESS_BODY["grants"] as Record<string, string>).reverse()) };
    const w2 = await world({ access_answer: { status: 200, body: reversed } });
    const again = await getAs(w2, await w2.as("author"), settingsOf("c-harbour"));
    expect(accessProblems(again.text, AUTHOR_PAIRS, [...AUTHOR_ROWS].reverse())).toEqual([]);
    // No unit-wide level: said, never left out.
    const none = await getAs(w, s, settingsOf("c-composite"));
    expect(accessProblems(none.text, [`${SETTINGS_WORDS.yourLevel}: Author`, `${SETTINGS_WORDS.unit}: ${SETTINGS_WORDS.noUnitLevel}`], [["Avery Author", "Author"]])).toEqual([]);
    // Each level in the Help page's words.
    expect(SETTINGS_WORDS.unit).toBe("Everyone in your unit");
    expect(AUTHOR_ROWS.map((r) => r[1])).toEqual([LEVEL_WORDS.viewer.name, LEVEL_WORDS.author.name, LEVEL_WORDS.editor.name, LEVEL_WORDS.viewer.name]);
  });

  it("CS63: an Editor sent no grants is shown none, after an Author's render in the same service; each read carries its own reader's bearer", async () => {
    const w = await world();
    const a = await w.as("author");
    const e = await w.as("editor");
    const first = await getAs(w, a, settingsOf("c-harbour"));
    expect(accessProblems(first.text, AUTHOR_PAIRS, AUTHOR_ROWS)).toEqual([]);
    w.conduit.calls.splice(0);
    const res = await getAs(w, e, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(accessProblems(res.text, [`${SETTINGS_WORDS.yourLevel}: Editor`], undefined)).toEqual([]);
    for (const other of OTHERS) expect(mainText(res.text), other).not.toContain(other);
    expect(w.conduit.calls.map((c) => c.headers["authorization"])).toEqual([...FOUR("c-harbour"), ...FRAME_READS].map(() => `Bearer ${e.token}`));
  });

  it("CS64: a Viewer whom the access read refuses (403) is shown their level from the list, no one else, and no failure", async () => {
    const w = await world();
    const s = await w.as("viewer");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(accessProblems(res.text, [`${SETTINGS_WORDS.yourLevel}: Viewer`], undefined)).toEqual([]);
    const text = mainText(res.text);
    for (const word of ["could not", "share_case", "right", "permission", "403"]) expect(text, word).not.toContain(word);
    for (const other of OTHERS) expect(text, other).not.toContain(other);
    expect(calls(w.conduit)).toEqual([...FOUR("c-harbour"), ...FRAME_READS]);
  });

  it("CS65: each dataset by its name and its id as the shared package names it; a composite says so; nothing the census leaves out", async () => {
    const w = await world();
    const s = await w.as("author");
    const harbour = await getAs(w, s, settingsOf("c-harbour"));
    expect(datasetsProblems(harbour.text, [`Quay ledger · ${SHORT_ID}`])).toEqual([]);
    const composite = await getAs(w, s, settingsOf("c-composite"));
    expect(datasetsProblems(composite.text, [`${datasetLabel(ULID, "Port composite")}, a composite of 3 datasets`])).toEqual([]);
    expect(datasetLabel(ULID, "Port composite")).toBe("Port composite · …0V9WB");
    expect(composite.text).not.toContain(ULID);
    for (const left of ["ds-member-a", UNIT, "acct-dataset", "author_promotes", "2026-09-01"]) expect(mainText(composite.text), left).not.toContain(left);
    // Two sent, in an order no sort by name gives: kept.
    const two = [datasetOf({ id: "ds-zulu", name: "Zulu yard", owning_unit: UNIT }), datasetOf({ id: "ds-alpha", name: "Alpha gate", owning_unit: UNIT })];
    const w2 = await world({ case_datasets_answer: { status: 200, body: two } });
    const kept = await getAs(w2, await w2.as("author"), settingsOf("c-harbour"));
    expect(datasetsProblems(kept.text, ["Zulu yard · ds-zulu", "Alpha gate · ds-alpha"])).toEqual([]);
  });

  it("CS66: a reader holding no right, sent no dataset, is told None shown, never that the case reads none", async () => {
    const w = await world();
    const res = await getAs(w, await w.as("noRight"), settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(datasetsProblems(res.text, [])).toEqual([]);
    expect(mainText(res.text)).not.toMatch(/reads no dataset|no datasets?\b/i);
  });

  it("CS67: the domain models by the Studio's labels and the shared sentence, with no form, button or field", async () => {
    const w = await world();
    const s = await w.as("author");
    const harbour = await getAs(w, s, settingsOf("c-harbour"));
    expect(domainsProblems(harbour.text, domainLabels(["fibo"]))).toEqual([]);
    const composite = await getAs(w, s, settingsOf("c-composite"));
    expect(domainsProblems(composite.text, domainLabels([]))).toEqual([]);
    // Slice C4 (REQ-050): the page says the glossary's "Load data", not the shared sentence's "Ingest Studio".
    expect(SETTINGS_WORDS.domainsFrom).toBe("These come from the dataset's domain model, and change there, in Load data.");
    expect(FROM_THE_DATASET).toContain("Ingest Studio");
    for (const page of [harbour.text, composite.text]) expect(controlProblems(page)).toEqual([]);
  });

  it("CS68: no level, another unit, no case: the 404 page after the case's read alone; a query the page does not answer asks nothing", async () => {
    const w = await world();
    const s = await w.as("author");
    const unknown = await getAs(w, s, NOWHERE);
    expect(unknown.status).toBe(404);
    for (const id of ["c-unshared", "c-elsewhere", "c-nothing"]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, s, settingsOf(id));
      expect(refusalProblems(res, unknown), id).toEqual([]);
      expect(calls(w.conduit), id).toEqual([`GET /v1/investigations/${id}`]);
    }
    for (const path of [
      `${pageOf("c-harbour")}&settings=2`,
      `${pageOf("c-harbour")}&settings=`,
      `${pageOf("c-harbour")}&settings=1&settings=1`,
      `${pageOf("c-harbour")}&settings=1&delete=v-1`,
      `${pageOf("c-harbour")}&settings=1&new=1`,
      `${PATH}?settings=1`,
      `${PATH}?new=1&settings=1`,
      `${pageOf("c-harbour/brief")}&settings=1`,
    ]) {
      w.conduit.calls.splice(0);
      const res = await getAs(w, s, path);
      expect(refusalProblems(res, unknown), path).toEqual([]);
      expect(calls(w.conduit), path).toEqual([]);
    }
    w.conduit.calls.splice(0);
    const posted = await request(w.app).post(settingsOf("c-harbour")).set("Cookie", s.cookie).type("form").send({ _csrf: s.csrf });
    expect(refusalProblems(posted, unknown)).toEqual([]);
    expect(calls(w.conduit)).toEqual([]);
  });

  it("CS69: one render asks the case, the list, its datasets, its access and the rights, once each and in order; the case's page asks no more and links here", async () => {
    const w = await world();
    const s = await w.as("author");
    const res = await getAs(w, s, settingsOf("c-harbour"));
    expect(res.status).toBe(200);
    expect(calls(w.conduit)).toEqual([...OFFERED("c-harbour"), ...FRAME_READS]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${s.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
    }
    w.conduit.calls.splice(0);
    const casePage = await getAs(w, s, pageOf("c-harbour"));
    expect(casePage.status).toBe(200);
    expect(calls(w.conduit).filter((c) => /\/(datasets|access)$/.test(c))).toEqual([]);
    // The case page's six reads, and the rights GG3e's *Add a file* offer reads (merged with the cases stream on away/GG3f1).
    expect(calls(w.conduit)).toHaveLength(7 + FRAME_READS.length);
    expect(calls(w.conduit).slice(7)).toEqual([...FRAME_READS]);
    expect(linkProblems(casePage.text, "c-harbour")).toEqual([]);
    expect(settingsHref("c-harbour")).toBe(settingsOf("c-harbour"));
    // Each read after the case's: a failure, no answer or a refusal (but the access read's 403) is could not be read, a 404 the 404 page,
    // a 401 the sign-in words; nothing after it is asked, and no part of the page is drawn.
    const ended = unescape(refusalWords(401, undefined, ""));
    const cases: [Partial<CasesConduitOptions>, number, number][] = [
      [{ list_answer: { status: 500, body: "boom" } }, 502, 2],
      [{ list_no_answer: true }, 502, 2],
      [{ list_answer: { status: 401, body: { detail: "Not authenticated" } } }, 401, 2],
      [{ case_datasets_answer: { status: 500, body: "boom" } }, 502, 3],
      [{ case_datasets_no_answer: true }, 502, 3],
      [{ case_datasets_answer: { status: 403, body: rightRefusal("investigate") } }, 502, 3],
      [{ case_datasets_answer: { status: 404, body: NOT_FOUND_CASE } }, 404, 3],
      [{ case_datasets_answer: { status: 401, body: { detail: "Not authenticated" } } }, 401, 3],
      [{ access_answer: { status: 500, body: "boom" } }, 502, 4],
      [{ access_no_answer: true }, 502, 4],
      [{ access_answer: { status: 422, body: { detail: [] } } }, 502, 4],
      [{ access_answer: { status: 404, body: NOT_FOUND_CASE } }, 404, 4],
      [{ access_answer: { status: 401, body: { detail: "Not authenticated" } } }, 401, 4],
      [{ access_answer: { status: 200, body: "not json" } }, 502, 4],
    ];
    for (const [answers, status, asked] of cases) {
      const wf = await world(answers);
      const sf = await wf.as("author");
      const failed = await getAs(wf, sf, settingsOf("c-harbour"));
      const said = JSON.stringify(answers);
      expect(failed.status, said).toBe(status);
      expect(calls(wf.conduit), said).toEqual(FOUR("c-harbour").slice(0, asked));
      if (status === 404) expect(refusalProblems(failed, await getAs(wf, sf, NOWHERE)), said).toEqual([]);
      if (status === 502) expect(mainText(failed.text), said).toContain(SETTINGS_WORDS.unreadable);
      if (status === 401) expect(mainText(failed.text), said).toContain(ended);
      for (const part of [SETTINGS_WORDS.datasetsHeading, SETTINGS_WORDS.domainsHeading, SETTINGS_WORDS.accessHeading]) expect(mainText(failed.text), `${said} ${part}`).not.toContain(part);
    }
    // A Conduit that is not there at all.
    const gone = await world({}, "http://127.0.0.1:9");
    const g = await getAs(gone, await gone.as("author"), settingsOf("c-harbour"));
    expect(g.status).toBe(502);
  });

  it("CS70: the strict reader: a missing or wrong field of AccessView or Dataset, or a level the model has not, is could not be read", async () => {
    const harbour = CASES[0] as Case;
    const investigation = investigationOf(harbour);
    const list = [listingOf(harbour, author)];
    expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], ACCESS_BODY)).toBeDefined();
    expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], "refused")).toBeDefined();
    expect([...ACCESS_REQUIRED].sort()).toEqual(["grants", "names", "unit_level", "your_level"]);
    expect([...DATASET_REQUIRED].sort()).toEqual(["created_at", "created_by", "egress", "highest_marking", "id", "kind", "layer_of", "members", "name", "owning_unit", "promotion_policy"]);
    for (const field of ACCESS_REQUIRED) {
      const body: Record<string, unknown> = { ...ACCESS_BODY };
      delete body[field];
      expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], body), `AccessView.${field} removed`).toBeUndefined();
      expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], { ...ACCESS_BODY, [field]: 7 }), `AccessView.${field} of the wrong shape`).toBeUndefined();
    }
    for (const field of DATASET_REQUIRED) {
      const body: Record<string, unknown> = { ...DATASET_BODY };
      delete body[field];
      expect(settingsView("c-harbour", investigation, list, [body], ACCESS_BODY), `Dataset.${field} removed`).toBeUndefined();
      expect(settingsView("c-harbour", investigation, list, [{ ...DATASET_BODY, [field]: { wrong: true } }], ACCESS_BODY), `Dataset.${field} of the wrong shape`).toBeUndefined();
    }
    const wrongAccess: [string, unknown][] = [
      ["your_level", "owner"],
      ["unit_level", "owner"],
      ["grants", { "acct-anon": "owner" }],
      ["grants", ["acct-anon"]],
      ["names", { "acct-anon": 7 }],
      ["names", ["Avery Author"]],
    ];
    for (const [field, value] of wrongAccess) {
      expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], { ...ACCESS_BODY, [field]: value }), `AccessView.${field} = ${JSON.stringify(value)}`).toBeUndefined();
    }
    const wrongDataset: [string, unknown][] = [
      ["kind", "shared"],
      ["members", [1]],
      ["created_at", "soon"],
      ["layer_of", 3],
    ];
    for (const [field, value] of wrongDataset) {
      expect(settingsView("c-harbour", investigation, list, [{ ...DATASET_BODY, [field]: value }], ACCESS_BODY), `Dataset.${field} = ${JSON.stringify(value)}`).toBeUndefined();
    }
    for (const top of [null, {}, "x", [null]]) {
      expect(settingsView("c-harbour", investigation, list, top, ACCESS_BODY), `datasets ${JSON.stringify(top)}`).toBeUndefined();
      expect(settingsView("c-harbour", investigation, list, [DATASET_BODY], top), `access ${JSON.stringify(top)}`).toBeUndefined();
    }
    // The case's own read and the list, as strictly as the case's page reads them; a list that does not hold the case.
    expect(settingsView("c-harbour", { ...investigation, domains: "fibo" }, list, [DATASET_BODY], ACCESS_BODY)).toBeUndefined();
    expect(settingsView("c-harbour", investigation, [], [DATASET_BODY], ACCESS_BODY)).toBeUndefined();
    // Through the service: a missing grants, a missing dataset field: the 502 page, with no table and no part.
    for (const answers of [{ access_answer: { status: 200, body: { ...ACCESS_BODY, grants: undefined } } }, { case_datasets_answer: { status: 200, body: [{ ...DATASET_BODY, kind: undefined }] } }]) {
      const w = await world(answers);
      const res = await getAs(w, await w.as("author"), settingsOf("c-harbour"));
      expect(res.status, JSON.stringify(answers)).toBe(502);
      expect(mainOf(res.text)).not.toContain("<table");
      expect(mainText(res.text)).toContain(SETTINGS_WORDS.unreadable);
    }
  });

  it("CS71: every field of AccessView and Dataset is drawn or left out; a drawn field changes the page and a left-out one does not", async () => {
    expect(await censusProblems(SETTINGS_CENSUS)).toEqual([]);
    expect(Object.keys(ACCESS_BODY).sort()).toEqual([...SETTINGS_CENSUS.AccessView.drawn, ...SETTINGS_CENSUS.AccessView.left].sort());
    expect(Object.keys(DATASET_BODY).sort()).toEqual([...SETTINGS_CENSUS.Dataset.drawn, ...SETTINGS_CENSUS.Dataset.left].sort());
  }, 30_000);

  it("CS72: the settings page is whole in structure and with scripts off; its stops come in order; the case's page links to it", async () => {
    const w = await world();
    const s = await w.as("author");
    for (const id of ["c-harbour", "c-composite"]) {
      const res = await getAs(w, s, settingsOf(id));
      expect(structureProblems(res.text), id).toEqual([]);
      expect(scriptsOffProblems(res.text), id).toEqual([]);
      expect(stopsProblems(res.text, SETTINGS_STOPS(id)), id).toEqual([]);
      expect(headings(mainOf(res.text)).map((h) => `${h.level} ${h.text}`)).toEqual([
        `1 ${SETTINGS_WORDS.title}`,
        `2 ${SETTINGS_WORDS.datasetsHeading}`,
        `2 ${SETTINGS_WORDS.domainsHeading}`,
        `2 ${SETTINGS_WORDS.accessHeading}`,
      ]);
    }
    const viewer = await getAs(w, await w.as("viewer"), settingsOf("c-harbour"));
    expect(structureProblems(viewer.text)).toEqual([]);
    expect(stopsProblems(viewer.text, SETTINGS_STOPS("c-harbour"))).toEqual([]);
    // The case's name is said, under the page's own heading.
    const harbour = await getAs(w, s, settingsOf("c-harbour"));
    expect(mainText(harbour.text)).toContain(SETTINGS_WORDS.caseIs("Wharf watch"));
    expect(linkProblems((await getAs(w, s, pageOf("c-harbour"))).text, "c-harbour")).toEqual([]);
  });

  describe("CS73: each check is red against the real page with one thing changed", () => {
    it("CS73: the access, datasets, domains and control checks fail for a planted fault", async () => {
      const w = await world();
      const s = await w.as("author");
      const real = (await getAs(w, s, settingsOf("c-harbour"))).text;
      const composite = (await getAs(w, s, settingsOf("c-composite"))).text;
      const viewer = (await getAs(w, await w.as("viewer"), settingsOf("c-harbour"))).text;
      const ok = (page: string): string[] => accessProblems(page, AUTHOR_PAIRS, AUTHOR_ROWS);
      expect(ok(real)).toEqual([]);
      const rowsOf = (page: string): string[] => [...(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(page)?.[1] ?? "").matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
      const withRows = (page: string, rows: string[]): string => page.replace(/(<tbody\b[^>]*>)[\s\S]*?(<\/tbody>)/, `$1${rows.join("\n")}$2`);
      const rows = rowsOf(real);
      expect(rows).toHaveLength(4);
      // The grants sorted by what is drawn, reversed, one left out.
      const sorted = [...rows].sort((a, b) => (tidy(textOf(a)).toLowerCase() < tidy(textOf(b)).toLowerCase() ? -1 : 1));
      expect(ok(withRows(real, sorted))).not.toEqual([]);
      expect(ok(withRows(real, [...rows].reverse()))).not.toEqual([]);
      expect(ok(withRows(real, rows.slice(1)))).not.toEqual([]);
      // A name ignored; an id beside a name; a team said as an account.
      expect(ok(real.replace(">Avery Author<", ">acct-author<"))).not.toEqual([]);
      expect(ok(real.replace(">Zed Example<", ">Zed Example (acct-zed)<"))).not.toEqual([]);
      expect(ok(real.replace(">Team: analysts<", ">team:analysts<"))).not.toEqual([]);
      // No unit line; the list's level not drawn; a row with no row header.
      expect(ok(real.replace(/<dt\b[^>]*>Everyone in your unit<\/dt>\s*<dd\b[^>]*>Viewer<\/dd>/, ""))).not.toEqual([]);
      expect(ok(real.replace(/<dt\b[^>]*>Your level<\/dt>\s*<dd\b[^>]*>Author<\/dd>/, ""))).not.toEqual([]);
      expect(ok(real.replace(/<th scope="row"[^>]*>/, "<td>"))).not.toEqual([]);
      // The Viewer: the 403 drawn as a failure in place of their level, or someone else's grants drawn.
      expect(accessProblems(viewer, [`${SETTINGS_WORDS.yourLevel}: Viewer`], undefined)).toEqual([]);
      expect(accessProblems(viewer.replace(/<dl>[\s\S]*?<\/dl>/, `<p>${SETTINGS_WORDS.unreadable}</p>`), [`${SETTINGS_WORDS.yourLevel}: Viewer`], undefined)).not.toEqual([]);
      const table = /<table\b[\s\S]*?<\/table>/.exec(real)?.[0] as string;
      expect(accessProblems(viewer.replace("</dl>", `</dl>${table}`), [`${SETTINGS_WORDS.yourLevel}: Viewer`], undefined)).not.toEqual([]);
      // The datasets: a whole ULID, the composite not said, an empty list said as none, a dataset by its name alone.
      const label = `${datasetLabel(ULID, "Port composite")}, a composite of 3 datasets`;
      expect(datasetsProblems(composite, [label])).toEqual([]);
      expect(datasetsProblems(composite.replace("…0V9WB", ULID), [label])).not.toEqual([]);
      expect(datasetsProblems(composite.replace(", a composite of 3 datasets", ""), [label])).not.toEqual([]);
      expect(datasetsProblems(real.replace(` · ${SHORT_ID}`, ""), [`Quay ledger · ${SHORT_ID}`])).not.toEqual([]);
      const noRight = (await getAs(w, await w.as("noRight"), settingsOf("c-harbour"))).text;
      expect(datasetsProblems(noRight, [])).toEqual([]);
      expect(datasetsProblems(noRight.replace(SETTINGS_WORDS.noDatasets, "None"), [])).not.toEqual([]);
      // The domains' sentence left out; a control offered.
      expect(domainsProblems(real, domainLabels(["fibo"]))).toEqual([]);
      expect(domainsProblems(real.replace(SETTINGS_WORDS.domainsFrom.replace(/'/g, "&#39;"), ""), domainLabels(["fibo"]))).not.toEqual([]);
      expect(controlProblems(real.replace("</h1>", '</h1><form method="post" action="/cases"><button>Change</button></form>'))).not.toEqual([]);
      expect(controlProblems(real.replace("</dl>", '</dl><select id="level"></select>'))).not.toEqual([]);
    });

    it("CS73: the structure, scripts-off, stops, link and refusal checks fail for a planted fault", async () => {
      const w = await world();
      const s = await w.as("author");
      const real = (await getAs(w, s, settingsOf("c-harbour"))).text;
      expect(structureProblems(real.replace("</h1>", "</h1><h3>Skipped</h3>"))).not.toEqual([]);
      expect(structureProblems(real.replace(/<caption[^>]*>[^<]*<\/caption>/, ""))).not.toEqual([]);
      expect(structureProblems(real.replace('scope="col"', ""))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("</main>", '<script src="/x.js"></script></main>'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("<table", '<table style="color: red"'))).not.toEqual([]);
      expect(scriptsOffProblems(real.replace("<a ", '<a onclick="x()" '))).not.toEqual([]);
      // The page's own link, the last: the case's navigation (FE2, the frame's) draws the same address first, and the checks leave it out.
      const lastly = (html: string, from: string, to: string): string => {
        const at = html.lastIndexOf(from);
        return html.slice(0, at) + to + html.slice(at + from.length);
      };
      // The plant is on the way back as it is drawn, the case's graph (the sweep, B8S1); the page must still carry it, or the plant plants nothing.
      expect(real).toContain('<a href="/cases/graph?case=c-harbour">');
      expect(stopsProblems(lastly(real, '<a href="/cases/graph?case=c-harbour">', '<a tabindex="-1" href="/cases/graph?case=c-harbour">'), SETTINGS_STOPS("c-harbour"))).not.toEqual([]);
      const casePage = (await getAs(w, s, pageOf("c-harbour"))).text;
      const link = settingsOf("c-harbour").replace(/&/g, "&amp;");
      expect(casePage).toContain(link);
      expect(linkProblems(lastly(casePage, `href="${link}"`, `tabindex="-1" href="${link}"`), "c-harbour")).not.toEqual([]);
      expect(linkProblems(lastly(casePage, `href="${link}"`, 'href="/cases"'), "c-harbour")).not.toEqual([]);
      const unknown = await getAs(w, s, NOWHERE);
      expect(refusalProblems({ status: 404, text: unknown.text.replace("</main>", "<p>investigation_not_found</p></main>") }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 403, text: unknown.text }, unknown)).not.toEqual([]);
    });

    it("CS73: the census fails for a drawn field that changes nothing and a left-out field that changes the page", async () => {
      const moved = (model: keyof typeof SETTINGS_CENSUS, field: string, to: "drawn" | "left"): Census => {
        const { drawn: d, left: l } = SETTINGS_CENSUS[model];
        const without = (list: readonly string[]): string[] => list.filter((f) => f !== field);
        return { ...SETTINGS_CENSUS, [model]: to === "drawn" ? { drawn: [...d, field], left: without(l) } : { drawn: without(d), left: [...l, field] } };
      };
      expect(await censusProblems(moved("AccessView", "your_level", "drawn"))).toEqual(["AccessView.your_level is drawn but changes nothing"]);
      expect(await censusProblems(moved("AccessView", "names", "left"))).toEqual(["AccessView.names is left out but changes the page"]);
      expect(await censusProblems(moved("Dataset", "egress", "drawn"))).toEqual(["Dataset.egress is drawn but changes nothing"]);
      expect(await censusProblems(moved("Dataset", "members", "left"))).toEqual(["Dataset.members is left out but changes the page"]);
    }, 30_000);

    it("CS73: the fixture Conduit refuses what the real access and datasets routes refuse, in their order", async () => {
      const readers: Reader[] = (Object.keys(READERS) as Who[]).map((who) => ({ token: `token-${who}`, ...READERS[who] }));
      const c = await casesConduit({ readers, cases: CASES });
      conduits.push(c);
      const ask = async (path: string, token: string | undefined, method = "GET"): Promise<{ status: number; body: unknown }> => {
        const res = await fetch(`${c.url}${path}`, { method, headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } });
        const text = await res.text();
        let body: unknown = text;
        try {
          body = JSON.parse(text);
        } catch {
          // a text body stays text
        }
        return { status: res.status, body };
      };
      for (const route of ["access", "datasets"]) {
        const path = `/v1/investigations/c-harbour/${route}`;
        expect((await ask(path, "token-author", "POST")).status, route).toBe(405);
        expect((await ask(path, undefined)).status, route).toBe(401);
        expect((await ask(path, "token-unknown")).status, route).toBe(401);
        expect((await ask(`/v1/investigations/c-unshared/${route}`, "token-author")).body, route).toEqual(NOT_FOUND_CASE);
        expect((await ask(`/v1/investigations/c-elsewhere/${route}`, "token-author")).body, route).toEqual(NOT_FOUND_CASE);
        expect((await ask(`/v1/investigations/c-nothing/${route}`, "token-author")).status, route).toBe(404);
        // A PUT of the unit-wide level is not modelled (GR1f2's); a PUT of what the case reads is (GR1f3), and an empty body is FastAPI's 422.
        expect((await ask(path, "token-author", "PUT")).status, `${route} PUT`).toBe(route === "access" ? 500 : 422);
      }
      // The access read's right before the case's gate: refused for a case that does not exist as for one that does.
      expect(await ask("/v1/investigations/c-nothing/access", "token-viewer")).toEqual({ status: 403, body: rightRefusal("share_case") });
      expect(await ask("/v1/investigations/c-harbour/access", "token-viewer")).toEqual({ status: 403, body: rightRefusal("share_case") });
      // No grants but to an Author; the store's order; a name only for an id that has one.
      expect((await ask("/v1/investigations/c-harbour/access", "token-editor")).body).toEqual({ your_level: "editor", unit_level: null, grants: null, names: null });
      const sent = (await ask("/v1/investigations/c-harbour/access", "token-author")).body as { grants: Record<string, string>; names: Record<string, string> };
      expect(Object.keys(sent.grants)).toEqual(["acct-anon", "acct-author", "acct-zed", "team:analysts"]);
      expect(sent.names).toEqual({ "acct-author": "Avery Author", "acct-zed": "Zed Example" });
      // No dataset to a reader holding no right: the store's query answers them nothing.
      expect((await ask("/v1/investigations/c-harbour/datasets", "token-noRight")).body).toEqual([]);
      expect(((await ask("/v1/investigations/c-harbour/datasets", "token-viewer")).body as unknown[]).length).toBe(1);
    });
  });
});

// ------------------------------------------------------------------------------------------------ the census, through the service

type Census = Record<"AccessView" | "Dataset", { drawn: readonly string[]; left: readonly string[] }>;

/** A value of the same shape as `value`, but different: what a changed field is sent as. */
const CHANGED: Record<string, Record<string, unknown>> = {
  AccessView: {
    your_level: "editor",
    unit_level: "editor",
    grants: { ...(ACCESS_BODY["grants"] as Record<string, string>), "acct-anon": "editor" },
    names: { ...(ACCESS_BODY["names"] as Record<string, string>), "acct-anon": "Anon Example" },
  },
  Dataset: {
    id: "01JD3QZ8M5X7K2P4N6R8T0ABCDE",
    name: "Port composite two",
    owning_unit: "another-unit",
    created_at: "2026-10-01T08:00:00Z",
    created_by: "acct-somebody",
    egress: "any",
    kind: "source",
    members: ["ds-member-a", "ds-member-b", "ds-member-c", "ds-member-d"],
    layer_of: "c-composite",
    highest_marking: "OFFICIAL-SENSITIVE",
    promotion_policy: "admin_promotes",
  },
};

/** Each field of `census`, changed one at a time in what the route sends: a drawn one must change the page, a left-out one must not. */
async function censusProblems(census: Census): Promise<string[]> {
  const found: string[] = [];
  const draw = async (access: unknown, dataset: unknown): Promise<string> => {
    const w = await world({ access_answer: { status: 200, body: access }, case_datasets_answer: { status: 200, body: [dataset] } });
    const res = await getAs(w, await w.as("author"), settingsOf("c-composite"));
    if (res.status !== 200) return `status ${res.status}`;
    return mainOf(res.text);
  };
  const base = await draw(ACCESS_BODY, DATASET_BODY);
  for (const model of ["AccessView", "Dataset"] as const) {
    for (const [list, field] of [...census[model].drawn.map((f) => ["drawn", f] as const), ...census[model].left.map((f) => ["left", f] as const)]) {
      const changed = (CHANGED[model] as Record<string, unknown>)[field];
      if (changed === undefined) {
        found.push(`${model}.${field} has no changed value to try`);
        continue;
      }
      const page = model === "AccessView" ? await draw({ ...ACCESS_BODY, [field]: changed }, DATASET_BODY) : await draw(ACCESS_BODY, { ...DATASET_BODY, [field]: changed });
      if (page.startsWith("status ")) found.push(`${model}.${field} changed: ${page}`);
      else if (list === "drawn" && page === base) found.push(`${model}.${field} is drawn but changes nothing`);
      else if (list === "left" && page !== base) found.push(`${model}.${field} is left out but changes the page`);
    }
  }
  return found;
}
