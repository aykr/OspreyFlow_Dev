/**
 * The demo walkthrough (WP-DEMO item 4, `WP_DEMO_AND_ADMIN_MAPS_2026-12-06.md`; the owner's R183 item 3 and the hide's ruling): a
 * "Demo walkthrough" panel at the top of each screen the base's demo seed fills (Load data, Maps and sites, the case's graph, Dossiers,
 * Published), each with numbered "Try this" steps that are links to pages the service serves, Previous and Next across the screens, and
 * "Hide the walkthrough", which holds for the person's session and is gone after a new sign-in (the owner's fallback (b): no store).
 * Off unless the install is a demo (`OSPREY_PAGES_DEMO_WALKTHROUGH`), so never on a client install.
 */
import { readFileSync } from "node:fs";

import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { loadConfig } from "../../server/config.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { WALKTHROUGH, WALKTHROUGH_WORDS, walkthroughFor } from "../../server/walkthrough.js";
import { openPage } from "../kit/page.js";
import { generateSecret } from "../support/secret.js";
import { cookieFrom, request } from "../support/http.js";

const ON = { frame: { phase: "beta" as const, demoWalkthrough: true } };
const SITES = "/cases/sites?case=c-harbour";
const GRAPH = "/cases/graph?case=c-harbour";

/** The query modes each page serves, as its own header lists them (`mapsAndSites.ts`, `dossiers.ts`): a link's mode must be one. */
const MODES: Record<string, string[]> = {
  "/cases/sites": ["tab=map", "add=1"],
  "/cases/dossiers": ["start=1"],
};
const read = (path: string): string => readFileSync(new URL(`../../server/${path}`, import.meta.url), "utf8");

const panelOf = (html: string): Element | null => new JSDOM(html).window.document.querySelector("main aside[aria-labelledby='walkthrough-heading']");
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("the demo walkthrough (WP-DEMO; R183 item 3)", () => {
  it("WT1: off unless the install is a demo: no panel on a seeded screen, and the setting is off when left out", async () => {
    const off = await openPage(SITES, { recording: "sites-list" });
    expect(off.status).toBe(200);
    expect(panelOf(off.html)).toBeNull();
    const base = { OSPREY_PAGES_SESSION_SECRET: generateSecret(48) };
    expect(loadConfig(base).frame.demoWalkthrough).toBeUndefined();
    expect(loadConfig({ ...base, OSPREY_PAGES_DEMO_WALKTHROUGH: "1" }).frame.demoWalkthrough).toBe(true);
    expect(() => loadConfig({ ...base, OSPREY_PAGES_DEMO_WALKTHROUGH: "yes" })).toThrow(/OSPREY_PAGES_DEMO_WALKTHROUGH/);
  });

  it("WT2: on a demo install, the screen's panel: its heading, 3 to 5 numbered Try this steps, Previous and Next to the screens either side", async () => {
    const page = await openPage(SITES, { recording: "sites-list", app: ON });
    const panel = panelOf(page.html);
    expect(words(panel?.querySelector("h2"))).toBe(WALKTHROUGH_WORDS.heading);
    expect(words(panel)).toContain("Maps and sites");
    const steps = Array.from(panel?.querySelectorAll("ol > li") ?? []);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.length).toBeLessThanOrEqual(5);
    const nav = Array.from(panel?.querySelectorAll("[data-part='walkthrough-nav'] a") ?? []).map((a) => [words(a), a.getAttribute("href")]);
    // This recording's reader holds no edit_pipelines, so Load data (Previous) is not offered to them (WT7).
    expect(nav).toEqual([["Next: the case's graph", GRAPH]]);
    // The graph's own panel is the next screen's, and says so.
    const graph = await openPage(GRAPH, { recording: "graph", app: ON });
    expect(words(panelOf(graph.html))).toContain("The case's graph");
  });

  it("WT3: no dead link: every step and every Previous and Next of every screen goes to a page the service serves, in the screen's case", () => {
    const served = new Set(ALL_PAGES.map((p) => p.path));
    for (const screen of WALKTHROUGH) {
      const view = walkthroughFor(screen.path, "c-harbour", false, new Set(["edit_pipelines", "investigate", "add_site_plans", "record_assessment", "read_reports"]));
      expect(view, screen.path).not.toBeNull();
      const links = [...(view?.steps ?? []).map((s) => s.href), view?.previous?.href, view?.next?.href].filter((h): h is string => h !== undefined);
      for (const href of links) {
        const url = new URL(href, "https://pages.test");
        expect(served.has(url.pathname) || url.pathname === "/cases", `${screen.path}: ${href}`).toBe(true);
        if (url.searchParams.has("case")) expect(url.searchParams.get("case"), href).toBe("c-harbour");
        for (const [mode, value] of url.searchParams) {
          if (mode === "case") continue;
          expect(MODES[url.pathname]?.includes(`${mode}=${value}`), `${screen.path}: ${href}: ${mode}=${value}`).toBe(true);
        }
      }
    }
    // The screens are the five the base's seed fills, in order; a page that is not one draws no panel.
    expect(WALKTHROUGH.map((s) => s.path)).toEqual(["/studio", "/cases/sites", "/cases/graph", "/cases/dossiers", "/reports/published"]);
    expect(walkthroughFor("/cases/timeline", "c-harbour", false, new Set(["edit_pipelines", "investigate", "add_site_plans", "record_assessment", "read_reports"]))).toBeNull();
  });

  it("WT4: Hide the walkthrough holds for the person's session, and is gone after a new sign-in; its words promise no more", async () => {
    const page = await openPage(SITES, { recording: "sites-list", app: ON });
    const form = panelOf(page.html)?.querySelector("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(words(panelOf(page.html))).toContain(WALKTHROUGH_WORDS.hideHint);
    expect(WALKTHROUGH_WORDS.hideHint).toMatch(/until you sign out/);
    expect(JSON.stringify(WALKTHROUGH_WORDS)).not.toMatch(/remember/i);
    const csrf = (form?.querySelector("input[name='_csrf']") as HTMLInputElement | null)?.value ?? "";
    const back = (form?.querySelector("input[name='back']") as HTMLInputElement | null)?.value ?? "";
    expect(back).toBe(SITES);
    const hidden = await request(page.app).post(form?.getAttribute("action") ?? "?").set("Cookie", page.cookie).type("form").send({ _csrf: csrf, back });
    expect(hidden.status).toBe(303);
    expect(hidden.headers["location"]).toBe(SITES);
    // The same session: no panel, on this screen or the next.
    expect(panelOf((await request(page.app).get(SITES).set("Cookie", page.cookie)).text)).toBeNull();
    expect(panelOf((await request(page.app).get(GRAPH).set("Cookie", page.cookie)).text)).toBeNull();
    // A new sign-in: the panel again.
    const fresh = cookieFrom(await request(page.app).get("/session/sign-in"));
    expect(panelOf((await request(page.app).get(SITES).set("Cookie", fresh)).text)).not.toBeNull();
  });

  it("WT5: the hide is the page's own form: without the anti-forgery token nothing is hidden, and a way back off the service is refused", async () => {
    const page = await openPage(SITES, { recording: "sites-list", app: ON });
    const form = panelOf(page.html)?.querySelector("form");
    const action = form?.getAttribute("action") ?? "?";
    const csrf = (form?.querySelector("input[name='_csrf']") as HTMLInputElement | null)?.value ?? "";
    const forged = await request(page.app).post(action).set("Cookie", page.cookie).type("form").send({ back: SITES });
    expect(forged.status).toBe(403);
    expect(panelOf((await request(page.app).get(SITES).set("Cookie", page.cookie)).text)).not.toBeNull();
    const away = await request(page.app).post(action).set("Cookie", page.cookie).type("form").send({ _csrf: csrf, back: "https://elsewhere.example/" });
    expect(away.status).toBe(303);
    expect(away.headers["location"]).toBe("/");
  });
});

