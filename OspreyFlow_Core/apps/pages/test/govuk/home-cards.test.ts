/**
 * Home's cards (0.7.5, ruling R18 of 2 December 2026; the owner's sketch `HOME_CARDS_SKETCH_2026-12-02.html`, whose figures are
 * invented). Each card: the task name, who it is for, one sentence, a live summary in place of a picture, and a guide link. No drawn
 * thumbnail and no one-letter shortcut.
 *
 *   Analyse networks  the cases open to you, and "Continue:" linking the person's last case (the last case page drawn for them in
 *                     this session, named only while it is still in their own case list: rule 3, the Conduit's list decides);
 *   Load data         the rows held for review (the domain model's "n of m types mapped" waits for batch 1's dataset map);
 *   Rules and alerts  the alerts waiting for you, large (open in your team's queue, or claimed by you), and the team-queue line;
 *   Admin             for administrators only: the services' health in one line.
 *
 * Which test fails if it is broken (rule 12):
 *  - a card missing its who, sentence or guide link, or in the wrong order              -> HC1
 *  - Rules and alerts' guide offered where the Conduit would refuse it                  -> HC1b (access control)
 *  - no "Continue:" after a case is opened, or one naming a case the list no longer has -> HC2, HC2b (access control)
 *  - Load data summarised by anything but its held rows                                 -> HC3
 *  - the alerts waiting counted wrongly, or not drawn large                             -> HC4
 *  - Admin's health more than one line, or not said as healthy when all are             -> HC5
 *  - a picture or a shortcut key on a card                                              -> HC6
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { KEYBOARD_CASES } from "./casesServer.js";
import { byRole, casesConduit } from "./casesConduit.js";

interface Stoppable {
  url: string;
  stop(): Promise<void>;
}
const fixtures: Stoppable[] = [];
afterEach(async () => {
  while (fixtures.length > 0) await fixtures.pop()?.stop();
});

const ME = "sub-home-cards";
const CASES = [
  // Each case loads into a dataset of its own: held rows are the dataset's, read through it (WP-DS item 3).
  { id: "c-quay-0001", name: "Quay watch", level: "editor", created_at: "2026-11-20T09:00:00Z", created_by: "acct-1", dataset_ids: ["d-quay"] },
  { id: "c-ferry-0002", name: "Ferry routes", level: "viewer", created_at: "2026-11-25T09:00:00Z", created_by: "acct-2", dataset_ids: ["d-ferry"] },
];
const alert = (id: string, status: string, assignee: string | null) => ({
  alert: { id, status, assignee, typology: "structuring", created_at: "2026-11-30T09:00:00Z" },
  summary: `Alert ${id}`,
});

interface Figures {
  queue?: unknown[];
  held?: unknown[];
  system?: { name: string; ok: boolean; notice?: string }[];
}

/** The routes `loadHome` reads, answered as the real ones are, with the figures given; anything else is a 404. */
async function homeConduit(token: string, rights: string[], figures: Figures): Promise<Stoppable> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { detail: "Not authenticated" });
    const tail = path.replace(/^\/v1\/investigations\/[^/]+/, "");
    const quay = path.startsWith("/v1/investigations/c-quay-0001/");
    if (path === "/v1/me") return send(200, { id: ME, clearance: "OFFICIAL", org_unit: "unit-1", roles: [], receivable_handling_codes: [] });
    if (path === "/v1/me/rights") return send(200, { rights: [...rights].sort() });
    if (path === "/v1/me/needs-you") return send(200, { promotions_overdue: [], schedule_notices: [], schedule_notices_total: 0, proposals: [] });
    if (path === "/v1/handling-scheme") return send(200, { name: "synthetic", classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] });
    if (path === "/v1/investigations") return send(200, CASES);
    if (tail === "/alert-queue") return send(200, quay ? (figures.queue ?? []) : []);
    // Held rows are the dataset's, read through the dataset's own route (WP-DS item 3); the quay's dataset holds the figures'.
    if (/^\/v1\/datasets\/[^/]+\/held-rows$/.test(path)) return send(200, path === "/v1/datasets/d-quay/held-rows" ? (figures.held ?? []) : []);
    if (/^\/v1\/datasets\/[^/]+\/ingest\/recipes$/.test(path)) return send(200, [{ status: "flagged" }]);
    // The dataset map's reads Load data's count asks (R18), now that a case names its dataset: nothing drawn, no type in the model.
    if (/^\/v1\/datasets\/[^/]+\/ingest\/recipe-registry$/.test(path)) return send(200, []);
    if (/^\/v1\/datasets\/[^/]+\/ontology$/.test(path)) return send(200, { entity_types: [], edge_types: [] });
    if (tail === "/explore/counts") return send(200, { nodes: { Person: 3 } });
    if (path === "/v1/admin/system") return send(200, { components: figures.system ?? [] });
    if (path === "/v1/admin/dashboards") return send(200, []);
    send(404, { detail: "Not Found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => new Promise((resolve) => server.close(() => resolve())) };
}

async function appOn(conduitUrl: string, token: string): Promise<{ app: Express; cookie: string }> {
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  return { app, cookie: cookieFrom(await request(app).get("/session/sign-in")) };
}

async function homeFor(rights: string[], figures: Figures = {}): Promise<Document> {
  const token = bearer();
  const conduit = await homeConduit(token, rights, figures);
  fixtures.push(conduit);
  const { app, cookie } = await appOn(conduit.url, token);
  const res = await request(app).get("/").set("Cookie", cookie);
  expect(res.status).toBe(200);
  return new JSDOM(res.text).window.document;
}

interface Card {
  name: string;
  label: string;
  who: string;
  what: string;
  figure: string;
  lines: string[];
  links: [string, string][];
  guide: [string, string] | null;
  html: string;
}

const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Each card of Home's `<main>`, read by its parts as a person sees them: the heading's link (without its label), the lead, the
 * sentence, the summary's large figure and its lines, and the guide's link. */
function cardsOf(doc: Document): Card[] {
  return Array.from(doc.querySelectorAll("main section[aria-labelledby^='tile-']")).map((section) => {
    const heading = section.querySelector("h2");
    const summary = section.querySelector("[data-part='summary']");
    const guide = section.querySelector("[data-part='guide'] a");
    return {
      name: words(heading?.querySelector("a") ?? heading),
      label: words(heading?.querySelector("[data-part='label']")),
      who: words(section.querySelector("[data-part='lead']")),
      what: words(section.querySelector("[data-part='text']")),
      figure: words(summary?.querySelector("[data-part='figure']")),
      lines: Array.from(summary?.querySelectorAll("[data-part='line']") ?? []).map((p) => words(p)),
      links: Array.from(summary?.querySelectorAll("a") ?? []).map((a) => [words(a), a.getAttribute("href") ?? ""] as [string, string]),
      guide: guide ? [words(guide), guide.getAttribute("href") ?? ""] : null,
      html: section.outerHTML,
    };
  });
}

const ALL = ["investigate", "edit_pipelines", "read_held_rows", "read_alert_queue", "triage_alerts", "administer_system"];

describe("Home's purpose (FE6, R99)", () => {
  it("HC0: under the heading, before who is signed in, one paragraph says what the service is for, its aim in bold, for every reader", async () => {
    for (const rights of [ALL, ["read_alert_queue", "author_rules"], []]) {
      const doc = await homeFor(rights);
      const paragraphs = Array.from(doc.querySelectorAll("main p"));
      const purpose = paragraphs[0];
      expect(words(purpose), rights.join()).toBe(
        "OspreyFlow helps analysts stitch intelligence together to support an investigation: records from many sources in one place, how people, places, phones, vehicles and events connect, and hypotheses tested in dossiers, with where every fact came from.",
      );
      expect(words(purpose?.querySelector("b, strong"))).toBe("stitch intelligence together to support an investigation");
      expect(words(paragraphs[1])).toMatch(/^Signed in as /);
      expect(doc.querySelector("main h1 + p")).toBe(purpose);
    }
  });
});

describe("Home's cards (ruling R18)", () => {
  it("HC1: the four cards in the sketch's order, each with who it is for, its sentence and its guide", async () => {
    const cards = cardsOf(await homeFor(ALL));
    expect(cards.map((c) => [c.name, c.who, c.what])).toEqual([
      ["Analyse networks", "For analysts", "Work a case on the graph, map and timeline. Record assessments with their evidence, build trends, and publish dossiers."],
      ["Load data", "For data engineers", "Declare the domain model and the sources, then build pipelines on the dataset map. Each pipeline is tested before it loads."],
      ["Rules and alerts", "For analysts and rule authors", "Work the alerts that rules and watches raise, in one queue, and see what raises them."],
      ["Admin", "For administrators", "Manage people, roles and datasets, and watch the services."],
    ]);
    expect(cards.map((c) => c.guide)).toEqual([
      ["Read the user guide (PDF)", "/v1/guides/user"],
      ["Read the developer guide (PDF)", "/v1/guides/developer"],
      ["Read the user guide's chapter on alerts (PDF)", "/v1/guides/user"],
      ["Read the administration guide (PDF)", "/v1/guides/administration"],
    ]);
    expect(cards.map((c) => c.label)).toEqual(["", "", "", "Administrators only"]);
  });

  it("HC1b: access control: Rules and alerts links the user guide, which the Conduit opens to whoever holds Analyse networks; every holder of Rules and alerts does, since its needed right is one of Analyse networks' (`guides.py`'s PLACE_RIGHTS)", async () => {
    const cards = cardsOf(await homeFor(["read_alert_queue", "author_rules"]));
    expect(cards.map((c) => c.name)).toEqual(["Analyse networks", "Rules and alerts"]);
    expect(cards[1]?.guide).toEqual(["Read the user guide's chapter on alerts (PDF)", "/v1/guides/user"]);
  });

  it("HC3: Load data says its held rows alone: a tick and none held, or how many; no pipeline line", async () => {
    // Beside its held rows, Load data draws its own count of the dataset's types mapped (R18), a case naming its dataset here.
    const heldLines = (lines: string[] | undefined): string[] => (lines ?? []).filter((l) => !/types in the domain model/.test(l));
    const none = cardsOf(await homeFor(["edit_pipelines", "read_held_rows"]))[0];
    expect(heldLines(none?.lines)).toEqual(["✓ No rows held for review"]);
    const held = { id: "h", status: "held", reason: "No match", held_at: "2026-11-30T09:00:00Z" };
    const some = cardsOf(await homeFor(["edit_pipelines", "read_held_rows"], { held: [held, { ...held, id: "h2" }, { ...held, id: "h3", status: "released" }] }))[0];
    expect(heldLines(some?.lines)).toEqual(["2 rows held for review"]);
    expect(some?.lines.join(" ")).not.toMatch(/pipeline/);
  });

  it("HC4: Rules and alerts draws the alerts waiting for you large (open, or claimed by you), with the team's queue under it", async () => {
    const queue = [alert("a1", "open", null), alert("a2", "claimed", ME), alert("a3", "claimed", "someone-else"), alert("a4", "closing", "someone-else"), alert("a5", "closed", ME)];
    const card = cardsOf(await homeFor(["read_alert_queue", "triage_alerts"], { queue })).find((c) => c.name === "Rules and alerts");
    expect(card?.figure).toBe("2");
    expect(card?.lines).toEqual(["2 alerts waiting for you", "4 in your team's queue, 1 claimed by you"]);
    const quiet = cardsOf(await homeFor(["read_alert_queue", "triage_alerts"])).find((c) => c.name === "Rules and alerts");
    expect([quiet?.figure, ...(quiet?.lines ?? [])]).toEqual(["0", "0 alerts waiting for you", "0 in your team's queue, 0 claimed by you"]);
  });

  it("HC7: one figure style: every card with a number draws it as the figure, in the one figure class, and nothing else on a card is drawn large", async () => {
    const cards = cardsOf(await homeFor(ALL));
    const withFigure = cards.filter((c) => c.figure !== "").map((c) => c.name);
    // Load data's figure is its dataset's types mapped (R18), drawn since each case here names its dataset (held rows are read through it).
    expect(withFigure).toEqual(["Analyse networks", "Load data", "Rules and alerts"]);
    for (const c of cards) {
      // The figure is the pack's one figure span; no card draws a number in a heading class, a bold line or a size of its own.
      expect(c.html.match(/class="[^"]*app-tile__figure(?![-\w])[^"]*"/g)?.length ?? 0, c.name).toBe(c.figure === "" ? 0 : 1);
      expect(c.html, c.name).not.toMatch(/govuk-heading-xl|govuk-!-font-size-(48|80)|style="/);
    }
  });

  it("HC5: Admin says the services' health in one line", async () => {
    const all = cardsOf(await homeFor(["administer_system"], { system: [{ name: "Graph store", ok: true }, { name: "Search", ok: true }] }))[0];
    expect(all?.lines).toEqual(["✓ All 2 services healthy"]);
    const one = cardsOf(await homeFor(["administer_system"], { system: [{ name: "Graph store", ok: true }, { name: "Search", ok: false, notice: "Search refused the credential." }] }))[0];
    expect(one?.lines).toEqual(["1 of 2 services healthy"]);
  });

  it("HC6: no card draws a picture, and nothing on Home has a shortcut key", async () => {
    const doc = await homeFor(ALL);
    for (const card of cardsOf(doc)) expect(card.html).not.toMatch(/<(svg|img|canvas|picture)\b/i);
    expect(doc.querySelector("main [accesskey]")).toBeNull();
    expect(doc.querySelector("[accesskey]")).toBeNull();
  });
});

describe("Analyse networks' Continue (ruling R18)", () => {
  async function casesWorld() {
    const token = bearer();
    const conduit = await casesConduit(byRole({
      readers: [{ token, unit: "keyboard-unit", rights: ["investigate"], levels: { "k-harbour": "author", "k-ferry": "viewer" }, account: "acct-reader" }],
      cases: KEYBOARD_CASES,
    }));
    fixtures.push(conduit);
    const { app, cookie } = await appOn(conduit.url, token);
    const glass = async (): Promise<Card | undefined> =>
      cardsOf(new JSDOM((await request(app).get("/").set("Cookie", cookie)).text).window.document).find((c) => c.name === "Analyse networks");
    return { app, cookie, conduit, glass };
  }

  it("HC2: the cases open to you, and once a case's page is drawn, Continue: links it", async () => {
    const w = await casesWorld();
    const before = await w.glass();
    // One figure style on every card (R79 ruling 3; gap row 5): the count is drawn as the figure, its words the figure's line.
    expect(before?.figure).toBe("2");
    expect(before?.lines).toEqual(["2 cases open to you"]);
    const opened = await request(w.app).get("/cases?case=k-harbour").set("Cookie", w.cookie);
    expect(opened.status).toBe(200);
    const after = await w.glass();
    expect(after?.lines).toEqual(["2 cases open to you", "Continue: Harbour watch"]);
    // Continue opens the case, so its graph (R54).
    expect(after?.links).toEqual([["Harbour watch", "/cases/graph?case=k-harbour"]]);
  });

  it("HC2b: access control: a last case no longer in the person's own list is not named", async () => {
    const w = await casesWorld();
    expect((await request(w.app).get("/cases?case=k-harbour").set("Cookie", w.cookie)).status).toBe(200);
    w.conduit.cases.splice(w.conduit.cases.findIndex((c) => c.id === "k-harbour"), 1);
    const after = await w.glass();
    expect(after?.lines).toEqual(["1 case open to you"]);
    expect(after?.html).not.toContain("Harbour watch");
  });

  it("HC2c: a case page that is refused records nothing", async () => {
    const w = await casesWorld();
    const refused = await request(w.app).get("/cases?case=k-nowhere").set("Cookie", w.cookie);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect((await w.glass())?.lines).toEqual(["2 cases open to you"]);
  });
});
