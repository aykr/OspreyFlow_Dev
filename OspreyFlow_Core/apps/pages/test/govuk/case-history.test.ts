/**
 * Restoring a step of a case's history by form on the GOV.UK tree (slice GR1e2; ADR-128; ADR-152 decisions 1, 5, 6 and 12; FUNCTIONS
 * row `case-history`; scenario CS's rows CS111 to CS122, written first). `tests/glass_trees/test_govuk_cases_scenario.py` holds the
 * scenario and this file in step.
 *
 * The proof is the real service for the GOV.UK tree, the real page list, and GR1a's fixture Conduit (`casesConduit.ts`), taught the
 * restore's own answers by this slice and refusing as the real routes do (CS122). Which test fails if the invariant is broken (rule 12):
 *  - a restore with a body (the anti-forgery token passed on), two calls, or no `303` to the live graph                -> CS111
 *  - *Cancel* that sends, or a history page that asks more than its three reads                                     -> CS112
 *  - a *Restore* offered for a step the route sends as not restorable, or its 409 said otherwise                     -> CS113
 *  - a *Restore* offered below Editor, an asking page that offers its button to a Viewer, the 403 said otherwise      -> CS114
 *  - a refusal of the case told apart from a path nothing serves, or a post that reads first                         -> CS115
 *  - a read with anything of the browser's, out of order, twice, or a count drawn                                     -> CS116
 *  - another case's step offered, or the route's 404 for it said as the case's                                       -> CS117
 *  - a failed read drawn as an empty history; a failed restore said as done                                         -> CS118
 *  - an id in the page's words                                                                                       -> CS119
 *  - the live page's link left out, or drawn only by the module                                                      -> CS120
 *  - a fixture that restores for a Viewer or a brief step                                                            -> CS122
 * CS121 is the keyboard's and scripts-off walks (`keyboard/case-history.spec.ts`, `scripts-off/case-history.spec.ts`). Each check is a
 * function of what the page answered and what the Conduit was asked, run on the real answer and on the real answer with one thing changed
 * (rule 15). Synthetic throughout (rule 9): suppliers, orders and deliveries.
 */
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { HISTORY_WORDS } from "../../server/views/caseHistoryWords.js";
import { LIVE_WORDS } from "../../server/views/liveGraphWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { FRAME_PATHS } from "../support/frameRead.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_FOUND_CASE, byRole, casesConduit, rightRefusal } from "./casesConduit.js";
import type { Call, Case, CasesConduit, CasesConduitOptions, Reader } from "./casesConduit.js";
import { checkPage } from "../kit/pageRules.js";
import { withoutCaseBar } from "../support/caseBar.js";

const UNIT = "supply-unit";
const PATH = "/cases/history";
const NOWHERE = "/nothing-is-served-here";
const EDITED = "c-orders";
const VIEWED = "c-deliveries";
const EMPTY = "c-suppliers";

const caseOf = (id: string, name: string, history: Case["history"], unit = UNIT): Case => ({
  id,
  name,
  created_at: "2026-10-01T09:00:00Z",
  created_by: "acct-maker",
  owning_unit: unit,
  domains: [],
  datasets: [{ id: `ds-${id}`, name: `${name} ledger` }],
  brief: { priority: "", requirements: [] },
  history,
});

const CASES: Case[] = [
  caseOf(EDITED, "Order intake", [
    { id: "h-seed", label: "Seeded", created_at: "2026-10-02T10:42:00Z" },
    { id: "h-brief", label: "Edited the brief", created_at: "2026-10-03T11:00:00Z" },
    { id: "h-grow", label: "Expanded", created_at: "2026-10-04T12:15:00Z" },
  ]),
  caseOf(VIEWED, "Delivery routes", [{ id: "h-route", label: "Seeded", created_at: "2026-10-05T08:30:00Z" }]),
  caseOf(EMPTY, "Supplier audit", []),
  // R90: a case the reader holds no level on is another unit's (a same-unit case is the reader's role's level).
  caseOf("c-unshared", "Warehouse returns", [{ id: "h-ware", label: "Seeded", created_at: "2026-10-06T08:00:00Z" }], "third-unit"),
  caseOf("c-elsewhere", "Invoice checks", [{ id: "h-inv", label: "Seeded", created_at: "2026-10-07T08:00:00Z" }], "another-unit"),
];
// R90: the reader's role gives their level on every case of their unit but the one they are Author of. The default reader holds
// work_cases (an Editor); the Viewer is another reader, holding read_cases (`world({ viewer: true })`).
const LEVELS: Reader["levels"] = { [EDITED]: "editor", [EMPTY]: "author" };
const VIEWER_LEVELS: Reader["levels"] = { [VIEWED]: "viewer" };

