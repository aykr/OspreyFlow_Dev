/**
 * Rules and alerts' tree as the walkthrough v0.4 draws it (`design/RULES_ALERTS_REPORTS_WALKTHROUGH_v0.4_2026-12-03.html`,
 * step 1; wave2f's Rules and alerts; group 4's gap rows 12 and 13), and drawn for what the reader can open (the frame answers review,
 * should-fix 2: the navigation sends a Reports reader into the place, so its tree shows them only pages they can open).
 * Which test fails (rule 12):
 *  - `/alert-queue` with no case drawing no tree, or not with Open alerts current (row 12), or leaves that need a case (S2) -> RT1
 *  - the tree with no "Rules and alerts" title, the current leaf not marked, the page with no caption, "Alert queue"  -> RT2 (row 13)
 *  - an empty queue said as a bare sentence, not the walkthrough's inset with its next step                          -> RT3 (row 13)
 *  - a leaf drawn to a page the reader cannot open, on a page that reads no rights (hold review S4)                   -> RT4, RT4b
 *  - a gate holder's tree losing a leaf they can open                                                                  -> RT4
 *  - Reports in the tree, or a Reports page not Analyse networks' with its tab row (owner, 14:55)                    -> RT5
 *  - Figures linking alerts or the queue for a reader the alert pages refuse (hold review S3)                        -> RT7
 *  - the queue's lede not the prototype's, or "Watched pattern" left over (R52)                                       -> RT8
 *  - a tree page's crumb not naming its leaf after the place (S2; the final prototype: "Rules and alerts › Open alerts") -> RT6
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

describe("Figures for a reader without the gate (hold review S3)", () => {
  it("RT7: the newest alerts are words, and no link to the queue, for a reader the alert pages refuse; links for one they open", async () => {
    const without = doc((await openPage("/reports?case=case-wing", { recording: "reports-figures" })).html);
    const main = without.querySelector("main");
    expect(words(main)).toContain("Structuring:");
    expect(Array.from(main?.querySelectorAll("a") ?? []).filter((a) => /^\/(alerts|alert-queue)\?/.test(a.getAttribute("href") ?? ""))).toEqual([]);
    const gate = withRights("reports-figures", ["read_alert_queue", "triage_alerts", "read_reports", "read_data_feeds", "read_report_feed", "run_analysis", "record_assessment"]);
    const withGate = doc((await openPage("/reports?case=case-wing", { recording: gate })).html);
    const links = Array.from(withGate.querySelector("main")?.querySelectorAll("a") ?? []).map((a) => a.getAttribute("href") ?? "");
    expect(links.some((h) => h.startsWith("/alerts?alert="))).toBe(true);
    expect(links).toContain("/alert-queue?case=case-wing");
  });
});

describe("R52's words, as the final prototype says them", () => {
  it("RT8: the queue's lede is the prototype's (a hotlist's value: R53); a watched pattern's alert is Several items, as the tree says", async () => {
    const d = doc((await openPage("/alert-queue?case=case-b4", { recording: "b4-queue-one-alert" })).html);
    const main = words(d.querySelector("main"));
    expect(main).toContain("A rule raises an alert when the case's data matches a pattern. A watch checks a pattern on a schedule. A hotlist raises an alert when a value you are watching appears.");
    expect(main).not.toContain("Watched pattern");
    expect(Array.from(d.querySelectorAll("table tbody tr td")).map((td) => words(td))).toContain("Several items");
  });
});

describe("Where you are on a page of the tree (hold review S2; the final prototype's rules screen)", () => {
  const crumb = (d: Document): string => words(d.querySelector(".app-context-bar__where"));
  it("RT6: a tree page's crumb names the place, a link to its first page, then the page's own leaf; a page that is no leaf names the place alone", async () => {
    const queue = doc((await openPage("/alert-queue?case=case-b4", { recording: "b4-queue-one-alert" })).html);
    expect(crumb(queue)).toBe("Where you are: Rules and alerts › Harbour inquiry › Open alerts");
    expect(queue.querySelector(".app-context-bar__where a")?.getAttribute("href")).toBe("/alert-queue");
    const rules = doc((await openPage("/rules?case=case-b9", { recording: "b9-rules" })).html);
    expect(crumb(rules)).toBe("Where you are: Rules and alerts › Perimeter inquiry › All alert rules");
    // An alert is no leaf of the tree: the place alone, not a link.
    const alert = doc((await openPage("/alerts?alert=alert-b9-s1", { recording: "b9-alert" })).html);
    // R223 (P2): the case an alert is in flows through (`frameCase`), so the crumb names it.
    expect(crumb(alert)).toBe("Where you are: Rules and alerts › Perimeter inquiry");
  });
});

describe("Rules and alerts' tree, as the walkthrough draws it", () => {
  it("RT1: the all-cases queue, where the navigation lands, draws the tree with Open alerts current; a leaf that needs a case is left out until one is chosen (hold review S2)", async () => {
    const page = await openPage("/alert-queue", { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    const d = doc(page.html);
    expect(nav(d), "a tree on /alert-queue").not.toBeNull();
    expect(current(d)).toBe("Open alerts");
    // Closed alerts is this page's own filter, so a link; a leaf whose page needs a case is words until one is chosen.
    expect(nav(d)?.querySelector("a[href='/alert-queue?status=closed']")).not.toBeNull();
    expect(Array.from(nav(d)?.querySelectorAll("a") ?? []).every((a) => !(a.getAttribute("href") ?? "").includes("case="))).toBe(true);
    // No leaf drawn as bare words that look like a destination and do nothing (S2): the tree is the Alerts group alone.
    expect(groups(d)).toEqual(["Alerts"]);
    expect(leaves(d)).toEqual(["Open alerts", "Closed alerts"]);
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
    // The caption is the queue's alone, as the final prototype draws it (step 1; step 6, All alert rules, has none: G4-RA review S-a).
    const rules = doc((await openPage("/rules?case=case-b9", { recording: "b9-rules" })).html);
    expect(rules.querySelector("main .govuk-caption-l")).toBeNull();
    // The final prototype draws the tree's pages the window's width, the tree at its edge.
    expect(d.querySelector(".govuk-width-container.app-width-container--full main")).not.toBeNull();
  });

  it("RT3: an empty queue is the walkthrough's inset: No alerts yet., then Set up what raises alerts", async () => {
    const page = await openPage("/alert-queue?case=case-b4", { recording: "b4-rules-and-alerts-empty" });
    const inset = doc(page.html).querySelector("main .govuk-inset-text");
    expect(words(inset)).toBe("No alerts yet. Set up what raises alerts");
    expect(inset?.querySelector("a")?.getAttribute("href")).toMatch(/^\/rules\?case=/);
  });

  it("RT4: on a page that reads no rights, the frame draws only the leaves the reader can open (hold review S4): no Several items or Hotlists without keep_watches", async () => {
    const author = doc((await openPage("/rules?case=case-b9", { recording: withRights("b9-rules", ["author_rules", "read_alert_queue", "investigate"]) })).html);
    expect(current(author)).toBe("All alert rules");
    expect(leaves(author)).not.toContain("Several items");
    expect(leaves(author)).not.toContain("Hotlists");
    expect(leaves(author)).toEqual(expect.arrayContaining(["One kind of item", "Screening lists", "All alert rules", "Open alerts", "Closed alerts"]));
    // A gate holder with keep_watches: every leaf.
    const keeper = doc((await openPage("/rules?case=case-b9", { recording: withRights("b9-rules", ["author_rules", "read_alert_queue", "investigate", "keep_watches"]) })).html);
    expect(leaves(keeper)).toEqual(["One kind of item", "Several items", "Hotlists", "Screening lists", "All alert rules", "Open alerts", "Closed alerts"]);
  });

  it("RT4b: a reader without the gate who reaches an alert by its address is drawn no tree: the alert is no leaf, and they can open no leaf's page", async () => {
    const page = await openPage("/alerts?alert=alert-b9-s1", { recording: withRights("b9-alert", ["investigate", "read_alert_queue"]) });
    expect(page.status).toBe(200);
    expect(nav(doc(page.html))).toBeNull();
  });
});
