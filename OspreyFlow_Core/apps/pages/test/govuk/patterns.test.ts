/**
 * The query builder as a GOV.UK page, scripts off (slice GG4i1; ADR-030, ADR-121, ADR-032/036/040; ADR-152 decisions 1, 4, 5, 6, 7 and
 * 12; FUNCTIONS row `query-builder`; scenario PQ of `spec/08_ACCEPTANCE_SCENARIOS.md`, written first). `tests/glass_trees/
 * test_govuk_patterns_scenario.py` holds the scenario and this file in step (each case's id is a row of it), and holds the fixture
 * Conduit's answers and refusals to the real routes run in process over the same world (`patternsWorld.json`).
 *
 * The React-first proof is the query builder panel (`apps/workspace/src/patterns/QueryBuilderPanel.tsx`): what the page checks before
 * it asks is the panel's own pattern logic, `patterns/store.ts`, moved to the shared package and called here to know what the page must
 * send. The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that refuses what the real
 * routes refuse (`patternsConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a step that writes, a pattern the page cannot read passed on                                             -> PQ1
 *  - a removed part's links kept                                                                              -> PQ2
 *  - a find's words changed, an id in visible text, a cut list shown as complete, a bad find sent             -> PQ3
 *  - the second-root check skipped, or the route's 500 shown                                                  -> PQ4
 *  - the run sent before the count, a row cut or reordered                                                    -> PQ5
 *  - a run past the limit sent, a job shown as an empty result                                                -> PQ6
 *  - a floor said as exact                                                                                    -> PQ7
 *  - one reader's answer shown to another                                                                     -> PQ8
 *  - a property offered that the ontology refuses, a fourth condition sent, a refusal's detail printed        -> PQ9
 *  - the ids re-read from a second run, the count of what was not added left out or named                     -> PQ10
 *  - the cap's 409 shown raw, part of the set added                                                           -> PQ11
 *  - the add or the save offered from the level alone, a Viewer's 403 shown raw                               -> PQ12
 *  - a load that loses a pinned part's name, a version said wrongly, another's pattern listed                 -> PQ13
 *  - another's pattern said apart from a missing case                                                         -> PQ14
 *  - an id, a compiled query or an adapter word in the page                                                   -> PQ15
 *  - a step posted outside the anti-forgery check                                                             -> PQ16
 *  - a stop out of order, a script, a skipped heading, a field with no label, an id offered with no case      -> PQ17
 *  - the moved logic changed                                                                                  -> PQ18
 *  - a failed call drawn as a result, an ended session not said                                               -> PQ19
 *  - a field neither drawn, checked nor left out, a body missing one read as empty                            -> PQ20
 *  - the page in the Default tree, left out of the lists, the row routed                                      -> PQ21
 * Every planted fault is the real page with one thing changed, run through the same function that finds nothing in the real one (PQ22,
 * rule 15); B19's whole journey is PQ23.
 */
import { FRAME_READS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import {
  QUERY_BUILDER_ACTIONS,
  addCondition,
  addEdge,
  addVariableNode,
  conditionableProperties,
  createEmptyPattern,
  pinNode,
  removeElement,
  toPatternQuery,
  unpinnedSecondaryRoots,
} from "@ospreyflow/glass-shared";
import type { PatternBuilderState } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type * as Stub from "../../server/types/glassShared.js";
import { CENSUS, NOT_OFFERED_PATTERN_ACTIONS, OFFERED_PATTERN_ACTIONS } from "../../server/views/patternsWords.js";
import { refusalWords } from "../../server/views/studioWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { UNKNOWN_BEARER, addKey, canonical, normalised, patternsConduit, patternsWorld } from "./patternsConduit.js";
import type { Canned, Json, PatternsConduit, Route, WirePattern, World } from "./patternsConduit.js";
import { checkPage } from "../kit/pageRules.js";
import { closedAddress } from "./pageChecks.js";

type OntologySchema = Parameters<typeof conditionableProperties>[0];

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration the page added to the package's
// own, both ways where the shapes are the page's own and the package's parameter to the stub's where the page passes the route's body,
// so a shape the package changes fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const PATTERNS_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<Real.PatternBuilderState, Stub.PatternBuilderState>,
  Conforms<Stub.PatternBuilderState, Real.PatternBuilderState>,
  Conforms<Real.PatternNodeState, Stub.PatternNodeState>,
  Conforms<Stub.PatternNodeState, Real.PatternNodeState>,
  Conforms<typeof Real.addVariableNode, typeof Stub.addVariableNode>,
  Conforms<typeof Real.pinNode, typeof Stub.pinNode>,
  Conforms<typeof Real.addEdge, typeof Stub.addEdge>,
  Conforms<typeof Real.removeElement, typeof Stub.removeElement>,
  Conforms<typeof Real.addCondition, typeof Stub.addCondition>,
  Conforms<typeof Real.removeCondition, typeof Stub.removeCondition>,
  Conforms<typeof Real.unpinnedSecondaryRoots, typeof Stub.unpinnedSecondaryRoots>,
  Conforms<typeof Real.createEmptyPattern, typeof Stub.createEmptyPattern>,
  Conforms<Parameters<typeof Real.conditionableProperties>[0], Parameters<typeof Stub.conditionableProperties>[0]>,
  Conforms<ReturnType<typeof Real.conditionableProperties>[number], Stub.ConditionableProperty>,
  Conforms<ReturnType<typeof Real.toPatternQuery>, Stub.WirePatternQuery>,
  Conforms<Stub.WirePatternQuery, Parameters<typeof Real.fromPatternQuery>[0]>,
  Conforms<typeof Real.MAX_CONDITIONS, typeof Stub.MAX_CONDITIONS>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CORE = join(PAGES_DIR, "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/patterns";
const NOWHERE = "/nothing-is-served-here";
const WORLD: World = patternsWorld();
const CASE = WORLD.case_id;
const builderOf = (caseId: string = CASE): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const loadOf = (patternId: string, caseId: string = CASE): string => `${builderOf(caseId)}&pattern=${encodeURIComponent(patternId)}`;
const R = (caseId: string = CASE): string => `/v1/investigations/${caseId}`;
const FRAME = ["GET /v1/me/rights", `GET ${R()}`, "GET /v1/investigations", "GET /v1/ontology", `GET ${R()}/patterns`];
const PREVIEW = `POST ${R()}/patterns/preview`;
const RUN = `POST ${R()}/patterns/run`;
const SEARCH = `POST ${R()}/search`;
const SAVE = `POST ${R()}/patterns/save`;
const ADD = `POST ${R()}/working-set/add-by-ids`;
const LOAD = (id: string): string => `GET ${R()}/patterns/${id}`;
const ONTOLOGY = WORLD.answers.ontology["analyst"] as unknown as OntologySchema;
const ALL_IDS = [...WORLD.nodes.map((n) => n.id), "n-order-00001", "pat-common", "pat-bonded", "sp-common-1"];

// ------------------------------------------------------------------------------------------------ the world

const servers: { stop(): Promise<void> }[] = [];
afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.stop();
});

interface Env {
  app: Express;
  conduit: PatternsConduit;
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
  gone?: string[];
  capReached?: boolean;
  change?: (w: World) => void;
}

async function signedIn(app: Express): Promise<{ cookie: string; csrf: string }> {
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  return { cookie, csrf: csrfFromPage(home.text) };
}

function appFor(tokens: string[], conduitUrl: string, tree: "govuk" = "govuk"): Express {
  let next = 0;
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: {
      async signIn() {
        const token = tokens[Math.min(next, tokens.length - 1)] as string;
        next += 1;
        return { subject: `sub-${next}`, displayName: "Alex Example", accessToken: token, refreshToken: `refresh-${token}`, idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000 };
      },
    },
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree,
    forward: { conduitUrl, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
}

async function world(options: WorldOptions = {}): Promise<Env> {
  const token = bearer();
  const w = patternsWorld();
  options.change?.(w);
  const conduit = await patternsConduit({
    world: w,
    tokens: options.unknownBearer === true ? {} : { [token]: options.reader ?? "analyst" },
    ...(options.answers_over ? { answers_over: options.answers_over } : {}),
    ...(options.no_answer ? { no_answer: options.no_answer } : {}),
    ...(options.gone ? { gone: options.gone } : {}),
    ...(options.capReached ? { capReached: true } : {}),
  });
  servers.push(conduit);
  const app = appFor([token], options.conduitUrl ?? conduit.url, options.tree ?? "govuk");
  const { cookie, csrf } = await signedIn(app);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf };
}

