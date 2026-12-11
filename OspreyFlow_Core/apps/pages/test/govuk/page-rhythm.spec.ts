// N4 of the 0.7.5 patterns (the owner's "compare: 1", R241; compare REPORT 15, the prototype): the rhythm of a content page. Three things, measured as
// the browser draws them (the pack's stylesheet joined in, `plain.css`), at 1440:
//   PR1  a heading after other content has at least 30px above it (the gap to what ends above it), the first heading of its block none;
//   PR2  a paragraph followed by a list has at least 10px between them;
//   PR3  a text field or text area in a form is at reading width, 520px at most, unless the page gives it a width class of its own.
// Which test fails if it is broken: the headings' top space -> PR1; the paragraph-to-list gap -> PR2; the form width -> PR3.
// The side panels' own headings (`.panel-frames`, `.app-side-type`) and fields in a table are other patterns and are left out.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openBoards, withBoards } from "./boardsServer.js";
import { openCases, withCases } from "./casesServer.js";
import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

const PATHS = ["/cases/explore?case=k-harbour", "/cases/history?case=k-harbour", "/cases/settings?case=k-harbour", "/cases?case=k-harbour", "/cases?new=1"];

const measure = (page: Page): Promise<{ cramped: string[]; runOn: string[]; wide: string[]; headings: number; lists: number; fields: number }> =>
  page.evaluate(() => {
    const SIDE = ".live-graph, .case-map-layout, .panel-frames, .app-side-type, table, .govuk-service-navigation, .app-case-header";
    const shown = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const cramped: string[] = [];
    const runOn: string[] = [];
    const wide: string[] = [];
    let headings = 0;
    let lists = 0;
    let fields = 0;
    for (const h of Array.from(document.querySelectorAll<HTMLElement>("main h2")).filter((e) => shown(e) && !e.closest(SIDE))) {
      const before = h.previousElementSibling;
      if (!before || !shown(before)) continue;
      headings += 1;
      const gap = h.getBoundingClientRect().top - before.getBoundingClientRect().bottom;
      if (gap < 29.5) cramped.push(`${(h.textContent ?? "").trim()}: ${Math.round(gap)}px`);
    }
    for (const p of Array.from(document.querySelectorAll<HTMLElement>("main p")).filter((e) => shown(e) && !e.closest(SIDE))) {
      const next = p.nextElementSibling;
      if (!next || !/^(UL|OL)$/.test(next.tagName) || !shown(next)) continue;
      lists += 1;
      const gap = next.getBoundingClientRect().top - p.getBoundingClientRect().bottom;
      if (gap < 9.5) runOn.push(`${(p.textContent ?? "").trim().slice(0, 30)}: ${Math.round(gap)}px`);
    }
    for (const f of Array.from(document.querySelectorAll<HTMLElement>("main form input[type=text], main form input:not([type]), main form input[type=search], main form textarea")).filter((e) => shown(e) && !e.closest(SIDE))) {
      if (/govuk-(input|textarea)--width-/.test(f.className)) continue;
      fields += 1;
      const w = f.getBoundingClientRect().width;
      if (w > 520.5) wide.push(`${f.id || f.getAttribute("name")}: ${Math.round(w)}px`);
    }
    return { cramped, runOn, wide, headings, lists, fields };
  });

test("PR1-PR3 (N4) at 1440: headings after content have 30px above them, a paragraph and its list 10px between, and a form's fields are 520px at most", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await withCases(assets, async (base) => {
    const seen = { headings: 0, lists: 0, fields: 0 };
    for (const path of PATHS) {
      await openCases(page, base, path);
      const m = await measure(page);
      seen.headings += m.headings;
      seen.lists += m.lists;
      seen.fields += m.fields;
      expect(m.cramped, `${path}: headings`).toEqual([]);
      expect(m.runOn, `${path}: paragraph to list`).toEqual([]);
      expect(m.wide, `${path}: fields`).toEqual([]);
    }
    // The boards' list: the name field of "New whiteboard".
    await withBoards(assets, async (boardsBase) => {
      await openBoards(page, boardsBase);
      const m = await measure(page);
      seen.headings += m.headings;
      seen.lists += m.lists;
      seen.fields += m.fields;
      expect(m.cramped, "boards: headings").toEqual([]);
      expect(m.runOn, "boards: paragraph to list").toEqual([]);
      expect(m.wide, "boards: fields").toEqual([]);
    });
    // The check looked at something: a measure with nothing to measure is green for the wrong reason.
    expect(seen.headings, "headings measured").toBeGreaterThan(0);
    expect(seen.fields, "fields measured").toBeGreaterThan(0);
  }, "creator");
});
