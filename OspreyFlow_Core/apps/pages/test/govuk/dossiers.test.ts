/**
 * The case's Dossiers, a page of the GOV.UK tree (FS2; R96, R97; the final prototype's screen `dossier`, 6 December 2026).
 *
 *   GET  /cases/dossiers?case=<id>                         what the case is for and its questions, then the dossiers, then saved results
 *   GET  /cases/dossiers?case=<id>&start=1                 start a dossier
 *   GET  /cases/dossiers?case=<id>&dossier=<d>             one dossier: evidence for and against, gaps, the conclusion, closing
 *   GET  /cases/dossiers?case=<id>&dossier=<d>&versions=1  its versions; `&compare=<n>` sets version n beside now
 *   GET  …&dossier=<d>&add=item | &add=dossier | &question=1   choosing an item, a dossier to cite, the question it addresses
 *   GET  /cases/dossiers?case=<id>&answer=<q>              naming the dossiers that answer a question (rule 5: a person's act)
 *   POST /cases/dossiers                                   one form (`action`), one call, then a `303` back
 *
 * Its Conduit is `dossiersConduit.ts`, which refuses what the real routes refuse and keeps what a form saves.
 *
 * Which test fails if the page is broken (rule 15):
 *  - a hidden dossier's title, or a count that includes it, anywhere on the page                     -> DO1, DO6
 *  - a question answered only by a dossier the reader may not read shown as answered                -> DO1
 *  - a form drawn for a reader whose right or level cannot use it                                      -> DO2
 *  - a version, its change, or the comparison missing                                                  -> DO3
 *  - starting, adding a gap, concluding, closing or taking out not reaching the route, by form alone   -> DO4, DO5 (scripts off)
 *  - a closed dossier still offering a change                                                          -> DO5
 *  - a refusal said as "Page not found" when it is a right, or a hidden dossier said otherwise         -> DO6
 *  - a question marked answered without naming a dossier, or by anyone but the Author                  -> DO7
 *  - citing a dossier or adding an item not reachable by form                                          -> DO8
 *  - a saved result the reader may not read listed or counted, or a cited one not drawn as analysis   -> DO9
 *  - citing a saved result not reachable by form                                                       -> DO10
 *  - a closed dossier not offering Publish and Reopen to whom may use them, or either not working by form -> DO11
 */
import type { Express } from "express";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import type { OpenedPage, RecordedConduit } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { withoutCaseBar } from "../support/caseBar.js";
import { CASE, dossiersConduit } from "./dossiersConduit.js";
import type { DossiersConduit } from "./dossiersConduit.js";

const PATH = `/cases/dossiers?case=${CASE}`;
const conduits: DossiersConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Signed {
  app: Express;
  cookie: string;
  conduit: DossiersConduit;
}

async function signedIn(as = "alex"): Promise<Signed> {
  const token = bearer();
  const conduit = await dossiersConduit([{ token, key: as }]);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: ALL_PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 64, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  return { app, cookie, conduit };
}

async function open(w: Signed, path: string): Promise<OpenedPage> {
  w.conduit.calls.splice(0);
  const res = await request(w.app).get(path).set("Cookie", w.cookie);
  const stub = { url: "", calls: [], unrecorded: [], sent: [], close: async () => undefined } as unknown as RecordedConduit;
  return { url: path, status: res.status, html: res.text, text: textOf(res.text), res, app: w.app, cookie: w.cookie, calls: [], unrecorded: [], conduit: stub };
}

