/**
 * What the GOV.UK tree's dataset map walks share (slice GS2): the person (one case, two pipelines, no order stored), the page's
 * stops, the table proved, the order set by keyboard and a cycle refused. The same tasks as the Default tree's walk
 * (`apps/pages/keyboard/studio-dataset-map.spec.ts`), on the GOV.UK service of `studioServer.ts`.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { CASE_ID, DATASET, DATASET_NAME, caseRow } from "../support/studioWorld.js";
// (A control is named by its label here, so the dataset select is "Dataset".)
import { STRIP_STOPS, leafStopsBut, openStudio } from "./studioServer.js";

export const PATH = `/studio/dataset-map?dataset=${DATASET}`;

const graph = (kinds: string[]): { nodes: { id: string; kind: string }[]; edges: { source: string; target: string }[] } => ({
  nodes: kinds.map((kind, i) => ({ id: `n${i}`, kind })),
  edges: kinds.slice(1).map((_, i) => ({ source: `n${i}`, target: `n${i + 1}` })),
});

/** One case, no proposals, two pipelines of the dataset: Calls (a draft) and Visits (deployed). */
export const MAP_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  pipelines: [
    { recipe_id: "r2", version: 1, status: "draft", label: "Calls", dataset_id: DATASET, pipeline: graph(["source", "map", "load"]) },
    { recipe_id: "r1", version: 3, status: "published", label: "Visits", dataset_id: DATASET, pipeline: graph(["source", "profile", "map", "load"]) },
  ],
};

/** The page's stops in its own order: the frame's (skip link, sign-out, switch, help, the places), then the form's. */
export const MAP_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  // The frame (FRM1): the reader's place, the Ingest Studio (HM2), and the account link (SI1); the footer last.
  "a: Load data",
  "a: Search", "input: Search your cases", "button: Search",
  "a: Your account",
  "button: Sign out", "a: Load data",
  // The strip (FE9), first in the main landmark.
  ...STRIP_STOPS,
  // One dataset: named in the heading, no switch (batch 1, slice 14).
  // The side navigation (FE9), this page its open leaf.
  ...leafStopsBut("The dataset map"),
  // The drawing leads the map (batch 1, slice 4): its filter, then each box a stop, column by column (named here by its text:
  // the box's title, then its drawn words, which are hidden from assistive technology). Calls and Visits record no file for their
  // sources. Add a pipeline closes the pipelines' column (slice 3), then the model's types, each not mapped yet (slice 2).
  "input: Show the pipelines whose name holds",
  "button: Filter the pipelines",
  "a: Source: File not recorded Source File not recorded",
  "a: Source: File not recorded Source File not recorded",
  // Each pipeline's last run, in words (slice 16): neither has run.
  "a: Pipeline: Calls (draft), not run Calls draft · not run",
  "a: Pipeline: Visits (deployed), not run Visits deployed · not run",
  "a: Add a pipeline Add a pipeline",
  "a: Domain model item: Location (location), not mapped yet location · not mapped yet Location",
  "a: Domain model item: Vehicle (object), not mapped yet object · not mapped yet Vehicle",
  "a: Domain model item: Person (person), not mapped yet person · not mapped yet Person",
  // The drawing's twin link to Add a pipeline, with scripts off and for a screen reader.
  "a: Add a pipeline",
  // GS2's section after it: the dataset's model, a link to the Model page of this tree (DM10, since slice GS1).
  "a: The model: draft and make live",
  "input: Visits",
  "input: Calls (not deployed)",
  "button: Save the run order",
  // Load this dataset (slice IS6b3): its button, for a person who may run pipelines, and the link to the dataset's loads.
  "button: Load the dataset",
  "a: Loads of this dataset",
  // C-2314: the frame's own parts after the page's content.
  "summary: Roles, teams and Authors",
  ...FOOTER_TAB_STOPS,
];

