/**
 * FC16: the Welcome page, at `/start` (`/welcome` is the signed-out front door's, ADR-115 decision 8) (0.7.5 group 4; the owner's ruling R100: "a Welcome page for a first sign-in, by role, reopened from Help";
 * the final prototype's `welcome`), with scripts off, against recorded answers built here.
 *
 * Which test fails if it is broken (rule 12):
 *  - the page not by role, or a role's three starting points not the prototype's, in order, each a link                -> WE1, WE2
 *  - a person holding two roles shown one, or one holding none shown another's                                          -> WE3
 *  - the page not marking itself seen, so it shows at every sign-in                                                     -> WE1
 *  - a first sign-in not sent to it, a later one sent to it, a failing Conduit holding a sign-in up, or a sign-in to an
 *    address of its own diverted                                                                                        -> WE4
 *  - the service named by anything but the setting                                                                     -> WE1 (and SN1's scan)
 *  - Help not offering it again                                                                                         -> WE5
 */
import { JSDOM } from "jsdom";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { WELCOME_ROLES, WELCOME_WORDS } from "../../server/views/welcomeWords.js";
import { landingFor } from "../../server/welcome.js";
import { closeAll, openPage, recordedConduit } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

afterEach(closeAll);

const FRAME: Answer[] = [
  { request: "GET /v1/handling-scheme", status: 200, body: { name: "synthetic", classification: ["OFFICIAL", "OFFICIAL-SENSITIVE", "SECRET"] } },
  { request: "GET /v1/me/rights", status: 200, body: { rights: ["investigate"] } },
  { request: "GET /v1/investigations", status: 200, body: [] },
];
const me = (roles: string[]): Answer => ({
  request: "GET /v1/me",
  status: 200,
  body: { id: "sub-w", clearance: "OFFICIAL", org_unit: "Intelligence unit, North", roles, receivable_handling_codes: [] },
});
const MARKED: Answer = { request: "POST /v1/me/welcome/seen", status: 200, body: { seen: true, seen_at: "2026-12-06T09:00:00Z" } };
const rec = (roles: string[], ...more: Answer[]): Recording => ({ about: "FC16 Welcome. Synthetic.", answers: [...FRAME, me(roles), MARKED, ...more] });

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const stepsOf = (html: string): { title: string; link: string; href: string | null }[] =>
  Array.from(doc(html).querySelectorAll("main ol.welcome-steps > li")).map((li) => ({
    title: text(li.querySelector("h3")).replace(/^\d+\s*/, ""),
    link: text(li.querySelector("a")),
    href: li.querySelector("a")?.getAttribute("href") ?? null,
  }));

describe("the Welcome page (FC16)", () => {
  it("WE1: an analyst is welcomed by name, role, unit and clearance, with the prototype's three starting points; the page marks itself seen", async () => {
    const page = await openPage("/start", { recording: rec(["analyst"]) });
    expect(page.status).toBe(200);
    await checkPage(page);
    const d = doc(page.html);
    const service = text(d.querySelector("header .govuk-header__service-name, header [data-service-name]")) || "OspreyFlow";
    expect(text(d.querySelector("main h1"))).toBe(`Welcome to ${service}`);
    const intro = text(d.querySelector("main .welcome-intro"));
    expect(intro).toContain("helps analysts stitch intelligence together to support an investigation");
    expect(intro).toContain("You're signed in as an Analyst");
    expect(intro).toContain("in Intelligence unit, North, with clearance OFFICIAL.");
    expect(stepsOf(page.html)).toEqual(WELCOME_ROLES["analyst"]!.steps.map((s) => ({ title: s.title, link: s.link, href: s.href })));
    expect(d.querySelector(`main a[href="/"]`)?.textContent?.trim()).toBe(WELCOME_WORDS.home);
    expect(text(d.querySelector("main"))).toContain(WELCOME_WORDS.reopen);
    expect(page.calls).toContain("POST /v1/me/welcome/seen");
  });

  it("WE2: each built-in role it welcomes is shown its own three starting points", async () => {
    for (const role of ["data_engineer", "reports_viewer", "osprey-admin"]) {
      const page = await openPage("/start", { recording: rec([role]) });
      expect(page.status, role).toBe(200);
      expect(stepsOf(page.html), role).toEqual(WELCOME_ROLES[role]!.steps.map((s) => ({ title: s.title, link: s.link, href: s.href })));
      expect(text(doc(page.html).querySelector("main .welcome-intro")), role).toContain(WELCOME_ROLES[role]!.name);
    }
  });

  it("WE3: a person holding two roles is shown both, each under its own heading; one holding none is told where to begin", async () => {
    const both = await openPage("/start", { recording: rec(["data_engineer", "analyst"]) });
    const d = doc(both.html);
    expect(Array.from(d.querySelectorAll("main .welcome-role h3.welcome-role__heading")).map(text)).toEqual(["As an analyst", "As a data engineer"]);
    expect(d.querySelectorAll("main ol.welcome-steps > li")).toHaveLength(6);
    const none = await openPage("/start", { recording: rec(["role:nothing"]) });
    expect(none.status).toBe(200);
    expect(doc(none.html).querySelectorAll("main ol.welcome-steps > li")).toHaveLength(0);
    expect(text(doc(none.html).querySelector("main"))).toContain(WELCOME_WORDS.noRole);
  });

  it("WE4: a first sign-in lands on the Welcome page, a later one on home; a failing Conduit or an address of its own goes on as before", async () => {
    const landing = async (welcome: Answer | undefined, returnTo?: string): Promise<string | undefined> => {
      const token = bearer();
      const conduit = await recordedConduit({ about: "FC16 sign-in", answers: welcome ? [welcome] : [] }, token);
      const app = createApp({
        store: new MemorySessionStore(),
        identityProvider: { async signIn() { return { subject: "sub-w", displayName: "Priya Shah", accessToken: token, refreshToken: "r", idpSessionExpiresAt: Date.now() + 3_600_000 }; } },
        sessionSecret: generateSecret(48),
        pages: ALL_PAGES,
        tree: "govuk",
        forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
      });
      const res = await request(app).get(`/session/sign-in${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`);
      return res.headers["location"] as string | undefined;
    };
    const unseen: Answer = { request: "GET /v1/me/welcome", status: 200, body: { seen: false, seen_at: null } };
    const seen: Answer = { request: "GET /v1/me/welcome", status: 200, body: { seen: true, seen_at: "2026-12-01T09:00:00Z" } };
    const failing: Answer = { request: "GET /v1/me/welcome", status: 503, body: { error: "welcome_unavailable" } };
    expect(await landing(unseen)).toBe("/start");
    expect(await landing(seen)).toBe("/");
    expect(await landing(failing)).toBe("/");
    expect(await landing({ ...unseen, body: { seen: "no" } })).toBe("/");
    // A sign-in to an address of its own (the code flow's `returnTo`) goes there, and the Conduit is not asked.
    let asked = 0;
    const ask = { async firstTime(): Promise<boolean> { asked += 1; return true; } };
    expect(await landingFor("/cases?case=c-1", "token", ask)).toBe("/cases?case=c-1");
    expect(asked).toBe(0);
    expect(await landingFor("/", "token", ask)).toBe("/start");
    expect(await landingFor("/", "token", undefined)).toBe("/");
  });

  it("WE5: Help offers the Welcome page again", async () => {
    const help = await openPage("/help", { recording: { about: "FC16 Help.", answers: FRAME } });
    const link = doc(help.html).querySelector('main a[href="/start"]');
    expect(text(link)).toBe(WELCOME_WORDS.helpLink);
  });
});
