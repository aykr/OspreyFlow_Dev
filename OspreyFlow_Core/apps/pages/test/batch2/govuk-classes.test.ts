/**
 * Batch 2 (0.7.5; REQ-001 and REQ-002): the graph family's pages use GOV.UK Frontend's classes, never the product's own (`btn`, `table`,
 * `input`, `label`, `caption`, from `packages/design/primitives.css`), in the templates the GOV.UK tree still serves from `tree-govuk/`
 * and in the controls the graph's modules make. The foundation's seam check (`test/kit/seam.test.ts`) covers `views/` alone; a page
 * moved there is held by it instead.
 *
 * Which test fails if it is broken (rule 12; rule 15: B2S3 plants the shapes the files really write and shows the check red):
 *  - a family template with a product class                         -> B2S1
 *  - a control the graph's modules make with a product class         -> B2S2
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = ["live-graph", "patterns", "explore", "connections", "paths", "add-by-list", "batch-expansion", "connection-strength", "case-history", "saved-view", "inspector"].map((n) => `tree-govuk/${n}.njk`).concat(
  // The graph's seed page moved to views/, on the pack's components, with batch 3's SR1 (a105e2f4f); it is still the family's.
  "views/graph-seed.njk",
);
const MODULES = ["live-graph.page.ts", "liveExpandUi.ts", "liveExplainUi.ts", "liveMetricsUi.ts", "liveLinkChange.ts", "liveInspector.ts", "choice.ts"].map((n) => `modules/graph/${n}`);
const PRODUCT = new Set(["btn", "btn--quiet", "btn-secondary", "btn--primary", "table", "input", "label", "caption"]);

/** The product classes in `text`: in a `class="…"` attribute or a `className = "…"` assignment. */
export function productClasses(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/(?:class|className)\s*=\s*"([^"]*)"/g)) for (const c of (m[1] ?? "").split(/\s+/)) if (PRODUCT.has(c)) found.push(c);
  return found;
}

describe("the graph family uses GOV.UK Frontend's classes (REQ-001, REQ-002)", () => {
  it("B2S1: no family template names a product class", () => {
    const found = TEMPLATES.flatMap((file) => [...new Set(productClasses(readFileSync(join(ROOT, file), "utf8")))].map((c) => `${file}: ${c}`));
    expect(found).toEqual([]);
  });

  it("B2S2: no control the graph's modules make names a product class", () => {
    const found = MODULES.flatMap((file) => [...new Set(productClasses(readFileSync(join(ROOT, file), "utf8")))].map((c) => `${file}: ${c}`));
    expect(found).toEqual([]);
  });

  it("B2S3: the check finds each shape the files write (shown red)", () => {
    expect(productClasses('<button type="button" class="btn" data-action="fit">')).toEqual(["btn"]);
    expect(productClasses('<table class="table govuk-table matrix-grid">')).toEqual(["table"]);
    expect(productClasses('button.className = "btn btn--quiet";')).toEqual(["btn", "btn--quiet"]);
    expect(productClasses('<input class="input govuk-input" id="x">')).toEqual(["input"]);
    expect(productClasses('<button class="govuk-button govuk-button--secondary">')).toEqual([]);
  });
});
