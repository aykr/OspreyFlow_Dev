/**
 * Batch 4 (0.7.5): Rules and alerts' pages link to each other (the F1 look of 2 December 2026, finding 2: the rules page, watches,
 * reports and packs exist but are linked from nowhere a person reaches). The frame's "Rules and alerts" opens the alert queue
 * (`server/places.ts`); from there a person reaches what raises alerts, watches and hotlists and the reports, each with the case, and
 * from what raises alerts a new rule. Followed with scripts off, through the kit.
 */
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow } from "../kit/scriptsOff.js";

afterEach(closeAll);

const REC = "b4-rules-and-alerts-empty";
const QUEUE = "/alert-queue?case=case-b4";
const RULES = "/rules?case=case-b4";
const WATCHES = "/watches?case=case-b4";

/** The links of the page's "Rules and alerts" navigation, as `[words, address]`; the current place has no address. */
function placesOf(html: string): [string, string | null][] {
  const dom = new JSDOM(html);
  try {
    const nav = dom.window.document.querySelector("main nav[aria-label='Rules and alerts']");
    if (!nav) return [];
    return Array.from(nav.querySelectorAll("li")).map((li) => {
      const a = li.querySelector("a");
      return [(li.textContent ?? "").replace(/\s+/g, " ").trim(), a ? a.getAttribute("href") : null];
    });
  } finally {
    dom.window.close();
  }
}

const PLACES = (current: string): [string, string | null][] =>
  (
    [
      ["Alerts", QUEUE],
      ["What raises alerts", RULES],
      ["Watches and hotlists", WATCHES],
      ["Reports", "/reports?case=case-b4"],
    ] as [string, string][]
  ).map(([text, href]) => [text, text === current ? null : href]);

describe("batch 4: Rules and alerts' pages link to each other", () => {
  it("B4L1: the alert queue links to what raises alerts, watches and hotlists, and the reports, with the case", async () => {
    const page = await openPage(QUEUE, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("Alerts"));
  });

  it("B4L2: what raises alerts links to the other places and to a new rule", async () => {
    const page = await openPage(RULES, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("What raises alerts"));
    expect(page.html).toMatch(/<a [^>]*href="\/rules\?case=case-b4&amp;new=1"[^>]*>Write a new rule<\/a>/);
  });

  it("B4L3: watches and hotlists links to the other places", async () => {
    const page = await openPage(WATCHES, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("Watches and hotlists"));
  });

  it("B4L4: with scripts off, a person walks from the queue to what raises alerts, to watches and back to the queue", async () => {
    const queue = await openPage(QUEUE, { recording: REC });
    const rules = await follow(queue, "What raises alerts");
    expect([rules.url, rules.status]).toEqual([RULES, 200]);
    const watches = await follow(rules, "Watches and hotlists");
    expect([watches.url, watches.status]).toEqual([WATCHES, 200]);
    const back = await follow(watches, "Alerts");
    expect([back.url, back.status]).toEqual([QUEUE, 200]);
  });

  it("B4P5 (REQ-040, REQ-041): an inventory with nothing in it says so and links to a new rule, with no filter form, and passes every every-page rule", async () => {
    const page = await openPage(RULES, { recording: REC });
    expect(page.status).toBe(200);
    expect(page.text).toContain("No rule or watch raises alerts in this case yet.");
    expect(page.html).toMatch(/<p class="[^"]*app-empty[^"]*">No rule or watch raises alerts in this case yet\. <a [^>]*href="\/rules\?case=case-b4&amp;new=1">Write a new rule<\/a>/);
    expect(page.html).not.toMatch(/<form method="get" action="\/rules"/);
    await checkPage(page);
  });
});
