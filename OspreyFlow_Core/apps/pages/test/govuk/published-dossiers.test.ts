/**
 * Reports › Published as a GOV.UK page (FC12; the owner's rulings R98, R100 and R124; the final prototype's `published` screen): the case's
 * published dossiers, one read as published, and a publication withdrawn by form. Report packs are gone (R124); a closed dossier's version
 * is what is published (FS4), and so is a report built on the canvas (FS6, R99), listed beside the dossiers (Amendment 7 decision 5).
 *
 * The Conduit is `publishedConduit.ts`: `dossiersConduit.ts` and `reportCanvasConduit.ts` behind one address, each refusing what its real
 * routes refuse (`list_published_dossiers_route`, `read_published_dossier_route`, `list_published_reports_route` and
 * `read_published_report_route` ask `read_reports` and a Viewer's level; the two withdrawals ask `record_assessment` and an Editor's; an
 * empty reason is the real 422; a withdrawn version the real 404).
 *
 * Scenario PU of `spec/08_ACCEPTANCE_SCENARIOS.md`, held to this file by `tests/glass_trees/test_govuk_published_scenario.py`.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a publication not listed with its version, marking, conclusion, who and when, in the prototype's words                -> PU1
 *  - Withdraw offered to someone without the right to change dossiers                                                       -> PU2
 *  - a publication of a dossier the reader may not read listed, counted or named (rules 3, 4 and 7)                         -> PU2, PU3
 *  - none drawn as an empty table                                                                                           -> PU4
 *  - a publication read from the working version, or with a form on it, or a later version told (review S3)               -> PU5
 *  - a hidden or withdrawn publication read in part, or told apart from one never published                                 -> PU5
 *  - a reader without the right to read reports not told the right by name                                                  -> PU6
 *  - a withdrawal that needs a script, takes an empty reason, or leaves the publication listed                              -> PU7
 *  - a withdrawal posted by hand by someone without the right drawn as done                                                 -> PU8
 *  - an id drawn: the dossier's, or who published it by account (rule 7; the scenario's LEFT_OUT census)                  -> PU1
 *  - a published report not listed beside the dossiers, newest first, as "Report · Version {n}"; or an id drawn             -> PU9
 *  - a published report read from its draft (which asks investigate, so a Reports viewer is refused: R100), with a form,
 *    or a later version told; a never-published or missing report told apart                                            -> PU10
 *  - an investigator shown a report's newer draft on Published rather than what was published (review3 S1)                  -> PU13
 *  - a report's withdrawal that needs a script, takes an empty reason, or leaves it listed                                  -> PU11
 *  - half a list: one list unreadable (a 500 or a body not its shape) and the other drawn alone (rule 2)                    -> PU12
 *  - a published report's way to its draft offered to a Reports viewer, or not to an editor (R155, Published 2 (a))         -> PU14
 *  - the same offered to a Viewer holding both rights, or to an Editor without investigate (each half by itself; N4)       -> PU14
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
import { CASE, PEOPLE, dossiersWorld, publishedWorld } from "./dossiersConduit.js";
import type { World } from "./dossiersConduit.js";
import { noReportPublished, publishedConduit, reportPublished } from "./publishedConduit.js";
import type { Broken, PublishedConduit } from "./publishedConduit.js";
import type { CanvasWorld } from "./reportCanvasConduit.js";

const LIST = `/reports/published?case=${CASE}`;
/** Scenario PU's census: the `PublishedDossier` fields the page never draws. */
const LEFT_OUT = ["PublishedDossier.dossier_id", "PublishedDossier.published_by", "PublishedReport.id", "PublishedReport.published_by"];
const conduits: PublishedConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Signed {
  app: Express;
  cookie: string;
  conduit: PublishedConduit;
}

