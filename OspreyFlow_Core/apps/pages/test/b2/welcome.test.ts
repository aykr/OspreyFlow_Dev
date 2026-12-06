/**
 * FC16: the Welcome page, at `/start` (`/welcome` is the signed-out front door's, ADR-115 decision 8) (0.7.5 group 4; the owner's ruling R100: "a Welcome page for a first sign-in, by role, reopened from Help";
 * the final prototype's `welcome`), with scripts off, against recorded answers built here.
 *
 * Which test fails if it is broken (rule 12):
 *  - the page not by role, or a role's three starting points not the prototype's, in order, each a link                -> WE1, WE2
 *  - a person holding two roles shown one, or one holding none shown another's                                          -> WE3
 *  - the page not marking itself seen, so it shows at every sign-in                                                     -> WE1
 *  - a first sign-in not sent to it from home, a later one sent to it, or one whose flag cannot be read sent to it    -> WE4
 *  - the service named by anything but the setting                                                                     -> WE1 (and SN1's scan)
 *  - Help not offering it again                                                                                         -> WE5
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { WELCOME_ROLES, WELCOME_WORDS } from "../../server/views/welcomeWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Answer, Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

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

  it("WE4: a person who has not seen it is sent to it from home, once their own me says so; one who has, or whose flag cannot be read, is shown home", async () => {
    const home = recording("home");
    const withMe = (seen: boolean | null | undefined): Recording => ({
      about: home.about,
      answers: home.answers.map((a) => {
        if (a.request !== "GET /v1/me") return a;
        const body = { ...(a.body as Record<string, unknown>) };
        if (seen === undefined) delete body["welcome_seen"];
        else body["welcome_seen"] = seen;
        return { ...a, body };
      }),
    });
    const first = await openPage("/", { recording: withMe(false) });
    expect(first.status).toBe(303);
    expect(first.res.headers["location"]).toBe("/start");
    for (const seen of [true, null, undefined]) {
      const page = await openPage("/", { recording: withMe(seen) });
      expect(page.status, String(seen)).toBe(200);
    }
  });

  it("WE5: Help offers the Welcome page again", async () => {
    const help = await openPage("/help", { recording: { about: "FC16 Help.", answers: FRAME } });
    const link = doc(help.html).querySelector('main a[href="/start"]');
    expect(text(link)).toBe(WELCOME_WORDS.helpLink);
  });
});
