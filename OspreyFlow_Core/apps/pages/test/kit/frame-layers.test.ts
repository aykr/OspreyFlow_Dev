/**
 * One frame for every page (0.7.5 group 4, FRAME; the owner's frame ruling of 5 December 2026, 08:20, points a, b and g;
 * `OspreyFlow_Build/design/FRAME_SKETCH_v3_2026-12-05.html`, sections 1, 2 and 6; shown on every screen of
 * `OspreyFlow_prototype_2026-12-05.html`). The checks are `frameChecks.ts`'s, named there C1 to C6 as the sketch's section 6 lists them,
 * and L for each layer's own look (section 2). They run in `make design-check` (the owner's diff in `~/v075-reports/`).
 *
 * Each page of the route table is the page the service renders, over the kit's recorded Conduit, with the frame's settings as the
 * preview's (a Beta phase, its banner words, the organisation and the service's name, an OFFICIAL floor), measured at 1280 and 1440.
 * Which test fails if it is broken (rule 12):
 *  - a layer missing, twice, or out of order; a link in the Generic header; the service navigation not starting with the service's name
 *    or not ending with Your account and Sign out                                                         -> FX1 (C1), on every page
 *  - "Where you are" as a notification banner, or any link-blue band                                      -> FX1 (C2)
 *  - two primary buttons in a working area, or a primary Search in the context bar                        -> FX1 (C3)
 *  - reading text not 19px, or any text at a size outside 16px and GOV.UK's heading sizes (14, 15, 13)    -> FX1 (C4)
 *  - a link not link blue, or the Atkinson or GDS Transport face asked for                                -> FX1 (C5)
 *  - the strip saying PUBLIC on a page showing an OFFICIAL item                                           -> FX1 (C6); the live graph's
 *    strip, raised as the module draws, is `keyboard/live-graph-marking.spec.ts`'s
 *  - a layer drawn in the wrong colours (black service navigation, blue footer rule, a black strip)       -> FX1 (L)
 *  - Ask AI outside a case, or missing inside one                                                         -> FX1 (L)
 *  - each check shown red on a real page with one thing changed, in the shape the defect takes (rule 15)  -> FX0
 *  - a page of the route table left out of the run                                                        -> FX2
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { builtStylesheet } from "./contrast.js";
import { frameProblems } from "./frameChecks.js";
import { closeAll, openPage } from "./page.js";

afterEach(closeAll);

/** The preview's frame settings (its `deployment.env`'s words, synthetic). */
export const PREVIEW_FRAME = { phase: "beta" as const, serviceName: "OspreyFlow preview", organisation: "Preview organisation", bannerText: "Preview: synthetic data only.", marking: "OFFICIAL" };

/** Every page family the kit holds a recording for: `[name, path, recording, a case's page]`. Load data's pages are Studio servers
 * of their own (`studioServer.ts`), measured with the Load data step; Help is `helpServer.ts`'s. */
export const ROUTES: readonly (readonly [string, string, string, boolean])[] = [
  ["Home", "/", "home", false],
  ["Home, with Load data", "/", "home-load-data", false],
  ["Your cases", "/cases", "batch8-cases-list", false],
  ["About this case", "/cases?case=c-quay", "case-page", true],
  ["The graph", "/cases/graph?case=c-harbour", "graph", true],
  ["The map", "/cases/map?case=c-quay&view=v-quay", "batch8-case-map", true],
  ["Search this case", "/cases/search?case=c-quay&q=harbour", "search-results", true],
  ["Sites", "/cases/sites?case=c-harbour", "sites-list", true],
  ["Alerts, every case", "/alert-queue", "b4-queue-one-alert", false],
  ["Alerts, a case", "/alert-queue?case=case-b4", "b4-queue-one-alert", false],
  ["An alert", "/alerts?alert=alert-b9-s1", "b9-alert", false],
  ["Alert rules", "/rules?case=case-b9", "b9-rules", false],
  ["Hotlists", "/watches?case=case-b9", "b9-hotlists", false],
  ["Figures", "/reports?case=case-wing", "reports-figures", false],
  ["Admin", "/admin", "admin-index", false],
  ["Admin, a person", "/admin?section=people&person=p-alex", "admin-people", false],
  ["Your account", "/account", "account", false],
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

  it("C3: the context bar's Search drawn as a primary button is found", async () => {
    const real = await html("/cases?case=c-quay", "case-page");
    const planted = real.replace("govuk-button govuk-button--secondary app-context-bar__search", "govuk-button app-context-bar__search");
    expect(planted).not.toBe(real);
    expect((await frameProblems(planted, css, { inCase: true })).filter((p) => p.startsWith("C3"))).toEqual(["C3: the context bar has a primary button: \"Search\"", "C3: the context bar's Search is not secondary"]);
  }, 60_000);

  it("C4: the design files' type tokens at the workspace's sizes (11px to 14px), the defect's own shape, are found", async () => {
    // Alert rules draws its table's caption and headings from the design files' tokens.
    const real = await html("/rules?case=case-b9", "b9-rules");
    const planted = real.replace("</body>", '<style>[data-brand="govuk"]{--fs-11:11px;--fs-12:12px;--fs-13:13px;--fs-14:14px}</style></body>');
    const said = (await frameProblems(planted, css)).filter((p) => p.startsWith("C4"));
    expect(said.some((p) => /text at 1[1-4]px/.test(p)), said.join("\n")).toBe(true);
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

  it("L: the service navigation drawn inverse (the earlier black row), and Ask AI outside a case, are found", async () => {
    const real = await html("/", "home");
    const planted = real.replace("govuk-service-navigation app-service-navigation", "govuk-service-navigation govuk-service-navigation--inverse");
    expect((await frameProblems(planted, css)).filter((p) => p.startsWith("L")).some((p) => /service navigation's ground/.test(p))).toBe(true);
    const caseHtml = await html("/cases?case=c-quay", "case-page");
    expect((await frameProblems(caseHtml, css, { inCase: false })).filter((p) => p.startsWith("L"))).toContain("L: Ask AI is in the context bar outside a case");
  }, 60_000);
});

describe("FX1: every page of the route table holds the frame", () => {
  it.each(ROUTES.flatMap(([name, path, rec, inCase]) => [1280, 1440].map((width) => [name, width, path, rec, inCase] as const)))(
    "%s at %ipx: the seven layers in order and colours, no blue band, one primary per area, 19px and 16px text, link-blue links, the marking",
    async (_name, width, path, rec, inCase) => {
      expect(await frameProblems(await html(path, rec), css, { width, inCase })).toEqual([]);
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
