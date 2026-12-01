/**
 * *Ask to search* on the GOV.UK query builder page, scripts off (slice GA1f, the part GG4i1's brief called GG4i1b, retired; ADR-129
 * decision 2; ADR-135 Amendment 13 (a); ADR-152 decisions 1, 5, 6 and 12; scenario PQ's rows PQ24 to PQ37, and AC58, written first).
 * `tests/glass_trees/test_govuk_patterns_scenario.py` holds the rows and this file in step, and holds the fixture Conduit's answers and
 * refusals of `POST .../patterns/ask` to the real route run in process over the same world (`patternsWorld.json`), with the route's own
 * tests' model stand-in. It merges after WS4b, through GG4i1.
 *
 * The React-first proof is the query builder panel's own ask (`apps/workspace/src/patterns/QueryBuilderPanel.tsx`): the question trimmed,
 * the proposal drawn as any pattern is, its count the route's, nothing run, a new unsaved pattern with the previous one restorable. The
 * proof here is the real service started for the GOV.UK tree, the real page list and the fixture Conduit (`patternsConduit.ts`), which
 * refuses as the route refuses, in its order.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - the body not the question alone (`_csrf` or the form sent on), the proposal not drawn into the forms    -> PQ24
 *  - the proposal counted or run on arrival, Run offered before a count, the proposal called confirmed       -> PQ25
 *  - the proposal saved over the loaded pattern, the restore not the pattern it replaced                     -> PQ26
 *  - a floor said as exact                                                                                   -> PQ27
 *  - a refusal said as a generic failure, the question or the pattern lost, a proposal drawn from a fault    -> PQ28
 *  - a blank or too long question sent, a long one cut                                                       -> PQ29
 *  - the form offered without `ask_model`, the 403 shown raw or as something else                            -> PQ30
 *  - another unit's or a missing case told apart, the route's 404 passed through                             -> PQ31
 *  - a pinned id printed                                                                                     -> PQ32
 *  - the ask left on the upstream setting's bound, the deadline not said                                     -> PQ33
 *  - an id, a key or the prompt in the page                                                                  -> PQ34
 *  - a stop out of order, a script, a field with no label, an ask id with no keyboard case                   -> PQ35
 *  - the fixture accepting what the route refuses, or in another order                                       -> PQ36
 * Each check is red with one thing changed (PQ37, rule 15).
 */
import { FRAME_READS } from "../support/frameRead.js";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL_DEADLINE_MS, MODEL_DEADLINE_WORDS, QUERY_BUILDER_ACTIONS, addVariableNode, createEmptyPattern, fromPatternQuery } from "@ospreyflow/glass-shared";
import type { PatternBuilderState } from "@ospreyflow/glass-shared";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { NOT_OFFERED_PATTERN_ACTIONS, OFFERED_PATTERN_ACTIONS } from "../../server/views/patternsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { askConduit } from "./askConduit.js";
import { patternsConduit, patternsWorld } from "./patternsConduit.js";
import type { Canned, Json, PatternsConduit, Route, WirePattern, World } from "./patternsConduit.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]): string => readFileSync(join(...parts), "utf8");

const PATH = "/cases/patterns";
const NOWHERE = "/nothing-is-served-here";
const WORLD: World = patternsWorld();
const CASE = WORLD.case_id;
const builderOf = (caseId: string = CASE): string => `${PATH}?case=${encodeURIComponent(caseId)}`;
const R = (caseId: string = CASE): string => `/v1/investigations/${caseId}`;
const FRAME = ["GET /v1/me/rights", `GET ${R()}`, "GET /v1/investigations", "GET /v1/ontology", `GET ${R()}/patterns`];
const ASK = `POST ${R()}/patterns/ask`;
const PREVIEW = `POST ${R()}/patterns/preview`;
const RUN = `POST ${R()}/patterns/run`;
const question = (name: string): string => (WORLD.asks[name] as { question: string }).question;
const LINES = question("lines");
const proposalOf = (key: string): Json => WORLD.answers.ask[key] as Json;
/** The proposal as the builder draws it: the shared `fromPatternQuery`, a pinned part not named (never by its id). */
const drawn = (key: string): PatternBuilderState => {
  const state = fromPatternQuery(proposalOf(key)["pattern"] as never);
  return { ...state, nodes: state.nodes.map((n) => ({ ...n, pinnedLabel: null })) };
};
const ALL_IDS = [...WORLD.nodes.map((n) => n.id), "n-order-00001", "pat-common", "pat-bonded", "sp-common-1"];

// The page's words, written here as the scenario says them (the page's own module is what is under test).
const W = {
  heading: "Ask in words",
  label: "Your question",
  propose: "Propose a pattern",
  proposedBy: "Proposed by this deployment's own model, local-model, from your question. Check it before you run it.",
  explanation: "In the model's words: “Finds the lines that both desks called.”",
  countLines: "Counted before anything runs: about 5 items.",
  countFloor: "Counted before anything runs: at least 10,000 items.",
  restore: "Restore the previous pattern",
  enterQuestion: "Enter your question",
  tooLong: "Your question must be 1,000 characters or fewer",
  needRight: "You need the right to ask the model to do this.",
  couldNot: "Could not express the question as a pattern.",
  conditionRefused: "The pattern puts a condition on a property that a pattern cannot match on.",
  noProposal: "No proposal came back from the server. Nothing was run, and the pattern is as it was. Try again in a few minutes.",
  undrawable: "The model's proposal could not be drawn here. Nothing was run, and the pattern is as it was.",
  notAsIs: "Your question could not be sent as it is. Nothing was run.",
} as const;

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
  /** Each bound the page asked the ask's signal for, and its controller: firing it is the fake clock reaching it (GA1b's seam). */
  deadlines: { ms: number; controller: AbortController }[];
}

