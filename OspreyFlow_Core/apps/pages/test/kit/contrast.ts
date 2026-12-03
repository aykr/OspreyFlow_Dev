/**
 * The test kit's colour-contrast check (0.7.5, ruling R18 of 2 December 2026: Home's headings "fail contrast"). `accessible.ts` leaves
 * contrast out, because jsdom computes no styles; this check runs a served page in Chromium (Playwright's, headless, no network), with
 * the stylesheet the build writes (`apps/pages/scripts/build.mjs`: `packages/design`'s files, then the pack's), and measures every element that
 * draws text of its own.
 *
 * What is measured: WCAG 2.2's contrast ratio (1.4.3, level AA) between the text's computed colour and the background it sits on,
 * found by walking up to the first ancestor with an opaque background (the canvas, white, when none has one). The bar is 4.5:1, or
 * 3:1 for large text (24px and over, or 18.66px and over in bold). A background image or a partly transparent colour is composited
 * no further: such an element is reported as not measurable rather than passed.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error -- the pack's build step is a plain ES module with no declaration of its own.
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";

export interface ContrastProblem {
  /** The element, as a short CSS path. */
  where: string;
  text: string;
  colour: string;
  background: string;
  ratio: number;
  needed: number;
}

let built: string | undefined;

/** The one stylesheet the build writes for the GOV.UK tree (the design files, then the pack's), built once per test file. */
export async function builtStylesheet(): Promise<string> {
  if (built !== undefined) return built;
  const scratch = mkdtempSync(join(tmpdir(), "ospreyflow-pages-contrast-"));
  const packCss = join(scratch, "pack-stylesheet.css");
  writeFileSync(packCss, (packStylesheet as () => string)());
  const outDir = join(scratch, "assets");
  const { manifest } = await buildAssets({ outDir, extraStylesheets: [packCss] });
  built = readFileSync(join(outDir, manifest["pages.css"] as string), "utf8");
  return built;
}

/** The page with its stylesheet links replaced by the stylesheet itself, and its scripts left out (contrast is the stylesheet's). */
function withStylesheet(html: string, css: string): string {
  return html
    .replace(/<link rel="stylesheet"[^>]*>/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace("</head>", `<style>${css.replace(/<\/style/gi, "<\\/style")}</style></head>`);
}

/** Every element of `html` whose own text fails WCAG 2.2's contrast minimum under `css`, at a desktop width. */
export async function contrastProblems(html: string, css: string): Promise<ContrastProblem[]> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(withStylesheet(html, css), { waitUntil: "load" });
    return await page.evaluate(() => {
      type Rgba = [number, number, number, number];
      const parse = (value: string): Rgba | null => {
        const m = /rgba?\(([^)]+)\)/.exec(value);
        if (m === null) return null;
        const parts = (m[1] as string).split(/[\s,/]+/).filter(Boolean).map(Number);
        return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? (parts[3] as number) : 1];
      };
      const luminance = ([r, g, b]: Rgba): number => {
        const lin = (c: number): number => {
          const s = c / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };
      const ratio = (a: Rgba, b: Rgba): number => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
        return (hi + 0.05) / (lo + 0.05);
      };
      const backgroundOf = (el: Element): Rgba | "unmeasurable" => {
        for (let at: Element | null = el; at !== null; at = at.parentElement) {
          const style = getComputedStyle(at);
          if (style.backgroundImage !== "none") return "unmeasurable";
          const bg = parse(style.backgroundColor);
          if (bg === null || bg[3] === 0) continue;
          if (bg[3] < 1) return "unmeasurable";
          return bg;
        }
        return [255, 255, 255, 1];
      };
      const pathOf = (el: Element): string => {
        const parts: string[] = [];
        for (let at: Element | null = el; at !== null && at !== document.body; at = at.parentElement) {
          parts.unshift(at.id ? `${at.tagName.toLowerCase()}#${at.id}` : at.tagName.toLowerCase());
          if (at.id) break;
        }
        return parts.join(" > ");
      };
      const found: { where: string; text: string; colour: string; background: string; ratio: number; needed: number }[] = [];
      for (const el of Array.from(document.body.querySelectorAll("*"))) {
        const own = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .replace(/\s+/g, " ")
          .trim();
        if (own === "") continue;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") continue;
        const box = el.getBoundingClientRect();
        // The visually hidden pattern (a 1px clipped box) is read by a screen reader, not seen.
        if (box.width <= 1 || box.height <= 1) continue;
        const fg = parse(style.color);
        const bg = backgroundOf(el);
        const size = parseFloat(style.fontSize);
        const bold = Number(style.fontWeight) >= 700;
        const needed = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        if (fg === null || bg === "unmeasurable" || fg[3] < 1) {
          found.push({ where: pathOf(el), text: own.slice(0, 60), colour: style.color, background: "not measurable", ratio: 0, needed });
          continue;
        }
        const r = ratio(fg, bg);
        if (r < needed) found.push({ where: pathOf(el), text: own.slice(0, 60), colour: style.color, background: `rgb(${bg.slice(0, 3).join(", ")})`, ratio: Math.round(r * 100) / 100, needed });
      }
      return found;
    });
  } finally {
    await browser.close();
  }
}

/** The problems as lines a failing test can show. */
export function saidOf(problems: ContrastProblem[]): string[] {
  return problems.map((p) => `${p.where} "${p.text}": ${p.colour} on ${p.background}, ${p.ratio}:1 (needs ${p.needed}:1)`);
}
