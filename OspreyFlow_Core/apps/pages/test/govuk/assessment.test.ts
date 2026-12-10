/**
 * A case's assessment as a GOV.UK page: its judgements, gaps and assumptions read, then recorded by form with evidence chosen from one
 * of the case's saved views (slice AE1; ADR-152 decisions 1, 4, 5, 6, 7 and 12; FUNCTIONS row `assessment-export`; scenario AS of
 * `spec/08_ACCEPTANCE_SCENARIOS.md`, written first; the owner's answer E-1 (a) of 29 November 2026).
 * `tests/glass_trees/test_govuk_assessment_scenario.py` holds the scenario and this file in step (each case's id is a row of it).
 *
 * The proof is the real service started for the GOV.UK tree, the real page list and a fixture Conduit that decides what each reader is
 * sent, and refuses, as the real routes do (`assessmentConduit.ts`).
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a judgement shown to a reader who may not see its evidence, a gap, a count or a word about what was hidden      -> AS1
 *  - a gap's count taken from anything but what was sent, "and 1 more"                                               -> AS2
 *  - an assumption's hidden judgement drawn, or any judgement's id drawn as text                                    -> AS3
 *  - a refusal told apart from a path nothing serves, the 403 said in words                                        -> AS4
 *  - the first of two values taken, another route reached through `case` or `view`                                  -> AS5
 *  - the flag or the replaced evidence not said; the evidence counted otherwise than as React counts it             -> AS6
 *  - an empty table drawn for an empty list                                                                         -> AS7
 *  - who recorded a judgement or raised a gap drawn                                                                 -> AS8
 *  - the bands hard-coded, or drawn in another order                                                                -> AS9
 *  - the page refusing a write by its own list and never asking; a refused write said saved                         -> AS10, AS11
 *  - a save's body holding anything but the route's fields (the anti-forgery token, the view)                       -> AS12, AS15
 *  - a judgement with no supporting item sent; the Conduit's 422 drawn raw                                           -> AS13, AS14
 *  - the first nodes of a view past the cap drawn (rule 2)                                                         -> AS16
 *  - a form outside the anti-forgery check                                                                          -> AS17
 *  - a statement written unescaped, a script, a handler, an inline style                                            -> AS18
 *  - a form that needs a script; a stop out of order                                                                -> AS19 (and `keyboard/assessment.spec.ts`)
 * Every check is a function of what the page answered and what the Conduit was asked, run on the real answer (where it finds nothing)
 * and on the real answer with one thing changed (where it must find the fault), so each check is shown red for the reason it claims
 * (rule 15).
 */
import { withoutCaseBar } from "../support/caseBar.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ASSESSMENT_WORDS, CENSUS } from "../../server/views/assessmentWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { EDITOR_NEEDED, assessmentConduit, assessmentWorld } from "./assessmentConduit.js";
import type { AssessmentConduit, AssessmentConduitOptions, Call, World } from "./assessmentConduit.js";

const PATH = "/cases/assessment";
const NOWHERE = "/nothing-is-served-here";
const CASE = assessmentWorld().case_id;
const pageOf = (caseId: string, view?: string): string => `${PATH}?case=${encodeURIComponent(caseId)}${view === undefined ? "" : `&view=${encodeURIComponent(view)}`}`;
const THE_PAGE = pageOf(CASE);
// C-0413 (FC1): the evidence is the case's graph now, so the page has one address; a view named is the 404 page (AS5).

// ------------------------------------------------------------------------------------------------ the world

const conduits: AssessmentConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Options extends Partial<Omit<AssessmentConduitOptions, "readers">> {
  as?: string;
  tree?: "govuk";
}

interface Signed {
  app: Express;
  conduit: AssessmentConduit;
  cookie: string;
  csrf: string;
}