interface WorldOptions {
  reader?: string;
  answers_over?: Partial<Record<Route, Canned>>;
  no_answer?: Route[];
  slow?: Partial<Record<Route, number>>;
  silent?: Route[];
  upstreamTimeoutSeconds?: number;
  /** Leave the page on its own clock (the real 16 minutes) rather than the test's. */
  realClock?: boolean;
}

async function signedIn(app: Express): Promise<{ cookie: string; csrf: string }> {
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  return { cookie, csrf: csrfFromPage(home.text) };
}

function appFor(token: string, conduitUrl: string, upstreamTimeoutSeconds = 2): Express {
  return createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: {
      async signIn() {
        return { subject: "sub-ask", displayName: "Alex Example", accessToken: token, refreshToken: `refresh-${token}`, idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000 };
      },
    },
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds },
  });
}

async function world(options: WorldOptions = {}): Promise<Env> {
  const token = bearer();
  const conduit = await patternsConduit({
    world: patternsWorld(),
    tokens: { [token]: options.reader ?? "analyst" },
    ...(options.answers_over ? { answers_over: options.answers_over } : {}),
    ...(options.no_answer ? { no_answer: options.no_answer } : {}),
    ...(options.slow ? { slow: options.slow } : {}),
    ...(options.silent ? { silent: options.silent } : {}),
  });
  servers.push(conduit);
  const app = appFor(token, conduit.url, options.upstreamTimeoutSeconds);
  const deadlines: Env["deadlines"] = [];
  if (options.realClock !== true) {
    app.locals["askDeadline"] = (ms: number): AbortSignal => {
      const controller = new AbortController();
      deadlines.push({ ms, controller });
      return controller.signal;
    };
  }
  const { cookie, csrf } = await signedIn(app);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf, deadlines };
}

const getAs = (e: Env, path: string) => request(e.app).get(path).set("Cookie", e.cookie);
function postAs(e: Env, pairs: [string, string][], path: string = builderOf()) {
  return request(e.app).post(path).set("Cookie", e.cookie).type("form").send(new URLSearchParams([["_csrf", e.csrf], ...pairs]).toString());
}
const calls = (c: PatternsConduit): string[] => c.calls.map((call) => `${call.method} ${call.path}`);
const bodiesOf = (c: PatternsConduit, what: string): unknown[] => c.calls.filter((call) => `${call.method} ${call.path}` === what).map((call) => JSON.parse(call.body) as unknown);
const json = (s: PatternBuilderState): string => JSON.stringify(s);
/** The ask's own form, as the page draws it: the step, the pattern drawn now (and its saved id), and the question. */
const asking = (q: string, s: PatternBuilderState = createEmptyPattern(), saved?: string): [string, string][] => [["step", "ask"], ["pattern", json(s)], ...(saved ? ([["saved", saved]] as [string, string][]) : []), ["question", q]];

async function closedAddress(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}
void closedAddress;

/** Whether `promise` settles within `ms` (GA1b's own helper). */
async function within(promise: Promise<unknown>, ms: number): Promise<"pending" | "settled"> {
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<"pending">((resolve) => {
    timer = setTimeout(() => resolve("pending"), ms);
  });
  try {
    return await Promise.race([waited, promise.then(() => "settled" as const, () => "settled" as const)]);
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------------------------------------ reading a page

const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
const unescape = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const textOf = (html: string): string => unescape(html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => textOf(mainOf(html));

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
const fieldOf = (form: { fields: [string, string][] } | undefined, name: string): string | undefined => form?.fields.find(([n]) => n === name)?.[1];
/** The pattern every form but the restore carries: one and the same, or `undefined`. */
function stateOf(html: string): PatternBuilderState | undefined {
  const carried = formsOf(html).filter((f) => f.button !== W.restore).flatMap((f) => f.fields).filter(([name]) => name === "pattern").map(([, v]) => v);
  if (carried.length === 0 || new Set(carried).size !== 1) return undefined;
  return JSON.parse(carried[0] as string) as PatternBuilderState;
}
function rowsOf(html: string, list = "pattern-parts"): string[] {
  const dl = new RegExp(`<dl class="govuk-summary-list" id="${list}">([\\s\\S]*?)</dl>`).exec(mainOf(html))?.[1] ?? "";
  return [...dl.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => `${textOf(m[1] as string)}: ${textOf(m[2] as string)}`);
}
const errorsOf = (html: string): string[] => [...(/<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1] as string));
const errorLinks = (html: string): string[] => [...(/<div class="govuk-error-summary"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "").matchAll(/<a href="([^"]*)"/g)].map((m) => m[1] as string);
const proposedOf = (html: string): string => textOf(/<div class="govuk-inset-text" id="pattern-proposed"[^>]*>([\s\S]*?)<\/div>/.exec(mainOf(html))?.[1] ?? "");
const typedOf = (html: string): string | undefined => {
  const input = /<input\b[^>]*\sid="ask-question"[^>]*>/.exec(mainOf(html))?.[0];
  return input === undefined ? undefined : unescape(attr(input, "value") ?? "");
};
const headings = (html: string): { level: number; text: string; id: string | undefined }[] => [...strip(html).matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: textOf(m[3] as string), id: attr(m[2] as string, "id") }));

