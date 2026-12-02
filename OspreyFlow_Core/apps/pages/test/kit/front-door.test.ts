/**
 * The front door as pages (0.7.5 foundation, slices H3, H4 and H5): "Needs you", the Welcome before sign-in, and the launcher.
 *
 * Which test fails if it is broken (rule 12):
 *  - Needs you not a page of its own, or not reached from Home, or breaking an every-page rule   -> H3a
 *  - nothing said when nothing needs the person                                                  -> H3b
 *  - the Welcome showing anything of a person or calling the Conduit before sign-in (rule 3)     -> H4a
 *  - the Welcome without its way to sign in, or its About section shown when the deployment
 *    turns it off, or the deployment's help and status links not drawn                           -> H4a, H4b
 *  - the launcher offering a place the person's rights do not open, or one not by its task name  -> H5a
 */
import { afterEach, describe, expect, it } from "vitest";

import { request } from "../support/http.js";
import { textOf } from "../support/studioWorld.js";
import { closeAll, openPage, recording } from "./page.js";
import type { Recording } from "./page.js";
import { checkPage } from "./pageRules.js";

afterEach(closeAll);

const withNeeds = (body: unknown): Recording => {
  const home = recording("home");
  return { ...home, answers: home.answers.map((a) => (a.request === "GET /v1/me/needs-you" ? { ...a, body } : a)) };
};
const withRights = (rights: string[]): Recording => {
  const home = recording("home");
  return { ...home, answers: home.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights } } : a)) };
};

describe("the front door", () => {
  it("H3a: Needs you is a page of its own, reached from Home, keeping every every-page rule", async () => {
    const home = await openPage("/", { recording: "home" });
    expect(home.html).toMatch(/<a href="\/needs-you">[^<]*<\/a>/);
    const page = await openPage("/needs-you", { recording: "home" });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Harbour records");
    await checkPage(page);
  });

  it("H3b: with nothing waiting, the page says so", async () => {
    const page = await openPage("/needs-you", { recording: withNeeds({ promotions_overdue: [], schedule_notices: [], schedule_notices_total: 0, proposals: [] }) });
    expect(page.text).toContain("Nothing needs you just now.");
    await checkPage(page);
  });

  it("H4a: signed out, /welcome is the Welcome: the service's name, a way to sign in, and nothing of anyone's, with no call to the Conduit", async () => {
    const opened = await openPage("/about", { recording: "home", app: { frame: { phase: "none", serviceName: "Port intelligence" } } });
    opened.conduit.calls.splice(0);
    const res = await request(opened.app).get("/welcome");
    expect(res.status).toBe(200);
    const text = textOf(res.text);
    expect(text).toContain("Port intelligence");
    expect(res.text).toMatch(/<a [^>]*href="\/session\/sign-in"[^>]*>Sign in<\/a>/);
    expect(res.text).toMatch(/<h2>About this service<\/h2>/);
    expect(text).not.toMatch(/Signed in as|Alex Example|Harbour/);
    expect(opened.conduit.calls).toEqual([]);
    await checkPage({ html: res.text, url: "/welcome" });
  });

  it("H4b: the deployment's welcome settings: About off, its help and status links drawn", async () => {
    const opened = await openPage("/about", {
      recording: "home",
      app: { frame: { phase: "none", serviceName: "Port intelligence", welcomeAbout: false, accountHelp: "https://help.example.test/accounts", serviceStatus: "https://status.example.test/" } },
    });
    const res = await request(opened.app).get("/welcome");
    expect(res.text).not.toMatch(/<h2>About this service<\/h2>/);
    expect(res.text).toMatch(/<a [^>]*href="https:\/\/help\.example\.test\/accounts"[^>]*>Help with your account<\/a>/);
    expect(res.text).toMatch(/<a [^>]*href="https:\/\/status\.example\.test\/"[^>]*>Service status<\/a>/);
  });

  it("H5a: the launcher offers each place the person's rights open, by its task name, and no other", async () => {
    const page = await openPage("/places", { recording: withRights(["investigate", "edit_pipelines"]) });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Analyse networks");
    expect(page.text).toContain("Load data");
    expect(page.text).not.toContain("Rules and alerts");
    expect(page.text).not.toMatch(/\bAdmin\b.*look after people/);
    await checkPage(page);
  });
});