const getAs = (e: Env, path: string) => request(e.app).get(path).set("Cookie", e.cookie);
function postAs(e: Env, pairs: [string, string][], options: { token?: boolean; path?: string } = {}) {
  const all: [string, string][] = options.token === false ? pairs : [["_csrf", e.csrf], ...pairs];
  return request(e.app).post(options.path ?? builderOf()).set("Cookie", e.cookie).type("form").send(new URLSearchParams(all).toString());
}
const calls = (c: PatternsConduit): string[] => c.calls.map((call) => `${call.method} ${call.path}`);
const bodiesOf = (c: PatternsConduit, what: string): unknown[] => c.calls.filter((call) => `${call.method} ${call.path}` === what).map((call) => JSON.parse(call.body) as unknown);

// ------------------------------------------------------------------------------------------------ patterns as the page carries them

const pinnedA = (s: PatternBuilderState): PatternBuilderState => pinNode(s, "Endpoint", "n-desk-a", "Northgate depot desk");
const pinnedB = (s: PatternBuilderState): PatternBuilderState => pinNode(s, "Endpoint", "n-desk-b", "Harbour supplies desk");
function b19(): PatternBuilderState {
  let s = pinnedB(pinnedA(createEmptyPattern()));
  s = addVariableNode(s, "Endpoint");
  s = addEdge(s, "COMMUNICATED_WITH", "a", "c");
  return addEdge(s, "COMMUNICATED_WITH", "b", "c");
}
const openOrders = (): PatternBuilderState => addCondition(addVariableNode(createEmptyPattern(), "Order"), "a", "status", "open");
const orders = (): PatternBuilderState => addVariableNode(createEmptyPattern(), "Order");
const json = (s: PatternBuilderState): string => JSON.stringify(s);
const step = (name: string, s: PatternBuilderState, more: [string, string][] = []): [string, string][] => [["step", name], ["pattern", json(s)], ...more];

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => textOf(mainOf(html));

/** Each form of the main landmark: its hidden fields and its button's words. */
function formsOf(html: string): { fields: [string, string][]; button: string; action: string }[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((m) => ({
    action: unescape(attr(m[1] as string, "action") ?? ""),
    fields: [...(m[2] as string).matchAll(/<input\b([^>]*)>/g)]
      .filter((i) => /\stype="hidden"/.test(i[1] as string))
      .map((i) => [attr(i[1] as string, "name") ?? "", unescape(attr(i[1] as string, "value") ?? "")] as [string, string]),
    button: textOf(/<button\b[^>]*>([\s\S]*?)<\/button>/.exec(m[2] as string)?.[1] ?? ""),
  }));
}
const formNamed = (html: string, button: string) => formsOf(html).find((f) => f.button === button);
/** The pattern the page carries in its forms (every form carries the same one). */
function stateOf(html: string): PatternBuilderState | undefined {
  const value = formsOf(html).flatMap((f) => f.fields).find(([name]) => name === "pattern")?.[1];
  return value === undefined ? undefined : (JSON.parse(value) as PatternBuilderState);
}
/** The summary rows of the pattern: each key and its value, as text. */
function rowsOf(html: string, list = "pattern-parts"): string[] {
  const dl = new RegExp(`<dl class="govuk-summary-list" id="${list}">([\\s\\S]*?)</dl>`).exec(mainOf(html))?.[1] ?? "";
  return [...dl.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => `${textOf(m[1] as string)}: ${textOf(m[2] as string)}`);
}
interface Table {
  caption: string;
  columns: string[];
  rows: string[][];
}
function tablesOf(html: string): Table[] {
  return [...mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)].map((t) => {
    const inner = t[1] as string;
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(inner)?.[1] ?? "";
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/.exec(inner)?.[1] ?? "";
    return {
      caption: textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(inner)?.[1] ?? ""),
      columns: [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((c) => textOf(c[1] as string)),
      rows: [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...(r[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => textOf(c[1] as string))),
    };
  });
}
const resultTable = (html: string): Table | undefined => tablesOf(html).find((t) => t.columns.join("|") === "Name|Type|Marking");
const errorsOf = (html: string): string[] => [...(/<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
const bannerOf = (html: string): string => textOf(/<div class="govuk-notification-banner"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "");
const countOf = (html: string): string => textOf(/<p id="pattern-count"[^>]*>([\s\S]*?)<\/p>/.exec(mainOf(html))?.[1] ?? "");
const headings = (html: string): { level: number; text: string }[] => [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string) }));

// ------------------------------------------------------------------------------------------------ the checks the planted faults go through

/** No id of an item, no saved pattern's id, no compiled query and no adapter word in what a reader sees (rule 7). */
function idProblems(html: string): string[] {
  const visible = textOf(strip(html).replace(/<head\b[\s\S]*?<\/head>/, ""));
  const found = ALL_IDS.filter((id) => visible.includes(id)).map((id) => `the id ${id} is in the page's text`);
  for (const word of ["Gremlin", "ArcadeDB", "MatchBuilder", "match()", "g.V(", "node_id", "entity_type", "pattern_condition_refused", "limit_exceeded"]) {
    if (strip(html).includes(word) && !/name="pattern" value="/.test(word)) {
      const outsideHidden = strip(html).replace(/<input type="hidden"[^>]*>/g, "");
      if (outsideHidden.includes(word)) found.push(`the page says ${word}`);
    }
  }
  for (const m of mainOf(html).matchAll(/\sdata-[\w-]+="([^"]*)"/g)) if (ALL_IDS.some((id) => (m[1] as string).includes(id))) found.push("an id is in a data attribute");
  return found;
}

/** The run's table against the route's answer: every item sent, in the route's order, the pinned ones marked, nothing more. */
function resultProblems(html: string, nodes: { id: string; type: string; properties: Json; handling: { classification: string } }[], pinned: string[]): string[] {
  const table = resultTable(html);
  if (table === undefined) return ["no table of what the run found"];
  const found: string[] = [];
  if (table.rows.length !== nodes.length) found.push(`the table has ${table.rows.length} rows, the route sent ${nodes.length}`);
  nodes.forEach((node, i) => {
    const row = table.rows[i] ?? [];
    const name = String(node.properties["name"] ?? `${node.properties["family_name"]}, ${node.properties["given_names"]}`);
    const want = [pinned.includes(node.id) ? `${name} pinned` : name, node.type, node.handling.classification];
    if (row.join("|") !== want.join("|")) found.push(`row ${i + 1} is ${row.join("|")}, not ${want.join("|")}`);
  });
  return found;
}

