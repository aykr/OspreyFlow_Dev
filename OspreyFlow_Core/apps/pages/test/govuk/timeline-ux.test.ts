/**
 * The timeline page against the UX rows of 0.7.5 (batch 3): the every-page rows (`checkPage`) in every state, the review's form rules and
 * no internal names (REQ-072, REQ-058: `checkForms`), a refusal for want of a right said in words (REQ-044), an empty case that says what
 * to do next (REQ-040), a wrong window said in the error summary and at its own field (REQ-008), the window and the views by a browser
 * with scripts off, and the template on the pack's components in `views/`.
 *
 * Which test fails if this is broken:
 *  - a state of the page that breaks an every-page rule or a review rule                    -> TX1
 *  - "as the Conduit counts them" or "Light these dates" on the screen                    -> TX1 (checkForms), TX2
 *  - the route's 403 for want of a right drawn as "Page not found"; a 404 drawn otherwise -> TX3
 *  - a case with no dated events that offers no next step                                  -> TX4
 *  - a wrong window not linked to, or not said at, the field it is about                   -> TX5
 *  - the window or a view that needs a script                                              -> TX6
 *  - the template still in tree-govuk/                                                     -> TX7
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { rightName } from "../../server/views/helpWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { TIMELINE_WORDS } from "../../server/views/timelineWords.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";

afterEach(closeAll);
// Each state is drawn, then checked for accessibility: a case of several states takes some seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const CASE = "c-quay";
const PAGE = `/cases/timeline?case=${CASE}`;
const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const dom = (html: string): Document => new JSDOM(html).window.document;
/** R109: the empty timeline as a person whose rights open Load data, who alone is offered the way into it. */
const EMPTY_FOR_ENGINEER: Recording = {
  answers: [{ request: "GET /v1/me/rights", status: 200, body: { rights: ["investigate", "edit_pipelines"] } }, ...recording("timeline-empty").answers.filter((a) => a.request !== "GET /v1/me/rights")],
};