const conduits: CasesConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: CasesConduit;
  reader: Reader;
  cookie: string;
  csrf: string;
}

async function world(options: Partial<Omit<CasesConduitOptions, "readers">> & { rights?: string[]; conduitUrl?: string; viewer?: boolean } = {}): Promise<World> {
  const token = bearer();
  const reader: Reader = { token, unit: UNIT, rights: options.rights ?? ["investigate"], levels: options.viewer === true ? VIEWER_LEVELS : LEVELS };
  const { rights: _r, conduitUrl: _c, viewer: _v, ...answers } = options;
  const conduit = await casesConduit(byRole({ readers: [reader], cases: structuredClone(CASES), ...answers }));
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
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, reader, cookie, csrf: csrfFromPage(home.text) };
}

const listOf = (id: string): string => `${PATH}?case=${id}`;
const askOf = (id: string, step: string): string => `${PATH}?case=${id}&step=${step}`;
const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: World, fields: [string, string][], csrf: string | null = w.csrf) =>
  request(w.app)
    .post(PATH)
    .set("Cookie", w.cookie)
    .type("form")
    .send(new URLSearchParams([...(csrf === null ? [] : [["_csrf", csrf] as [string, string]]), ...fields]).toString());
const restoring = (id: string, step: string): [string, string][] => [["case", id], ["step", step]];
const writes = (calls: Call[]): Call[] => calls.filter((c) => c.method !== "GET");
const reads = (calls: Call[]): string[] => calls.filter((c) => c.method === "GET").map((c) => c.url);
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
// The page's own content: the case bar is the frame's (0.7.5 batch 8).
const mainOf = (html: string): string => /<main[^>]*>([\s\S]*?)<\/main>/.exec(withoutCaseBar(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const settled = (html: string): string =>
  html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=")[^"]*/g, "$1T").replace(/(name="_csrf" value=")[^"]*/g, "$1T");

/** The page of a path nothing serves, words and status. */
function refusalProblems(page: { status: number; text: string }, unknown: { status: number; text: string }): string[] {
  const found: string[] = [];
  if (page.status !== 404) found.push(`the status is ${page.status}, not 404`);
  if (settled(page.text) !== settled(unknown.text)) found.push("the page is not the page of a path nothing serves");
  return found;
}

/** One restore, of this step of this case, with no body. */
function restoreProblems(calls: Call[], caseId: string, step: string): string[] {
  const made = writes(calls);
  if (made.length !== 1) return [`${made.length} writes were sent, not one`];
  const [call] = made as [Call];
  const found: string[] = [];
  if (call.method !== "POST" || call.url !== `/v1/investigations/${caseId}/history/${step}`) found.push(`the write was ${call.method} ${call.url}`);
  if (call.body !== "") found.push(`it carried a body: ${call.body}`);
  if (call.headers["content-type"] !== undefined) found.push(`it said a content type: ${String(call.headers["content-type"])}`);
  return found;
}

/** The *Restore* links of the history page, by address. */
const restoreLinks = (html: string): string[] =>
  [...mainOf(html).matchAll(/<a href="([^"]*)">Restore<span class="visually-hidden">/g)].map((m) => unescape(m[1] as string));
/** The asking page's form: its action and its fields, or none. */
function askForm(html: string): { action: string; fields: [string, string][] } | undefined {
  const form = /<form method="post" action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/.exec(mainOf(html));
  if (!form) return undefined;
  return { action: form[1] as string, fields: [...(form[2] as string).matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/g)].map((m) => [m[1] as string, m[2] as string]) };
}

/** What a page may not hold in its words: an id of a case, a step, a dataset or an account, a code, a count. */
const NEVER = ["h-seed", "h-brief", "h-grow", "h-route", EDITED, VIEWED, "ds-", "acct-", "history_step_not_found", "step_not_restorable", "investigation_not_found", "right_required", UNIT];
const idProblems = (html: string): string[] => NEVER.filter((word) => mainText(html).includes(word)).map((word) => `the page's words hold ${word}`);

