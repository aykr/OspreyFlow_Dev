/**
 * The alert queue, read-only, as a page of the GOV.UK tree (slice RM1a; ADR-152 decisions 1, 4, 5, 6, 7 and 12; invariants I1, I2, I5, I7,
 * I9, I10 and I15; FUNCTIONS row `alerts-rules-watches`; scenario AQ of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first because none of B12,
 * B13, B14 and B20 says what a person who only reads the queue is shown). `tests/glass_trees/test_govuk_alert_queue_scenario.py` holds the
 * scenario, this file's case titles, the function row, the route list and the page's source in step.
 *
 * **The Conduit here answers with the real routes' own answers** (slice RM1b; the owner's GR3b ruling (a), 25 November 2026): the
 * golden Conduit (`test/support/goldenConduit.ts`) serves what `GET /v1/investigations/{id}/alert-queue` and `GET /v1/investigations`
 * answered when they were run in process over synthetic worlds (the build record's `tests/glass_trees/page_goldens/alert_queue_route.py`
 * and `case_list_route.py`; `python -m scripts.page_goldens --write alert-queue-route case-list-route`), refusals and 422s included, and
 * `tests/glass_trees/test_page_goldens.py` fails when a golden is not what the route answers now. So every row, case and refusal a case
 * below reads is the route's, and no row is written here. Each reader is one of the worlds' (`official-analyst`, `secret-analyst`, ...),
 * signed in with a bearer of its own.
 *
 * **A Conduit that is not the route** (`conduit.fault`): where a case needs a Conduit that fails, sends a body the route never sends, or does
 * not leave out an alert it should, it says so in those words and sets the fault switch; a fault is never a golden, because no real route
 * produces it (the brief's question 1 (a)). The rows such a case changes are the goldens' own rows, changed in one field.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a row not drawn, drawn out of order, a field the page should not draw (an id, an entity, a citation), a second read   -> AQ1
 *  - a kind, a state, a holder's name or a time worded other than the React queue words it                                 -> AQ2
 *  - the case list drawn wrongly, a queue read when no case was asked for                                                  -> AQ3
 *  - an empty queue drawn as a table, a failed read drawn as an empty queue, a row missing a field accepted                -> AQ4
 *  - a refusal worded or sent differently from a page that is not there, a Conduit word shown, an unsigned request served  -> AQ5
 *  - a header of the browser's sent on, another person's token used                                                        -> AQ6
 *  - an alert the Conduit left out named, hinted at or counted; a row it sent left out; a count the page made up           -> AQ7
 *  - a method but GET answered, a form that is not sign-out, a control that acts, a call that is not a read                -> AQ8
 *  - a script, a handler, an inline style, a tab stop out of order, a table with no caption or scope                       -> AQ9
 *  - a route not in the list, served by the other tree, or a sentence of the page written in its template                  -> AQ10
 * Every planted fault is the real page (or the real Conduit's answer) with one thing changed, run through the same function that finds
 * nothing in the real one (AQ11, rule 15).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";
import { FOOTER_HREFS, FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { FRAME_READS, GLASS_PLACE_HREFS, GLASS_PLACE_STOPS } from "../support/frameRead.js";
import type { Express } from "express";
import { TYPOLOGY_LABELS, typologyLabel } from "@ospreyflow/glass-shared";

import type { QueuedAlert } from "../../../../packages/schemas/generated/QueuedAlert.js";
import { PAGES } from "../../server/pageList.js";
import { treesOf } from "../../server/pages.js";
import { queueRows, typologyWords } from "../../server/views/alertQueueWords.js";
import { build } from "../support/build.js";
import { goldenConduit, goldenOf } from "../support/goldenConduit.js";
import { PAGES_REPORTS, treeLinks, treeStops } from "../support/placeTree.js";
import type { GoldenConduit } from "../support/goldenConduit.js";
import { request, signIn } from "../support/http.js";
import type { Signed } from "../support/http.js";
import { textOf, providerFor } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => {
  const file = join(PAGES_DIR, ...parts);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};

// ------------------------------------------------------------------------------------------------ the world (the routes' goldens)

const QUEUE_ROUTE = "alert-queue-route";
const CASE_LIST_ROUTE = "case-list-route";
/** The worlds' readers (`alert_queue_route.READERS`): each golden names one, never a bearer. */
const READERS = ["official-analyst", "secret-analyst", "harbour-analyst", "no-right", "counts-only", "nobody", "filter-official", "filter-secret"] as const;
type Who = (typeof READERS)[number];
/** The worlds' cases, by id (`alert_queue_route.CASES`). */
const WING = "case-wing";
const HARBOUR = "case-harbour";
const QUIET = "case-quiet";
const WORDS_CASE = "case-words";
const MANY = "case-many";
const queuePath = (caseId: string): string => `/v1/investigations/${caseId}/alert-queue`;

/** What the queue route answered a reader for a world (`query` as `status=all`), as the golden holds it. */
const queueOf = (world: string, reader: Who, query = ""): QueuedAlert[] => goldenOf(QUEUE_ROUTE, world, reader, query).body as QueuedAlert[];
const casesOf = (reader: Who): { id: string; name: string }[] => goldenOf(CASE_LIST_ROUTE, "cases", reader, "").body as { id: string; name: string }[];
/** The one alert of `wing` only the SECRET reader may see (`alert_queue_route.HIDDEN_ALERT`), as the route sent it to them. */
function hiddenRow(): QueuedAlert {
  const row = queueOf("wing", "secret-analyst").find((r) => r.alert.id === "alert-wing-restricted");
  if (!row) throw new Error("the secret reader's golden has lost the alert only they may see");
  return row;
}
/** A golden row by its words. */
function rowOf(rows: QueuedAlert[], summary: string): QueuedAlert {
  const row = rows.find((r) => r.summary === summary);
  if (!row) throw new Error(`no golden row says ${JSON.stringify(summary)}`);
  return row;
}

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

interface Person {
  token: string;
  app: Express;
  signed: Signed;
  logs: string[];
  get(path: string): ReturnType<ReturnType<typeof request>["get"]>;
}

interface World {
  conduit: GoldenConduit;
  /** Signs a reader in to a service of their own (their bearer is the one their sessions carry), for a tree. */
  as(reader: Who | { token: string }, tree?: "govuk"): Promise<Person>;
}

