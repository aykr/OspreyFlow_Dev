/**
 * Reports › Published as a GOV.UK page (FC12; the owner's rulings R98, R100 and R124; the final prototype's `published` screen): the case's
 * published dossiers, one read as published, and a publication withdrawn by form. Report packs are gone (R124); a closed dossier's version
 * is what is published (FS4). Reports built on the canvas join this list with FS6.
 *
 * The Conduit is `dossiersConduit.ts`, which refuses what the real routes refuse (`list_published_dossiers_route` and
 * `read_published_dossier_route` ask `read_reports` and a Viewer's level; `withdraw_dossier_version_route` asks `record_assessment` and an
 * Editor's; an empty reason is the real 422; a withdrawn version the real 404).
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
import { CASE, PEOPLE, dossiersConduit, dossiersWorld } from "./dossiersConduit.js";
import type { DossiersConduit, World } from "./dossiersConduit.js";

const LIST = `/reports/published?case=${CASE}`;
const conduits: DossiersConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

/** The prototype's world with Callum Vance's closed dossier published (version 2), and the dossier citing a secret source too. */
function publishedWorld(): World {
  const world = dossiersWorld();
  const callum = world.dossiers.find((d) => d.id === "d-callum")!;
  callum.published = [2];
  callum.publishedBy = { "2": { by: PEOPLE.alex!.id, at: "2026-12-05T10:00:00Z" } };
  const secret = world.dossiers.find((d) => d.id === "d-secret")!;
  secret.published = [1];
  secret.publishedBy = { "1": { by: PEOPLE.priya!.id, at: "2026-12-05T11:00:00Z" } };
  return world;
}

interface Signed {
  app: Express;
  cookie: string;
  conduit: DossiersConduit;
}

async function signedIn(as: string, world: World = publishedWorld()): Promise<Signed> {
  const token = bearer();
  const conduit = await dossiersConduit([{ token, key: as }], world);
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
    expect(page.text).toContain("You need the right “read reports”");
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
    expect(textOf(res.text)).toContain("You need the right “record assessment”");
    expect(writes(w)).toEqual([`POST /v1/investigations/${CASE}/dossiers/d-callum/publications/2/withdraw`]);
  });
});
