/**
 * Batch 8 (0.7.5; the owner's R50 (D), sketch 0.3 key D): the timeline on the graph page, back to 0.7.0's features
 * (`git show 16f8c6323:OspreyFlow_Core/apps/workspace/src/timeline/Timeline.tsx`), drawn by the server so that, with scripts off, the
 * typed dates, "Choose cells" and "Compare with another case" do their work and what is chosen is said in words. The parts that need a
 * script (drag across the strip or the grid, play, the graph's items lit) are `graph-timeline.spec.ts`'s. Opened with the kit against
 * `test/recorded/graph-timeline.json` through `matchConduit.ts` (the page asks the histogram twice, by the day and by weekday and hour).
 *
 * 0.7.0's features, each with the case that shows it on the new page (the ready report's parity table is this list):
 *  - the folded strip with the date range (`TimelineStrip.tsx`)                                                   -> B8D1
 *  - the density strip of the whole case, by the day, by the hour when every event is on one day (`math.ts`)       -> B8D2, B8D11
 *  - a window of dates typed ("Set exact dates")                                                                  -> B8D3
 *  - the weekly grid, day by hour, and the switch between the two views (Density / Cyclical)                       -> B8D4
 *  - "Choose cells (UTC)": the days ticked over the hours from and to, "Weekend", "Clear" (`cyclicalOption.ts`)    -> B8D5
 *  - "Overlay another case" (`crossCaseHistogram`)                                                                -> B8D6
 *  - the chosen window and cells light the graph's matching items (the cross-filter's first-seen read)            -> B8D7 (the data the
 *    module reads), `graph-timeline.spec.ts` (the read and the lit items)
 *  - a case with no dated events says so, and where its datasets' events are (ADR-099 Amendment 9)                 -> B8D8
 *  - playback with speed, beside the strip                                                                         -> B8D9 (the
 *    markup), `live-playback.spec.ts` (the clock)
 *  - "Clear filter"                                                                                               -> B8D2, B8D5
 * Added for 0.7.5: what is chosen is said in words (B8D2, B8D5, B8D6); a wrong date or cell is said at its field (B8D3, B8D5, REQ-008);
 * a missing right is named (B8D10, REQ-044).
 *
 * Which test fails if it is broken (rule 12): each case's own sentence says what it guards.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { nothingToPlay } from "../../modules/graph/livePlayback.js";
import { rightName } from "../../server/views/helpWords.js";
import { closeAll } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { closeMatched, openMatched } from "./matchConduit.js";
import type { MatchedAnswer, MatchedRecording } from "./matchConduit.js";

afterEach(closeAll);
afterEach(closeMatched);

const GRAPH = "/cases/graph?case=c-harbour";
const REC = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "recorded", "graph-timeline.json"), "utf8")) as MatchedRecording;

const docOf = (html: string): Document => new JSDOM(html).window.document;
const words = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const section = (doc: Document): Element | null => doc.querySelector("#graph-timeline");
const linkNamed = (doc: Document, said: string): HTMLAnchorElement | undefined =>
  Array.from(doc.querySelectorAll("main a")).find((a) => words(a) === said) as HTMLAnchorElement | undefined;
const pageDataOf = (doc: Document): Record<string, unknown> => JSON.parse(doc.querySelector("#page-data")?.textContent ?? "{}") as Record<string, unknown>;
const histogramsSent = (page: { matched: { sent: { request: string; body: unknown }[] } }): Record<string, unknown>[] =>
  page.matched.sent.filter((s) => s.request === "POST /v1/analytics/histogram").map((s) => s.body as Record<string, unknown>);
const replacing = (rec: MatchedRecording, change: (a: MatchedAnswer) => MatchedAnswer | null): MatchedRecording => ({
  ...rec,
  answers: rec.answers.map(change).filter((a): a is MatchedAnswer => a !== null),
});
const harbourHistograms = (a: MatchedAnswer): boolean =>
  a.request === "POST /v1/analytics/histogram" && (a.when?.["filter"] as { investigation_scope?: string } | undefined)?.investigation_scope === "c-harbour";

describe("the timeline on the graph page (R50 D)", () => {
  it("B8D1: the timeline is a fold under the canvas, open since the case has dated events (R79 point 5), its summary the count and the date range, with a small strip", async () => {
    const page = await openMatched(GRAPH, REC);
    const doc = docOf(page.html);
    const timeline = section(doc);
    expect(timeline).not.toBeNull();
    expect(timeline?.closest("[hidden]")).toBeNull();
    // Under the canvas, in the graph's main column (not the side column, not under the frame).
    expect(timeline?.closest("[data-panel-frames]")).not.toBeNull();
    expect(doc.querySelector("#graph-below #graph-timeline")).toBeNull();
    const fold = timeline?.querySelector("details");
    // G4 GRAPH (d): open when the case has dated events, as here; folded when it has none (B8D8, and `graph-layout.test.ts` GL3).
    expect(fold?.hasAttribute("open")).toBe(true);
    expect(words(fold?.querySelector("summary"))).toBe("Timeline · 256 dated events, 1 March to 30 April 2026");
    // The folded strip: the density in small, drawn for the eye alone (its figures are the summary's and the open strip's).
    const mini = timeline?.querySelector(".graph-timeline__mini");
    expect(mini?.getAttribute("aria-hidden")).toBe("true");
    expect(mini?.querySelectorAll("rect").length).toBe(61);
    await checkPage(page);
  });

  it("B8D2: open, Over time draws the whole case by the day, says what is shown, and a span from the address is drawn over it, with a way to clear it", async () => {
    const whole = await openMatched(`${GRAPH}&timeline=time`, REC);
    let doc = docOf(whole.html);
    expect(section(doc)?.querySelector("details")?.hasAttribute("open")).toBe(true);
    const chart = doc.querySelector("#graph-timeline-time svg[role='img']");
    expect(words(chart?.querySelector("title"))).toBe("Dated events by the day, 1 March to 30 April 2026");
    expect(chart?.querySelectorAll("rect.graph-timeline__bar").length).toBe(61);
    expect(chart?.querySelector(".graph-timeline__span")).toBeNull();
    expect(words(doc.querySelector("#graph-timeline-shown"))).toBe("Shown: the whole case.");
    // The strip is the whole case's: never asked with the span, so the part outside it can still be chosen.
    const span = await openMatched(`${GRAPH}&from=2026-03-08&to=2026-03-21`, REC);
    expect(histogramsSent(span).every((b) => (b["filter"] as Record<string, unknown>)["window"] === undefined)).toBe(true);
    doc = docOf(span.html);
    expect(section(doc)?.querySelector("details")?.hasAttribute("open")).toBe(true);
    expect(words(doc.querySelector("#graph-timeline-shown"))).toBe("Shown: 8 to 21 March 2026. Show the whole case");
    const drawn = doc.querySelector("#graph-timeline-time .graph-timeline__span");
    expect(drawn).not.toBeNull();
    expect(Number(drawn?.getAttribute("width"))).toBeGreaterThan(0);
    expect(linkNamed(doc, "Show the whole case")?.getAttribute("href")).toBe("/cases/graph?case=c-harbour&timeline=time#graph-timeline");
    await checkPage(span);
  });

  it("B8D3: with scripts off, Choose dates takes typed dates and shows them; a wrong date is said at its field and lights nothing", async () => {
    const page = await openMatched(`${GRAPH}&timeline=time`, REC);
    const shown = await submit(page, { button: "Show these dates on the graph" }, { from: "2026-03-08", to: "2026-03-21" });
    expect(shown.status).toBe(200);
    expect(words(docOf(shown.html).querySelector("#graph-timeline-shown"))).toBe("Shown: 8 to 21 March 2026. Show the whole case");
    expect(pageDataOf(docOf(shown.html))["window"]).toMatchObject({ from: "2026-03-08", to: "2026-03-21" });

    const wrong = await submit(page, { button: "Show these dates on the graph" }, { from: "2026-03-08", to: "2026-02-30" });
    expect(wrong.status).toBe(400);
    const doc = docOf(wrong.html);
    const summary = doc.querySelector(".govuk-error-summary a");
    expect(words(summary)).toBe("A date of the window is not a date. Give each as a day, a month and a year.");
    expect(summary?.getAttribute("href")).toBe("#graph-timeline-to");
    expect(doc.querySelector("#graph-timeline-dates")?.hasAttribute("open")).toBe(true);
    expect(pageDataOf(doc)["window"]).toBeUndefined();
    await checkPage(wrong);
  });

  it("B8D4: By day and hour draws the weekly grid, Monday first, and the two views switch with scripts off, the current one said", async () => {
    const page = await openMatched(`${GRAPH}&timeline=time`, REC);
    let doc = docOf(page.html);
    const views = doc.querySelector("#graph-timeline nav");
    expect(words(views?.querySelector("[aria-current='page']"))).toBe("Over time");
    expect(doc.querySelector("#graph-timeline-week")?.hasAttribute("hidden")).toBe(true);
    const week = await follow(page, "By day and hour");
    doc = docOf(week.html);
    expect(words(doc.querySelector("#graph-timeline nav [aria-current='page']"))).toBe("By day and hour");
    expect(doc.querySelector("#graph-timeline-time")?.hasAttribute("hidden")).toBe(true);
    const grid = doc.querySelector("#graph-timeline-week svg[role='img']");
    expect(grid?.querySelectorAll("rect.graph-timeline__cell").length).toBe(168);
    expect(words(doc.querySelector("#graph-timeline-week"))).toContain("Monday to Sunday down, 00 to 23 along. Times are in UTC.");
    expect(words(doc.querySelector("#graph-timeline-cells-chosen"))).toBe("No cells chosen: every day and hour is shown.");
    await checkPage(week);
  });

  it("B8D5: Choose cells takes days and hours, says them, marks them on the grid, offers Weekends and Clear; hours with no day are said at the field", async () => {
    const page = await openMatched(`${GRAPH}&timeline=week`, REC);
    const chosen = await submit(page, { button: "Show these cells on the graph" }, { day: ["sun"], "hour-from": "8", "hour-to": "10" });
    expect(chosen.status).toBe(200);
    let doc = docOf(chosen.html);
    expect(words(doc.querySelector("#graph-timeline-cells-chosen"))).toBe("Chosen: Sundays, 08:00 to 10:59. Clear the cells");
    expect(doc.querySelectorAll("#graph-timeline-week rect.graph-timeline__cell--chosen").length).toBe(3);
    expect(pageDataOf(doc)["cells"]).toEqual([
      { weekday: 6, hour: 8 },
      { weekday: 6, hour: 9 },
      { weekday: 6, hour: 10 },
    ]);
    expect(linkNamed(doc, "Clear the cells")?.getAttribute("href")).toBe("/cases/graph?case=c-harbour&timeline=week#graph-timeline");
    const weekends = await follow(chosen, "Weekends, all day");
    doc = docOf(weekends.html);
    expect(words(doc.querySelector("#graph-timeline-cells-chosen"))).toBe("Chosen: Saturdays and Sundays, all day. Clear the cells");
    expect((pageDataOf(doc)["cells"] as unknown[]).length).toBe(48);

    const noDay = await submit(page, { button: "Show these cells on the graph" }, { "hour-from": "8", "hour-to": "10" });
    expect(noDay.status).toBe(400);
    doc = docOf(noDay.html);
    expect(words(doc.querySelector(".govuk-error-summary a"))).toBe("Choose at least one day.");
    expect(doc.querySelector(".govuk-error-summary a")?.getAttribute("href")).toBe("#graph-timeline-day");
    expect(pageDataOf(doc)["cells"]).toBeUndefined();
    await checkPage(noDay);
  });

  it("B8D6: Compare with another case offers the person's other cases, draws the second case on the same strip and says it; a case not theirs is refused unread", async () => {
    const page = await openMatched(`${GRAPH}&timeline=time`, REC);
    const doc0 = docOf(page.html);
    const choices = Array.from(doc0.querySelectorAll("#graph-timeline-compare input[type='radio']")).map((r) => r.getAttribute("value"));
    expect(choices).toEqual(["c-moor", "c-quay"]);
    const compared = await submit(page, { button: "Compare" }, { compare: "c-quay" });
    expect(compared.status).toBe(200);
    const quayRead = histogramsSent(page).find((b) => (b["filter"] as Record<string, unknown>)["investigation_scope"] === "c-quay");
    expect(quayRead).toMatchObject({ bucketing: "fixed_interval", interval_seconds: 86400 });
    const doc = docOf(compared.html);
    expect(words(doc.querySelector("#graph-timeline-compared"))).toBe("Compared with Quay inquiry: 105 dated events, 20 March to 15 May 2026. Stop comparing");
    expect(doc.querySelectorAll("#graph-timeline-time rect.graph-timeline__bar--compare").length).toBeGreaterThan(0);
    // One axis for both cases: Harbour's first day to Quay's last.
    expect(words(doc.querySelector("#graph-timeline-time svg[role='img'] title"))).toBe("Dated events by the day, 1 March to 15 May 2026");
    await checkPage(compared);

    const stranger = await openMatched(`${GRAPH}&compare=c-elsewhere`, REC);
    expect(stranger.status).toBe(400);
    expect(histogramsSent(stranger).some((b) => (b["filter"] as Record<string, unknown>)["investigation_scope"] === "c-elsewhere")).toBe(false);
    expect(words(docOf(stranger.html).querySelector(".govuk-error-summary a"))).toBe("Choose one of your other cases to compare with.");
  });

  it("B8D7: the span and the cells chosen are handed to the module, which lights the graph's matching items", async () => {
    const page = await openMatched(`${GRAPH}&from=2026-03-08&to=2026-03-21&day=sat&day=sun&hour-from=20&hour-to=21`, REC);
    const data = pageDataOf(docOf(page.html));
    expect(data["window"]).toMatchObject({ from: "2026-03-08", to: "2026-03-21" });
    expect(data["cells"]).toEqual([
      { weekday: 5, hour: 20 },
      { weekday: 5, hour: 21 },
      { weekday: 6, hour: 20 },
      { weekday: 6, hour: 21 },
    ]);
    expect(words(docOf(page.html).querySelector("#graph-timeline summary"))).toBe("Timeline · 256 dated events, 1 March to 30 April 2026");
  });

  it("B8D8: a case with no dated events says so in the fold, with where its datasets' events are, and offers no strip, grid or play", async () => {
    const empty = { bucketing: "fixed_interval", buckets: [], total: 0 };
    const rec = replacing(REC, (a) => (harbourHistograms(a) ? { ...a, body: a.when?.["bucketing"] === "weekday_hour" ? { bucketing: "weekday_hour", buckets: [], total: 0 } : empty } : a));
    rec.answers.push({ request: "GET /v1/investigations/c-harbour/events/holders", status: 200, body: { has_events: false, held_by: [{ investigation_id: "c-quay", name: "Quay inquiry" }] } });
    const page = await openMatched(GRAPH, rec);
    const doc = docOf(page.html);
    expect(words(doc.querySelector("#graph-timeline summary"))).toBe("Timeline · no dated events");
    expect(words(section(doc))).toContain("Quay inquiry");
    expect(section(doc)?.querySelector("svg")).toBeNull();
    expect(section(doc)?.querySelector("form")).toBeNull();
    await checkPage(page);
  });

  // The visual sweep's F02 (9 December 2026): playback said "This case has no dated events" beside a summary that counted them. Both now
  // read the one histogram answer: its total goes to the module, and only that count speaks of the case.
  it("B8D12: the module is given the case's count of dated events the summary says: 256 here, 0 for none, nothing when not read", async () => {
    const read = docOf((await openMatched(GRAPH, REC)).html);
    expect(words(read.querySelector("#graph-timeline summary"))).toBe("Timeline · 256 dated events, 1 March to 30 April 2026");
    expect(pageDataOf(read)["datedEvents"]).toBe(256);
    await closeMatched();
    const none = replacing(REC, (a) => (harbourHistograms(a) ? { ...a, body: a.when?.["bucketing"] === "weekday_hour" ? { bucketing: "weekday_hour", buckets: [], total: 0 } : { bucketing: "fixed_interval", buckets: [], total: 0 } } : a));
    none.answers.push({ request: "GET /v1/investigations/c-harbour/events/holders", status: 200, body: { has_events: false, held_by: [] } });
    expect(pageDataOf(docOf((await openMatched(GRAPH, none)).html))["datedEvents"]).toBe(0);
    await closeMatched();
    const refused = replacing(REC, (a) => (harbourHistograms(a) ? { ...a, status: 403, body: { detail: { error: "right_required", right: "investigate" } } } : a));
    expect(pageDataOf(docOf((await openMatched(GRAPH, refused)).html))).not.toHaveProperty("datedEvents");
  });

  it("B8D13: nothing to play is said of the case only when its own count is none; else of the graph, empty or undated", () => {
    expect(nothingToPlay(0, 4, false)).toBe("This case has no dated events, so there is nothing to play.");
    expect(nothingToPlay(0, 0, false)).toBe("This case has no dated events, so there is nothing to play.");
    expect(nothingToPlay(1074, 0, false)).toBe("Nothing is on the graph yet, so there is nothing to play.");
    expect(nothingToPlay(1074, 4, false)).toBe("Nothing on the graph has a dated event, so there is nothing to play.");
    expect(nothingToPlay(1074, 4, true)).toBe("Nothing on the graph has a dated event in these dates, so there is nothing to play.");
    // Not read (a right not held, a failed read): the case is not spoken of.
    expect(nothingToPlay(undefined, 4, false)).toBe("Nothing on the graph has a dated event, so there is nothing to play.");
  });

  it("B8D9: play, with its speed, is in the Over time view beside the strip, shown by the module only", async () => {
    const page = await openMatched(`${GRAPH}&timeline=time`, REC);
    const doc = docOf(page.html);
    const play = doc.querySelector("#live-graph-playback");
    expect(play?.closest("#graph-timeline-time")).not.toBeNull();
    expect(play?.hasAttribute("hidden")).toBe(true);
  });

  it("B8D10: a person without the right to investigate is told which right the timeline needs; the rest of the page is drawn", async () => {
    const refusal = { detail: { error: "right_required", right: "investigate" } };
    const rec = replacing(REC, (a) => (harbourHistograms(a) ? { ...a, status: 403, body: refusal } : a));
    const page = await openMatched(GRAPH, rec);
    expect(page.status).toBe(200);
    const doc = docOf(page.html);
    expect(words(section(doc))).toContain(`You need the right “${rightName("investigate")}”`);
    expect(words(doc.querySelector("#graph-timeline summary"))).toBe("Timeline · needs a right you do not hold");
    expect(doc.querySelector("#graph-draw-hint")).not.toBeNull();
    await checkPage(page);
  });

  it("B8D11: a case whose events are all on one day is drawn by the hour, as 0.7.0 drew it, and says so", async () => {
    const one = { bucketing: "fixed_interval", buckets: [{ start: "2026-03-08T00:00:00Z", end: "2026-03-09T00:00:00Z", weekday: null, hour: null, label: null, count: 9 }], total: 9 };
    const hours = {
      bucketing: "fixed_interval",
      buckets: [8, 9, 13].map((h) => ({ start: `2026-03-08T${String(h).padStart(2, "0")}:00:00Z`, end: `2026-03-08T${String(h + 1).padStart(2, "0")}:00:00Z`, weekday: null, hour: null, label: null, count: 3 })),
      total: 9,
    };
    const rec = replacing(REC, (a) => (harbourHistograms(a) && a.when?.["bucketing"] === "fixed_interval" ? { ...a, body: one } : a));
    rec.answers.unshift({ request: "POST /v1/analytics/histogram", when: { bucketing: "fixed_interval", interval_seconds: 3600, filter: { investigation_scope: "c-harbour" } }, status: 200, body: hours });
    const page = await openMatched(`${GRAPH}&timeline=time`, rec);
    const doc = docOf(page.html);
    expect(words(doc.querySelector("#graph-timeline-time"))).toContain("By the hour: every dated event is on one day.");
    expect(doc.querySelectorAll("#graph-timeline-time rect.graph-timeline__bar").length).toBe(3);
  });
});