async function world(): Promise<World> {
  const tokens = Object.fromEntries(READERS.map((r) => [r, `tok-${r}-${randomBytes(12).toString("hex")}`]));
  const conduit = await goldenConduit([QUEUE_ROUTE, CASE_LIST_ROUTE], tokens);
  stops.push(() => conduit.stop());
  return {
    conduit,
    async as(reader, tree = "govuk") {
      const token = typeof reader === "string" ? (conduit.tokens[reader] as string) : reader.token;
      const logs: string[] = [];
      const built = build({
        pages: PAGES,
        tree,
        identityProvider: providerFor(token, `sub-${token}`),
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 8 * 1024 * 1024, upstreamTimeoutSeconds: 5 },
        log: (message) => logs.push(message),
      });
      const signed = await signIn(built.app);
      // The sign-in's own Home render (FRM1's HM1 and the frame) is not the page's: its calls are no case's.
      conduit.calls.splice(0);
      const api = request(built.app);
      return { token, app: built.app, signed, logs, get: (path) => api.get(path).set("Cookie", signed.cookie) };
    },
  };
}

const queueUrl = (caseId: string): string => `/alert-queue?case=${encodeURIComponent(caseId)}`;
const queueCalls = (conduit: GoldenConduit): string[] => conduit.calls.filter((c) => /alert-queue$/.test(c.path)).map((c) => c.url);
/**
 * A golden row with one field changed (`alert.status`, `kind`): what a Conduit that is not the route might send. Named by its path, so no
 * row is written here as an object of its own (`test_the_queue_page_reads_no_hand_written_rows`).
 */
function changed(row: QueuedAlert, path: string, value: unknown): QueuedAlert {
  const copy = structuredClone(row) as unknown as Record<string, unknown>;
  const parts = path.split(".");
  const holder = parts.length === 2 ? (copy[parts[0] as string] as Record<string, unknown>) : copy;
  holder[parts[parts.length - 1] as string] = value;
  return copy as unknown as QueuedAlert;
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}

interface Stop {
  tag: string;
  href: string | undefined;
  text: string;
}

/** Every stop a keyboard has, in document order. */
function focusable(html: string): Stop[] {
  const stops: Stop[] = [];
  for (const m of strip(html).matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|select|textarea)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    stops.push({ tag, href: attr(attrs, "href"), text: textOf(m[3] ?? "") });
  }
  return stops;
}

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[2] as string) }));

/** The cells of the page's one table: its caption, column names and each row's cells as text (the row header first). */
interface Grid {
  caption: string;
  columns: string[];
  rows: string[][];
  rowHeaders: boolean;
}
function gridOf(html: string): Grid | undefined {
  const table = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(mainOf(html));
  if (!table) return undefined;
  const inner = table[1] as string;
  const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
  const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/g)].map((c) => textOf(c[1] as string)));
  return {
    caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
    columns: [...(/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((c) => textOf(c[1] as string)),
    rows,
    rowHeaders: [...body.matchAll(/<tr\b[^>]*>\s*<(th|td)\b([^>]*)>/g)].every((r) => r[1] === "th" && attr(r[2] as string, "scope") === "row"),
  };
}

/** Every fault in a page's structure, in words (AQ9; the same function reads the real page and each planted one). */
function structureProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  if (!/<html\b[^>]*\slang="en-GB"/.test(page)) found.push('the page is not lang="en-GB"');
  if (!/<title>[^<]+<\/title>/.test(page)) found.push("the page has no title");
  const mains = [...page.matchAll(/<main\b([^>]*)>/g)];
  if (mains.length !== 1) found.push(`the page has ${mains.length} main landmarks, not one`);
  const mainId = attr((mains[0]?.[1] as string | undefined) ?? "", "id");
  if ([...page.matchAll(/<header\b/g)].length !== 1) found.push("the page has not exactly one header (banner) landmark");
  const first = focusable(page)[0];
  if (!first || first.href !== `#${mainId}` || !/skip to main content/i.test(first.text)) {
    found.push(`the first stop is not the skip link to the main landmark (it is ${JSON.stringify(first)})`);
  }
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push(`the main landmark has ${h.filter((x) => x.level === 1).length} headings of the first level, not one`);
  h.forEach((x, i) => {
    const before = h[i - 1]?.level ?? 0;
    if (x.level > before + 1) found.push(`the heading ${JSON.stringify(x.text)} skips from level ${before} to ${x.level}`);
  });
  for (const t of mainOf(page).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const inner = t[1] as string;
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner);
    if (!caption || textOf(caption[1] as string) === "") found.push("a table has no caption");
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner);
    const heads = head ? [...(head[1] as string).matchAll(/<th\b([^>]*)>/g)] : [];
    if (heads.length === 0 || heads.some((c) => attr(c[1] as string, "scope") !== "col")) found.push('a table has a column header that is not a th scope="col"');
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner);
    for (const row of body ? (body[1] as string).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g) : []) {
      const firstCell = /<(th|td)\b([^>]*)>/.exec(row[1] as string);
      if (!firstCell || firstCell[1] !== "th" || attr(firstCell[2] as string, "scope") !== "row") found.push('a table row does not start with a th scope="row"');
    }
  }
  return found;
}

