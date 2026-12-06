// The graph preview's walks on the GOV.UK tree (slice PV2; scenarios PD45 and PD46): `keyboard/pipeline-drawer.spec.ts` makes the
// first with scripts on, `scripts-off/pipeline-drawer.spec.ts` the second with scripts off.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { CASE_ID, DATASET, PIPELINE_ID, editor, seedPreview } from "../support/pipelineEditorConduit.js";
import type { Person } from "../support/fakeConduit.js";

const node = (id: string, type: string) => ({ id, type, properties: {}, provenance: {}, handling: {}, audit: {} });
/** The dry run's report: two Organisations and a Delivery with its SUPPLIED_BY link. */
export const GRAPH_REPORT = {
  rows_read: 10,
  rows_deduplicated: 0,
  sample_is_whole_source: false,
  values_masked: false,
  entities_by_type: { Organisation: { created: 2, referenced: 0 }, Delivery: { created: 1, referenced: 0 } },
  edges_by_type: { SUPPLIED_BY: { created: 1 } },
  rejections: [],
  nodes: [node("n-org-1", "Organisation"), node("n-org-2", "Organisation"), node("n-del-1", "Delivery")],
  edges: [{ id: "e-1", type: "SUPPLIED_BY", source: "n-del-1", target: "n-org-1", properties: {} }],
  would_raise: [],
  checks_not_judged: [],
  checks_judged: 0,
};
export const previewPerson = (): Person => seedPreview(editor(), { graph: GRAPH_REPORT });
const ITEM_PREVIEW = `/studio/pipelines?dataset=${DATASET}&pipeline=${PIPELINE_ID}&item=1&view=preview`;

/** PD45: Tab reaches the graph; the arrow keys reach every node and link, each said by its label and type. */
export async function previewGraphWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ITEM_PREVIEW}`);
  const canvas = page.locator("#preview-graph-canvas");
  await expect(canvas).toHaveAttribute("data-graph-state", "ready");
  for (let i = 0; i < 80 && !(await canvas.evaluate((c) => c === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(canvas).toBeFocused();
  const said = page.locator("#preview-graph-said");
  const heard: string[] = [(await said.textContent()) ?? ""];
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press("ArrowRight");
    heard.push((await said.textContent()) ?? "");
  }
  expect(heard).toEqual(["Organisation 1: Organisation.", "Organisation 2: Organisation.", "Delivery 1: Delivery.", "SUPPLIED_BY: Delivery 1 to Organisation 1."]);
}

/** PD46: with scripts off, the region's sentence and the tables. */
export async function previewGraphScriptsOffWalk(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ITEM_PREVIEW}`);
  await expect(page.getByText("The graph needs scripts; the tables below show the same rows.")).toBeVisible();
  await expect(page.locator("#preview-graph-canvas canvas")).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
}
