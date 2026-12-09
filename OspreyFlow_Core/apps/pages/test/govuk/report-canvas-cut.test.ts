/**
 * A canvas table cut to its first rows says so (rule 2; the F2/C4 clearing review's S7): the route sends `cut` ("The first 20 of
 * N") beside the rows, the page reads it with the block, and the canvas and Published draw it under the table.
 *
 *  - the block's `cut` read from the route's `ReportView`, and none where the route sends none            -> RCC1
 *  - both pages draw it under the table                                                                -> RCC2
 *
 * Shown red (rule 15): RCC1 fails with the parser's `cut` line taken out (B6's proof of 8 December 2026).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { reportOf } from "../../server/views/reportCanvasWords.js";

const VIEWS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "views");

const view = (cut?: string): unknown => ({
  id: "r-1", version: 2, latest_version: 2, title: "Calls", marking: "OFFICIAL", published: [2], started_by: "a", made_by: "a",
  made_at: "2026-12-08T09:00:00Z",
  blocks: [{
    block: { id: "b-t", source: "event", kind: "CALLED", view: "table", x: 0, y: 0, w: 6, h: 4 },
    title: "CALLED: a table", total: 30, rows: [["2 Mar 2026 09:00", "Vance, Ryan", "Source 41"]], withheld: false,
    ...(cut === undefined ? {} : { cut }),
  }],
});

describe("a canvas table cut to its first rows says so (S7)", () => {
  it("RCC1: the block's cut is read with it, and none where none is sent", () => {
    expect(reportOf(view("The first 20 of 30."))?.blocks[0]?.cut).toBe("The first 20 of 30.");
    expect(reportOf(view())?.blocks[0]?.cut).toBeUndefined();
  });

  it("RCC2: the canvas and Published draw it under the table", () => {
    for (const page of ["report-canvas.njk", "published.njk"]) {
      const text = readFileSync(join(VIEWS, page), "utf8");
      const table = text.indexOf("{{ table({ caption: b.title, rows: b.rows");
      expect(table, page).toBeGreaterThan(-1);
      expect(text.indexOf("{% if b.cut %}<p>{{ b.cut }}</p>", table), page).toBeGreaterThan(table);
    }
  });
});