const mainOf = (html: string): Element => new JSDOM(withoutCaseBar(html)).window.document.querySelector("main") as Element;
const textIn = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The rows of the table under the heading whose words begin `heading`, found by the table's wrapper (the heading's id + "-table"). */
const TABLES: Record<string, string> = {
  "Questions this case should answer": "questions-table",
  "Dossiers in this case": "dossiers-table",
  Versions: "versions-table",
  "Saved results": "results-table",
};
const rowsOf = (main: Element, heading: string): string[][] => {
  let id = TABLES[heading];
  if (id === undefined) {
    const h = Array.from(main.querySelectorAll("h2")).find((x) => textIn(x).startsWith(heading));
    id = h ? `${h.id}-table` : "no-such-table";
  }
  const table = main.querySelector(`#${id} table`);
  return Array.from(table?.querySelectorAll("tbody tr") ?? []).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => textIn(c)));
};
/** The case's calls only: the app's own session events are not the page's. */
const caseCalls = (w: Signed) => w.conduit.calls.filter((c) => c.url.startsWith("/v1/investigations"));
const writes = (w: Signed): string[] => caseCalls(w).filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.url}`);

describe("the case's Dossiers (FS2)", () => {
  it("DO1: what the case is for, its questions as this reader may read them, and the dossiers they are shown, counted as shown", async () => {
    const w = await signedIn("alex");
    const page = await open(w, PATH);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Dossiers");
    expect(page.text).toContain("Fenwick Moor throw-overs · Case record");
    expect(page.text).toContain("Find who organises the throw-overs at Fenwick Moor, and how, so they can be disrupted.");
    const questions = rowsOf(main, "Questions this case should answer");
    expect(questions.map((r) => r.slice(0, 2))).toEqual([
      ["1. Who orchestrates the throw-overs?", "Open"],
      ["2. Where and when do the packages arrive?", "Open"], // answered only by a dossier Alex may not read
      ["3. How are they organised?", "Open"],
      ["4. What can be done to disrupt them?", "Open"],
    ]);
    expect(questions[0]?.[2]).toBe("Ryan Vance runs the handset supply on Wing F Working Callum Vance throws the packages himself Not supported");
    expect(questions[1]?.[2]).toBe("None yet");
    expect(page.text).toContain("Only a person marks a question answered, never a model, and names the dossier that answers it.");
    expect(textIn(Array.from(main.querySelectorAll("h2")).find((h) => textIn(h).startsWith("Dossiers")))).toBe("Dossiers (3)");
    expect(rowsOf(main, "Dossiers in this case")).toEqual([
      ["Ryan Vance runs the handset supply on Wing F Started by Priya Shah", "Working", "3", "1", "3", "Alex Morgan 4 December"],
      ["Callum Vance throws the packages himself Started by Alex Morgan", "Not supported", "1", "1", "2", "Alex Morgan 4 December"],
      ["A family network on Wing F organises the throw-overs Started by Priya Shah", "Working", "2", "0", "1", "Priya Shah 4 December"],
    ]);
    expect(page.text).not.toContain("Source 41");
    expect(page.text).toContain("Saved results (1)"); // the one Alex may read (DO9)
    await checkPage(page);

    const priya = await open(await signedIn("priya"), PATH);
    const pm = mainOf(priya.html);
    expect(rowsOf(pm, "Questions this case should answer")[1]?.slice(0, 3)).toEqual(["2. Where and when do the packages arrive?", "Answered", "Source 41 names the drop times Working"]);
    expect(textIn(Array.from(pm.querySelectorAll("h2")).find((h) => textIn(h).startsWith("Dossiers")))).toBe("Dossiers (4)");
  });

  it("DO2: one dossier as the prototype draws it, with the forms only for a holder who can use them", async () => {
    const w = await signedIn("alex");
    const page = await open(w, `${PATH}&dossier=d-handset`);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Ryan Vance runs the handset supply on Wing F");
    expect(page.text).toContain("Dossier · version 3, Alex Morgan, 4 December");
    expect(page.text).toContain("Addresses: Who orchestrates the throw-overs?");
    expect(page.text).toContain("Marking OFFICIAL (the highest of what it cites)");
    expect(page.text).toContain("Started by Priya Shah");
    // The FS2 review, S5: the trail ends at the page, the tabs are the theme's one tab row, the actions are spaced as the theme's
    // buttons are (a link drawn as a button).
    const doc = new JSDOM(page.html).window.document;
    const trail = textIn(doc.querySelector(".app-context-bar__where")).replace(/\s*,\s*/g, " ");
    expect(trail).toBe("Where you are: Analyse networks › Fenwick Moor throw-overs › Dossiers");
    const tabs = main.querySelector('nav[aria-label="Dossier"]');
    expect(tabs?.querySelector("ul")?.className).toContain("app-sub-tabs__list");
    expect(textIn(tabs?.querySelector('[aria-current="page"]'))).toBe("Dossier");
    for (const words of ["Add an item", "Cite another dossier", "Cite a saved result"]) {
      const link = Array.from(main.querySelectorAll("a")).find((a) => textIn(a) === words);
      expect(link?.getAttribute("role"), words).toBe("button");
    }
    expect(rowsOf(main, "Evidence for (3)").map((r) => r.slice(0, 2))).toEqual([
      ["Vance, Ryan Person · OFFICIAL", "The handset was found in his cell, two days after the Yard 04 throw-over."],
      ["Seized handset Device · OFFICIAL", "Called 07700 900418 eleven times in March."],
      ["07700 900418 Phone number · OFFICIAL", "Used by Callum Vance, recorded as his brother."],
    ]);
    expect(rowsOf(main, "Evidence against (1)").map((r) => r[0])).toEqual(["Fairlop, Dominic Person · OFFICIAL"]);
    expect(Array.from(main.querySelectorAll("button")).map((b) => textIn(b))).toEqual(
      expect.arrayContaining(["Take out", "Add the gap", "Save the conclusion", "Supported", "Not supported"]),
    );
    expect(Array.from(main.querySelectorAll("#conclusion-confidence option")).map((o) => textIn(o))).toEqual([
      "Choose", "Remote chance", "Highly unlikely", "Unlikely", "Realistic possibility", "Likely", "Highly likely", "Almost certain",
    ]);
    expect(page.text).toContain("No forensic report on the handset yet.");
    await checkPage(page);

    const viewer = await open(await signedIn("olu"), `${PATH}&dossier=d-handset`);
    expect(viewer.status).toBe(200);
    expect(mainOf(viewer.html).querySelectorAll("form[method=post]")).toHaveLength(0);
    expect(viewer.text).not.toContain("Start a dossier");
  });

  it("DO3: the versions, each saying what changed, and a version compared with now", async () => {
    const w = await signedIn("alex");
    const page = await open(w, `${PATH}&dossier=d-handset&versions=1`);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(page.text).toContain("Every change is a version. Restoring brings an earlier version back as a new version, so nothing is lost.");
    expect(rowsOf(main, "Versions").map((r) => r.slice(0, 4))).toEqual([
      ["3 Current", "Alex Morgan", "4 December", "Added Fairlop, Dominic as evidence against"],
      ["2", "Priya Shah", "3 December", "Added 07700 900418 as evidence for; Added a gap"],
      ["1", "Priya Shah", "1 December", "Started the dossier"],
    ]);
    const compared = await follow(page, "Compare version 2 with now");
    expect(compared.status).toBe(200);
    const rows = rowsOf(mainOf(compared.html), "Version 2 compared with now");
    expect(rows.find((r) => r[0]?.startsWith("Items"))).toEqual([
      "Items Changed", "For: Vance, Ryan For: Seized handset For: 07700 900418", "For: Vance, Ryan For: Seized handset For: 07700 900418 Against: Fairlop, Dominic",
    ]);
    expect(rows.find((r) => r[0]?.startsWith("Hypothesis"))?.[0]).toBe("Hypothesis"); // unchanged: no "Changed"
    await checkPage(compared);
  });

  it("DO4: starting a dossier by form alone, and an empty hypothesis refused in words with nothing sent", async () => {
    const w = await signedIn("alex");
    const list = await open(w, PATH);
    const form = await follow(list, "Start a dossier");
    expect(textIn(mainOf(form.html).querySelector("h1"))).toBe("Start a dossier");
    w.conduit.calls.splice(0);
    const empty = await submit(form, { button: "Start the dossier" }, { hypothesis: "   " });
    expect(empty.status).toBe(422);
    expect(empty.text).toContain("Write the hypothesis");
    expect(writes(w)).toEqual([]);
    const made = await submit(form, { button: "Start the dossier" }, { hypothesis: "Kayleigh Pryce collects the packages in Yard 04" });
    expect(made.status).toBe(200);
    expect(textIn(mainOf(made.html).querySelector("h1"))).toBe("Kayleigh Pryce collects the packages in Yard 04");
    expect(made.text).toContain("The dossier is started.");
    expect(writes(w)).toEqual([`POST /v1/investigations/${CASE}/dossiers`]);
  });

  it("DO5: a gap, a conclusion, closing and taking out, each by form alone; a closed dossier offers no change", async () => {
    const w = await signedIn("alex");
    let page = await open(w, `${PATH}&dossier=d-handset`);
    page = await submit(page, { button: "Add the gap" }, { text: "Is Fairlop, Dominic linked to the seized handset?" });
    expect(page.text).toContain("The gap is added.");
    expect(page.text).toContain("Is Fairlop, Dominic linked to the seized handset?");
    const early = await submit(page, { button: "Supported" }, {});
    expect(early.status).toBe(422);
    expect(early.text).toContain("Closing a dossier needs a conclusion and a confidence.");
    page = await submit(page, { button: "Save the conclusion" }, { text: "Vance runs the supply, with Fairlop receiving.", confidence: "likely" });
    expect(page.text).toContain("The conclusion is saved.");
    const takeOut = mainOf(page.html).querySelectorAll("button");
    expect(Array.from(takeOut).filter((b) => textIn(b) === "Take out").length).toBe(5); // four items and the cited analysis
    page = await submit(page, { button: "Supported" }, {});
    expect(page.text).toContain("The dossier is closed as Supported.");
    // No change is offered once closed: only publishing this version and reopening (FS4).
    const actions = Array.from(mainOf(page.html).querySelectorAll("form[method=post] input[name=action]")).map((i) => i.getAttribute("value"));
    expect(actions).toEqual(["dossier-publish", "dossier-reopen"]);
    expect(page.text).toContain("This dossier is closed. It is read-only and stays in the case record.");
    expect(writes(w)).toEqual([
      `POST /v1/investigations/${CASE}/dossiers/d-handset/gaps`,
      `POST /v1/investigations/${CASE}/dossiers/d-handset/close`,
      `PUT /v1/investigations/${CASE}/dossiers/d-handset/conclusion`,
      `POST /v1/investigations/${CASE}/dossiers/d-handset/close`,
    ]);

    const other = await signedIn("alex");
    let fresh = await open(other, `${PATH}&dossier=d-handset`);
    fresh = await submit(fresh, { button: "Take out" }, {});
    expect(fresh.text).toContain("Taken out of the dossier.");
    expect(rowsOf(mainOf(fresh.html), "Evidence for (2)")).toHaveLength(2);
  });

  it("DO6: a hidden dossier is the page of a path nothing serves, as one that is not there; a missing right says which", async () => {
    const w = await signedIn("alex");
    const hidden = await open(w, `${PATH}&dossier=d-secret`);
    const absent = await open(w, `${PATH}&dossier=d-nothing`);
    expect(hidden.status).toBe(404);
    expect(hidden.text).toBe(absent.text);
    expect(hidden.text).not.toContain("Source 41");
    const reports = await open(await signedIn("reports"), PATH);
    expect(reports.status).toBe(403);
    expect(reports.text).toContain("You need the right to investigate");
    const stranger = await open(await signedIn("stranger"), PATH);
    expect(stranger.status).toBe(404);
    const malformed = await signedIn("alex");
    for (const path of [`/cases/dossiers`, `${PATH}&dossier=`, `${PATH}&dossier=..`, `${PATH}&versions=1`, `${PATH}&other=1`]) {
      const answered = await open(malformed, path);
      expect(answered.status, path).toBe(404);
      expect(caseCalls(malformed), path).toEqual([]);
    }
  });

  it("DO7: only the Author marks a question answered, naming the dossiers that answer it; and opens it again", async () => {
    const alex = await open(await signedIn("alex"), PATH);
    expect(alex.text).not.toContain("Mark as answered");
    const w = await signedIn("priya");
    const page = await open(w, PATH);
    // The first "Mark as answered" is question 1's (each is named for its question to a screen reader).
    const choose = await follow(page, "Mark as answered");
    expect(choose.url).toBe(`${PATH}&answer=q-1`);
    expect(textIn(mainOf(choose.html).querySelector("h1"))).toBe("Which dossiers answer this question?");
    w.conduit.calls.splice(0);
    const none = await submit(choose, { button: "Mark as answered" }, {});
    expect(none.status).toBe(422);
    expect(none.text).toContain("Choose the dossier that answers this question.");
    expect(writes(w)).toEqual([]);
    const answered = await submit(choose, { button: "Mark as answered" }, { dossiers: ["d-handset"] });
    expect(answered.text).toContain("The question is marked answered.");
    expect(rowsOf(mainOf(answered.html), "Questions this case should answer")[0]?.[1]).toBe("Answered");
    const sent = w.conduit.calls.find((c) => c.method === "PUT");
    expect(sent?.body).toEqual({ status: "answered", dossiers: ["d-handset"] });
    // The first "Mark as open" is question 1's (each is named for its question to a screen reader).
    w.conduit.calls.splice(0);
    const reopened = await submit(answered, { button: "Mark as open" }, {});
    expect(w.conduit.calls.find((c) => c.method === "PUT")?.url).toBe(`/v1/investigations/${CASE}/purpose/questions/q-1/status`);
    expect(reopened.text).toContain("The question is open again.");
    expect(rowsOf(mainOf(reopened.html), "Questions this case should answer")[0]?.[1]).toBe("Open");
  });

  it("DO8: citing another dossier and adding an item, each chosen by form", async () => {
    const w = await signedIn("alex");
    const page = await open(w, `${PATH}&dossier=d-callum`.replace("d-callum", "d-family"));
    const cite = await follow(page, "Cite another dossier");
    expect(textIn(mainOf(cite.html).querySelector("h1"))).toBe("Cite another dossier");
    expect(cite.text).not.toContain("Source 41");
    const cited = await submit(cite, { button: "Cite the dossier" }, { cited: "d-callum", side: "against", comment: "Rules out the brother." });
    expect(cited.text).toContain("The dossier is cited.");
    expect(rowsOf(mainOf(cited.html), "Evidence against (1)")[0]?.[0]).toBe("Callum Vance throws the packages himself Dossier, version 2 · Not supported · OFFICIAL");
    const add = await follow(cited, "Add an item");
    expect(textIn(mainOf(add.html).querySelector("h1"))).toBe("Add an item");
    const added = await submit(add, { button: "Add the item" }, { node: "n-fairlop", side: "against", comment: "" });
    expect(added.text).toContain("The item is added.");
    expect(rowsOf(mainOf(added.html), "Evidence against (2)").map((r) => r[0])).toContain("Fairlop, Dominic Person · OFFICIAL");
  });

  it("DO9: the saved results this reader may read, counted as read, and a dossier's cited analysis", async () => {
    const alex = await open(await signedIn("alex"), PATH);
    expect(alex.text).toContain("Saved results (1)");
    expect(rowsOf(mainOf(alex.html), "Saved results").map((r) => r.slice(0, 2))).toEqual([
      ["How are these connected? Vance, Ryan to Fairlop, Dominic 2 steps: through Seized handset", "Priya Shah 3 December"],
    ]);
    expect(alex.text).not.toContain("Source 41");
    const priya = await open(await signedIn("priya"), PATH);
    expect(priya.text).toContain("Saved results (2)");
    const dossier = await open(await signedIn("alex"), `${PATH}&dossier=d-handset`);
    expect(rowsOf(mainOf(dossier.html), "Analysis cited (1)").map((r) => r[0])).toEqual([
      "How are these connected? Vance, Ryan to Fairlop, Dominic 2 steps: through Seized handset",
    ]);
    await checkPage(dossier);
  });

  it("DO10: citing a saved result by form alone, chosen on its own page; one the reader may not read is not offered", async () => {
    const w = await signedIn("priya");
    const page = await open(w, `${PATH}&dossier=d-callum`.replace("d-callum", "d-family"));
    const choose = await follow(page, "Cite a saved result");
    expect(textIn(mainOf(choose.html).querySelector("h1"))).toBe("Cite a saved result");
    const cited = await submit(choose, { button: "Cite the result" }, { result: "r-source", side: "for", comment: "" });
    expect(cited.text).toContain("The saved result is cited.");
    expect(rowsOf(mainOf(cited.html), "Analysis cited (1)").map((r) => r[0])).toEqual(["Drops named by Source 41 1 items and 0 links matched"]);
    const alex = await open(await signedIn("alex"), `${PATH}&dossier=d-family&add=result`);
    expect(alex.text).not.toContain("Source 41");
  });

  it("DO11: a closed dossier shows its conclusion, and Publish this version and Reopen work by form alone (FS4, R98)", async () => {
    const viewer = await open(await signedIn("olu"), `${PATH}&dossier=d-callum`);
    expect(viewer.text).toContain("The phone places him elsewhere on two of the nights.");
    expect(viewer.text).toContain("Confidence: Unlikely");
    expect(viewer.text).toContain("Closed. Read-only.");
    expect(viewer.text).not.toContain("Publish this version");
    expect(viewer.text).not.toContain("Reopen");
    const w = await signedIn("alex");
    let page = await open(w, `${PATH}&dossier=d-callum`);
    page = await submit(page, { button: "Publish this version" }, {});
    expect(page.text).toContain("This version is published and frozen. Reports viewers can read it in Reports, Published.");
    expect(page.text).toContain("Version 2 is in Reports, Published.");
    expect(page.text).not.toContain("Publish this version");
    page = await submit(page, { button: "Reopen" }, {});
    expect(page.text).toContain("The dossier is open again.");
    expect(Array.from(mainOf(page.html).querySelectorAll("button")).map((b) => textIn(b))).toContain("Save the conclusion");
    // Review M1: the reopened version reads as a reopen, in the real service's words, not "Closed as Working".
    const versions = await open(w, `${PATH}&dossier=d-callum&versions=1`);
    expect(versions.text).toContain("Reopened the dossier");
    expect(versions.text).not.toContain("Closed as Working");
    expect(writes(w)).toEqual([
      `POST /v1/investigations/${CASE}/dossiers/d-callum/publish`,
      `POST /v1/investigations/${CASE}/dossiers/d-callum/reopen`,
    ]);
  });
});
