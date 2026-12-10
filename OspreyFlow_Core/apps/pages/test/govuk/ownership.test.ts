/**
 * Who owns or controls an entity, and its due diligence, read-only, on the GOV.UK tree (slice GG4h; ADR-109 phases C and F; ADR-152
 * decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row `ownership`; scenario OW of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first).
 * `tests/glass_trees/test_govuk_ownership_scenario.py` holds the scenario and this file in step (each case's id is a row of it), and holds
 * the fixture Conduit's answers and refusals to the real routes run in process over the same world (`ownershipWorld.json`).
 *
 * The React-first proof is the Ownership place (`apps/workspace/src/ownership/OwnershipPlace.tsx`): what the page says is what the place
 * says, and its chains and notes are the shared package's own `describeChain` and `ownerNotes`, which this file calls to know what the
 * page must draw. The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what
 * the real routes refuse (`ownershipConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a match drawn with its id, a hidden party offered, a cut list shown as complete, a short find sent       -> OW1
 *  - a share worked out by the page, a chain in other words                                                   -> OW2
 *  - `share_unknown` dropped                                                                                  -> OW3
 *  - control said as a share                                                                                  -> OW4
 *  - a circle drawn twice, or a chain through it                                                              -> OW5
 *  - a placeholder for a party the route did not send                                                         -> OW6
 *  - the threshold kept at 25                                                                                 -> OW7
 *  - a threshold out of bounds sent, or the route's 422 shown                                                 -> OW8
 *  - a first part of a structure too large drawn                                                              -> OW9
 *  - a trace asked for a person                                                                               -> OW10
 *  - a document's id printed, a factor or a document left out                                                 -> OW11
 *  - the link offered without `trace_ownership`, the place drawn without it, a 403 said in words              -> OW12
 *  - a not-found told apart from a missing case, an address the page has no use for passed on                 -> OW13
 *  - a read per owner, the browser's headers sent on, a write, an unsigned read                                -> OW14
 *  - a missing or wrong field read as empty, a body of another entity drawn                                   -> OW15
 *  - the moved words changed                                                                                  -> OW16
 *  - a stop out of order, a script, a skipped heading, a field with no label                                  -> OW17
 *  - a failed read drawn as a part, an ended session not said                                                 -> OW18
 *  - a field neither drawn, checked nor left out, a left-out field that changes the page                     -> OW19
 *  - the page in the Default tree, left out of the lists, American spelling                                    -> OW20
 * Every planted fault is the real page (or the real view, or the real answer) with one thing changed, run through the same function that
 * finds nothing in the real one (OW21, rule 15).
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { FOOTER_HREFS } from "../support/footerStops.js";
import { GLASS_PLACE_HREFS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import nunjucks from "nunjucks";
import { afterEach, describe, expect, it } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import { describeChain, ownerNotes, percent } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { packTemplateFolders } from "../../server/pack.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { CENSUS, OWNERSHIP_WORDS, REQUIRED, findView, kycView, suggestBody, traceView } from "../../server/views/ownershipWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { CASE_PARTS_WORDS } from "../../server/views/casePartsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { CasesConduit } from "./casesConduit.js";
import { ROLE_RIGHTS, UNKNOWN_BEARER, ownershipConduit, ownershipWorld, traceKey } from "./ownershipConduit.js";
import type { Canned, Json, OwnershipConduit, Route, World } from "./ownershipConduit.js";
import { closedAddress } from "./pageChecks.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the page added to the package's
// own: each function's own parameter type is assignable to the stub's shape (the stub asks nothing the package's type lacks) and each
// returns what the stub says, so a shape the package changes fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
type MapValue<M> = M extends Map<string, infer V> ? V : never;
export const OWNERSHIP_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<MapValue<Parameters<typeof Real.describeChain>[1]>, Stub.ChainEdge>,
  Conforms<Parameters<typeof Real.ownerNotes>[0], Stub.NotedOwner>,
  Conforms<Parameters<typeof Real.nodeName>[0], Stub.NamedNode>,
  Conforms<ReturnType<typeof Real.describeChain>, ReturnType<typeof Stub.describeChain>>,
  Conforms<ReturnType<typeof Real.ownerNotes>, ReturnType<typeof Stub.ownerNotes>>,
  Conforms<typeof Real.percent, typeof Stub.percent>,
] = [true, true, true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/ownership";
const NOWHERE = "/nothing-is-served-here";
const WORLD: World = ownershipWorld();
const CASE = WORLD.case_id;
const formOf = (caseId: string = CASE): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const findOf = (q: string, caseId: string = CASE): string => `${formOf(caseId)}&q=${encodeURIComponent(q)}`;
const entityOf = (node: string, type: string, threshold?: string, caseId: string = CASE): string =>
  `${formOf(caseId)}&node=${encodeURIComponent(node)}&type=${encodeURIComponent(type)}${threshold === undefined ? "" : `&threshold=${encodeURIComponent(threshold)}`}`;
const R = (caseId: string = CASE): string => `/v1/investigations/${encodeURIComponent(caseId)}`;
const RIGHTS = "GET /v1/me/rights";
const CASE_READ = `GET ${R()}`;
const SUGGEST = `POST ${R()}/suggest`;
const KYC = (node: string): string => `GET ${R()}/kyc/${node}`;
const TRACE = (node: string, threshold = 25): string => `GET ${R()}/ownership/${node}?threshold=${threshold}`;

// ------------------------------------------------------------------------------------------------ the world

const servers: { stop(): Promise<void> }[] = [];
afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.stop();
});

interface Env {
  app: Express;
  conduit: OwnershipConduit;
  token: string;
  cookie: string;
  csrf: string;
}

interface WorldOptions {
  reader?: string;
  tree?: "govuk";
  conduitUrl?: string;
  unknownBearer?: boolean;
  answers_over?: Partial<Record<Route, Canned>>;
  no_answer?: Route[];
  change?: (w: World) => void;
}

async function world(options: WorldOptions = {}): Promise<Env> {
  const token = bearer();
  const w = ownershipWorld();
  options.change?.(w);
  const conduit = await ownershipConduit({
    world: w,
    tokens: options.unknownBearer === true ? {} : { [token]: options.reader ?? "analyst" },
    ...(options.answers_over ? { answers_over: options.answers_over } : {}),
    ...(options.no_answer ? { no_answer: options.no_answer } : {}),
  });
  servers.push(conduit);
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
  return { app, conduit, token, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (e: Env, path: string) => request(e.app).get(path).set("Cookie", e.cookie);
const calls = (c: OwnershipConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);

/** A world answer, copied, so a test may change it. */
const traceBody = (key = "n-halcyon|25"): Json => structuredClone(WORLD.answers.traces[key]) as Json;
const kycBody = (node = "n-halcyon"): Json => structuredClone(WORLD.answers.kyc[node]) as Json;
const suggestOf = (q = "Aegean"): Json => structuredClone(WORLD.answers.suggest[q]) as Json;
const ownersOf = (body: Json): Json[] => (body["trace"] as Json)["owners"] as Json[];

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

function mainOf(html: string): string {
  const found = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html));
  return found ? (found[1] as string) : "";
}
const mainText = (html: string): string => textOf(mainOf(html));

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
    const href = attr(attrs, "href");
    stops.push({ tag, href: href === undefined ? undefined : unescape(href), text: tag === "input" ? `#${attr(attrs, "id") ?? ""}` : textOf(m[3] ?? "") });
  }
  return stops;
}
const stopsOf = (html: string): string[] => focusable(html).map((s) => s.href ?? `${s.tag}: ${s.text}`);

const headings = (html: string): { level: number; text: string }[] =>
  [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string) }));

interface Table {
  caption: string;
  columns: string[];
  rows: string[][];
  /** Each row's last cell's list items, for the owners' chains. */
  lists: string[][];
}

function tablesOf(html: string): Table[] {
  return [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
    const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => r[1] as string);
    return {
      caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
      columns: [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((c) => textOf(c[1] as string)),
      rows: rows.map((r) => [...r.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string))),
      lists: rows.map((r) => [...r.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((li) => textOf(li[1] as string))),
    };
  });
}
const ownersTable = (html: string): Table | undefined => tablesOf(html).find((t) => t.caption === OWNERSHIP_WORDS.caption);
const documentsTable = (html: string): Table | undefined => tablesOf(html).find((t) => t.caption === OWNERSHIP_WORDS.documentsCaption);

/** The due diligence's summary list: each key and its value's text (and its list items, for the factors). */
function summaryOf(html: string): { key: string; value: string; items: string[] }[] {
  // The pack's summary list (0.7.5 batch 3, slice O1): its own classes and spacing between a key and its value.
  const list = /<dl class="govuk-summary-list[^"]*"[^>]*>([\s\S]*?)<\/dl>/.exec(mainOf(html))?.[1] ?? "";
  return [...list.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => ({
    key: textOf(m[1] as string),
    value: textOf(m[2] as string),
    items: [...(m[2] as string).matchAll(/<li>([\s\S]*?)<\/li>/g)].map((li) => textOf(li[1] as string)),
  }));
}