// ------------------------------------------------------------------------------------------------ the checks the planted faults go through

/** The ask's form: offered above the pattern's heading, labelled, posting the page's own address to the pattern's heading. */
function formProblems(html: string): string[] {
  const found: string[] = [];
  const form = formNamed(html, W.propose);
  if (form === undefined) return ["no form with Propose a pattern"];
  if (form.action !== `${builderOf()}#pattern-heading`) found.push(`the form posts to ${form.action}`);
  if (fieldOf(form, "step") !== "ask") found.push("the form is not the ask's step");
  if (!/<label class="govuk-label" for="ask-question">Your question<\/label>/.test(mainOf(html))) found.push("the question has no label");
  const main = mainOf(html);
  const askAt = main.indexOf(W.propose);
  const patternAt = main.search(/<h2 id="pattern-heading">The pattern<\/h2>/);
  if (patternAt === -1) found.push("the pattern's heading has no id");
  else if (askAt > patternAt) found.push("the form is not above the pattern");
  if (!headings(main).some((h) => h.level === 2 && h.text === W.heading)) found.push("the form has no heading of its own");
  return found;
}

/** What is said above a drawn proposal (rule 5 and rule 2). */
function proposalProblems(html: string, count: string): string[] {
  const found: string[] = [];
  const said = proposedOf(html);
  for (const words of [W.proposedBy, count]) if (!said.includes(words)) found.push(`the proposal does not say ${words}`);
  if (/\bconfirmed\b/i.test(mainText(html))) found.push("the page calls something confirmed");
  return found;
}

/** No run and no count sent because of an ask (rule 5). */
const ranProblems = (sent: string[]): string[] => sent.filter((c) => c === PREVIEW || c === RUN).map((c) => `${c} was sent`);

/** No item's id in what a reader sees, no key, nothing of the prompt and no reason's name (rule 7). */
function idProblems(html: string): string[] {
  const visible = textOf(strip(html).replace(/<head\b[\s\S]*?<\/head>/, ""));
  const found = ALL_IDS.filter((id) => visible.includes(id)).map((id) => `the id ${id} is in the page's text`);
  const outsideHidden = strip(html).replace(/<input type="hidden"[^>]*>/g, "");
  for (const word of ["Entity types:", "Link types (a directed", "Properties a node may be required", "can_express", "$selected", "You turn an analyst's question", "sk-ospreyflow", "Bearer ", "could_not_express", "model_declined", "unresolved_reference", "condition_refused", "right_required", "node_id", "entity_type"]) {
    if (outsideHidden.includes(word)) found.push(`the page says ${word}`);
  }
  return found;
}

function structureProblems(html: string): string[] {
  const found: string[] = [];
  const hs = headings(mainOf(html));
  if (hs.filter((h) => h.level === 1).length !== 1) found.push("not one heading of the first level");
  hs.forEach((h, i) => {
    if (i > 0 && h.level > (hs[i - 1] as { level: number }).level + 1) found.push(`the heading ${h.text} skips a level`);
  });
  if (!/<body\b[^>]*>\s*<a [^>]*href="#main"/.test(strip(html))) found.push("the skip link is not first");
  for (const f of mainOf(html).matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const a = f[2] as string;
    if (/\stype="hidden"/.test(a)) continue;
    const id = attr(a, "id");
    if (id === undefined || !new RegExp(`<label[^>]* for="${id}"`).test(mainOf(html))) found.push(`the field ${attr(a, "name") ?? "?"} has no label`);
  }
  return found;
}

