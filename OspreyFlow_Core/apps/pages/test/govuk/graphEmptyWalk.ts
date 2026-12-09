/**
 * R201 by keyboard alone (`CLAUDE.md` rule 13), for the keyboard spec and the scripts-off one, against GR1a's keyboard world
 * (`casesServer.ts`) with the case's ranking given (`most_connected`): the case's graph holds nothing, so its page draws the reader's top
 * five. From the graph: Tab to the empty sentence's *Where to start* (the one inside the empty state, not the case's own row) and Enter
 * opens Where to start; back on the graph, Tab to the first item's *Put on graph* and Enter puts it on the graph, back on the graph, which
 * says so. Each stop reached by Tab and activated by Enter: no `page.mouse`, no `.click()`, no `.focus()`.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openCases, withCases } from "./casesServer.js";
import type { Assets } from "./helpServer.js";
import { EXPLORE_WORDS } from "../../server/views/exploreWords.js";

const CASE = "k-harbour";
const handling = { classification: "OFFICIAL", handling_code: null, caveats: [] };
const node = (id: string, name: string, type = "Person") => ({ id, type, properties: { name }, handling, datasets: ["ds-k"] });
export const RANKED = [
  { node: node("k-ryan", "Vance, Ryan"), degree: 12 },
  { node: node("k-handset", "Seized handset", "Device"), degree: 8 },
];

/** The focused element, as the GOV.UK walks name it, and whether it is inside the empty state. */
const focused = (page: Page): Promise<{ stop: string; inEmpty: boolean }> =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return { stop: "(page)", inEmpty: false };
    const stop = `${active.tagName.toLowerCase()}: ${(active.getAttribute("aria-label") ?? active.textContent ?? "").replace(/\s+/g, " ").trim()}`;
    return { stop, inEmpty: Boolean(active.closest("#live-graph-empty")) };
  });

async function tabToInEmpty(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 150; i += 1) {
    await page.keyboard.press("Tab");
    const at = await focused(page);
    if (at.stop === name && at.inEmpty) return;
  }
  throw new Error(`Tab never reached ${name} in the empty state`);
}

export async function walkEmptyGraph(page: Page, assets: Assets): Promise<void> {
  await withCases(
    assets,
    async (base) => {
      const graph = `${base}/cases/graph?case=${CASE}`;
      await openCases(page, base, `/cases/graph?case=${CASE}`);
      // The sentence's link to Where to start.
      await tabToInEmpty(page, "a: Where to start");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${base}/cases/explore?case=${CASE}#starters`);
      // Put on graph, on the first of the five.
      await page.goto(graph);
      await tabToInEmpty(page, `button: ${EXPLORE_WORDS.putItemOnGraph}: Vance, Ryan`);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(graph);
      await expect(page.getByText(EXPLORE_WORDS.putSaid)).toBeVisible();
    },
    "reader",
    { most_connected: { [CASE]: RANKED } },
  );
}
