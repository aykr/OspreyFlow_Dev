/**
 * The frame's look, measured (0.7.5 group 4, FRAME; the owner's rulings R79 points 1 and 2 of 5 December 2026; the design-gap table's
 * rows 1, 2 and 4, `~/v075-reports/2026-12-05_0659_design-gaps.md`). The designs are `OspreyFlow_Build/design/` (R79 point 8): the
 * graph sketch v0.3, the rules walkthrough v0.4 and the client prototype draw one black header row, light pages, and one face (Arial).
 *
 * What was wrong (row 1's root cause): the GOV.UK tree was served the Default tree's view of `packages/design`, with every
 * `[data-brand="govuk"]` rule left out by `scripts/assets.mjs`, and `<html>` carried no `data-brand`. Every token resolved to the dark
 * working theme and the brand face (Atkinson Hyperlegible Next) under GOV.UK Frontend's light Arial components: mixed faces, dark
 * panels, and the Matrix view's GOV.UK dark text on a near-black ground. The header's account slot had no rule, so *Sign out* (a grey
 * button) and *Your account* fell under the places; and the live graph page handed its panel layout to the render under the key
 * `frame`, over the page frame's own, so the header there had no service name.
 *
 * Each case runs the page the service renders, over the kit's recorded Conduit, in Chromium with the one stylesheet the build writes
 * (`contrast.ts`'s `builtStylesheet`), and reads what the browser computed. Which test fails if it is broken (rule 12):
 *  - `<html>` without `data-brand="govuk"`                                                   -> FL1
 *  - a second face for text (the brand face, or any other), copyable values in mono apart     -> FL2
 *  - panel text at the workspace's 13px beside the page's 19px (R79 point 2)                  -> FL3
 *  - the header in more than one row, at 1280 or 1440, or Sign out drawn as a button          -> FL4
 *  - the header not black with white links (R79 point 1)                                      -> FL4
 *  - the graph page's header without the service's name                                       -> FL5
 *  - the Matrix view's rows unreadable (contrast under WCAG 2.2 AA)                            -> FL6
 *  - the full-width variant for the working pages not the window's width less 30px gutters   -> FL7
 *  - the marking strip not black with white text, as the sketches draw it                  -> FL8
 *  - each measure shown red on a planted page of the defect's own shape (rule 15)             -> FL0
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
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        if (ownText(el) === "" || !seen(el)) continue;
        const style = getComputedStyle(el);
        if (!el.matches(VALUE) && el.closest(VALUE) === null) {
          const first = (style.fontFamily.split(",")[0] ?? "").replace(/["']/g, "").trim().toLowerCase();
          faces[first] ??= where(el);
        }
        if (el.closest("main") === null || el.closest(HEADING) !== null) continue;
        const size = parseFloat(style.fontSize);
        if (!el.matches(MARK) && (smallest === null || size < smallest.size)) smallest = { size, where: where(el) };
        if (!el.matches(BODY_TEXT)) continue;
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
      return { brand: document.documentElement.getAttribute("data-brand"), faces, panelSizes, pageSizes, smallest, header };
    });
  } finally {
    await browser.close();
  }
}

const BLACK = "rgb(11, 12, 12)";
const WHITE = "rgb(255, 255, 255)";

/** What FL4 says of a header: one row, black, white links, Sign out drawn as a link (no fill of its own). */
function headerProblems(look: Look, width: number): string[] {
  const h = look.header;
  if (h === null) return [`${width}: no header.app-frame-header`];
  const said: string[] = [];
  if (h.rows !== 1) said.push(`${width}: the header's parts sit in ${h.rows} rows: ${h.parts.map((p) => `${p.text}@${p.top}`).join(", ")}`);
  if (h.background !== BLACK) said.push(`${width}: the header's ground is ${h.background}, not black`);
  for (const part of h.parts) {
    if (part.colour !== WHITE) said.push(`${width}: "${part.text}" is ${part.colour}, not white`);
    if (part.background !== "rgba(0, 0, 0, 0)") said.push(`${width}: "${part.text}" has a fill of its own (${part.background}): drawn as a button, not a link`);
  }
  for (const text of ["Your account", "Sign out"]) if (!h.parts.some((p) => p.text === text)) said.push(`${width}: no "${text}" in the header`);
  return said;
}