describe("the timeline page and the UX rows (batch 3)", () => {
  it("TX1: every state keeps the every-page rows and the review's rules", async () => {
    const states: [string, string][] = [
      [PAGE, "timeline-days"],
      [`${PAGE}&view=week`, "timeline-week"],
      [PAGE, "timeline-empty"],
      [`${PAGE}&from=2026-03-09&to=2026-03-03`, "timeline-days"],
      [`${PAGE}&from=2026-03-03&to=2026-03-09`, "timeline-days"],
      // FC6 part 2: the List view, and an event chosen.
      [`${PAGE}&view=list`, "timeline-list"],
      [`${PAGE}&event=ev-quay-3`, "timeline-event"],
      [PAGE, "timeline-no-right"],
      [PAGE, "timeline-failed"],
    ];
    for (const [path, recording] of states) {
      const page = await openPage(path, { recording });
      await checkPage(page);
      checkForms(page);
    }
  });

  it("TX2: no internal name: times are said in UTC with no tool named, and the window's graph link says what it does", async () => {
    const page = await openPage(`${PAGE}&from=2026-03-03&to=2026-03-09`, { recording: "timeline-days" });
    expect(page.text).toContain("Times are in UTC.");
    expect(page.text).not.toContain("Conduit");
    expect(page.text).not.toContain("Light these dates");
    expect(page.text).toContain(TIMELINE_WORDS.windowLight);
  });

  it("TX3: the route's refusal for want of a right says which right and to ask an administrator; a case not there stays not found", async () => {
    const page = await openPage(PAGE, { recording: "timeline-no-right" });
    expect(page.status).toBe(403);
    expect(page.text).toContain(RIGHT_NEEDED_WORDS.happened("investigate", TIMELINE_WORDS.rightDoing));
    expect(page.text).toContain(rightName("investigate"));
    expect(page.text).toContain(RIGHT_NEEDED_WORDS.todo);
    expect(page.text).not.toContain("Page not found");
    const gone = await openPage(PAGE, { recording: "timeline-gone" });
    expect(gone.status).toBe(404);
    expect(gone.text).toContain("Page not found");
    expect(gone.text).not.toContain(RIGHT_NEEDED_WORDS.todo);
  });

  it("TX4: a case with no dated events says so and the next step: Load data, linked, for whose rights open it, else who does it (R109)", async () => {
    const page = await openPage(PAGE, { recording: EMPTY_FOR_ENGINEER });
    expect(page.text).toContain(TIMELINE_WORDS.noEvents);
    const next = Array.from(dom(page.html).querySelectorAll("main a")).find((a) => a.textContent === TIMELINE_WORDS.noEventsNext);
    expect(next?.getAttribute("href")).toBe("/studio"); // Load data carries no case (R102, FC14)
    const analyst = await openPage(PAGE, { recording: "timeline-empty" });
    expect(Array.from(dom(analyst.html).querySelectorAll("main a")).some((a) => a.textContent === TIMELINE_WORDS.noEventsNext)).toBe(false);
    expect(analyst.text).toContain(TIMELINE_WORDS.loadByEngineer);
  });

  it("TX5: a wrong window is in the error summary, linked to its field, and said at that field", async () => {
    const cases: [string, string, string][] = [
      [`${PAGE}&from=2026-03-09&to=2026-03-03`, TIMELINE_WORDS.windowReversed, "timeline-window-to"],
      [`${PAGE}&from=2026-02-30&to=2026-03-03`, TIMELINE_WORDS.windowBadDate, "timeline-window-from"],
      [`${PAGE}&from=2026-03-03&to=3%20March`, TIMELINE_WORDS.windowBadDate, "timeline-window-to"],
      [`${PAGE}&from=2026-03-03`, TIMELINE_WORDS.windowOneEnd, "timeline-window-to"],
      [`${PAGE}&to=2026-03-03`, TIMELINE_WORDS.windowOneEnd, "timeline-window-from"],
    ];
    for (const [path, said, field] of cases) {
      const page = await openPage(path, { recording: "timeline-days" });
      expect(page.status, path).toBe(400);
      const doc = dom(page.html);
      const link = doc.querySelector(".govuk-error-summary a");
      expect(link?.getAttribute("href"), path).toBe(`#${field}`);
      expect(link?.textContent, path).toBe(said);
      expect(doc.getElementById(`${field}-error`)?.textContent, path).toContain(said);
      expect(doc.getElementById(field)?.getAttribute("aria-describedby") ?? "", path).toContain(`${field}-error`);
      expect(page.calls.filter((c) => c.includes("histogram")), path).toEqual([]);
    }
  });

  it("TX6: with scripts off, the window is sent by Show and the other view opened by its link", async () => {
    const page = await openPage(PAGE, { recording: "timeline-days" });
    const windowed = await submit(page, { button: TIMELINE_WORDS.windowShow }, { from: "2026-03-01", to: "2026-03-05" });
    expect(windowed.status).toBe(200);
    expect(windowed.text).toContain("From 1 March 2026 to 5 March 2026");
    await checkPage(windowed);
    const refused = await submit(page, { button: TIMELINE_WORDS.windowShow }, { from: "2026-03-05", to: "2026-03-01" });
    expect(refused.status).toBe(400);
    expect(refused.text).toContain(TIMELINE_WORDS.windowReversed);
    const week = await follow(page, TIMELINE_WORDS.byWeek);
    expect(week.url).toBe(`${PAGE}&view=week`);
    const empty = await openPage(PAGE, { recording: EMPTY_FOR_ENGINEER });
    expect((await follow(empty, TIMELINE_WORDS.noEventsNext)).url).toBe("/studio");
  });

  it("TX7: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "timeline.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "timeline.njk"))).toBe(false);
  });
});
