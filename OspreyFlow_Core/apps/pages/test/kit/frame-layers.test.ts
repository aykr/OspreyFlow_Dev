/**
 * One frame for every page (0.7.5 group 4, FRAME; the owner's frame ruling of 5 December 2026, 08:20, points a, b and g;
 * `design/FRAME_SKETCH_v3_2026-12-05.html`, sections 1, 2 and 6; shown on every screen of
 * `OspreyFlow_prototype_2026-12-05.html`). The checks are `frameChecks.ts`'s, named there C1 to C6 as the sketch's section 6 lists them,
 * and L for each layer's own look (section 2). They run in `make design-check` (the owner's diff in `~/v075-reports/`).
 *
 * Each page of the route table is the page the service renders, over the kit's recorded Conduit, with the frame's settings as the
 * preview's (a Beta phase, its banner words, the organisation and the service's name, an OFFICIAL floor), measured at 1280 and 1440.
 * Which test fails if it is broken (rule 12):
 *  - a layer missing, twice, or out of order; a link in the Generic header; the service navigation not starting with the service's name
 *    or not ending with Your account and Sign out                                                         -> FX1 (C1), on every page
 *  - "Where you are" as a notification banner, or any link-blue band, a side stripe included               -> FX1 (C2)
 *  - two primary buttons in a working area, or a primary Search in the context bar                        -> FX1 (C3)
 *  - reading text not 19px, or any text at a size outside 16px and GOV.UK's heading sizes (14, 15, 13)    -> FX1 (C4)
 *  - a link not link blue, or the Atkinson or GDS Transport face asked for                                -> FX1 (C5)
 *  - the strip saying PUBLIC on a page showing an OFFICIAL item                                           -> FX1 (C6); the live graph's
 *    strip, raised as the module draws, is `test/govuk/live-graph-marking.spec.ts`'s
 *  - a layer drawn in the wrong colours (black service navigation, blue footer rule, a black strip)       -> FX1 (L)
 *  - a page of a place with its place not current, or "Where you are" not naming it (review M1)          -> FX1 (L)
 *  - a case's page whose "Where you are" does not end with its name (S2 (ii): the frame reads the person's case list) -> FX1 (L)
 *  - a case the person cannot open named, or the list read with anything but the person's own, once           -> S2
 *  - Ask AI outside a case, or missing inside one                                                         -> FX1 (L)
 *  - a context bar box with no label one can see (review S1), or a layer off the sketch's height (S7)     -> FX1 (L)
 *  - each check shown red on a real page with one thing changed, in the shape the defect takes (rule 15)  -> FX0
 *  - a page of the route table left out of the run                                                        -> FX2
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { builtStylesheet } from "./contrast.js";
import { frameProblems } from "./frameChecks.js";
import { closeAll, openPage, recording } from "./page.js";

afterEach(closeAll);

/** The preview's frame settings (its `deployment.env`'s words, synthetic). */
export const PREVIEW_FRAME = { phase: "beta" as const, serviceName: "OspreyFlow preview", organisation: "Preview organisation", bannerText: "Preview: synthetic data only.", marking: "OFFICIAL" };

const AN = "Analyse networks";
const RA = "Rules and alerts";
/** Every page family the kit holds a recording for: `[name, path, recording, a case's page, its place]`. The place is the service
 * navigation's current item and the first word of "Where you are", or null for a page in no place. Load data's pages are Studio servers
 * of their own (`studioServer.ts`), measured with the Load data step; Help is `helpServer.ts`'s. */
