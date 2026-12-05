/**
 * Rules and alerts' tree as the walkthrough v0.4 draws it (`OspreyFlow_Build/design/RULES_ALERTS_REPORTS_WALKTHROUGH_v0.4_2026-12-03.html`,
 * step 1; wave2f's Rules and alerts; group 4's gap rows 12 and 13), and drawn for what the reader can open (the frame answers review,
 * should-fix 2: the navigation sends a Reports reader into the place, so its tree shows them only pages they can open).
 * Which test fails (rule 12):
 *  - `/alert-queue` with no case drawing no tree, or not with Open alerts current (row 12)                          -> RT1
 *  - the tree with no "Rules and alerts" title, the current leaf not marked, the page with no caption, "Alert queue"  -> RT2 (row 13)
 *  - an empty queue said as a bare sentence, not the walkthrough's inset with its next step                          -> RT3 (row 13)
 *  - a leaf drawn to a page the reader cannot open (the Figures reader shown Alert rules and Alerts)                  -> RT4
 *  - a gate holder's tree losing a leaf they can open                                                                  -> RT4
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";

afterEach(closeAll);

const doc = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const nav = (d: Document): Element | null => d.querySelector("nav.app-side-nav");
const groups = (d: Document): string[] => Array.from(nav(d)?.querySelectorAll("[id^='side-nav-group-']") ?? []).map((g) => words(g));
const leaves = (d: Document): string[] => Array.from(nav(d)?.querySelectorAll("li") ?? []).map((li) => words(li));
const current = (d: Document): string => words(nav(d)?.querySelector("[aria-current='page']"));

/** A recording with its rights read answered with `rights`. */
const withRights = (name: string, rights: string[]): Recording => {
  const rec = recording(name);
  return { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/me/rights" ? { ...a, body: { rights } } : a)) };
};

describe("Reports out of Rules and alerts (owner, 5 December 2026, 14:55; the final prototype's reports screen)", () => {
  it("RT5: the tree has no Reports group; a Reports page is Analyse networks', with the Reports pages as a tab row, Figures current", async () => {
    const queue = doc((await openPage("/alert-queue?case=case-b4", { recording: "b4-queue-one-alert" })).html);
    expect(groups(queue)).toEqual(["Alert rules", "Alerts"]);
    const page = await openPage("/reports?case=case-wing", { recording: "reports-figures" });
    const d = doc(page.html);
    expect(words(d.querySelector(".govuk-service-navigation__item--active"))).toBe("Analyse networks");
    expect(nav(d), "no Rules and alerts tree on a Reports page").toBeNull();
    const tabs = d.querySelector("nav.app-sub-tabs[aria-label='Reports']");
    expect(words(tabs?.querySelector("[aria-current='page']"))).toBe("Figures");
    expect(Array.from(tabs?.querySelectorAll("li") ?? []).map((li) => words(li))).toEqual(expect.arrayContaining(["Figures", "Trends", "Published", "Data feeds"]));
    expect(page.html).not.toContain("Alert rules");
  });
});

describe("Rules and alerts' tree, as the walkthrough draws it", () => {
  it("RT1: the all-cases queue, where the navigation lands, draws the tree with Open alerts current; a leaf that needs a case is words", async () => {
    const page = await openPage("/alert-queue", { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    expect(nav(d), "a tree on /alert-queue").not.toBeNull();
    expect(current(d)).toBe("Open alerts");
    // Closed alerts is this page's own filter, so a link; a leaf whose page needs a case is words until one is chosen.
    expect(nav(d)?.querySelector("a[href='/alert-queue?status=closed']")).not.toBeNull();
    expect(Array.from(nav(d)?.querySelectorAll("a") ?? []).every((a) => !(a.getAttribute("href") ?? "").includes("case="))).toBe(true);
  });

  it("RT2: the tree is titled Rules and alerts and marks its current leaf; the page is captioned Rules and alerts over its heading, Alerts", async () => {
    const page = await openPage("/alert-queue?case=case-b4", { recording: "b4-queue-one-alert" });
    const d = doc(page.html);
    expect(words(nav(d)?.querySelector(".app-side-nav__title"))).toBe("Rules and alerts");
    expect(nav(d)?.querySelector("[aria-current='page']")?.classList.contains("app-side-nav__current")).toBe(true);
    const h1 = d.querySelector("main h1");
    expect(words(h1)).toBe("Alerts");
    expect(words(h1?.previousElementSibling)).toBe("Rules and alerts");
    expect(h1?.previousElementSibling?.className).toContain("govuk-caption-l");
  });

  it("RT3: an empty queue is the walkthrough's inset: No alerts yet., then Set up what raises alerts", async () => {
    const page = await openPage("/alert-queue?case=case-b4", { recording: "b4-rules-and-alerts-empty" });
    const inset = doc(page.html).querySelector("main .govuk-inset-text");
    expect(words(inset)).toBe("No alerts yet. Set up what raises alerts");
    expect(inset?.querySelector("a")?.getAttribute("href")).toMatch(/^\/rules\?case=/);
  });

  it("RT4: the tree shows only pages the reader can open: the Figures reader no Alert rules or Alerts; a gate holder every leaf", async () => {
    const figures = doc((await openPage("/reports?case=case-wing", { recording: "reports-figures" })).html);
    expect(groups(figures)).toEqual(["Reports"]);
    expect(current(figures)).toBe("Figures");
    const holder = doc((await openPage("/reports?case=case-wing", { recording: withRights("reports-figures", ["read_alert_queue", "triage_alerts", "keep_watches", "read_reports"]) })).html);
    expect(groups(holder)).toEqual(["Alert rules", "Alerts", "Reports"]);
    expect(leaves(holder)).toEqual(expect.arrayContaining(["All alert rules", "Hotlists", "Open alerts", "Closed alerts", "Figures"]));
  });
});