/** Every fault in a page's structure, in words (PQ17). */
function structureProblems(html: string): string[] {
  const found: string[] = [];
  const hs = headings(mainOf(html));
  if (hs.filter((h) => h.level === 1).length !== 1) found.push("not one heading of the first level");
  hs.forEach((h, i) => {
    if (i > 0 && h.level > (hs[i - 1] as { level: number }).level + 1) found.push(`the heading ${h.text} skips a level`);
  });
  const body = strip(html);
  if (!/<body\b[^>]*>\s*<a [^>]*href="#main"/.test(body)) found.push("the skip link is not first");
  for (const t of mainOf(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    if (!/<caption\b/.test(t[1] as string)) found.push("a table has no caption");
    if (!/<th scope="col"/.test(t[1] as string)) found.push("a table has no header cells");
  }
  for (const f of mainOf(html).matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const a = f[2] as string;
    if (/\stype="hidden"/.test(a)) continue;
    const id = attr(a, "id");
    if (id === undefined || !new RegExp(`<label[^>]* for="${id}"`).test(mainOf(html))) found.push(`the field ${attr(a, "name") ?? "?"} has no label`);
  }
  return found;
}

/** Nothing the page does needs a script: no script but the data block, no handler, no inline style, no tab order of its own. */
function scriptsOffProblems(html: string): string[] {
  const found: string[] = [];
  const body = strip(html);
  for (const s of body.matchAll(/<script\b([^>]*)>/g)) if (!/type="application\/json"/.test(s[1] as string)) found.push("a script");
  if (/\son[a-z]+="/.test(body)) found.push("an inline handler");
  if (/\sstyle="/.test(mainOf(html))) found.push("an inline style");
  if (/\stabindex="/.test(mainOf(html))) found.push("a tab order of its own");
  for (const f of mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    if (attr(f[1] as string, "method") !== "post" && attr(f[1] as string, "method") !== "get") found.push("a form with no method");
    if (attr(f[1] as string, "method") === "post" && !/name="_csrf"/.test(f[2] as string)) found.push("a post form without the anti-forgery token");
  }
  return found;
}

/** The refusal is the page of a path nothing serves: its status and its words, but for the nonce and the session's token. */
function refusalProblems(refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (refused.status !== 404) found.push(`the refusal is a ${refused.status}`);
  if (withoutNonce(refused.text) !== withoutNonce(unknown.text)) found.push("the refusal is not the page of a path nothing serves");
  return found;
}

// ------------------------------------------------------------------------------------------------ the cases

describe("the builder and its steps", () => {
  it("B2E2: the builder keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const e = await world();
    const res = await getAs(e, builderOf());
    await checkPage({ html: res.text, url: builderOf() });
  });

  it("PQ1: the builder reads the rights, the case, the reader's cases, the ontology and their patterns, and draws an empty pattern", async () => {
    const e = await world();
    const res = await getAs(e, builderOf());
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(headings(mainOf(res.text))[0]).toEqual({ level: 1, text: "Query builder: Northgate deliveries" });
    expect(mainText(res.text)).toContain("The pattern has no parts yet.");
    // Batch 2 (0.7.5, REQ-006): fewer than seven types are radios, not a select.
    const types = [...mainOf(res.text).matchAll(/<input class="govuk-radios__input" id="part-type[^"]*" name="type" type="radio" value="([^"]*)"/g)].map((m) => m[1]);
    expect(types).toEqual(["Endpoint", "Person", "Order"]);
    expect(tablesOf(res.text).find((t) => t.caption === "Your saved patterns")?.rows).toEqual([["Common contacts", "1", "20 November 2026", "Load Common contacts"]]);
    expect(stateOf(res.text)).toEqual(createEmptyPattern());
  });

  it("PQ1: a step answers 200 with the next state and writes nothing; a pattern or a step the page cannot read is the 404 page", async () => {
    const e = await world();
    const res = await postAs(e, step("add-part", createEmptyPattern(), [["type", "Person"]]));
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(stateOf(res.text)).toEqual(addVariableNode(createEmptyPattern(), "Person"));
    expect(rowsOf(res.text)).toEqual(["a: a Person"]);
    const unknown = await getAs(e, NOWHERE);
    for (const pairs of [
      [["step", "add-part"], ["pattern", "{not json"], ["type", "Person"]],
      [["step", "add-part"], ["pattern", JSON.stringify({ nodes: [{ var: "a", entityType: "Supplier", pinnedNodeId: null, pinnedLabel: null, where: {} }], edges: [] })], ["type", "Person"]],
      [["step", "add-part"], ["pattern", JSON.stringify({ nodes: [], edges: [], extra: 1 })], ["type", "Person"]],
      [["step", "add-part"], ["pattern", json(createEmptyPattern())], ["type", "Supplier"]],
      [["step", "launch"], ["pattern", json(createEmptyPattern())]],
      [["step", "add-part"], ["pattern", json(createEmptyPattern())], ["pattern", json(createEmptyPattern())], ["type", "Person"]],
      [["step", "link"], ["pattern", json(addVariableNode(createEmptyPattern(), "Person"))], ["from", "a"], ["edge", "PLACED"], ["to", "z"]],
    ] as [string, string][][]) {
      e.conduit.calls.splice(0);
      const refused = await postAs(e, pairs);
      expect(refusalProblems(refused, unknown), JSON.stringify(pairs)).toEqual([]);
      expect(calls(e.conduit).filter((c) => c.startsWith("POST"))).toEqual([]);
    }
  });
});

describe("drawing a pattern", () => {
  it("PQ2: a part added, a link drawn and a part removed, each with its summary rows; a removed part takes its links with it", async () => {
    const e = await world();
    let s = addVariableNode(addVariableNode(createEmptyPattern(), "Person"), "Order");
    const linked = await postAs(e, step("link", s, [["from", "a"], ["edge", "PLACED"], ["to", "b"]]));
    expect(linked.status).toBe(200);
    s = addEdge(s, "PLACED", "a", "b");
    expect(stateOf(linked.text)).toEqual(s);
    expect(rowsOf(linked.text)).toEqual(["a: a Person", "b: an Order"]);
    expect(rowsOf(linked.text, "pattern-links")).toEqual(["a to b: a is linked to b by Placed"]);
    const removed = await postAs(e, step("remove", s, [["part", "a"]]));
    expect(stateOf(removed.text)).toEqual(removeElement(s, "a"));
    expect(stateOf(removed.text)?.edges).toEqual([]);
    expect(rowsOf(removed.text)).toEqual(["b: an Order"]);
    expect(rowsOf(removed.text, "pattern-links")).toEqual([]);
    expect(calls(e.conduit).filter((c) => c.startsWith("POST"))).toEqual([]);
  });

  it("PQ3: a find sends the words alone and lists what it found to pin, its id in the form alone; a pin names the part", async () => {
    const e = await world();
    const found = await postAs(e, step("find", createEmptyPattern(), [["q", "desk"]]));
    expect(found.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, SEARCH, ...FRAME_READS]);
    expect(bodiesOf(e.conduit, SEARCH)).toEqual([{ query: "desk" }]);
    const pins = formsOf(found.text).filter((f) => f.button.startsWith("Pin in the pattern"));
    expect(pins.map((f) => f.button)).toEqual(["Pin in the pattern Northgate depot desk", "Pin in the pattern Harbour supplies desk"]);
    expect(pins[0]?.fields.filter(([n]) => n !== "_csrf" && n !== "pattern")).toEqual([["step", "pin"], ["node", "n-desk-a"], ["type", "Endpoint"], ["label", "Northgate depot desk"]]);
    expect(tablesOf(found.text).find((t) => t.caption === "Found by “desk”")?.rows.map((r) => r.slice(0, 2))).toEqual([["Northgate depot desk", "Endpoint"], ["Harbour supplies desk", "Endpoint"]]);
    expect(idProblems(found.text)).toEqual([]);
    e.conduit.calls.splice(0);
    const pinned = await postAs(e, pins[0]?.fields.filter(([n]) => n !== "_csrf") ?? []);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(stateOf(pinned.text)).toEqual(pinnedA(createEmptyPattern()));
    expect(rowsOf(pinned.text)).toEqual(["a: the Endpoint “Northgate depot desk”, pinned"]);
    expect(idProblems(pinned.text)).toEqual([]);
  });

  it("PQ3: an item the reader may not see is not found; more than listed says so; no words or too many are refused on the page", async () => {
    const analyst = await postAs(await world(), step("find", createEmptyPattern(), [["q", "Bonded"]]));
    expect(mainText(analyst.text)).toContain("Nothing found by those words in this case.");
    const cleared = await postAs(await world({ reader: "cleared" }), step("find", createEmptyPattern(), [["q", "Bonded"]]));
    expect(tablesOf(cleared.text).find((t) => t.caption === "Found by “Bonded”")?.rows.map((r) => r[0])).toEqual(["Bonded store line"]);
    const more = { ...(WORLD.answers.search["analyst|desk"] as Json), more: true };
    const listed = await postAs(await world({ answers_over: { search: { status: 200, body: more } } }), step("find", createEmptyPattern(), [["q", "desk"]]));
    expect(mainText(listed.text)).toContain("More match than are listed here. Use more words to find fewer.");
    for (const [q, said] of [["", "Enter the words to find."], ["   ", "Enter the words to find."], ["d".repeat(201), "The words to find can be at most 200 characters long."]] as [string, string][]) {
      const e = await world();
      const refused = await postAs(e, step("find", createEmptyPattern(), [["q", q]]));
      expect(refused.status).toBe(422);
      expect(errorsOf(refused.text)).toEqual([said]);
      expect(calls(e.conduit)).toEqual(FRAME);
    }
  });

  it("PQ4: a part not linked to the first and not pinned is named, a 422, and neither the count nor the run is asked", async () => {
    const s = addVariableNode(addVariableNode(createEmptyPattern(), "Endpoint"), "Endpoint");
    expect(unpinnedSecondaryRoots(s).map((n) => n.var)).toEqual(["b"]);
    for (const name of ["count", "run"]) {
      const e = await world();
      const res = await postAs(e, step(name, s));
      expect(res.status).toBe(422);
      expect(errorsOf(res.text)).toEqual(["Part b is not linked to the first part. Pin it to a known item, or link it to a part already in the pattern."]);
      expect(calls(e.conduit)).toEqual(FRAME);
      expect(mainText(res.text)).not.toContain("could not be run");
    }
  });
});

describe("count first, then run", () => {
  it("PQ5: Count the matches sends one preview of the drawn pattern and says About 4 items; Run is offered only after it", async () => {
    const e = await world();
    const drawn = await postAs(e, step("link", addEdge(addVariableNode(pinnedB(pinnedA(createEmptyPattern())), "Endpoint"), "COMMUNICATED_WITH", "a", "c"), [["from", "b"], ["edge", "COMMUNICATED_WITH"], ["to", "c"]]));
    expect(stateOf(drawn.text)).toEqual(b19());
    expect(formNamed(drawn.text, "Run the pattern")).toBeUndefined();
    expect(formNamed(drawn.text, "Count the matches")).toBeDefined();
    e.conduit.calls.splice(0);
    const counted = await postAs(e, step("count", b19()));
    expect(counted.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW, ...FRAME_READS]);
    expect(bodiesOf(e.conduit, PREVIEW)).toEqual([toPatternQuery(b19())]);
    expect(countOf(counted.text)).toBe("About 4 items");
    expect(formNamed(counted.text, "Run the pattern")).toBeDefined();
  });

  it("PQ5: a run counts again, then sends one run, and draws every item sent in the route's order, the pinned one marked", async () => {
    const e = await world();
    const ran = await postAs(e, step("run", b19()));
    expect(ran.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW, RUN, ...FRAME_READS]);
    expect(bodiesOf(e.conduit, RUN)).toEqual([toPatternQuery(b19())]);
    const run = WORLD.answers.run["analyst|b19"] as { subgraph: { nodes: never[] } };
    expect(resultProblems(ran.text, run.subgraph.nodes, ["n-desk-a"])).toEqual([]);
    expect(resultTable(ran.text)?.caption).toBe("4 items: 3 found and the pinned Endpoint");
    const onlyPinned = { mode: "sync", subgraph: { nodes: [run.subgraph.nodes[0]], edges: [] }, matched_count: 1, job_id: null };
    const none = await postAs(await world({ answers_over: { run: { status: 200, body: onlyPinned } } }), step("run", b19()));
    expect(mainText(none.text)).toContain("None found.");
    expect(resultTable(none.text)).toBeUndefined();
  });

  it("PQ6: a count at or above the limit is too many to show, offers no run, and a run posted by hand sends the count alone", async () => {
    const e = await world();
    const counted = await postAs(e, step("count", openOrders()));
    expect(countOf(counted.text)).toBe("About 1,200 items: too many to show here. Add a condition or pin a part.");
    expect(formNamed(counted.text, "Run the pattern")).toBeUndefined();
    e.conduit.calls.splice(0);
    const ran = await postAs(e, step("run", openOrders()));
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW, ...FRAME_READS]);
    expect(countOf(ran.text)).toBe("About 1,200 items: too many to show here. Add a condition or pin a part.");
    expect(resultTable(ran.text)).toBeUndefined();
    // The route turns a run into a job all the same (the count grew between the two): said so, never an empty result.
    const job = await postAs(await world({ answers_over: { run: { status: 200, body: WORLD.answers.run["analyst|open-orders"] as Json } } }), step("run", b19()));
    expect(job.status).toBe(200);
    expect(mainText(job.text)).toContain("This pattern found too many items to show here. Add a condition or pin a part.");
    expect(mainText(job.text)).not.toContain("None found.");
    expect(resultTable(job.text)).toBeUndefined();
    expect(mainText(job.text)).not.toContain("job-1");
  });

  it("PQ7: a floor is 10,000 or more items, never About 10,000", async () => {
    const counted = await postAs(await world(), step("count", orders()));
    expect(countOf(counted.text)).toBe("10,000 or more items: too many to show here. Add a condition or pin a part.");
    expect(mainText(counted.text)).not.toContain("About 10,000");
  });

  it("PQ8: two readers of different clearance on one service: each count and each table is that reader's own", async () => {
    const analystToken = bearer();
    const clearedToken = bearer();
    const conduit = await patternsConduit({ world: patternsWorld(), tokens: { [analystToken]: "analyst", [clearedToken]: "cleared" } });
    servers.push(conduit);
    const app = appFor([analystToken, clearedToken], conduit.url);
    const first = await signedIn(app);
    const second = await signedIn(app);
    const as = (who: { cookie: string; csrf: string }, name: string) =>
      request(app).post(builderOf()).set("Cookie", who.cookie).type("form").send(new URLSearchParams([["_csrf", who.csrf], ...step(name, b19())]).toString());
    expect(countOf((await as(first, "count")).text)).toBe("About 4 items");
    expect(countOf((await as(second, "count")).text)).toBe("About 5 items");
    const a = await as(first, "run");
    const c = await as(second, "run");
    expect(resultTable(a.text)?.rows.map((r) => r[0])).toEqual(["Northgate depot desk pinned", "Dock office line", "Haulage dispatch", "Pallet yard phone"]);
    expect(resultTable(c.text)?.rows.map((r) => r[0])).toEqual(["Northgate depot desk pinned", "Dock office line", "Haulage dispatch", "Pallet yard phone", "Bonded store line"]);
    expect(a.text).not.toContain("Bonded store line");
    expect(countOf((await as(first, "count")).text)).toBe("About 4 items");
  });
});

