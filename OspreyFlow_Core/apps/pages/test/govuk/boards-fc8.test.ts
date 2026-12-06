/**
 * The board is where data is submitted (B6, C3, FC8 part 1; the owner's R94 and R127 Q3): every board write asks `submit_data`, and
 * `draw_on_boards` and `promote_to_dataset` are no rights at all. The board's *Promote…* sheet is gone with them: each item drawn is
 * submitted data, verified by another person and merged from Load data. A promotion already in flight is still listed and decided
 * (R127 Q2). Through the real app and the boards' fake Conduit (`./boardsConduit.ts`), which refuses as the routes do (rule 15).
 *
 * Which test fails if the invariant is broken (rules 12 and 15):
 *  - a holder of Submit data refused a board, or the page asking a retired right for one         -> FB1
 *  - a person without Submit data told a right that no longer exists                              -> FB2
 *  - Promote… offered on a board, or its sheet still a page                                       -> FB3
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, Item } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const LIST = `/cases/boards?case=${CASE}`;
const BOARD = `${LIST}&board=b-quay`;

const ITEMS: Item[] = [
  {
    id: "d-tall",
    type: "Person",
    properties: {},
    marking: "OFFICIAL",
    drawn: { label: "Tall man", grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" }, source_note: "Seen from the wall", source_document: null, asserted_by: ALEX, item_id: "i-tall", board_id: "b-quay" },
  },
];
const BOARDS: Board[] = [{ id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: [], drawn: ["d-tall"] }];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function open(path: string, rights: string[]): Promise<OpenedPage> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE], viewerCases: [], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: [],
  });
  conduits.push(conduit);
  return openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
}

const mainText = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const mainLinks = (html: string): string[] => Array.from(new JSDOM(html).window.document.querySelectorAll("main a")).map((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim());

describe("the board is where data is submitted (R94, R127 Q3; FC8)", { timeout: 60_000 }, () => {
  it("FB1: a holder of Submit data and investigate is offered a new board, with no other right asked", async () => {
    const page = await open(LIST, ["investigate", "submit_data"]);
    expect(page.status).toBe(200);
    expect(new JSDOM(page.html).window.document.querySelector("main form:not([data-case-bar])")).not.toBeNull();
    expect(mainText(page.html)).not.toContain("you need the right");
    await checkPage(page);
  });

  it("FB2: a person without Submit data is told that right, and never the retired one", async () => {
    const page = await open(LIST, ["investigate"]);
    expect(page.status).toBe(200);
    expect(mainText(page.html)).toContain("To make a board here, you need the right to submit data.");
    expect(mainText(page.html)).not.toContain("draw on boards");
  });

  it("FB3: a board offers no Promote…, and the sheet's address is the unknown path's page", async () => {
    // Even for a token still naming the retired right, as one issued before FC8 might.
    const rights = ["investigate", "submit_data", "promote_to_dataset"];
    const board = await open(BOARD, rights);
    expect(board.status).toBe(200);
    expect(mainLinks(board.html).some((words) => words.startsWith("Promote"))).toBe(false);
    const sheet = await open(`${BOARD}&promote=1`, rights);
    expect(sheet.status).toBe(404);
  });
});
