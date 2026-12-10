/**
 * The frame's look, measured (0.7.5 group 4, FRAME; the design-gap table's rows 1, 2 and 4, `~/v075-reports/2026-12-05_0659_design-gaps.md`).
 * The seven layers, their colours and the six frame checks of `design/FRAME_SKETCH_v3_2026-12-05.html` are
 * `frame-layers.test.ts`'s; this file holds what lies under them.
 *
 * What was wrong (row 1's root cause): the GOV.UK tree was served the Default tree's view of `packages/design`, with every
 * `[data-brand="govuk"]` rule left out by `apps/pages/scripts/assets.mjs`, and `<html>` carried no `data-brand`. Every token resolved to the dark
 * working theme and the brand face (Atkinson Hyperlegible Next) under GOV.UK Frontend's light Arial components: mixed faces, dark
 * panels, and the Matrix view's GOV.UK dark text on a near-black ground. And the live graph page handed its panel layout to the render
 * under the key `frame`, over the page frame's own, so the header there had no service name.
 *
 * Each case runs the page the service renders, over the kit's recorded Conduit, in Chromium with the one stylesheet the build writes
 * (`contrast.ts`'s `builtStylesheet`), and reads what the browser computed. Which test fails if it is broken (rule 12):
 *  - `<html>` without `data-brand="govuk"`                                                   -> FL1
 *  - a second face for text (the brand face, or any other), copyable values in mono apart     -> FL2
 *  - the graph page's header without the service's name                                       -> FL5
 *  - the Matrix view's rows unreadable (contrast under WCAG 2.2 AA)                            -> FL6
 *  - the full-width variant for the working pages not the window's width less 30px gutters   -> FL7
 *  - the side column's text not the smaller size (R132: about 16px, headings 16 to 19px), or the page's body text not 19px
 *    beside it (R132 narrows R80's one text size to this one exception)                       -> FL3
 *  - the face and brand measures shown red on a planted page of the defect's own shape         -> FL0
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import nunjucks from "nunjucks";

import { frameView } from "../../server/frame.js";
import { packTemplateFolders } from "../../server/pack.js";
import { builtStylesheet, contrastProblems, saidOf } from "./contrast.js";
import { closeAll, openPage } from "./page.js";

afterEach(closeAll);

const PAGES = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GRAPH = "/cases/graph?case=c-harbour";
const SERVICE = "OspreyFlow preview";
const FRAME = { phase: "none" as const, serviceName: SERVICE };

let css = "";
beforeAll(async () => {
  css = await builtStylesheet();
}, 120_000);

/** The page with its stylesheet links replaced by `sheet` and its scripts left out: what the page is with scripts off. */
function styled(html: string, sheet: string): string {
  return html
    .replace(/<link rel="stylesheet"[^>]*>/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</head>", `<style>${sheet.replace(/<\/style/gi, "<\\/style")}</style></head>`);
}

interface Look {
  brand: string | null;
  /** Each face that draws text, by its first family, lower case, with an example of where. */
  faces: Record<string, string>;
  /** The computed size of each run of body text in `main`, by where it is: in the panel frame, or in the page. */
  panelSizes: number[];
  pageSizes: number[];
  /** R132: the side column's body text and controls, and its headings, each by its size and where. */
  side: { size: number; where: string }[];
  sideHeadings: { size: number; where: string }[];
  smallest: { size: number; where: string } | null;
  header: {
    height: number;
    background: string;
    rows: number;
    parts: { text: string; top: number; bottom: number; colour: string; background: string; tag: string }[];
    serviceName: string | null;
  } | null;
}

/** What Chromium computes for `html` under `sheet` at `width`. */
async function lookOf(html: string, sheet: string, width: number): Promise<Look> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.setContent(styled(html, sheet), { waitUntil: "load" });
    return await page.evaluate(() => {
      const ownText = (el: Element): string =>
        Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .replace(/\s+/g, " ")
          .trim();
      const seen = (el: Element): boolean => {
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        const box = el.getBoundingClientRect();
        return box.width > 1 && box.height > 1;
      };
      const where = (el: Element): string => {
        const parts: string[] = [];
        for (let at: Element | null = el; at !== null && at !== document.body; at = at.parentElement) {
          parts.unshift(at.id ? `${at.tagName.toLowerCase()}#${at.id}` : `${at.tagName.toLowerCase()}${at.classList[0] ? "." + at.classList[0] : ""}`);
          if (at.id) break;
        }
        return parts.join(" > ");
      };
      // A copyable value is in mono (DESIGN.md: "Mono means: this is a value you can copy"), as the sketches draw a coordinate.
      const VALUE = ".value, .identifier, td.numeric, code, kbd, samp, pre";
      const HEADING = "h1, h2, h3, h4, h5, h6, legend, caption, summary, [class*='govuk-heading'], [class*='govuk-caption'], [class*='__title'], [class*='__heading']";
      const BODY_TEXT = "p, li, td, dd, dt, label";
      // A mark, not text: the AI mark (R50 F) is a boxed "AI" beside its words, which the graph sketch v0.3 draws at 11px beside 16px.
      const MARK = ".app-ai-mark";
      const faces: Record<string, string> = {};
      const panelSizes: number[] = [];
      const pageSizes: number[] = [];
      let smallest: { size: number; where: string } | null = null;
      const side: { size: number; where: string }[] = [];
      const sideHeadings: { size: number; where: string }[] = [];
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (ownText(el) === "" || !seen(el)) continue;
        const style = getComputedStyle(el);
        // R132: the side column's text, its headings apart, a mark left out (it is not text).
        if (el.closest(".panel-frames__side, .app-side-type") !== null && !el.matches(MARK) && !el.matches(VALUE)) {
          const at = { size: parseFloat(style.fontSize), where: where(el) };
          if (el.closest(HEADING) !== null) sideHeadings.push(at);
          else if (el.matches(BODY_TEXT + ", button, a, span, strong")) side.push(at);
        }
        if (!el.matches(VALUE) && el.closest(VALUE) === null) {
          const first = (style.fontFamily.split(",")[0] ?? "").replace(/["']/g, "").trim().toLowerCase();
          faces[first] ??= where(el);
        }
        if (el.closest("main") === null || el.closest(HEADING) !== null) continue;
        const size = parseFloat(style.fontSize);
        if (!el.matches(MARK) && (smallest === null || size < smallest.size)) smallest = { size, where: where(el) };
        if (!el.matches(BODY_TEXT)) continue;
        if (el.closest(".app-side-type") !== null) continue;
        (el.closest(".panel-frames") === null ? pageSizes : panelSizes).push(size);
      }
      const banner = document.querySelector("header.app-frame-header");
      let header: Look["header"] = null;
      if (banner !== null) {
        const parts = Array.from(banner.querySelectorAll(".govuk-service-navigation__service-name a, .govuk-service-navigation__service-name > span, .govuk-service-navigation__item > a, .app-account a, .app-account button"))
          .filter(seen)
          .map((el) => {
            const box = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return { text: (el.textContent ?? "").replace(/\s+/g, " ").trim(), top: Math.round(box.top), bottom: Math.round(box.bottom), colour: style.color, background: style.backgroundColor, tag: el.tagName.toLowerCase() };
          });
        // A row is a set of parts whose boxes overlap vertically.
        const rows: { top: number; bottom: number }[] = [];
        for (const part of [...parts].sort((a, b) => a.top - b.top)) {
          const row = rows.find((r) => part.top < r.bottom && part.bottom > r.top);
          if (row) row.bottom = Math.max(row.bottom, part.bottom);
          else rows.push({ top: part.top, bottom: part.bottom });
        }
        const name = banner.querySelector(".govuk-service-navigation__service-name");
        header = {
          height: Math.round(banner.getBoundingClientRect().height),
          background: getComputedStyle(banner.querySelector(".govuk-service-navigation") ?? banner).backgroundColor,
          rows: rows.length,
          parts,
          serviceName: name === null ? null : (name.textContent ?? "").replace(/\s+/g, " ").trim(),
        };
      }
      return { brand: document.documentElement.getAttribute("data-brand"), faces, panelSizes, pageSizes, side, sideHeadings, smallest, header };
    });
  } finally {
    await browser.close();
  }
}


