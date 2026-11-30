/**
 * What the GOV.UK tree's Load this dataset walks share (slice IS6b3; scenario DL49 and DL50; `CLAUDE.md` rule 13): the person (one
 * case, "Depot review", reading "Supplier deliveries", with two deployed Pipelines and the right to run them), and the walk end to
 * end by Tab and Enter: from the map to "Load the dataset", the report, "Check again", the outcome read from the table; then from the
 * map to "Loads of this dataset" and a load opened by Enter. The same tasks with scripts on (`keyboard/studio-dataset-load.spec.ts`)
 * and off (`scripts-off/studio-dataset-load.spec.ts`). Synthetic throughout.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { FakeConduit, Person } from "../support/fakeConduit.js";
import { caseRow } from "../support/studioWorld.js";
import { openStudio } from "./studioServer.js";

export const LOAD_CASE = "case-depot-review";
export const LOAD_DATASET = "ds-supplier-deliveries";
export const LOAD_DATASET_NAME = "Supplier deliveries";
const MAP = `/studio/dataset-map?case=${LOAD_CASE}`;

const graph = { nodes: [{ id: "s", kind: "source" }, { id: "l", kind: "load" }], edges: [{ source: "s", target: "l" }] };

export const LOAD_PERSON: Partial<Person> = {
  id: "ash",
  cases: [caseRow({ id: LOAD_CASE, name: "Depot review", level: "editor", domains: [], datasets: [LOAD_DATASET_NAME], dataset_ids: [LOAD_DATASET] })],
  proposals: [],
  pipelines: [
    { recipe_id: "p-orders", version: 2, status: "published", label: "Orders", dataset_id: LOAD_DATASET, pipeline: graph },
    { recipe_id: "p-suppliers", version: 1, status: "published", label: "Suppliers", dataset_id: LOAD_DATASET, pipeline: graph },
  ],
};

/** What the focused element is called: a control by its label, anything else by its text. */
async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as (HTMLElement & { labels?: NodeListOf<HTMLLabelElement> | null }) | null;
    if (!el || el === document.body) return "(page)";
    const name = el.labels?.[0]?.textContent ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${name.replace(/\s+/g, " ").trim()}`;
  });
}

/** Tab from where focus is until `name` has focus, counting the stops; fails if it is never reached. */
async function tabTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    if ((await focusedName(page)) === name) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

/** From the map: Tab to Load the dataset and Enter; the report opens; Tab to Check again and Enter; the outcome is read. */
export async function loadByKeyboard(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  await openStudio(page, base, MAP);
  await expect(page.getByRole("heading", { name: "Load this dataset" })).toBeVisible();
  await tabTo(page, "button: Load the dataset");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/studio/dataset-map\\?case=${LOAD_CASE}&dataset=${LOAD_DATASET}&load=load-1$`));
  await expect(page.getByRole("heading", { level: 2, name: `Load of ${LOAD_DATASET_NAME}` })).toBeVisible();
  // The start was sent once, as the person, with the order's number the map drew.
  const starts = conduit.calls.filter((c) => c.method === "POST" && c.path.endsWith("/loads"));
  expect(starts.map((c) => JSON.parse(c.body))).toEqual([{ expected_order_version: 0 }]);
  // The load moves on in the Conduit while the page waits; nothing refreshes by itself, and Check again reads it again.
  const held = conduit.loads.get("load-1");
  if (!held) throw new Error("the fake holds no load-1");
  held.report["steps"] = [
    { pipeline_id: "p-orders", label: "Orders", version: 2, outcome: "ran", outcome_words: "ran", counts: null, counts_words: null },
    { pipeline_id: "p-suppliers", label: "Suppliers", version: 1, outcome: "running", outcome_words: "running", counts: null, counts_words: null },
  ];
  await expect(page.getByRole("table", { name: "What ran" }).getByRole("row")).toHaveCount(1);
  await tabTo(page, "a: Check again");
  await page.keyboard.press("Enter");
  const table = page.getByRole("table", { name: "What ran" });
  await expect(table.getByRole("columnheader")).toHaveText(["Pipeline", "Version", "Outcome", "Counts"]);
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1).getByRole("rowheader")).toHaveText("Orders");
  await expect(rows.nth(1).getByRole("cell")).toHaveText(["v2", "ran", "No run was made"]);
  await expect(rows.nth(2).getByRole("cell").nth(1)).toHaveText("running");
}

/** From the map: Tab to Loads of this dataset and Enter; the list; Tab to the first load's link and Enter opens its report. */
export async function openALoadFromTheList(page: Page, base: string, conduit: FakeConduit): Promise<void> {
  conduit.loads.set("load-7", {
    dataset: LOAD_DATASET,
    hiddenFrom: new Set(),
    report: {
      load_id: "load-7", dataset_id: LOAD_DATASET, started_by: "ash", started_at: "2026-11-29T09:00:00Z", finished_at: "2026-11-29T09:04:00Z",
      order_version: 0, order_stored: false, order_words: "No run order was stored, so the pipelines ran one at a time by name.",
      status: "finished", status_words: "Finished", ran: 1, failed: 1, not_run: 0, summary_words: "1 ran, 1 failed, 0 not run",
      where_it_stopped: ["Orders failed. It stopped no other pipeline."],
      steps: [
        { pipeline_id: "p-orders", label: "Orders", version: 2, outcome: "failed", outcome_words: "failed", counts: null, counts_words: null },
        { pipeline_id: "p-suppliers", label: "Suppliers", version: 1, outcome: "ran", outcome_words: "ran", counts: null, counts_words: null },
      ],
    },
  });  // prettier-ignore
  await openStudio(page, base, MAP);
  await tabTo(page, "a: Loads of this dataset");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: `Loads of ${LOAD_DATASET_NAME}` })).toBeVisible();
  await expect(page.getByRole("table", { name: "Loads, newest first" }).getByRole("row")).toHaveCount(2);
  await tabTo(page, "a: Open the load of 29 November 2026 at 09:00 UTC");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: `Load of ${LOAD_DATASET_NAME}` })).toBeVisible();
  await expect(page.getByText("Orders failed. It stopped no other pipeline.")).toBeVisible();
  await expect(page.getByRole("table", { name: "What ran" }).getByRole("row").nth(1).getByRole("cell").nth(1)).toHaveText("failed");
  // A finished load has no Check again.
  await expect(page.getByRole("link", { name: "Check again" })).toHaveCount(0);
}
