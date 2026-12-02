/**
 * The boards pages' words the workbook's rows ask to change (0.7.5 batch 3; the rows for Boards of 1 December 2026, DEC-14):
 *
 *  - REQ-054: who can see a board is stated on its own, apart from its name, in words such as "Visible only to you".
 *  - REQ-055: "Looks like a loaded item" is reworded, so it is clear what "loaded" means and that each is a suggestion, not a match.
 *  - REQ-056: the naming question fits the type of thing being added: never "What you call it".
 *  - REQ-042 (awaiting research, RSQ-05): "Need another type?" gives a way to ask. The reading built: the pages service has no page
 *    where a person proposes an item type or a link type (the proposed link types' page decides proposals, behind the right to accept
 *    types), so the words say who keeps the types (a Data Engineer, who keeps the case's dataset model) and to ask them, with a link to
 *    Help's roles, so it is no dead end.
 *
 * Every page through the kit (`openPage`, `follow`, `submit`, `checkPage`), against the boards fixture Conduit.
 *
 * Which test fails if this is broken (rule 15):
 *  - the board's visibility said only by a bare "Shared" column or "Only you"              -> W1 (red against the page before)
 *  - the suggestions headed "Looks like a loaded item", or a suggestion said as a match    -> W2
 *  - "What you call it" asked of any type, or its error not on the field                  -> W3
 *  - "Need another type?" missing, or its link going nowhere                               -> W4
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { follow, submit } from "../kit/scriptsOff.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Item } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const LIST = `/cases/boards?case=${CASE}`;
const boardPath = (id: string): string => `${LIST}&board=${id}`;

const drawn = (item: string, label: string, by = ALEX): Assertion => ({
  label,
  grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" },
  source_note: "Seen from the wall",
  source_document: null,
  asserted_by: by,
  item_id: item,
  board_id: "b-quay",
});
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawn("i-tall", "Tall man") },
  // Loaded, on no board: the matcher finds it alike.
  { id: "n-tallis", type: "Person", properties: { given_names: "Ted", family_name: "Tallis" }, marking: "OFFICIAL" },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: [], drawn: ["d-tall"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: [] },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function open(path: string, over: Partial<BoardsConduitOptions> = {}): Promise<OpenedPage> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights: ["investigate", "draw_on_boards"], cases: [CASE], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: [],
    ...over,
  });
  conduits.push(conduit);
  return openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
}

const doc = (html: string): Document => new JSDOM(html).window.document;
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

// The kit\'s accessibility check is slow on a busy machine: each case has a minute.
describe("the boards pages' words (REQ-054, REQ-055, REQ-056, REQ-042)", { timeout: 60_000 }, () => {
  it("W1 (REQ-054): who can see a board is its own column and its own line, in words, apart from its name", async () => {
    const list = await open(LIST);
    const table = doc(list.html).querySelector("main table");
    expect(Array.from(table?.querySelectorAll("thead th") ?? []).map(text)).toEqual(["Board", "Who can see it", "Drawn items", "Made"]);
    expect(Array.from(table?.querySelectorAll("tbody tr") ?? []).map((r) => [text(r.querySelector("th")), text(r.querySelectorAll("td")[0])])).toEqual([
      ["Quay sketch", "Visible only to you"],
      ["Night shift", "Visible to everyone in the case"],
    ]);
    await checkPage(list);
    const board = await open(boardPath("b-quay"));
    const page = doc(board.html);
    expect(text(page.querySelector("main h1"))).toBe("Quay sketch");
    const facts = Array.from(page.querySelectorAll("main dt")).map((dt) => [text(dt), text(dt.nextElementSibling)]);
    expect(facts).toContainEqual(["Who can see it", "Visible only to you"]);
    await checkPage(board);
  });

  it("W2 (REQ-055): the suggestions say what a loaded item is, and that each is a suggestion until someone decides", async () => {
    const board = await open(boardPath("b-quay"), { matches: [{ drawn: "d-tall", loaded: "n-tallis", score: 0.8, why: "a name alike" }] });
    expect(board.text).not.toContain("Looks like a loaded item");
    const page = doc(board.html);
    const heading = Array.from(page.querySelectorAll("main h2")).find((h) => text(h) === "Suggested matches in the case's data");
    expect(heading).toBeDefined();
    expect(board.text).toContain("Each is a suggestion, not a match: a drawn item on this board that may be the same as an item loaded into this case's data from its sources. Nothing changes until you decide.");
    expect(board.text).toContain("Tall man may be the same as Ted Tallis, an item in the case's data (a name alike, 80%)");
    await checkPage(board);
    const none = await open(boardPath("b-quay"));
    expect(none.text).toContain("No drawn item on this board looks like an item already in the case's data.");
  });

  it("W3 (REQ-056): adding an item asks for the name the type takes, and a name left out is said on that field", async () => {
    for (const [type, label] of [
      ["Person", "The person's name"],
      ["Vessel", "The vessel's name"],
      ["Organisation", "The organisation's name"],
    ] as const) {
      const form = await open(`${boardPath("b-quay")}&add=item&type=${type}`);
      expect(form.status).toBe(200);
      expect(text(doc(form.html).querySelector("label[for=item-label]")), type).toBe(label);
      expect(form.text).not.toContain("What you call it");
      // The drawing form's every-page check (its grades as selects of six: REQ-006) is slice B4's, with its own red.
    }
    const form = await open(`${boardPath("b-quay")}&add=item&type=Person`);
    const wrong = await submit(form, { button: "Add to board" }, { label: "", "property.family_name": "Tallis", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Seen at the gate" });
    expect(wrong.status).toBe(422);
    const page = doc(wrong.html);
    expect(Array.from(page.querySelectorAll(".govuk-error-summary a")).map((a) => [a.getAttribute("href"), text(a)])).toEqual([["#item-label", "Enter the person's name, in 1 to 200 characters"]]);
    expect(text(page.getElementById("item-label-error"))).toContain("Enter the person's name, in 1 to 200 characters");
  });

  it("W4 (REQ-042): the choice of type says who keeps the types and how to ask for another, with a link that goes somewhere", async () => {
    const choose = await open(`${boardPath("b-quay")}&add=item`);
    expect(choose.status).toBe(200);
    expect(choose.text).toContain(
      "Need another type? The types come from this case's dataset model, which a Data Engineer looks after. Ask a Data Engineer on your team to add the type you need. Until then, choose the nearest type and say what it is in its name and source note.",
    );
    await checkPage(choose);
    expect(Array.from(doc(choose.html).querySelectorAll("main a")).find((a) => text(a) === "Who the Data Engineer is, in Help")?.getAttribute("href")).toBe("/help#help-roles");
    // The kit follows the link to its page (a browser then scrolls to the part named): Help, which names the role and what it is for.
    const help = await follow(choose, "Who the Data Engineer is, in Help");
    expect(help.status).toBe(200);
    expect(help.url).toBe("/help");
    expect(help.text).toContain("Data Engineer");
    expect(doc(help.html).getElementById("help-roles")).not.toBeNull();
  });
});