describe("FL0: the face and brand measures are red on a planted page of the defect's own shape (rule 15)", () => {
  it("reads two faces and no data-brand on a planted page of the preview's shape", async () => {
    // The shape the preview had: the GOV.UK frame with no brand, a panel's text in the brand face beside a paragraph in Arial.
    const html = `<!doctype html><html lang="en-GB" class="govuk-template" data-tree="govuk"><head><title>t</title></head>
<body class="govuk-template__body"><main><p style="font:19px arial">Page text</p><div class="panel-frames"><p style="font:13px 'Atkinson Hyperlegible Next'">Panel text</p></div></main></body></html>`;
    const look = await lookOf(html, "", 1280);
    expect(look.brand).toBeNull();
    expect(Object.keys(look.faces)).toContain("atkinson hyperlegible next");
    expect(Object.keys(look.faces)).toContain("arial");
  }, 60_000);
});

/** R132 (the owner, 6 December 2026, 17:08): what is not at the side column's smaller size, and the page's body text not at 19px. */
function sideTypeProblems(look: Look): string[] {
  return [
    ...look.side.filter((t) => t.size !== 16).map((t) => `side text ${t.size}px: ${t.where}`),
    ...look.sideHeadings.filter((t) => t.size < 16 || t.size > 19).map((t) => `side heading ${t.size}px: ${t.where}`),
    ...look.pageSizes.filter((size) => size !== 19).map((size) => `page text ${size}px`),
  ];
}

