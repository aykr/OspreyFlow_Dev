/**
 * *Show all on graph* and *Save as a view* under an answer on a case's GOV.UK Ask & Chat page, scripts off (slice GA1e; v0.6.0 #5 and
 * ADR-145 Amendment 17 as the workspace built them; ADR-152 decisions 1, 5, 6 and 7; rules 2, 3 and 7; FUNCTIONS row `ask-chat`;
 * scenario AC's rows AC59 to AC72, written first). `tests/glass_trees/test_govuk_ask_scenario.py` holds the rows and this file in step,
 * and holds the fixture's answers to the two writes, and its refusals of them, to the real routes run in process over the same world.
 *
 * The React-first proof is the workspace's (`apps/workspace/src/questions/AnswerActions.tsx`, `App.tsx`'s *Show all on graph*). The proof
 * here is the real service started for the GOV.UK tree, the real page list, and the two fixtures behind one address (`askServer.ts`'s
 * `askConduits`): the ask fixture (`askConduit.ts`), which now refuses `POST .../working-set/add-by-ids` and `POST .../views` as the routes
 * do, in their order, and the cases fixture, which draws the live graph page the add lands on. It merges after GG2e, and so after WS4b.
 *
 * Which test fails if the invariant is broken (rule 12), each with its planted fault (rule 15):
 *  - an action offered on an answer with no item, Save on links alone, Show all to a Viewer, an action in a view   -> AC59
 *  - the ids of another answer, or of every answer, sent; an id twice; a second write                             -> AC60
 *  - the items not shown named, or not counted                                                                    -> AC61
 *  - past the cap a part of the ids sent again to fit, Save as a view not first                                   -> AC62
 *  - a layout, a filter or a window sent with the save; the banner said twice                                     -> AC63
 *  - the first 10,000 nodes saved, a wrong name sent                                                              -> AC64
 *  - the add sent for an answer not in the conversation, or with no ids                                            -> AC65
 *  - a refusal shown raw, said as done, or a 404 told apart                                                        -> AC66
 *  - a node's or a link's id written into the page, its hidden fields included                                     -> AC67
 *  - a write outside the anti-forgery check                                                                        -> AC68
 *  - the two functions written again in the workspace, or changed in the move                                       -> AC69
 *  - a form out of the tab order                                                                                   -> AC70
 *  - the live page selecting nothing, or what is not the answer's                                                 -> AC71
 *  - a fixture that lets a Viewer add, or reads the body before the level                                          -> AC72
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";
import type * as Real from "@ospreyflow/glass-shared";
import { answerIds, answerViewName } from "@ospreyflow/glass-shared";

import { answerParam, answerSelection } from "../../modules/graph/liveAnswer.js";
import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import type * as Stub from "../../server/types/glassShared.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { SAVED_AT, askWorld, savedViewId } from "./askConduit.js";
import type { Answer, AskConduit, AskConduitOptions, World } from "./askConduit.js";
import { askConduits } from "./askServer.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`: these hold the two moved functions' declarations there to the
// package's own types, both ways, so a shape the package changes fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const ACTIONS_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.answerIds, typeof Stub.answerIds>,
  Conforms<typeof Stub.answerIds, typeof Real.answerIds>,
  Conforms<typeof Real.answerViewName, typeof Stub.answerViewName>,
  Conforms<Real.AnswerIds, Stub.AnswerIds>,
  Conforms<Stub.AnswerIds, Real.AnswerIds>,
] = [true, true, true, true, true];

const CORE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const read = (...parts: string[]): string => readFileSync(join(CORE, ...parts), "utf8");

const WORLD: World = askWorld();
const CASE = WORLD.case_id;
const THE_PAGE = `/cases/ask?case=${CASE}`;
const NOWHERE = "/nothing-is-served-here";
/** The two answers that stand for items: a graph fact's two nodes and its link (the third answer), and a record the search found (the
 * fifth on the senior's conversation, the fourth on the junior's). */
const SHOWN = "q-graph-in";
const FOUND = "q-case";
const ADD_PATH = `/v1/investigations/${CASE}/working-set/add-by-ids`;
const SAVE_PATH = `/v1/investigations/${CASE}/views`;
const QUESTIONS = `GET /v1/investigations/${CASE}/questions`;
const LIVE = (answer: string): string => `/cases/graph?case=${CASE}&answer=${answer}`;
const shownName = "Answer: Who is Vance linked to?";
const foundName = "Answer: Where is the Kestrel mentioned?";

