/**
 * Text contrast on the GOV.UK tree (0.7.5, ruling R18 of 2 December 2026: Home's "Home", "Signed in as" and "Recent cases" were
 * near-invisible). The cause was the stylesheet, not the page: `packages/design/tokens.css` gives `body` the Default tree's dark-theme
 * text colour (`--text-primary`, near-white), GOV.UK Frontend gives the page a white background, and a page's plain headings and
 * paragraphs, which name no GOV.UK class, inherited the near-white. The pack's stylesheet owns the GOV.UK tree's text colour.
 *
 * Which test fails if it is broken (rule 12):
 *  - the check passes a page whose text fails contrast (its own red, rule 15)          -> CT1
 *  - plain text on a GOV.UK page drawn in a colour that fails WCAG 2.2 AA               -> CT2 (Home), CT3 (the launcher)
 *  - a tile's summary (its panel, large figure, tick, label and guide) failing it        -> CT4
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import nunjucks from "nunjucks";

import { PACKS, contractFolder, packTemplateFolders } from "../../server/pack.js";
import { closeAll, openPage } from "./page.js";
import { builtStylesheet, contrastProblems, saidOf } from "./contrast.js";

afterEach(closeAll);

let css = "";
beforeAll(async () => {
  css = await builtStylesheet();
}, 120_000);

describe("text contrast, with the stylesheet the build writes", () => {
  it("CT1: the check reports text that inherits the Default tree's near-white on GOV.UK's white page, the defect's own shape", async () => {
    // The shape the real page had: a plain heading inside the GOV.UK body and main, with no colour of its own.
    const html = `<!doctype html><html lang="en-GB" class="govuk-template"><head><title>t</title></head>
<body class="govuk-template__body"><main class="govuk-main-wrapper" id="main"><h1>Heading</h1><p style="color:#767676;background:#fff">Grey</p></main></body></html>`;
    const tokensOnly = `body { background: #101314; color: #e8eced; } .govuk-template__body { background-color: #ffffff; }`;
    const problems = await contrastProblems(html, tokensOnly);
    expect(problems.map((p) => p.text)).toEqual(["Heading"]);
    expect(problems[0]?.ratio).toBeLessThan(1.5);
  }, 60_000);

  it("CT2: Home's text meets WCAG 2.2 AA contrast: its heading, the identity line, the cards and Recent cases", async () => {
    const page = await openPage("/", { recording: "home" });
    expect(saidOf(await contrastProblems(page.html, css))).toEqual([]);
  }, 60_000);

  it("CT3: the launcher's text meets WCAG 2.2 AA contrast", async () => {
    const page = await openPage("/places", { recording: "home" });
    expect(page.status).toBe(200);
    expect(saidOf(await contrastProblems(page.html, css))).toEqual([]);
  }, 60_000);

  it.each(PACKS)("CT4: the %s pack's tiles, with every part of a summary, meet WCAG 2.2 AA contrast", async (pack) => {
    const { params } = JSON.parse(readFileSync(join(contractFolder(), "tiles.json"), "utf8")) as { params: unknown };
    const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(packTemplateFolders(pack)), { autoescape: true });
    const body = env.renderString(`{% from "ui/tiles.njk" import tiles %}{{ tiles(p) }}`, { p: params });
    const html = `<!doctype html><html lang="en-GB" class="govuk-template"><head><title>Tiles</title></head><body class="govuk-template__body"><div class="govuk-width-container"><main class="govuk-main-wrapper" id="main">${body}</main></div></body></html>`;
    expect(html).toContain("app-tile__figure");
    expect(saidOf(await contrastProblems(html, css))).toEqual([]);
  }, 60_000);
});