/** Everything in a page that needs a script, an inline rule or a tab stop out of order (AQ9). */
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
  for (const l of page.matchAll(/<(?:link|img|iframe|object|embed)\b[^>]*\s(?:href|src|data)="([^"]*)"/g)) {
    if (/^(?:[a-z]+:)?\/\//i.test(l[1] as string)) found.push(`an address on another origin: ${l[1] as string}`);
  }
  // The data block is data: nothing of the queue is in it.
  for (const s of page.matchAll(/<script\b[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
    if (!/^\{"page":"alert-queue"\}$/.test((s[1] as string).trim())) found.push(`the data block holds more than the page's name: ${(s[1] as string).trim()}`);
  }
  return found;
}

/** The forms a page has, other than the layout's sign-out and the queue's own GET filter form (AQ8; RM1f: a GET to this page writes nothing). */
function formProblems(html: string): string[] {
  const allowed = (tag: string): boolean =>
    attr(tag, "action") === "/session/sign-out" || (attr(tag, "method") === "get" && attr(tag, "action") === "/alert-queue");
  // The frame's context bar (its GET search) is the frame's, as the sign-out is: taken out first.
  const forms = [...strip(withoutCaseBar(html)).matchAll(/<form\b([^>]*)>/g)].filter((m) => !allowed(m[1] as string));
  return forms.map((m) => `a form that is not the sign-out:${m[1] as string}`);
}
/** RM1f: the filter form's stops, in React's order (whose, how old, which, what kind, how severe), then Filter. */
// Batch 4 (0.7.5): the filters are radios (REQ-006): one stop per choice of "Whose alerts" (4), the day count, then "Show which alerts"
// (3), "Kind of alert" (6) and "Severity" (4), and the Filter button.
const FILTER_STOPS = [...Array<string>(4 + 1 + 3 + 6 + 4).fill("input: "), "button: Filter"];

/** A count the page states of its own (AQ7): a number of alerts, rows, results or cases anywhere but in the rows' own words. */
function countProblems(html: string): string[] {
  const page = strip(html);
  const outsideRows = page.replace(/<tbody\b[\s\S]*?<\/tbody>/g, " ");
  const text = `${textOf(outsideRows)} ${[...outsideRows.matchAll(/\s(?:aria-[a-z]+|data-[a-z-]+|title|alt)="([^"]*)"/g)].map((m) => m[1]).join(" ")}`;
  const found: string[] = [];
  if (/\b\d[\d,]*\s+(?:new\s+)?(?:alerts?|results?|rows?|items?|cases?|matches|entries)\b/i.test(text)) found.push("a number of alerts, rows, results or cases");
  if (/\b(?:showing|total|of|only|hidden|more)\s+\d/i.test(text)) found.push("a total or a number shown 'of'");
  if (/\(\d+\)/.test(text)) found.push("a number in brackets");
  if (/aria-rowcount|data-count|data-total|aria-setsize/i.test(page)) found.push("a count in an attribute");
  return found;
}

/** Where a marker the page must not carry is found in a page, by place (empty when it is nowhere). */
function leakProblems(html: string, markers: string[]): string[] {
  return markers.filter((marker) => html.includes(marker) || html.includes(encodeURIComponent(marker))).map((marker) => `the page carries ${marker}`);
}

const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const sameFor = (html: string, csrf: string): string => withoutNonce(html.split(csrf).join("CSRF"));

/** The headers a Conduit call may carry: the person's bearer, what the call asks for, and what the HTTP client itself adds. */
function headerProblems(headers: Record<string, string | string[] | undefined>, token: string): string[] {
  const found: string[] = [];
  const names = Object.keys(headers).map((n) => n.toLowerCase());
  if (headers["authorization"] !== `Bearer ${token}`) found.push("the call does not carry the person's own bearer");
  for (const bad of ["cookie", "x-csrf-token", "x-forwarded-proto", "x-forwarded-for", "x-forwarded-host", "referer", "origin", "x-probe", "forwarded", "x-real-ip"]) {
    if (names.includes(bad)) found.push(`the call carries ${bad}`);
  }
  return found;
}

const NOWHERE = "/nothing-is-served-here";

// ------------------------------------------------------------------------------------------------ the table

/** The page with each row's own link to its alert taken out (RM1c): what is left must carry no id. */
const withoutOwnLinks = (html: string, rows: QueuedAlert[]): string =>
  rows.reduce((page, r) => page.split(`href="/alerts?alert=${encodeURIComponent(r.alert.id)}"`).join('href=""'), html);

const COLUMNS = ["Alert", "Kind", "State", "When", "Case"];
/** What a row rests on and the ids it carries: none is on the page. The alert's own id is not here: since RM1c it is written once, inside
 * the row's link to the alert's own page, and `withoutOwnLinks` takes those links out before a page is searched. */
const MARKER_FIELDS = (r: QueuedAlert): string[] => [
  r.alert.rule_id,
  r.alert.owner_id,
  ...(r.alert.referent_node_ids ?? []),
  r.alert.dataset_id ?? "",
  r.alert.words ?? "",
  ...(r.alert.edge_ids ?? []),
  ...(r.alert.event_ids ?? []),
  r.alert.alert_node_id ?? "",
  ...(r.alert.citations ?? []).flatMap((c) => [c.words, ...(c.node_ids ?? [])]),
].filter((marker) => marker !== "");

describe("the alert queue page (the govuk tree)", () => {
  it("AQ1: reads the case's queue once, as the person, and draws one row for each alert the Conduit sent, in the order sent, and nothing else of the alert", async () => {
    const rows = queueOf("wing", "official-analyst");
    expect(rows.length).toBeGreaterThan(1);
    const w = await world();
    const p = await w.as("official-analyst");
    const res = await p.get(queueUrl(WING));
    expect(res.status).toBe(200);
    expect(res.type).toMatch(/html/);
    const grid = gridOf(res.text);
    expect(grid).toBeDefined();
    expect(grid?.columns).toEqual(COLUMNS);
    expect(grid?.rowHeaders).toBe(true);
    expect(grid?.caption).toBe("Open, claimed and closing alerts in Wing review");
    expect(grid?.rows.map((r) => r[0])).toEqual(rows.map((r) => r.summary));
    expect(grid?.rows.every((r) => r.length === COLUMNS.length && r[4] === "Wing review")).toBe(true);
    // Nothing an alert rests on, and no id: every field the page does not draw is a marker, and none is in the page. (A typology alert's
    // stored words name its entities by id; the route sends its summary with each named instead.)
    expect(leakProblems(withoutOwnLinks(res.text, rows), rows.flatMap(MARKER_FIELDS).filter((m) => !rows.some((r) => r.summary === m)))).toEqual([]);
    // Each row's alert words are a link to the alert's own page (RM1c), and its id is written nowhere else.
    expect(focusable(mainOf(res.text)).filter((s) => s.href?.startsWith("/alerts?")).map((s) => s.href)).toEqual(rows.map((r) => `/alerts?alert=${encodeURIComponent(r.alert.id)}`));
    expect(leakProblems(withoutOwnLinks(res.text, rows), rows.map((r) => r.alert.id))).toEqual([]);
    // One read of the queue, with no filter, and one of the case list for the case's name: nothing else, and never a write.
    expect(queueCalls(w.conduit)).toEqual([queuePath(WING)]);
    expect(w.conduit.calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual([`GET /v1/investigations`, `GET ${queuePath(WING)}`, ...FRAME_READS].sort());
    expect(w.conduit.misses).toEqual([]);
    const heading = headings(mainOf(res.text));
    expect(heading[0]).toEqual({ level: 1, text: "Alerts" });
  });

  it("AQ1: a field the page does not draw changes nothing on it (the census of the row's own fields)", async () => {
    // Each of the route's own rows below, sent alone by a Conduit that is not the route, then again with each field it does not draw
    // changed: a claimed typology alert held by a named person (its typology is its kind's words), and a hotlist alert.
    const rows = queueOf("wing", "official-analyst");
    const claimed = rowOf(rows, "Money moved on within the hour by Avery Lane");
    const hotlist = rowOf(rows, "A hotlisted identifier appeared: Avery Lane");
    expect([claimed.assignee_name, claimed.kind, hotlist.kind]).toEqual(["Sam Example", "typology", "hotlist"]);
    const DRAWN_ROW = new Set(["alert", "summary", "kind", "suppressed", "assignee_name"]);
    const w = await world();
    const p = await w.as("official-analyst");
    const readPage = async (row: QueuedAlert): Promise<string> => {
      w.conduit.fault = { path: queuePath(WING), body: [row] };
      const res = await p.get(queueUrl(WING));
      expect(res.status).toBe(200);
      return sameFor(res.text, p.signed.csrf);
    };
    for (const whole of [claimed, hotlist]) {
      // The id is the address of the alert's own page (RM1c): drawn, inside its link alone.
      const drawnAlert = new Set(["id", "status", "created_at", ...(whole.kind === "typology" ? ["typology"] : [])]);
      const real = await readPage(whole);
      for (const key of Object.keys(whole)) {
        if (DRAWN_ROW.has(key)) continue;
        const other = structuredClone(whole) as unknown as Record<string, unknown>;
        other[key] = key === "summary" ? "x" : null;
        expect(await readPage(other as unknown as QueuedAlert), `the page draws the ${whole.kind} row's ${key}`).toBe(real);
      }
      for (const key of Object.keys(whole.alert)) {
        if (drawnAlert.has(key)) continue;
        const other = structuredClone(whole);
        (other.alert as unknown as Record<string, unknown>)[key] = key === "id" ? "other-id" : null;
        expect(await readPage(other), `the page draws the ${whole.kind} alert's ${key}`).toBe(real);
      }
    }
  });

  it("AQ2: says each kind, each state, a holder's name, a suppressed alert and the time in words, the React queue's words", async () => {
    const rows = queueOf("words", "official-analyst");
    const w = await world();
    const res = await (await w.as("official-analyst")).get(queueUrl(WORDS_CASE));
    expect(res.status).toBe(200);
    const grid = gridOf(res.text);
    const drawn = (summary: string): string[] | undefined => grid?.rows.find((r) => r[0] === summary)?.slice(1, 4);
    const when = "20 November 2026, 09:15 UTC";
    const expected: [string, string[]][] = [
      ["A structuring finding", ["Structuring", "Open", when]],
      ["A dormant account woke", ["Dormant account reactivated", "Open", when]],
      ["A typology nobody named", ["Alert", "Open", when]],
      ["A dataset alert: Jordan Reed", ["Dataset alert", "Open", when]],
      ["A hotlisted identifier appeared: Avery Lane", ["Hotlist", "Open", when]],
      // Claimed by someone the identity provider gives no name for: the state alone, never an id.
      // R52: a rule over several items, as the tree names it.
      ["A watched pattern matched: Avery Lane", ["Several items", "Claimed", when]],
      ["Raised by hand: Avery Lane", ["Raised by an analyst", "Closing", when]],
      ["Held by someone", ["Structuring", "Claimed by Sam Example", when]],
      ["Suppressed one", ["Structuring", "Open, suppressed", when]],
      // Raised at 10:15 an hour east of Greenwich: said in UTC.
      ["Written with an offset", ["Structuring", "Open", when]],
    ];
    expect(grid?.rows.map((r) => r[0])).toEqual(rows.map((r) => r.summary));
    for (const [summary, words] of expected) expect(drawn(summary), summary).toEqual(words);
    expect(res.text).not.toContain("reason-marker");
    expect(res.text).not.toContain(">who<");
    expect(res.text).toMatch(/<time datetime="2026-11-20T09:15:00\.000Z">20 November 2026, 09:15 UTC<\/time>/);
    // A closed alert is sent when the route is asked for every state (`status=all`, which RM1f's filters will ask): its words, read from
    // the route's own row by the words the page draws with.
    const closed = queueOf("words", "official-analyst", "status=all").find((r) => r.alert.status === "closed");
    expect(closed?.kind).toBe("drawn_watch");
    expect(queueRows([closed])?.[0]).toMatchObject({ kind: "A load met a drawn item", state: "Closed", when });
  });

  it("AQ2: a typology alert is named by its typology exactly as the React queue names it (the shared table, every key of it)", () => {
    // The page keeps its own copy of the table (it imports no workspace package, as `studioWords.ts` does not): this holds the copy to the
    // shared one, key by key and for the fallback, so the two trees never name one alert in two ways.
    for (const [key, words] of Object.entries(TYPOLOGY_LABELS)) expect(typologyWords(key), key).toBe(words);
    for (const unknown of [null, undefined, "", "a_typology_nobody_named"]) expect(typologyWords(unknown), String(unknown)).toBe(typologyLabel(unknown));
    // `toString` and `constructor` are not typologies: a name taken from the object's own prototype would be a word nobody wrote.
    for (const inherited of ["toString", "constructor", "__proto__"]) expect(typologyWords(inherited), inherited).toBe("Alert");
  });

  it("AQ3: with no case lists the cases the Conduit sends as links to their queues, and reads no queue", async () => {
    const cases = casesOf("official-analyst");
    // The route's list holds a case whose id is no plain name and whose name holds markup: each link is still its own, escaped.
    expect(cases.map((c) => c.id)).toContain("case with / and ?");
    const w = await world();
    const p = await w.as("official-analyst");
    for (const path of ["/alert-queue", "/alert-queue?case="]) {
      const res = await p.get(path);
      expect(res.status).toBe(200);
      // The cases' links, not the tree's (Closed alerts, the page's own filter: gap row 12).
      const links = focusable(mainOf(res.text)).filter((s) => s.href?.startsWith("/alert-queue") && !s.href.includes("status=")).map((s) => [s.text, s.href]);
      expect(links).toEqual(cases.map((c) => [c.name, `/alert-queue?case=${encodeURIComponent(c.id)}`]));
      expect(res.text).not.toContain("<quay>");
      expect(gridOf(res.text)).toBeUndefined();
    }
    expect(queueCalls(w.conduit)).toEqual([]);
    // No case held: said in words, with no link. The list that could not be read: said, and no link and no table.
    expect(casesOf("nobody")).toEqual([]);
    const empty = await (await w.as("nobody")).get("/alert-queue");
    expect(empty.status).toBe(200);
    expect(textOf(mainOf(empty.text))).toContain("You do not hold any case yet.");
    // No case's link (the tree's own Closed alerts leaf aside: gap row 12).
    expect(focusable(mainOf(empty.text)).filter((s) => s.href?.startsWith("/alert-queue") && !s.href.includes("status="))).toEqual([]);
    // A Conduit that is not the route: the case list failing, then a body that is not a list.
    w.conduit.fault = { path: "/v1/investigations", status: 500 };
    const broken = await p.get("/alert-queue");
    expect(broken.status).toBe(502);
    expect(textOf(mainOf(broken.text))).toContain("The list of your cases could not be read. Try again in a few minutes.");
    expect(focusable(mainOf(broken.text)).filter((s) => s.href?.startsWith("/alert-queue?") && !s.href.includes("status="))).toEqual([]);
    w.conduit.fault = { path: "/v1/investigations", body: { not: "a list" } };
    expect((await p.get("/alert-queue")).status).toBe(502);
  });

  it("AQ3: a queue read still works when the case list cannot be, and says 'This case' for the case's name", async () => {
    const w = await world();
    // A Conduit that is not the route: the case list unavailable while the queue is the route's own.
    w.conduit.fault = { path: "/v1/investigations", status: 503 };
    const res = await (await w.as("official-analyst")).get(queueUrl(WING));
    expect(res.status).toBe(200);
    expect(gridOf(res.text)?.rows[0]?.[4]).toBe("This case");
    expect(gridOf(res.text)?.caption).toBe("Open, claimed and closing alerts in this case");
  });

  it("AQ4: a queue with no alert says so in words and draws no table", async () => {
    expect(queueOf("quiet", "official-analyst")).toEqual([]);
    const w = await world();
    const res = await (await w.as("official-analyst")).get(queueUrl(QUIET));
    expect(res.status).toBe(200);
    expect(gridOf(res.text)).toBeUndefined();
    expect(textOf(mainOf(res.text))).toContain("No alerts yet.");
    expect(countProblems(res.text)).toEqual([]);
  });

  it("AQ4: a queue that cannot be read says so, draws no table and no zero, and one bad row makes the whole queue unreadable", async () => {
    const words = queueOf("words", "official-analyst");
    const good = rowOf(words, "A structuring finding");
    const analyst = rowOf(words, "A dataset alert: Jordan Reed");
    const w = await world();
    const p = await w.as("official-analyst");
    const unreadable = async (why: string): Promise<void> => {
      const res = await p.get(queueUrl(WORDS_CASE));
      expect(res.status, why).toBe(502);
      expect(gridOf(res.text), why).toBeUndefined();
      expect(textOf(mainOf(res.text)), why).toContain("The alert queue could not be read. Nothing has changed. Try again in a few minutes.");
      expect(textOf(mainOf(res.text)), why).not.toMatch(/no alerts/i);
      expect(res.text, why).not.toContain(good.summary);
    };
    // Each answer below is a Conduit that is not the route: none is a golden, and each row is a golden row with one thing changed.
    const answers: [string, unknown, number?][] = [
      ["the Conduit failing", { detail: "Internal Server Error" }, 500],
      ["the Conduit unavailable", { detail: "Service Unavailable" }, 503],
      ["a body that is an object", { alerts: [good] }],
      ["a body that is text", "an answer"],
      ["a body that is null", null],
      ["a row that is not an object", [good, "a row"]],
      ["a row that is null", [good, null]],
    ];
    for (const [why, body, status] of answers) {
      w.conduit.fault = { path: queuePath(WORDS_CASE), body, ...(status === undefined ? {} : { status }) };
      await unreadable(why);
    }
    // A row missing one of the fields it draws (the route always sends each), or wrong in it: never a guess, never a zero.
    const without = (row: QueuedAlert, path: string): QueuedAlert => {
      const copy = structuredClone(row) as unknown as Record<string, unknown>;
      const parts = path.split(".");
      const holder = parts.length === 2 ? (copy[parts[0] as string] as Record<string, unknown>) : copy;
      delete holder[parts[parts.length - 1] as string];
      return copy as unknown as QueuedAlert;
    };
    for (const path of ["summary", "kind", "suppressed", "assignee_name", "alert", "alert.status", "alert.created_at"]) {
      w.conduit.fault = { path: queuePath(WORDS_CASE), body: [good, without(good, path)] };
      await unreadable(`a row without ${path}`);
    }
    const wrong: [string, QueuedAlert][] = [
      ["a state the route does not have", changed(good, "alert.status", "archived")],
      ["a kind the route does not have", changed(good, "kind", "rumour")],
      ["a time that is not one", changed(good, "alert.created_at", "last Tuesday")],
      ["a summary that is not text", changed(good, "summary", 7)],
      ["a suppressed mark that is not true or false", changed(good, "suppressed", "no")],
      ["a holder's name that is neither text nor null", changed(good, "assignee_name", 3)],
      ["a typology that is neither text nor null", changed(good, "alert.typology", 3)],
      ["an analyst alert whose rule is not text", changed(analyst, "alert.rule_id", 3)],
      // A typology alert without the typology the route always sends, and an analyst alert without its rule, are bodies that are not the route's.
      ["a typology alert without a typology", without(good, "alert.typology")],
      ["an analyst alert without a rule", without(analyst, "alert.rule_id")],
    ];
    for (const [why, row] of wrong) {
      w.conduit.fault = { path: queuePath(WORDS_CASE), body: [good, row] };
      await unreadable(why);
    }
    // A Conduit that cannot be reached at all.
    await w.conduit.stop();
    w.conduit.fault = undefined;
    const gone = await p.get(queueUrl(WORDS_CASE));
    expect(gone.status).toBe(502);
    expect(gridOf(gone.text)).toBeUndefined();
    // Said in fixed words in the log, never a body: no summary, id or token.
    expect(p.logs.join("\n")).not.toContain(good.summary);
    expect(p.logs.join("\n")).not.toContain(p.token);
  });

  it("AQ5: whatever the Conduit refuses is answered as a path nothing serves, with none of the Conduit's words", async () => {
    // Every refusal below is the route's own answer (the `refused` goldens). There is no level below Viewer (`AccessLevel`), so the route
    // has no "level not enough" answer for this read: RM1a's fixture made one up, and no golden can be it.
    const seen = queueOf("wing", "official-analyst").map((r) => r.summary);
    const w = await world();
    const nothing = await (await w.as("official-analyst")).get(NOWHERE);
    expect(nothing.status).toBe(404);
    const refusals: [string, Who, string][] = [
      ["a case the person does not hold", "harbour-analyst", WING],
      ["a case that does not exist", "official-analyst", "no-such-case"],
      ["a case id that is not a plain one", "official-analyst", "../me"],
      ["a case id of two thousand characters", "official-analyst", "x".repeat(2000)],
      // `encodeURIComponent` leaves a dot segment as it is and the address is then resolved, so `.` would read
      // `/v1/investigations/alert-queue` (a case's own page, which writes an audit row) and `..` would read `/v1/alert-queue`.
      ["a case id that is one dot", "official-analyst", "."],
      ["a case id that is two dots", "official-analyst", ".."],
      // The real Conduit decodes `%2F` to `/` before it routes: each of these would reach another route of it (a node's ownership read,
      // `explain_alert` which writes an audit row), as the person. A case id is a plain name, so none is asked about.
      ["a case id holding a slash (X/ownership)", "official-analyst", `${WING}/ownership`],
      ["a case id holding a slash (X/alert-queue)", "official-analyst", `${WING}/alert-queue`],
      ["a case id holding a percent sign", "official-analyst", `${WING}%2Fownership`],
      ["a case id starting with a dot", "official-analyst", ".hidden"],
      ["a case id with a space", "official-analyst", "a case"],
      ["a case id of exactly the longest length plus one", "official-analyst", "a".repeat(201)],
    ];
    for (const [why, who, id] of refusals) {
      const p = await w.as(who);
      const callsBefore = w.conduit.calls.length;
      const res = await p.get(queueUrl(id));
      // An id that is not a plain name is refused before the Conduit is asked: whatever address it would be sent to, no call is made.
      // (The test states the rule it holds the page to: a plain name of at most 200 characters, as `server/plainName.ts`.)
      if (!(id.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id))) {
        expect(w.conduit.calls.slice(callsBefore).map((c) => c.url), why).toEqual([]);
      }
      expect(res.status, why).toBe(404);
      // The same page, byte for byte but for the token and the nonce: nothing in it says what was refused or why.
      expect(sameFor(res.text, p.signed.csrf), why).toBe(sameFor((await p.get(NOWHERE)).text, p.signed.csrf));
      expect(res.text, why).not.toMatch(/right_required|read_alert_queue|queue_rows_not_offered|counts|investigation_not_found|insufficient|Viewer|Missing right|triage|rules/i);
      for (const summary of seen) expect(res.text, why).not.toContain(summary);
    }
    // Batch 4 (0.7.5), REQ-044: the two refusals about the person (the right not held; the rows not offered, the counts being what
    // they may read) are checked by the route before the case, so they are said, and said the same whether or not the case exists
    // (rule 3). Before batch 4 they were in the list above.
    for (const [who, says] of [
      ["no-right", "You need the right"],
      ["counts-only", "Your role shows how many alerts a case has, not the alerts themselves."],
    ] as [Who, string][]) {
      const p = await w.as(who);
      const res = await p.get(queueUrl(WING));
      expect(res.status, who).toBe(403);
      expect(res.text, who).toContain(says);
      expect(res.text, who).not.toMatch(/right_required|read_alert_queue|queue_rows_not_offered|investigation_not_found/);
      for (const summary of seen) expect(res.text, who).not.toContain(summary);
    }
    // Each plain-named refusal was the route's own golden, never a request no golden answers.
    expect(w.conduit.misses.map((m) => m.path)).toEqual([]);
    // The query string as a browser carries it, `%2F` for the slash (and an unencoded slash): the same refusal, and no call.
    for (const raw of [`${WING}%2Fownership`, `${WING}%2Falert-queue`, `${WING}/ownership`, `${WING}/alert-queue`]) {
      const p = await w.as("official-analyst");
      const callsBefore = w.conduit.calls.length;
      const res = await p.get(`/alert-queue?case=${raw}`);
      expect(res.status, raw).toBe(404);
      expect(w.conduit.calls.slice(callsBefore).map((c) => c.url), raw).toEqual([]);
      expect(sameFor(res.text, p.signed.csrf), raw).toBe(sameFor((await p.get(NOWHERE)).text, p.signed.csrf));
    }
    // A request with no session learns nothing and is sent to sign-in; the Conduit is not asked.
    const asOk = await w.as("official-analyst");
    const before = w.conduit.calls.length;
    const bare = await request(asOk.app).get(queueUrl(WING));
    expect(bare.status).toBe(302);
    expect(bare.headers["location"]).toBe("/session/sign-in");
    expect(w.conduit.calls.length).toBe(before);
    // The Conduit does not know the person's bearer at all (401): the session's words, as every page says them (0.7.5, slice A3;
    // the line's backlog row 75, SI2: it used to be the not-found page), and nothing of the Conduit's answer.
    const lost = await (await w.as({ token: "tok-nobody-knows-this-one" })).get(queueUrl(WING));
    expect(lost.status).toBe(401);
    expect(lost.text).toContain("Your session has ended");
    expect(lost.text).not.toContain("Not authenticated");
  });

  it("AQ6: the call carries the person's bearer and nothing the browser sent, and two people at once each see only what the Conduit sends them", async () => {
    const mine = queueOf("wing", "official-analyst").map((r) => r.summary);
    const theirs = queueOf("harbour", "harbour-analyst").map((r) => r.summary);
    const w = await world();
    const [pa, pb] = await Promise.all([w.as("official-analyst"), w.as("harbour-analyst")]);
    const [ra, rb] = await Promise.all([
      pa.get(queueUrl(WING)).set("X-Probe", "probe-marker").set("Referer", "https://elsewhere.example/").set("Authorization", "Bearer browser-chosen"),
      pb.get(queueUrl(HARBOUR)).set("X-Probe", "probe-marker"),
    ]);
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(200);
    expect(gridOf(ra.text)?.rows.map((r) => r[0])).toEqual(mine);
    expect(gridOf(rb.text)?.rows.map((r) => r[0])).toEqual(theirs);
    for (const summary of theirs) expect(ra.text).not.toContain(summary);
    for (const summary of mine) expect(rb.text).not.toContain(summary);
    for (const call of w.conduit.calls) {
      const who = call.headers["authorization"] === `Bearer ${pa.token}` ? pa : pb;
      expect(headerProblems(call.headers, who.token), call.url).toEqual([]);
      expect(call.rawHeaders.join(" ")).not.toContain("probe-marker");
      expect(call.rawHeaders.join(" ")).not.toContain("browser-chosen");
      expect(call.query.toString()).toBe("");
    }
    // A's session carrying B's case: the Conduit decides, and says no, as for a case that does not exist (the route's own 404).
    const crossed = await pa.get(queueUrl(HARBOUR));
    expect(crossed.status).toBe(404);
    for (const summary of theirs) expect(crossed.text).not.toContain(summary);
    // The token is in no page, header or log.
    expect(JSON.stringify(ra.headers) + ra.text + pa.logs.join("\n")).not.toContain(pa.token);
  });

  it("AQ7: an alert the Conduit left out is nowhere on the page, and the page is the same page as one where it never existed", async () => {
    // The route leaves out of the OFFICIAL reader's queue the alert whose evidence needs SECRET, and does not count it; that its answer
    // is byte for byte a world's where the alert never existed is `test_page_goldens.py`'s queue leak case, red with the graph read as
    // one identity for every reader. Here: nothing of it reaches the page, and the reader cleared for it is drawn it.
    const hidden = hiddenRow();
    const w = await world();
    const seenWith = await (await w.as("official-analyst")).get(queueUrl(WING));
    expect(seenWith.status).toBe(200);
    // Nothing of it: not its words, id, kind, the entity it names, nor a gap, a count or a note.
    expect(leakProblems(seenWith.text, [hidden.summary, "Restricted Holdings", hidden.alert.id, "Circular"])).toEqual([]);
    expect(countProblems(seenWith.text)).toEqual([]);
    expect(gridOf(seenWith.text)?.rows.map((r) => r[0])).toEqual(queueOf("wing", "official-analyst").map((r) => r.summary));
    // The reader who is cleared for it is sent it, and the page draws it.
    const seenCleared = await (await w.as("secret-analyst")).get(queueUrl(WING));
    expect(gridOf(seenCleared.text)?.rows.map((r) => r[0])).toEqual(queueOf("wing", "secret-analyst").map((r) => r.summary));
    expect(gridOf(seenCleared.text)?.rows.map((r) => r[0])).toContain(hidden.summary);
    expect(countProblems(seenCleared.text)).toEqual([]);
  });

  it("AQ7: the page filters nothing after retrieval: every row the Conduit sent is drawn, whatever it is, and no count is stated", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    // A Conduit that is not the route: it did NOT leave out the alert the reader may not see (it sends the OFFICIAL reader the SECRET
    // reader's answer, the hidden alert among it). The page is not the access control and keeps no filter of its own.
    const unfiltered = queueOf("wing", "secret-analyst");
    w.conduit.fault = { path: queuePath(WING), body: unfiltered };
    const res = await p.get(queueUrl(WING));
    expect(res.status).toBe(200);
    expect(gridOf(res.text)?.rows.map((r) => r[0])).toEqual(unfiltered.map((r) => r.summary));
    expect(countProblems(res.text)).toEqual([]);
    expect(textOf(res.text)).not.toMatch(new RegExp(`\\b${unfiltered.length}\\b`));
    // And a hundred and fifty alerts, as the route sends them: none is cut (a bare slice near a limit is a defect, rule 2).
    w.conduit.fault = undefined;
    const many = queueOf("many", "official-analyst");
    expect(many.length).toBe(150);
    const big = await p.get(queueUrl(MANY));
    expect(gridOf(big.text)?.rows.length).toBe(150);
    expect(gridOf(big.text)?.rows.map((r) => r[0])).toEqual(many.map((r) => r.summary));
    expect(countProblems(big.text)).toEqual([]);
  });

  it("AQ8: answers GET alone, has no form but sign-out and the GET filter form, no control that acts, and calls the Conduit for two reads and nothing else", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const res = await p.get(queueUrl(WING));
    expect(formProblems(res.text)).toEqual([]);
    // RM1f: the sign-out, the context bar's search of your cases (its box and Search, a GET that writes nothing), and the GET filter
    // form's fields and its Filter button, which read and write nothing.
    expect(focusable(res.text).filter((s) => s.tag !== "a").map((s) => `${s.tag}: ${s.text}`)).toEqual(["input: ", "button: Search", "button: Sign out", ...FILTER_STOPS]);
    expect(textOf(mainOf(res.text))).not.toMatch(/\b(close|claim|assign|suppress|approve|release|edit|delete|add a|new rule|new watch)\b/i);
    const before = w.conduit.calls.length;
    const api = request(p.app);
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const sent = await api[method](queueUrl(WING)).set("Cookie", p.signed.cookie).set("X-CSRF-Token", p.signed.csrf).type("form").send({ _csrf: p.signed.csrf });
      expect(sent.status, method).toBe(404);
    }
    expect(w.conduit.calls.length).toBe(before);
    expect(w.conduit.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("AQ9: is complete with scripts off, has the structure of the tree's pages, and its tab stops come in the page's order", async () => {
    const w = await world();
    const p = await w.as("official-analyst");
    const queue = await p.get(queueUrl(WING));
    const list = await p.get("/alert-queue");
    const empty = await p.get(queueUrl(QUIET));
    for (const [name, page] of [["queue", queue], ["list", list], ["empty", empty]] as const) {
      expect(structureProblems(page.text), name).toEqual([]);
      expect(scriptsOffProblems(page.text), name).toEqual([]);
      expect(page.headers["content-security-policy"], name).not.toMatch(/unsafe-inline/);
    }
    const order = (html: string): string[] => focusable(html).map((s) => `${s.tag}: ${s.text}`);
    const rows = queueOf("wing", "official-analyst");
    // Batch 9: Rules and alerts' tree, beside the queue and before it, Open alerts current (batch 4's three places, the F1 look's finding 2,
    // became the tree: `b9-tree.test.ts`).
    const places = treeStops(WING, "alerts-open", PAGES_REPORTS);
    // R109 (ADR-146 Amendment 8): with a case chosen, the tree's plain Change case comes first, and the queue ends without All cases.
    // R223 (P2): the plain Search link, and Ask AI (the case is chosen) in the context bar.
    expect(order(queue.text)).toEqual(["a: Skip to main content", "a: Home", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: AI Ask AI about this case", "a: Change case", ...places, ...FILTER_STOPS, ...rows.map((r) => `a: ${r.summary}`), "a: Back to Home", ...FOOTER_TAB_STOPS]);
    expect(order(list.text)).toEqual(["a: Skip to main content", "a: Home", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Closed alerts", ...casesOf("official-analyst").map((c) => `a: ${c.name}`), "a: Back to Home", ...FOOTER_TAB_STOPS]);
    const placeHrefs = treeLinks(WING, "alerts-open", PAGES_REPORTS).map((l) => l.href.replace(/&/g, "&amp;"));
    expect(focusable(queue.text).map((s) => s.href)).toEqual(["#main", "/", `/cases/search?case=${WING}`, undefined, undefined, "/account", undefined, `/cases/ask?case=${WING}`, "/alert-queue", ...placeHrefs, ...FILTER_STOPS.map(() => undefined), ...rows.map((r) => `/alerts?alert=${encodeURIComponent(r.alert.id)}`), "/", ...FOOTER_HREFS]);
  });

  it("AQ10: the route is in the tree's list and in its table of pages, the govuk tree serves it", async () => {
    const list = read("tree-govuk", "routes.yaml");
    const listed = [...list.matchAll(/^\s+-\s+(\S+)\s*$/gm)].map((m) => m[1]);
    // This page's path, once; the list and the tree's pages are the same (and HP9 holds them), so a page added to the tree edits nothing here.
    expect(listed.filter((r) => r === "/alert-queue")).toEqual(["/alert-queue"]);
    listed.sort();
    const govuk = PAGES.filter((page) => treesOf(page).includes("govuk")).map((page) => [page.id, page.path, [...page.methods]]);
    expect(govuk).toContainEqual(["alerts-rules-watches", "/alert-queue", ["GET"]]);
    expect(govuk.map((g) => g[1] as string).sort()).toEqual(listed);
    expect(PAGES.filter((page) => page.path === "/alert-queue").map((page) => page.trees)).toEqual([["govuk"]]);
    // RM1f: the row is narrowed to the queue and its filters, which this page now makes whole, so the row carries its route (a row with a
    // route is read as a function whose GOV.UK page exists, `tree_parity.py`); the alert's page, the rules and the rest have rows of their own.
    expect(read("FUNCTIONS.yaml")).toMatch(/- id: alerts-rules-watches\n(?: {4}.*\n)*? {4}route: "\/alert-queue"\n/);
  });

  it("AQ10: the page's own words are in server/views/alertQueueWords.ts, in British English, and none is written again in the template", async () => {
    const words: unknown = (await import("../../server/views/alertQueueWords.js")) as unknown;
    const exported = (words as { ALERT_QUEUE_WORDS?: Record<string, unknown> }).ALERT_QUEUE_WORDS;
    expect(exported).toBeDefined();
    const leaves: string[] = [];
    const walk = (value: unknown): void => {
      if (typeof value === "string") leaves.push(value);
      else if (Array.isArray(value)) value.forEach(walk);
      else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(exported);
    expect(leaves.length).toBeGreaterThan(8);
    const template = read("views", "alert-queue.njk").replace(/\{#[\s\S]*?#\}/g, "");
    expect(template).not.toBe("");
    for (const leaf of leaves.filter((l) => l.length > 6)) expect(template, `the template writes ${leaf} again`).not.toContain(leaf);
    const american = /\b(color|colour's|center|organization|favorite|behavior|analyze|recognize|catalog|license(?!d)|gray)\b/i;
    const source = read("server", "views", "alertQueueWords.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(american);
    expect(leaves.join(" ")).not.toMatch(american);
  });

  it("AQ11: each check is red against the real page with one thing changed", async () => {
    const rows = queueOf("wing", "official-analyst");
    const row = rows[0] as QueuedAlert;
    const w = await world();
    const p = await w.as("official-analyst");
    const real = (await p.get(queueUrl(WING))).text;
    const nowhere = (await p.get(NOWHERE)).text;
    const refused = (await p.get(queueUrl("no-such-case"))).text;
    expect(refused).toContain("If you typed the web address, check it is correct.");
    const markers = MARKER_FIELDS(row).filter((m) => m !== row.summary);
    const cleanOf = (html: string): string => withoutOwnLinks(html, rows);
    // The real page and the real Conduit call are clean under every check (so a finding below is the plant's).
    expect(structureProblems(real)).toEqual([]);
    expect(scriptsOffProblems(real)).toEqual([]);
    expect(formProblems(real)).toEqual([]);
    expect(countProblems(real)).toEqual([]);
    expect(leakProblems(cleanOf(real), markers)).toEqual([]);
    const seen = w.conduit.calls[w.conduit.calls.length - 1];
    expect(headerProblems(seen?.headers ?? {}, p.token)).toEqual([]);
    const hidden = hiddenRow().alert.id;
    const plants: [string, string[], string][] = [
      ["no skip link", structureProblems(real.replace(/<a [^>]*class="govuk-skip-link"[^>]*>[^<]*<\/a>/, "")), "first stop"],
      ["a second heading of the first level", structureProblems(real.replace("<table", "<h1>Again</h1><table")), "headings of the first level"],
      // Batch 4 (0.7.5): the filters' heading is a second level before the table, so the skip planted is to the fourth.
      ["a skipped heading level", structureProblems(real.replace("<table", "<h4>Skipped</h4><table")), "skips from level"],
      ["a table with no caption", structureProblems(real.replace(/<caption[\s\S]*?<\/caption>/, "")), "no caption"],
      ["a column header with no scope", structureProblems(real.replace(/<th scope="col"([^>]*)>Alert<\/th>/, "<th$1>Alert</th>")), "scope"],
      ["a row header with no scope", structureProblems(real.replace(/<th scope="row"/, "<th")), "scope"],
      ["a script", scriptsOffProblems(real.replace("</main>", '<script src="/x.js"></script></main>')), "not a data block"],
      ["a handler", scriptsOffProblems(real.replace("<table", '<table onclick="go()"')), "event-handler"],
      ["an inline style", scriptsOffProblems(real.replace("<table", '<table style="width:1px"')), "inline style"],
      ["a tab stop of 3", scriptsOffProblems(real.replace("<table", '<table tabindex="3"')), "tab stop of 3"],
      ["an address on another origin", scriptsOffProblems(real.replace("</head>", '<link rel="stylesheet" href="https://elsewhere.example/a.css"></head>')), "another origin"],
      ["the queue in the data block", scriptsOffProblems(real.replace('{"page":"alert-queue"}', `{"page":"alert-queue","rows":["${row.summary}"]}`)), "data block holds more"],
      ["a form that closes an alert", formProblems(real.replace("<table", '<form method="post" action="/alert-queue/close"><table')), "not the sign-out"],
      ["the filter form posted (RM1f)", formProblems(real.replace('<form method="get" action="/alert-queue"', '<form method="post" action="/alert-queue"')), "not the sign-out"],
      ["a count written above the table", countProblems(real.replace("<table", "<p>4 alerts you can see.</p><table")), "number of alerts"],
      ["a count in the caption", countProblems(real.replace("</caption>", " (4)</caption>")), "brackets"],
      ["a total", countProblems(real.replace("<table", "<p>Showing 3 of 9</p><table")), "'of'"],
      ["a count in an attribute", countProblems(real.replace("<table", '<table aria-rowcount="4"')), "attribute"],
      ["a hidden alert's id in the data block", leakProblems(real.replace('{"page":"alert-queue"}', `{"page":"alert-queue","hidden":"${hidden}"}`), [hidden]), hidden],
      ["an entity's id in the page", leakProblems(cleanOf(real).replace("<table", `<table data-node="${row.alert.referent_node_ids?.[0] ?? ""}"`), markers), row.alert.referent_node_ids?.[0] ?? "no entity"],
      ["a cookie sent on to the Conduit", headerProblems({ authorization: `Bearer ${p.token}`, cookie: "session=1" }, p.token), "cookie"],
      ["another person's bearer", headerProblems({ authorization: "Bearer someone-else" }, p.token), "own bearer"],
      ["the browser's own bearer", headerProblems({ ...(seen?.headers ?? {}), authorization: "Bearer browser" }, p.token), "own bearer"],
    ];
    for (const [label, found, expected] of plants) {
      expect(found.length, `${label}: the check found nothing`).toBeGreaterThan(0);
      expect(found.join(" | "), label).toContain(expected);
    }
    // A refusal worded other than a missing page differs from it, so the comparison AQ5 makes can fail.
    expect(sameFor(refused, p.signed.csrf)).toBe(sameFor(nowhere, p.signed.csrf));
    expect(sameFor(refused.replace("If you typed the web address, check it is correct.", "You may not read that queue."), p.signed.csrf)).not.toBe(sameFor(nowhere, p.signed.csrf));
  });
});