// The page's words, written out here: not made by the page's own module.
const W = {
  showAll: "Show all on graph",
  saveAsView: "Save as a view",
  viewName: "View name",
  put: (n: number): string => `${n} ${n === 1 ? "item" : "items"} put on the case's graph.`,
  notShown: (n: number): string => `${n} could not be shown.`,
  capTitle: "Too many for the graph",
  capSays: "Too many for the canvas: 5 nodes against a limit of 4.",
  nothingAdded: "Nothing has been added.",
  keepsAll: "Save as a view keeps them all: a saved view is not drawn on the graph, so the graph's limit does not apply to it.",
  saveSmaller: "Save a smaller view…",
  toConversation: "Go to the case's conversation",
  editorNeeded: "You need the Editor level on this case to change its graph. Nothing was added.",
  notAdded: "may or may not have been put on the case's graph",
  toGraph: "Go to the live graph",
  saved: (name: string): string => `Saved as a view: ${name}.`,
  open: "Open the view",
  tooManyToSave: "This answer stands for 10,001 items; a view can hold at most 10,000. Nothing was saved.",
  enterName: "Enter a name for the view",
  longName: "The name must be 200 characters or fewer",
  notSaved: "may or may not have been saved",
  cannotSave: "You cannot save views in this case. Nothing was saved.",
  needsScripts: "needs scripts",
};

// ------------------------------------------------------------------------------------------------ the world

interface Signed {
  app: Express;
  conduit: AskConduit;
  token: string;
  cookie: string;
  csrf: string;
}

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.();
});

async function signedIn(options: Omit<AskConduitOptions, "readers"> & { as?: string } = {}): Promise<Signed> {
  const token = bearer();
  const { as = "senior", ...answers } = options;
  const both = await askConduits(token, as, answers);
  stops.push(both.stop);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    // A body of 10,001 ids is never posted by the page, so the forwarder's limit is the test's own.
    forward: { conduitUrl: both.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  if (res.status !== 302) throw new Error(`sign-in answered ${res.status}`);
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  both.ask.calls.splice(0);
  return { app, conduit: both.ask, token, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: Signed, path = THE_PAGE) => request(w.app).get(path).set("Cookie", w.cookie);
const postAs = (w: Signed, fields: Record<string, string> | string, path = THE_PAGE) =>
  request(w.app).post(path).set("Cookie", w.cookie).type("form").send(typeof fields === "string" ? fields : new URLSearchParams({ _csrf: w.csrf, ...fields }).toString());
const show = (w: Signed, answer: string, path = THE_PAGE) => postAs(w, { action: "show", answer_id: answer }, path);
const save = (w: Signed, answer: string, name: string, path = THE_PAGE) => postAs(w, { action: "save", answer_id: answer, name }, path);
const calls = (c: AskConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
const writes = (c: AskConduit): string[] => c.calls.filter((call) => call.method === "POST").map((call) => `${call.url} ${call.body}`);

/** The senior's conversation with one answer changed (an override the strict reader takes, drawn as the route would send it). */
function conversationWith(change: (answers: Answer[]) => void): Answer[] {
  const sent = askWorld().sent.senior;
  change(sent);
  return sent;
}
/** An answer's items as the shared package works them out (the fixture's `Answer` holds its markers loosely typed). */
const idsOf = (answer: Answer): Real.AnswerIds => answerIds(answer as unknown as Real.AnswerMarkers);
const answerOf = (answers: Answer[], id: string): Answer => {
  for (const answer of answers) if (answer.id === id) return answer;
  throw new Error(`no answer ${id}`);
};

// ------------------------------------------------------------------------------------------------ reading a page

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const planted = (html: string, old: string, now: string): string => {
  expect(html, `the plant's anchor ${old}`).toContain(old);
  return html.replace(old, now);
};

interface ActionForm {
  action: string;
  answer: string | undefined;
  button: string;
  name: string | undefined;
  nameId: string | undefined;
  labelled: boolean;
  csrf: boolean;
  address: string | undefined;
  fields: string[];
}

/** Every form of an answer's actions: its button's action, its hidden answer, its words as a reader hears them, its name field. */
function actionForms(html: string): ActionForm[] {
  return [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)]
    .map(([, attrs, body]) => ({ attrs: attrs as string, body: body as string }))
    .filter((f) => /name="answer_id"/.test(f.body))
    .map((f) => {
      const input = /<input\b[^>]*\sname="name"[^>]*>/.exec(f.body)?.[0];
      const nameId = input === undefined ? undefined : attr(input, "id");
      // The pack's button (0.7.5 slice A1): its attributes in its own order, its words as text and the question in its `aria-label`,
      // which is how a reader hears it; the pack's field's label is `govuk-label`.
      const button = /<button\b([^>]*)>([\s\S]*?)<\/button>/.exec(f.body);
      const buttonAttrs = button?.[1] ?? "";
      return {
        action: /\stype="submit"/.test(buttonAttrs) && attr(buttonAttrs, "name") === "action" ? (attr(buttonAttrs, "value") ?? "") : "",
        answer: /<input type="hidden" name="answer_id" value="([^"]*)">/.exec(f.body)?.[1],
        button: unescape(attr(buttonAttrs, "aria-label") ?? textOf(button?.[2] ?? "")),
        name: input === undefined ? undefined : unescape(attr(input, "value") ?? ""),
        nameId,
        labelled: nameId !== undefined && new RegExp(`<label class="govuk-label" for="${nameId}">\\s*${W.viewName}\\s*</label>`).test(f.body),
        csrf: /<input type="hidden" name="_csrf" value="[^"]+">/.test(f.body),
        address: attr(f.attrs, "action"),
        fields: [...f.body.matchAll(/<(?:input|textarea|select|button)\b[^>]*\sname="([^"]+)"/g)].map((m) => m[1] as string),
      };
    });
}
const offered = (html: string): string[] => actionForms(html).map((f) => `${f.action} ${f.answer ?? ""}`);