export const ROUTES: readonly (readonly [string, string, string, boolean, string | null, string?])[] = [
  ["Home", "/", "home", false, null],
  ["Home, with Load data", "/", "home-load-data", false, null],
  ["Your cases", "/cases", "batch8-cases-list", false, AN],
  ["About this case", "/cases?case=c-quay", "case-page", true, AN, "Quay lights"],
  ["The graph", "/cases/graph?case=c-harbour", "graph", true, AN, "Harbour inquiry"],
  // The map, Sites, the whiteboards, the timeline and Ask read neither the case nor the case list: the frame reads the person's own case
  // list for them, so "Where you are" ends with the case's name on every case page (the owner's answer of 12:21, S2 (ii)).
  ["The map", "/cases/map?case=c-quay&graph=now", "batch8-case-map", true, AN, "Quay lights"],
  ["Search this case", "/cases/search?case=c-quay&q=harbour", "search-results", true, AN, "Quay lights"],
  ["Sites", "/cases/sites?case=c-harbour", "sites-list", true, AN, "Harbour inquiry"],
  // The review's other case pages (S2): Ask, the whiteboards, the timeline, risk and saved views.
  ["Ask", "/cases/ask?case=c-harbour", "ask-editor", true, AN, "Harbour watch"],
  ["Whiteboards", "/cases/boards?case=c-quay", "batch8-boards", true, AN, "Quay lights"],
  ["The timeline", "/cases/timeline?case=c-quay", "timeline-days", true, AN, "Quay lights"],
  ["Alerts, every case", "/alert-queue", "b4-queue-one-alert", false, RA],
  ["Alerts, a case", "/alert-queue?case=case-b4", "b4-queue-one-alert", true, RA, "Harbour inquiry"],
  // The alert's reader holds their role's real rights (the recording corrected to the Conduit: review should-fix 1), the gate among them:
  // they can open the alert, so Rules and alerts is drawn and current (point 3).
  ["An alert", "/alerts?alert=alert-b9-s1", "b9-alert", true, RA, "Perimeter inquiry"],
  ["Alert rules", "/rules?case=case-b9", "b9-rules", true, RA, "Perimeter inquiry"],
  ["Hotlists", "/watches?case=case-b9", "b9-hotlists", true, RA, "Perimeter inquiry"],
  // R223 (P2): Reports, Rules and alerts and Connection strength carry the case in the address, so they draw Where you are with the case's
  // name and Ask AI as the case's own pages do (an alert's own page takes its case from the render's `frameCase`; a reader without investigate has no Ask AI, R121, as on Figures).
  // Reports belongs to a case, under Analyse networks (owner, 5 December 2026, 14:55): Figures is Analyse networks'.
  ["Figures", "/reports?case=case-wing", "reports-figures", false, AN, "Wing review"],
  ["Admin", "/admin", "admin-index", false, "Admin"],
  ["Admin, a person", "/admin?section=people&person=p-alex", "admin-people", false, "Admin"],
  ["Your account", "/account", "account", false, null],
];

let css = "";
beforeAll(async () => {
  css = await builtStylesheet();
}, 120_000);

const html = async (path: string, rec: string): Promise<string> => {
  const page = await openPage(path, { recording: rec, app: { frame: PREVIEW_FRAME } });
  expect(page.status, path).toBe(200);
  return page.html;
};

describe("N1: a page's own thing is never named as its case (frame recheck N1; the S2 defect)", () => {
  // The map's `view.name` was its saved view's ("Quay sketch", in the recording), not the case's, and "Where you are" took it for the
  // case's name until `whereFor` trusted only a view that is the case (red with that check taken out: `~/osprey-d246/g4frame/red_n1.sh`).
  // Since C-0154, Q3 the map is the case's own, read from the case: its "Where you are" names the case, and the saved view the recording
  // still holds appears nowhere in it.
  it("N1: the map's \"Where you are\" names the case, never a saved view", async () => {
    const page = await html("/cases/map?case=c-quay&graph=now", "batch8-case-map");
    const where = /<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(page)?.[1] ?? "";
    expect(where, "the context bar draws Where you are").toMatch(/Where you are/);
    expect(where.replace(/<[^>]+>/g, "")).toContain("Quay lights");
    expect(where.replace(/<[^>]+>/g, "")).not.toContain("Quay sketch");
  }, 60_000);
});

