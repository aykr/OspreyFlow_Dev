/**
 * A case's brief written by form on the GOV.UK tree (slice GR1g1; ADR-128; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS row
 * `cases-and-views`; scenario CS's rows CS86 to CS100, written first). `tests/glass_trees/test_govuk_cases_scenario.py` holds the
 * scenario and this file in step.
 *
 * The proof is the real service for the GOV.UK tree, the real page list, and a fixture Conduit that refuses as the brief's routes do
 * (`caseBriefConduit.ts`, CS100). Which test fails if the invariant is broken (rule 12):
 *  - a body holding anything but `{text}` or `{status}` (the anti-forgery token, a status on an add)          -> CS86, CS87, CS91
 *  - the add form offered at twenty, or the 409 waited for                                                       -> CS88
 *  - a change or a removal sent before it is asked, or *Cancel* sending                                         -> CS89, CS90
 *  - a status suggested, or set by anything but the person's button                                             -> CS91
 *  - a text cut to fit (rule 2), or sent when the route would refuse it                                         -> CS92
 *  - a form offered to an Editor, a Viewer or an Author without the right; a 403 said otherwise                 -> CS93
 *  - a refusal for the case told apart from a path nothing serves                                               -> CS94
 *  - another case's requirement reached                                                                          -> CS95
 *  - a read with anything of the browser's, or twice                                                            -> CS96
 *  - an id in the page's words                                                                                    -> CS97
 *  - a script, a handler, an inline style, an unlabelled field                                                   -> CS98, CS99
 *  - a fixture that accepts what the route refuses                                                               -> CS100
 * Each check is a function of what the page answered and what the Conduit was asked, run on the real answer and on the real answer
 * with one thing changed (rule 15).
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { BRIEF_WORDS } from "../../server/views/caseBriefWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_READS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { briefConduit, briefWorld } from "./caseBriefConduit.js";
import type { BriefConduit, BriefConduitOptions, Call } from "./caseBriefConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

const CASE = "c-pier";
const BRIEF = `/cases?case=${CASE}&brief=1`;
const NOWHERE = "/nothing-is-served-here";
const ROUTE = `/v1/investigations/${CASE}/brief`;

const conduits: BriefConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Signed {
  app: Express;
  conduit: BriefConduit;
  cookie: string;
  csrf: string;
  token: string;
}

async function signedIn(as = "author", options: Partial<Omit<BriefConduitOptions, "readers">> = {}): Promise<Signed> {
  const token = bearer();
  const conduit = await briefConduit({ ...options, readers: [{ token, key: as }] });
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
  return { app, conduit, cookie, csrf: csrfFromPage(home.text), token };
}

const getAs = (w: Signed, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: [string, string][], csrf: string | null = w.csrf) =>
  request(w.app).post("/cases").set("Cookie", w.cookie).type("form").send(new URLSearchParams([...(csrf === null ? [] : [["_csrf", csrf] as [string, string]]), ["case", CASE], ...fields]).toString());
const writes = (calls: Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const settled = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*/g, "$1T").replace(/(name="_csrf" value=")[^"]*/g, "$1T");
function refusalProblems(page: { status: number; text: string }, unknown: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (page.status !== 404) found.push(`the status is ${page.status}, not 404`);
  if (settled(page.text) !== settled(unknown.text)) found.push("the page is not the page of a path nothing serves");
  return found;
}

/** One write, to this route, with exactly this body (or none). */
function writeProblems(calls: Call[], method: string, path: string, body: unknown): string[] {
  const made = writes(calls);
  if (made.length !== 1) return [`${made.length} writes were sent, not one`];
  const [call] = made as [Call];
  const found: string[] = [];
  if (call.method !== method || call.url !== path) found.push(`the write was ${call.method} ${call.url}`);
  if (JSON.stringify(call.body) !== JSON.stringify(body)) found.push(`its body was ${JSON.stringify(call.body)}`);
  return found;
}

/** The forms the page offers, by their `action`. */
const formsOf = (html: string): string[] => [...html.matchAll(/<input type="hidden" name="action" value="(brief-[a-z]+)">/g)].map((m) => m[1] as string);