/** The page's stops, in its order, as a reader hears each. */
function stopsOf(html: string): string[] {
  const found: string[] = [];
  for (const m of strip(html).matchAll(/<(a|button|textarea)\b([^>]*)>([\s\S]*?)<\/\1>|<(input)\b([^>]*)>/g)) {
    const tag = (m[1] ?? m[4]) as string;
    const attrs = (m[2] ?? m[5]) as string;
    if (tag === "input" && /\stype="hidden"/.test(attrs)) continue;
    if (tag === "a" && attr(attrs, "href") === undefined) continue;
    if (attr(attrs, "tabindex") === "-1") continue;
    // A button as a reader hears it: its `aria-label`, where the pack's button carries the question (0.7.5 slice A1).
    found.push(tag === "textarea" ? "textarea" : tag === "input" ? `input ${attr(attrs, "id") ?? ""}` : unescape(attr(attrs, "aria-label") ?? textOf(m[3] ?? "")));
  }
  return found;
}

/** Every node's and link's id in the world: none may be anywhere in a page, its hidden fields included (rule 7). */
const ITEM_IDS = [...WORLD.view.nodes.map((n) => n.id), ...WORLD.view.links.map((l) => l.id), ...WORLD.outside_the_view.map((n) => n.id)];
const itemIdProblems = (html: string): string[] => ITEM_IDS.filter((id) => strip(html).includes(id)).map((id) => `the page holds ${id}`);

/** A post's body as the routes take it, compared whole: exactly these fields, nothing of the form. */
function bodyProblems(made: string[], path: string, want: unknown): string[] {
  const sent = made.filter((m) => m.startsWith(`${path} `)).map((m) => m.slice(path.length + 1));
  if (sent.length !== 1) return [`${sent.length} posts to ${path}, not one`];
  return sent[0] === JSON.stringify(want) ? [] : [`${path} was sent ${sent[0]}, not ${JSON.stringify(want)}`];
}

/** How many writes were sent: exactly `n`, never a second sent to fit. */
const writeCountProblems = (made: string[], n: number): string[] => (made.length === n ? [] : [`${made.length} writes were sent, not ${n}`]);

const addOf = (answer: string) => {
  const held = WORLD.adding.answers.find((a) => a.reader === "senior" && JSON.stringify(a.node_ids) === JSON.stringify(idsOf(answerOf(WORLD.sent.senior, answer)).nodeIds));
  if (held === undefined) throw new Error(`the world holds no add of ${answer}`);
  return { node_ids: held.node_ids, link_ids: held.link_ids };
};

// ------------------------------------------------------------------------------------------------ the cases

