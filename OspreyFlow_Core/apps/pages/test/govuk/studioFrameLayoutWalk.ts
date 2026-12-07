// Load data's frame laid out as the prototype draws it (C-2314; FE9; scenario SF19), measured in a browser with the stylesheet a
// deployment draws: the pages' own and the GOV.UK pack's, as `apps/pages/scripts/build.mjs` builds them (`buildScratchAssets` leaves the pack
// out, so a layout measured with it measures an unstyled page). `keyboard/studio-frame.spec.ts` (GF9, GF10) and
// `scripts-off/studio-frame.spec.ts` (GO8) walk it.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildAssets } from "../../scripts/assets.mjs";
// @ts-expect-error a plain .mjs build script
import { packStylesheet } from "../../../../packages/themes/govuk/pack.mjs";
import type { Assets } from "./helpServer.js";
import { DATASET } from "../support/studioWorld.js";
import { profile, seed, source } from "./studioSourcesConduit.js";

/** The assets a deployment serves: the pages' stylesheet with the GOV.UK pack's beside it. */
export async function buildAssetsWithPack(): Promise<Assets> {
  const dir = mkdtempSync(join(tmpdir(), "studio-frame-layout-"));
  const pack = join(dir, "pack.css");
  writeFileSync(pack, packStylesheet());
  const built = (await buildAssets({ outDir: join(dir, "assets"), extraStylesheets: [pack] })) as { manifest: Assets["manifest"] };
  return { dir: join(dir, "assets"), manifest: built.manifest };
}

/** The leaves' world: two sources, the first with a profile and a pipeline reading it. */
export const LAYOUT_SOURCES = [
  seed(source({ handling: { classification: "OFFICIAL", handling_code: "HC-1", originator: "Harbour team", owning_unit: "unit-1", units: ["unit-1"] } }), {
    profile: profile(),
    lineage: [{ recipe_id: "r1", label: "Calls into events", version: 3, status: "published" }],
  }),
  seed(source({ id: "src-sql", name: "Exchange table", location: "exchange_calls.csv", connection_id: "conn-sql", read: { kind: "sql", table: "calls", columns: [] } }), {}),
];

/** Every Load data leaf R125 and C-2314 name, and Load data's own page: each one's record must start under its heading. */
export const LAYOUT_PAGES: readonly [string, string][] = [
  ["Load data", `/studio?dataset=${DATASET}`],
  ["Choose a source", `/studio/sources?dataset=${DATASET}&view=settings`],
  ["A source and its settings", `/studio/sources?dataset=${DATASET}&source=src-calls&view=settings`],
  ["Profile of a source", `/studio/sources?dataset=${DATASET}&source=src-calls&view=profile`],
  ["Markings and handling codes", `/studio/sources?dataset=${DATASET}&source=src-calls&view=markings`],
  ["Who can work on it", `/studio?dataset=${DATASET}&view=access`],
  ["Reference lists", `/studio/model?dataset=${DATASET}&view=lists`],
  ["Runs", `/studio/runs?dataset=${DATASET}`],
];

/** A test world's lists for Reference lists, as the fake keeps them. */
export const LAYOUT_LISTS = [
  { id: "rl-wings", name: "Wings at Fenwick Moor", key_column: "wing", version: 3, rows: "wing\nA\nB\nC\n", changed_at: "2026-12-02T09:00:00Z", used_by: ["Wing moves"] },
];

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}

/**
 * C-2314 at one window: one compact Dataset bar the window's width (GOV.UK's 30px gutters) above the side navigation and the content;
 * the page's heading directly over its record, which starts above the fold; the state line, the help and the Needs-you note after it.
 */
export async function frameLaidOut(page: Page, base: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  for (const [name, path] of LAYOUT_PAGES) {
    await page.goto(`${base}${path}`);
    await page.waitForLoadState("load");
    const m = await page.evaluate(() => {
      const box = (selector: string): Box | null => {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height } : null;
      };
      return {
        bar: box(".app-dataset-bar"),
        nav: box("main nav.app-side-nav"),
        h1: box("main h1"),
        place: box(".studio-place"),
        // The leaf's record (the C-2314 review's S1): its first form, table, description list or sub-heading, or, on a page that has
        // none (a sentence alone), its first element.
        record: (() => {
          const place = document.querySelector(".studio-place");
          const found = place?.querySelector("form, table, dl, h2") ?? place?.firstElementChild ?? null;
          const r = found?.getBoundingClientRect();
          return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height } : null;
        })(),
        after: box(".studio-after"),
        window: window.innerWidth,
      };
    });
    const at = `${name} at ${width}`;
    expect(m.bar, `${at}: a Dataset bar`).not.toBeNull();
    expect(m.nav, `${at}: the side navigation`).not.toBeNull();
    expect(m.h1 && m.place && m.record, `${at}: the heading and the record`).toBeTruthy();
    // The frame's own parts are drawn, every time, after the content (the C-2314 review's S2).
    expect(m.after, `${at}: the state line, help and notes in their own block`).not.toBeNull();
    const bar = m.bar as Box;
    const nav = m.nav as Box;
    const h1 = m.h1 as Box;
    const place = m.place as Box;
    const record = m.record as Box;
    const after = m.after as Box;
    // The bar: one compact band above the navigation and the content, the window's width less GOV.UK's gutters.
    expect(bar.bottom, `${at}: the bar above the navigation`).toBeLessThanOrEqual(nav.top + 1);
    expect(bar.bottom, `${at}: the bar above the heading`).toBeLessThanOrEqual(h1.top + 1);
    expect(bar.height, `${at}: the bar compact`).toBeLessThanOrEqual(110);
    expect(bar.left, `${at}: the bar from the left gutter`).toBeLessThanOrEqual(31);
    expect(bar.right, `${at}: the bar to the right gutter`).toBeGreaterThanOrEqual(m.window - 31);
    // The heading directly over its record, and the record's start above the fold, with room to be read.
    expect(place.top - h1.bottom, `${at}: nothing between the heading and the record`).toBeLessThanOrEqual(60);
    expect(record.top, `${at}: the record starts above the fold`).toBeLessThanOrEqual(900 - 150);
    // The frame's own parts after the record.
    expect(after.top, `${at}: the state line, help and notes after the record`).toBeGreaterThanOrEqual(place.bottom);
  }
}
