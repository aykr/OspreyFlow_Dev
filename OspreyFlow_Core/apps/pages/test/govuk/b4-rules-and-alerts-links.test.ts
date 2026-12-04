/**
 * Batch 4 (0.7.5): Rules and alerts' pages link to each other (the F1 look of 2 December 2026, finding 2: the rules page, watches,
 * reports and packs exist but are linked from nowhere a person reaches). The frame's "Rules and alerts" opens the alert queue
 * (`server/places.ts`); from there a person reaches what raises alerts, watches and hotlists and the reports, each with the case, and
 * from what raises alerts a new rule. Followed with scripts off, through the kit. Batch 9 made the places one tree (R52): the leaves are
 * read here, and `b9-tree.test.ts` checks the tree's groups and its current leaf on every page of the place.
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

/** The leaves of the page's "Rules and alerts" tree (batch 9), as `[words, address]`, every group in order; the current leaf has no
 * address. */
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

// Batch 9 (R52): the place's four flat places became one tree, Alert rules, then Alerts, then Reports (`b9-tree.test.ts` checks its groups).
const PLACES = (current: string): [string, string | null][] =>
  (
    [
      ["One kind of item", `${RULES}&new=1`],
      ["Several items", `${WATCHES}&part=several`],
      ["Hotlists", `${WATCHES}&part=hotlists`],
      ["Screening lists", `${RULES}&part=screening`],
      ["All alert rules", RULES],
      ["Open alerts", QUEUE],
      ["Closed alerts", `${QUEUE}&status=closed`],
      ["Figures", "/reports?case=case-b4"],
      ["Trends", "/reports/trends?case=case-b4"],
      ["Packs", "/packs?case=case-b4"],
      ["Published", "/reports/published?case=case-b4"],
      ["Data feeds", "/reports/data-feeds?case=case-b4"],
      ["Dashboards", "/reports/dashboards?case=case-b4"],
    ] as [string, string][]
  ).map(([text, href]) => [text, text === current ? null : href]);

describe("batch 4: Rules and alerts' pages link to each other", () => {
  it("B4L1: the alert queue links to every alert rule's page, the closed alerts and the reports, with the case", async () => {
    const page = await openPage(QUEUE, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("Open alerts"));
  });

  it("B4L2: all alert rules links to the other places and to a new rule", async () => {
    const page = await openPage(RULES, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("All alert rules"));
    expect(page.html).toMatch(/<a [^>]*href="\/rules\?case=case-b4&amp;new=1"[^>]*>Write a new rule<\/a>/);
  });

  it("B4L3: hotlists links to the other places", async () => {
    const page = await openPage(WATCHES, { recording: REC });
    expect(page.status).toBe(200);
    expect(placesOf(page.html)).toEqual(PLACES("Hotlists"));
  });

  it("B4L4: with scripts off, a person walks from the queue to all alert rules, to hotlists and back to the queue", async () => {
    const queue = await openPage(QUEUE, { recording: REC });
    const rules = await follow(queue, "All alert rules");
    expect([rules.url, rules.status]).toEqual([RULES, 200]);
    const watches = await follow(rules, "Hotlists");
    expect([watches.url, watches.status]).toEqual([`${WATCHES}&part=hotlists`, 200]);
    const back = await follow(watches, "Open alerts");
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