function scriptsOffProblems(html: string): string[] {
  const found: string[] = [];
  const body = strip(html);
  for (const s of body.matchAll(/<script\b([^>]*)>/g)) if (!/type="application\/json"/.test(s[1] as string)) found.push("a script");
  if (/\son[a-z]+="/.test(body)) found.push("an inline handler");
  if (/\sstyle="/.test(mainOf(html))) found.push("an inline style");
  if (/\stabindex="/.test(mainOf(html))) found.push("a tab order of its own");
  if (/<meta\s+http-equiv="refresh"/i.test(body)) found.push("a page that reloads itself");
  for (const f of mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    if (attr(f[1] as string, "method") === "post" && !/name="_csrf"/.test(f[2] as string)) found.push("a post form without the anti-forgery token");
  }
  return found;
}

function refusalProblems(refused: { status: number; text: string }, unknown: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (refused.status !== 404) found.push(`the refusal is a ${refused.status}`);
  if (withoutNonce(refused.text) !== withoutNonce(unknown.text)) found.push("the refusal is not the page of a path nothing serves");
  return found;
}

/** One thing changed in a real page, its anchor required to be there (rule 15: a plant whose anchor is missing proves nothing). */
function planted(html: string, old: string | RegExp, by: string): string {
  if (typeof old === "string" ? !html.includes(old) : !old.test(html)) throw new Error(`the plant's anchor ${String(old)} is not in the page`);
  return html.replace(old, by);
}

/** The fixture's answer to a call made straight to it, as the reader `key`. */
async function straight(key: string, body: unknown, caseId: string = CASE): Promise<Canned> {
  const token = bearer();
  const conduit = await patternsConduit({ world: patternsWorld(), tokens: { [token]: key } });
  servers.push(conduit);
  const res = await fetch(`${conduit.url}${R(caseId)}/patterns/ask`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as unknown };
}

// ------------------------------------------------------------------------------------------------ the cases

describe("asking in words", () => {
  it("PQ24: the form is offered above the pattern to a reader with ask_model, from the builder's own reads alone", async () => {
    const e = await world();
    const res = await getAs(e, builderOf());
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(formProblems(res.text)).toEqual([]);
    expect(mainText(res.text)).toContain("The model may take up to 15 minutes to answer. Keep this page open, and press Propose a pattern once.");
    expect(mainText(res.text)).toContain("At most 1,000 characters.");
  });

  it("PQ24: one POST .../patterns/ask of the question alone, trimmed; the proposal drawn into the forms with who proposed it, its words and its count", async () => {
    const e = await world();
    const res = await postAs(e, asking(`  ${LINES}  `));
    expect(res.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ASK, ...FRAME_READS]);
    expect(bodiesOf(e.conduit, ASK)).toEqual([{ question: LINES }]);
    expect(stateOf(res.text)).toEqual(drawn("analyst|lines"));
    expect(rowsOf(res.text)).toEqual(["a: an Endpoint, where name is “Northgate depot desk”", "b: an Endpoint, where name is “Harbour supplies desk”", "c: an Endpoint"]);
    expect(rowsOf(res.text, "pattern-links")).toEqual(["a to c: a is linked to c by Communicated with", "b to c: b is linked to c by Communicated with"]);
    expect(proposalProblems(res.text, W.countLines)).toEqual([]);
    expect(proposedOf(res.text)).toContain(W.explanation);
    // The question stays in its field, as the panel keeps it.
    expect(typedOf(res.text)).toBe(LINES);
    // The plant (the brief's case 1): the anti-forgery token sent on in the body is refused by the route (`extra="forbid"`), and by the
    // fixture; the page would draw no proposal from it.
    expect(await straight("analyst", { question: LINES, _csrf: "t" })).toEqual(WORLD.refusals.ask["unknown_key"]);
    const sent = await world({ answers_over: { ask: WORLD.refusals.ask["unknown_key"] as Canned } });
    const refused = await postAs(sent, asking(LINES));
    expect(refused.status).toBe(422);
    expect(errorsOf(refused.text)).toEqual([W.notAsIs]);
    expect(proposedOf(refused.text)).toBe("");
  });

  it("PQ25: nothing runs: no count and no run is sent, Run is not offered, until the person presses Count the matches", async () => {
    const e = await world();
    const res = await postAs(e, asking(LINES));
    expect(ranProblems(calls(e.conduit))).toEqual([]);
    expect(formNamed(res.text, "Run the pattern")).toBeUndefined();
    const count = formNamed(res.text, "Count the matches");
    expect(fieldOf(count, "pattern")).toBe(json(drawn("analyst|lines")));
    expect(proposalProblems(res.text, W.countLines)).toEqual([]);
    // The planted fault: a page that ran the proposal on arrival would have sent these.
    expect(ranProblems([...calls(e.conduit), PREVIEW, RUN])).toHaveLength(2);
  });

  it("PQ25: the count and the run are then GG4i1's own, counted first", async () => {
    // The proposal of open orders (the 1,000-character question): a count, then no run at 1,200.
    const e = await world();
    const proposed = await postAs(e, asking(question("long")));
    expect(proposed.status).toBe(200);
    const state = stateOf(proposed.text) as PatternBuilderState;
    e.conduit.calls.splice(0);
    const counted = await postAs(e, [["step", "count"], ["pattern", json(state)]]);
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW, ...FRAME_READS]);
    expect(textOf(/<p id="pattern-count"[^>]*>([\s\S]*?)<\/p>/.exec(mainOf(counted.text))?.[1] ?? "")).toBe("About 1,200 items: too many to show here. Add a condition or pin a part.");
    // The lines proposal, counted by the person: the preview's own count, the same as the route counted it for the proposal, and only
    // now is Run offered.
    const lines = await postAs(e, asking(LINES));
    expect(formNamed(lines.text, "Run the pattern")).toBeUndefined();
    e.conduit.calls.splice(0);
    const linesCounted = await postAs(e, [["step", "count"], ["pattern", json(stateOf(lines.text) as PatternBuilderState)]]);
    expect(calls(e.conduit)).toEqual([...FRAME, PREVIEW, ...FRAME_READS]);
    expect(textOf(/<p id="pattern-count"[^>]*>([\s\S]*?)<\/p>/.exec(mainOf(linesCounted.text))?.[1] ?? "")).toBe("About 5 items");
    expect(formNamed(linesCounted.text, "Run the pattern")).toBeDefined();
  });
});

