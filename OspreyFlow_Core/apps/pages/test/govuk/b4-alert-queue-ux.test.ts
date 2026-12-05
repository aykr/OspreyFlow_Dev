/**
 * Batch 4 (0.7.5): the alert queue's UX rows (UX_REQUIREMENTS_0.7.5.md section 2, "Alert queue; alerts"), each through the kit:
 *  - REQ-040: an empty queue says what to do next and links to it ("No alerts currently. Set up alerts here").
 *  - REQ-041: instructions that need an item are not shown when there are none: no filter form on an empty, unfiltered queue.
 *  - REQ-057: "watch" is explained where it is first met.
 * And the every-page rows (`checkPage`, REQ-006's radios among them) in each state, and the filter with scripts off.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";

afterEach(closeAll);

const QUEUE = "/alert-queue?case=case-b4";

const mainText = (html: string): string => {
  const dom = new JSDOM(html);
  try {
    return (dom.window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
  } finally {
    dom.window.close();
  }
};

describe("batch 4: the alert queue's UX rows", () => {
  it("B4Q1 (REQ-040): an empty queue says so, and links to where alerts are set up; the link works with scripts off", async () => {
    const page = await openPage(QUEUE, { recording: "b4-rules-and-alerts-empty" });
    expect(page.status).toBe(200);
    // The walkthrough v0.4's inset (gap row 13).
    expect(page.text).toContain("No alerts yet.");
    expect(page.html).toMatch(/<a [^>]*href="\/rules\?case=case-b4"[^>]*>Set up what raises alerts<\/a>/);
    const rules = await follow(page, "Set up what raises alerts");
    expect([rules.url, rules.status]).toEqual(["/rules?case=case-b4", 200]);
    await checkPage(page);
  });

  it("B4Q2 (REQ-041): an empty queue with no filter set shows no filter form and no words about the rows", async () => {
    const page = await openPage(QUEUE, { recording: "b4-rules-and-alerts-empty" });
    expect(page.html).not.toMatch(/<form method="get" action="\/alert-queue"/);
    expect(page.text).not.toContain("Filter");
    expect(page.text).not.toContain("This page only shows them.");
  });

  it("B4Q3 (REQ-057): 'watch' is explained where it is first met on the queue", async () => {
    for (const rec of ["b4-rules-and-alerts-empty", "b4-queue-one-alert"]) {
      const text = mainText((await openPage(QUEUE, { recording: rec })).html);
      const first = text.search(/watch/i);
      expect(first, rec).toBeGreaterThan(-1);
      const sentence = text.slice(text.lastIndexOf(".", first) + 1, text.indexOf(".", first) + 1);
      // The final prototype's words (Rules and alerts, step 1).
      expect(sentence, rec).toMatch(/a watch checks a pattern on a schedule/i);
    }
  });

  it("B4Q4: with alerts, the filters are radios (REQ-006) and the page passes every every-page rule", async () => {
    const page = await openPage(QUEUE, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(200);
    expect(page.html).not.toContain("<select");
    expect(page.html).toMatch(/type="radio"[^>]*name="status"|name="status"[^>]*type="radio"/);
    await checkPage(page);
  });

  it("B4Q5: with scripts off a filter is chosen and sent; a filtered queue with nothing in it keeps the form and links to every alert", async () => {
    const page = await openPage(QUEUE, { recording: "b4-queue-one-alert" });
    const closed = await submit(page, { button: "Filter" }, { status: "closed" });
    expect(closed.status).toBe(200);
    expect(closed.url).toContain("status=closed");
    expect(closed.calls).toContain("GET /v1/investigations/case-b4/alert-queue");
    expect(closed.text).toContain("No alerts here.");
    expect(closed.html).toMatch(/<form method="get" action="\/alert-queue"/);
    expect(closed.html).toMatch(/<a [^>]*href="\/alert-queue\?case=case-b4"[^>]*>Show every alert<\/a>/);
    await checkPage(closed);
  });

  it("B4Q6: a day count that is not a whole number is said in the error summary and at the field (REQ-008)", async () => {
    const page = await openPage(`${QUEUE}&older_than_days=soon&from=form`, { recording: "b4-queue-one-alert" });
    expect(page.status).toBe(400);
    expect(page.text).toContain("Older than, in days, is a whole number from 1 to 3,650");
    await checkPage(page);
  });
});
