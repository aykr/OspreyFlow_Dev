/**
 * A site plan marked above the reader's clearance, at the page (0.7.5 batch 6, slice S3; the owner's workbook of 1 December: "One
 * clearance test missing"; ADR-010 Amendment 2, slice SE9j: every plan has a marking, and `SiteStore.get_authorized` folds "marked
 * above the reader's clearance" into the same `SiteNotFoundError` as "no such site"). GG5e1's tests prove another unit's and another
 * case's plan are the page of a path nothing serves; none proved it for a plan above the reader's clearance, at the plan's page, its
 * changes, or the list. Run with the kit against recorded answers (`test/recorded/sites-above-clearance.json`, `sites-list*.json`).
 *
 * The page filters nothing (rule 3): the Conduit refuses, the page draws what it was sent. These cases prove the page adds no way to
 * tell a plan above the reader's clearance from none. The list's own clearance test is the A11 route's, at the Conduit, with one store
 * container (R16): the security batch's, named in the batch report.
 *
 * Which test fails if it is broken (rule 12; each comparison is shown red against a planted fault, rule 15):
 *  - the plan's page for a plan above the reader's clearance not byte for byte the page for none (but for the nonce and the token)  -> SC1
 *  - a change (a point, the grid) to such a plan answered differently from one to none, or sent on                                  -> SC2
 *  - a reader shown a plan their own answer did not hold, or not shown one it did                                                    -> SC3
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";

afterEach(closeAll);

const plain = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce=""').replace(/name="csrf-token" content="[^"]*"/g, 'name="csrf-token" content=""').replace(/value="[A-Za-z0-9_-]{20,}"/g, 'value=""');
const rows = (html: string): string[] => [...html.matchAll(/<a href="\/cases\/sites\?case=c-harbour&amp;site=[^"]+"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1] as string);

describe("a site plan above the reader's clearance, at the page (slice S3)", () => {
  it("SC1: its page is the page for a plan that does not exist, naming nothing of it", async () => {
    const above = await openPage("/cases/sites?case=c-harbour&site=site-annex", { recording: "sites-above-clearance" });
    const none = await openPage("/cases/sites?case=c-harbour&site=site-none", { recording: "sites-above-clearance" });
    expect(above.status).toBe(404);
    expect(none.status).toBe(404);
    await checkPage(above);
    expect(plain(above.html)).toBe(plain(none.html));
    expect(above.html).not.toMatch(/site-annex|Annex store|SECRET/);
    // Planted (rule 15): a page that named the plan, or said why, is told apart.
    expect(plain(above.html.replace("</main>", "<p>Annex store</p></main>"))).not.toBe(plain(none.html));
  }, 30_000);

  it("SC2: points or the grid sent for it are answered as for none, and nothing is sent on", async () => {
    const page = await openPage("/cases/sites?case=c-harbour&site=site-none", { recording: "sites-above-clearance" });
    const token = /name="csrf-token" content="([^"]+)"/.exec(page.html)?.[1] ?? "";
    const { request } = await import("../support/http.js");
    const answers: Record<string, string> = {};
    for (const site of ["site-annex", "site-none"]) {
      for (const body of [`action=grid&rows=4&cols=4`, `action=pin&p1x=10&p1y=10&p1where=51.4%2C-1.1&p2x=20&p2y=10&p2where=51.4%2C-1.09&p3x=20&p3y=20&p3where=51.39%2C-1.09`, `action=save&p1x=10&p1y=10&p1where=51.4%2C-1.1&p2x=20&p2y=10&p2where=51.4%2C-1.09&p3x=20&p3y=20&p3where=51.39%2C-1.09`]) {
        page.conduit.calls.splice(0);
        const res = await request(page.app).post("/cases/sites").set("Cookie", page.cookie).type("form").send(`_csrf=${encodeURIComponent(token)}&case=c-harbour&site=${site}&${body}`);
        expect(res.status, `${site} ${body}`).toBe(404);
        // Only the plan's own read was made: no change was sent for a plan the reader may not read.
        expect(page.conduit.calls.filter((c) => !c.startsWith("GET /v1/me/rights") && c !== "GET /v1/handling-scheme"), `${site} ${body}`).toEqual([`GET /v1/investigations/c-harbour/sites/${site}`]);
        answers[`${site} ${body}`] = plain(res.text);
      }
    }
    expect(answers["site-annex action=grid&rows=4&cols=4"]).toBe(answers["site-none action=grid&rows=4&cols=4"]);
    for (const body of ["action=pin&p1x=10&p1y=10&p1where=51.4%2C-1.1&p2x=20&p2y=10&p2where=51.4%2C-1.09&p3x=20&p3y=20&p3where=51.39%2C-1.09", "action=save&p1x=10&p1y=10&p1where=51.4%2C-1.1&p2x=20&p2y=10&p2where=51.4%2C-1.09&p3x=20&p3y=20&p3where=51.39%2C-1.09"]) expect(answers[`site-annex ${body}`]).toBe(answers[`site-none ${body}`]);
  }, 30_000);

  it("SC3: each reader is shown exactly the plans their own answer holds: the SECRET plan for the SECRET reader alone", async () => {
    const official = await openPage("/cases/sites?case=c-harbour", { recording: "sites-list" });
    const secret = await openPage("/cases/sites?case=c-harbour", { recording: "sites-list-secret" });
    expect(rows(official.html)).toEqual(["North depot yard", "Quay sheds"]);
    expect(rows(secret.html)).toEqual(["North depot yard", "Quay sheds", "Annex store"]);
    expect(official.html).not.toMatch(/Annex store|site-annex/);
    // Planted (rule 15): the comparison sees a row the answer did not hold.
    expect(rows(official.html.replace("</tbody>", '<tr><td><a href="/cases/sites?case=c-harbour&amp;site=site-annex">Annex store</a></td></tr></tbody>'))).toContain("Annex store");
  }, 30_000);
});