describe("a new pattern", () => {
  it("PQ26: asked over a loaded pattern, the proposal carries no saved id, and Restore draws back what it replaced, once, asking nothing", async () => {
    const e = await world();
    const loaded = await getAs(e, `${builderOf()}&pattern=pat-common`);
    expect(loaded.status).toBe(200);
    const before = stateOf(loaded.text) as PatternBuilderState;
    expect(fieldOf(formNamed(loaded.text, "Count the matches"), "saved")).toBe("pat-common");
    e.conduit.calls.splice(0);
    const proposed = await postAs(e, asking(LINES, before, "pat-common"));
    expect(proposed.status).toBe(200);
    expect(formsOf(proposed.text).filter((f) => f.button !== W.restore).flatMap((f) => f.fields).some(([name]) => name === "saved")).toBe(false);
    const restore = formNamed(proposed.text, W.restore);
    expect(fieldOf(restore, "step")).toBe("restore");
    expect(fieldOf(restore, "pattern")).toBe(json(before));
    expect(fieldOf(restore, "saved")).toBe("pat-common");
    e.conduit.calls.splice(0);
    const restored = await postAs(e, (restore as { fields: [string, string][] }).fields.filter(([n]) => n !== "_csrf"));
    expect(restored.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(stateOf(restored.text)).toEqual(before);
    expect(fieldOf(formNamed(restored.text, "Count the matches"), "saved")).toBe("pat-common");
    expect(formNamed(restored.text, W.restore)).toBeUndefined();
    expect(proposedOf(restored.text)).toBe("");
  });

  it("PQ26: asked over an empty pattern there is nothing to restore", async () => {
    const e = await world();
    const proposed = await postAs(e, asking(LINES));
    expect(formNamed(proposed.text, W.restore)).toBeUndefined();
    const over = await postAs(e, asking(LINES, addVariableNode(createEmptyPattern(), "Person")));
    expect(fieldOf(formNamed(over.text, W.restore), "pattern")).toBe(json(addVariableNode(createEmptyPattern(), "Person")));
  });
});

describe("the count", () => {
  it("PQ27: about 5 items for an exact count, at least 10,000 items for a floor, never about 10,000", async () => {
    const e = await world();
    expect(proposalProblems((await postAs(e, asking(LINES))).text, W.countLines)).toEqual([]);
    const floor = await postAs(e, asking(question("orders")));
    expect(floor.status).toBe(200);
    expect(proposalProblems(floor.text, W.countFloor)).toEqual([]);
    expect(proposedOf(floor.text)).not.toMatch(/about 10,000/i);
    // The plant: a floor said as exact fails the same check.
    expect(proposalProblems(planted(floor.text, "at least 10,000 items", "10,000 items"), W.countFloor)).not.toEqual([]);
  });
});

describe("refusals", () => {
  it("PQ28: could_not_express is said for its reason in the page's words, the question kept and the pattern as it was, a 422", async () => {
    const e = await world();
    const before = addVariableNode(createEmptyPattern(), "Person");
    for (const [name, words] of [
      ["declined", `${W.couldNot} ${((WORLD.refusals.ask["declined"] as Canned).body as Json)["detail"] as string}`],
      ["selected", `${W.couldNot} ${((WORLD.refusals.ask["selected"] as Canned).body as Json)["detail"] as string}`],
      ["sensitive", `${W.couldNot} ${W.conditionRefused}`],
    ] as const) {
      e.conduit.calls.splice(0);
      const res = await postAs(e, asking(question(name), before));
      expect(res.status, name).toBe(422);
      expect(errorsOf(res.text), name).toEqual([words]);
      expect(errorLinks(res.text), name).toEqual(["#ask-question"]);
      expect(typedOf(res.text), name).toBe(question(name));
      expect(stateOf(res.text), name).toEqual(before);
      expect(proposedOf(res.text), name).toBe("");
      expect(ranProblems(calls(e.conduit)), name).toEqual([]);
    }
  });

  it("PQ28: a refusal of the model's side in the Conduit's own words at its status; no answer, a fault or a proposal it cannot draw, a 502", async () => {
    const bound = { status: 504, body: { error: "model_engine_refused", detail: "This deployment's own model did not answer within its bound (900 seconds). Try again later, or choose another engine." } };
    const limited = { status: 429, body: { error: "model_limit_reached", detail: "This case has reached its model limit for today." } };
    for (const canned of [bound, limited]) {
      const e = await world({ answers_over: { ask: canned } });
      const res = await postAs(e, asking(LINES));
      expect(res.status).toBe(canned.status);
      expect(errorsOf(res.text)).toEqual([canned.body.detail]);
      expect(typedOf(res.text)).toBe(LINES);
    }
    const unknownType = { ...proposalOf("analyst|lines"), pattern: { nodes: [{ var: "a", entity_type: "Supplier", node_id: null, where: {} }], edges: [], limit: 1000 } };
    const missing = Object.fromEntries(Object.entries(proposalOf("analyst|lines")).filter(([k]) => k !== "is_floor"));
    for (const [options, words] of [
      [{ no_answer: ["ask"] as Route[] }, W.noProposal],
      [{ answers_over: { ask: { status: 500, body: "Internal Server Error" } } }, W.noProposal],
      [{ answers_over: { ask: { status: 200, body: unknownType } } }, W.undrawable],
      [{ answers_over: { ask: { status: 200, body: missing } } }, W.undrawable],
      [{ answers_over: { ask: { status: 200, body: "not a proposal" } } }, W.undrawable],
    ] as [WorldOptions, string][]) {
      const e = await world(options);
      const before = addVariableNode(createEmptyPattern(), "Person");
      const res = await postAs(e, asking(LINES, before));
      expect(res.status, words).toBe(502);
      expect(errorsOf(res.text), words).toEqual([words]);
      expect(stateOf(res.text), words).toEqual(before);
      expect(proposedOf(res.text), words).toBe("");
      expect(ranProblems(calls(e.conduit)), words).toEqual([]);
    }
  });

  it("PQ29: an empty question, spaces alone or 1,001 characters is said against the field and nothing is sent; 1,000 are sent", async () => {
    const e = await world();
    for (const [typed, words] of [
      ["", W.enterQuestion],
      ["   ", W.enterQuestion],
      ["a".repeat(1001), W.tooLong],
      ["😀".repeat(1001), W.tooLong],
    ] as const) {
      e.conduit.calls.splice(0);
      const res = await postAs(e, asking(typed));
      expect(res.status, words).toBe(422);
      expect(errorsOf(res.text), words).toEqual([words]);
      expect(errorLinks(res.text), words).toEqual(["#ask-question"]);
      expect(typedOf(res.text), words).toBe(typed);
      expect(calls(e.conduit), words).toEqual(FRAME);
    }
    e.conduit.calls.splice(0);
    expect((await postAs(e, asking(question("long")))).status).toBe(200);
    expect(bodiesOf(e.conduit, ASK)).toEqual([{ question: question("long") }]);
    // Counted as the route counts, by code point: 1,000 four-byte characters (2,000 of JavaScript's) are sent, not cut.
    e.conduit.calls.splice(0);
    await postAs(e, asking("😀".repeat(1000)));
    expect(bodiesOf(e.conduit, ASK)).toEqual([{ question: "😀".repeat(1000) }]);
  });
});

describe("who may ask", () => {
  it("PQ30: a reader without ask_model is offered no form; their hand post is the route's 403, said in words, nothing drawn of a proposal", async () => {
    const e = await world({ reader: "engineer" });
    const page = await getAs(e, builderOf());
    expect(page.status).toBe(200);
    expect(calls(e.conduit)).toEqual([...FRAME, ...FRAME_READS]);
    expect(formNamed(page.text, W.propose)).toBeUndefined();
    expect(mainText(page.text)).not.toContain(W.heading);
    e.conduit.calls.splice(0);
    const res = await postAs(e, asking(LINES));
    expect(calls(e.conduit)).toEqual([...FRAME, ASK]);
    expect(res.status).toBe(403);
    expect(errorsOf(res.text)).toEqual([W.needRight]);
    expect(proposedOf(res.text)).toBe("");
    expect(stateOf(res.text)).toEqual(createEmptyPattern());
    // A reader without even the right to investigate is not shown the builder at all: the 404 page, nothing asked.
    const none = await world({ reader: "no-right" });
    const unknown = await getAs(none, NOWHERE);
    none.conduit.calls.splice(0);
    expect(refusalProblems(await postAs(none, asking(LINES)), unknown)).toEqual([]);
    expect(calls(none.conduit)).not.toContain(ASK);
  });

  it("PQ31: another unit's case, one at no level and one that does not exist are the 404 page; the route's own 404 is never passed through", async () => {
    for (const [reader, caseId] of [["unshared", CASE], ["elsewhere", CASE], ["analyst", "c-no-such-case"]] as const) {
      const e = await world({ reader });
      const unknown = await getAs(e, NOWHERE);
      e.conduit.calls.splice(0);
      const res = await postAs(e, asking(LINES), builderOf(caseId));
      expect(refusalProblems(res, unknown), `${reader} ${caseId}`).toEqual([]);
      expect(calls(e.conduit), `${reader} ${caseId}`).not.toContain(`POST ${R(caseId)}/patterns/ask`);
    }
    const gone = await world({ answers_over: { ask: WORLD.refusals.ask["no_case"] as Canned } });
    const unknown = await getAs(gone, NOWHERE);
    expect(refusalProblems(await postAs(gone, asking(LINES)), unknown)).toEqual([]);
    // A Viewer may ask, as the route lets them.
    const viewer = await world({ reader: "viewer" });
    const res = await postAs(viewer, asking(LINES));
    expect(res.status).toBe(200);
    expect(stateOf(res.text)).toEqual(drawn("viewer|lines"));
  });

  it("PQ32: no selection is sent, so a proposal that refers to one is the route's refusal; an answer that pins a node anyway shows no id", async () => {
    const e = await world();
    const refused = await postAs(e, asking(question("selected")));
    expect(errorsOf(refused.text)).toEqual([`${W.couldNot} The question refers to a selected item and none is selected that this case can use.`]);
    const pinnedBody = structuredClone(proposalOf("analyst|lines"));
    ((pinnedBody["pattern"] as WirePattern).nodes[0] as { node_id?: string | null }).node_id = "n-bonded";
    const pinned = await world({ answers_over: { ask: { status: 200, body: pinnedBody } } });
    const res = await postAs(pinned, asking(LINES));
    expect(res.status).toBe(200);
    expect(rowsOf(res.text)[0]).toBe("a: an Endpoint you cannot see now, pinned, where name is “Northgate depot desk”");
    expect(idProblems(res.text)).toEqual([]);
    const state = stateOf(res.text) as PatternBuilderState;
    expect(state.nodes[0]).toEqual({ var: "a", entityType: "Endpoint", pinnedNodeId: "n-bonded", pinnedLabel: null, where: { name: "Northgate depot desk" } });
    // The plant: the shared reader's own label for a pinned part ("Endpoint · n-bonded") drawn as the page's words.
    expect(idProblems(planted(res.text, "an Endpoint you cannot see now, pinned", "the Endpoint “Endpoint · n-bonded”, pinned"))).not.toEqual([]);
  });
});

describe("the long call", () => {
  it("PQ33: the ask has GA1b's own signal, 16 minutes, not the upstream setting's: the page waits, then says the deadline in its words", async () => {
    const e = await world({ silent: ["ask"], upstreamTimeoutSeconds: 1 });
    const pending = postAs(e, asking(LINES)).then((res) => res);
    await vi.waitFor(() => expect(calls(e.conduit)).toContain(ASK), { timeout: 5000 });
    expect(e.deadlines.map((d) => d.ms)).toEqual([MODEL_DEADLINE_MS]);
    expect(MODEL_DEADLINE_MS).toBe(16 * 60 * 1000);
    // The upstream setting (1 second) does not cut it.
    expect(await within(pending, 1500)).toBe("pending");
    e.deadlines[0]?.controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
    const res = await pending;
    expect(res.status).toBe(504);
    expect(errorsOf(res.text)).toEqual([MODEL_DEADLINE_WORDS]);
    expect(typedOf(res.text)).toBe(LINES);
    expect(scriptsOffProblems(res.text)).toEqual([]);
  }, 30_000);

  it("PQ33: an answer slower than the upstream setting's bound is waited for and drawn, on the page's own clock", async () => {
    const e = await world({ slow: { ask: 1600 }, upstreamTimeoutSeconds: 1, realClock: true });
    const res = await postAs(e, asking(LINES));
    expect(res.status).toBe(200);
    expect(stateOf(res.text)).toEqual(drawn("analyst|lines"));
    // The plant: the same slow answer on the upstream setting's bound (a count, which keeps it) is cut, as the ask would be without
    // its own signal.
    const count = await world({ slow: { preview: 1600 }, upstreamTimeoutSeconds: 1, realClock: true });
    const cut = await postAs(count, [["step", "count"], ["pattern", json(drawn("analyst|lines"))]]);
    expect(cut.status).toBe(502);
  }, 30_000);
});

describe("what the page shows", () => {
  it("PQ34: no item's id, no key, nothing of the prompt and no reason's name in any state of the ask; the engine's and model's names alone", async () => {
    const e = await world();
    const states = [
      (await getAs(e, builderOf())).text,
      (await postAs(e, asking(LINES))).text,
      (await postAs(e, asking(question("declined")))).text,
      (await postAs(e, asking(question("sensitive")))).text,
      (await postAs(e, asking(""))).text,
    ];
    for (const html of states) expect(idProblems(html)).toEqual([]);
    expect(mainText(states[1] as string)).toContain("this deployment's own model, local-model");
    // The plant: the prompt echoed.
    expect(idProblems(planted(states[1] as string, "</main>", "<p>Entity types: - Endpoint</p></main>"))).not.toEqual([]);
  });

  it("PQ35: every state of the ask is whole in structure and needs no script; the ask's two ids are offered and proved by keys", async () => {
    const e = await world();
    const proposed = await postAs(e, asking(LINES, addVariableNode(createEmptyPattern(), "Person")));
    for (const html of [(await getAs(e, builderOf())).text, proposed.text, (await postAs(e, asking(""))).text, (await postAs(e, asking(question("declined")))).text]) {
      expect(structureProblems(html)).toEqual([]);
      expect(scriptsOffProblems(html)).toEqual([]);
    }
    expect(headings(mainOf(proposed.text)).find((h) => h.text === "The pattern")?.id).toBe("pattern-heading");
    expect([...OFFERED_PATTERN_ACTIONS]).toEqual(expect.arrayContaining(["ask-to-search-propose-pattern", "restore-the-previous-pattern-after-ask"]));
    expect((NOT_OFFERED_PATTERN_ACTIONS as Record<string, string>)["choose-the-ask-to-search-engine-by-keyboard"]).toBe("a later part: choosing the engine");
    expect([...OFFERED_PATTERN_ACTIONS, ...Object.keys(NOT_OFFERED_PATTERN_ACTIONS)].sort()).toEqual([...QUERY_BUILDER_ACTIONS].sort());
    const spec = read(PAGES_DIR, "test", "govuk", "keyboard", "patterns.spec.ts");
    for (const id of ["ask-to-search-propose-pattern", "restore-the-previous-pattern-after-ask"]) expect(spec.match(new RegExp(`registerCovered\\("QUERY_BUILDER_ACTIONS", "${id}"\\)`, "g")), id).toHaveLength(1);
    expect(read(PAGES_DIR, "test", "govuk", "scripts-off", "patterns.spec.ts")).toContain(W.propose);
  });
});

describe("the fixture", () => {
  it("PQ36: the fixture refuses as the route does, in its order: the right, the case, the body, then the model's answer", async () => {
    const refused = WORLD.refusals.ask;
    expect(await straight("no-right", { question: LINES })).toEqual(refused["no_right"]);
    expect(await straight("no-right", { question: LINES }, "c-no-such-case")).toEqual(refused["no_right_no_case"]);
    expect(await straight("engineer", { question: "" })).toEqual(refused["engineer_blank"]);
    expect(await straight("unshared", { question: LINES })).toEqual(refused["unshared"]);
    expect(await straight("analyst", { question: "" }, "c-no-such-case")).toEqual(refused["no_case_blank"]);
    expect(await straight("analyst", { question: "" })).toEqual(refused["blank"]);
    expect(await straight("analyst", { question: "   " })).toEqual(refused["spaces"]);
    expect(await straight("analyst", { question: "x".repeat(1001) })).toEqual(refused["too_long"]);
    expect(await straight("analyst", { question: LINES, _csrf: "t" })).toEqual(refused["unknown_key"]);
    expect(await straight("analyst", { question: question("declined") })).toEqual(refused["declined"]);
    expect(await straight("viewer", { question: LINES })).toEqual({ status: 200, body: proposalOf("viewer|lines") });
    // The right before the case, and the case before the body, are the route's own (the scenario test runs it).
    expect((refused["no_right_no_case"] as Canned).status).toBe(403);
    expect((refused["no_case_blank"] as Canned).status).toBe(404);
    // The page reads the status first: a typed refusal is a 422 whose body names `could_not_express`.
    expect(refused["declined"]).toMatchObject({ status: 422, body: { error: "could_not_express", reason: "model_declined" } });
    const words = read(PAGES_DIR, "server", "views", "patternsWords.ts");
    expect(words).toContain('AskToSearchRequest: { sent: ["question"], left: ["selected_node_ids", "engine"] }');
    expect(words).toContain('PatternProposal: { drawn: ["pattern", "explanation", "estimated_count", "is_floor", "engine", "model"], checked: [], left: [] }');
    expect(words).toContain('CouldNotExpressBody: { drawn: ["reason"], checked: ["error"], left: ["detail"] }');
  });

  it("PQ36: the fixture refuses a question of 1,001 characters (the plant: one that took it would answer 200)", async () => {
    const answer = await straight("analyst", { question: "y".repeat(1001) });
    expect(answer.status).toBe(422);
    expect(answer.status).not.toBe(200);
  });
});

describe("each check is red with one thing changed", () => {
  it("PQ37: the checks fail for a form not above the pattern, a proposal confirmed, a run sent, an id printed and a script", async () => {
    const e = await world();
    const page = (await getAs(e, builderOf())).text;
    const proposed = (await postAs(e, asking(LINES))).text;
    expect(formProblems(page)).toEqual([]);
    expect(formProblems(planted(page, '<h2 id="pattern-heading">', '<h2 id="moved">'))).not.toEqual([]);
    expect(formProblems(planted(page, `${builderOf()}#pattern-heading`, builderOf()))).not.toEqual([]);
    expect(proposalProblems(planted(proposed, "</main>", "<p>Confirmed by the model.</p></main>"), W.countLines)).not.toEqual([]);
    expect(proposalProblems(planted(proposed, /<p>Proposed by [^<]*<\/p>/, ""), W.countLines)).not.toEqual([]);
    expect(ranProblems([...FRAME, ASK, PREVIEW])).not.toEqual([]);
    expect(idProblems(planted(proposed, "</main>", "<p>n-dock</p></main>"))).not.toEqual([]);
    expect(idProblems(planted(proposed, "</main>", "<p>could_not_express</p></main>"))).not.toEqual([]);
    expect(scriptsOffProblems(planted(proposed, "</main>", "<script>1</script></main>"))).not.toEqual([]);
    expect(scriptsOffProblems(planted(proposed, "<head>", '<head><meta http-equiv="refresh" content="5">'))).not.toEqual([]);
    expect(structureProblems(planted(proposed, 'for="ask-question"', 'for="elsewhere"'))).not.toEqual([]);
  });
});

describe("the Ask page", () => {
  it("AC58: the Ask & Chat page offers no Propose a pattern and sends no POST .../patterns/ask; the query builder's page offers it", async () => {
    const token = bearer();
    const conduit = await askConduit({ readers: [{ token, key: "senior" }] });
    servers.push(conduit);
    const app = appFor(token, conduit.url);
    const { cookie } = await signedIn(app);
    const page = await request(app).get("/cases/ask?case=c-harbour").set("Cookie", cookie);
    expect(page.status).toBe(200);
    expect(mainText(page.text)).toContain("Ask a question");
    expect(mainText(page.text)).not.toContain(W.propose);
    expect(conduit.calls.map((c) => c.url).some((url) => url.includes("patterns"))).toBe(false);
    const e = await world();
    expect(formProblems((await getAs(e, builderOf())).text)).toEqual([]);
  });
});