/** The paragraphs of the main landmark, as text: the beneficial owners' line and each circle's warning are among them. */
const paragraphs = (html: string): string[] => [
  ...[...mainOf(html).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => textOf(m[1] as string)),
  // Each circle's warning is the pack's warning text (0.7.5 batch 3, slice O1): its words, without the hidden "Warning" before them.
  ...[...mainOf(html).matchAll(/<strong class="govuk-warning-text__text">([\s\S]*?)<\/strong>/g)].map((m) => textOf((m[1] as string).replace(/<span class="govuk-visually-hidden">[^<]*<\/span>/, ""))),
];
/** The first circle's warning as drawn, whole. */
const warningOf = (html: string): string => /<div class="govuk-warning-text"[\s\S]*?<\/strong>\s*<\/div>/.exec(html)?.[0] ?? "(no warning)";

/** Every fault in a page's structure, in words: the same function reads the real page and each planted one (OW17). */
function structureProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  if (!/<html\b[^>]*\slang="en-GB"/.test(page)) found.push('the page is not lang="en-GB"');
  if (!/<title>[^<]+<\/title>/.test(page)) found.push("the page has no title");
  const mains = [...page.matchAll(/<main\b([^>]*)>/g)];
  if (mains.length !== 1) found.push(`the page has ${mains.length} main landmarks, not one`);
  const mainId = attr((mains[0]?.[1] as string | undefined) ?? "", "id");
  const first = focusable(page)[0];
  if (!first || first.href !== `#${mainId}` || !/skip to main content/i.test(first.text)) found.push(`the first stop is not the skip link (it is ${JSON.stringify(first)})`);
  const h = headings(mainOf(page));
  if (h.filter((x) => x.level === 1).length !== 1) found.push(`the main landmark has ${h.filter((x) => x.level === 1).length} headings of the first level, not one`);
  if (h[0]?.level !== 1) found.push("the main landmark's first heading is not its heading of the first level");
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
    const rows = body ? [...(body[1] as string).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)] : [];
    if (rows.length === 0) found.push("a table has no row");
    for (const row of rows) {
      const firstCell = /<(th|td)\b([^>]*)>/.exec(row[1] as string);
      if (!firstCell || firstCell[1] !== "th" || attr(firstCell[2] as string, "scope") !== "row") found.push('a table row does not start with a th scope="row"');
    }
  }
  // Each form is a GET to the page itself, or the layout's sign-out; each field has a label.
  const forms = [...page.matchAll(/<form\b([^>]*)>/g)].map((f) => `${attr(f[1] as string, "method") ?? ""} ${attr(f[1] as string, "action") ?? ""}`);
  for (const f of forms) if (f !== "post /session/sign-out" && f !== `get ${PATH}`) found.push(`a form that is neither the sign-out nor a GET to the page: ${f}`);
  for (const input of mainOf(page).matchAll(/<input\b([^>]*)>/g)) {
    const attrs = input[1] as string;
    if (/\stype="hidden"/.test(attrs)) continue;
    const id = attr(attrs, "id");
    if (id === undefined || !new RegExp(`<label\\b[^>]*\\sfor="${id}"`).test(page)) found.push(`a field with no label: ${attrs}`);
  }
  return found;
}

/** Every thing in a page that needs a script, an inline rule or a tab stop out of order (OW17). */
function scriptsOffProblems(html: string): string[] {
  const page = strip(html);
  const found: string[] = [];
  for (const s of page.matchAll(/<script\b([^>]*)>/g)) {
    if (attr(s[1] as string, "type") !== "application/json") found.push(`a script element that is not a data block: <script${s[1] as string}>`);
  }
  if (/<[^>]*\son[a-z]+\s*=/i.test(page)) found.push("an event-handler attribute");
  if (/<[^>]*\sstyle\s*=/i.test(page)) found.push("an inline style attribute");
  if (/<style\b/i.test(page)) found.push("a style element");
  if (/<[^>]*javascript:/i.test(page)) found.push("a javascript: address");
  for (const t of page.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(t[1]) > 0) found.push(`a tab stop of ${t[1] as string}`);
  return found;
}

