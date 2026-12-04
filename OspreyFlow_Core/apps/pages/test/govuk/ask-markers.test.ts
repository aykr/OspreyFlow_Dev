/**
 * The markers in an answer, as links (0.7.5 batch 3, slice A3; UX rows REQ-004, REQ-025, REQ-028, REQ-032 and REQ-070 for Ask). Each
 * graph fact ("[G-1] …") and each record the search found ("[S-1] …") under an answer whose items the reader may put on the graph is a
 * link (REQ-004), its words the marker and the name, so the name is the link and a number is in it when the name is one (REQ-070, the
 * reading taken while RSQ-04 is with the research team). Choosing one opens, at that answer, what the marker stands for and what showing
 * it would change on the case's graph, with *Show on the graph* and an obvious *Close* (REQ-025, REQ-028); a link is a GET and changes
 * nothing. *Show on the graph* adds exactly that marker's items and lands on the live graph, whose message names the marker and says
 * how many items were put on it (REQ-025). The panel is in the page's address alone, so it is gone after any other action (REQ-032).
 *
 * No node's or link's id is on the page (rule 7): a marker's link carries the answer's own id and the marker's place in it, and the
 * server works out its items again from the conversation it reads (`markerNamed`).
 *
 * Which test fails if it is broken (rule 12):
 *  - a marker drawn as plain text where it acts, its link holding an item's id, or the wrong part of it linked      -> A3a (shown red by
 *    its plant: the graph fact as the plain text the page drew before)
 *  - choosing a marker that changes something, says nothing of what it stands for or would change, or has no close  -> A3b
 *  - Show on the graph not landing on the graph, or its message not naming the marker and the change               -> A3c
 *  - Show on the graph sending more than the chosen marker's items (the whole answer's, say)                       -> A3d
 *  - the panel staying open after another action, or after Close                                                    -> A3e
 *  - a marker that is not in the reader's answer, or an address naming one badly, drawn or acted on                 -> A3f
 *  - any of these states breaking an every-page rule (the kit's `checkPage`)                                        -> A3a to A3c
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { ASK_FORM_WORDS, MARKER_WORDS } from "../../server/views/askWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { askWorld } from "./askConduit.js";
import type { Answer, AskConduit } from "./askConduit.js";
import { askConduits } from "./askServer.js";

const ASK = "/cases/ask?case=c-harbour";
const FACT = "[G-1] VANCE, Callum, associate of, MARCHBANK, Lewis";
const SOURCE = "[S-1] VANCE, Callum";
const FACT_HREF = "/cases/ask?case=c-harbour&answer=q-graph-in&marker=g1#marker";
const ITEM_IDS = ["n-vance", "n-marchbank", "l-assoc", "n-offview"];

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  await closeAll();
  while (stops.length > 0) await stops.pop()?.();
});

const docOf = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const mainText = (html: string): string => words(docOf(html).querySelector("main"));

/** The links of the main landmark whose words begin with a marker, `[G-1]` or `[S-1]`: their words and addresses. */
const markerLinks = (html: string): { says: string; href: string }[] =>
  Array.from(docOf(html).querySelectorAll("main a"))
    .filter((a) => /^\[[GS]-\d+\]/.test(words(a)))
    .map((a) => ({ says: words(a), href: a.getAttribute("href") ?? "" }));

/** REQ-004 and REQ-070: each marker that acts is a link, its words the marker and the name, never an item's id in its address. */
function markerLinkProblems(html: string): string[] {
  const found: string[] = [];
  const links = markerLinks(html);
  for (const want of [FACT, SOURCE]) if (!links.some((l) => l.says === want)) found.push(`"${want}" is not a link`);
  for (const l of links) for (const id of ITEM_IDS) if (l.href.includes(id)) found.push(`the link "${l.says}" holds the item's id ${id}`);
  // The rest of a record (its type, and why the search found it) is said beside the link, not in it.
  if (links.some((l) => /Person|Sounds like/.test(l.says))) found.push("a record's type or reason is inside its link");
  return found;
}