describe("conditions", () => {
  it("PQ9: a part's property list offers only what may carry a condition; a condition is added, said and removed", async () => {
    const e = await world();
    const s = addVariableNode(addVariableNode(createEmptyPattern(), "Endpoint"), "Order");
    const drawn = await postAs(e, step("add-part", addVariableNode(createEmptyPattern(), "Endpoint"), [["type", "Order"]]));
    const offered = (part: string): string[] =>
      // Batch 2 (0.7.5, REQ-006): a short list is radios, a long one a select; either way, its values in order.
      [...mainOf(drawn.text).matchAll(new RegExp(`(?:<input class="govuk-radios__input" id="condition-property-${part}[^"]*" name="property" type="radio"|<option)[^>]* value="([^"]*)"`, "g"))]
        .filter((m) => m[0].startsWith("<input") || new RegExp(`<select [^>]*id="condition-property-${part}"`).test(mainOf(drawn.text)))
        .map((m) => m[1] as string);
    expect(offered("a")).toEqual(conditionableProperties(ONTOLOGY, "Endpoint").map((p) => p.name));
    expect(offered("a")).toEqual(["name"]);
    expect(offered("b")).toEqual(["name", "status"]);
    const added = await postAs(e, step("condition", s, [["part", "b"], ["property", "status"], ["value", " open "]]));
    expect(stateOf(added.text)).toEqual(addCondition(s, "b", "status", "open"));
    expect(rowsOf(added.text)).toEqual(["a: an Endpoint", "b: an Order, where status is “open”"]);
    const removed = await postAs(e, step("uncondition", addCondition(s, "b", "status", "open"), [["part", "b"], ["property", "status"]]));
    expect(stateOf(removed.text)).toEqual(s);
    const empty = await postAs(e, step("condition", s, [["part", "b"], ["property", "status"], ["value", "  "]]));
    expect(empty.status).toBe(422);
    expect(errorsOf(empty.text)).toEqual(["Enter a value for the condition."]);
    const long = await postAs(e, step("condition", s, [["part", "b"], ["property", "status"], ["value", "v".repeat(201)]]));
    expect(long.status).toBe(422);
    expect(errorsOf(long.text)).toEqual(["The value can be at most 200 characters long."]);
    expect(calls(e.conduit).filter((c) => c.startsWith("POST"))).toEqual([]);
  });

  it("PQ9: a fourth condition is refused in words and nothing is sent; a condition the route refuses is said by its reason, the value kept", async () => {
    const e = await world();
    let three = addVariableNode(createEmptyPattern(), "Order");
    for (const [p, v] of [["name", "Order 00001"], ["status", "open"], ["value", "10"]]) three = addCondition(three, "a", p as string, v as string);
    const fourth = await postAs(e, step("condition", three, [["part", "a"], ["property", "colour"], ["value", "red"]]));
    expect(fourth.status).toBe(422);
    expect(errorsOf(fourth.text)).toEqual(["Part a already carries 3 conditions, the most a part can carry."]);
    const handMade = { ...three, nodes: three.nodes.map((n) => ({ ...n, where: { ...n.where, colour: "red" } })) };
    e.conduit.calls.splice(0);
    const sent = await postAs(e, [["step", "count"], ["pattern", JSON.stringify(handMade)]]);
    expect(sent.status).toBe(422);
    expect(errorsOf(sent.text)).toEqual(["Part a carries 4 conditions; a part can carry at most 3. Nothing was sent."]);
    expect(calls(e.conduit)).toEqual(FRAME);
    const sensitive = addCondition(addVariableNode(createEmptyPattern(), "Endpoint"), "a", "e164", "+440000000001");
    e.conduit.calls.splice(0);
    const refused = await postAs(e, step("count", sensitive));
    expect(refused.status).toBe(422);
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW]);
    expect(errorsOf(refused.text)).toEqual(["Part a: “e164” of an Endpoint is sensitive, so a pattern cannot match on it. Remove the condition."]);
    expect(stateOf(refused.text)).toEqual(sensitive);
    expect(refused.text).not.toContain("sensitivity: high");
    const unindexed = await postAs(e, step("count", addCondition(addVariableNode(createEmptyPattern(), "Endpoint"), "a", "notes", "night calls")));
    expect(errorsOf(unindexed.text)).toEqual(["Part a: “notes” of an Endpoint is not indexed, so a pattern cannot match on it. Remove the condition."]);
    expect(unindexed.text).not.toContain("is not an indexed property");
  });
});

