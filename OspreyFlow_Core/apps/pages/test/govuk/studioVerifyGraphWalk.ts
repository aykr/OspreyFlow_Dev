/**
 * What the GOV.UK tree's walks of Verify's graph share (slice IS5g2; scenario VF13 and VF14): the person of IS5g1's walks
 * (`studioVerifyWalk.ts`), a draft, and a report whose sample makes a small graph of suppliers and orders (four nodes, three links, and a
 * node and a link of types the tables do not count, which are never drawn). The steps reach the canvas by Tab alone and act on it by
 * keys: no mouse, no `.click()`. Synthetic (rule 9).
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit } from "../support/fakeConduit.js";
import { CASE_ID, DATASET } from "../support/studioWorld.js";
import { draft, seedPublish } from "./publishConduit.js";
import { focusedName } from "./studioDatasetMapWalk.js";
import { openStudio } from "./studioServer.js";
import { seedVerify, verifyReport } from "./verifyConduit.js";

export const SAMPLE_GRAPH = verifyReport({
  entities_by_type: { Supplier: { created: 2, referenced: 0 }, Order: { created: 2, referenced: 0 } },
  edges_by_type: { PLACED: { created: 3 } },
  nodes: [
    { id: "dry-node-a", type: "Supplier", properties: { name: "Northwind Supplies" } },
    { id: "dry-node-b", type: "Supplier", properties: { name: "Harbour Parts" } },
    { id: "dry-node-c", type: "Order", properties: { title: "Order 4471" } },
    { id: "dry-node-d", type: "Order", properties: { title: "Order 4472" } },
    { id: "dry-node-x", type: "Invoice", properties: { name: "Uncounted invoice" } },
  ],
  edges: [
    { id: "dry-edge-1", type: "PLACED", source: "dry-node-a", target: "dry-node-c" },
    { id: "dry-edge-2", type: "PLACED", source: "dry-node-b", target: "dry-node-d" },
    { id: "dry-edge-3", type: "PLACED", source: "dry-node-a", target: "dry-node-d" },
    { id: "dry-edge-y", type: "BILLED", source: "dry-node-a", target: "dry-node-b" },
  ],
});

export function seedGraph(conduit: FakeConduit): void {
  for (const person of conduit.people.values()) {
    seedPublish(person, { drafts: [draft({ verified_at: null })] });
    seedVerify(person, { reports: { r1: SAMPLE_GRAPH } });
  }
}

/** Whether focus is on the canvas. */
export const onCanvas = (page: Page): Promise<boolean> => page.evaluate(() => document.activeElement?.id === "graph");
/** The live region's words. */
export const said = (page: Page): Promise<string> => page.locator("#verify-graph-announce").innerText();
/** The camera's ratio, as the module writes it on the canvas. */
export const ratio = async (page: Page): Promise<number> => Number(await page.locator("#graph").getAttribute("data-camera-ratio"));

async function tabTo(page: Page, name: string): Promise<void> {
  let seen = "";
  for (let i = 0; i < 80 && seen !== name; i += 1) {
    await page.keyboard.press("Tab");
    seen = await focusedName(page);
  }
  expect(seen).toBe(name);
}

/** Opens Verify, runs the Test by Enter, and waits for the drawn canvas. */
export async function runToTheGraph(page: Page, base: string): Promise<void> {
  await openStudio(page, base, `/studio/verify?dataset=${DATASET}&pipeline=r1`);
  await tabTo(page, "button: Run the test");
  await page.keyboard.press("Enter");
  await expect(page.locator("#graph")).toHaveAttribute("data-graph-state", "ready");
  await expect(page.locator("#graph")).toHaveAttribute("data-drawn-items", "4");
  await expect(page.locator("#graph")).toHaveAttribute("data-drawn-links", "3");
  await expect(page.locator("#graph canvas").first()).toBeVisible();
}

/** Tab from the Run the test button to the canvas: the zoom buttons come first, then the canvas. */
export async function tabToTheCanvas(page: Page): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    if (await onCanvas(page)) return;
  }
  throw new Error("Tab never reached the canvas");
}

/** Scripts off: the sentence and the tables; the drawn part hidden; no data block of the graph's, no module run. */
export async function readWithoutScripts(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, `/studio/verify?dataset=${DATASET}&pipeline=r1`);
  await tabTo(page, "button: Run the test");
  await page.keyboard.press("Enter");
  const region = page.locator("#verify-graph");
  await expect(region.getByRole("heading", { level: 3 })).toHaveText("The graph this sample would make");
  await expect(page.locator("#verify-graph-scripts-off")).toHaveText("The graph needs scripts; the tables below show the same sample.");
  await expect(page.locator("#verify-graph-scripts-off")).toBeVisible();
  // Nothing else of the region is shown: no canvas, no buttons, no empty frame.
  await expect(page.locator("#verify-graph-drawn")).toBeHidden();
  await expect(page.locator("#graph")).toBeHidden();
  await expect(page.locator("#graph canvas")).toHaveCount(0);
  expect((await region.innerText()).split("\n").map((line) => line.trim()).filter((line) => line !== "")).toEqual(["The graph this sample would make", "The graph needs scripts; the tables below show the same sample."]);
  // The tables are the content.
  await expect(page.getByRole("table", { name: "Entities" })).toContainText("Supplier");
  await expect(page.getByRole("table", { name: "Edges" })).toContainText("PLACED");
  expect(conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/r1/verify"))).toHaveLength(1);
}
