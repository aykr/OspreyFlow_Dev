/**
 * The Ownership place against the UX rows of 0.7.5 (batch 3, slice O1): every state through `checkPage` and the review's rules
 * (REQ-072), a refusal for want of the right to trace ownership said in words (REQ-044), a find that matches nothing saying what to do
 * next (REQ-040), each problem in the summary and at its own field (REQ-008), every action with scripts off, and the template on the
 * pack's components in `views/`. The answers are the scenario's own world (`test/govuk/ownershipWorld.json`), recorded.
 *
 * Which test fails if this is broken:
 *  - a state that breaks an every-page rule or a review rule                                    -> OX1
 *  - no trace_ownership, or a route's 403 right_required, drawn as "Page not found"; a case not there drawn otherwise -> OX2
 *  - a find that matches nothing with no next step                                              -> OX3
 *  - a problem in the summary that is not said at its field                                     -> OX4
 *  - the find, a match or the threshold that needs a script                                     -> OX5
 *  - the template still in tree-govuk/                                                          -> OX6
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OWNERSHIP_WORDS } from "../../server/views/ownershipWords.js";
import { RIGHT_NEEDED_WORDS } from "../../server/views/rightNeededWords.js";
import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { checkForms } from "../support/formRules.js";

afterEach(closeAll);
// Each state is drawn, then checked for accessibility: a case of several states takes some seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const CASE = "c-harbour";
const PLACE = `/cases/ownership?case=${CASE}`;
const entity = (node: string, type: string, threshold?: number): string => `${PLACE}&node=${node}&type=${type}${threshold === undefined ? "" : `&threshold=${threshold}`}`;
const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dom = (html: string): Document => new JSDOM(html).window.document;

describe("the Ownership place and the UX rows (batch 3, slice O1)", () => {
  it("OX1: every state keeps the every-page rows and the review's rules", async () => {
    const states: [string, string][] = [
      [PLACE, "ownership-analyst"],
      [`${PLACE}&q=Aegean`, "ownership-analyst"],
      [`${PLACE}&q=Nothing%20Like%20It`, "ownership-no-match"],
      [`${PLACE}&q=A`, "ownership-analyst"],
      [entity("n-halcyon", "Organisation"), "ownership-analyst"],
      [entity("n-halcyon", "Organisation", 0), "ownership-analyst"],
      [entity("n-account", "Account"), "ownership-analyst"],
      [entity("n-petrov", "Person"), "ownership-analyst"],
      [PLACE, "ownership-no-right"],
      [entity("n-halcyon", "Organisation"), "ownership-no-right"],
    ];
    for (const [path, recording] of states) {
      const page = await openPage(path, { recording });
      await checkPage(page);
      checkForms(page);
    }
  });

  it("OX2: without trace_ownership, or refused it by a route, the right is named; a case not there stays not found", async () => {
    for (const path of [PLACE, `${PLACE}&q=Aegean`, entity("n-halcyon", "Organisation"), entity("n-account", "Account")]) {
      const page = await openPage(path, { recording: "ownership-no-right" });
      expect(page.status, path).toBe(403);
      expect(page.text, path).toContain(RIGHT_NEEDED_WORDS.happened("trace_ownership", OWNERSHIP_WORDS.rightDoing));
      expect(page.text, path).toContain(RIGHT_NEEDED_WORDS.todo);
      expect(page.text, path).not.toContain("Page not found");
    }
    for (const path of [PLACE, entity("n-halcyon", "Organisation")]) {
      const gone = await openPage(path, { recording: "ownership-gone" });
      expect(gone.status, path).toBe(404);
      expect(gone.text, path).toContain("Page not found");
    }
  });

  it("OX3: a find that matches nothing says so, with the case's search beside it", async () => {
    const page = await openPage(`${PLACE}&q=Nothing%20Like%20It`, { recording: "ownership-no-match" });
    const said = Array.from(dom(page.html).querySelectorAll("main p")).find((p) => (p.textContent ?? "").includes(OWNERSHIP_WORDS.noMatch));
    expect(said?.querySelector("a")?.textContent).toBe(OWNERSHIP_WORDS.noMatchNext);
    expect(said?.querySelector("a")?.getAttribute("href")).toBe(`/cases/search?case=${CASE}`);
  });

  it("OX4: a find too short and a threshold out of bounds are each in the summary, linked to the field, and said at it", async () => {
    for (const [path, field, said] of [
      [`${PLACE}&q=A`, "q", OWNERSHIP_WORDS.queryShort],
      [entity("n-halcyon", "Organisation", 0), "threshold", OWNERSHIP_WORDS.thresholdProblem],
    ] as const) {
      const page = await openPage(path, { recording: "ownership-analyst" });
      expect(page.status, path).toBe(422);
      const doc = dom(page.html);
      expect(doc.querySelector(".govuk-error-summary a")?.getAttribute("href"), path).toBe(`#${field}`);
      expect(doc.getElementById(`${field}-error`)?.textContent, path).toContain(said);
      expect(doc.getElementById(field)?.getAttribute("aria-describedby") ?? "", path).toContain(`${field}-error`);
    }
  });

  it("OX5: with scripts off, a find, a match and the threshold each work", async () => {
    const form = await openPage(PLACE, { recording: "ownership-analyst" });
    const found = await submit(form, { button: OWNERSHIP_WORDS.findButton }, { q: "Aegean" });
    expect(found.text).toContain("Aegean Fiduciary Trust");
    const trust = await follow(found, "Aegean Fiduciary Trust");
    expect(trust.status).toBe(200);
    const halcyon = await openPage(entity("n-halcyon", "Organisation"), { recording: "ownership-analyst" });
    const again = await submit(halcyon, { button: OWNERSHIP_WORDS.thresholdButton }, { threshold: "40" });
    expect(again.url).toContain("threshold=40");
    expect(again.status).toBe(200);
    await checkPage(again);
  });

  it("OX6: the template is in views/, on the pack's components", () => {
    expect(existsSync(join(PAGES_DIR, "views", "ownership.njk"))).toBe(true);
    expect(existsSync(join(PAGES_DIR, "tree-govuk", "ownership.njk"))).toBe(false);
  });
});