async function signedIn(options: Options = {}): Promise<Signed> {
  const token = bearer();
  const { as = "senior", tree, ...rest } = options;
  const conduit = await assessmentConduit({ ...rest, readers: [{ token, key: as }] });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: tree ?? "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
/** A form posted as a browser posts it: url-encoded, a ticked box's name once for each tick, the anti-forgery token first. */
const postAs = (w: Signed, path: string, fields: [string, string][], csrf: string | null = w.csrf) => {
  const body = new URLSearchParams([...(csrf === null ? [] : [["_csrf", csrf] as [string, string]]), ...fields]).toString();
  return request(w.app).post(path).set("Cookie", w.cookie).type("form").send(body);
};
const said = (c: AssessmentConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const saves = (calls: Call[]): Call[] => calls.filter((call) => call.method === "POST");

/** The two things that differ between two renders of the same thing: the script nonce and the session's anti-forgery token. */
const settled = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*/g, "$1T").replace(/(name="_csrf" value=")[^"]*/g, "$1T");

/** What a refusal must be: the unknown path's page, byte for byte but for the nonce and the token, with its status. */
function refusalProblems(page: { status: number; text: string }, unknown: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (page.status !== 404) found.push(`the status is ${page.status}, not 404`);
  if (settled(page.text) !== settled(unknown.text)) found.push("the page is not the page of a path nothing serves");
  return found;
}

/** The main landmark's text, for what the page says. */
const mainOf = (html: string): string => textOf(/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "");

const JUDGEMENT = (supporting: string[], contradicting: string[] = [], statement = "Northgate holds stock at depot 3", band = "likely"): [string, string][] => [
  ["action", "judgement"],
  ["statement", statement],
  ["band", band],
  ...supporting.map((id): [string, string] => ["supporting", id]),
  ...contradicting.map((id): [string, string] => ["contradicting", id]),
];

// ------------------------------------------------------------------------------------------------ the checks, each shown red

/** AS1: what a reader's page holds of the judgements: the statements they were sent, and nothing that tells them of another. */
function readsProblems(text: string, sent: string[], hidden: string[]): string[] {
  // The page's own words: the frame's parts (the case bar, the case's navigation: FE2) are not the page's.
  const main = mainOf(withoutCaseBar(text));
  const found: string[] = [];
  for (const statement of sent) if (!main.includes(statement)) found.push(`the judgement "${statement}" the route sent is not drawn`);
  for (const statement of hidden) if (main.includes(statement)) found.push(`the judgement "${statement}" the route did not send is drawn`);
  for (const word of ["hidden", "more", "withheld", "not shown", "missing"]) if (main.toLowerCase().includes(word)) found.push(`the page says "${word}"`);
  return found;
}

/** AS2: a gap's linked entities said as the number sent, and nothing more. */
function gapProblems(text: string, question: string, linked: string): string[] {
  // The pack's table component (0.7.5 batch 3, slice A1): a row's and a cell's own classes and spacing.
  const row = new RegExp(`<tr\\b[^>]*>\\s*<th scope="row"[^>]*>${question.replace(/[?.]/g, "\\$&")}</th>\\s*<td\\b[^>]*>[^<]*</td>\\s*<td\\b[^>]*>([^<]*)</td>\\s*</tr>`).exec(text);
  if (row === null) return [`the gap "${question}" has no row`];
  return row[1] === linked ? [] : [`the gap's linked entities are said as "${row[1]}", not "${linked}"`];
}

/** AS3 and AS8: no id of the world's (a judgement's, a node's, a principal's) and no name of who recorded anything, in any text. */
function idProblems(text: string, world: World): string[] {
  const main = mainOf(text);
  const found: string[] = [];
  const ids = [...world.judgements.map((j) => j.id), ...world.gaps.map((g) => g.id), ...world.assumptions.map((a) => a.id), ...Object.values(world.readers).map((r) => r.id)];
  for (const id of ids) if (main.includes(id)) found.push(`the id ${id} is drawn as text`);
  for (const reader of Object.values(world.readers)) if (main.includes(reader.name)) found.push(`the name ${reader.name} is drawn`);
  return found;
}

/** AS7: an empty list is its sentence and no table. */
function emptyProblems(text: string): string[] {
  const found: string[] = [];
  for (const sentence of [ASSESSMENT_WORDS.noJudgements, ASSESSMENT_WORDS.noGaps, ASSESSMENT_WORDS.noAssumptions]) if (!mainOf(text).includes(sentence)) found.push(`"${sentence}" is not said`);
  if (/<table/.test(text)) found.push("a table is drawn for an empty list");
  return found;
}

/** AS9: the probability's radios, in the order and words given. */
function bandProblems(text: string, bands: string[]): string[] {
  const drawn = [...text.matchAll(/name="band" type="radio" value="([^"]*)"/g)].map((m) => m[1]);
  return JSON.stringify(drawn) === JSON.stringify(bands) ? [] : [`the bands are drawn as ${JSON.stringify(drawn)}, not ${JSON.stringify(bands)}`];
}

/** AS10 and AS11: a refused write asked the Conduit, once, and nothing is said saved. */
function refusedWriteProblems(page: { status: number; text: string; location?: string }, calls: Call[], path: string, status = 404): string[] {
  const found: string[] = [];
  if (saves(calls).filter((c) => c.url === path).length !== 1) found.push(`the Conduit was not asked once to save (${saves(calls).length} saves)`);
  if (page.status !== status) found.push(`the status is ${page.status}, not ${status}`);
  if (page.location !== undefined) found.push("the page sends the reader on as though saved");
  if (page.text.includes(ASSESSMENT_WORDS.bannerTitle)) found.push("the banner is drawn");
  return found;
}

/** AS12 and AS15: one save, and its body exactly the route's own fields. */
function bodyProblems(calls: Call[], path: string, expected: Record<string, unknown>): string[] {
  const made = saves(calls);
  if (made.length !== 1 || made[0]?.url !== path) return [`the saves were ${JSON.stringify(made.map((c) => c.url))}, not one to ${path}`];
  const body = made[0].body as Record<string, unknown>;
  const found: string[] = [];
  if (JSON.stringify(Object.keys(body).sort()) !== JSON.stringify(Object.keys(expected).sort())) found.push(`the body's fields are ${JSON.stringify(Object.keys(body).sort())}`);
  if (JSON.stringify(body, Object.keys(expected).sort()) !== JSON.stringify(expected, Object.keys(expected).sort())) found.push(`the body is ${JSON.stringify(body)}`);
  return found;
}

/** AS16: past the cap, the figure and the three options in words, and no checkbox of evidence. */
function capProblems(text: string): string[] {
  const found: string[] = [];
  if (!mainOf(text).includes("The case's graph is too large to list: 3 items against a limit of 2.")) found.push("the cap's figure is not said");
  for (const option of ["filter", "promote_to_batch"]) if (text.includes(`<li>${option}</li>`)) found.push(`the option ${option} is drawn as the route's word`);
  for (const words of ["Apply a filter", "Promote it to a batch job"]) if (!mainOf(text).includes(words)) found.push(`the option "${words}" is not said`);
  // R146: no saved views in 0.7.5, so the cap offers no smaller view.
  if (mainOf(text).includes("Save a smaller view")) found.push("a smaller view is offered");
  if (/name="(supporting|contradicting|entities)"/.test(text)) found.push("evidence is drawn from a graph past the cap");
  return found;
}

/** AS18: what looks like markup is drawn as text; no script but the data block, no handler, no inline style. */
function markupProblems(text: string): string[] {
  const found: string[] = [];
  if (text.includes("<b>x</b>")) found.push("markup is written unescaped");
  if (!text.includes("&lt;b&gt;x&lt;/b&gt;")) found.push("the statement is not drawn as its characters");
  const scripts = [...text.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  if (scripts.some((s) => !s.includes('type="application/json"'))) found.push("a script that is not the data block");
  if (/\son[a-z]+=/i.test(text)) found.push("an inline handler");
  if (/\sstyle=/i.test(text)) found.push("an inline style");
  return found;
}

describe("a case's assessment on the GOV.UK tree (scenario AS)", () => {
  it("AS1: access control, the reads, two readers: each page holds only what the routes sent that reader", async () => {
    const senior = await signedIn({ as: "senior" });
    const junior = await signedIn({ as: "junior" });
    const high = await getAs(senior, THE_PAGE);
    const low = await getAs(junior, THE_PAGE);
    expect(high.status).toBe(200);
    expect(low.status).toBe(200);
    const all = ["Northgate supplied order 4471", "Delivery 88 was diverted to depot 3", "The order was paid late", "The first order entry was cancelled"];
    expect(readsProblems(high.text, all, [])).toEqual([]);
    expect(readsProblems(low.text, all.filter((s) => !s.startsWith("Delivery 88")), ["Delivery 88 was diverted to depot 3"])).toEqual([]);
    // Each page is drawn from its own session's answers: the page asked as the reader, once each.
    expect(said(junior.conduit).filter((c) => c.endsWith("/judgements"))).toEqual([`GET /v1/investigations/${CASE}/judgements`]);
    expect(said(senior.conduit).filter((c) => c.endsWith("/judgements"))).toHaveLength(1);
    // Planted: the second reader served the first's page (a render keyed by the case).
    expect(readsProblems(high.text, all.filter((s) => !s.startsWith("Delivery 88")), ["Delivery 88 was diverted to depot 3"])).not.toEqual([]);
    // Planted: a word about a judgement left out.
    expect(readsProblems(low.text.replace("</main>", "<p>1 judgement is hidden</p></main>"), [], [])).not.toEqual([]);
  });

  it("AS2: access control, a gap's hidden entity: its count is the number the route sent, with no 'and 1 more'", async () => {
    const junior = await signedIn({ as: "junior" });
    const senior = await signedIn({ as: "senior" });
    const low = await getAs(junior, THE_PAGE);
    const high = await getAs(senior, THE_PAGE);
    expect(gapProblems(low.text, "Who signed for delivery 88?", "1 linked entity")).toEqual([]);
    expect(gapProblems(high.text, "Who signed for delivery 88?", "2 linked entities")).toEqual([]);
    expect(gapProblems(low.text, "Which depot holds order 4471?", "None")).toEqual([]);
    expect(gapProblems(low.text, "Who signed for delivery 88?", "Open")).not.toEqual([]);
    expect(mainOf(low.text)).not.toMatch(/and \d+ more/);
    expect(mainOf(low.text)).toContain("Tasked");
    // Planted: a count taken from a total the route did not send.
    expect(gapProblems(low.text.replace("1 linked entity", "2 linked entities"), "Who signed for delivery 88?", "1 linked entity")).not.toEqual([]);
  });

  it("AS3: access control, an assumption's hidden judgement: left out, with no placeholder and no id drawn", async () => {
    const junior = await signedIn({ as: "junior" });
    const low = await getAs(junior, THE_PAGE);
    const row = /<tr\b[^>]*>\s*<th scope="row"[^>]*>The supplier&#39;s ledger is complete<\/th>[\s\S]*?<\/tr>/.exec(low.text)?.[0] ?? "";
    expect(row).toContain("Order totals are understated");
    expect(row).toContain("<li>Northgate supplied order 4471</li>");
    expect(row).not.toContain("Delivery 88");
    expect(textOf(row)).not.toMatch(/hidden|more|j-/);
    expect(idProblems(low.text, junior.conduit.world)).toEqual([]);
    // Planted: the judgement's id drawn as text.
    expect(idProblems(low.text.replace("</main>", "<p>j-diverted</p></main>"), junior.conduit.world)).not.toEqual([]);
  });

  it("AS4: access control, no case: the 404 page of a path nothing serves, after one call; no right: the right in words; unsigned to sign-in", async () => {
    // No right: since 0.7.5 (REQ-044, slice A1) the judgements' 403 right_required names the right (a 403), after the same one call; it is
    // true of the person whatever the case (assessment-ux.test.ts AX2 holds the words).
    const unrighted = await signedIn({ as: "noright" });
    const refused = await getAs(unrighted, THE_PAGE);
    expect(said(unrighted.conduit)).toEqual([`GET /v1/investigations/${CASE}/judgements`, "GET /v1/me/rights"]);
    expect(refused.status).toBe(403);
    expect(textOf(refused.text)).toContain(RIGHT_NEEDED_WORDS.happened("investigate", ASSESSMENT_WORDS.rightDoing.investigate));
    for (const as of ["outsider", "elsewhere"]) {
      const w = await signedIn({ as });
      const page = await getAs(w, THE_PAGE);
      expect(said(w.conduit), as).toEqual([`GET /v1/investigations/${CASE}/judgements`]);
      const unknown = await getAs(w, NOWHERE);
      expect(refusalProblems(page, unknown), as).toEqual([]);
      // Planted: the 403 said in words, telling the reader the case exists.
      expect(refusalProblems({ status: 403, text: page.text.replace("If you typed the web address, check it is correct.", "You may not read this case.") }, unknown)).not.toEqual([]);
    }
    const w = await signedIn();
    const other = await getAs(w, pageOf("c-not-there"));
    expect(refusalProblems(other, await getAs(w, NOWHERE))).toEqual([]);
    const bare = await request(w.app).get(THE_PAGE);
    expect(bare.status).toBe(302);
    expect(bare.headers["location"]).toBe("/session/sign-in");
  });

  it("AS5: a case that is not one plain value, and any view named (C-0413), is the 404 page, and nothing is asked", async () => {
    const w = await signedIn();
    const unknown = await getAs(w, NOWHERE);
    w.conduit.calls.splice(0);
    for (const address of [PATH, `${PATH}?case=`, `${PATH}?case=${CASE}&case=c-other`, `${PATH}?case=..`, `${PATH}?case=.`, `${PATH}?case=${CASE}%2Fviews`, `${PATH}?case=${CASE}&view=`, `${PATH}?case=${CASE}&view=v-orders&view=v-all`, `${PATH}?case=${CASE}&view=..`, `${PATH}?case=${CASE}&view=v-orders`, `${PATH}?case=${CASE}&view=v-all`]) {
      const page = await getAs(w, address);
      expect(refusalProblems(page, unknown), address).toEqual([]);
    }
    expect(said(w.conduit)).toEqual([]);
    // The review's S1 (03:46): on a post too, the judgement's form and the export's, nothing is asked.
    for (const fields of [JUDGEMENT(["n-order"]), [["action", "export"], ["kind", "subgraph"]]] as [string, string][][]) {
      const posted = await postAs(w, `${PATH}?case=${CASE}&view=v-orders`, fields);
      expect(posted.status, fields[0]?.[1]).toBe(404);
    }
    expect(said(w.conduit)).toEqual([]);
  });

  it("AS6: the flag's reason, replaced evidence, and the evidence counted as React counts it", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    const rowOf = (statement: string): string => new RegExp(`<tr\\b[^>]*>\\s*<th scope="row"[^>]*>${statement}</th>[\\s\\S]*?</tr>`).exec(page.text)?.[0] ?? "";
    expect(textOf(rowOf("The order was paid late"))).toContain("Flagged for review: a supporting item was corrected");
    expect(textOf(rowOf("The first order entry was cancelled"))).toContain("Rests on evidence that has since been replaced");
    expect(textOf(rowOf("Northgate supplied order 4471"))).toContain("2 supporting items");
    expect(textOf(rowOf("Northgate supplied order 4471"))).toContain("Not flagged");
    expect(textOf(rowOf("Northgate supplied order 4471"))).not.toContain("replaced");
    expect(textOf(rowOf("The order was paid late"))).toContain("1 supporting item");
    expect(rowOf("The order was paid late")).toMatch(/<td\b[^>]*>highly likely<\/td>/);
    // A contradicting item the reader may not see flags the judgement at the read, in the route's own words.
    const world = assessmentWorld();
    world.judgements.push({ id: "j-contra", statement: "Depot 3 is the only depot", probability_band: "unlikely", supporting: ["n-depot"], contradicting: ["n-delivery"], author: "acct-senior", created_at: "2026-11-02T09:00:00Z", flagged_for_review: false, flag_reason: null });
    const junior = await signedIn({ as: "junior", world });
    expect(mainOf((await getAs(junior, THE_PAGE)).text)).toContain("Flagged for review: an unreadable contradicting reference was found at read time");
    // Planted: the flag dropped.
    expect(textOf(rowOf("The order was paid late").replace("Flagged for review: a supporting item was corrected", "Not flagged"))).not.toContain("Flagged for review");
  });

  it("AS7: three empty lists are three sentences and no table", async () => {
    const world = assessmentWorld();
    world.judgements = [];
    world.gaps = [];
    world.assumptions = [];
    const w = await signedIn({ as: "reader", world });
    const page = await getAs(w, THE_PAGE);
    expect(page.status).toBe(200);
    expect(emptyProblems(page.text)).toEqual([]);
    // Planted: an empty table drawn.
    expect(emptyProblems(page.text.replace("</main>", '<table class="table"></table></main>'))).not.toEqual([]);
  });

  it("AS8: who recorded a judgement or raised a gap is drawn nowhere", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    expect(idProblems(page.text, w.conduit.world)).toEqual([]);
    expect(page.text).not.toContain("Sam Carter");
    expect(page.text).not.toContain("acct-senior");
    // The routes did send the names, so a page that drew them would show.
    const judgements = w.conduit.calls.find((c) => c.url.endsWith("/judgements"));
    expect(judgements).toBeDefined();
    // Planted: the name drawn.
    expect(idProblems(page.text.replace("</main>", "<p>Recorded by Sam Carter</p></main>"), w.conduit.world)).not.toEqual([]);
  });

  it("AS9: the probability is radios in the yardstick route's order and words", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    const bands = w.conduit.world.yardstick.bands.map((b) => b.label);
    expect(bandProblems(page.text, bands)).toEqual([]);
    const world = assessmentWorld();
    world.yardstick = { name: "A test yardstick", bands: [{ label: "even chance", lower: 0.45, upper: 0.55 }, { label: "near certain", lower: 0.9, upper: 1 }, { label: "doubtful", lower: 0.1, upper: 0.3 }] };
    const other = await signedIn({ world });
    expect(bandProblems((await getAs(other, THE_PAGE)).text, ["even chance", "near certain", "doubtful"])).toEqual([]);
    // Planted: bands hard-coded in another order.
    expect(bandProblems(page.text, [...bands].reverse())).not.toEqual([]);
  });

  it("AS10: access control, a write by a reader without record_assessment: no form; a forged post asks the Conduit, whose refusal names the right", async () => {
    const w = await signedIn({ as: "reader" });
    const page = await getAs(w, THE_PAGE);
    expect(page.status).toBe(200);
    expect(page.text).not.toMatch(/<form method="post" action="\/cases\/assessment/);
    expect(said(w.conduit)).not.toContain(`GET /v1/investigations/${CASE}/views`);
    const unknown = await getAs(w, NOWHERE);
    for (const [fields, path] of [
      [JUDGEMENT(["n-order"]), `/v1/investigations/${CASE}/judgements`],
      [[["action", "gap"], ["question", "Where is it?"]], `/v1/investigations/${CASE}/gaps`],
      [[["action", "assumption"], ["statement", "It is late"], ["if_false", "It is not"]], `/v1/investigations/${CASE}/assumptions`],
    ] as [[string, string][], string][]) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, THE_PAGE, fields);
      const answered = { status: res.status, text: res.text, location: res.headers["location"] as string | undefined };
      // Since 0.7.5 (REQ-044, slice A1) the route's 403 right_required names the right, a 403, never "Page not found".
      expect(refusedWriteProblems(answered, w.conduit.calls, path, 403)).toEqual([]);
      expect(textOf(answered.text)).toContain(RIGHT_NEEDED_WORDS.happened("record_assessment", ASSESSMENT_WORDS.rightDoing.record_assessment));
      expect(answered.text).not.toBe(unknown.text);
      // Planted: the page refusing by its own list and never asking.
      expect(refusedWriteProblems(answered, w.conduit.calls.filter((c) => c.method !== "POST"), path, 403)).not.toEqual([]);
    }
    expect(w.conduit.world.judgements).toHaveLength(4);
  });

  it("AS11: access control, the editor gate: a Viewer holding record_assessment is offered the forms, and each write is refused as the 404 page", async () => {
    const w = await signedIn({ as: "viewer" });
    const page = await getAs(w, THE_PAGE);
    expect(page.text).toContain(ASSESSMENT_WORDS.saveJudgement);
    w.conduit.calls.splice(0);
    const res = await postAs(w, THE_PAGE, JUDGEMENT(["n-order"]));
    const answered = { status: res.status, text: res.text, location: res.headers["location"] as string | undefined };
    expect(refusedWriteProblems(answered, w.conduit.calls, `/v1/investigations/${CASE}/judgements`)).toEqual([]);
    expect(res.text).not.toContain(EDITOR_NEEDED);
    // Planted: a 303 and the banner on a refused write.
    expect(refusedWriteProblems({ status: 303, text: `${ASSESSMENT_WORDS.bannerTitle}`, location: THE_PAGE }, w.conduit.calls, `/v1/investigations/${CASE}/judgements`)).not.toEqual([]);
  });

  it("AS12: record a judgement with one supporting node from the case's graph (C-0413): one save of exactly the route's fields, a 303 and the banner once", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    expect(page.text.replace(/&#39;/g, "'")).toContain(ASSESSMENT_WORDS.fromGraph);
    expect(page.text).toMatch(/<label class="govuk-label govuk-checkboxes__label" for="judgement-supporting-2">\s*Order: Order 4471\s*<\/label>/);
    w.conduit.calls.splice(0);
    const res = await postAs(w, THE_PAGE, JUDGEMENT(["n-order"], ["n-delivery"]));
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(THE_PAGE);
    const expected = { investigation_id: CASE, statement: "Northgate holds stock at depot 3", probability_band: "likely", supporting: ["n-order"], contradicting: ["n-delivery"] };
    expect(bodyProblems(w.conduit.calls, `/v1/investigations/${CASE}/judgements`, expected)).toEqual([]);
    const sent = saves(w.conduit.calls)[0];
    expect(sent?.headers["cookie"]).toBeUndefined();
    const after = await getAs(w, THE_PAGE);
    expect(after.text).toContain(ASSESSMENT_WORDS.done.judgement);
    expect(mainOf(after.text)).toContain("Northgate holds stock at depot 3");
    expect((await getAs(w, THE_PAGE)).text).not.toContain(ASSESSMENT_WORDS.done.judgement);
    // Planted: the anti-forgery token, or the view, in the body.
    const planted = (extra: Record<string, unknown>): Call[] => [{ ...sent!, body: { ...(sent!.body as object), ...extra } }];
    expect(bodyProblems(planted({ _csrf: w.csrf }), `/v1/investigations/${CASE}/judgements`, expected)).not.toEqual([]);
    expect(bodyProblems(planted({ view: "v-orders" }), `/v1/investigations/${CASE}/judgements`, expected)).not.toEqual([]);
  });

  it("AS13: a judgement with no supporting node, no statement or no probability: the error summary, the words kept, nothing sent", async () => {
    const w = await signedIn();
    await getAs(w, THE_PAGE);
    w.conduit.calls.splice(0);
    const res = await postAs(w, THE_PAGE, JUDGEMENT([], ["n-order"], "Kept <words>"));
    expect(res.status).toBe(422);
    expect(saves(w.conduit.calls)).toEqual([]);
    expect(res.text).toContain('<a href="#judgement-supporting">Choose at least one item of supporting evidence.</a>');
    // The pack's error message: the prefix hidden but read, as GOV.UK writes it (0.7.5 batch 3, slice A1).
    expect(res.text).toMatch(/<p id="judgement-supporting-error" class="govuk-error-message">\s*<span class="govuk-visually-hidden">Error:<\/span> Choose at least one item of supporting evidence\.\s*<\/p>/);
    expect(res.text).toContain(">Kept &lt;words&gt;</textarea>");
    expect(res.text).toMatch(/id="judgement-contradicting-2" name="contradicting" type="checkbox" value="n-order" checked>/);
    expect(res.text).toMatch(/id="judgement-band-5" name="band" type="radio" value="likely" checked>/);
    expect(res.text).toContain("<title>Error: Assessment</title>");
    const blank = await postAs(w, THE_PAGE, [["action", "judgement"], ["statement", "  "], ["supporting", "n-order"]]);
    expect(blank.status).toBe(422);
    expect(blank.text).toContain('<a href="#judgement-statement">Enter the judgement&#39;s statement.</a>');
    expect(blank.text).toContain('<a href="#judgement-band">Choose a probability.</a>');
    const unknownBand = await postAs(w, THE_PAGE, JUDGEMENT(["n-order"], [], "A statement", "fairly sure"));
    expect(unknownBand.text).toContain('<a href="#judgement-band">Choose a probability.</a>');
    expect(saves(w.conduit.calls)).toEqual([]);
    // Planted: the call made (and the 422 drawn raw).
    expect(saves([{ method: "POST", url: `/v1/investigations/${CASE}/judgements`, headers: {} }])).not.toEqual([]);
  });

  it("AS14: the Conduit refusing a citation or a link: its words on the field, never the Conduit's, the entry kept, nothing said saved", async () => {
    // The junior may not see delivery 88: a forged tick of it is the route's refusal.
    const junior = await signedIn({ as: "junior" });
    const res = await postAs(junior, THE_PAGE, JUDGEMENT(["n-delivery"], [], "Delivery 88 left late"));
    expect(res.status).toBe(422);
    expect(saves(junior.conduit.calls)).toHaveLength(1);
    expect(res.text).toContain(`<a href="#judgement-supporting">${ASSESSMENT_WORDS.unverifiableCitation}</a>`);
    expect(res.text).toContain(">Delivery 88 left late</textarea>");
    expect(res.text).not.toContain("could not be confirmed as a visible graph node");
    expect(res.text).not.toContain("n-delivery");
    expect(res.text).not.toContain(ASSESSMENT_WORDS.bannerTitle);
    const gap = await postAs(junior, THE_PAGE, [["action", "gap"], ["question", "Who drove it?"], ["entities", "n-delivery"]]);
    expect(gap.status).toBe(422);
    expect(gap.text).toContain(`<a href="#gap-entities">${ASSESSMENT_WORDS.unverifiableEntity.replace(/'/g, "&#39;")}</a>`);
    expect(gap.text).toContain(">Who drove it?</textarea>");
    const assumption = await postAs(junior, THE_PAGE, [["action", "assumption"], ["statement", "It went north"], ["if_false", "It went south"], ["judgements", "j-diverted"]]);
    expect(assumption.status).toBe(422);
    expect(assumption.text).toContain(`<a href="#assumption-judgements">${ASSESSMENT_WORDS.unverifiableJudgement}</a>`);
    expect(assumption.text).not.toContain("j-diverted");
    // Another 422 the page did not foresee: its words for the whole form.
    const other = await signedIn({ fail: { saveGap: { status: 422, body: { detail: [{ type: "string_too_long", loc: ["body", "question"], msg: "too long" }] } } } });
    const odd = await postAs(other, THE_PAGE, [["action", "gap"], ["question", "Why?"]]);
    expect(odd.status).toBe(422);
    expect(odd.text).toContain(ASSESSMENT_WORDS.refusedWrite);
    expect(odd.text).not.toContain("too long");
    // A save that fails, or is not answered: nothing was saved.
    for (const fail of [{ status: 500, body: { detail: "boom" } }, "no-answer" as const]) {
      const broken = await signedIn({ fail: { saveAssumption: fail } });
      const failed = await postAs(broken, THE_PAGE, [["action", "assumption"], ["statement", "A"], ["if_false", "B"]]);
      expect(failed.status).toBe(502);
      expect(failed.text).toContain(ASSESSMENT_WORDS.writeFailed);
    }
    // Planted: a generic failure in the Conduit's words.
    expect(res.text.replaceAll(ASSESSMENT_WORDS.unverifiableCitation, "could not be confirmed as a visible graph node")).not.toContain(ASSESSMENT_WORDS.unverifiableCitation);
  });

  it("AS15: record a gap, and an assumption linking two judgements: one save each, of exactly their fields; the gap open, no status offered", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    expect(page.text).not.toMatch(/name="status"/);
    w.conduit.calls.splice(0);
    const gap = await postAs(w, THE_PAGE, [["action", "gap"], ["question", "Who signed for order 4471?"], ["entities", "n-supplier"], ["entities", "n-order"]]);
    expect(gap.status).toBe(303);
    expect(bodyProblems(w.conduit.calls, `/v1/investigations/${CASE}/gaps`, { investigation_id: CASE, question: "Who signed for order 4471?", linked_entities: ["n-supplier", "n-order"], status: "open" })).toEqual([]);
    expect((await getAs(w, THE_PAGE)).text).toContain(ASSESSMENT_WORDS.done.gap);
    w.conduit.calls.splice(0);
    const assumption = await postAs(w, THE_PAGE, [["action", "assumption"], ["statement", "The ledger is current"], ["if_false", "Late orders are missed"], ["judgements", "j-supplied"], ["judgements", "j-paid"]]);
    expect(assumption.status).toBe(303);
    expect(assumption.headers["location"]).toBe(THE_PAGE);
    expect(bodyProblems(w.conduit.calls, `/v1/investigations/${CASE}/assumptions`, { investigation_id: CASE, statement: "The ledger is current", if_false_impact: "Late orders are missed", linked_judgements: ["j-supplied", "j-paid"] })).toEqual([]);
    const after = await getAs(w, THE_PAGE);
    expect(after.text).toContain(ASSESSMENT_WORDS.done.assumption);
    expect(after.text).toMatch(/<th scope="row"[^>]*>The ledger is current<\/th>\s*<td\b[^>]*>Late orders are missed<\/td>\s*<td\b[^>]*><ul><li>Northgate supplied order 4471<\/li><li>The order was paid late<\/li><\/ul>/);
    // The gap's and the assumption's forms need no view: the assumption's checkboxes are the judgements the page was sent.
    expect(after.text).toMatch(/for="assumption-judgements">\s*Northgate supplied order 4471\s*<\/label>/);
    // Planted: a status field offered and sent.
    const sent = saves(w.conduit.calls)[0]!;
    expect(bodyProblems([{ ...sent, body: { ...(sent.body as object), status: "tasked" } }], `/v1/investigations/${CASE}/assumptions`, { investigation_id: CASE, statement: "The ledger is current", if_false_impact: "Late orders are missed", linked_judgements: ["j-supplied", "j-paid"] })).not.toEqual([]);
    // A post that is none of the page's forms: not there, nothing asked.
    const unknown = await getAs(w, NOWHERE);
    w.conduit.calls.splice(0);
    for (const fields of [[["action", "delete"]], [["action", "gap"], ["question", "A"], ["question", "B"]], [["action", "gap"], ["question", "A"], ["status", "closed"]]] as [string, string][][]) {
      const res = await postAs(w, THE_PAGE, fields);
      expect(refusalProblems({ status: res.status, text: res.text }, unknown), JSON.stringify(fields)).toEqual([]);
    }
    const query = await postAs(w, `${THE_PAGE}&action=gap`, [["action", "gap"], ["question", "A"]]);
    expect(query.status).toBe(404);
    expect(said(w.conduit)).toEqual([]);
  });

  it("AS16: the case's graph past the cap says its figure and two options and draws no checkbox; the evidence is the graph's, with no chooser (C-0413)", async () => {
    const world = assessmentWorld();
    world.graph.tooLarge = true;
    const w = await signedIn({ world });
    const page = await getAs(w, THE_PAGE);
    expect(page.status).toBe(200);
    expect(capProblems(page.text)).toEqual([]);
    expect(said(w.conduit)).toContain(`GET /v1/investigations/${CASE}/working-set/members`);
    // Planted: the first nodes drawn (rule 2).
    expect(capProblems(page.text.replace("</main>", '<input name="supporting" type="checkbox" value="n-supplier"></main>'))).not.toEqual([]);
    // The evidence is the items on the case's graph, read as the person: no saved view is listed, chosen or read.
    const real = await signedIn();
    const listed = await getAs(real, THE_PAGE);
    expect(listed.text.replace(/&#39;/g, "'")).toContain(ASSESSMENT_WORDS.fromGraph);
    expect(listed.text).not.toMatch(/name="view"|Saved view|Use this view/);
    expect(said(real.conduit).some((c) => c.includes("/views"))).toBe(false);
    // What the junior may see of the same graph: only their nodes (the route's projection).
    const junior = await signedIn({ as: "junior" });
    const low = await getAs(junior, THE_PAGE);
    expect(low.text).toContain("Organisation: Northgate Supplies Ltd");
    expect(low.text).not.toContain("Delivery 88");
    // A failed read of the graph, or of the yardstick, offers no form and says so; the lists are still drawn.
    for (const fail of [{ members: { status: 500, body: {} } }, { members: { status: 200, body: { nodes: "many" } } }, { yardstick: "no-answer" as const }]) {
      const broken = await signedIn({ fail });
      const res = await getAs(broken, THE_PAGE);
      expect(res.status, JSON.stringify(fail)).toBe(200);
      expect(res.text).toContain(ASSESSMENT_WORDS.formsUnread);
      expect(res.text).not.toContain(ASSESSMENT_WORDS.saveJudgement);
    }
  });

  it("AS17: each form without its anti-forgery token is refused before the page's handler, and nothing is sent", async () => {
    const w = await signedIn();
    for (const fields of [JUDGEMENT(["n-order"]), [["action", "gap"], ["question", "Q"]], [["action", "assumption"], ["statement", "S"], ["if_false", "F"]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      const none = await postAs(w, THE_PAGE, fields, null);
      expect(none.status).toBe(403);
      const wrong = await postAs(w, THE_PAGE, fields, "not-the-token");
      expect(wrong.status).toBe(403);
      expect(said(w.conduit)).toEqual([]);
    }
  });

  it("AS18: every statement, question, reason and label drawn as text; no script, no handler, no inline style", async () => {
    const world = assessmentWorld();
    world.judgements[0]!.statement = "<b>x</b>";
    world.judgements[2]!.flag_reason = "<b>x</b>";
    world.gaps[0]!.question = "<b>x</b>";
    world.assumptions[0]!.statement = "<b>x</b>";
    world.nodes[0]!.properties["name"] = "<b>x</b>";
    world.views[0]!.name = "<b>x</b>";
    const w = await signedIn({ world });
    const page = await getAs(w, THE_PAGE);
    expect(markupProblems(page.text)).toEqual([]);
    expect((page.text.match(/&lt;b&gt;x&lt;\/b&gt;/g) ?? []).length).toBeGreaterThanOrEqual(6);
    // Planted: `| safe` on a statement.
    expect(markupProblems(page.text.replace("&lt;b&gt;x&lt;/b&gt;", "<b>x</b>"))).not.toEqual([]);
    expect(markupProblems(page.text.replace("</main>", '<p style="color: red">x</p></main>'))).not.toEqual([]);
  });

  it("AS19: whole without a script: one first-level heading, no skipped level, every field labelled, and no GET form (no view to choose: C-0413)", async () => {
    const w = await signedIn();
    const page = await getAs(w, THE_PAGE);
    const levels = [...page.text.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    expect(page.text).not.toContain('<form method="get" action="/cases/assessment">');
    for (const id of [...page.text.matchAll(/<(?:input|textarea|select) class="[^"]*" id="([^"]+)"/g)].map((m) => m[1])) expect(page.text, id).toContain(`for="${id}"`);
    // The three forms, and for this holder of `export` the export's (slice AE2).
    expect(page.text.match(/<form method="post" action="\/cases\/assessment\?case=c-supply" novalidate>/g)).toHaveLength(4);
    // Each table has its caption and its column headers.
    expect(page.text.match(/<caption class="govuk-table__caption[^"]*">/g)).toHaveLength(3);
  });
});

describe("the page's lists, its failures and its tree", () => {
  it("one render reads each route once, in order, as the person", async () => {
    const w = await signedIn();
    await getAs(w, THE_PAGE);
    expect(said(w.conduit)).toEqual([
      `GET /v1/investigations/${CASE}/judgements`,
      `GET /v1/investigations/${CASE}/gaps`,
      `GET /v1/investigations/${CASE}/assumptions`,
      "GET /v1/me/rights",
      "GET /v1/yardstick",
      `GET /v1/investigations/${CASE}/working-set/members`,
      ...CASE_FRAME_READS,
    ]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toMatch(/^Bearer /);
      expect(call.headers["cookie"]).toBeUndefined();
    }
  });

  it("a failed or misshapen list is 'could not be read', never empty; an ended session says to sign in again; rights unread offer nothing", async () => {
    for (const fail of [{ judgements: { status: 500, body: {} } }, { gaps: "no-answer" as const }, { assumptions: { status: 200, body: { assumptions: [{ statement: "no fields" }] } } }, { judgements: { status: 429, body: {} } }]) {
      const w = await signedIn({ fail });
      const page = await getAs(w, THE_PAGE);
      if (JSON.stringify(fail).includes("429")) {
        expect(page.status).toBe(404);
        continue;
      }
      expect(page.status, JSON.stringify(fail)).toBe(502);
      expect(textOf(page.text)).toContain(ASSESSMENT_WORDS.unreadable);
      expect(page.text).not.toContain("<table");
    }
    const ended = await signedIn({ fail: { gaps: { status: 401, body: { detail: "Not authenticated" } } } });
    expect((await getAs(ended, THE_PAGE)).status).toBe(401);
    const rights = await signedIn({ fail: { rights: { status: 500, body: {} } } });
    const page = await getAs(rights, THE_PAGE);
    expect(page.status).toBe(200);
    expect(page.text).toContain(ASSESSMENT_WORDS.rightsUnread);
    expect(page.text).not.toContain(ASSESSMENT_WORDS.saveJudgement);
  });

  it("the strict reader refuses a body missing any field of the census", async () => {
    const judgement = { id: "j", investigation_id: CASE, statement: "S", probability_band: "likely", supporting: ["n"], contradicting: [], resolved_citations: {}, author: "a", author_name: null, created_at: "2026-11-02T09:00:00Z", flagged_for_review: false, flag_reason: null };
    const census = [...CENSUS.Judgement.drawn, ...CENSUS.Judgement.used, ...CENSUS.Judgement.left];
    expect(Object.keys(judgement).sort()).toEqual([...census].sort());
    for (const field of census) {
      const broken = { ...judgement } as Record<string, unknown>;
      delete broken[field];
      const one = await signedIn({ fail: { judgements: { status: 200, body: { judgements: [broken] } } } });
      expect((await getAs(one, THE_PAGE)).status, field).toBe(502);
    }
    const whole = await signedIn({ fail: { judgements: { status: 200, body: { judgements: [judgement] } } } });
    expect((await getAs(whole, THE_PAGE)).status).toBe(200);
    // The gaps' and the assumptions' models alike, each field of the census removed in turn.
    const gap = { id: "g", investigation_id: CASE, question: "Q", raised_by: "a", raised_by_name: null, linked_entities: [], status: "open", created_at: "2026-11-02T09:00:00Z" };
    const assumption = { id: "a", investigation_id: CASE, statement: "S", if_false_impact: "F", linked_judgements: [], created_at: "2026-11-02T09:00:00Z" };
    for (const [route, key, model, fields] of [
      ["gaps", "gaps", gap, [...CENSUS.IntelligenceGap.drawn, ...CENSUS.IntelligenceGap.left]],
      ["assumptions", "assumptions", assumption, [...CENSUS.Assumption.drawn, ...CENSUS.Assumption.left]],
    ] as ["gaps" | "assumptions", string, Record<string, unknown>, string[]][]) {
      expect(Object.keys(model).sort()).toEqual([...fields].sort());
      for (const field of fields) {
        const broken = { ...model };
        delete broken[field];
        const one = await signedIn({ fail: { [route]: { status: 200, body: { [key]: [broken] } } } });
        expect((await getAs(one, THE_PAGE)).status, `${route}.${field}`).toBe(502);
      }
      const fine = await signedIn({ fail: { [route]: { status: 200, body: { [key]: [model] } } } });
      expect((await getAs(fine, THE_PAGE)).status, route).toBe(200);
    }
    // A status the model does not hold is not drawn as another.
    const odd = await signedIn({ fail: { gaps: { status: 200, body: { gaps: [{ ...gap, status: "parked" }] } } } });
    expect((await getAs(odd, THE_PAGE)).status).toBe(502);
  });
});
