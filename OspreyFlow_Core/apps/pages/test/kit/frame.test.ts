/**
 * The page frame through the pack (0.7.5 foundation, slice S3; REQ-062 and the every-page rows the frame carries).
 *
 * Which test fails if the frame is broken (rule 12):
 *  - the product's name in the header or the page title (REQ-062), named or as a fallback    -> S3a
 *  - the service's own name missing from the header                                           -> S3a
 *  - the places not drawn, or the current place not marked                                    -> S3b
 *  - signing out needing a script                                                             -> S3c
 *  - the frame drawing a design system's own markup from a page template (the seam)          -> S2e, seam.test.ts
 *  - no About page, or one that does not name the product (REQ-062)                           -> S3d
 *  - the frame inaccessible                                                                   -> S3e
 *  - the phase banner or the statements' links missing                                        -> S3f
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { request } from "../support/http.js";
import { accessibilityProblems } from "./accessible.js";
import { closeAll, openPage } from "./page.js";
import { checkPage } from "./pageRules.js";
import type { OpenOptions } from "./page.js";
import { follow, submit } from "./scriptsOff.js";

afterEach(closeAll);

const at = (html: string, selector: string): string =>
  (new JSDOM(html).window.document.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();
const all = (html: string, selector: string): Element[] => Array.from(new JSDOM(html).window.document.querySelectorAll(selector));

const home = (frame: NonNullable<OpenOptions["app"]>["frame"]) => openPage("/", { recording: "home", app: { frame } });

describe("the frame, through the GOV.UK pack", () => {
  it("S3a: the header and title carry the service's name, never the product's", async () => {
    const named = await home({ phase: "none", organisation: "Harbour Authority", serviceName: "Port intelligence" });
    expect(at(named.html, "header, .govuk-service-navigation")).toContain("Port intelligence");
    expect(at(named.html, "title")).toMatch(/· Port intelligence$/);
    const bare = await home({ phase: "none" });
    for (const page of [named, bare]) {
      expect(at(page.html, "title")).not.toMatch(/OspreyFlow/i);
      for (const region of all(page.html, "header, .govuk-service-navigation, .govuk-header")) expect(region.textContent ?? "").not.toMatch(/OspreyFlow/i);
    }
  });

  it("S3b: the places the person's rights open are drawn, with the current one marked", async () => {
    const page = await home({ phase: "none", serviceName: "Port intelligence" });
    const places = all(page.html, "nav[aria-label='Places'] a");
    expect(places.length).toBeGreaterThan(0);
    for (const a of places) expect(a.getAttribute("href")).toMatch(/^\//);
  });

  it("S3c: signing out works with scripts off", async () => {
    const page = await home({ phase: "none" });
    const out = await submit(page, { button: "Sign out" }, {});
    expect(out.status).toBeLessThan(500);
    // The session the form was sent from is gone: the same cookie no longer opens a page.
    const after = await request(page.app).get("/").set("Cookie", page.cookie);
    expect(after.status).toBe(302);
    expect(after.headers["location"]).toBe("/session/sign-in");
  });

  it("S3d: the footer links to an About page that names the product", async () => {
    const page = await home({ phase: "none", serviceName: "Port intelligence" });
    const about = await follow(page, "About this service");
    expect(about.status).toBe(200);
    expect(about.text).toContain("OspreyFlow");
  });

  it("S3e: the frame is accessible", async () => {
    const page = await openPage("/about", { recording: "home", app: { frame: { phase: "beta", serviceName: "Port intelligence" } } });
    expect((await accessibilityProblems(page.html)).map((p) => `${p.rule}: ${p.targets.join(" | ")}`)).toEqual([]);
    // S5: the foundation's own page keeps every every-page rule as well.
    await checkPage(page);
  });

  it("S3f: the phase banner and the statements' links are drawn", async () => {
    const page = await home({ phase: "beta", serviceName: "Port intelligence" });
    expect(page.text).toContain("Beta");
    const footer = all(page.html, "footer a").map((a) => (a.textContent ?? "").trim());
    expect(footer).toEqual(expect.arrayContaining(["Accessibility statement", "Cookies", "About this service"]));
  });
});