/** What the focused element is called: a control by its label, anything else by its text. */
export async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as (HTMLElement & { labels?: NodeListOf<HTMLLabelElement> | null }) | null;
    if (!el || el === document.body) return "(page)";
    const name = el.labels?.[0]?.textContent ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${name.replace(/\s+/g, " ").trim()}`;
  });
}

/** Tab through the page once, naming each stop by its label, until focus leaves the last. */
export async function mapTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    // Two stops may share a name (the Model tab and the model's link): the walk ends when focus leaves the page or comes back
    // round to its first stop.
    const name = await focusedName(page);
    if (name === "(page)" || (seen.length > 0 && name === seen[0])) break;
    seen.push(name);
  }
  return seen;
}

export async function openMap(page: Page, base: string): Promise<void> {
  await openStudio(page, base, PATH);
  await expect(page.getByRole("table", { name: `Pipelines loading ${DATASET_NAME}` })).toBeVisible();
}

export async function proveTheMap(page: Page): Promise<void> {
  const table = page.getByRole("table", { name: `Pipelines loading ${DATASET_NAME}` });
  await expect(table.getByRole("columnheader")).toHaveText(["Pipeline", "Status", "Version", "Stages"]);
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1).getByRole("rowheader")).toHaveText("Calls");
  await expect(rows.nth(1).getByRole("cell")).toHaveText(["draft", "v1", "Source, Map, Load"]);
  await expect(rows.nth(2).getByRole("rowheader")).toHaveText("Visits");
  await expect(rows.nth(2).getByRole("cell")).toHaveText(["deployed", "v3", "Source, Profile, Map, Load"]);
  await expect(table.getByText(/runs after/i)).toHaveCount(0);
}

const box = (page: Page, pipeline: string, after: string) =>
  page.getByRole("group", { name: `${pipeline} runs after` }).getByRole("checkbox", { name: after });

/** Calls runs after Visits, ticked with Space; Tab to the last box and the button; Enter saves it. */
export async function setTheOrder(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openMap(page, base);
  await box(page, "Calls", "Visits").focus();
  await page.keyboard.press("Space");
  await expect(box(page, "Calls", "Visits")).toBeChecked();
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("input: Calls (not deployed)");
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("button: Save the run order");
  await page.keyboard.press("Enter");
  await expect(page.getByText("The run order is saved as version 1.")).toBeVisible();
  const table = page.getByRole("table", { name: `Pipelines loading ${DATASET_NAME}` });
  await expect(table.getByRole("columnheader")).toHaveText(["Pipeline", "Status", "Version", "Stages", "Runs after"]);
  const rows = table.getByRole("row");
  await expect(rows.nth(1).getByRole("cell")).toHaveText(["draft", "v1", "Source, Map, Load", "Visits"]);
  await expect(rows.nth(2).getByRole("cell")).toHaveText(["deployed", "v3", "Source, Profile, Map, Load", "Nothing"]);
  expect(conduit.orders.get(DATASET)).toMatchObject({ version: 1, runs_after: { r2: ["r1"] } });
}

/** A cycle saved from the keyboard: an error summary naming its pipelines, the tick kept, nothing saved. */
export async function refuseTheCycle(page: Page, conduit: FakeConduit): Promise<void> {
  await box(page, "Visits", "Calls (not deployed)").focus();
  await page.keyboard.press("Space");
  await expect(box(page, "Visits", "Calls (not deployed)")).toBeChecked();
  await page.keyboard.press("Tab");
  expect(await focusedName(page)).toBe("button: Save the run order");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "would run after itself" })).toContainText("“Calls”, “Visits”");
  await expect(box(page, "Visits", "Calls (not deployed)")).toBeChecked();
  expect(conduit.orders.get(DATASET)).toMatchObject({ version: 1, runs_after: { r2: ["r1"] } });
}

/**
 * The drawn map by keyboard (slice DM1; scenario DM37; `CLAUDE.md` rule 13): Tab reaches each box of the drawing, column by column
 * (the sources, then the pipelines, then the domain model's types), and Enter on a box follows its link to the map with it chosen.
 */
export async function drawnBoxesWalk(page: Page, base: string): Promise<void> {
  await openMap(page, base);
  await expect(page.locator("figure.dataset-map-drawing")).toBeVisible();
  const reached: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const key = await page.evaluate(() => document.activeElement?.getAttribute("data-key") ?? null);
    if (key !== null) reached.push(key);
    else if (reached.length > 0) break;
  }
  const drawn = await page.locator("figure.dataset-map-drawing [data-key]").evaluateAll((els) => els.map((e) => e.getAttribute("data-key") ?? ""));
  expect(reached).toEqual(drawn);
  const column = (key: string): number => (key.startsWith("source:") ? 0 : key.startsWith("pipeline:") ? 1 : 2);
  expect(reached.map(column)).toEqual([...reached.map(column)].sort((a, b) => a - b));
  // Enter on the first pipeline's box follows its link.
  const first = page.locator("figure.dataset-map-drawing [data-key^='pipeline:']").first();
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]chosen=pipeline%3A|[?&]chosen=pipeline:/);
}

/** A person for the panel's walk (slice DM2): "Supplier orders", a draft whose template writes an Organisation, and Test's right. */
export const PANEL_PERSON: Partial<Person> = {
  cases: [caseRow({ domains: [] })],
  proposals: [],
  rights: ["edit_pipelines", "verify_pipelines", "publish_pipelines", "run_pipelines", "edit_target_model", "accept_types"],
  pipelines: [
    {
      recipe_id: "r-supplier-orders",
      version: 2,
      status: "draft",
      label: "Supplier orders",
      dataset_id: DATASET,
      source_location: "orders.csv",
      pipeline: graph(["source", "map", "load"]),
      row_template: { entities: [{ ref: "org", type: "Organisation", pole_class: "Organisation", on_match: "create", properties: {} }], edges: [] },
    },
  ],
};

/**
 * The detail panel by keyboard (slice DM2; scenarios DM48 and DM49): Enter on a pipeline's box opens its panel, which takes the
 * focus; Tab reaches Test; Enter on it draws the outcome in the panel; Close takes the person back to the box.
 */
export async function panelWalk(page: Page, base: string): Promise<void> {
  await openMap(page, base);
  const box = page.locator("figure.dataset-map-drawing [data-key='pipeline:r-supplier-orders']");
  for (let i = 0; i < 60 && !(await box.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(box).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/chosen=pipeline:r-supplier-orders#detail$/);
  const panel = page.getByRole("complementary", { name: "Supplier orders" });
  await expect(panel).toBeVisible();
  await expect(page.locator(":target")).toBeFocused();
  const test = panel.getByRole("button", { name: "Test", exact: true });
  for (let i = 0; i < 20 && !(await test.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(test).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Supplier orders" })).toContainText("What happened");
  const close = page.getByRole("complementary", { name: "Supplier orders" }).getByRole("link", { name: "Close", exact: true });
  for (let i = 0; i < 80 && !(await close.evaluate((b) => b === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Supplier orders" })).toHaveCount(0);
  await expect(page.locator(":target")).toBeFocused();
  expect(await page.locator(":target").getAttribute("data-key")).toBe("pipeline:r-supplier-orders");
}
