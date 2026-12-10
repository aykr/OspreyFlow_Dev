/**
 * The Dashboards page (0.7.5 batch 4; the owner's ruling of 1 December 2026, "build it"; FUNCTIONS row `reports-dashboards`; ADR-111
 * Amendments 3 and 4). Opened through the kit against recordings of the two routes (`test/recorded/reports-dashboards-*.json`); every
 * state is checked by `checkPage`, and every link is followed as a browser with scripts off follows it.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a dashboard the route did not list offered, or one it listed left out                                   -> RD1, RD2
 *  - the Reports places not drawn from a case, or drawn without one                                           -> RD1, RD2
 *  - an empty list with no next step (REQ-040)                                                                -> RD3
 *  - a refusal for the right said as "Page not found", or another refusal said as one for a right (REQ-044)  -> RD4, RD5
 *  - a session the Conduit ended said as anything but the sign-in's words                                      -> RD6
 *  - a failure, or an answer that is not the list, drawn as a list                                             -> RD7
 *  - an address the page takes that is not a plain name sent to the Conduit                                    -> RD8
 *  - a link that needs a script                                                                                 -> RD9
 */
import { afterEach, describe, expect, it } from "vitest";

import { checkPage } from "../kit/pageRules.js";
import { closeAll, openPage, recording } from "../kit/page.js";
import type { OpenedPage, Recording } from "../kit/page.js";
import { follow } from "../kit/scriptsOff.js";
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";

afterEach(closeAll);

const LIST = "GET /v1/reports/dashboards";
const RIGHTS = "GET /v1/me/rights";

/** A recording with one answer put in place of its own. */
function withAnswer(name: string, request: string, status: number, body?: unknown): Recording {
  const base = recording(name);
  return { ...base, answers: [{ request, status, body }, ...base.answers.filter((a) => a.request !== request)] };
}

/** The page's own escapes undone: `&`, `'` and `"` as the template wrote them. */
const unescape = (text: string): string => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

function links(page: OpenedPage): { text: string; href: string }[] {
  return Array.from(page.html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)).map((m) => ({ href: unescape(m[1] ?? ""), text: unescape(m[2] ?? "").trim() }));
}

const servedPaths = (page: OpenedPage): ReadonlySet<string> => page.app.locals["pagePaths"] as ReadonlySet<string>;