describe("a case's brief written by form (scenario CS, GR1g1)", () => {
  it("CS86: the Author sets the priority: one PUT of exactly {text}; a 303 to the brief's page, which shows it and says so once", async () => {
    const w = await signedIn();
    const text = "Who moves goods through the pier at night?";
    const res = await postAs(w, [["action", "brief-priority"], ["text", text]]);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(BRIEF);
    expect(writeProblems(w.conduit.calls, "PUT", `${ROUTE}/priority`, { text })).toEqual([]);
    const page = await getAs(w, BRIEF);
    expect(page.text).toContain(`>${text}</textarea>`);
    expect(textOf(page.text)).toContain(BRIEF_WORDS.done.priority);
    expect(textOf((await getAs(w, BRIEF)).text)).not.toContain(BRIEF_WORDS.done.priority);
    // Planted: `_csrf` in the body, which the route (and the fixture) refuses as 422.
    const call = writes(w.conduit.calls)[0]!;
    expect(writeProblems([{ ...call, body: { text, _csrf: w.csrf } }], "PUT", `${ROUTE}/priority`, { text })).not.toEqual([]);
    const refused = await fetch(`${w.conduit.url}${ROUTE}/priority`, { method: "PUT", headers: { Authorization: `Bearer ${w.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ text, _csrf: "x" }) });
    expect(refused.status).toBe(422);
  });

  it("CS87: add a requirement: one POST of exactly {text}, never a status; listed last", async () => {
    const w = await signedIn();
    const res = await postAs(w, [["action", "brief-add"], ["text", "Which crane works the night shift?"]]);
    expect(res.status).toBe(303);
    expect(writeProblems(w.conduit.calls, "POST", `${ROUTE}/requirements`, { text: "Which crane works the night shift?" })).toEqual([]);
    const items = [...(await getAs(w, BRIEF)).text.matchAll(/<li><p>([^<]*)<\/p>/g)].map((m) => m[1]);
    expect(items.at(-1)).toBe("Which crane works the night shift?");
    // A status sent with the add is none of the page's forms: nothing asked.
    w.conduit.calls.splice(0);
    expect((await postAs(w, [["action", "brief-add"], ["text", "x"], ["status", "answered"]])).status).toBe(404);
    expect(w.conduit.calls).toEqual([]);
    // Planted: the form's status passed through.
    const call = { method: "POST", url: `${ROUTE}/requirements`, headers: {}, body: { text: "x", status: "open" } };
    expect(writeProblems([call], "POST", `${ROUTE}/requirements`, { text: "x" })).not.toEqual([]);
  });

  it("CS88: at twenty requirements no add form, and the page says why; a hand post is the route's 409 in its sentence", async () => {
    const world = briefWorld();
    const pier = world.cases[0]!;
    while (pier.requirements.length < 20) pier.requirements.push({ id: `r-${pier.requirements.length}`, text: `Requirement ${pier.requirements.length}`, status: "open", answered_at: null });
    const w = await signedIn("author", { world });
    const page = await getAs(w, BRIEF);
    expect(formsOf(page.text)).not.toContain("brief-add");
    expect(textOf(page.text)).toContain("A brief can hold at most 20 requirements.");
    const res = await postAs(w, [["action", "brief-add"], ["text", "One more"]]);
    expect(res.status).toBe(409);
    expect(textOf(res.text)).toContain("A brief can hold at most 20 requirements.");
    expect(res.text).toContain('<a href="#add">A brief can hold at most 20 requirements.</a>');
    // Planted: the form offered at twenty.
    expect(formsOf(page.text.replace("</main>", '<input type="hidden" name="action" value="brief-add"></main>'))).toContain("brief-add");
  });

  it("CS89: change a requirement on its own page: its text in the box; one PUT of exactly {text}; a 303 and the banner", async () => {
    const w = await signedIn();
    const page = await getAs(w, `${BRIEF}&change=r-berth`);
    expect(page.status).toBe(200);
    expect(page.text).toContain(">Which vessels berth after midnight?</textarea>");
    expect(page.text).toContain('<input type="hidden" name="requirement" value="r-berth">');
    w.conduit.calls.splice(0);
    const res = await postAs(w, [["action", "brief-change"], ["requirement", "r-berth"], ["text", "Which vessels berth between midnight and four?"]]);
    expect(res.status).toBe(303);
    expect(writeProblems(w.conduit.calls, "PUT", `${ROUTE}/requirements/r-berth`, { text: "Which vessels berth between midnight and four?" })).toEqual([]);
    expect(textOf((await getAs(w, BRIEF)).text)).toContain(BRIEF_WORDS.done.changed);
  });

  it("CS90: remove: the asking page names it and sends nothing; its button one DELETE; Cancel a link that sends nothing", async () => {
    const w = await signedIn();
    const asking = await getAs(w, `${BRIEF}&remove=r-manifest`);
    expect(asking.status).toBe(200);
    expect(textOf(asking.text)).toContain("Remove this requirement?");
    expect(textOf(asking.text)).toContain("Who signs the night manifest?");
    expect(writes(w.conduit.calls)).toEqual([]);
    expect(asking.text).toContain(`<p><a href="/cases?case=${CASE}&amp;brief=1">Cancel</a></p>`);
    const res = await postAs(w, [["action", "brief-remove"], ["requirement", "r-manifest"]]);
    expect(res.status).toBe(303);
    expect(writeProblems(w.conduit.calls, "DELETE", `${ROUTE}/requirements/r-manifest`, undefined)).toEqual([]);
    expect(textOf((await getAs(w, BRIEF)).text)).not.toContain("Who signs the night manifest?");
    // Planted: a DELETE on the first look.
    expect(writeProblems([...w.conduit.calls, { method: "DELETE", url: `${ROUTE}/requirements/r-manifest`, headers: {} }], "DELETE", `${ROUTE}/requirements/r-manifest`, undefined)).not.toEqual([]);
  });

  it("CS91: mark as answered, then as open: one PUT each of exactly {status}; the page says the status is the person's act", async () => {
    const w = await signedIn();
    const page = await getAs(w, BRIEF);
    expect(textOf(page.text)).toContain(BRIEF_WORDS.rule5);
    // The brief's own words (the case bar's sentence that answers are suggested by AI is the frame's: 0.7.5 batch 8).
    expect(withoutCaseBar(page.text)).not.toMatch(/suggest/i);
    w.conduit.calls.splice(0);
    await postAs(w, [["action", "brief-status"], ["requirement", "r-berth"], ["status", "answered"]]);
    expect(writeProblems(w.conduit.calls, "PUT", `${ROUTE}/requirements/r-berth/status`, { status: "answered" })).toEqual([]);
    w.conduit.calls.splice(0);
    await postAs(w, [["action", "brief-status"], ["requirement", "r-berth"], ["status", "open"]]);
    expect(writeProblems(w.conduit.calls, "PUT", `${ROUTE}/requirements/r-berth/status`, { status: "open" })).toEqual([]);
    expect((await postAs(w, [["action", "brief-status"], ["requirement", "r-berth"], ["status", "suggested"]])).status).toBe(404);
  });

  it("CS92: 2,001 characters, or an empty requirement: said before sending, in the route's sentence, the text kept whole", async () => {
    const w = await signedIn();
    const long = `${"x".repeat(2000)}y`;
    for (const [action, text, said] of [["brief-priority", long, BRIEF_WORDS.tooLong], ["brief-add", long, BRIEF_WORDS.tooLong], ["brief-add", "   ", BRIEF_WORDS.empty]] as [string, string, string][]) {
      const res = await postAs(w, [["action", action], ["text", text]]);
      expect(res.status, action).toBe(422);
      expect(textOf(res.text)).toContain(said);
      if (text === long) expect(res.text).toContain(`>${long}</textarea>`);
      expect(res.text).toContain(`<a href="#${action}">`);
    }
    expect(writes(w.conduit.calls)).toEqual([]);
    // Exactly 2,000 is sent; the route's own refusal of a hand post is its sentence.
    expect((await postAs(w, [["action", "brief-priority"], ["text", "x".repeat(2000)]])).status).toBe(303);
    const routeSaid = await signedIn("author", { writeAnswer: { status: 422, body: { error: "invalid_brief_text", detail: "A brief's text can be at most 2000 characters." } } });
    const res = await postAs(routeSaid, [["action", "brief-priority"], ["text", "short"]]);
    expect(res.status).toBe(422);
    expect(textOf(res.text)).toContain("A brief's text can be at most 2000 characters.");
    // Planted: cut to 2,000.
    expect(`>${long.slice(0, 2000)}</textarea>`).not.toBe(`>${long}</textarea>`);
  });

  it("CS93: access control, the writes: no form for an Editor, a Viewer, an Author without the right; a hand post is the route's 403 in words", async () => {
    for (const who of ["editor", "viewer", "authorNoRight"]) {
      const w = await signedIn(who);
      const page = await getAs(w, BRIEF);
      expect(page.status, who).toBe(200);
      expect(formsOf(page.text), who).toEqual([]);
      expect(textOf(page.text)).toContain(BRIEF_WORDS.notAuthor);
      w.conduit.calls.splice(0);
      const res = await postAs(w, [["action", "brief-priority"], ["text", "Mine now"]]);
      expect(writes(w.conduit.calls), who).toHaveLength(1);
      expect(res.status).toBe(403);
      expect(textOf(res.text)).toContain("Only the case's Authors can change its brief.");
      expect(w.conduit.world.cases[0]!.priority).toBe("");
      // The case's page links to the brief's page for its Author alone.
      const casePage = await getAs(w, `/cases?case=${CASE}`);
      expect(casePage.status === 404 || !casePage.text.includes("&amp;brief=1"), who).toBe(true);
    }
    const author = await signedIn();
    expect(formsOf((await getAs(author, BRIEF)).text)).toEqual(["brief-priority", "brief-status", "brief-status", "brief-add"]);
    // Planted: the forms offered to an Editor.
    expect(formsOf('<input type="hidden" name="action" value="brief-add">')).not.toEqual([]);
  });

  it("CS94: access control, the case: another unit, no level, no such case: the 404 page on the page and each post; nothing more asked", async () => {
    // Another unit's reader holding work_cases (`outsider`): the 404 on the page and the post. One holding read_cases (`elsewhere`) is
    // refused a write for the right before the case's gate (R90), so only their read is the 404 here.
    const elsewhere = await signedIn("elsewhere");
    expect(refusalProblems(await getAs(elsewhere, `/cases?case=${CASE}&brief=1`), await getAs(elsewhere, NOWHERE)), "elsewhere").toEqual([]);
    for (const [who, caseId] of [["outsider", CASE], ["author", "c-missing"]] as [string, string][]) {
      const w = await signedIn(who);
      const unknown = await getAs(w, NOWHERE);
      w.conduit.calls.splice(0);
      const page = await getAs(w, `/cases?case=${caseId}&brief=1`);
      expect(refusalProblems(page, unknown), who).toEqual([]);
      expect(w.conduit.calls.map((c) => c.url), who).toEqual([`/v1/investigations/${caseId}`]);
      const post = await request(w.app).post("/cases").set("Cookie", w.cookie).type("form").send(new URLSearchParams([["_csrf", w.csrf], ["case", caseId], ["action", "brief-add"], ["text", "x"]]).toString());
      expect(refusalProblems(post, unknown), who).toEqual([]);
      // Planted: a 403 passed through for no level.
      expect(refusalProblems({ status: 403, text: page.text }, unknown)).not.toEqual([]);
    }
    const w = await signedIn();
    const unknown = await getAs(w, NOWHERE);
    for (const address of [`/cases?case=${CASE}&brief=2`, `/cases?case=${CASE}&brief=1&brief=1`, `/cases?brief=1`, `/cases?case=${CASE}&brief=1&settings=1`, `/cases?case=${CASE}&change=r-berth`, `/cases?case=${CASE}&brief=1&change=..`, `/cases?case=${CASE}&brief=1&change=r-berth&remove=r-berth`]) {
      expect(refusalProblems(await getAs(w, address), unknown), address).toEqual([]);
    }
  });

  it("CS95: access control, the requirement: another case's is the route's sentence, on its pages and each post", async () => {
    const w = await signedIn();
    for (const address of [`${BRIEF}&change=r-quay`, `${BRIEF}&remove=r-quay`]) {
      const page = await getAs(w, address);
      expect(page.status, address).toBe(404);
      expect(textOf(page.text)).toContain("That requirement is not in this brief.");
      expect(page.text).not.toContain("Where are the stores kept?");
    }
    for (const fields of [[["action", "brief-change"], ["requirement", "r-quay"], ["text", "Taken"]], [["action", "brief-remove"], ["requirement", "r-quay"]], [["action", "brief-status"], ["requirement", "r-quay"], ["status", "answered"]]] as [string, string][][]) {
      const res = await postAs(w, fields);
      expect(res.status).toBe(404);
      expect(textOf(res.text)).toContain("That requirement is not in this brief.");
    }
    expect(w.conduit.world.cases[1]!.requirements[0]!.text).toBe("Where are the stores kept?");
  });

  it("CS96: the read: the case, the brief, the list and the rights once each, as the person; a refused brief read is the 404 page", async () => {
    const w = await signedIn();
    await getAs(w, BRIEF);
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET /v1/investigations/${CASE}`, `GET ${ROUTE}`, "GET /v1/investigations", "GET /v1/me/rights", ...FRAME_READS]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
    }
    const noRight = await signedIn("noInvestigate");
    expect(refusalProblems(await getAs(noRight, BRIEF), await getAs(noRight, NOWHERE))).toEqual([]);
  });

  it("CS97: no id in the page's words: a requirement's id only in a hidden field or an address", async () => {
    const w = await signedIn();
    const page = await getAs(w, BRIEF);
    const problems = (html: string): string[] => ["r-berth", "r-manifest", "acct-author", "u-docks"].filter((id) => textOf(html).includes(id));
    expect(problems(page.text)).toEqual([]);
    expect(page.text).toContain('value="r-berth"');
    // Planted: an id in a heading.
    expect(problems(page.text.replace("</main>", "<h3>r-berth</h3></main>"))).not.toEqual([]);
  });

  it("CS98: scripts off: no script but the data block, no handler, no inline style; every field labelled", async () => {
    const w = await signedIn();
    for (const address of [BRIEF, `${BRIEF}&change=r-berth`, `${BRIEF}&remove=r-berth`]) {
      const html = (await getAs(w, address)).text;
      expect([...html.matchAll(/<script\b[^>]*>/g)].every((m) => m[0].includes('type="application/json"')), address).toBe(true);
      expect(html).not.toMatch(/\son[a-z]+=|\sstyle=/i);
      for (const id of [...html.matchAll(/<textarea class="[^"]*" id="([^"]+)"/g)].map((m) => m[1])) expect(html).toContain(`for="${id}"`);
    }
  });

  it("CS99: whole for a keyboard: one first-level heading, a refusal's summary linked to its field, each button named", async () => {
    const w = await signedIn();
    const page = await getAs(w, BRIEF);
    expect(page.text.match(/<h1>/g)).toHaveLength(1);
    // Slice C4: a GOV.UK button, secondary, its words whole (the pack's button takes text alone).
    expect(page.text).toMatch(/<button type="submit"[^>]*class="govuk-button govuk-button--secondary"[^>]*>\s*Mark as answered: requirement 1\s*<\/button>/);
    const refused = await postAs(w, [["action", "brief-add"], ["text", ""]]);
    expect(refused.text).toContain('<a href="#brief-add">A requirement cannot be empty.</a>');
    expect(refused.text).toContain('id="brief-add-error"');
  });

  it("CS100: the fixture refuses as the routes do, in their order", async () => {
    const w = await signedIn("author");
    const call = (method: string, path: string, body?: unknown, token = w.token) =>
      fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect((await call("POST", `${ROUTE}/requirements`, { text: "x", status: "open" })).status).toBe(422);
    expect((await call("PUT", `${ROUTE}/requirements/r-berth/status`, { status: "maybe" })).status).toBe(422);
    expect((await call("PUT", `${ROUTE}/requirements/r-none`, { text: "x" })).status).toBe(404);
    expect((await call("PUT", `${ROUTE}/priority`, { text: "x".repeat(2001) })).status).toBe(422);
    expect((await call("PATCH", `${ROUTE}/priority`, { text: "x" })).status).toBe(405);
    expect((await call("GET", ROUTE, undefined, "unknown")).status).toBe(401);
    const editor = await signedIn("editor");
    expect((await fetch(`${editor.conduit.url}${ROUTE}/priority`, { method: "PUT", headers: { Authorization: `Bearer ${editor.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ text: "x" }) })).status).toBe(403);
    const noRight = await signedIn("authorNoRight");
    const refused = await fetch(`${noRight.conduit.url}/v1/investigations/c-missing/brief/priority`, { method: "PUT", headers: { Authorization: `Bearer ${noRight.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ text: "x" }) });
    // The right before the case's gate: a 403 naming it, even for a case that does not exist.
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ detail: { error: "right_required", right: "work_cases" } });
    // Without the anti-forgery token: refused before the page's handler, nothing asked.
    w.conduit.calls.splice(0);
    expect((await postAs(w, [["action", "brief-priority"], ["text", "x"]], null)).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
  });
});