describe("FL0 (R132): the side column's text size is red on a planted page of the defect's own shape (rule 15)", () => {
  it("finds a side column at the body's 19px, a side heading at 24px, and page text at 16px", async () => {
    // The shape the owner's print had: the side column's panels in GOV.UK Frontend's 19px body beside the page's own 19px.
    const html = `<!doctype html><html lang="en-GB" class="govuk-template" data-tree="govuk" data-brand="govuk"><head><title>t</title></head>
<body class="govuk-template__body"><main><p style="font:16px arial">Page text</p><div class="panel-frames"><div class="panel-frames__main"><p style="font:19px arial">Canvas text</p></div><div class="panel-frames__side"><h2 style="font:24px arial">Analyse</h2><p style="font:19px arial">Choose From and To.</p><button style="font:19px arial">Find</button></div></div></main></body></html>`;
    const problems = sideTypeProblems(await lookOf(html, "", 1280));
    expect(problems).toEqual(["side text 19px: main > div.panel-frames > div.panel-frames__side > p", "side text 19px: main > div.panel-frames > div.panel-frames__side > button", "side heading 24px: main > div.panel-frames > div.panel-frames__side > h2", "page text 16px"]);
  }, 60_000);
});

describe("the frame, with the stylesheet the build writes", () => {
  it.each([1280, 1440])("FL3 (R132): at %ipx the graph page's side column is at the smaller size, 16px, headings 16 to 19px; the page's body text 19px", async (width) => {
    const page = await openPage(GRAPH, { recording: "graph", app: { frame: FRAME } });
    const look = await lookOf(page.html, css, width);
    // P5: two panels, not four, so the column has fewer measured parts (four now, seven before): still more than its two headings and a button.
    expect(look.side.length).toBeGreaterThan(3);
    expect(sideTypeProblems(look)).toEqual([]);
  }, 60_000);

  it("FL3b (R132): a side panel outside the panel frame (the case map's, B4) takes the same size by the class app-side-type", async () => {
    const side = `<div class="app-side-type"><h2 class="govuk-heading-m">Layers</h2><h3 class="govuk-heading-s">Key</h3><p class="govuk-body">Each layer can be shown or hidden.</p><button class="govuk-button govuk-button--secondary">Draw a boundary</button></div>`;
    const html = `<!doctype html><html lang="en-GB" class="govuk-template" data-tree="govuk" data-brand="govuk"><head><title>t</title></head><body class="govuk-template__body"><main><p class="govuk-body">Page text</p>${side}</main></body></html>`;
    const look = await lookOf(html, css, 1280);
    expect(look.side.map((t) => t.size)).toEqual([16, 16]);
    expect(look.sideHeadings.map((t) => t.size)).toEqual([19, 16]);
    expect(sideTypeProblems(look)).toEqual([]);
    // Without the class, the same panel is the page's 19px: the class, not the page, makes it smaller.
    const bare = await lookOf(html.replace('class="app-side-type"', 'class="case-map-side"'), css, 1280);
    expect(bare.side).toEqual([]);
    expect(bare.pageSizes).toContain(19);
  }, 60_000);

  it("FL1: <html> carries data-brand=\"govuk\" on Home, a case page and the graph page", async () => {
    for (const [path, rec] of [["/", "home"], ["/cases?case=c-quay", "case-page"], [GRAPH, "graph"]] as const) {
      const page = await openPage(path, { recording: rec, app: { frame: FRAME } });
      expect(page.status, path).toBe(200);
      expect(/<html\b[^>]*\bdata-brand="govuk"/.exec(page.html)?.[0], path).toBeDefined();
    }
  }, 60_000);

  it("FL2: every page's text is drawn in one face (Arial), on Home, a case page and the graph page", async () => {
    for (const [path, rec] of [["/", "home"], ["/cases?case=c-quay", "case-page"], [GRAPH, "graph"]] as const) {
      const page = await openPage(path, { recording: rec, app: { frame: FRAME } });
      const look = await lookOf(page.html, css, 1280);
      // Each face is listed with one place it draws, so a failure says where the second face is.
      expect(look.faces, path).toEqual({ arial: expect.any(String) });
    }
  }, 90_000);

  it("FL5: the graph page's header names the service, as every other page's does", async () => {
    const page = await openPage(GRAPH, { recording: "graph", app: { frame: FRAME } });
    const look = await lookOf(page.html, css, 1280);
    expect(look.header?.serviceName).toBe(SERVICE);
  }, 60_000);

  it("FL6: the Matrix view's rows, as the graph module draws them, meet WCAG 2.2 AA contrast", async () => {
    const page = await openPage(GRAPH, { recording: "graph", app: { frame: FRAME } });
    // The table `modules/graph/live-graph.page.ts` (drawTable) writes into the scripted half, which it shows: its own classes and cells.
    const table = `<table class="govuk-table matrix-grid" id="live-matrix-entities-grid" data-matrix="entities" aria-describedby="live-matrix-keys"><caption>Items on the graph</caption><thead><tr><th scope="col">Item</th><th scope="col">Type</th><th scope="col">Links</th><th scope="col">On the graph</th></tr></thead><tbody><tr><th scope="row">Vance, Leah</th><td>Person</td><td>3</td><td><button type="button" class="govuk-button govuk-button--secondary">Show</button></td></tr><tr aria-selected="true"><th scope="row">Yard 03</th><td>Place</td><td>1</td><td><button type="button" class="govuk-button govuk-button--secondary">Show</button></td></tr></tbody></table>`;
    const html = page.html
      .replace('<div id="live-matrix-scripted" hidden>', '<div id="live-matrix-scripted">')
      .replace('<div id="live-matrix-entities"></div>', `<div id="live-matrix-entities">${table}</div>`);
    expect(html).toContain("live-matrix-entities-grid");
    const problems = (await contrastProblems(html, css)).filter((p) => p.where.includes("live-matrix"));
    expect(saidOf(problems)).toEqual([]);
  }, 60_000);

  it.each([1280, 1440])("FL7: at %ipx a working page's frame (frameWidth \"full\") is the window's width less 30px gutters, and the default is GOV.UK's 960px", async (width) => {
    const env = new nunjucks.Environment(new nunjucks.FileSystemLoader([join(PAGES, "views"), ...packTemplateFolders("govuk"), join(PAGES, "tree-govuk")]), { autoescape: true });
    const child = (full: boolean): string => `{% extends "layout.njk" %}${full ? '{% set frameWidth = "full" %}' : ""}{% block content %}<p id="probe">Work</p>{% endblock %}`;
    const boxes: Record<string, { left: number; width: number }> = {};
    for (const full of [false, true]) {
      const html = env.renderString(child(full), { title: "Probe", page: "probe", frame: frameView(FRAME), cspNonce: "n" });
      const browser = await chromium.launch();
      try {
        const p = await browser.newPage({ viewport: { width, height: 600 } });
        await p.setContent(styled(html, css), { waitUntil: "load" });
        boxes[String(full)] = await p.evaluate(() => {
          const box = (document.getElementById("main")?.parentElement as HTMLElement).getBoundingClientRect();
          return { left: Math.round(box.left), width: Math.round(box.width) };
        });
      } finally {
        await browser.close();
      }
    }
    expect(boxes["false"]).toEqual({ left: Math.round((width - 960) / 2), width: 960 });
    expect(boxes["true"]).toEqual({ left: 30, width: width - 60 });
  }, 60_000);
});