describe("the Dashboards page lists the dashboards the person may open (scripts off)", () => {
  it("RD1: from a case, each dashboard the route listed is a link, in its order, under the Reports places with Dashboards current", async () => {
    const page = await openPage("/reports/dashboards?case=c-harbour", { recording: "reports-dashboards-two" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.text).toContain("Dashboards you may open.");
    const all = links(page);
    expect(all.filter((l) => l.href.startsWith("/reports/dashboards?"))).toEqual([
      { text: "Harbour weekly figures", href: "/reports/dashboards?case=c-harbour&dashboard=harbour-weekly" },
      { text: "Compliance board", href: "/reports/dashboards?case=c-harbour&dashboard=compliance-board" },
    ]);
    // Batch 9: the Reports places are Rules and alerts' tree (`b9-tree.test.ts`).
    expect(page.html).toMatch(/<nav class="app-sub-tabs" aria-label="Reports">[\s\S]*<strong aria-current="page">Dashboards<\/strong>[\s\S]*<\/nav>/);
    expect(all).toContainEqual({ text: "Figures", href: "/reports?case=c-harbour" });
    // The list, then the person's rights for the places; then the frame's two reads. No pass is asked for a list.
    expect(page.calls).toEqual([LIST, RIGHTS, ...CASE_FRAME_READS]);
  });

  it("RD2: without a case it still lists them, with no Reports places (each place needs a case) and no case in any address", async () => {
    const page = await openPage("/reports/dashboards", { recording: "reports-dashboards-two" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.html).not.toContain('aria-label="Reports"');
    expect(page.html).not.toContain('aria-label="Rules and alerts"');
    expect(links(page).filter((l) => l.href.startsWith("/reports/dashboards?"))).toEqual([
      { text: "Harbour weekly figures", href: "/reports/dashboards?dashboard=harbour-weekly" },
      { text: "Compliance board", href: "/reports/dashboards?dashboard=compliance-board" },
    ]);
    expect(page.calls).toEqual([LIST, ...FRAME_READS]);
  });

  it("RD3: with none to open it says why one would appear and links to the figures (REQ-040), the case's or a case to choose", async () => {
    const fromCase = await openPage("/reports/dashboards?case=c-harbour", { recording: "reports-dashboards-none" });
    expect(fromCase.status).toBe(200);
    await checkPage(fromCase);
    expect(fromCase.text).toContain("There is no dashboard you may open yet.");
    expect(links(fromCase)).toContainEqual({ text: "See this case's figures instead", href: "/reports?case=c-harbour" });
    const alone = await openPage("/reports/dashboards", { recording: "reports-dashboards-none" });
    await checkPage(alone);
    expect(links(alone)).toContainEqual({ text: "Choose a case to see its figures", href: "/cases" });
  });

  it("RD4: a 403 for want of the right names the right and says to ask an administrator, never 'Page not found' (REQ-044)", async () => {
    const rec = withAnswer("reports-dashboards-two", LIST, 403, { detail: { error: "right_required", right: "read_reports" } });
    const page = await openPage("/reports/dashboards?case=c-harbour", { recording: rec });
    expect(page.status).toBe(403);
    await checkPage(page);
    expect(page.text).toContain("You need the right “Read reports” to open dashboards.");
    expect(page.text).toContain("Ask an administrator to give you the right, then try again.");
    expect(page.text).not.toContain("Page not found");
    expect(links(page)).toContainEqual({ text: "See what each right lets you do", href: "/help" });
    // A refusal makes neither of the frame's reads (FR27, SB4).
    expect(page.calls).toEqual([LIST]);
  });

  it("RD5: any other refusal of the list is the page of a path nothing serves, saying nothing the Conduit said", async () => {
    for (const [status, body] of [[403, { detail: "Forbidden" }], [404, { detail: "Not Found" }], [403, { detail: { error: "right_required", right: "Read reports" } }]] as const) {
      const page = await openPage("/reports/dashboards", { recording: withAnswer("reports-dashboards-two", LIST, status, body) });
      expect(page.status, JSON.stringify(body)).toBe(404);
      await checkPage(page);
      expect(page.text).toContain("Page not found");
      expect(page.text).not.toMatch(/Read reports|read_reports|Forbidden|administrator/);
    }
  });

  it("RD6: a 401 is the sign-in's words", async () => {
    const page = await openPage("/reports/dashboards", { recording: withAnswer("reports-dashboards-two", LIST, 401, { detail: "Not authenticated" }) });
    expect(page.status).toBe(401);
    await checkPage(page);
    expect(page.text).toContain("Sign in again");
  });

  it("RD7: a failure (the 502 the route gives when the dashboards' service refuses it) or a body that is not the list is 'could not be read'", async () => {
    const answers: [number, unknown][] = [
      [502, { error: "superset_refused", detail: "the dashboards' service refused the service user" }],
      [200, [{ slug: "a/../b", title: "Bad" }]],
      [200, [{ slug: "twice", title: "One" }, { slug: "twice", title: "Two" }]],
      [200, { dashboards: [] }],
    ];
    for (const [status, body] of answers) {
      const page = await openPage("/reports/dashboards", { recording: withAnswer("reports-dashboards-two", LIST, status, body) });
      expect(page.status, JSON.stringify(body)).toBe(502);
      await checkPage(page);
      expect(page.text).toContain("The dashboards could not be read just now.");
      expect(page.text).not.toContain("superset");
      expect(page.html).not.toContain("Bad");
    }
  });

  it("RD8: a case or a dashboard that is not a plain name is a path nothing serves, and nothing is asked", async () => {
    for (const path of ["/reports/dashboards?case=x%2F..%2Fv1", "/reports/dashboards?dashboard=a%2Fguest-token", "/reports/dashboards?case=a&case=b"]) {
      const page = await openPage(path, { recording: "reports-dashboards-two" });
      expect(page.status, path).toBe(404);
      expect(page.calls, path).toEqual([]);
    }
  });

  it("RD9: every link works with scripts off: a dashboard, a Reports place, and the figures from the empty list", async () => {
    const page = await openPage("/reports/dashboards?case=c-harbour", { recording: "reports-dashboards-two" });
    const figures = await follow(page, "Figures");
    expect(figures.url).toBe("/reports?case=c-harbour");
    expect(servedPaths(page).has("/reports")).toBe(true);
    const home = await follow(page, "Back to Home");
    expect(home.url).toBe("/");
    const none = await openPage("/reports/dashboards?case=c-harbour", { recording: "reports-dashboards-none" });
    const instead = await follow(none, "See this case's figures instead");
    expect(instead.url).toBe("/reports?case=c-harbour");
    const alone = await openPage("/reports/dashboards", { recording: "reports-dashboards-none" });
    const cases = await follow(alone, "Choose a case to see its figures");
    expect(cases.url).toBe("/cases");
    expect(servedPaths(alone).has("/cases")).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------ one dashboard chosen
//
//  - the pass in the page, or the dashboard's own id                                                          -> RD10
//  - the frame refused by the page's own policy, or any other directive loosened with it                     -> RD11
//  - a pass refused by the route drawn as a dashboard, or said as anything but the route's own refusal        -> RD12
//  - an address the route named that is not one origin written into the policy                                -> RD13
//  - a dashboard the list did not offer asked for                                                             -> RD14
//  - a link of the chosen page that needs a script                                                            -> RD15

const PASS = "POST /v1/reports/dashboards/harbour-weekly/guest-token";
const CHOSEN = "/reports/dashboards?case=c-harbour&dashboard=harbour-weekly";
const ORIGIN = "https://dashboards.example.test";

/** The policy's directives by name, from the served header; each response's own nonce written as one word, so two compare. */
function policyOf(page: OpenedPage): Map<string, string> {
  const header = String(page.res.headers["content-security-policy"] ?? "").replace(/'nonce-[^']*'/g, "'nonce'");
  return new Map(header.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.split(/\s+/)[0] ?? "", d] as const));
}

describe("one dashboard chosen: drawn by the page's script, said in words with scripts off", () => {
  it("RD10: the chosen dashboard is named, current in the list, and says with scripts off that a script draws it, linking to the figures; no pass is in the page", async () => {
    const page = await openPage(CHOSEN, { recording: "reports-dashboards-two" });
    expect(page.status).toBe(200);
    await checkPage(page);
    expect(page.html).toMatch(/<h1[^>]*>Harbour weekly figures<\/h1>/);
    expect(page.html).toContain('<strong aria-current="page">Harbour weekly figures</strong>');
    expect(links(page)).toContainEqual({ text: "Compliance board", href: "/reports/dashboards?case=c-harbour&dashboard=compliance-board" });
    expect(page.text).toContain("This dashboard is drawn by a script, and your browser is not running scripts on this page.");
    expect(links(page)).toContainEqual({ text: "See this case's figures, drawn without a script", href: "/reports?case=c-harbour" });
    // The route was asked once, for the frame's address; its pass and the dashboard's own id never reach the page.
    expect(page.calls).toEqual([LIST, RIGHTS, "POST /v1/reports/dashboards/harbour-weekly/guest-token", ...CASE_FRAME_READS]);
    const pass = (recording("reports-dashboards-two").answers.find((a) => a.request === PASS)?.body as { token: string }).token;
    expect(pass.split(".")).toHaveLength(3);
    expect(page.html).not.toContain(pass);
    expect(page.html).not.toContain(pass.split(".")[1] as string);
    expect(page.html).not.toContain("0b6c1f2e-5d3a-4c8e-9f10-2a3b4c5d6e7f");
    const data = JSON.parse(/<script type="application\/json" id="page-data"[^>]*>([^<]*)<\/script>/.exec(page.html)?.[1] ?? "{}") as Record<string, unknown>;
    expect(data).toEqual({ page: "reports-dashboards", dashboard: "harbour-weekly", title: "Harbour weekly figures", origin: ORIGIN });
    expect(page.html).toMatch(/<div class="embedded-dashboard" id="dashboard-mount"><\/div>/);
  });

  it("RD11: the chosen page's policy frames the route's one address and changes nothing else; every other page's frames nothing", async () => {
    const list = await openPage("/reports/dashboards?case=c-harbour", { recording: "reports-dashboards-two" });
    const chosen = await openPage(CHOSEN, { recording: "reports-dashboards-two" });
    expect(policyOf(list).get("frame-src")).toBe("frame-src 'none'");
    expect(policyOf(chosen).get("frame-src")).toBe(`frame-src ${ORIGIN}`);
    const rest = (p: Map<string, string>): [string, string][] => [...p.entries()].filter(([name]) => name !== "frame-src");
    expect(rest(policyOf(chosen))).toEqual(rest(policyOf(list)));
    expect(policyOf(chosen).get("frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(chosen.res.headers["x-frame-options"]).toBe(list.res.headers["x-frame-options"]);
    expect(chosen.res.headers["referrer-policy"]).toBe("same-origin");
  });

  it("RD12: a pass the route refuses is its own refusal: 404 not found, 403 the right named, 401 the sign-in, 502 'could not be drawn'; none frames anything", async () => {
    const cases: [number, unknown, number, string][] = [
      [404, { detail: "no such dashboard" }, 404, "Page not found"],
      [403, { detail: { error: "right_required", right: "read_reports" } }, 403, "You need the right “Read reports” to open dashboards."],
      [401, { detail: "Not authenticated" }, 401, "Sign in again"],
      [502, { error: "superset_refused", detail: "the dashboards' service refused the request" }, 502, "The dashboard could not be drawn just now."],
    ];
    for (const [status, body, drawn, words] of cases) {
      const page = await openPage(CHOSEN, { recording: withAnswer("reports-dashboards-two", PASS, status, body) });
      expect(page.status, String(status)).toBe(drawn);
      await checkPage(page);
      expect(page.text, String(status)).toContain(words);
      expect(page.text).not.toContain("superset");
      expect(policyOf(page).get("frame-src"), String(status)).toBe("frame-src 'none'");
      expect(page.html, String(status)).not.toContain('"dashboard":');
      expect(page.html, String(status)).not.toContain("modules/reports-dashboards");
    }
    const failed = await openPage(CHOSEN, { recording: withAnswer("reports-dashboards-two", PASS, 502, { error: "superset_refused", detail: "x" }) });
    expect(links(failed)).toContainEqual({ text: "See this case's figures, drawn without a script", href: "/reports?case=c-harbour" });
  });

  it("RD13: an address the route names is written into the policy only when it is one http or https origin and nothing more", async () => {
    const bad = [
      `${ORIGIN}/embedded`,
      `${ORIGIN}?x=1`,
      `${ORIGIN} 'unsafe-inline'`,
      `${ORIGIN}; script-src *`,
      "*",
      "javascript:alert(1)",
      "https://user:pw@dashboards.example.test",
      "",
      42,
    ];
    for (const origin of bad) {
      const rec = withAnswer("reports-dashboards-two", PASS, 200, { token: "synthetic-pass", uuid: "u-1", superset_origin: origin });
      const page = await openPage(CHOSEN, { recording: rec });
      expect(page.status, String(origin)).toBe(502);
      expect(policyOf(page).get("frame-src"), String(origin)).toBe("frame-src 'none'");
      expect(page.res.headers["content-security-policy"], String(origin)).not.toContain("unsafe-inline");
    }
    const withSlash = await openPage(CHOSEN, { recording: withAnswer("reports-dashboards-two", PASS, 200, { token: "p", uuid: "u", superset_origin: `${ORIGIN}/` }) });
    expect(policyOf(withSlash).get("frame-src")).toBe(`frame-src ${ORIGIN}`);
    const noPass = await openPage(CHOSEN, { recording: withAnswer("reports-dashboards-two", PASS, 200, { uuid: "u", superset_origin: ORIGIN }) });
    expect(noPass.status).toBe(502);
  });

  it("RD14: a dashboard the list did not offer is the not-found page, and no pass is asked for it", async () => {
    const page = await openPage("/reports/dashboards?case=c-harbour&dashboard=not-offered", { recording: "reports-dashboards-two" });
    expect(page.status).toBe(404);
    expect(page.calls).toEqual([LIST]);
  });

  it("RD15: the chosen page's links work with scripts off: another dashboard, the figures, and back to the list's places", async () => {
    const page = await openPage(CHOSEN, { recording: "reports-dashboards-two" });
    const other = await follow(page, "Compliance board");
    expect(other.url).toBe("/reports/dashboards?case=c-harbour&dashboard=compliance-board");
    const figures = await follow(page, "See this case's figures, drawn without a script");
    expect(figures.url).toBe("/reports?case=c-harbour");
    const list = await follow(page, "See all your dashboards");
    expect(list.url).toBe("/reports/dashboards?case=c-harbour");
    expect(list.status).toBe(200);
    const alone = await openPage("/reports/dashboards?dashboard=harbour-weekly", { recording: "reports-dashboards-two" });
    expect((await follow(alone, "See all your dashboards")).url).toBe("/reports/dashboards");
    expect((await follow(alone, "Choose a case to see its figures, drawn without a script")).url).toBe("/cases");
  });
});