describe("FL0: each measure is red on a planted page of the defect's own shape (rule 15)", () => {
  it("reads two faces, 13px panel text, a header in more than one row with a filled Sign out, and no data-brand", async () => {
    // The shape the preview had: the GOV.UK frame with no brand, Sign out as a grey secondary button on a second row, a panel's
    // text at 13px in the brand face beside a 19px paragraph in Arial.
    const html = `<!doctype html><html lang="en-GB" class="govuk-template" data-tree="govuk"><head><title>t</title></head>
<body class="govuk-template__body"><header class="app-frame-header"><section class="govuk-service-navigation" style="background:#fff">
<span class="govuk-service-navigation__service-name"><a href="/">${SERVICE}</a></span>
<ul><li class="govuk-service-navigation__item"><a href="/cases">Analyse networks</a></li></ul>
<div class="app-account" style="display:block"><form><button style="background:#f3f2f1">Sign out</button></form><a href="/account">Your account</a></div>
</section></header><main><p style="font:19px arial">Page text</p><div class="panel-frames"><p style="font:13px 'Atkinson Hyperlegible Next'">Panel text</p></div></main></body></html>`;
    const look = await lookOf(html, "", 1280);
    expect(look.brand).toBeNull();
    expect(Object.keys(look.faces)).toContain("atkinson hyperlegible next");
    expect(Object.keys(look.faces)).toContain("arial");
    expect(look.panelSizes).toEqual([13]);
    expect(look.pageSizes).toEqual([19]);
    const said = headerProblems(look, 1280);
    expect(said.some((s) => /sit in [2-9] rows/.test(s)), said.join("\n")).toBe(true);
    expect(said.some((s) => /"Sign out" has a fill of its own/.test(s))).toBe(true);
    expect(said.some((s) => /ground is rgb\(255, 255, 255\), not black/.test(s))).toBe(true);
  }, 60_000);
});

describe("the frame, with the stylesheet the build writes", () => {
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

  it("FL3: one text size: the graph page's panel text is the page's own size, and nothing in main is under 16px (R79 point 2)", async () => {
    const page = await openPage(GRAPH, { recording: "graph", app: { frame: FRAME } });
    const look = await lookOf(page.html, css, 1280);
    expect(look.panelSizes.length).toBeGreaterThan(0);
    expect(look.pageSizes.length).toBeGreaterThan(0);
    const pageSize = Math.max(...look.pageSizes);
    expect([...new Set(look.panelSizes)], "the panel frame's body text").toEqual([pageSize]);
    expect(look.smallest?.size ?? 0, `the smallest text in main, at ${look.smallest?.where}`).toBeGreaterThanOrEqual(16);
  }, 60_000);

  it.each([1280, 1440])("FL4: at %ipx the header is one black row: the service's name, the places, Your account and Sign out as white links", async (width) => {
    for (const [path, rec] of [["/", "home"], ["/admin", "admin-index"], [GRAPH, "graph"]] as const) {
      const page = await openPage(path, { recording: rec, app: { frame: FRAME } });
      const look = await lookOf(page.html, css, width);
      expect(headerProblems(look, width), path).toEqual([]);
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

  it("FL8: the marking strip is black with white text, as every sketch draws it (`.mark` in the graph sketch v0.3)", async () => {
    const page = await openPage("/", { recording: "home", app: { frame: { ...FRAME, marking: "OFFICIAL" } } });
    const browser = await chromium.launch();
    try {
      const p = await browser.newPage({ viewport: { width: 1280, height: 600 } });
      await p.setContent(styled(page.html, css), { waitUntil: "load" });
      const strip = await p.evaluate(() => {
        const el = document.querySelector(".classification-strip");
        if (el === null) return null;
        const style = getComputedStyle(el);
        return { text: (el.textContent ?? "").trim(), background: style.backgroundColor, colour: style.color };
      });
      expect(strip).toEqual({ text: "OFFICIAL", background: BLACK, colour: WHITE });
    } finally {
      await browser.close();
    }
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