describe("S2: the case's name, from the person's own case list (the owner's answer of 12:21, S2 (ii); rule 3)", () => {
  const where = (page: string): string => (/<p class="app-context-bar__where">([\s\S]*?)<\/p>/.exec(page)?.[1] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  /** The whiteboards' world, its case list answered with `rows` instead (the Conduit's own list: only the cases the person holds a level on). */
  const boardsWith = (rows: unknown[]) => {
    const rec = recording("batch8-boards");
    return { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/investigations" ? { ...a, body: rows } : a)) };
  };

  it("S2a: a case page whose page reads no case reads the person's own case list once and names the case from it", async () => {
    const page = await openPage("/cases/boards?case=c-quay", { recording: "batch8-boards", app: { frame: PREVIEW_FRAME } });
    expect(page.status).toBe(200);
    expect(where(page.html)).toBe("Where you are: Analyse networks › Quay lights");
    expect(page.calls.filter((c) => c === "GET /v1/investigations")).toHaveLength(1);
  }, 60_000);

  it("S2b: a case not in the person's list (one they cannot open) is never named: the crumb is the place alone", async () => {
    const other = { id: "c-ferry", name: "Ferry routes", level: "viewer", created_at: "2026-10-02T09:05:00Z", created_by: "acct-reader", domains: [], tab_hidden: false, datasets: [], dataset_ids: [] };
    const page = await openPage("/cases/boards?case=c-quay", { recording: boardsWith([other]), app: { frame: PREVIEW_FRAME } });
    expect(page.status).toBe(200);
    expect(where(page.html)).toBe("Where you are: Analyse networks");
    expect(page.html).not.toContain("Ferry routes");
  }, 60_000);

  it("S2c: the list refused (a 403) names nothing and leaves the frame drawn", async () => {
    const rec = recording("batch8-boards");
    const refused = { ...rec, answers: rec.answers.map((a) => (a.request === "GET /v1/investigations" ? { request: a.request, status: 403, body: { error: "forbidden" } } : a)) };
    const page = await openPage("/cases/boards?case=c-quay", { recording: refused, app: { frame: PREVIEW_FRAME } });
    expect(page.status).toBe(200);
    expect(where(page.html)).toBe("Where you are: Analyse networks");
    expect(page.html).toContain('class="govuk-service-navigation__item govuk-service-navigation__item--active"');
  }, 60_000);
});

describe("FX0: each check is red on a real page with one thing changed (rule 15)", () => {
  it("C1: a section link planted in the Generic header is found", async () => {
    const real = await html("/", "home");
    const planted = real.replace(/(class="govuk-generic-header__homepage-link"[\s\S]*?<\/a>)/, '$1<a href="/cases">Analyse networks</a>');
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("C1"))).toEqual([expect.stringMatching(/the Generic header holds "Preview organisation", "Analyse networks"/)]);
  }, 60_000);

  it("C2: \"Where you are\" drawn as the old notification banner is found, as a banner and as a blue band", async () => {
    const real = await html("/cases?case=c-quay", "case-page");
    const banner = '<div class="govuk-notification-banner" role="region" aria-labelledby="b"><div class="govuk-notification-banner__header"><h2 class="govuk-notification-banner__title" id="b">Where you are</h2></div><div class="govuk-notification-banner__content"><p class="govuk-notification-banner__heading">You are in Analyse networks</p></div></div>';
    const planted = real.replace('<main class="govuk-main-wrapper"', `${banner}<main class="govuk-main-wrapper"`);
    expect(planted).not.toBe(real);
    const said = (await frameProblems(planted, css, { inCase: true })).filter((p) => p.startsWith("C2"));
    expect(said).toContain("C2: a govuk-notification-banner is drawn");
    expect(said.some((p) => /link-blue ground/.test(p))).toBe(true);
  }, 60_000);

  it("C3: the service navigation's Search drawn as a primary button is found", async () => {
    const real = await html("/cases?case=c-quay", "case-page");
    const planted = real.replace("govuk-button govuk-button--secondary app-nav-search__button", "govuk-button app-nav-search__button");
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css, { inCase: true })).filter((p) => p.startsWith("C3"))).toEqual(["C3: the service navigation's Search is not secondary"]);
  }, 60_000);

  // FE1 (R96): Search in the service navigation row, none in the context bar; the strip and that row pinned.
  it("FE1: a Search left out of the service navigation, or one drawn in the context bar, is found", async () => {
    const real = await html("/cases?case=c-quay", "case-page");
    const form = /<form class="app-nav-search[^"]*"[\s\S]*?<\/form>/.exec(real)?.[0];
    expect(form).toBeDefined();
    const gone = real.replace(form as string, "");
    expect((await frameProblems(gone, css, { inCase: true })).filter((p) => p.startsWith("C3"))).toEqual(["C3: the service navigation has no Search"]);
    const inBar = gone.replace('<p class="app-context-bar__where">', `${form as string}<p class="app-context-bar__where">`);
    const said = await frameProblems(inBar, css, { inCase: true });
    expect(said).toContain("L: the context bar has a search box: Search is the service navigation's (R96)");
  }, 60_000);

  it("FE1: a marking strip or a service navigation that scrolls away is found", async () => {
    // A page taller than the window, so the scroll is read too.
    const real = (await html("/cases?case=c-quay", "case-page")).replace("</main>", '<div style="height:3000px"></div></main>');
    expect((await frameProblems(real, css, { inCase: true })).filter((p) => p.startsWith("P"))).toEqual([]);
    const loose = real.replace("</body>", "<style>.app-marking-pin,.classification-strip,.app-frame-header{position:static}</style></body>");
    const said = (await frameProblems(loose, css, { inCase: true })).filter((p) => p.startsWith("P"));
    expect(said.some((p) => /^P: the marking strip is static at top \S+, not pinned at the top$/.test(p)), said.join("\n")).toBe(true);
    expect(said).toContain("P: the service navigation is not pinned");
    expect(said.some((p) => /scrolled, the marking strip is at -\d+px/.test(p))).toBe(true);
  }, 60_000);

  it("C3: two primary buttons in one working area (a second green button beside New case, the review's plant) are found", async () => {
    const real = await html("/cases", "batch8-cases-list");
    // The list's own working area is `main`; a second primary beside the page's own, drawn as GOV.UK draws one.
    const planted = real.replace("</main>", '<p><a href="/cases?new=1" role="button" draggable="false" class="govuk-button" data-module="govuk-button">Start a case</a> <a href="/cases?new=1" role="button" draggable="false" class="govuk-button" data-module="govuk-button">Start another</a></p></main>');
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("C3")).some((p) => /main#main has [2-9] primary buttons/.test(p))).toBe(true);
  }, 60_000);

  it("C2: a link-blue side stripe on a card (ruling 4: side stripes are the cards' top rule now) is found", async () => {
    const real = await html("/", "home");
    const planted = real.replace("</body>", "<style>.app-tile{border-left:5px solid #1d70b8}</style></body>");
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("C2")).some((p) => /5px link-blue rule/.test(p))).toBe(true);
  }, 60_000);

  it("C4: the design files' type tokens at the workspace's sizes (11px to 14px), the defect's own shape, are found", async () => {
    // Alert rules draws its table's caption and headings from the design files' tokens.
    const real = await html("/rules?case=case-b9", "b9-rules");
    const planted = real.replace("</body>", '<style>[data-brand="govuk"]{--fs-11:11px;--fs-12:12px;--fs-13:13px;--fs-14:14px}</style></body>');
    const said = (await frameProblems(planted, css)).filter((p) => p.startsWith("C4"));
    expect(said.some((p) => /text at 1[1-4]px/.test(p)), said.join("\n")).toBe(true);
  }, 60_000);

  it("C4b: a 16px paragraph is reading text named outside R132's side panel (app-side-type), and not inside it", async () => {
    const real = await html("/", "home");
    const outside = real.replace("</main>", '<p style="font-size:16px">Planted reading text, outside a side panel.</p></main>');
    const inside = real.replace("</main>", '<div class="app-side-type"><p>Planted side panel text.</p></div></main>');
    const c4 = async (page: string): Promise<string[]> => (await frameProblems(page, css)).filter((p) => p.startsWith("C4"));
    expect((await c4(outside)).some((p) => p.includes("Planted reading text"))).toBe(true);
    expect((await c4(inside)).some((p) => p.includes("Planted side panel text"))).toBe(false);
  }, 60_000);

  it("C5: GOV.UK Frontend's own link colour (#1a65a6), and the brand face, are found", async () => {
    const real = await html("/", "home");
    const links = await frameProblems(real.replace("</body>", "<style>:root{--govuk-link-colour:#1a65a6}</style></body>"), css);
    expect(links.filter((p) => p.startsWith("C5")).some((p) => /is rgb\(26, 101, 166\), not link blue/.test(p))).toBe(true);
    const face = await frameProblems(real.replace("</body>", "<style>main p{font-family:'Atkinson Hyperlegible Next',arial}</style></body>"), css);
    expect(face.filter((p) => p.startsWith("C5")).some((p) => /Atkinson Hyperlegible Next was asked for|is set in/.test(p))).toBe(true);
  }, 60_000);

  it("C6: the strip saying PUBLIC on a page showing an OFFICIAL item is found", async () => {
    const real = await html("/admin?section=people&person=p-alex", "admin-people");
    const planted = real.replace(/(class="classification-strip"[^>]*>)OFFICIAL</, "$1PUBLIC<").replace("</main>", "<p><strong class=\"govuk-tag\">OFFICIAL</strong></p></main>");
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("C6"))).toEqual([expect.stringMatching(/the strip says "PUBLIC" on a page showing OFFICIAL/)]);
  }, 60_000);

  it("L: a page of a place with nothing current in the service navigation (M1's shape) is found", async () => {
    const real = await html("/alert-queue?case=case-b4", "b4-queue-one-alert");
    // As the frame draws a page `placeOfPath` puts in no place: the item drawn as an ordinary link, nothing current.
    const planted = real.replace(" govuk-service-navigation__item--active", "").replace(' aria-current="page"', "");
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css, { place: "Rules and alerts" })).filter((p) => p.startsWith("L"))).toContain('L: the service navigation marks no place current, not "Rules and alerts"');
  }, 60_000);

  it("L: the Search box with its label hidden, and a footer of GOV.UK's own height, are found (review S1, S7)", async () => {
    const real = await html("/cases?case=c-quay", "case-page");
    const hidden = real.replace(/<label class="[^"]*" for="case-bar-q">/, '<label class="govuk-visually-hidden" for="case-bar-q">');
    expect(hidden).not.toBe(real);
    expect((await frameProblems(hidden, css, { inCase: true })).filter((p) => p.startsWith("L"))).toContain("L: the service navigation's box case-bar-q has no label one can see");
    const tall = real.replace("</body>", "<style>.app-footer{padding-top:25px;padding-bottom:25px}</style></body>");
    expect((await frameProblems(tall, css, { inCase: true })).filter((p) => p.startsWith("L")).some((p) => /the footer is \d+px tall, not the sketch's 51px/.test(p))).toBe(true);
  }, 60_000);

  it("L: the service navigation drawn inverse (the earlier black row), and Ask AI outside a case, are found", async () => {
    const real = await html("/", "home");
    const planted = real.replace("govuk-service-navigation app-service-navigation", "govuk-service-navigation govuk-service-navigation--inverse");
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("L")).some((p) => /service navigation's ground/.test(p))).toBe(true);
    const caseHtml = await html("/cases?case=c-quay", "case-page");
    expect((await frameProblems(caseHtml, css, { inCase: false })).filter((p) => p.startsWith("L"))).toContain("L: Ask AI is in the context bar outside a case");
  }, 60_000);
});

describe("FX1: every page of the route table holds the frame", () => {
  it.each(ROUTES.flatMap(([name, path, rec, inCase, place, caseName]) => [1280, 1440].map((width) => [name, width, path, rec, inCase, place, caseName] as const)))(
    "%s at %ipx: the seven layers in order and colours, its place current, no blue band, one primary per area, 19px and 16px text, link-blue links, the marking",
    async (_name, width, path, rec, inCase, place, caseName) => {
      expect(await frameProblems(await html(path, rec), css, { width, inCase, place, ...(caseName === undefined ? {} : { caseName }) })).toEqual([]);
    },
    60_000,
  );
});

describe("FX2: the route table", () => {
  it("names each page family the kit records once, and every place (Analyse networks, Rules and alerts, Admin) at least once", () => {
    const keys = ROUTES.map(([, path, rec]) => `${path} ${rec}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const prefix of ["/cases", "/alert-queue", "/rules", "/admin", "/account", "/"]) expect(ROUTES.some(([, path]) => path.startsWith(prefix)), prefix).toBe(true);
  });
});
