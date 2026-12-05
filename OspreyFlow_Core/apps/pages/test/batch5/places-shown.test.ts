/**
 * Admin › Places and views (0.7.5 batch 5, slice A13; REQ-075, "Proposed, owner to rule": built on this batch's best reading).
 *
 * "An administrator can choose which places and views a deployment shows, such as the Map, without changing anyone's role. The choice
 * is recorded in the audit log." The reading built here: an Admin section, for a holder of Administer system, that reads and saves the
 * deployment's choice through a Conduit route this batch proposes and does not build (`GET` and `PUT /v1/admin/places-shown`, listed for
 * the security batch with its access-control test): the page is ready for it, and until it exists the section says so in words. The
 * Conduit records each change in its audit, as every Admin write is; which places a person is then offered is the frame's and Home's,
 * a later change. Admin itself can never be hidden: it is how the choice is undone.
 *
 * Which test fails if it is broken (rule 12):
 *  - a place or view not drawn, its state not ticked as the Conduit holds it, or Admin offered to be hidden -> PS1
 *  - the page breaking an every-page rule, a raw checkbox, or Save not its form's one green button           -> PS1
 *  - the section drawn as a form, or as an error, before the route exists                                     -> PS2
 *  - Save sending anything but exactly the hidden ids, or the banner not said once                            -> PS3
 *  - a person without the right told "Page not found"                                                          -> PS4
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { openCapturing } from "./support/capturing.js";
import { buttonProblems, checkboxProblems, mainActions } from "./support/controls.js";
import { bannerWords, choicesOf } from "./support/read.js";
import { rightRefusalProblems } from "./support/refusal.js";

afterEach(closeAll);

const SECTION = "/admin?section=places";
const FRAME = [
  { request: "GET /v1/me/rights", status: 200, body: { rights: ["administer_system"] } },
  { request: "GET /v1/handling-scheme", status: 404, body: { detail: "Not Found" } },
];
/** The proposed answer: every place and view the choice covers, each shown or not; the Conduit names no person who changed it. */
const HELD = { places: [{ id: "glass", shown: true }, { id: "ingest", shown: true }, { id: "rules", shown: false }, { id: "reports", shown: true }], views: [{ id: "map", shown: false }, { id: "timeline", shown: true }, { id: "matrix", shown: true }, { id: "documents", shown: true }] };
const held: Recording = { answers: [{ request: "GET /v1/admin/places-shown", status: 200, body: HELD }, ...FRAME] };

describe("Admin › Places and views (REQ-075)", () => {
  it("PS1: each place and view as a GOV.UK checkbox, ticked as the Conduit holds it, Admin never offered; Save its form's green button", async () => {
    const page = await openPage(SECTION, { recording: held });
    expect(page.status).toBe(200);
    expect(choicesOf(page.html, "shown").map((c) => [c.label, c.checked])).toEqual([
      ["Analyse networks", true], ["Load data", true], ["Rules and alerts", false], ["Reports", true],
      ["The map", false], ["The timeline", true], ["The matrix", true], ["Documents", true],
    ]);
    expect(page.text).toContain("Admin is always shown: it is where this choice is made and undone.");
    expect(page.text).toContain("No one's role or rights change: a place or view not shown is hidden from everyone.");
    expect(mainActions(page.html)).toEqual(["Save places and views"]);
    expect(buttonProblems(page.html)).toEqual([]);
    expect(checkboxProblems(page.html)).toEqual([]);
    await checkPage(page);
  });

  it("PS2: before the Conduit's route exists, the section says the choice is not available yet, with no form", async () => {
    const page = await openPage(SECTION, { recording: { answers: [{ request: "GET /v1/admin/places-shown", status: 404, body: { detail: "Not Found" } }, ...FRAME] } });
    expect(page.status).toBe(200);
    expect(page.text).toContain("Choosing the places and views this deployment shows is not available yet.");
    // Within the main landmark: the frame's own sign-out is a form of its own, outside it.
    expect(page.html.slice(page.html.indexOf("<main"))).not.toMatch(/<form[^>]*method="post"/);
    await checkPage(page);
  });

  it("PS3: Save sends exactly the hidden ids, then says what is shown once", async () => {
    const rec: Recording = { answers: [...held.answers, { request: "PUT /v1/admin/places-shown", status: 200, body: { ...HELD, views: HELD.views.map((v) => (v.id === "map" ? { ...v, shown: true } : v)) } }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      const after = await submit(opened.page, { button: "Save places and views" }, { shown: ["glass", "ingest", "reports", "map", "timeline", "matrix", "documents"] });
      const puts = opened.sent.filter((s) => s.request === "PUT /v1/admin/places-shown");
      expect(puts.map((p) => JSON.parse(p.body) as unknown)).toEqual([{ hidden: ["rules"] }]);
      expect(after.status).toBe(200);
      expect(bannerWords(after.html)).toEqual(["Saved. Hidden from everyone: Rules and alerts."]);
      const again = await submit(after, { button: "Save places and views" }, { shown: ["glass", "ingest", "reports", "map", "timeline", "matrix", "documents"] });
      expect(bannerWords(again.html)).toHaveLength(1);
    } finally {
      await opened.close();
    }
  });

  it("PS5: a place or view the page does not name keeps what the Conduit holds for it on save: hidden stays hidden", async () => {
    const withUnknown = { ...HELD, views: [...HELD.views, { id: "graphs-console", shown: false }, { id: "wall-board", shown: true }] };
    const rec: Recording = { answers: [{ request: "GET /v1/admin/places-shown", status: 200, body: withUnknown }, ...FRAME, { request: "PUT /v1/admin/places-shown", status: 200, body: withUnknown }] };
    const opened = await openCapturing(SECTION, rec);
    try {
      expect(opened.page.text).toContain("2 more places or views this page does not name are kept as they are.");
      await submit(opened.page, { button: "Save places and views" }, { shown: ["glass", "ingest", "reports", "timeline", "matrix", "documents"] });
      const puts = opened.sent.filter((s) => s.request === "PUT /v1/admin/places-shown");
      expect(puts.map((p) => JSON.parse(p.body) as unknown)).toEqual([{ hidden: ["rules", "map", "graphs-console"] }]);
    } finally {
      await opened.close();
    }
  });

  it("PS4: a person without Administer system is told the right, never 'Page not found'", async () => {
    const page = await openPage(SECTION, { recording: { answers: [{ request: "GET /v1/admin/places-shown", status: 403, body: { detail: { error: "right_required", right: "administer_system" } } }, ...FRAME] } });
    expect(rightRefusalProblems(page, "administer_system")).toEqual([]);
  });
});