describe("adding the set to the case's graph", () => {
  it("PQ10: the add sends exactly the ids shown and no link, then 303 back with a banner, the pattern drawn again once", async () => {
    const e = await world();
    const ran = await postAs(e, step("run", b19()));
    const form = formNamed(ran.text, "Add these to the case's graph");
    expect(form?.fields.filter(([n]) => n === "id").map(([, v]) => v)).toEqual(["n-desk-a", "n-dock", "n-haulage", "n-pallet"]);
    e.conduit.calls.splice(0);
    const added = await postAs(e, form?.fields.filter(([n]) => n !== "_csrf") ?? []);
    expect(added.status).toBe(303);
    expect(added.headers["location"]).toBe(builderOf());
    expect(calls(e.conduit)).toEqual([ADD]);
    expect(bodiesOf(e.conduit, ADD)).toEqual([{ node_ids: ["n-desk-a", "n-dock", "n-haulage", "n-pallet"], link_ids: [] }]);
    const back = await getAs(e, builderOf());
    expect(bannerOf(back.text)).toBe("The 4 items are on the case's graph. Open the live graph");
    expect(stateOf(back.text)).toEqual(b19());
    const again = await getAs(e, builderOf());
    expect(bannerOf(again.text)).toBe("");
    expect(stateOf(again.text)).toEqual(createEmptyPattern());
  });

  it("PQ10: an item no longer held is counted, never named; a result too large for one form is not offered the add", async () => {
    const e = await world({ gone: ["n-pallet"] });
    const added = await postAs(e, [["step", "add"], ["pattern", json(b19())], ...["n-desk-a", "n-dock", "n-haulage", "n-pallet"].map((id) => ["id", id] as [string, string])]);
    expect(added.status).toBe(303);
    const back = await getAs(e, builderOf());
    expect(bannerOf(back.text)).toBe("3 of the 4 items are on the case's graph. 1 could not be added: you may not see it, or it is no longer held. Open the live graph");
    expect(back.text).not.toContain("Pallet yard phone");
    const node = (WORLD.answers.run["analyst|b19"] as { subgraph: { nodes: Json[] } }).subgraph.nodes[1] as Json;
    const many = Array.from({ length: 999 }, (_, i) => ({ ...node, id: `n-contact-with-a-long-identifier-${String(i).padStart(4, "0")}` }));
    const big = await postAs(await world({ answers_over: { run: { status: 200, body: { mode: "sync", subgraph: { nodes: many, edges: [] }, matched_count: 999, job_id: null } } } }), step("run", b19()));
    expect(resultTable(big.text)?.rows).toHaveLength(999);
    expect(formNamed(big.text, "Add these to the case's graph")).toBeUndefined();
    expect(mainText(big.text)).toContain("These items are too many to add from this page at once. Add a condition or pin a part, and run the pattern again.");
  });

  it("PQ11: the add past the cap is the canvas's sentence, nothing added, a 409, with Save a smaller view… and the pattern kept", async () => {
    const e = await world({ capReached: true });
    const refused = await postAs(e, [["step", "add"], ["pattern", json(b19())], ...["n-desk-a", "n-dock", "n-haulage", "n-pallet"].map((id) => ["id", id] as [string, string])]);
    expect(refused.status).toBe(409);
    expect(calls(e.conduit)).toEqual([ADD, ...FRAME]);
    const summary = textOf(/<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(refused.text))?.[1] ?? "");
    expect(summary).toBe("Too many for the graph Too many for the canvas: 4 nodes against a limit of 3. Nothing has been added. Save a smaller view… Or add a condition or pin a part, and run the pattern again.");
    expect(refused.text).toContain(`href="/cases?case=${CASE}#saved-views"`);
    expect(stateOf(refused.text)).toEqual(b19());
    expect(refused.text).not.toContain("limit_exceeded");
  });
});

describe("who may add and save", () => {
  it("PQ12: a Viewer is offered neither the add nor the save; a hand post of either is the route's 403 in words, nothing written", async () => {
    const e = await world({ reader: "viewer" });
    const ran = await postAs(e, step("run", b19()));
    expect(resultTable(ran.text)?.rows).toHaveLength(4);
    expect(formNamed(ran.text, "Add these to the case's graph")).toBeUndefined();
    expect(formNamed(ran.text, "Save the pattern")).toBeUndefined();
    const added = await postAs(e, [["step", "add"], ["pattern", json(b19())], ["id", "n-desk-a"]]);
    expect(added.status).toBe(403);
    expect(errorsOf(added.text)).toEqual(["You need the Editor level on this case to change its graph. Nothing was added."]);
    const saved = await postAs(e, step("save", b19(), [["name", "Common contacts"]]));
    expect(saved.status).toBe(403);
    expect(errorsOf(saved.text)).toEqual(["You need the Editor level on this case to save a pattern. Nothing was saved."]);
    expect(saved.text).not.toContain("editor needed");
    expect(e.conduit.saved).toHaveLength(2);
  });

  it("PQ12: the controls come from the rights and the case's level together, never from the level alone", async () => {
    const editor = await postAs(await world(), step("run", b19()));
    expect(formNamed(editor.text, "Add these to the case's graph")).toBeDefined();
    expect(formNamed(editor.text, "Save the pattern")).toBeDefined();
    // The case is not among the reader's cases at Editor: nothing is offered, whatever the reads say.
    const unlisted = await postAs(await world({ answers_over: { listing: { status: 200, body: [] } } }), step("run", b19()));
    expect(formNamed(unlisted.text, "Add these to the case's graph")).toBeUndefined();
    expect(formNamed(unlisted.text, "Save the pattern")).toBeUndefined();
    const viewerListed = (WORLD.answers.listing["viewer"] as Json[]).map((row) => ({ ...row }));
    const asViewer = await postAs(await world({ answers_over: { listing: { status: 200, body: viewerListed } } }), step("run", b19()));
    expect(formNamed(asViewer.text, "Save the pattern")).toBeUndefined();
  });
});