/** The panel of the marker chosen: at the answer it belongs to, in the page's flow. */
const panelOf = (html: string): Element | null => docOf(html).querySelector("main #marker");

describe("the markers in an answer, as links (slice A3)", () => {
  it("A3a (REQ-004, REQ-070): each marker that acts is a link, the marker and the name its words, with no item's id", async () => {
    const page = await openPage(ASK, { recording: "ask-editor" });
    await checkPage(page);
    expect(markerLinkProblems(page.html)).toEqual([]);
    expect(markerLinks(page.html).find((l) => l.says === FACT)?.href).toBe(FACT_HREF);
    expect(mainText(page.html)).toContain("Person · Sounds like 'Kestrel'");

    // Rule 15: the check is red for the graph fact as the plain text the page drew before.
    const doc = docOf(page.html);
    const link = Array.from(doc.querySelectorAll("main a")).find((a) => words(a) === FACT);
    expect(link).toBeDefined();
    link?.replaceWith(doc.createTextNode(FACT));
    expect(markerLinkProblems(doc.documentElement.outerHTML)).toContain(`"${FACT}" is not a link`);

    // A Viewer may not put items on the graph: their markers do not act, and are not drawn as links.
    const viewer = await openPage(ASK, { recording: "ask-viewer" });
    expect(markerLinks(viewer.html)).toEqual([]);
    expect(mainText(viewer.html)).toContain(FACT);
  }, 30_000);

  it("A3b (REQ-025, REQ-028): choosing a marker says what it stands for and what showing it changes, with Show on the graph and Close", async () => {
    const page = await openPage(ASK, { recording: "ask-editor" });
    const chosen = await follow(page, FACT);
    expect(chosen.status).toBe(200);
    await checkPage(chosen);
    // A link changes nothing: no write was made.
    expect(page.calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    const panel = panelOf(chosen.html);
    expect(panel, "the panel is drawn").not.toBeNull();
    // At the answer the marker belongs to, in the page's flow, not over the work.
    expect(words(panel?.closest("li")?.querySelector("h2"))).toBe("Who is Vance linked to?");
    expect(chosen.html).not.toMatch(/role="dialog"|position:\s*fixed/);
    expect(words(panel)).toContain(MARKER_WORDS.heading("[G-1]"));
    expect(words(panel)).toContain("VANCE, Callum, associate of, MARCHBANK, Lewis");
    expect(words(panel)).toContain(MARKER_WORDS.willChange("[G-1]"));
    const button = panel?.querySelector("button");
    expect(words(button)).toBe(MARKER_WORDS.show);
    expect(button?.classList.contains("govuk-button")).toBe(true);
    expect(button?.classList.contains("govuk-button--secondary")).toBe(false);
    const close = Array.from(panel?.querySelectorAll("a") ?? []).find((a) => words(a) === MARKER_WORDS.close);
    expect(close?.getAttribute("href")).toBe(`${ASK}#answer-3`);
  }, 30_000);

  it("A3c (REQ-025): Show on the graph lands on the live graph, whose message names the marker and how many items were put on it", async () => {
    const page = await openPage(ASK, { recording: "ask-editor" });
    const chosen = await follow(page, FACT);
    const shown = await submit(chosen, { button: MARKER_WORDS.show }, {});
    expect(shown.url).toBe("/cases/graph?case=c-harbour");
    expect(shown.status).toBe(200);
    // The one write; the graph page's timeline reads its histogram by a POST too (batch 8, R50 D), a read, named so the list stays exact.
    expect(page.calls.filter((c) => c.startsWith("POST"))).toEqual(["POST /v1/investigations/c-harbour/working-set/add-by-ids", "POST /v1/analytics/histogram"]);
    expect(mainText(shown.html)).toContain(`${FACT}: 3 items put on the case's graph.`);
  }, 30_000);

  it("A3d (REQ-025): Show on the graph sends exactly the chosen marker's items, never the rest of the answer's", async () => {
    const two = askWorld().sent.senior as Answer[];
    const graphIn = two.find((a) => a.id === "q-graph-in") as Answer & { graph_citations: Record<string, unknown>[] };
    graphIn.graph_citations.push({ number: 2, label: "[G-2]", node_ids: ["n-marchbank"], link_ids: [], about: "MARCHBANK, Lewis" });
    const add = askWorld().adding.answers[0] as { body: { outcome: unknown } };
    const w = await signedIn({ answer: { status: 200, body: two }, add_answer: { status: 200, body: { outcome: add.body.outcome, not_shown: 0 } } });
    const page = await request(w.app).get(ASK).set("Cookie", w.cookie);
    expect(markerLinks(page.text).map((l) => l.says)).toEqual([FACT, "[G-2] MARCHBANK, Lewis", SOURCE]);
    const posted = await request(w.app)
      .post(`${ASK}&answer=q-graph-in&marker=g2`)
      .set("Cookie", w.cookie)
      .type("form")
      .send(new URLSearchParams({ _csrf: w.csrf, action: "show", answer_id: "q-graph-in", marker: "g2" }).toString());
    expect(posted.status).toBe(303);
    expect(w.conduit.calls.filter((c) => c.method === "POST").map((c) => `${c.url} ${c.body}`)).toEqual([
      `/v1/investigations/c-harbour/working-set/add-by-ids ${JSON.stringify({ node_ids: ["n-marchbank"], link_ids: [] })}`,
    ]);
    const live = await request(w.app).get(String(posted.headers["location"])).set("Cookie", w.cookie);
    expect(mainText(live.text)).toContain("[G-2] MARCHBANK, Lewis: 1 item put on the case's graph.");
  }, 30_000);

  it("A3e (REQ-032): the panel closes itself when the person does anything else, and by Close", async () => {
    const page = await openPage(ASK, { recording: "ask-editor" });
    const chosen = await follow(page, FACT);
    expect(panelOf(chosen.html)).not.toBeNull();
    const closed = await follow(chosen, MARKER_WORDS.close);
    expect(panelOf(closed.html)).toBeNull();
    // Another task from the panel's page: checking a question. Its form posts to the page's own address, without the marker.
    const checked = await submit(chosen, { button: ASK_FORM_WORDS.check }, { question: "Who rented the unit in March?" });
    expect(checked.status).toBe(200);
    expect(panelOf(checked.html)).toBeNull();
    const asked = await submit(chosen, { button: ASK_FORM_WORDS.ask }, { question: "Who rented the unit in March?" });
    expect(asked.url).toBe(ASK);
    expect(panelOf(asked.html)).toBeNull();
  }, 30_000);

  it("A3f: a marker not in the reader's answer, or named badly, is the page of a path nothing serves, and nothing is written", async () => {
    const unknown = await openPage("/nothing-is-served-here", { recording: "ask-editor" });
    for (const query of ["&answer=q-graph-in&marker=g2", "&answer=q-old&marker=g1", "&answer=q-nobody&marker=g1", "&answer=q-graph-in&marker=x1", "&answer=q-graph-in&marker=g0", "&answer=q-graph-in", "&marker=g1", "&answer=q-graph-in&marker=g1&marker=g1", "&view=v-berths&answer=q-graph-in&marker=g1"]) {
      const page = await openPage(`${ASK}${query}`, { recording: "ask-editor" });
      expect(page.status, query).toBe(404);
      expect(mainText(page.html), query).toBe(mainText(unknown.html));
      expect(page.calls.filter((c) => c.startsWith("POST")), query).toEqual([]);
    }
  }, 30_000);
});

// ------------------------------------------------------------------------------------------------ the Ask fixture, for A3d's bodies

interface Signed {
  app: Express;
  conduit: AskConduit;
  cookie: string;
  csrf: string;
}

async function signedIn(options: Parameters<typeof askConduits>[2] = {}): Promise<Signed> {
  const token = bearer();
  const both = await askConduits(token, "senior", options);
  stops.push(both.stop);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: both.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  both.ask.calls.splice(0);
  return { app, conduit: both.ask, cookie, csrf: csrfFromPage(home.text) };
}