describe("the walkthrough offers only what the reader may open (the review; R54, R151, R162)", () => {
  it("WT3b: the query modes WT3 allows are the pages' own, as their headers list them", () => {
    expect(read("mapsAndSites.ts")).toContain("/cases/sites?case=<id>&tab=map");
    expect(read("mapsAndSites.ts")).toContain("/cases/sites?case=<id>&add=1");
    expect(read("dossiers.ts")).toContain("/cases/dossiers?case=<id>&start=1");
  });

  it("WT6: a Reports viewer on Published is offered no way to the case's graph or dossiers, and Previous passes over them", async () => {
    const page = await openPage("/reports/published?case=case-estuary", { recording: "reports-published", app: ON });
    const panel = panelOf(page.html);
    expect(panel).not.toBeNull();
    const hrefs = Array.from(panel?.querySelectorAll("a") ?? []).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((h) => /^\/cases\/(graph|dossiers)\b/.test(h) || /^\/cases\?case=/.test(h))).toEqual([]);
    expect(Array.from(panel?.querySelectorAll("[data-part='walkthrough-nav'] a") ?? []).map((a) => [words(a), a.getAttribute("href")])).toEqual([
      // Choose a map, which reads the case at Viewer level alone (the review's M1): the sites list asks investigate.
      ["Previous: Maps and sites", "/cases/sites?case=case-estuary&tab=map"],
    ]);
  });

  it("WT7: each step and screen is offered only with every right its page asks", () => {
    const viewer = walkthroughFor("/reports/published", "c-harbour", false, new Set(["read_reports"]));
    expect(viewer?.steps.map((s) => s.href)).toEqual(["/reports/published?case=c-harbour"]);
    // A screen the reader may not open draws no panel; nor one with no step they may open.
    expect(walkthroughFor("/cases/graph", "c-harbour", false, new Set(["read_reports"]))).toBeNull();
    expect(walkthroughFor("/studio", null, false, new Set(["investigate"]))).toBeNull();
    // Maps and sites without investigate or add_site_plans: Choose a map alone.
    expect(walkthroughFor("/cases/sites", "c-harbour", false, new Set())?.steps.map((s) => s.href)).toEqual(["/cases/sites?case=c-harbour&tab=map"]);
  });
});
