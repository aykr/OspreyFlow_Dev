// R151's graph half (the owner, 7 December 2026, superseding R103 on the graph; `server/liveGraph.ts`'s `drawPage`): a reader of the
// case whose rights are read without the right to investigate is answered on the graph's address with the case's 404 page, the same
// page and status as a case they cannot see, with no word of the right (rule 3: no tell between "no right" and "no case"). Nothing of
// the graph is drawn: no graph, no canvas, no inspector, no stream opened and no read of the inspector's made. Shared by B8E1, GW41 and
// IN11, which before R151 drew the graph for this reader.
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { LIVE_PATH } from "./liveGraphServer.js";
import type { LiveServer } from "./liveGraphServer.js";

/** A case the fixture does not hold: the cases fixture answers it 404, as the Conduit answers a case the reader cannot see. */
export const UNSEEN_PATH = "/cases/graph?case=c-unseen";

/** Signs in, opens a case the reader cannot see, then the graph of the case they hold without the right; asserts the two answers are
 * one, and that nothing of the graph was drawn or asked. Leaves the page on the graph's 404 (a page of the reader's session, so a
 * hand-made `/v1` call from it carries the session's CSRF token as the module's own calls do). */
export async function expectGraphIsTheCasesNotFound(page: Page, server: LiveServer): Promise<void> {
  const said = async (): Promise<string> => `${await page.title()} | ${((await page.locator("main").textContent()) ?? "").replace(/\s+/g, " ").trim()}`;
  await page.goto(`${server.base}/session/sign-in`);
  const unseen = await page.goto(`${server.base}${UNSEEN_PATH}`);
  expect(unseen?.status(), "a case the reader cannot see").toBe(404);
  const noCase = await said();
  expect(noCase).toContain("If you typed the web address, check it is correct.");
  const noRight = await page.goto(`${server.base}${LIVE_PATH}`);
  expect(noRight?.status(), "the graph, for a reader without the right to investigate").toBe(404);
  expect(await said()).toBe(noCase);
  expect(await said()).not.toMatch(/investigate|right/i);
  await expect(page.locator("#graph")).toHaveCount(0);
  await expect(page.getByRole("application")).toHaveCount(0);
  await expect(page.locator("#inspector")).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(server.streams, "no stream opened").toHaveLength(0);
  expect(server.inspectorCalls, "no inspector read made").toEqual([]);
}
