/**
 * Load data's provenance report by keyboard (FC15; scenario PR; `CLAUDE.md` rule 13), shared by the keyboard walk and its scripts-off
 * twin: the period chosen among its radios by the arrow keys and Show pressed by Enter, the report then the period's; and Download the
 * report (CSV) followed by Enter, a file of the report's own numbers.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { ITEM_HISTORY } from "../../server/provenance.js";
import type { Person } from "../support/fakeConduit.js";
import { ALL_RIGHTS, DATASET } from "../support/studioWorld.js";

export const PROVENANCE = `/studio/provenance?dataset=${DATASET}`;

export const PROVENANCE_PERSON: Partial<Person> = {
  rights: [...ALL_RIGHTS, "review_promotions"],
  provenance: {
    "30d": {
      period: "30d",
      since: null,
      total_items: 4,
      sources: [{ kind: "pipeline", name: "Visit bookings", items: 3, last_loaded: null }, { kind: "none", name: null, items: 1, last_loaded: null }],
      runs: [],
    },
    "7d": { period: "7d", since: null, total_items: 1, sources: [{ kind: "none", name: null, items: 1, last_loaded: null }], runs: [] },
  },
};

/** FC15 part 1: an item FC4's route would answer, for the One item walk. */
export const ONE_ITEM_PERSON: Partial<Person> = {
  ...PROVENANCE_PERSON,
  itemHistories: {
    [DATASET]: {
      "n-vance": {
        item: { id: "n-vance", label: "Vance, Ryan", entity_type: "Person" },
        history: [{ revision: 1, at: "2026-11-20T10:00:00Z", event: "added", run_id: "run-a", pipeline: "Visit bookings", case: null, by: "the schedule" }],
        withheld: false,
      },
    },
  },
};

/** One item by keyboard (PR11; rule 13), its switch on and a finder given, as when FC4 lands: the name typed in the box, Show its
 * provenance the next stop and pressed by Enter, the item's history then on the page. The switch is put back after. */
export async function findsOneItemByKeyboard(page: Page, base: string): Promise<void> {
  ITEM_HISTORY.on = true;
  ITEM_HISTORY.find = async (_conduit, _dataset, text) => (text === "Vance" ? [{ id: "n-vance", label: "Vance, Ryan" }] : []);
  try {
    await page.goto(`${base}/session/sign-in`);
    await page.goto(`${base}${PROVENANCE}`);
    await page.getByRole("textbox", { name: "Name or number" }).focus();
    await page.keyboard.type("Vance");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Show its provenance" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL(/find=Vance/);
    await expect(page.getByRole("table", { name: "The history of Vance, Ryan (Person)" }).getByRole("cell", { name: "Created by a load" })).toHaveCount(1);
  } finally {
    ITEM_HISTORY.on = false;
    ITEM_HISTORY.find = undefined;
  }
}

export async function choosesThePeriodAndDownloadsByKeyboard(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${PROVENANCE}`);
  const sources = page.getByRole("table", { name: "Where the items come from" });
  await expect(sources.getByRole("rowheader")).toHaveText(["Visit bookings", "Drawn or typed, not loaded"]);
  // The period: the arrow keys move among the radios without leaving the page; Show is the next stop, and Enter sends the form.
  await page.getByRole("radio", { name: "Last 30 days" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Last 7 days" })).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Show" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL(/period=7d/);
  await expect(page.getByRole("table", { name: "Where the items come from" }).getByRole("rowheader")).toHaveText(["Drawn or typed, not loaded"]);
  // The report as a file, the period's: Enter on the link.
  await page.getByRole("link", { name: "Download the report (CSV)" }).focus();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const file = await download;
  expect(file.suggestedFilename()).toBe(`provenance-${DATASET}-7d.csv`);
}