async function signedIn(as: string, world: World = publishedWorld(), canvas: CanvasWorld = noReportPublished(), broken: Broken = {}): Promise<Signed> {
  const token = bearer();
  const conduit = await publishedConduit([{ token, key: as }], world, canvas, broken);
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
const rows = (main: Element): string[][] =>
  Array.from(main.querySelectorAll("#published-table tbody tr")).map((tr) => Array.from(tr.querySelectorAll("th, td")).map((c) => textIn(c)));
const writes = (w: Signed): string[] =>
  w.conduit.calls.filter((c) => c.url.startsWith("/v1/investigations") && c.method !== "GET").map((c) => `${c.method} ${c.url}`);

describe("Reports › Published (FC12, R124)", () => {
  it("PU1: each publication with its version, marking, conclusion, who and when, in the prototype's words; Withdraw for an editor", async () => {
    const w = await signedIn("alex");
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Published");
    expect(page.text).toContain("Dossiers and reports. A published version is frozen: what it holds does not change. Reports viewers read these. Publish a closed dossier from its page.");
    expect(Array.from(main.querySelectorAll("#published-table thead th")).map((th) => textIn(th))).toEqual(["Dossier", "Conclusion", "Published", "Action"]);
    expect(rows(main)).toEqual([
      ["Callum Vance throws the packages himself Dossier · Version 2 · Marking OFFICIAL", "Not supported (unlikely)", "Alex Morgan 5 December 2026", "Withdraw Callum Vance throws the packages himself"],
    ]);
    const link = main.querySelector("#published-table tbody a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/reports/published?case=${CASE}&dossier=d-callum`);
    // The census (rule 7): the dossier's id is in the link's address alone, and who published is named, never their account.
    expect(LEFT_OUT.slice(0, 2)).toEqual(["PublishedDossier.dossier_id", "PublishedDossier.published_by"]);
    expect(textIn(main)).not.toContain("d-callum");
    expect(textIn(main)).not.toContain("acct-alex");
    // The Reports tab row: no Packs (R124).
    expect(Array.from(main.ownerDocument.querySelectorAll("[aria-label='Reports places'] a, [aria-label='Reports places'] [aria-current]")).map((a) => textIn(a))).not.toContain("Packs");
    await checkPage(page);
  });

  it("PU2: a Reports viewer reads the list with no Withdraw, and nothing of a dossier they may not read", async () => {
    const w = await signedIn("reports");
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    expect(rows(mainOf(page.html))).toEqual([
      ["Callum Vance throws the packages himself Dossier · Version 2 · Marking OFFICIAL", "Not supported (unlikely)", "Alex Morgan 5 December 2026", ""],
    ]);
    expect(page.text).not.toContain("Withdraw");
    expect(page.text).not.toContain("Source 41");
    await checkPage(page);
    // Review S1: Withdraw is offered as the route allows it, by level as well as right: a Viewer holding record_assessment is not.
    const viewer = await signedIn("vic");
    const theirs = await open(viewer, LIST);
    expect(rows(mainOf(theirs.html)).map((r) => r[3])).toEqual([""]);
    // R131 (S2): a version reopened after the publication that cites what they may not see takes nothing from them: the list
    // and the read are decided by the published version and those before it. The working dossier is still not theirs (R120).
    const world = publishedWorld();
    const callum = world.dossiers.find((d) => d.id === "d-callum")!;
    const last = callum.versions[callum.versions.length - 1]!;
    callum.versions.push({ version: 3, made_by: PEOPLE.priya!.id, made_at: "2026-12-05T12:00:00Z", restored_from: null, changes: ["Reopened the dossier"],
      content: { ...last.content, status: "working", entries: [...last.content.entries, { id: "e-s2", kind: "item", side: "for", ref: "n-source", comment: "" }] } });
    const later = await signedIn("reports", world);
    expect(rows(mainOf((await open(later, LIST)).html)).map((r) => r[0])).toEqual(["Callum Vance throws the packages himself Dossier · Version 2 · Marking OFFICIAL"]);
    const read = await open(later, `${LIST}&dossier=d-callum`);
    expect(read.status).toBe(200);
    expect(read.text).toContain("Dossier · Version 2 · Published, so frozen");
    expect(read.text).not.toContain("Source 41");
  });

  it("PU3: a cleared reader is shown the publication the others are not", async () => {
    const w = await signedIn("priya");
    const page = await open(w, LIST);
    expect(rows(mainOf(page.html)).map((r) => r[0])).toEqual([
      "Source 41 names the drop times Dossier · Version 1 · Marking SECRET",
      "Callum Vance throws the packages himself Dossier · Version 2 · Marking OFFICIAL",
    ]);
  });

  it("PU4: a case with nothing published says so, with no table", async () => {
    const w = await signedIn("alex", dossiersWorld());
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    expect(page.text).toContain("No dossier has been published in this case yet.");
    expect(mainOf(page.html).querySelector("#published-table")).toBeNull();
    await checkPage(page);
  });

  it("PU5: one publication read as published, frozen, read-only; a hidden or never-published one is the one not-found page", async () => {
    const w = await signedIn("reports");
    const list = await open(w, LIST);
    const page = await follow(list, "Callum Vance throws the packages himself");
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Callum Vance throws the packages himself");
    expect(page.text).toContain("Dossier · Version 2 · Published, so frozen");
    expect(page.text).toContain("Marking: OFFICIAL");
    expect(page.text).toContain("Not supported (unlikely)");
    expect(page.text).toContain("The phone places him elsewhere on two of the nights.");
    expect(page.text).toContain("07700 900418");
    expect(page.text).toContain("Fairlop, Dominic");
    expect(main.querySelector("form")).toBeNull();
    expect(page.text).not.toMatch(/version \d+ of \d+/i);
    expect(page.text).toContain("Back to Published");
    await checkPage(page);
    const hidden = await open(w, `${LIST}&dossier=d-secret`);
    const never = await open(w, `${LIST}&dossier=d-handset`);
    const absent = await open(w, `${LIST}&dossier=d-nope`);
    expect([hidden.status, never.status, absent.status]).toEqual([404, 404, 404]);
    expect(hidden.text).toBe(absent.text);
    expect(never.text).toBe(absent.text);
  });

  it("PU6: a reader without the right to read reports is told the right by name", async () => {
    const w = await signedIn("olu");
    const page = await open(w, LIST);
    expect(page.status).toBe(403);
    expect(page.text).toContain("You need the right “Read reports”");
    await checkPage(page);
  });

  it("PU7: Withdraw by form alone: a reason is asked for and kept in the record; the publication leaves the list", async () => {
    const w = await signedIn("alex");
    const list = await open(w, LIST);
    const form = await follow(list, "Withdraw Callum Vance throws the packages himself");
    expect(form.status).toBe(200);
    expect(textIn(mainOf(form.html).querySelector("h1"))).toBe("Withdraw version 2 of “Callum Vance throws the packages himself” from Published");
    expect(form.text).toContain("Why is it being withdrawn?");
    expect(form.text).toContain("The version and its publication stay in the case record and its history.");
    await checkPage(form);
    const empty = await submit(form, { button: "Withdraw from Published" }, { reason: "" });
    expect(empty.status).toBe(400);
    expect(empty.text).toContain("Say why it is being withdrawn");
    expect(mainOf(empty.html).querySelector(".govuk-error-summary a")?.getAttribute("href")).toBe("#reason");
    expect(writes(w)).toEqual([]);
    await checkPage(empty);
    const done = await submit(empty, { button: "Withdraw from Published" }, { reason: "Superseded by the March review." });
    expect(done.status).toBe(200);
    // The prototype's words for a withdrawal done.
    expect(done.text).toContain("Withdrawn. Reports viewers no longer see it; the case record keeps it.");
    expect(done.text).toContain("No dossier has been published in this case yet.");
  });

  it("PU8: a withdrawal posted by hand by a Reports viewer is the route's refusal, said with the right", async () => {
    const w = await signedIn("reports");
    const list = await open(w, LIST);
    const res = await request(w.app).post(`${LIST}&dossier=d-callum&withdraw=2`).set("Cookie", w.cookie).type("form")
      .send({ action: "withdraw", version: "2", reason: "No", _csrf: (/name="_csrf" value="([^"]+)"/.exec(list.html) ?? [])[1] ?? "" });
    expect(res.status).toBe(403);
    expect(textOf(res.text)).toContain("You need the right “Record assessment”");
    expect(writes(w)).toEqual([`POST /v1/investigations/${CASE}/dossiers/d-callum/publications/2/withdraw`]);
  });
  it("PU9: a published report is listed beside the dossiers, newest first, as \"Report · Version n · Marking m\", with Withdraw for an editor", async () => {
    const w = await signedIn("alex", publishedWorld(), reportPublished());
    const page = await open(w, LIST);
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(rows(main)).toEqual([
      // R155, Published 1 (a): a report's row says its marking as worked out for this reader, as their read of it does.
      ["Calls around the throw-overs Report · Version 2 · Marking OFFICIAL", "Report", "Priya Shah 5 December 2026", "Withdraw Calls around the throw-overs"],
      ["Callum Vance throws the packages himself Dossier · Version 2 · Marking OFFICIAL", "Not supported (unlikely)", "Alex Morgan 5 December 2026", "Withdraw Callum Vance throws the packages himself"],
    ]);
    const links = Array.from(main.querySelectorAll("#published-table tbody th a")).map((a) => a.getAttribute("href"));
    expect(links).toEqual([`/reports/published?case=${CASE}&report=r-calls`, `/reports/published?case=${CASE}&dossier=d-callum`]);
    expect(w.conduit.calls.map((c) => `${c.method} ${c.url}`)).toContain(`GET /v1/investigations/${CASE}/published/reports`);
    // The census (rule 7): the report's id is in its link's address alone; who published it is named, never their account.
    expect(LEFT_OUT.slice(2)).toEqual(["PublishedReport.id", "PublishedReport.published_by"]);
    expect(textIn(main)).not.toContain("r-calls");
    expect(textIn(main)).not.toContain("acct-priya");
    expect(page.text).not.toContain("Visits by week, a draft");
    await checkPage(page);
  });

  it("PU10: a Reports viewer reads a published report as published, frozen, from the published route; a draft or missing one is not found", async () => {
    const canvas = reportPublished();
    const calls = canvas.reports[0]!;
    const last = calls.versions[calls.versions.length - 1]!;
    calls.versions.push({ ...last, version: 3, made_at: "2026-12-05T13:00:00Z", title: "Calls, worked on after publishing" });
    const w = await signedIn("reports", publishedWorld(), canvas);
    const list = await open(w, LIST);
    const page = await follow(list, "Calls around the throw-overs");
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Calls around the throw-overs");
    expect(page.text).toContain("Report · Version 2 · Published, so frozen");
    expect(page.text).toContain("Marking: OFFICIAL");
    expect(Array.from(main.querySelectorAll("section.report-block h2")).map((h) => textIn(h))).toEqual(["CALLED: a count", "CALLED: over time, by week"]);
    expect(page.text).toContain("Some of these events are withheld: their source is above your clearance. They are not counted as zero.");
    expect(main.querySelector("form")).toBeNull();
    expect(page.text).not.toContain("Calls, worked on after publishing");
    expect(page.text).not.toMatch(/version \d+ of \d+/i);
    expect(page.text).toContain("Back to Published");
    // R100: read through the published route, which asks read_reports; never the draft, which asks investigate.
    const asked = w.conduit.calls.map((c) => `${c.method} ${c.url}`);
    expect(asked).toContain(`GET /v1/investigations/${CASE}/published/reports/r-calls`);
    expect(asked.filter((c) => c.includes("/canvas-reports"))).toEqual([]);
    await checkPage(page);
    const draft = await open(w, `${LIST}&report=r-draft`);
    const absent = await open(w, `${LIST}&report=r-nope`);
    expect([draft.status, absent.status]).toEqual([404, 404]);
    expect(draft.text).toBe(absent.text);
  });

  it("PU13: an editor, who could read the draft, reads a published report on Published as published: version 2, not the version 3 drafted since", async () => {
    // Review3 S1: Published reads what was published, from the published route, for an investigator too; the canvas's draft is the
    // canvas page's. Here the draft and the publication differ, so a read of the draft is seen (PUO2's world has no newer draft).
    const canvas = reportPublished();
    const calls = canvas.reports[0]!;
    const last = calls.versions[calls.versions.length - 1]!;
    calls.versions.push({ ...last, version: 3, made_at: "2026-12-05T13:00:00Z", title: "Calls, worked on after publishing" });
    const w = await signedIn("alex", publishedWorld(), canvas);
    const list = await open(w, LIST);
    const page = await follow(list, "Calls around the throw-overs");
    expect(page.status).toBe(200);
    const main = mainOf(page.html);
    expect(textIn(main.querySelector("h1"))).toBe("Calls around the throw-overs");
    expect(page.text).toContain("Report · Version 2 · Published, so frozen");
    expect(Array.from(main.querySelectorAll("section.report-block h2")).map((h) => textIn(h))).toEqual(["CALLED: a count", "CALLED: over time, by week"]);
    expect(page.text).not.toContain("Calls, worked on after publishing");
    expect(page.text).not.toContain("Version 3");
  });

  it("PU14: an editor reading a published report is offered Edit the draft, to the canvas; a Reports viewer is not (the owner's R155, Published 2 (a))", async () => {
    const editor = await signedIn("alex", publishedWorld(), reportPublished());
    const page = await follow(await open(editor, LIST), "Calls around the throw-overs");
    expect(page.status).toBe(200);
    const edit = Array.from(mainOf(page.html).querySelectorAll("a")).find((a) => textIn(a).startsWith("Edit the draft"));
    expect(edit?.getAttribute("href")).toBe(`/reports/canvas?case=${CASE}&report=r-calls&edit=1`);
    // Published still reads what was published, from the published route (R100); the offer only links to the canvas.
    expect(editor.conduit.calls.map((c) => `${c.method} ${c.url}`).filter((c) => c.includes("/canvas-reports"))).toEqual([]);
    const viewer = await signedIn("reports", publishedWorld(), reportPublished());
    const read = await follow(await open(viewer, LIST), "Calls around the throw-overs");
    expect(read.status).toBe(200);
    expect(read.text).not.toContain("Edit the draft");
    expect(read.text).not.toContain("/reports/canvas");
  });

  // The F2/C4 re-clearing's N4: each half of the condition pinned by itself. A Viewer holding investigate and record_assessment is offered
  // nothing (the level half: a draft is changed at Editor or above), and an Editor holding record_assessment without investigate is offered
  // nothing (the investigate half: a draft is read only with it).
  for (const [who, half] of [["vic", "a Viewer holding investigate and record_assessment"], ["edna", "an Editor holding record_assessment without investigate"]] as const) {
    it(`PU14: ${half} reading a published report is offered no Edit the draft (the re-clearing's N4)`, async () => {
      const w = await signedIn(who, publishedWorld(), reportPublished());
      const read = await follow(await open(w, LIST), "Calls around the throw-overs");
      expect(read.status).toBe(200);
      expect(read.text).toContain("Report · Version 2 · Published, so frozen");
      expect(read.text).not.toContain("Edit the draft");
      expect(read.text).not.toContain("/reports/canvas");
    });
  }

  it("PU11: a report withdrawn by form alone: a reason is asked for; once withdrawn it leaves the list", async () => {
    const w = await signedIn("alex", dossiersWorld(), reportPublished());
    const list = await open(w, LIST);
    const form = await follow(list, "Withdraw Calls around the throw-overs");
    expect(form.status).toBe(200);
    expect(textIn(mainOf(form.html).querySelector("h1"))).toBe("Withdraw version 2 of “Calls around the throw-overs” from Published");
    await checkPage(form);
    const empty = await submit(form, { button: "Withdraw from Published" }, { reason: " " });
    expect(empty.status).toBe(400);
    expect(empty.text).toContain("Say why it is being withdrawn");
    expect(writes(w)).toEqual([]);
    const done = await submit(empty, { button: "Withdraw from Published" }, { reason: "The weeks were counted again." });
    expect(done.status).toBe(200);
    expect(done.text).toContain("Withdrawn. Reports viewers no longer see it; the case record keeps it.");
    expect(done.text).toContain("No dossier has been published in this case yet.");
    expect(writes(w)).toEqual([`POST /v1/investigations/${CASE}/canvas-reports/r-calls/publications/2/withdraw`]);
    expect(w.conduit.calls.find((c) => c.url.endsWith("/withdraw"))?.body).toEqual({ reason: "The weeks were counted again." });
  });

  it("PU12: either list unreadable, a 500 or a body not its shape, is the whole page's \"could not be read\", never the other list alone (rule 2)", async () => {
    const cases: [string, Broken][] = [
      ["the reports list a 500", { "published/reports": { status: 500, body: { detail: "Internal Server Error" } } }],
      ["the reports list not its shape", { "published/reports": { status: 200, body: { published: [{ id: "r-calls", version: "two" }] } } }],
      ["the dossiers list a 500", { "published/dossiers": { status: 500, body: { detail: "Internal Server Error" } } }],
      ["the dossiers list not its shape", { "published/dossiers": { status: 200, body: { published: [{ dossier_id: "d-callum" }] } } }],
    ];
    for (const [what, broken] of cases) {
      const w = await signedIn("alex", publishedWorld(), reportPublished(), broken);
      const page = await open(w, LIST);
      expect(page.status, what).toBe(502);
      expect(page.text, what).toContain("Published could not be read just now. Nothing is shown. Try again in a few minutes.");
      expect(mainOf(page.html).querySelector("#published-table"), what).toBeNull();
      expect(page.text, what).not.toContain("Callum Vance throws the packages himself");
      expect(page.text, what).not.toContain("Calls around the throw-overs");
      await checkPage(page);
    }
  });
});