describe("saved patterns", () => {
  it("PQ13: save, load, save again: version 1, the pinned parts named by their own runs, then version 2", async () => {
    const e = await world();
    const saved = await postAs(e, step("save", b19(), [["name", "Common contacts"]]));
    expect(saved.status).toBe(303);
    expect(calls(e.conduit)).toEqual(["GET /v1/ontology", SAVE]);
    expect(bodiesOf(e.conduit, SAVE)).toEqual([{ pattern_id: null, name: "Common contacts", definition: toPatternQuery(b19()) }]);
    const made = e.conduit.saved[e.conduit.saved.length - 1] as Json;
    const fresh = (row: Json): Json => Object.fromEntries(Object.entries(row).filter(([k]) => !["id", "pattern_id", "created_at"].includes(k)));
    expect(fresh(made)).toEqual(WORLD.answers.save["analyst|b19"]);
    expect(saved.headers["location"]).toBe(loadOf(made["pattern_id"] as string));
    e.conduit.calls.splice(0);
    const loaded = await getAs(e, saved.headers["location"] as string);
    expect(loaded.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, LOAD(made["pattern_id"] as string), RUN, RUN, ...FRAME_READS]);
    expect(bodiesOf(e.conduit, RUN)).toEqual([normalised(WORLD.patterns["pin-a"] as WirePattern), normalised(WORLD.patterns["pin-b"] as WirePattern)].map((p) => ({ ...p, nodes: p.nodes.map(({ where: _w, ...n }) => n) })));
    expect(bannerOf(loaded.text)).toBe("Saved as version 1.");
    expect(rowsOf(loaded.text)).toEqual(["a: the Endpoint “Northgate depot desk”, pinned", "b: the Endpoint “Harbour supplies desk”, pinned", "c: an Endpoint"]);
    expect(stateOf(loaded.text)).toEqual(b19());
    const again = formNamed(loaded.text, "Save the pattern");
    expect(again?.fields.find(([n]) => n === "saved")?.[1]).toBe(made["pattern_id"]);
    const second = await postAs(e, [...(again?.fields.filter(([n]) => n !== "_csrf") ?? []), ["name", "Common contacts"]]);
    expect(second.status).toBe(303);
    expect(bannerOf((await getAs(e, second.headers["location"] as string)).text)).toBe("Saved as version 2.");
  });

  it("PQ13: the list is the reader's own, the latest of each; a name empty or over 200 characters is refused on the page", async () => {
    const e = await world();
    const page = await getAs(e, builderOf());
    const listed = tablesOf(page.text).find((t) => t.caption === "Your saved patterns");
    expect(listed?.rows.map((r) => r[0])).toEqual(["Common contacts"]);
    expect(page.text).not.toContain("Bonded watch");
    expect(page.text).toContain(`href="${loadOf("pat-common").replace(/&/g, "&amp;")}"`);
    for (const [name, said] of [["", "Enter a name for the pattern."], ["n".repeat(201), "The name can be at most 200 characters long."]] as [string, string][]) {
      e.conduit.calls.splice(0);
      const refused = await postAs(e, step("save", b19(), [["name", name]]));
      expect(refused.status).toBe(422);
      expect(errorsOf(refused.text)).toEqual([said]);
      expect(calls(e.conduit)).toEqual(FRAME);
    }
    const none = await getAs(await world({ reader: "viewer" }), builderOf());
    expect(mainText(none.text)).toContain("You have no saved patterns.");
  });

  it("PQ13: a pinned part the reader can no longer see is said so on a load, never by its id", async () => {
    const e = await world({ answers_over: undefined, change: (w) => ((w.answers.run as Json)["analyst|pin-b"] = { mode: "sync", subgraph: { nodes: [], edges: [] }, matched_count: 0, job_id: null }) });
    const loaded = await getAs(e, loadOf("pat-common"));
    expect(rowsOf(loaded.text)).toEqual(["a: the Endpoint “Northgate depot desk”, pinned", "b: an Endpoint you cannot see now, pinned", "c: an Endpoint"]);
    expect(idProblems(loaded.text)).toEqual([]);
  });

  it("PQ20 (the M-R1 review's M1): a load names the version a rule pinned, and opens that one; a version not held, or not a version, is the 404 page", async () => {
    // Version 2 of the analyst's pattern, saved over the version a rule's draft pinned (1).
    const e = await world({ change: (w) => void w.saved.push({ id: "sp-common-2", pattern_id: "pat-common", version: 2, name: "Common contacts", owner: "analyst", created_at: "2026-11-22T09:00:00Z", definition: "pin-a" }) });
    const unknown = await getAs(e, NOWHERE);
    const latest = await getAs(e, loadOf("pat-common"));
    expect(latest.status).toBe(200);
    expect(stateOf(latest.text)).not.toEqual(b19());
    e.conduit.calls.splice(0);
    const pinned = await getAs(e, `${loadOf("pat-common")}&version=1`);
    expect(pinned.status).toBe(200);
    expect(stateOf(pinned.text)).toEqual(b19());
    expect(e.conduit.calls.map((c) => c.url)).toContain(`${R()}/patterns/pat-common?version=1`);
    // Not held: the route's own 404 (`get_authorized` reads that version alone, the owner's), the page of a path nothing serves.
    expect(refusalProblems(await getAs(e, `${loadOf("pat-common")}&version=7`), unknown)).toEqual([]);
    // Not a version: refused before anything is asked.
    for (const bad of ["", "0", "x", "1.5", "-1", "01"]) {
      e.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(e, `${loadOf("pat-common")}&version=${bad}`), unknown), bad).toEqual([]);
      expect(e.conduit.calls.map((c) => c.url).filter((u) => u.includes("/patterns/pat-common")), bad).toEqual([]);
    }
  });
});

describe("refusals", () => {
  it("PQ14: another's pattern, loaded or saved over, is the page of a path nothing serves, never someone else's", async () => {
    const e = await world();
    const unknown = await getAs(e, NOWHERE);
    const loaded = await getAs(e, loadOf("pat-bonded"));
    expect(refusalProblems(loaded, unknown)).toEqual([]);
    const saved = await postAs(e, [...step("save", b19(), [["name", "Mine now"]]), ["saved", "pat-bonded"]]);
    expect(refusalProblems(saved, unknown)).toEqual([]);
    // A pattern of a type the ontology does not hold is not saved: it could never be loaded here again.
    e.conduit.calls.splice(0);
    const strange = { nodes: [{ var: "a", entityType: "Supplier", pinnedNodeId: null, pinnedLabel: null, where: {} }], edges: [] };
    expect(refusalProblems(await postAs(e, [["step", "save"], ["pattern", JSON.stringify(strange)], ["name", "x"]]), unknown)).toEqual([]);
    expect(calls(e.conduit)).toEqual(["GET /v1/ontology"]);
    expect(saved.text).not.toContain("someone else");
  });

  it("PQ14: no right, no level, another unit, no such case and an address the page has no use for are the same page", async () => {
    for (const [reader, path, asked] of [
      ["no-right", builderOf(), ["GET /v1/me/rights"]],
      ["unshared", builderOf(), ["GET /v1/me/rights", `GET ${R()}`]],
      ["elsewhere", builderOf(), ["GET /v1/me/rights", `GET ${R()}`]],
      ["analyst", builderOf("c-no-such-case"), ["GET /v1/me/rights", `GET ${R("c-no-such-case")}`]],
    ] as [string, string, string[]][]) {
      const e = await world({ reader });
      const unknown = await getAs(e, NOWHERE);
      e.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(e, path), unknown), reader).toEqual([]);
      expect(calls(e.conduit), reader).toEqual(asked);
    }
    const e = await world();
    const unknown = await getAs(e, NOWHERE);
    for (const path of [PATH, `${PATH}?case=`, `${PATH}?case=..`, `${PATH}?case=a%2Fb`, `${builderOf()}&case=${CASE}`, `${builderOf()}&view=1`, `${builderOf()}&pattern=`, `${builderOf()}&pattern=a%2Fb`]) {
      e.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(e, path), unknown), path).toEqual([]);
      expect(calls(e.conduit), path).toEqual([]);
    }
  });

  it("PQ15: no item's id in the text, no compiled query and no adapter word in any of the page's states", async () => {
    const e = await world();
    const pages = [
      (await getAs(e, builderOf())).text,
      (await postAs(e, step("find", createEmptyPattern(), [["q", "desk"]]))).text,
      (await postAs(e, step("count", b19()))).text,
      (await postAs(e, step("run", b19()))).text,
      (await getAs(e, loadOf("pat-common"))).text,
      (await postAs(e, step("count", addVariableNode(addVariableNode(createEmptyPattern(), "Endpoint"), "Endpoint")))).text,
    ];
    for (const html of pages) expect(idProblems(html)).toEqual([]);
  });

  it("PQ16: a step, an add and a save without the anti-forgery token are refused before the page, and nothing is sent", async () => {
    for (const pairs of [step("count", b19()), [["step", "add"], ["pattern", json(b19())], ["id", "n-desk-a"]], step("save", b19(), [["name", "x"]])] as [string, string][][]) {
      const e = await world();
      const res = await postAs(e, pairs, { token: false });
      expect(res.status).toBe(403);
      expect(calls(e.conduit)).toEqual([]);
    }
  });
});

