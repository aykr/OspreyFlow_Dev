/**
 * F13 of the visual sweep of 9 December 2026 (the owner's R205; frame sketch §2: "One green (primary) button per working area"): the
 * graph's own working area (the graph, its toolbar, the match strictness section and the timeline under it) draws one primary button,
 * *Draw your graph*; *Change match strictness* and the timeline's *Show* buttons are secondary. The side column (its panels: Analyse's
 * Find, the Inspector's own actions) and Ask beside the graph are working areas of their own, each with its own one, and are not counted.
 * Read from the page the server draws, with dated events (the timeline's fold) and for an Editor (the strictness form).
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import { openPage } from "../kit/page.js";

/** The primary buttons the page draws in its main landmark, outside the side column and Ask. */
function primaries(html: string): string[] {
  const d = new JSDOM(html).window.document;
  return Array.from(d.querySelectorAll<HTMLElement>("main .govuk-button"))
    .filter((b) => !b.classList.contains("govuk-button--secondary") && !b.classList.contains("govuk-button--warning"))
    .filter((b) => !b.closest("[data-panel-frame='side'], .graph-ask, #ask"))
    .map((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim());
}

describe("one primary button in the graph's working area (F13)", () => {
  it("OP2: with dated events and for an Editor, only Draw your graph is primary", async () => {
    const page = await openPage("/cases/graph?case=c-harbour", { recording: "graph-timeline" });
    expect(page.status).toBe(200);
    expect(primaries(page.html)).toEqual(["Draw your graph"]);
  });
});