describe("an answer's actions on the GOV.UK Ask & Chat page (scenario AC, slice GA1e)", () => {
  it("AC59: an Editor is offered both actions under each answer with items, a Viewer Save alone, links alone Show all alone; none in a view", async () => {
    const editor = await getAs(await signedIn());
    expect(offered(editor.text)).toEqual([`show ${SHOWN}`, `save ${SHOWN}`, `show ${FOUND}`, `save ${FOUND}`]);
    const forms = actionForms(editor.text);
    expect(forms.map((f) => f.name)).toEqual([undefined, shownName, undefined, foundName]);
    expect(forms.every((f) => f.csrf && f.address === undefined)).toBe(true);
    expect(forms.filter((f) => f.action === "save").every((f) => f.labelled)).toBe(true);
    // Named for a screen reader by the question, so each is told apart.
    expect(forms.map((f) => f.button)).toEqual([`${W.showAll} for “Who is Vance linked to?”`, `${W.saveAsView} for “Who is Vance linked to?”`, `${W.showAll} for “Where is the Kestrel mentioned?”`, `${W.saveAsView} for “Where is the Kestrel mentioned?”`]);
    const viewer = await getAs(await signedIn({ as: "junior" }));
    expect(offered(viewer.text)).toEqual([`save ${SHOWN}`, `save ${FOUND}`]);
    // An answer whose facts name a link and no node: Show all alone, as the workspace offers it.
    const linksAlone = conversationWith((a) => (answerOf(a, SHOWN).graph_citations = [{ ...answerOf(a, SHOWN).graph_citations[0], node_ids: [] }]));
    expect(offered((await getAs(await signedIn({ answer: { status: 200, body: linksAlone } }))).text)).toEqual([`show ${SHOWN}`, `show ${FOUND}`, `save ${FOUND}`]);
    // Rights that cannot be read offer neither; a saved view's conversation is the page of a path nothing serves (FC1, AC46), so neither.
    expect(offered((await getAs(await signedIn({ rights_answer: { status: 500, body: { detail: "down" } } }))).text)).toEqual([]);
    const inView = await getAs(await signedIn({ answer: { status: 200, body: WORLD.sent.senior } }), `${THE_PAGE}&view=v-berths`);
    expect(inView.status).toBe(404);
    expect(offered(inView.text)).toEqual([]);
    // The plant: an action drawn under an answer with no item (the first).
    const first = /<p id="answer-1" tabindex="-1">[^<]*<\/p>/.exec(editor.text)?.[0] as string;
    // In the pack's button's own shape (0.7.5 slice A1).
    const onFirst = planted(editor.text, first, `${first}<form method="post"><input type="hidden" name="answer_id" value="q-old"><button type="submit" name="action" value="show" class="govuk-button govuk-button--secondary" data-module="govuk-button">x</button></form>`);
    expect(offered(onFirst)).not.toEqual(offered(editor.text));
  });

  it("AC60: Show all on graph reads the conversation once, sends one add of exactly the answer's ids, and 303s to the live graph", async () => {
    const w = await signedIn();
    const res = await show(w, SHOWN);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(LIVE(SHOWN));
    expect(calls(w.conduit)).toEqual([QUESTIONS, `POST ${ADD_PATH}`]);
    const want = { node_ids: ["n-vance", "n-marchbank"], link_ids: ["l-assoc"] };
    expect(idsOf(answerOf(WORLD.sent.senior, SHOWN))).toEqual({ nodeIds: want.node_ids, linkIds: want.link_ids });
    expect(bodyProblems(writes(w.conduit), ADD_PATH, want)).toEqual([]);
    const live = await getAs(w, LIVE(SHOWN));
    expect(live.status).toBe(200);
    expect(mainText(live.text)).toContain(W.put(3));
    expect(mainText(live.text)).not.toContain("could not be shown");
    // Said once: the page again says nothing of it.
    expect(mainText((await getAs(w, LIVE(SHOWN))).text)).not.toContain(W.put(3));
    // The search's record, alone.
    w.conduit.calls.splice(0);
    expect((await show(w, FOUND)).headers["location"]).toBe(LIVE(FOUND));
    expect(bodyProblems(writes(w.conduit), ADD_PATH, addOf(FOUND))).toEqual([]);
    // The plant: the ids of every answer in the conversation sent.
    const every = WORLD.sent.senior.map((a) => idsOf(a));
    const all = { node_ids: [...new Set(every.flatMap((i) => i.nodeIds))], link_ids: [...new Set(every.flatMap((i) => i.linkIds))] };
    expect(bodyProblems([`${ADD_PATH} ${JSON.stringify(all)}`], ADD_PATH, addOf(FOUND))).not.toEqual([]);
  });

  it("AC61: two the route could not show are counted, never named", async () => {
    const w = await signedIn({ add_answer: WORLD.adding.gone });
    expect((await show(w, SHOWN)).status).toBe(303);
    const live = await getAs(w, LIVE(SHOWN));
    expect(mainText(live.text)).toContain(`${W.put(1)} ${W.notShown(2)}`);
    expect(mainText(live.text)).not.toMatch(/MARCHBANK|Marchbank/);
    expect(itemIdProblems(live.text)).toEqual([]);
    // The plant: the missing ones named.
    expect(itemIdProblems(planted(live.text, W.notShown(2), `${W.notShown(2)} (n-marchbank, l-assoc)`))).not.toEqual([]);
  });

  it("AC62: past the cap nothing is added, and the three choices are offered, Save as a view first; one add, never part of the ids again", async () => {
    const w = await signedIn({ add_answer: WORLD.adding.cap });
    const res = await show(w, SHOWN);
    expect(res.status).toBe(409);
    const text = mainText(res.text);
    for (const said of [W.capTitle, W.capSays, W.nothingAdded, W.keepsAll]) expect(text).toContain(said);
    expect(writeCountProblems(writes(w.conduit), 1)).toEqual([]);
    // The choices in order: Save as a view (its form, the name filled), then Save a smaller view…, then the way back.
    const choices = stopsOf(res.text).slice(4);
    expect(choices).toEqual(["input view-name-3", `${W.saveAsView} for “Who is Vance linked to?”`, W.saveSmaller, W.toConversation, "Back to the case", "Back to Home", "Accessibility statement", "Cookies", "About this service"]);
    expect(actionForms(res.text).map((f) => [f.action, f.answer, f.name])).toEqual([["save", SHOWN, shownName]]);
    expect(mainOf(res.text)).toContain(`href="/cases?case=${CASE}#saved-views"`);
    expect(itemIdProblems(res.text)).toEqual([]);
    // The plant: a part of the ids sent again to fit.
    const again = `${ADD_PATH} ${JSON.stringify({ node_ids: ["n-vance"], link_ids: [] })}`;
    expect(writeCountProblems([...writes(w.conduit), again], 1)).not.toEqual([]);
  });

  it("AC63: Save as a view sends exactly the name and the answer's nodes, then 303s to the answer, where the saved view is said once", async () => {
    const w = await signedIn();
    const res = await save(w, SHOWN, shownName);
    expect(res.status).toBe(303);
    expect(res.headers["location"]).toBe(`${THE_PAGE}#answer-3`);
    expect(calls(w.conduit)).toEqual([QUESTIONS, `POST ${SAVE_PATH}`]);
    expect(bodyProblems(writes(w.conduit), SAVE_PATH, { name: shownName, node_ids: ["n-vance", "n-marchbank"] })).toEqual([]);
    const page = await getAs(w);
    expect(mainText(page.text)).toContain(W.saved(shownName));
    expect(mainOf(page.text)).toContain(`<a href="/cases/views?case=${CASE}&amp;view=${savedViewId(1)}">${W.open}</a>`);
    expect(mainText((await getAs(w)).text)).not.toContain(W.saved(shownName));
    // A name typed is sent as typed, its spaces at either end taken off; a Viewer saves too.
    const viewer = await signedIn({ as: "junior" });
    expect((await save(viewer, FOUND, "  Kestrel sightings ")).headers["location"]).toBe(`${THE_PAGE}#answer-4`);
    expect(bodyProblems(writes(viewer.conduit), SAVE_PATH, { name: "Kestrel sightings", node_ids: ["n-vance"] })).toEqual([]);
    expect(SAVED_AT).toBe("2026-11-29T12:00:00Z");
    // The plant: a layout sent with it.
    expect(bodyProblems([`${SAVE_PATH} ${JSON.stringify({ name: shownName, node_ids: ["n-vance", "n-marchbank"], layout: {} })}`], SAVE_PATH, { name: shownName, node_ids: ["n-vance", "n-marchbank"] })).not.toEqual([]);
  });

  it("AC64: 10,001 nodes are refused on the page with the figure; a name empty, of spaces or too long is the error summary; nothing sent", async () => {
    const many = conversationWith((a) => (answerOf(a, SHOWN).graph_citations = [{ ...answerOf(a, SHOWN).graph_citations[0], node_ids: Array.from({ length: 10_001 }, (_, i) => `n-many-${i}`) }]));
    const w = await signedIn({ answer: { status: 200, body: many } });
    const res = await save(w, SHOWN, shownName);
    expect(res.status).toBe(422);
    expect(mainText(res.text)).toContain(W.tooManyToSave);
    expect(writeCountProblems(writes(w.conduit), 0)).toEqual([]);
    const n = await signedIn();
    for (const [name, says] of [["", W.enterName], ["   ", W.enterName], ["x".repeat(201), W.longName]] as const) {
      const wrong = await save(n, SHOWN, name);
      expect(wrong.status, JSON.stringify(name)).toBe(422);
      expect(mainOf(wrong.text)).toContain(`<a href="#view-name-3">${says}</a>`);
      expect(actionForms(wrong.text).find((f) => f.answer === SHOWN && f.action === "save")?.name).toBe(name);
    }
    // 200 characters, each two code units long, are 200 characters.
    const wide = "𝒜".repeat(200);
    expect((await save(n, SHOWN, wide)).status).toBe(303);
    expect(writes(n.conduit)).toHaveLength(1);
    // The plant: the first 10,000 sent.
    const cut = { name: shownName, node_ids: Array.from({ length: 10_000 }, (_, i) => `n-many-${i}`) };
    expect(writeCountProblems([`${SAVE_PATH} ${JSON.stringify(cut)}`], 0)).not.toEqual([]);
  });

  it("AC65: an answer not in the reader's conversation, empty, twice, with no item, a view named or another field: the 404 page, nothing written", async () => {
    const w = await signedIn();
    const nowhere = await getAs(w, NOWHERE);
    const posts: [string, string][] = [
      ["hidden from every reader", new URLSearchParams({ _csrf: w.csrf, action: "show", answer_id: "q-graph-out" }).toString()],
      ["made up", new URLSearchParams({ _csrf: w.csrf, action: "save", answer_id: "q-nope", name: "x" }).toString()],
      ["empty", new URLSearchParams({ _csrf: w.csrf, action: "show", answer_id: "" }).toString()],
      ["twice", `_csrf=${encodeURIComponent(w.csrf)}&action=show&answer_id=${SHOWN}&answer_id=${FOUND}`],
      ["no item", new URLSearchParams({ _csrf: w.csrf, action: "show", answer_id: "q-old" }).toString()],
      ["no item to save", new URLSearchParams({ _csrf: w.csrf, action: "save", answer_id: "q-documents", name: "x" }).toString()],
      ["another field", new URLSearchParams({ _csrf: w.csrf, action: "show", answer_id: SHOWN, node_ids: "n-vance" }).toString()],
      ["a save with no name", new URLSearchParams({ _csrf: w.csrf, action: "save", answer_id: SHOWN }).toString()],
    ];
    for (const [label, body] of posts) {
      w.conduit.calls.splice(0);
      const res = await postAs(w, body);
      expect(res.status, label).toBe(404);
      expect(mainOf(res.text), label).toBe(mainOf(nowhere.text));
      expect(writes(w.conduit), label).toEqual([]);
    }
    // In a saved view's conversation the actions are not this part's: a post naming a view writes nothing.
    w.conduit.calls.splice(0);
    const inView = await show(w, SHOWN, `${THE_PAGE}&view=v-berths`);
    expect(inView.status).toBe(404);
    expect(writes(w.conduit)).toEqual([]);
    // Hidden by the route from this reader: the junior is not sent the debrief's answer, so its id is no answer of theirs.
    const junior = await signedIn({ as: "junior" });
    expect((await save(junior, "q-secret", "x")).status).toBe(404);
    expect(writes(junior.conduit)).toEqual([]);
    // The plant: with an answer of the conversation, the add is sent.
    w.conduit.calls.splice(0);
    await show(w, SHOWN);
    expect(writes(w.conduit)).toHaveLength(1);
  });

  it("AC66: a Viewer's Show all is the route's 403 in words; no answer is may-or-may-not; a 401 is to sign in; the route's 404 is the 404 page", async () => {
    const viewer = await signedIn({ as: "junior" });
    const refused = await show(viewer, SHOWN);
    expect(refused.status).toBe(403);
    expect(mainText(refused.text)).toContain(W.editorNeeded);
    expect(mainText(refused.text)).not.toContain("editor needed");
    expect(writes(viewer.conduit)).toHaveLength(1);
    const silent = await show(await signedIn({ add_no_answer: true }), SHOWN);
    expect(silent.status).toBe(502);
    expect(mainText(silent.text)).toContain(W.notAdded);
    expect(mainOf(silent.text)).toContain(`href="/cases/graph?case=${CASE}"`);
    expect(mainText(silent.text)).not.toContain(W.put(3));
    const failed = await show(await signedIn({ add_answer: { status: 500, body: { detail: "Internal Server Error" } } }), SHOWN);
    expect(failed.status).toBe(502);
    const unsaved = await save(await signedIn({ save_no_answer: true }), SHOWN, shownName);
    expect(unsaved.status).toBe(502);
    expect(mainText(unsaved.text)).toContain(W.notSaved);
    expect(mainText(unsaved.text)).not.toContain("Saved as a view:");
    const noRight = await save(await signedIn({ save_answer: WORLD.saving.refusals.no_right }), SHOWN, shownName);
    expect(noRight.status).toBe(403);
    // 0.7.5 slice A2 (REQ-044): the route's 403 names the right it wants, so the page says that right in words and who gives it.
    expect(mainText(noRight.text)).toContain("You need the right “Investigate” to save a view. Nothing was saved.");
    expect(mainText(noRight.text)).toContain("Ask an administrator to give it to you.");
    const ended = await show(await signedIn({ add_answer: { status: 401, body: { detail: "Not authenticated" } } }), SHOWN);
    expect(ended.status).toBe(401);
    const gone = await show(await signedIn({ add_answer: WORLD.adding.refusals.no_case }), SHOWN);
    expect(gone.status).toBe(404);
    // The plant: the route's words shown raw.
    expect(mainText(planted(refused.text, W.editorNeeded, "editor needed"))).toContain("editor needed");
  });

  it("AC67: no node's or link's id is anywhere in the page, its hidden fields included: the answer's own id is the only one its actions carry", async () => {
    for (const as of ["senior", "junior"]) {
      const page = await getAs(await signedIn({ as }));
      expect(itemIdProblems(page.text), as).toEqual([]);
      expect(actionForms(page.text).every((f) => JSON.stringify(f.fields) === JSON.stringify(f.action === "save" ? ["_csrf", "answer_id", "name", "action"] : ["_csrf", "answer_id", "action"])), as).toBe(true);
    }
    // The plant: a node's id written into a hidden field.
    const page = await getAs(await signedIn());
    expect(itemIdProblems(planted(page.text, `value="${SHOWN}">`, `value="${SHOWN}"><input type="hidden" name="node_ids" value="n-vance">`))).not.toEqual([]);
  });

  it("AC68: an action posted with no _csrf, or another session's, is refused and sends nothing (I17)", async () => {
    const w = await signedIn();
    const other = await signedIn();
    for (const token of [undefined, "", other.csrf]) {
      w.conduit.calls.splice(0);
      const body = new URLSearchParams({ action: "show", answer_id: SHOWN, ...(token === undefined ? {} : { _csrf: token }) }).toString();
      const res = await request(w.app).post(THE_PAGE).set("Cookie", w.cookie).type("form").send(body);
      expect(res.status, String(token)).toBe(403);
      expect(calls(w.conduit), String(token)).toEqual([]);
    }
    // The plant: with the token, it is sent.
    w.conduit.calls.splice(0);
    await show(w, SHOWN);
    expect(calls(w.conduit)).not.toEqual([]);
  });

  it("AC69: answerIds and answerViewName are the shared package's; the page imports them (I11)", () => {
    const shared = read("packages", "glass-shared", "src", "questions", "answerActions.ts");
    const index = read("packages", "glass-shared", "src", "index.ts");
    const problems = (sharedText: string): string[] => {
      const found: string[] = [];
      for (const fn of ["answerIds", "answerViewName"]) if (!sharedText.includes(`export function ${fn}(`)) found.push(`the shared package does not define ${fn}`);
      if (!index.includes('export * from "./questions/answerActions";')) found.push("the package's index does not export them");
      return found;
    };
    expect(problems(shared)).toEqual([]);
    expect(answerViewName("Who is Vance linked to?")).toBe(shownName);
    // The plant: the function taken out of the package (the React workspace that also imported them went in 0.7.5 slice D3).
    expect(problems(shared.replace("export function answerIds(", "function answerIdsGone("))).not.toEqual([]);
  });

  it("AC70: each action's form is a stop in the page's order, its name labelled, and the page needs no script", async () => {
    const editor = await getAs(await signedIn());
    expect(stopsOf(editor.text)).toEqual([
      "Skip to main content", "Home", "Analyse networks", "Your account", "Sign out", "Accept as inferred Person · MERCER, Dana · 82%", "Reject Person · MERCER, Dana · 82%",
      // 0.7.5 slice A3 (REQ-004): each answer's marker that acts is a link, before its answer's actions.
      "[G-1] VANCE, Callum, associate of, MARCHBANK, Lewis",
      `${W.showAll} for “Who is Vance linked to?”`, "input view-name-3", `${W.saveAsView} for “Who is Vance linked to?”`,
      "[S-1] VANCE, Callum",
      `${W.showAll} for “Where is the Kestrel mentioned?”`, "input view-name-5", `${W.saveAsView} for “Where is the Kestrel mentioned?”`,
      "textarea", "Check what will be read", "Ask", "Back to the case", "Back to Home", "Accessibility statement", "Cookies", "About this service",
    ]);
    expect(/<script\b(?![^>]*type="application\/json")/.test(editor.text) || /\son[a-z]+\s*=/i.test(editor.text) || /\sstyle\s*=/i.test(editor.text)).toBe(false);
    const viewer = await getAs(await signedIn({ as: "junior" }));
    expect(stopsOf(viewer.text)).toEqual(["Skip to main content", "Home", "Analyse networks", "Your account", "Sign out", "input view-name-3", `${W.saveAsView} for “Who is Vance linked to?”`, "input view-name-4", `${W.saveAsView} for “Where is the Kestrel mentioned?”`, "Back to the case", "Back to Home", "Accessibility statement", "Cookies", "About this service"]);
    // With scripts off, Show all lands on the live page's sentence that the graph needs scripts, after the banner.
    const w = await signedIn();
    await show(w, SHOWN);
    const live = mainText((await getAs(w, LIVE(SHOWN))).text);
    expect(live.indexOf(W.put(3))).toBeGreaterThan(-1);
    expect(live.indexOf(W.needsScripts)).toBeGreaterThan(live.indexOf(W.put(3)));
    // The plant: a button out of the tab order.
    // In the pack's button's own shape (0.7.5 slice A1: its value is followed by its class).
    expect(stopsOf(planted(editor.text, 'value="show"', 'value="show" tabindex="-1"'))).toHaveLength(stopsOf(editor.text).length - 1);
  });

  it("AC71: the live page's module selects the answer's nodes that are on the canvas, in the answer's order, and nothing for any other answer", () => {
    const sent = WORLD.sent.senior;
    const onCanvas = new Set(["n-vance", "n-marchbank", "n-offview"]);
    expect(answerSelection(sent, SHOWN, (id) => onCanvas.has(id))).toEqual(["n-vance", "n-marchbank"]);
    expect(answerSelection(sent, FOUND, (id) => onCanvas.has(id))).toEqual(["n-vance"]);
    expect(answerSelection(sent, SHOWN, (id) => id === "n-marchbank")).toEqual(["n-marchbank"]);
    expect(answerSelection(sent, "q-nope", () => true)).toEqual([]);
    expect(answerSelection(sent, "q-old", () => true)).toEqual([]);
    expect(answerSelection({ detail: "not a list" }, SHOWN, () => true)).toEqual([]);
    expect(answerParam(`?case=${CASE}&answer=${SHOWN}`)).toBe(SHOWN);
    for (const search of [`?case=${CASE}`, `?case=${CASE}&answer=`, `?case=${CASE}&answer=a&answer=b`, `?case=${CASE}&answer=..`, `?case=${CASE}&answer=a%2Fb`]) expect(answerParam(search), search).toBeUndefined();
    // The module reads the conversation through the forwarder, once, and asks the shared package for the answer's ids.
    const module = read("apps", "pages", "modules", "graph", "live-graph.page.ts");
    expect(module.match(/answerSelection\(/g)).toHaveLength(1);
    expect(read("apps", "pages", "modules", "graph", "liveAnswer.ts")).toContain("answerIds(");
    // The plant: every node of the conversation selected.
    const every = (body: Answer[]): string[] => [...new Set(body.flatMap((a) => idsOf(a).nodeIds))];
    expect(every(sent)).not.toEqual(answerSelection(sent, FOUND, () => true));
  });

  it("AC72: the fixture refuses both writes as the routes do, in their order, and answers each the world holds as the routes answer it", async () => {
    const post = async (key: string, path: string, body: unknown, world?: World): Promise<{ status: number; body: unknown }> => {
      const token = bearer();
      const both = await askConduits(token, key, world === undefined ? {} : { world });
      stops.push(both.stop);
      const res = await fetch(`${both.ask.url}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const shown = addOf(SHOWN);
    const many = Array.from({ length: 50_001 }, (_, i) => `n-many-${i}`);
    expect(await post("no-right", ADD_PATH, shown)).toEqual(WORLD.adding.refusals.no_right);
    expect(await post("unshared", ADD_PATH, shown)).toEqual(WORLD.adding.refusals.unshared);
    expect(await post("elsewhere", ADD_PATH, shown)).toEqual(WORLD.adding.refusals.elsewhere);
    expect(await post("junior", ADD_PATH, shown)).toEqual(WORLD.adding.refusals.viewer);
    // The level before the body.
    expect(await post("junior", ADD_PATH, { node_ids: many, link_ids: [] })).toEqual(WORLD.adding.refusals.viewer_bad_body);
    const tooMany = await post("senior", ADD_PATH, { node_ids: many, link_ids: [] });
    expect(tooMany.status).toBe(422);
    expect(JSON.stringify(tooMany.body)).toContain("at most 50000 items");
    expect(await post("senior", ADD_PATH, shown)).toEqual({ status: 200, body: WORLD.adding.answers[0]?.body });
    // An add the world holds no answer for is not modelled: never a grant of the fixture's own.
    expect((await post("senior", ADD_PATH, { node_ids: ["n-offview"], link_ids: [] })).status).toBe(500);
    const name = shownName;
    expect(await post("no-right", SAVE_PATH, { name, node_ids: shown.node_ids })).toEqual(WORLD.saving.refusals.no_right);
    expect(await post("unshared", SAVE_PATH, { name, node_ids: shown.node_ids })).toEqual(WORLD.saving.refusals.unshared);
    expect((await post("junior", SAVE_PATH, { name, node_ids: shown.node_ids })).status).toBe(201);
    const empty = await post("senior", SAVE_PATH, { name: "", node_ids: shown.node_ids });
    expect(empty.status).toBe(422);
    expect((await post("senior", SAVE_PATH, { name: "x".repeat(201), node_ids: shown.node_ids })).status).toBe(422);
    const saved = await post("senior", SAVE_PATH, { name, node_ids: shown.node_ids });
    expect(saved).toEqual({ status: 201, body: { ...(WORLD.saving.answers[0]?.body as Record<string, unknown>), id: savedViewId(1), created_at: SAVED_AT, name } });
    // A layout is not modelled: the page never sends one.
    expect((await post("senior", SAVE_PATH, { name, node_ids: shown.node_ids, layout: {} })).status).toBe(500);
    // The plant: a world that lets a Viewer through to the add is told apart from the route's.
    const lax = askWorld();
    lax.adding.refusals.viewer = { status: 200, body: lax.adding.answers[0]?.body };
    expect(await post("junior", ADD_PATH, shown, lax)).not.toEqual(WORLD.adding.refusals.viewer);
  }, 30_000);
});