describe("structure, keyboard and the moved logic", () => {
  it("PQ17: every state of the page is whole in structure and needs no script; the offered ids are QUERY_BUILDER_ACTIONS'", async () => {
    const e = await world();
    for (const html of [(await getAs(e, builderOf())).text, (await postAs(e, step("find", b19(), [["q", "desk"]]))).text, (await postAs(e, step("run", b19()))).text]) {
      expect(structureProblems(html)).toEqual([]);
      expect(scriptsOffProblems(html)).toEqual([]);
    }
    expect([...OFFERED_PATTERN_ACTIONS, ...Object.keys(NOT_OFFERED_PATTERN_ACTIONS)].sort()).toEqual([...QUERY_BUILDER_ACTIONS].sort());
    // Slice GA1f built *Ask to search*: its two ids are offered (proved in PQ35 and the keyboard folder), and choosing its engine is a
    // later part's. (GG4i1's line said all three were GA1f's and not offered; changed only where GA1f made it untrue.)
    for (const id of ["ask-to-search-propose-pattern", "restore-the-previous-pattern-after-ask"]) expect(OFFERED_PATTERN_ACTIONS as readonly string[]).toContain(id);
    expect((NOT_OFFERED_PATTERN_ACTIONS as Record<string, string>)["choose-the-ask-to-search-engine-by-keyboard"]).toBe("a later part: choosing the engine");
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "patterns.spec.ts");
    for (const id of OFFERED_PATTERN_ACTIONS) expect(spec.match(new RegExp(`registerCovered\\("QUERY_BUILDER_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    expect(spec).toContain('assertAllCovered("QUERY_BUILDER_ACTIONS", OFFERED_PATTERN_ACTIONS)');
  });

  it("PQ18: the pattern logic is the shared package's alone, and the page imports it from there", () => {
    expect(read(CORE, "packages", "glass-shared", "src", "patterns", "store.test.ts")).toContain("unpinnedSecondaryRoots");
    expect(read(CORE, "packages", "glass-shared", "src", "index.ts")).toContain('export * from "./patterns/store";');
    expect(read(PAGES_DIR, "server", "views", "patternsWords.ts") + read(PAGES_DIR, "server", "patterns.ts")).toMatch(/unpinnedSecondaryRoots[^;]*from "@ospreyflow\/glass-shared"/);
    // The behaviour the page relies on, unchanged: a removed part takes its links, and B19's shape has no open second root.
    expect(removeElement(b19(), "c").edges).toEqual([]);
    expect(unpinnedSecondaryRoots(b19())).toEqual([]);
  });
});

describe("failures", () => {
  it("PQ19: a failed count, run, find or read is could not be read (a 502), with no part of a result; a 401 says to sign in again", async () => {
    for (const [options, pairs, said] of [
      [{ no_answer: ["preview"] }, step("count", b19()), "That could not be done just now: nothing has changed. Try again in a few minutes."],
      [{ answers_over: { preview: { status: 429, body: { detail: "slow down" } } } }, step("count", b19()), "That could not be done just now: nothing has changed. Try again in a few minutes."],
      [{ answers_over: { run: { status: 500, body: "Internal Server Error" } } }, step("run", b19()), "That could not be done just now: nothing has changed. Try again in a few minutes."],
      [{ answers_over: { search: { status: 503, body: {} } } }, step("find", b19(), [["q", "desk"]]), "That could not be done just now: nothing has changed. Try again in a few minutes."],
      [{ answers_over: { ontology: { status: 200, body: "not an ontology" } } }, step("count", b19()), "The query builder could not be read just now. Try again in a few minutes."],
    ] as [WorldOptions, [string, string][], string][]) {
      const res = await postAs(await world(options), pairs);
      expect(res.status, said).toBe(502);
      expect(mainText(res.text)).toContain(said);
      expect(resultTable(res.text)).toBeUndefined();
      expect(countOf(res.text)).toBe("");
    }
    const closed = await getAs(await world({ conduitUrl: await closedAddress() }), builderOf());
    expect(closed.status).toBe(502);
    const ended = await getAs(await world({ unknownBearer: true }), builderOf());
    expect(ended.status).toBe(401);
    expect(mainText(ended.text)).toContain(refusalWords(401, undefined, ""));
    expect(ended.text).not.toContain(UNKNOWN_BEARER);
  });
});

describe("the census and the strict reader", () => {
  it("PQ20: the census names every model the page reads, and a body missing a drawn or checked field could not be read", async () => {
    // Slice GA1f added the ask's two models (`PatternProposal`, `CouldNotExpressBody`; their own cases are PQ28 and PQ36).
    expect(Object.keys(CENSUS).sort()).toEqual(["AddedByIds", "CouldNotExpressBody", "Node", "PatternPreview", "PatternProposal", "PatternRunAccepted", "SavedPattern", "SavedPatternList", "SearchPageResponse", "SearchResult", "Subgraph"]);
    const run = structuredClone(WORLD.answers.run["analyst|b19"]) as { subgraph: { nodes: Json[] }; matched_count: number };
    const firstNode = (): Json => run.subgraph.nodes[0] as Json;
    const without = (body: Json, key: string): Json => Object.fromEntries(Object.entries(body).filter(([k]) => k !== key));
    const cases: [string, WorldOptions, [string, string][]][] = [
      ["a preview with no is_floor", { answers_over: { preview: { status: 200, body: { estimated_count: 4 } } } }, step("count", b19())],
      ["a preview whose count is text", { answers_over: { preview: { status: 200, body: { estimated_count: "4", is_floor: false } } } }, step("count", b19())],
      ["a run with no matched_count", { answers_over: { run: { status: 200, body: without(run as unknown as Json, "matched_count") } } }, step("run", b19())],
      ["a run whose count is not its items", { answers_over: { run: { status: 200, body: { ...run, matched_count: 3 } } } }, step("run", b19())],
      ["a run of an unknown mode", { answers_over: { run: { status: 200, body: { ...run, mode: "later" } } } }, step("run", b19())],
      ["an item with no handling", { answers_over: { run: { status: 200, body: { ...run, subgraph: { nodes: [without(firstNode(), "handling"), ...run.subgraph.nodes.slice(1)], edges: [] } } } } }, step("run", b19())],
      ["an item with no id", { answers_over: { run: { status: 200, body: { ...run, subgraph: { nodes: [without(firstNode(), "id"), ...run.subgraph.nodes.slice(1)], edges: [] } } } } }, step("run", b19())],
      ["a find with no more", { answers_over: { search: { status: 200, body: without(WORLD.answers.search["analyst|desk"] as Json, "more") } } }, step("find", b19(), [["q", "desk"]])],
      ["a find of other words", { answers_over: { search: { status: 200, body: { ...(WORLD.answers.search["analyst|desk"] as Json), query: "dock" } } } }, step("find", b19(), [["q", "desk"]])],
      ["a list with no version", { answers_over: { list: { status: 200, body: { patterns: [without((WORLD.answers.list["analyst"] as { patterns: Json[] }).patterns[0] as Json, "version")] } } } }, step("count", b19())],
    ];
    for (const [label, options, pairs] of cases) {
      const res = await postAs(await world(options), pairs);
      expect(res.status, label).toBe(502);
      expect(resultTable(res.text), label).toBeUndefined();
    }
    const add = structuredClone(WORLD.answers.add[addKey("analyst", ["n-desk-a", "n-dock", "n-haulage", "n-pallet"], [])]) as Json;
    const e = await world({ answers_over: { add: { status: 200, body: without(add, "not_shown") } } });
    const res = await postAs(e, [["step", "add"], ["pattern", json(b19())], ["id", "n-desk-a"]]);
    expect(res.status).toBe(502);
    // A left-out field changes nothing: the job id of a sync run, a find's groups.
    const same = await postAs(await world({ answers_over: { run: { status: 200, body: { ...run, job_id: "job-9" } } } }), step("run", b19()));
    expect(resultProblems(same.text, run.subgraph.nodes as never, ["n-desk-a"])).toEqual([]);
  });
});

describe("the trees and the lists", () => {
  it("PQ21: the GOV.UK tree serves the page; the route list holds it; the row keeps an empty route", async () => {
    expect(read(PAGES_DIR, "tree-govuk", "routes.yaml")).toMatch(/^ {2}- \/cases\/patterns$/m);
    const functions = read(PAGES_DIR, "FUNCTIONS.yaml");
    expect(/- id: query-builder\n(?: {4}.*\n)*? {4}route: ""/.test(functions)).toBe(true);
    const words = read(PAGES_DIR, "server", "views", "patternsWords.ts");
    for (const american of ["color", "behavior", "organization", "canceled", "labeled"]) expect(words.toLowerCase()).not.toContain(american);
  });
});

describe("each check is red with one thing changed", () => {
  it("PQ22: the checks fail for an id printed, a row cut or reordered, a pinned mark lost, a script, a skipped heading and a refusal said apart", async () => {
    const e = await world();
    const real = (await postAs(e, step("run", b19()))).text;
    const nodes = (WORLD.answers.run["analyst|b19"] as { subgraph: { nodes: never[] } }).subgraph.nodes;
    expect(idProblems(real)).toEqual([]);
    expect(idProblems(real.replace("Dock office line</th>", "Dock office line (n-dock)</th>"))).not.toEqual([]);
    expect(idProblems(real.replace("</main>", '<p data-item="n-dock"></p></main>'))).not.toEqual([]);
    expect(idProblems(real.replace("</main>", "<p>MatchBuilder</p></main>"))).not.toEqual([]);
    expect(resultProblems(real, nodes, ["n-desk-a"])).toEqual([]);
    expect(resultProblems(real.replace(/<tr>(?:(?!<tr>)[\s\S])*?Pallet yard phone[\s\S]*?<\/tr>/, ""), nodes, ["n-desk-a"])).not.toEqual([]);
    expect(resultProblems(real, nodes, [])).not.toEqual([]);
    expect(resultProblems(real.replace(" <strong class=\"govuk-tag\">pinned</strong>", ""), nodes, ["n-desk-a"])).not.toEqual([]);
    expect(structureProblems(real)).toEqual([]);
    // The pattern's heading carries its id since slice GA1f (the ask opens the page at it): the plant's anchor is that tag.
    expect(real).toContain('<h2 id="pattern-heading">The pattern</h2>');
    expect(structureProblems(real.replace(/<h2 id="pattern-heading">The pattern<\/h2>/, "<h4>The pattern</h4>"))).not.toEqual([]);
    expect(structureProblems(real.replace(/<label class="govuk-label" for="find-words">/, '<label class="govuk-label">'))).not.toEqual([]);
    expect(structureProblems(real.replace(/<caption\b[^>]*>[\s\S]*?<\/caption>/, ""))).not.toEqual([]);
    expect(scriptsOffProblems(real)).toEqual([]);
    expect(scriptsOffProblems(real.replace("</main>", "<script>1</script></main>"))).not.toEqual([]);
    // A step's form in the main landmark without the token (the first token on the page is the layout's sign-out form's).
    const main = real.indexOf("<main");
    expect(scriptsOffProblems(real.slice(0, main) + real.slice(main).replace(/<input type="hidden" name="_csrf" value="[^"]*">/, ""))).not.toEqual([]);
    const unknown = await getAs(e, NOWHERE);
    const refused = await getAs(e, loadOf("pat-bonded"));
    expect(refusalProblems(refused, unknown)).toEqual([]);
    expect(refusalProblems({ status: 404, text: refused.text.replace("That page could not be found.", "That pattern is someone else's.") }, unknown)).not.toEqual([]);
    expect(refusalProblems({ status: 403, text: refused.text }, unknown)).not.toEqual([]);
  });

  it("PQ22: the fixture refuses what the real routes refuse: a hidden contact, a Viewer's save, the right before the case", async () => {
    // The world's answers and refusals are the real routes' (held by the scenario test); here, that the fixture sends them.
    const analyst = await postAs(await world(), step("run", b19()));
    expect(analyst.text).not.toContain("Bonded store line");
    const token = bearer();
    const fixture = await patternsConduit({ world: patternsWorld(), tokens: { [token]: "no-right" } });
    servers.push(fixture);
    const asked = await fetch(`${fixture.url}${R("c-no-such-case")}/patterns/preview`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(toPatternQuery(b19())) });
    expect(asked.status).toBe(403);
    expect(canonical(await asked.json())).toBe(canonical(WORLD.refusals.preview["no_right_no_case"]?.body));
    const viewer = bearer();
    const asViewer = await patternsConduit({ world: patternsWorld(), tokens: { [viewer]: "viewer" } });
    servers.push(asViewer);
    const save = await fetch(`${asViewer.url}${R()}/patterns/save`, { method: "POST", headers: { Authorization: `Bearer ${viewer}`, "Content-Type": "application/json" }, body: JSON.stringify({ pattern_id: null, name: "x", definition: toPatternQuery(b19()) }) });
    expect(save.status).toBe(403);
    expect(asViewer.saved).toHaveLength(2);
  });
});

describe("B19, the whole journey", () => {
  it("PQ23: pin the two Endpoints by a find, add an open Endpoint linked from each, count About 4 items, run four rows, add them", async () => {
    const e = await world();
    let html = (await getAs(e, builderOf())).text;
    const submit = async (form: { fields: [string, string][] } | undefined, more: [string, string][] = []): Promise<string> => {
      expect(form).toBeDefined();
      const res = await postAs(e, [...(form?.fields.filter(([n]) => n !== "_csrf") ?? []), ...more]);
      expect(res.status, JSON.stringify(more)).toBeLessThan(400);
      return res.status === 303 ? (await getAs(e, res.headers["location"] as string)).text : res.text;
    };
    html = await submit(formNamed(html, "Find"), [["q", "desk"]]);
    html = await submit(formNamed(html, "Pin in the pattern Northgate depot desk"));
    html = await submit(formNamed(html, "Find"), [["q", "desk"]]);
    html = await submit(formNamed(html, "Pin in the pattern Harbour supplies desk"));
    html = await submit(formNamed(html, "Add the part"), [["type", "Endpoint"]]);
    html = await submit(formNamed(html, "Link them"), [["from", "a"], ["edge", "COMMUNICATED_WITH"], ["to", "c"]]);
    html = await submit(formNamed(html, "Link them"), [["from", "b"], ["edge", "COMMUNICATED_WITH"], ["to", "c"]]);
    expect(stateOf(html)).toEqual(b19());
    expect(formNamed(html, "Run the pattern")).toBeUndefined();
    e.conduit.calls.splice(0);
    html = await submit(formNamed(html, "Count the matches"));
    expect(calls(e.conduit).filter((c) => c.startsWith("POST"))).toEqual([PREVIEW]);
    expect(countOf(html)).toBe("About 4 items");
    html = await submit(formNamed(html, "Run the pattern"));
    expect(resultTable(html)?.caption).toBe("4 items: 3 found and the pinned Endpoint");
    expect(resultTable(html)?.rows.map((r) => r[0])).toEqual(["Northgate depot desk pinned", "Dock office line", "Haulage dispatch", "Pallet yard phone"]);
    e.conduit.calls.splice(0);
    html = await submit(formNamed(html, "Add these to the case's graph"));
    expect(calls(e.conduit)[0]).toBe(ADD);
    expect(bannerOf(html)).toBe("The 4 items are on the case's graph. Open the live graph");
    expect(idProblems(html)).toEqual([]);
  });
});