describe("restoring a step of a case's history (scenario CS, GR1e2)", () => {
  it("B2E8: the history keeps every every-page rule (batch 2, the kit's checkPage)", async () => {
    const w = await world();
    const list = await getAs(w, listOf(EDITED));
    await checkPage({ html: list.text, url: listOf(EDITED) });
  });

  it("B2H1: 'Seeded' and 'Expanded' are said in words a person reads, on the list and when asked to restore (REQ-053, batch 2)", async () => {
    const w = await world();
    const list = await getAs(w, listOf(EDITED));
    const text = mainOf(list.text);
    expect(text).toContain("Started the graph from an item");
    expect(text).toContain("Added what is linked to an item");
    expect(text).not.toMatch(/>\s*(Seeded|Expanded)\s*</);
  });

  it("CS111: an Editor restores a step: listed with Restore, asked with its label and time, one POST with no body, a 303 to the live graph", async () => {
    const w = await world();
    const list = await getAs(w, listOf(EDITED));
    expect(list.status).toBe(200);
    const rows = [...mainOf(list.text).matchAll(/<tr><th scope="row">([^<]*)<\/th><td>([^<]*)<\/td>/g)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual([
      ["Started the graph from an item", "2 Oct 2026 10:42 UTC"],
      ["Edited the brief", "3 Oct 2026 11:00 UTC"],
      ["Added what is linked to an item", "4 Oct 2026 12:15 UTC"],
    ]);
    expect(restoreLinks(list.text)).toEqual([askOf(EDITED, "h-seed"), askOf(EDITED, "h-grow")]);
    const asked = await getAs(w, askOf(EDITED, "h-seed"));
    expect(asked.status).toBe(200);
    expect(mainText(asked.text)).toContain(HISTORY_WORDS.asks("Started the graph from an item", "2 Oct 2026 10:42 UTC"));
    expect(mainText(asked.text)).toContain("Everyone working on this case will see the graph change.");
    expect(askForm(asked.text)).toEqual({ action: PATH, fields: [["_csrf", expect.any(String) as unknown as string], ["case", EDITED], ["step", "h-seed"]] });
    w.conduit.calls.splice(0);
    const res = await postAs(w, restoring(EDITED, "h-seed"));
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`/cases/graph?case=${EDITED}`);
    expect(restoreProblems(w.conduit.calls, EDITED, "h-seed")).toEqual([]);
    expect(reads(w.conduit.calls)).toEqual([]);
    // Planted: the anti-forgery token passed on as the body, a second call, another step.
    const call = writes(w.conduit.calls)[0]!;
    expect(restoreProblems([{ ...call, body: `_csrf=${w.csrf}` }], EDITED, "h-seed")).not.toEqual([]);
    expect(restoreProblems([call, call], EDITED, "h-seed")).not.toEqual([]);
    expect(restoreProblems([{ ...call, headers: { ...call.headers, "content-type": "application/json" } }], EDITED, "h-seed")).not.toEqual([]);
    expect(restoreProblems(w.conduit.calls, EDITED, "h-grow")).not.toEqual([]);
  });

  it("CS112: Cancel is a link back to the history page: nothing sent, and the history page asks only its three reads", async () => {
    const w = await world();
    const asked = await getAs(w, askOf(EDITED, "h-grow"));
    const cancel = [...mainOf(asked.text).matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].find((m) => m[2] === HISTORY_WORDS.cancel);
    expect(cancel?.[1] && unescape(cancel[1])).toBe(listOf(EDITED));
    // Nothing on the asking page sends but its one form.
    expect((mainOf(asked.text).match(/<form/g) ?? []).length).toBe(1);
    w.conduit.calls.splice(0);
    await getAs(w, listOf(EDITED));
    expect(writes(w.conduit.calls)).toEqual([]);
    expect(reads(w.conduit.calls)).toEqual([`/v1/investigations/${EDITED}`, `/v1/investigations/${EDITED}/history`, "/v1/investigations", ...FRAME_PATHS]);
    // Planted: Cancel drawn as a second form's button, which would send.
    const planted = asked.text.replace(`<a href="${listOf(EDITED).replace(/&/g, "&amp;")}">${HISTORY_WORDS.cancel}</a>`, `<form method="post" action="${PATH}"><button>${HISTORY_WORDS.cancel}</button></form>`);
    expect((mainOf(planted).match(/<form/g) ?? []).length).not.toBe(1);
  });

  it("CS113: a step that changed the brief: listed with no Restore; its asking page by hand says why, with no button; a hand post is the route's 409, said the same", async () => {
    const w = await world();
    const list = await getAs(w, listOf(EDITED));
    expect(restoreLinks(list.text)).not.toContain(askOf(EDITED, "h-brief"));
    expect(mainText(list.text)).toContain(HISTORY_WORDS.cannotRestore);
    w.conduit.calls.splice(0);
    const asked = await getAs(w, askOf(EDITED, "h-brief"));
    expect(asked.status).toBe(409);
    expect(mainText(asked.text)).toContain(HISTORY_WORDS.notRestorable);
    expect(askForm(asked.text)).toBeUndefined();
    expect(writes(w.conduit.calls)).toEqual([]);
    const posted = await postAs(w, restoring(EDITED, "h-brief"));
    expect(posted.status).toBe(409);
    expect(mainText(posted.text)).toContain(HISTORY_WORDS.notRestorable);
    expect(writes(w.conduit.calls).map((c) => c.url)).toEqual([`/v1/investigations/${EDITED}/history/h-brief`]);
    // Planted: Restore offered by the label's look rather than the route's `restorable` (every step offered).
    const everyStep = list.text.replace(HISTORY_WORDS.cannotRestore, `<a href="${askOf(EDITED, "h-brief").replace(/&/g, "&amp;")}">Restore<span class="visually-hidden"> x</span></a>`);
    expect(restoreLinks(everyStep)).toContain(askOf(EDITED, "h-brief"));
  });

  it("CS114: access control, the write (rule 4): a Viewer sees the steps and no Restore; the asking page offers no button; a hand post is the route's 403, said in words", async () => {
    const w = await world({ viewer: true });
    const list = await getAs(w, listOf(VIEWED));
    expect(list.status).toBe(200);
    expect(mainText(list.text)).toContain("Started the graph from an item");
    expect(restoreLinks(list.text)).toEqual([]);
    expect(mainText(list.text)).toContain(HISTORY_WORDS.needsEditor);
    w.conduit.calls.splice(0);
    const asked = await getAs(w, askOf(VIEWED, "h-route"));
    expect(asked.status).toBe(403);
    expect(mainText(asked.text)).toContain(HISTORY_WORDS.needsEditor);
    expect(askForm(asked.text)).toBeUndefined();
    expect(writes(w.conduit.calls)).toEqual([]);
    const posted = await postAs(w, restoring(VIEWED, "h-route"));
    expect(posted.status).toBe(403);
    expect(mainText(posted.text)).toContain(HISTORY_WORDS.needsEditor);
    // The Conduit refused it: the page did not decide for it.
    expect(writes(w.conduit.calls).map((c) => c.url)).toEqual([`/v1/investigations/${VIEWED}/history/h-route`]);
    // An Author is offered Restore as an Editor is.
    const author = await world({ cases: [caseOf(EMPTY, "Supplier audit", [{ id: "h-aud", label: "Expanded", created_at: "2026-10-08T08:00:00Z" }])] });
    expect(restoreLinks((await getAs(author, listOf(EMPTY))).text)).toEqual([askOf(EMPTY, "h-aud")]);
    // Planted: Restore offered on the Viewer's list.
    const offered = list.text.replace("</tbody>", `<tr><td><a href="${askOf(VIEWED, "h-route").replace(/&/g, "&amp;")}">Restore<span class="visually-hidden"> x</span></a></td></tr></tbody>`);
    expect(restoreLinks(offered)).not.toEqual([]);
  });

  it("CS115: access control, the case: no level, another unit, no such case and no right to investigate are the one 404 page everywhere; a bad address asks nothing", async () => {
    const w = await world();
    const unknown = await getAs(w, NOWHERE);
    for (const id of ["c-unshared", "c-elsewhere", "c-no-such-case"]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, listOf(id)), unknown), id).toEqual([]);
      expect(reads(w.conduit.calls), id).toEqual([`/v1/investigations/${id}`]);
      expect(refusalProblems(await getAs(w, askOf(id, "h-ware")), unknown), id).toEqual([]);
      w.conduit.calls.splice(0);
      expect(refusalProblems(await postAs(w, restoring(id, "h-ware")), unknown), id).toEqual([]);
      // A post asks nothing first: its one call is the restore, which the Conduit refuses.
      expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`), id).toEqual([`POST /v1/investigations/${id}/history/h-ware`]);
    }
    const none = await world({ rights: [] });
    const unknownNone = await getAs(none, NOWHERE);
    expect(refusalProblems(await getAs(none, listOf(EDITED)), unknownNone)).toEqual([]);
    expect(refusalProblems(await postAs(none, restoring(EDITED, "h-seed")), unknownNone)).toEqual([]);
    // An address the page cannot read is the same page, and nothing is asked.
    for (const address of [PATH, `${PATH}?case=`, `${PATH}?case=..`, `${PATH}?case=a%2Fb`, `${PATH}?case=${EDITED}&case=${VIEWED}`, `${PATH}?case=${EDITED}&step=`, `${PATH}?case=${EDITED}&step=h-seed&step=h-grow`, `${PATH}?case=${EDITED}&other=1`]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await getAs(w, address), unknown), address).toEqual([]);
      expect(w.conduit.calls, address).toEqual([]);
    }
    for (const fields of [[["case", EDITED]], [["step", "h-seed"]], [["case", EDITED], ["step", "h-seed"], ["step", "h-grow"]], [["case", EDITED], ["step", "."]], [["case", EDITED], ["step", "h-seed"], ["action", "x"]]] as [string, string][][]) {
      w.conduit.calls.splice(0);
      expect(refusalProblems(await postAs(w, fields), unknown), JSON.stringify(fields)).toEqual([]);
      expect(w.conduit.calls, JSON.stringify(fields)).toEqual([]);
    }
    // No anti-forgery token: refused before the page, and nothing sent.
    w.conduit.calls.splice(0);
    expect((await postAs(w, restoring(EDITED, "h-seed"), null)).status).toBe(403);
    expect(w.conduit.calls).toEqual([]);
    // Planted: the refusal said as a 403 with words of its own.
    expect(refusalProblems({ status: 403, text: unknown.text }, unknown)).not.toEqual([]);
    expect(refusalProblems({ status: 404, text: unknown.text.replace("</main>", "<p>You do not have access</p></main>") }, unknown)).not.toEqual([]);
  });

  it("CS116: access control, the read: the case, the history and the list, once each, in order, as the person and with nothing of the browser's; no count", async () => {
    const w = await world();
    const res = await request(w.app).get(listOf(EDITED)).set("Cookie", w.cookie).set("Origin", "https://elsewhere.test").set("Referer", "https://elsewhere.test/x");
    expect(res.status).toBe(200);
    expect(reads(w.conduit.calls)).toEqual([`/v1/investigations/${EDITED}`, `/v1/investigations/${EDITED}/history`, "/v1/investigations", ...FRAME_PATHS]);
    for (const call of w.conduit.calls) {
      expect(call.headers["authorization"]).toBe(`Bearer ${w.reader.token}`);
      expect(call.headers["cookie"]).toBeUndefined();
      expect(call.headers["origin"]).toBeUndefined();
      expect(call.headers["referer"]).toBeUndefined();
    }
    // No figure: no digit in the page's words but the steps' times.
    const words = mainText(res.text).replace(/\d{1,2} \w+ \d{4} \d{2}:\d{2} UTC/g, "");
    expect(words).not.toMatch(/\d/);
    // Planted: a count of the steps added.
    expect(mainText(res.text.replace("</h1>", "</h1><p>3 steps</p>")).replace(/\d{1,2} \w+ \d{4} \d{2}:\d{2} UTC/g, "")).toMatch(/\d/);
  });

  it("CS117: a step not in this case's history: the asking page says so from its own read and sends nothing; a hand post is the route's 404, said the same", async () => {
    const w = await world();
    w.conduit.calls.splice(0);
    const asked = await getAs(w, askOf(EDITED, "h-route"));
    expect(asked.status).toBe(404);
    expect(mainText(asked.text)).toContain(HISTORY_WORDS.notInHistory);
    expect(askForm(asked.text)).toBeUndefined();
    expect(writes(w.conduit.calls)).toEqual([]);
    const posted = await postAs(w, restoring(EDITED, "h-route"));
    expect(posted.status).toBe(404);
    expect(mainText(posted.text)).toContain(HISTORY_WORDS.notInHistory);
    expect(writes(w.conduit.calls).map((c) => c.url)).toEqual([`/v1/investigations/${EDITED}/history/h-route`]);
    // The case's own refusal is never said this way: it is the page of a path nothing serves (CS115).
    const unknown = await getAs(w, NOWHERE);
    expect(refusalProblems(await postAs(w, restoring("c-unshared", "h-ware")), unknown)).toEqual([]);
    // Planted: the step's refusal drawn as the 404 page, which hides why.
    expect(refusalProblems(posted, unknown)).not.toEqual([]);
  });

  it("CS118: a failed or unreadable read is could not be read, never an empty history; a failed restore is said; an ended session is sign in again", async () => {
    const unknownRows = [{ id: "h-x", label: "Seeded", created_at: "2026-10-02T10:42:00Z" }];
    for (const [label, options] of [
      ["the history failing", { history_answer: { status: 500, body: {} } }],
      ["the history not answered", { history_no_answer: true }],
      ["a step without restorable", { history_answer: { status: 200, body: unknownRows } }],
      ["a label the route cannot send", { history_answer: { status: 200, body: [{ ...unknownRows[0], restorable: true, label: "Something else" }] } }],
      ["a step that is not an object", { history_answer: { status: 200, body: ["h-x"] } }],
      ["the list failing", { list_answer: { status: 500, body: {} } }],
      ["a list that does not hold the case", { list_answer: { status: 200, body: [] } }],
    ] as [string, Partial<CasesConduitOptions>][]) {
      const w = await world(options);
      const res = await getAs(w, listOf(EDITED));
      expect(res.status, label).toBe(502);
      expect(mainText(res.text), label).toContain(HISTORY_WORDS.unreadable);
      expect(mainOf(res.text), label).not.toContain("<table");
      expect(mainText(res.text), label).not.toContain(HISTORY_WORDS.noSteps);
    }
    // The empty history is said in words, never an empty table.
    const empty = await world();
    const none = await getAs(empty, listOf(EMPTY));
    expect(none.status).toBe(200);
    expect(mainText(none.text)).toContain(HISTORY_WORDS.noSteps);
    expect(mainOf(none.text)).not.toContain("<table");
    // A restore that fails or is not answered.
    for (const options of [{ restore_answer: { status: 500, body: {} } }, { restore_no_answer: true }] as Partial<CasesConduitOptions>[]) {
      const w = await world(options);
      const res = await postAs(w, restoring(EDITED, "h-seed"));
      expect(res.status).toBe(502);
      expect(mainText(res.text)).toContain(HISTORY_WORDS.failed);
      expect(mainOf(res.text)).toContain(`href="/cases/graph?case=${EDITED}"`);
    }
    // A restore past the working-set cap: the route's typed refusal (rule 2), with its figures and its three options, never the 404 page.
    const limit = { error: "limit_exceeded", cap_kind: "nodes", cap: 500, would_be: 1240, options: ["filter", "promote_to_batch"] };
    const over = await world({ restore_answer: { status: 409, body: limit } });
    const capped = await postAs(over, restoring(EDITED, "h-seed"));
    expect(capped.status).toBe(409);
    expect(mainText(capped.text)).toContain(HISTORY_WORDS.tooLarge(1240, "nodes", 500));
    expect(mainText(capped.text)).toContain("Run it on the server as a batch job");
    expect(mainText(capped.text)).not.toContain("limit_exceeded");
    const unknownPage = await getAs(over, NOWHERE);
    expect(refusalProblems(capped, unknownPage)).not.toEqual([]);
    // A cap refusal the strict reader cannot read (an option missing) is could not be restored, never drawn in part.
    const odd = await world({ restore_answer: { status: 409, body: { ...limit, options: ["filter"] } } });
    const oddRes = await postAs(odd, restoring(EDITED, "h-seed"));
    expect(oddRes.status).toBe(502);
    expect(mainText(oddRes.text)).toContain(HISTORY_WORDS.failed);
    // Planted: the cap's refusal read as any other 409 (the 404 page), which says nothing of it.
    expect(refusalProblems({ status: 404, text: unknownPage.text }, unknownPage)).toEqual([]);
    expect(mainText(unknownPage.text)).not.toContain(HISTORY_WORDS.tooLarge(1240, "nodes", 500));
    // A refusal the page does not know (a 409 of another kind) is a restore not done, never the 404 page.
    const other = await world({ restore_answer: { status: 409, body: { error: "original_layer_read_only", detail: "x" } } });
    const otherRes = await postAs(other, restoring(EDITED, "h-seed"));
    expect(otherRes.status).toBe(502);
    expect(mainText(otherRes.text)).toContain(HISTORY_WORDS.failed);
    // The Conduit not there at all.
    const gone = await world({ conduitUrl: "http://127.0.0.1:9" });
    expect((await getAs(gone, listOf(EDITED))).status).toBe(502);
    expect((await postAs(gone, restoring(EDITED, "h-seed"))).status).toBe(502);
    // An ended session: a bearer the Conduit does not know is a 401 on every call.
    const ended = await world({ history_answer: { status: 401, body: { detail: "Not authenticated" } } });
    const said = await getAs(ended, listOf(EDITED));
    expect(said.status).toBe(401);
    const endedPost = await world({ restore_answer: { status: 401, body: { detail: "Not authenticated" } } });
    expect((await postAs(endedPost, restoring(EDITED, "h-seed"))).status).toBe(401);
    // Planted: a failed history drawn as none.
    expect(mainText(none.text)).not.toContain(HISTORY_WORDS.unreadable);
  });

  it("CS119: no step id, case id or code in the page's words: a step is its label and time; an id is an address's or a form's value", async () => {
    const w = await world();
    const viewer = await world({ viewer: true });
    for (const path of [listOf(EDITED), askOf(EDITED, "h-seed"), askOf(EDITED, "h-brief"), askOf(EDITED, "h-route")]) {
      expect(idProblems((await getAs(w, path)).text), path).toEqual([]);
    }
    for (const path of [listOf(VIEWED), askOf(VIEWED, "h-route")]) expect(idProblems((await getAs(viewer, path)).text), path).toEqual([]);
    for (const fields of [restoring(EDITED, "h-brief"), restoring(EDITED, "h-route")]) {
      expect(idProblems((await postAs(w, fields)).text), JSON.stringify(fields)).toEqual([]);
    }
    expect(idProblems((await postAs(viewer, restoring(VIEWED, "h-route"))).text)).toEqual([]);
    // The ids are there, as values.
    const list = await getAs(w, listOf(EDITED));
    expect(list.text).toContain("step=h-seed");
    // Planted: a step's id drawn beside its label.
    expect(idProblems(list.text.replace('<th scope="row">Started the graph from an item</th>', '<th scope="row">Started the graph from an item (h-seed)</th>'))).not.toEqual([]);
  });

  it("CS120: the live graph page has the link History and restore, drawn on the server outside the canvas, for every reader who may open it", async () => {
    // FC2 (the final prototype's one row): the graph's tools, this link among them, are in the case's row's More tools, which the
    // frame draws above the page's own content, so the whole page is read here, not its main alone; the canvas's region still is not.
    // Where the row already holds the history page's address (its own "The case's history"), the graph's is not repeated (each address
    // once, `withMoreTools`), so the link is found by its address, under either name.
    const w = await world();
    const viewer = await world({ viewer: true });
    for (const [who, id] of [[w, EDITED], [viewer, VIEWED]] as const) {
      const res = await getAs(who, `/cases/graph?case=${id}`);
      expect(res.status, id).toBe(200);
      const graphRegion = /<div class="live-graph__graph"[\s\S]*?<p id="live-graph-scripts-off">/.exec(res.text)?.[0] ?? "";
      const outside = res.text.replace(graphRegion, "");
      const links = [...outside.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [unescape(m[1] as string), m[2]]);
      const named = links.filter(([href]) => href === listOf(id)).map(([, text]) => unescape(text as string));
      expect(named.length, id).toBe(1);
      // P3 (R225): under the row's Case, as "Case history".
      expect([LIVE_WORDS.history, "Case history"], id).toContain(named[0]);
    }
    // Planted: the link inside the canvas's region, which is hidden with scripts off.
    const res = await getAs(w, `/cases/graph?case=${EDITED}`);
    // FC2: the link is an item of the row's More tools, so the plant takes it from there (every copy of it).
    const moved = res.text.replace(new RegExp(`<li><a href="${listOf(EDITED).replace(/[?]/g, "\\?")}">[^<]*</a></li>`, "g"), "").replace('<p class="live-graph__announce"', `<p><a href="${listOf(EDITED)}">${LIVE_WORDS.history}</a></p><p class="live-graph__announce"`);
    const region = /<div class="live-graph__graph"[\s\S]*?<p id="live-graph-scripts-off">/.exec(moved)?.[0] ?? "";
    expect([...moved.replace(region, "").matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => unescape(m[1] as string))).not.toContain(listOf(EDITED));
  });

  it("CS121: both pages are whole with scripts off: no script but the data block, no handler or inline style, every control a native link or button (the walks are the keyboard's and scripts-off specs')", async () => {
    const w = await world();
    const problems = (html: string): string[] => {
      const found: string[] = [];
      const main = mainOf(html);
      if (/<script(?![^>]*type="application\/json")/.test(main)) found.push("a script in the page");
      if (/\son[a-z]+=/.test(main)) found.push("an inline handler");
      if (/\sstyle=/.test(main)) found.push("an inline style");
      if (/tabindex="(?!-1)/.test(main) || /role="button"/.test(main)) found.push("a control that is not a native link or button");
      if (/<button(?![^>]*type="submit")/.test(main)) found.push("a button that is not a form's submit");
      return found;
    };
    for (const path of [listOf(EDITED), askOf(EDITED, "h-seed"), askOf(EDITED, "h-brief")]) expect(problems((await getAs(w, path)).text), path).toEqual([]);
    expect(problems((await getAs(await world({ viewer: true }), listOf(VIEWED))).text)).toEqual([]);
    // The asking page's one form posts without a script, to this page.
    expect(askForm((await getAs(w, askOf(EDITED, "h-seed"))).text)?.action).toBe(PATH);
    // Planted: the Restore drawn as a button that needs a script.
    const list = (await getAs(w, listOf(EDITED))).text;
    expect(problems(list.replace("<td><a href=", '<td><button type="button" onclick="go()">x</button><a href='))).not.toEqual([]);
  });

  it("CS122: the fixture refuses as the routes do, and the page says each refusal in its words, never the Conduit's", async () => {
    const w = await world();
    const ask = async (path: string, token = w.reader.token): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${w.conduit.url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      return { status: res.status, body: await res.json() };
    };
    const H = (id: string, step: string) => `/v1/investigations/${id}/history/${step}`;
    expect(await ask(H(EDITED, "h-seed"), "unknown")).toMatchObject({ status: 401 });
    expect(await ask(H("c-unshared", "h-ware"))).toEqual({ status: 404, body: NOT_FOUND_CASE });
    expect(await ask(H("c-elsewhere", "h-inv"))).toEqual({ status: 404, body: NOT_FOUND_CASE });
    const viewer = await world({ viewer: true });
    const asViewer = { method: "POST", headers: { Authorization: `Bearer ${viewer.reader.token}` } };
    expect((await fetch(`${viewer.conduit.url}${H(VIEWED, "h-route")}`, asViewer)).status).toBe(403);
    expect(await ask(H(EDITED, "h-route"))).toEqual({ status: 404, body: { error: "history_step_not_found" } });
    expect(await ask(H(EDITED, "h-brief"))).toEqual({ status: 409, body: { detail: { error: "step_not_restorable" } } });
    expect(await ask(H(EDITED, "h-grow"))).toEqual({ status: 200, body: { seq: 4, op: "snapshot", nodes: [], edges: [], withheld: null } });
    const none = await world({ rights: [] });
    const refusedRight = await fetch(`${none.conduit.url}${H(EDITED, "h-seed")}`, { method: "POST", headers: { Authorization: `Bearer ${none.reader.token}` } });
    expect({ status: refusedRight.status, body: await refusedRight.json() }).toEqual({ status: 403, body: rightRefusal("investigate") });
    // The page's words for each, never the Conduit's.
    for (const [who, fields, said] of [
      [viewer, restoring(VIEWED, "h-route"), HISTORY_WORDS.needsEditor],
      [w, restoring(EDITED, "h-brief"), HISTORY_WORDS.notRestorable],
      [w, restoring(EDITED, "h-route"), HISTORY_WORDS.notInHistory],
    ] as [World, [string, string][], string][]) {
      const res = await postAs(who, fields);
      expect(mainText(res.text)).toContain(said);
      expect(mainText(res.text)).not.toMatch(/this needs the|history_step_not_found|step_not_restorable/);
    }
  });
});