/** What a refusal must be: the unknown path's page, byte for byte but for the script nonce. */
const refusalProblems = (refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  refused.status === unknown.status && withoutNonce(refused.text) === withoutNonce(unknown.text) ? [] : ["the refusal is not the page of a path nothing serves"];

/** Every id of the world's graph: none is on a page but the entity's own, in its links' addresses and the threshold form (rule 7). */
const GRAPH_IDS = [...WORLD.nodes.map((n) => n.id), ...WORLD.links.map((l) => l.id)];
/** The ids a page shows outside the addresses of its links and its forms' hidden fields: none may be (OW1, OW11, OW21). */
function idProblems(html: string): string[] {
  const outside = strip(html).replace(/\shref="[^"]*"/g, "").replace(/<input type="hidden" name="node" value="[^"]*">/g, "");
  return GRAPH_IDS.filter((id) => new RegExp(`(^|[^\\w-])${id}([^\\w-]|$)`).test(outside)).map((id) => `the page shows the id ${id}`);
}

const CONDUIT_WORDS = ["right_required", "trace_ownership", "node_not_found", "investigation_not_found", "kyc_not_applicable", "Input should be"];
const conduitWordProblems = (html: string): string[] => CONDUIT_WORDS.filter((w) => strip(html).includes(w)).map((w) => `the page shows ${JSON.stringify(w)}`);

// ------------------------------------------------------------------------------------------------ what the page must draw

const NAMES: Record<string, string> = {
  "n-halcyon": "Halcyon Shipping",
  "n-trust": "Aegean Fiduciary Trust",
  "n-petrov": "A. Petrov",
  "n-reed": "Dana Reed",
  "n-vale": "Brook Vale",
  "n-meridian": "Meridian Holdings",
  "n-orion": "Orion Supplies",
  "n-lind": "Cora Lind",
  "n-account": "SYN-ORDERS-01",
};

/** The owners' table the page must draw for a world trace: each owner's row from the shared package's own words, in the route's order. */
function expectedRows(body: Json): string[][] {
  const edges = new Map(((body["edges"] as Json[]) ?? []).map((e) => [e["id"] as string, e]));
  const names = new Map(Object.entries(NAMES));
  return ownersOf(body).map((o) => {
    const owner = o as unknown as Parameters<typeof ownerNotes>[0];
    return [
      NAMES[o["node_id"] as string] as string,
      o["node_type"] as string,
      `${o["share_unknown"] ? "at least " : ""}${percent(o["cumulative_percent"] as number)}`,
      ownerNotes(owner).join(" · "),
    ];
  }).map((row, i) => {
    const paths = (ownersOf(body)[i] as Json)["paths"] as Json[];
    const chains = paths.map((p) => describeChain(p["link_ids"] as string[], edges as never, names) + (p["kind"] === "ownership" && p["share"] !== null ? ` = ${percent(p["share"] as number)}` : p["kind"] === "control" ? " — control" : " — share unknown"));
    return [...row, chains.join(" ")];
  });
}

/** Every fault in the owners' table as drawn against what the route sent (OW2 to OW6). */
function traceProblems(html: string, body: Json): string[] {
  const table = ownersTable(html);
  if (!table) return ["the page has no table of owners"];
  const found: string[] = [];
  if (JSON.stringify(table.columns) !== JSON.stringify(["Party", "Type", "Cumulative share", "Notes", "Chains"])) found.push(`the columns are ${JSON.stringify(table.columns)}`);
  const want = expectedRows(body);
  if (JSON.stringify(table.rows) !== JSON.stringify(want)) found.push(`the rows are ${JSON.stringify(table.rows)}, not ${JSON.stringify(want)}`);
  const chains = table.lists.flat();
  if (new Set(chains).size !== chains.length) found.push("a chain is drawn twice");
  return found;
}

const LINE_25 = "Beneficial owners at 25%: A. Petrov (40%); Dana Reed (25%); Brook Vale (20%, possibly more); Cora Lind (0%, controls)";
const LINE_40 = "Beneficial owners at 40%: A. Petrov (40%); Brook Vale (20%, possibly more); Cora Lind (0%, controls)";
const CYCLE = "A circle of cross-holdings: Meridian Holdings, Orion Supplies — traced once, not round and round.";

/** The line and the circles as drawn (OW2, OW5, OW7). */
function lineProblems(html: string, line: string, cycles: string[]): string[] {
  const p = paragraphs(html);
  const found: string[] = [];
  if (p.filter((x) => x.startsWith("Beneficial owners at") || x.startsWith("No natural person")).join("|") !== line) found.push(`the line is not ${JSON.stringify(line)}`);
  const drawn = p.filter((x) => x.startsWith("A circle of cross-holdings"));
  if (JSON.stringify(drawn) !== JSON.stringify(cycles)) found.push(`the circles are ${JSON.stringify(drawn)}, not ${JSON.stringify(cycles)}`);
  return found;
}

/** A page that could not be read draws nothing of a part (OW18). */
function failedProblems(html: string): string[] {
  const found: string[] = [];
  if (!/<p role="alert">/.test(mainOf(html))) found.push("the failure is not an alert");
  if (/<table\b|<dl\b/.test(mainOf(html))) found.push("a part is drawn");
  if (paragraphs(html).some((p) => p.startsWith("Beneficial owners") || p.startsWith("A circle"))) found.push("the trace's line is drawn");
  return found;
}

const AMERICAN = /\b(?:color|colors|organization|organizations|center|centers|authorize|authorized|behavior|license|licenses|analyze|favorite|catalog)\b/i;
const SOURCES = ["server/ownership.ts", "server/views/ownershipWords.ts", "views/ownership.njk"];
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|\{#[\s\S]*?#\}/gm, "");

// ------------------------------------------------------------------------------------------------ the bodies, for the census and the reader

/** Where each model sits in a world body, the view that reads it, and the body to read; `SITE_FOR` names a field read elsewhere. */
interface Site {
  body: () => Json;
  at: (b: Json) => Json;
  view: (b: Json) => unknown;
}
const TRACE_VIEW = (b: Json): unknown => traceView("n-halcyon", 25, b);
const KYC_VIEW = (b: Json): unknown => kycView("n-halcyon", "Organisation", b);
const FIND_VIEW = (b: Json): unknown => findView(CASE, b);
const SITES: Record<keyof typeof CENSUS, Site> = {
  OwnershipView: { body: traceBody, at: (b) => b, view: TRACE_VIEW },
  OwnershipTrace: { body: traceBody, at: (b) => b["trace"] as Json, view: TRACE_VIEW },
  // Brook Vale: an owner with a share partly unknown and two chains.
  OwnerTrace: { body: traceBody, at: (b) => ownersOf(b)[3] as Json, view: TRACE_VIEW },
  OwnershipPath: { body: traceBody, at: (b) => ((ownersOf(b)[3] as Json)["paths"] as Json[])[0] as Json, view: TRACE_VIEW },
  // The trust: a party named in the table and the chains.
  Node: { body: traceBody, at: (b) => (b["nodes"] as Json[]).find((n) => n["id"] === "n-trust") as Json, view: TRACE_VIEW },
  Edge: { body: traceBody, at: (b) => (b["edges"] as Json[]).find((e) => e["id"] === "l-vale-meridian") as Json, view: TRACE_VIEW },
  KycStatus: { body: kycBody, at: (b) => b, view: KYC_VIEW },
  KycDocument: { body: kycBody, at: (b) => (b["documents"] as Json[])[0] as Json, view: KYC_VIEW },
  RiskFactor: { body: kycBody, at: (b) => (b["factors"] as Json[])[0] as Json, view: KYC_VIEW },
  SuggestResponse: { body: suggestOf, at: (b) => b, view: FIND_VIEW },
};

/** A node's type is drawn by the find (a match's type, and its address), never by the trace, whose type column is the owner's `node_type`. */
const SITE_FOR: Partial<Record<string, Site>> = {
  "Node.type": { body: suggestOf, at: (b) => (b["nodes"] as Json[])[0] as Json, view: FIND_VIEW },
};
const siteOf = (model: keyof typeof CENSUS, field: string): Site => SITE_FOR[`${model}.${field}`] ?? SITES[model];

/** A value of another shape than `value`'s: a number for an object, a word for a `null` (whose field may hold an object), and an object
 * for anything else. */
const wrongShape = (value: unknown): unknown => (value === null ? "not-one" : typeof value === "object" && !Array.isArray(value) ? 42 : { wrong: true });

/** A different valid value for each field of each model: a drawn field must change the view with it, a checked one make it unreadable,
 * and a left-out one change nothing. */
const OTHER: Record<keyof typeof CENSUS, Record<string, unknown>> = {
  OwnershipView: { trace: undefined, nodes: undefined, edges: undefined },
  OwnershipTrace: { owners: [], cycles: [], target: "n-trust", threshold: 30 },
  OwnerTrace: {
    node_id: "n-orion",
    node_type: "Organisation",
    cumulative_percent: 21,
    share_unknown: false,
    controls: true,
    paths: [{ link_ids: ["l-vale-halcyon"], kind: "ownership", share: 20 }],
    beneficial_owner: true,
    possible_beneficial_owner: false,
  },
  OwnershipPath: { link_ids: ["l-vale-meridian", "l-meridian-halcyon"], kind: "control", share: 12 },
  Node: { type: "Person", properties: { name: "Aegean Trust Company" }, id: "n-other", provenance: { other: true }, handling: { other: true }, resolution: { other: true }, audit: { other: true }, datasets: ["ds-other"] },
  Edge: { type: "CONTROLS", source: "n-orion", target: "n-halcyon", properties: { percent: 15 }, id: "l-other", interval: { valid_from: "2026-01-01T00:00:00Z", valid_to: null }, occurrences: 3, weight: 0.5, basis: "direct", provenance: { other: true }, handling: { other: true }, audit: { other: true }, datasets: ["ds-other"] },
  KycStatus: { name: "Halcyon Shipping Ltd", status: "unverified", documents: [], risk_score: 41, risk_band: "high", factors: [], assessed_on: "2026-12-01", node_id: "n-trust" },
  KycDocument: { title: "Certificate of registration", document_kind: "register_entry", expires_on: "2098-02-01", state: "fraudulent", node_id: "n-doc-other" },
  RiskFactor: { weight: 31, words: "Registered in XB, a high-risk jurisdiction", factor: "country_other" },
  SuggestResponse: { nodes: [], more: true, source: "index", limited: true, limited_why: "no_index" },
};

/** Every fault in the census: a drawn field that changes nothing, a checked one that leaves the body readable, a left-out one that
 * changes the view (OW19). The whole-view fields of `OwnershipView` are each checked by `REQUIRED` alone (removing one is unreadable). */
function censusProblems(census: typeof CENSUS): string[] {
  const found: string[] = [];
  for (const [model, lists] of Object.entries(census) as [keyof typeof CENSUS, (typeof CENSUS)[keyof typeof CENSUS]][]) {
    const fields = [...lists.drawn, ...lists.checked, ...lists.left] as string[];
    if (JSON.stringify(Object.keys(OTHER[model]).sort()) !== JSON.stringify([...fields].sort())) found.push(`the census of ${model} is not the fields the test can change`);
    for (const field of fields) {
      if (model === "OwnershipView") continue;
      const site = siteOf(model, field);
      const baseline = JSON.stringify(site.view(site.body()));
      if (baseline === undefined) found.push(`${model}'s world body is not readable`);
      const body = site.body();
      site.at(body)[field] = (OTHER[model] as Record<string, unknown>)[field];
      const view = site.view(body);
      if ((lists.checked as readonly string[]).includes(field)) {
        if (view !== undefined) found.push(`${model}.${field} is checked but a body with it changed is still drawn`);
        continue;
      }
      if (view === undefined) {
        found.push(`${model}.${field} changed is a body the page cannot draw`);
        continue;
      }
      const moved = JSON.stringify(view) !== baseline;
      if ((lists.drawn as readonly string[]).includes(field) && !moved) found.push(`${model}.${field} is drawn but changes nothing`);
      if ((lists.left as readonly string[]).includes(field) && moved) found.push(`${model}.${field} is left out but changes the page`);
    }
  }
  return found;
}

/** Every field `REQUIRED` names, removed and then given another shape: each must make its body one the page cannot draw (OW15). */
function readerProblems(): string[] {
  const found: string[] = [];
  for (const [model, fields] of Object.entries(REQUIRED) as [keyof typeof CENSUS, string[]][]) {
    const site = SITES[model];
    for (const field of fields) {
      const gone = site.body();
      if (!(field in site.at(gone))) found.push(`${model}.${field} is not in the world body`);
      delete site.at(gone)[field];
      if (site.view(gone) !== undefined) found.push(`${model}.${field} removed is still drawn`);
      const wrong = site.body();
      site.at(wrong)[field] = wrongShape(site.at(wrong)[field]);
      if (site.view(wrong) !== undefined) found.push(`${model}.${field} of another shape is still drawn`);
    }
  }
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("who owns or controls an entity, and its due diligence, on the GOV.UK tree (scenario OW)", () => {
  it("OW1: a find is one suggestion of the React place's body; each match a link by name and type; none and more said; too short asks nothing", async () => {
    const e = await world();
    const res = await getAs(e, findOf("Aegean"));
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([RIGHTS, SUGGEST, ...CASE_FRAME_READS]);
    expect(JSON.parse(e.conduit.calls[1]?.body ?? "")).toEqual({ query: "Aegean", ...WORLD.suggest_body });
    expect(suggestBody("Aegean")).toEqual({ query: "Aegean", ...WORLD.suggest_body });
    // The hidden "Aegean Hidden Freight" is not sent, so not offered: one match, the trust, a link to its page by name and type.
    expect(focusable(mainOf(res.text)).filter((s) => s.href?.includes("node=")).map((s) => [s.text, s.href])).toEqual([["Aegean Fiduciary Trust", entityOf("n-trust", "Organisation")]]);
    expect(mainText(res.text)).toContain("Aegean Fiduciary Trust , Organisation");
    expect(mainText(res.text)).not.toContain("Hidden");
    expect(idProblems(res.text)).toEqual([]);
    expect(mainText(res.text)).not.toContain(OWNERSHIP_WORDS.more);
    const none = await getAs(e, findOf("Nothing Like It"));
    expect(mainText(none.text)).toContain("Nothing by that name in this case.");
    expect(/<ul>\s*<li><a href="\/cases\/ownership/.test(mainOf(none.text))).toBe(false);
    // More than the route sent: said, never shown as the whole list.
    const more = await world({ answers_over: { suggest: { status: 200, body: { ...suggestOf(), more: true } } } });
    expect(mainText((await getAs(more, findOf("Aegean"))).text)).toContain(OWNERSHIP_WORDS.more);
    // A party with nothing to call it by is named by its type, never by the shared `nodeName`'s fallback, which ends in its id (rule 7);
    // a name that looks like markup is drawn as text.
    const unnamed = suggestOf();
    ((unnamed["nodes"] as Json[])[0] as Json)["properties"] = {};
    const blank = await getAs(await world({ answers_over: { suggest: { status: 200, body: unnamed } } }), findOf("Aegean"));
    expect(mainText(blank.text)).toContain("An unnamed Organisation , Organisation");
    expect(idProblems(blank.text)).toEqual([]);
    expect(blank.text).not.toMatch(/Organisation [\w-]{6}</);
    const marked = suggestOf();
    ((marked["nodes"] as Json[])[0] as Json)["properties"] = { name: "<b>Bold</b> & Co" };
    const escaped = await getAs(await world({ answers_over: { suggest: { status: 200, body: marked } } }), findOf("Aegean"));
    expect(escaped.text).toContain("&lt;b&gt;Bold&lt;/b&gt; &amp; Co");
    expect(mainOf(escaped.text)).not.toContain("<b>Bold</b>");
    // The route's own 422 (a query the index cannot ask): said in the page's words, the query kept, never the Conduit's.
    const refused = await getAs(await world({ answers_over: { suggest: { status: 422, body: { detail: "not an entity type: Organisation" } } } }), findOf("Aegean"));
    expect(refused.status).toBe(422);
    expect(mainOf(refused.text)).toContain(`<a href="#q">${OWNERSHIP_WORDS.queryRefused}</a>`);
    expect(refused.text).not.toContain("not an entity type");
    // Too short (and only spaces around one character): the form again with the error summary, the words kept, and no suggestion asked.
    for (const q of ["A", " A ", "", "   "]) {
      e.conduit.calls.splice(0);
      const short = await getAs(e, findOf(q));
      expect(short.status, q).toBe(422);
      expect(calls(e.conduit), q).toEqual([RIGHTS, CASE_READ]);
      expect(mainOf(short.text)).toContain('<a href="#q">Type at least 2 characters of a name</a>');
      expect(short.text).toContain(`value="${q}"`);
    }
  });

  it("OW2: an organisation owned through a trust: the line, the owner's share read from the route, the chain owner first with its product", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    expect(res.status).toBe(200);
    expect(headings(mainOf(res.text)).map((h) => h.text)).toEqual(["Halcyon Shipping", "Due diligence: Halcyon Shipping", "Who stands behind Halcyon Shipping"]);
    expect(lineProblems(res.text, LINE_25, [CYCLE])).toEqual([]);
    expect(traceProblems(res.text, traceBody())).toEqual([]);
    const petrov = ownersTable(res.text)?.rows[0];
    expect(petrov?.slice(0, 4)).toEqual(["A. Petrov", "Person", "40%", "Beneficial owner"]);
    expect(ownersTable(res.text)?.lists[0]).toEqual(["A. Petrov → Aegean Fiduciary Trust (100%) → Halcyon Shipping (40%) = 40%"]);
    // The share is the route's `cumulative_percent`, never the page's product of the chain: a body that says 39 is drawn as 39%.
    const said = traceBody();
    (ownersOf(said)[0] as Json)["cumulative_percent"] = 39;
    const other = await world({ answers_over: { trace: { status: 200, body: said } } });
    const drawn = await getAs(other, entityOf("n-halcyon", "Organisation"));
    expect(ownersTable(drawn.text)?.rows[0]?.[2]).toBe("39%");
    expect(traceProblems(drawn.text, said)).toEqual([]);
    // A party with nothing to call it by, in the trace and in the due diligence (whose route names it by its id): its type, never an id.
    const blank = traceBody();
    ((blank["nodes"] as Json[]).find((n) => n["id"] === "n-trust") as Json)["properties"] = {};
    const kyc = kycBody();
    kyc["name"] = "n-halcyon";
    const unnamed = await getAs(await world({ answers_over: { trace: { status: 200, body: blank }, kyc: { status: 200, body: kyc } } }), entityOf("n-halcyon", "Organisation"));
    expect(ownersTable(unnamed.text)?.rows[1]?.[0]).toBe("An unnamed Organisation");
    expect(ownersTable(unnamed.text)?.lists[0]).toEqual(["A. Petrov → An unnamed Organisation (100%) → Halcyon Shipping (40%) = 40%"]);
    expect(headings(mainOf(unnamed.text))[1]?.text).toBe("Due diligence: An unnamed Organisation");
    expect(idProblems(unnamed.text)).toEqual([]);
  });

  it("OW3: a link with no stated percentage: at least, the possible beneficial owner's notes, share not stated, share unknown, possibly more", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    const vale = ownersTable(res.text)?.rows[3];
    expect(vale?.slice(0, 4)).toEqual(["Brook Vale", "Person", "at least 20%", "Possible beneficial owner — share partly unknown"]);
    expect(ownersTable(res.text)?.lists[3]).toEqual(["Brook Vale → Halcyon Shipping (20%) = 20%", "Brook Vale → Meridian Holdings (share not stated) → Halcyon Shipping (10%) — share unknown"]);
    expect(paragraphs(res.text)).toContain(LINE_25);
    expect(LINE_25).toContain("Brook Vale (20%, possibly more)");
  });

  it("OW4: a control link: Controls in the notes, controls in the chain and the line, a beneficial owner whatever the share, never a share", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    const lind = ownersTable(res.text)?.rows[6];
    expect(lind?.slice(0, 4)).toEqual(["Cora Lind", "Person", "0%", "Beneficial owner · Controls"]);
    expect(ownersTable(res.text)?.lists[6]).toEqual(["Cora Lind → Halcyon Shipping (controls) — control"]);
    expect(LINE_25).toContain("Cora Lind (0%, controls)");
    expect(traceProblems(res.text, traceBody())).toEqual([]);
  });

  it("OW5: a circle of cross-holdings is said once, in the place's words, and each chain through it is drawn once", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    expect(lineProblems(res.text, LINE_25, [CYCLE])).toEqual([]);
    expect(ownersTable(res.text)?.lists[5]).toEqual(["Orion Supplies → Meridian Holdings (50%) → Halcyon Shipping (10%) = 5%"]);
    expect(mainOf(res.text)).toMatch(/<strong class="govuk-warning-text__text">\s*<span class="govuk-visually-hidden">Warning<\/span>\s*A circle of cross-holdings/);
  });

  it("OW6: a party the reader may not see is not in the structure: no row, no gap, no count; a chain naming what was not sent is not drawn", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    // The route leaves the sealed holder out (the scenario test shows a reader cleared for it is sent it): every row is one the route sent.
    expect(ownersTable(res.text)?.rows.map((r) => r[0])).toEqual(ownersOf(traceBody()).map((o) => NAMES[o["node_id"] as string]));
    for (const word of ["Sealed", "Holder", "hidden", "withheld", "not shown", "more owners"]) expect(mainText(res.text), word).not.toContain(word);
    // A body whose owner, chain link, link end or circle member was not sent: could not be read, never a placeholder row.
    const plants: [string, (b: Json) => void][] = [
      ["an owner not among the nodes", (b) => ownersOf(b).push({ ...(ownersOf(b)[0] as Json), node_id: "n-sealed" })],
      ["a chain naming a link not among the edges", (b) => (((ownersOf(b)[0] as Json)["paths"] as Json[])[0] as Json)["link_ids"] = ["l-sealed-halcyon"]],
      ["a link whose end was not sent", (b) => ((b["edges"] as Json[])[0] as Json)["source"] = "n-sealed"],
      ["a circle naming a party not sent", (b) => ((b["trace"] as Json)["cycles"] as string[][]).push(["n-sealed", "n-meridian"])],
      ["the entity itself not among the nodes", (b) => (b["nodes"] = (b["nodes"] as Json[]).filter((n) => n["id"] !== "n-halcyon"))],
    ];
    for (const [label, plant] of plants) {
      const body = traceBody();
      plant(body);
      expect(traceView("n-halcyon", 25, body), label).toBeUndefined();
    }
    const gap = traceBody();
    (plants[0] as [string, (b: Json) => void])[1](gap);
    const failed = await getAs(await world({ answers_over: { trace: { status: 200, body: gap } } }), entityOf("n-halcyon", "Organisation"));
    expect(failed.status).toBe(502);
    expect(failedProblems(failed.text)).toEqual([]);
  });

  it("OW7: the threshold 40 is one trace at 40, said in the line, kept in the field, and a party below it is no longer named", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation", "40"));
    expect(calls(e.conduit)).toEqual([KYC("n-halcyon"), TRACE("n-halcyon", 40), ...CASE_FRAME_READS]);
    expect(lineProblems(res.text, LINE_40, [CYCLE])).toEqual([]);
    expect(LINE_40).not.toContain("Dana Reed");
    // The pack's text field (0.7.5 batch 3, slice O1): the value kept, the decimal keyboard asked for.
    const field = /<input\b[^>]*\bid="threshold"[^>]*>/.exec(res.text)?.[0] ?? "";
    expect(field).toContain('value="40"');
    expect(field).toContain('inputmode="decimal"');
    expect(traceProblems(res.text, traceBody("n-halcyon|40"))).toEqual([]);
    // With no threshold given, 25 is asked, as the route's default and the React place's.
    e.conduit.calls.splice(0);
    await getAs(e, entityOf("n-halcyon", "Organisation"));
    expect(calls(e.conduit)).toEqual([KYC("n-halcyon"), TRACE("n-halcyon", 25), ...CASE_FRAME_READS]);
  });

  it("OW8: a threshold of 0, 150 or not a number is the React place's sentence in an error summary, the value kept, and nothing is asked", async () => {
    const e = await world();
    for (const raw of ["0", "150", "abc", "", "-5", "100.5"]) {
      e.conduit.calls.splice(0);
      const res = await getAs(e, entityOf("n-halcyon", "Organisation", raw));
      expect(res.status, raw).toBe(422);
      expect(calls(e.conduit), raw).toEqual([]);
      expect(mainOf(res.text), raw).toContain('<a href="#threshold">The threshold is a percentage above 0 and at most 100.</a>');
      expect(res.text, raw).toContain(`value="${raw}"`);
      expect(conduitWordProblems(res.text), raw).toEqual([]);
      expect(structureProblems(res.text), raw).toEqual([]);
    }
    // At the bounds: 100 and a fraction above 0 are asked.
    e.conduit.calls.splice(0);
    await getAs(e, entityOf("n-account", "Account", "100"));
    await getAs(e, entityOf("n-account", "Account", "0.5"));
    expect(calls(e.conduit)).toEqual([TRACE("n-account", 100), TRACE("n-account", 0.5)]);
  });

  it("OW9: a structure too large is the route's own words in the React client's sentence, a 409, with no table, no line and no part", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-sprawl", "Organisation"));
    expect(res.status).toBe(409);
    const said = "This structure is not traced: more than 500 parties own or control this entity; the structure is not traced in part.";
    expect(paragraphs(res.text)).toContain(said);
    expect(tablesOf(res.text)).toEqual([]);
    expect(paragraphs(res.text).some((p) => p.startsWith("Beneficial owners") || p.startsWith("No natural person"))).toBe(false);
    // The organisation's assessment is refused the same (it traces the owners), so the trace is not asked again.
    expect(calls(e.conduit)).toEqual([KYC("n-sprawl")]);
    // An account's trace refused for its size: the trace's own 409.
    const acct = await world({ answers_over: { trace: WORLD.refusals.trace["too_complex"] as Canned } });
    const shown = await getAs(acct, entityOf("n-account", "Account"));
    expect(shown.status).toBe(409);
    expect(paragraphs(shown.text)).toContain(said);
    expect(tablesOf(shown.text)).toEqual([]);
  });

  it("OW10: a person has its due diligence alone: one KYC read, no trace asked and no threshold form", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-petrov", "Person"));
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([KYC("n-petrov"), ...CASE_FRAME_READS]);
    expect(headings(mainOf(res.text)).map((h) => h.text)).toEqual(["A. Petrov", "Due diligence: A. Petrov"]);
    expect(res.text).not.toContain('id="threshold"');
    expect(ownersTable(res.text)).toBeUndefined();
    expect(summaryOf(res.text).map((r) => [r.key, r.value])).toEqual([
      ["Status", "Unverified"],
      ["Risk", "Low risk (25)"],
      ["Assessed on", expect.stringMatching(/^\d{1,2} [A-Z][a-z]+ \d{4}$/) as unknown as string],
      ["Risk factors", "No valid verifying document (passport expired) (+25)"],
    ]);
  });

  it("OW11: an organisation's due diligence above its trace: status, band and score, factors with weights, documents by title, kind, expiry, state", async () => {
    const e = await world();
    const res = await getAs(e, entityOf("n-halcyon", "Organisation"));
    const summary = summaryOf(res.text);
    expect(summary.map((r) => r.key)).toEqual(["Status", "Risk", "Assessed on", "Risk factors"]);
    expect(summary[0]?.value).toBe("Verified");
    expect(summary[1]?.value).toBe("Medium risk (40)");
    expect(summary[3]?.items).toEqual(["Registered in XA, a high-risk jurisdiction (+30)", "Ship management, a medium-risk industry (+10)"]);
    const docs = documentsTable(res.text);
    expect(docs?.columns).toEqual(["Document", "Kind", "Expires", "State"]);
    expect(docs?.rows).toEqual([
      ["Certificate of incorporation", "certificate of incorporation", "31 January 2099", "valid"],
      ["Supplier licence", "trade licence", "30 June 2020", "expired"],
    ]);
    expect(idProblems(res.text)).toEqual([]);
    // The due diligence comes before the trace.
    expect(mainOf(res.text).indexOf("Due diligence:")).toBeLessThan(mainOf(res.text).indexOf("Who stands behind"));
    // No document the reader can see: the React place's words, and no table.
    const trust = await getAs(e, entityOf("n-trust", "Organisation"));
    expect(paragraphs(trust.text)).toContain("Verifying documents: none you can see");
    expect(documentsTable(trust.text)).toBeUndefined();
    expect(summaryOf(trust.text)[0]?.value).toBe("Unverified");
  });

  it("OW12: offered to whom: the case's page links here only for trace_ownership; without it the place names the right", async () => {
    // The case's page, read from GR1a's fixture: the link for a reader who holds the right, none for one who does not.
    const caseWorld = async (rights: string[], over: { rights_answer?: Canned; rights_no_answer?: boolean } = {}): Promise<{ text: string; cases: CasesConduit }> => {
      const token = bearer();
      const cases = await casesConduit(byRole({
        readers: [{ token, unit: WORLD.unit, rights, levels: { [CASE]: "viewer" } }],
        cases: [{ id: CASE, name: "Harbour watch", created_at: "2026-08-01T09:00:00Z", created_by: "acct-analyst", owning_unit: WORLD.unit, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
        ...over,
      }));
      servers.push(cases);
      const app = createApp({ store: new MemorySessionStore({ clock: testClock() }), identityProvider: providerFor(token), sessionSecret: generateSecret(48), pages: PAGES, tree: "govuk", forward: { conduitUrl: cases.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 } });
      const cookie = cookieFrom(await request(app).get("/session/sign-in"));
      const res = await request(app).get(`/cases?case=${CASE}`).set("Cookie", cookie);
      return { text: res.text, cases };
    };
    // Slice C1: the link is one of the case's pages, drawn from the list; to a reader without the right it says which right it needs
    // (REQ-044), with no link; rights that cannot be read say so, with no link.
    const held = await caseWorld(["investigate", "trace_ownership"]);
    const link = focusable(mainOf(held.text)).find((s) => s.href === formOf());
    expect(link?.text).toBe(OWNERSHIP_WORDS.caseLink);
    const without = await caseWorld(["investigate"]);
    expect(focusable(mainOf(without.text)).some((s) => s.href === formOf())).toBe(false);
    expect(mainText(without.text)).toContain(CASE_PARTS_WORDS.needsRight("trace_ownership"));
    expect(mainText(without.text)).not.toContain(CASE_PARTS_WORDS.rightsUnread);
    for (const over of [{ rights_no_answer: true }, { rights_answer: { status: 500, body: { detail: "boom" } } }]) {
      const unread = await caseWorld(["investigate", "trace_ownership"], over);
      expect(focusable(mainOf(unread.text)).some((s) => s.href === formOf()), JSON.stringify(over)).toBe(false);
      expect(mainText(unread.text), JSON.stringify(over)).toContain(CASE_PARTS_WORDS.rightsUnread);
    }
    // The place itself, for a reader without the right (a Data Engineer, and a reader of no role): since 0.7.5 (REQ-044, slice O1) the
    // form and a find name the right after the rights alone (a 403), and an entity's page names it from the routes' 403 right_required.
    // It is true of the person whatever the case, so it says nothing of the case (ownership-ux.test.ts OX2 holds the words).
    const named = RIGHT_NEEDED_WORDS.happened("trace_ownership", OWNERSHIP_WORDS.rightDoing);
    for (const reader of ["engineer", "no-right"]) {
      const e = await world({ reader });
      for (const path of [formOf(), findOf("Aegean")]) {
        e.conduit.calls.splice(0);
        const res = await getAs(e, path);
        expect(res.status, `${reader} ${path}`).toBe(403);
        expect(mainText(res.text), `${reader} ${path}`).toContain(named);
        expect(calls(e.conduit), `${reader} ${path}`).toEqual([RIGHTS]);
      }
      for (const [node, type, first] of [["n-halcyon", "Organisation", KYC("n-halcyon")], ["n-account", "Account", TRACE("n-account")], ["n-petrov", "Person", KYC("n-petrov")]] as const) {
        e.conduit.calls.splice(0);
        const res = await getAs(e, entityOf(node, type));
        expect(res.status, `${reader} ${node}`).toBe(403);
        expect(mainText(res.text), `${reader} ${node}`).toContain(named);
        // The refusal names a right the routes asked for; the way back is then read for (`wayBack.ts`): the person's rights, once more.
        expect(calls(e.conduit), `${reader} ${node}`).toEqual([first, RIGHTS]);
        expect(conduitWordProblems(res.text)).toEqual([]);
      }
    }
  });

  it("OW13: an entity not seen or not there, no level, another unit, no such case: the 404 page; an address the page has no use for asks nothing", async () => {
    const e = await world();
    const unknown = await getAs(e, NOWHERE);
    // The sealed holder (above the analyst's clearance) and an entity that does not exist: the route's one 404, after one call.
    for (const [node, type, first] of [["n-sealed", "Person", KYC("n-sealed")], ["n-no-such-node", "Organisation", KYC("n-no-such-node")], ["n-no-such-node", "Account", TRACE("n-no-such-node")]] as const) {
      e.conduit.calls.splice(0);
      const res = await getAs(e, entityOf(node, type));
      expect(refusalProblems(res, unknown), node).toEqual([]);
      expect(calls(e.conduit), node).toEqual([first]);
    }
    for (const reader of ["unshared", "elsewhere"]) {
      const other = await world({ reader });
      const nowhere = await getAs(other, NOWHERE);
      for (const path of [formOf(), findOf("Aegean"), entityOf("n-halcyon", "Organisation"), entityOf("n-account", "Account")]) {
        expect(refusalProblems(await getAs(other, path), nowhere), `${reader} ${path}`).toEqual([]);
      }
    }
    for (const path of [formOf("c-no-such-case"), findOf("Aegean", "c-no-such-case"), entityOf("n-halcyon", "Organisation", undefined, "c-no-such-case")]) {
      expect(refusalProblems(await getAs(e, path), unknown), path).toEqual([]);
    }
    // Addresses that are no page's: nothing is asked.
    e.conduit.calls.splice(0);
    const bad = [
      PATH,
      `${PATH}?case=`,
      `${PATH}?case=.`,
      `${PATH}?case=..`,
      `${PATH}?case=%2E%2E`,
      `${PATH}?case=a%2Fb`,
      `${PATH}?case=${CASE}&case=${CASE}`,
      `${formOf()}&node=n-halcyon`,
      `${formOf()}&node=n-halcyon&type=Document`,
      `${formOf()}&node=n-halcyon&type=organisation`,
      `${formOf()}&node=&type=Organisation`,
      `${formOf()}&node=..&type=Organisation`,
      `${formOf()}&node=n%2Fx&type=Organisation`,
      `${formOf()}&node=n-halcyon&type=Organisation&q=Aegean`,
      `${formOf()}&threshold=40`,
      `${formOf()}&q=Aegean&q=Petrov`,
      `${formOf()}&node=n-halcyon&type=Organisation&threshold=25&threshold=40`,
      `${formOf()}&view=x`,
      `${formOf()}&case[x]=1`,
    ];
    for (const path of bad) expect(refusalProblems(await getAs(e, path), unknown), path).toEqual([]);
    expect(calls(e.conduit)).toEqual([]);
  });

  it("OW14: one render asks each read once and no other; as the person, nothing of the browser's; nothing unsigned; no write", async () => {
    const e = await world();
    const reads: [string, string[]][] = [
      [entityOf("n-halcyon", "Organisation"), [KYC("n-halcyon"), TRACE("n-halcyon")]],
      [entityOf("n-account", "Account"), [TRACE("n-account")]],
      [entityOf("n-petrov", "Person"), [KYC("n-petrov")]],
      [findOf("Aegean"), [RIGHTS, SUGGEST]],
      [formOf(), [RIGHTS, CASE_READ]],
    ];
    for (const [path, want] of reads) {
      e.conduit.calls.splice(0);
      await getAs(e, path).set("Origin", "http://example.invalid").set("Referer", "http://example.invalid/x");
      expect(calls(e.conduit), path).toEqual([...want, ...CASE_FRAME_READS]);
      for (const call of e.conduit.calls) {
        expect(call.headers["authorization"]).toBe(`Bearer ${e.token}`);
        for (const header of ["cookie", "origin", "referer", "x-csrf-token", "x-forwarded-for"]) expect(call.headers[header], header).toBeUndefined();
      }
    }
    // The form's page draws the find form and nothing of the case's read.
    const form = await getAs(e, formOf());
    expect(mainText(form.text)).not.toContain("Harbour watch");
    e.conduit.calls.splice(0);
    const unsigned = await request(e.app).get(entityOf("n-halcyon", "Organisation"));
    expect(unsigned.status).toBe(302);
    expect(unsigned.headers["location"]).toBe("/session/sign-in");
    const unknown = await getAs(e, NOWHERE);
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const res = await request(e.app)[method](entityOf("n-halcyon", "Organisation")).set("Cookie", e.cookie).set("X-CSRF-Token", e.csrf).type("form").send({ _csrf: e.csrf });
      expect(res.status, method).toBe(unknown.status);
    }
    expect(calls(e.conduit)).toEqual([]);
  });

  it("OW15: a body missing any field, of a wrong shape, a closed value out of its model's, another entity's or threshold's: could not be read", async () => {
    expect(readerProblems()).toEqual([]);
    const plants: [string, () => unknown][] = [
      ["a path kind out of the model's", () => { const b = traceBody(); (((ownersOf(b)[0] as Json)["paths"] as Json[])[0] as Json)["kind"] = "nominee"; return TRACE_VIEW(b); }],
      ["another entity's trace", () => traceView("n-trust", 25, traceBody())],
      ["a trace at another threshold", () => traceView("n-halcyon", 40, traceBody())],
      ["a party named twice", () => { const b = traceBody(); (b["nodes"] as Json[]).push((b["nodes"] as Json[])[0] as Json); return TRACE_VIEW(b); }],
      ["a band out of the model's", () => { const b = kycBody(); b["risk_band"] = "severe"; return KYC_VIEW(b); }],
      ["a document state out of the model's", () => { const b = kycBody(); ((b["documents"] as Json[])[0] as Json)["state"] = "lapsed"; return KYC_VIEW(b); }],
      ["another entity's status", () => kycView("n-trust", "Organisation", kycBody())],
      ["a day that is not one", () => { const b = kycBody(); b["assessed_on"] = "yesterday"; return KYC_VIEW(b); }],
      ["a match of a type the find did not ask for", () => { const b = suggestOf(); ((b["nodes"] as Json[])[0] as Json)["type"] = "Document"; return FIND_VIEW(b); }],
      ["a suggestion's source out of the model's", () => { const b = suggestOf(); b["source"] = "cache"; return FIND_VIEW(b); }],
    ];
    for (const [label, view] of plants) expect(view(), label).toBeUndefined();
    // Through the server: a 502, with nothing of a part.
    const broken = traceBody();
    delete (ownersOf(broken)[0] as Json)["share_unknown"];
    for (const over of [{ trace: { status: 200, body: broken } }, { kyc: { status: 200, body: { ...kycBody(), documents: "none" } } }] as Partial<Record<Route, Canned>>[]) {
      const res = await getAs(await world({ answers_over: over }), entityOf("n-halcyon", "Organisation"));
      expect(res.status, JSON.stringify(Object.keys(over))).toBe(502);
      expect(failedProblems(res.text)).toEqual([]);
    }
    const res = await getAs(await world({ answers_over: { suggest: { status: 200, body: { ...suggestOf(), more: "yes" } } } }), findOf("Aegean"));
    expect(res.status).toBe(502);
  });

  it("OW16: the moved words are the package's: the page's chains and notes are describeChain's and ownerNotes', (the React place that also imported them went in 0.7.5 slice D3)", async () => {
    const shared = read(CORE, "packages", "glass-shared", "src", "ownership", "words.ts");
    expect(shared).toMatch(/^export function describeChain\(/m);
    expect(shared).toMatch(/^export function ownerNotes\(/m);
    // The page draws exactly what the package's functions write for the route's answer (`expectedRows` calls them).
    const e = await world();
    const res = await getAs(e, entityOf("n-account", "Account"));
    expect(traceProblems(res.text, traceBody("n-account|25"))).toEqual([]);
    expect(ownerNotes({ node_id: "x", node_type: "Person", cumulative_percent: 1, possible_beneficial_owner: true, share_unknown: true })).toEqual(["Possible beneficial owner — share partly unknown"]);
  });

  it("OW17: each page is whole in structure and needs no script; its stops come in the page's order", async () => {
    const e = await world();
    const back = `/cases/graph?case=${CASE}`; // "Back to the case" opens the case's graph (the R54 fixes' review, N3)
    const pages = [formOf(), findOf("Aegean"), findOf("A"), entityOf("n-halcyon", "Organisation"), entityOf("n-petrov", "Person"), entityOf("n-account", "Account"), entityOf("n-halcyon", "Organisation", "0"), entityOf("n-sprawl", "Organisation")];
    for (const path of pages) {
      const res = await getAs(e, path);
      expect(structureProblems(res.text), path).toEqual([]);
      expect(scriptsOffProblems(res.text), path).toEqual([]);
      expect(res.text, path).toMatch(/<script type="application\/json" id="page-data"[^>]*>\{"page":"ownership"\}<\/script>/);
    }
    expect(stopsOf((await getAs(e, formOf())).text)).toEqual(["#main", "/", ...GLASS_PLACE_HREFS, "/account", "button: Sign out", "input: #q", "button: Find", back, "/", ...FOOTER_HREFS]);
    expect(stopsOf((await getAs(e, findOf("Aegean"))).text)).toEqual(["#main", "/", ...GLASS_PLACE_HREFS, "/account", "button: Sign out", "input: #q", "button: Find", entityOf("n-trust", "Organisation"), back, "/", ...FOOTER_HREFS]);
    expect(stopsOf((await getAs(e, entityOf("n-halcyon", "Organisation"))).text)).toEqual(["#main", "/", ...GLASS_PLACE_HREFS, "/account", "button: Sign out", "input: #threshold", "button: Trace again", formOf(), back, "/", ...FOOTER_HREFS]);
    expect(stopsOf((await getAs(e, entityOf("n-petrov", "Person"))).text)).toEqual(["#main", "/", ...GLASS_PLACE_HREFS, "/account", "button: Sign out", formOf(), back, "/", ...FOOTER_HREFS]);
    expect(stopsOf((await getAs(e, findOf("A"))).text)).toEqual(["#main", "/", "/account", "button: Sign out", "#q", "input: #q", "button: Find", back, "/", ...FOOTER_HREFS]);
  });

  it("OW18: a failed read draws nothing of a part (502); an ended session says to sign in again (401)", async () => {
    const failures: [WorldOptions, string][] = [
      [{ answers_over: { kyc: { status: 500, body: { detail: "boom" } } } }, entityOf("n-halcyon", "Organisation")],
      [{ answers_over: { trace: { status: 503, body: { detail: "down" } } } }, entityOf("n-halcyon", "Organisation")],
      [{ answers_over: { trace: { status: 429, body: { detail: "slow down" } } } }, entityOf("n-account", "Account")],
      [{ answers_over: { trace: { status: 422, body: { detail: [] } } } }, entityOf("n-account", "Account")],
      [{ answers_over: { trace: { status: 409, body: { error: "conflict" } } } }, entityOf("n-account", "Account")],
      [{ answers_over: { kyc: { status: 422, body: { error: "kyc_not_applicable", detail: "KYC is not about a Account" } } } }, entityOf("n-petrov", "Person")],
      [{ answers_over: { trace: { status: 200, body: "not json" } } }, entityOf("n-account", "Account")],
      [{ no_answer: ["trace"] }, entityOf("n-account", "Account")],
      [{ no_answer: ["kyc"] }, entityOf("n-petrov", "Person")],
      [{ answers_over: { suggest: { status: 500, body: { detail: "boom" } } } }, findOf("Aegean")],
      [{ no_answer: ["rights"] }, formOf()],
      [{ answers_over: { rights: { status: 200, body: { rights: "all" } } } }, findOf("Aegean")],
      [{ answers_over: { case: { status: 500, body: { detail: "boom" } } } }, formOf()],
      [{ answers_over: { case: { status: 200, body: { id: "c-other" } } } }, formOf()],
      [{ conduitUrl: await closedAddress() }, entityOf("n-halcyon", "Organisation")],
    ];
    for (const [options, path] of failures) {
      const res = await getAs(await world(options), path);
      expect(res.status, `${JSON.stringify(options)} ${path}`).toBe(502);
      expect(mainText(res.text)).toContain(OWNERSHIP_WORDS.unreadable);
      expect(failedProblems(res.text), JSON.stringify(options)).toEqual([]);
      expect(mainText(res.text)).not.toContain("Halcyon Shipping");
    }
    const ended = unescape(refusalWords(401, undefined, ""));
    const endings: [WorldOptions, string][] = [
      [{ unknownBearer: true }, entityOf("n-halcyon", "Organisation")],
      [{ unknownBearer: true }, findOf("Aegean")],
      [{ answers_over: { trace: { status: 401, body: { detail: "Not authenticated" } } } }, entityOf("n-account", "Account")],
      [{ answers_over: { case: { status: 401, body: { detail: "Not authenticated" } } } }, formOf()],
    ];
    for (const [options, path] of endings) {
      const res = await getAs(await world(options), path);
      expect(res.status, path).toBe(401);
      expect(mainText(res.text)).toContain(ended);
      expect(failedProblems(res.text).filter((p) => p !== "the failure is not an alert")).toEqual([]);
    }
    expect(UNKNOWN_BEARER).toContain("token");
  });

  it("OW19: every field of the routes' models is drawn, checked or left out, and each behaves as its list says", () => {
    expect(censusProblems(CENSUS)).toEqual([]);
  });

  it("OW20: the GOV.UK tree serves the page; the lists name it; its words are its own and British", async () => {
    const page = PAGES.find((p) => p.path === PATH);
    expect(page?.id).toBe("ownership");
    expect(page?.trees).toEqual(["govuk"]);
    expect(page?.methods).toEqual(["GET"]);
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/ownership$/m);
    for (const name of SOURCES) {
      const text = withoutComments(read(PAGES_DIR, name));
      expect([...text.matchAll(new RegExp(AMERICAN.source, "gi"))].map((m) => m[0]), name).toEqual([]);
    }
    // The page's module chooses nothing of what is drawn, and never asks the canvas's write (GG2f's).
    const module = withoutComments(read(PAGES_DIR, "server", "ownership.ts"));
    expect(module).not.toMatch(/\.(?:sort|slice|splice|reverse)\(/);
    expect(module).not.toContain("canvas");
    expect(ROLE_RIGHTS["data_engineer"]).not.toContain("trace_ownership");
  });

  describe("OW21: each check is red against the real page with one thing changed", () => {
    it("OW21: the find's checks fail for a match drawn with its id, a hidden party offered", async () => {
      const e = await world();
      const real = (await getAs(e, findOf("Aegean"))).text;
      expect(idProblems(real)).toEqual([]);
      expect(idProblems(real.replace("Aegean Fiduciary Trust</a>", "Aegean Fiduciary Trust (n-trust)</a>"))).not.toEqual([]);
      expect(idProblems(real.replace("</main>", '<p data-node="n-trust"></p></main>'))).not.toEqual([]);
    });

    it("OW21: the trace's checks fail for a share worked out, share_unknown dropped, control as a share, a circle twice, a placeholder row, the threshold kept", async () => {
      const e = await world();
      const real = (await getAs(e, entityOf("n-halcyon", "Organisation"))).text;
      const body = traceBody();
      expect(traceProblems(real, body)).toEqual([]);
      expect(lineProblems(real, LINE_25, [CYCLE])).toEqual([]);
      const plants: [string, string][] = [
        ["a share worked out by the page", real.replace(/(<td\b[^>]*>)40%<\/td>/, "$140.00%</td>")],
        ["share_unknown dropped", real.replace("at least 20%", "20%")],
        ["the possible owner's notes dropped", real.replace(/(<td\b[^>]*>)Possible beneficial owner — share partly unknown<\/td>/, "$1</td>")],
        ["control said as a share", real.replace("Cora Lind → Halcyon Shipping (controls) — control", "Cora Lind → Halcyon Shipping (0%) = 0%")],
        ["a chain drawn twice", real.replace("<li>Orion Supplies", "<li>Orion Supplies → Meridian Holdings (50%) → Halcyon Shipping (10%) = 5%</li><li>Orion Supplies")],
        // In the owners' table, the page's last: the documents' table comes before it.
        ["a placeholder row for a missing party", real.replace(/<\/tbody>(?![\s\S]*<\/tbody>)/, '<tr><th scope="row">?</th><td>Person</td><td>5%</td><td></td><td><ul></ul></td></tr></tbody>')],
      ];
      for (const [label, html] of plants) {
        expect(html, label).not.toBe(real);
        expect(traceProblems(html, body), label).not.toEqual([]);
      }
      const lines: [string, string][] = [
        ["the threshold kept at 25", real.replace(LINE_25, LINE_25.replace("25%", "40%"))],
        ["a circle drawn twice", real.replace(warningOf(real), `${warningOf(real)}<p>${CYCLE}</p>`)],
        ["a circle left out", real.replace(warningOf(real), "")],
      ];
      for (const [label, html] of lines) {
        expect(html, label).not.toBe(real);
        expect(lineProblems(html, LINE_25, [CYCLE]), label).not.toEqual([]);
      }
    });

    it("OW21: the refusal, the failure, the structure and scripts-off checks fail for their faults", async () => {
      const e = await world();
      // The unknown path's page is drawn for the same session (its sign-out form carries the session's token).
      const engineer = await world({ reader: "unshared" });
      const unknown = await getAs(engineer, NOWHERE);
      const refused = await getAs(engineer, entityOf("n-halcyon", "Organisation"));
      expect(refusalProblems(refused, unknown)).toEqual([]);
      expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
      expect(refusalProblems({ status: 404, text: refused.text.replace("If you typed the web address, check it is correct.", "You cannot trace ownership.") }, unknown)).not.toEqual([]);
      const failed = (await getAs(await world({ no_answer: ["trace"] }), entityOf("n-account", "Account"))).text;
      expect(failedProblems(failed)).toEqual([]);
      expect(failedProblems(failed.replace("</main>", `<table><caption>x</caption></table></main>`))).not.toEqual([]);
      const real = (await getAs(e, entityOf("n-halcyon", "Organisation"))).text;
      expect(structureProblems(real)).toEqual([]);
      expect(real).toContain("<h2>Who stands behind Halcyon Shipping</h2>");
      expect(structureProblems(real.replace("<h2>Who stands behind Halcyon Shipping</h2>", "<h4>Who stands behind Halcyon Shipping</h4>"))).not.toEqual([]);
      expect(structureProblems(real.replace('<label class="govuk-label" for="threshold">', '<label class="govuk-label">'))).not.toEqual([]);
      expect(structureProblems(real.replace(/<th scope="row"[^>]*>A\. Petrov<\/th>/, "<td>A. Petrov</td>"))).not.toEqual([]);
      expect(scriptsOffProblems(real)).toEqual([]);
      expect(scriptsOffProblems(real.replace("</main>", "<script>1</script></main>"))).not.toEqual([]);
      // The page's own first button (the frame's Search, before the main landmark since FE1, is the frame's).
      expect(scriptsOffProblems(real.replace(/(<main\b[\s\S]*?)<button type="submit"/, '$1<button tabindex="3" type="submit"'))).not.toEqual([]);
      expect(idProblems(real)).toEqual([]);
      expect(idProblems(real.replace(/(<td\b[^>]*>)valid<\/td>/, "$1valid (n-doc-valid)</td>"))).not.toEqual([]);
    });

    it("OW21: the reader and the census fail for a field read as absent, and for a field in the wrong list", () => {
      const census = structuredClone(CENSUS) as unknown as Record<string, { drawn: string[]; checked: string[]; left: string[] }>;
      // A drawn field claimed as left out, a left-out field claimed as drawn, a checked field claimed as drawn.
      const swap = (model: string, from: "drawn" | "checked" | "left", to: "drawn" | "checked" | "left", field: string): typeof CENSUS => {
        const c = structuredClone(census);
        const m = c[model] as { drawn: string[]; checked: string[]; left: string[] };
        m[from] = m[from].filter((f) => f !== field);
        m[to] = [...m[to], field];
        return c as unknown as typeof CENSUS;
      };
      expect(censusProblems(swap("OwnerTrace", "drawn", "left", "share_unknown"))).not.toEqual([]);
      expect(censusProblems(swap("RiskFactor", "left", "drawn", "factor"))).not.toEqual([]);
      expect(censusProblems(swap("OwnershipTrace", "checked", "drawn", "target"))).not.toEqual([]);
      expect(censusProblems(swap("KycDocument", "left", "drawn", "node_id"))).not.toEqual([]);
    });

    it("OW21: the summary list's reader reads the pack's component as it renders, with an id and without one, and nothing else", () => {
      // Landing A2's cause 8: R125's Sources leaves (ae257cc34) gave the component an attributes slot, so without an id it renders
      // `<dl class="govuk-summary-list"` and then white space before its `>`; the reader, written to the older shape, read OW10's and
      // OW11's whole panel as no rows. The component itself is rendered here, as the page renders it, never a copy of its markup.
      const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(packTemplateFolders("govuk")), { autoescape: true });
      const list = (p: unknown): string => `<main>${env.renderString(`{% from "ui/summaryList.njk" import summaryList %}{{ summaryList(p) }}`, { p })}</main>`;
      const rows = [{ key: "Status", value: "Unverified" }, { key: "Risk factors", html: "<ul><li>One (+25)</li></ul>" }];
      const read = [{ key: "Status", value: "Unverified", items: [] }, { key: "Risk factors", value: "One (+25)", items: ["One (+25)"] }];
      expect(summaryOf(list({ rows }))).toEqual(read);
      expect(summaryOf(list({ rows, id: "kyc" }))).toEqual(read);
      // And it reads nothing from what is not the summary list: another list of terms, or none at all.
      expect(summaryOf(`<main><dl class="app-other"><dt>Status</dt><dd>Unverified</dd></dl></main>`)).toEqual([]);
      expect(summaryOf(`<main><p>No due diligence.</p></main>`)).toEqual([]);
    });

    it("OW21: the fixture refuses what the real routes refuse, in their order, for each refusal the scenario test holds to them", async () => {
      // Each named refusal, asked of the fixture as the scenario test asks the real route: the fixture's answer is the world's.
      const tokens: Record<string, string> = Object.fromEntries(Object.keys(WORLD.readers).map((key) => [`t-${key}`, key]));
      const conduit = await ownershipConduit({ world: ownershipWorld(), tokens });
      servers.push(conduit);
      const ask = async (key: string, method: string, path: string, body?: unknown): Promise<Canned> => {
        const res = await fetch(`${conduit.url}${path}`, { method, headers: { Authorization: `Bearer t-${key}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: res.status, body: (await res.json()) as unknown };
      };
      const base = (c: string | null): string => R(c ?? CASE);
      const TRACES: Record<string, [string, string | null, string, number]> = {
        no_right: ["no-right", null, "n-halcyon", 25],
        no_right_no_case: ["no-right", "c-no-such-case", "n-halcyon", 25],
        engineer: ["engineer", null, "n-halcyon", 25],
        unshared: ["unshared", null, "n-halcyon", 25],
        elsewhere: ["elsewhere", null, "n-halcyon", 25],
        no_case: ["analyst", "c-no-such-case", "n-halcyon", 25],
        hidden: ["analyst", null, "n-sealed", 25],
        missing: ["analyst", null, "n-no-such-node", 25],
        too_complex: ["analyst", null, "n-sprawl", 25],
        threshold_zero: ["analyst", null, "n-halcyon", 0],
        no_right_threshold_zero: ["no-right", null, "n-halcyon", 0],
        threshold_over: ["analyst", null, "n-halcyon", 150],
      };
      expect(Object.keys(TRACES).sort()).toEqual(Object.keys(WORLD.refusals.trace).sort());
      for (const [name, [key, c, node, threshold]] of Object.entries(TRACES)) {
        expect(await ask(key, "GET", `${base(c)}/ownership/${node}?threshold=${threshold}`), `trace ${name}`).toEqual(WORLD.refusals.trace[name]);
      }
      const KYCS: Record<string, [string, string | null, string]> = {
        no_right: ["no-right", null, "n-halcyon"],
        no_right_no_case: ["no-right", "c-no-such-case", "n-halcyon"],
        engineer: ["engineer", null, "n-halcyon"],
        unshared: ["unshared", null, "n-halcyon"],
        elsewhere: ["elsewhere", null, "n-halcyon"],
        no_case: ["analyst", "c-no-such-case", "n-halcyon"],
        hidden: ["analyst", null, "n-sealed"],
        missing: ["analyst", null, "n-no-such-node"],
        not_applicable: ["analyst", null, "n-account"],
        too_complex: ["analyst", null, "n-sprawl"],
      };
      expect(Object.keys(KYCS).sort()).toEqual(Object.keys(WORLD.refusals.kyc).sort());
      for (const [name, [key, c, node]] of Object.entries(KYCS)) {
        expect(await ask(key, "GET", `${base(c)}/kyc/${node}`), `kyc ${name}`).toEqual(WORLD.refusals.kyc[name]);
      }
      const SUGGESTS: Record<string, [string, string | null, string]> = {
        no_right: ["no-right", null, "Aegean"],
        no_right_no_case: ["no-right", "c-no-such-case", "Aegean"],
        unshared: ["unshared", null, "Aegean"],
        elsewhere: ["elsewhere", null, "Aegean"],
        no_case: ["analyst", "c-no-such-case", "Aegean"],
        too_short: ["analyst", null, "A"],
      };
      expect(Object.keys(SUGGESTS).sort()).toEqual(Object.keys(WORLD.refusals.suggest).sort());
      for (const [name, [key, c, query]] of Object.entries(SUGGESTS)) {
        expect(await ask(key, "POST", `${base(c)}/suggest`, { query, ...WORLD.suggest_body }), `suggest ${name}`).toEqual(WORLD.refusals.suggest[name]);
      }
      for (const [name, [key, c]] of Object.entries({ unshared: ["unshared", null], elsewhere: ["elsewhere", null], no_case: ["analyst", "c-no-such-case"] } as Record<string, [string, string | null]>)) {
        expect(await ask(key, "GET", base(c)), `case ${name}`).toEqual(WORLD.refusals.case[name]);
      }
      // Each answer the world holds is what the fixture sends the analyst; the canvas's write is not modelled.
      for (const key of Object.keys(WORLD.answers.traces)) {
        const [node, threshold] = key.split("|") as [string, string];
        expect(await ask("analyst", "GET", `${base(null)}/ownership/${node}?threshold=${threshold}`), key).toEqual({ status: 200, body: WORLD.answers.traces[key] });
        expect(traceKey(node, Number(threshold))).toBe(key);
      }
      expect((await ask("analyst", "POST", `${base(null)}/ownership/n-halcyon/canvas`)).status).toBe(500);
      expect((await ask("analyst", "POST", `${base(null)}/ownership/n-halcyon`)).status).toBe(405);
      const none = await fetch(`${conduit.url}${base(null)}/ownership/n-halcyon`);
      expect(none.status).toBe(401);
    });
  });
});
