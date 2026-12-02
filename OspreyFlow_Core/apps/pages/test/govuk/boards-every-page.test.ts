/**
 * Every state of the boards pages passes the kit's every-page check (0.7.5 batch 3; UX_REQUIREMENTS_0.7.5.md section 1, through
 * `checkPage`: one main heading, short choices as radios, no monospace, the error summary and its fields, no word the glossary
 * replaces, no product name, and the accessibility check), against the boards fixture Conduit.
 *
 * Which test fails if this is broken (rule 15): a page state that breaks a rule -> EP1 names it (shown red against the drawing forms,
 * whose grades, a property's values and a link's type were selects of fewer than seven choices: REQ-006).
 *
 * One shape is known to the kit wrongly: an error on a radios group, marked as GOV.UK marks it (the summary links to the first radio,
 * the fieldset names the message). The kit looks for the message on the linked input, so it raises REQ-008 there. EP2 pins that this is
 * the only rule such a page raises (reported to the lead: the kit is not this batch's to change).
 */
import { afterEach, describe, expect, it } from "vitest";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage, pageRuleProblems } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Item, Link } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const LIST = `/cases/boards?case=${CASE}`;
const QUAY = `${LIST}&board=b-quay`;

const drawn = (item: string, label: string, board = "b-quay"): Assertion => ({
  label,
  grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" },
  source_note: "Seen from the wall",
  source_document: null,
  asserted_by: ALEX,
  item_id: item,
  board_id: board,
});
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawn("i-tall", "Tall man") },
  { id: "n-tide", type: "Vessel", properties: { name: "Evening Tide" }, marking: "OFFICIAL" },
  { id: "n-tallis", type: "Person", properties: { given_names: "Ted", family_name: "Tallis" }, marking: "OFFICIAL" },
];
const LINKS: Link[] = [{ id: "l-boards", type: "OWNS", source: "d-tall", target: "n-tide", marking: "OFFICIAL", drawn: drawn("i-owns", "Owns the boat") }];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: ["n-tide"], drawn: ["d-tall"] },
  { id: "b-empty", case_id: CASE, name: "Empty start", created_by: ALEX, created_at: "2026-11-11T09:30:00Z", shared: false, references: [], drawn: [] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: [] },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function open(path: string, over: Partial<BoardsConduitOptions> = {}, rights = ["investigate", "draw_on_boards", "promote_to_dataset"]): Promise<OpenedPage> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: LINKS,
    matches: [{ drawn: "d-tall", loaded: "n-tallis", score: 0.8, why: "a name alike" }],
    promotion: { dataset_name: "Quay ledger", policy: "author_promotes" },
    ...over,
  });
  conduits.push(conduit);
  return openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
}

/** Every problem `checkPage` finds, as lines, or none. */
async function problemsOf(page: Pick<OpenedPage, "html" | "url">): Promise<string[]> {
  try {
    await checkPage(page);
    return [];
  } catch (error) {
    return String((error as Error).message).split("\n").slice(1);
  }
}

// The kit\'s accessibility check is slow on a busy machine: each case has a minute.
describe("every state of the boards pages passes the every-page check", { timeout: 60_000 }, () => {
  it("EP1: the list, a board, each drawing page, each confirmation, the sheets and the refusals", { timeout: 60_000 }, async () => {
    const states: [string, () => Promise<OpenedPage>][] = [
      ["the list", () => open(LIST)],
      ["the list, no boards", () => open(LIST, { boards: [] })],
      ["the list, unread", () => open(LIST, { list_answer: { status: 500, body: {} } })],
      ["a board", () => open(QUAY)],
      ["an empty board", () => open(`${LIST}&board=b-empty`)],
      ["another's shared board", () => open(`${LIST}&board=b-shift`)],
      ["a board past the cap", () => open(QUAY, { cap: 1 })],
      ["the delete's confirmation", () => open(`${QUAY}&delete=confirm`)],
      ["the choice of type", () => open(`${QUAY}&add=item`)],
      ["a Person's form", () => open(`${QUAY}&add=item&type=Person`)],
      ["a Vessel's form", () => open(`${QUAY}&add=item&type=Vessel`)],
      ["the link form", () => open(`${QUAY}&add=link`)],
      ["the change form", () => open(`${QUAY}&change=i-tall`)],
      ["the withdrawal's confirmation", () => open(`${QUAY}&withdraw=i-tall`)],
      ["a decision", () => open(`${QUAY}&decide=different&drawn=d-tall&loaded=n-tallis`)],
      ["a picture", () => open(`${QUAY}&picture=i-tall`)],
      ["the promotion sheet", () => open(`${QUAY}&promote=1`)],
    ];
    const found: string[] = [];
    for (const [name, opening] of states) {
      const page = await opening();
      // The fixture answers 500 for a route it does not model: no state may rest on one.
      expect(page.status, name).not.toBe(500);
      for (const line of await problemsOf(page)) found.push(`${name}: ${line}`);
    }
    // The forms' error states: the name, an item, a link, each with a field missing (REQ-008), through the kit's submit.
    const list = await open(LIST);
    const named = await submit(list, { button: "Make the board" }, { name: "" });
    for (const line of await problemsOf(named)) found.push(`the name's error: ${line}`);
    const person = await open(`${QUAY}&add=item&type=Person`);
    const item = await submit(person, { button: "Add to board" }, { label: "", "property.family_name": "Tallis", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Seen at the gate" });
    expect(item.status).toBe(422);
    for (const line of await problemsOf(item)) found.push(`the item's error: ${line}`);
    const linking = await open(`${QUAY}&add=link`);
    const link = await submit(linking, { button: "Draw the link" }, { label: "", type: "OWNS", source: "d-tall", target: "n-tide", marking: "OFFICIAL", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Seen at the gate" });
    expect(link.status).toBe(422);
    for (const line of await problemsOf(link)) found.push(`the link's error: ${line}`);
    expect(found).toEqual([]);
  });

  it("EP2: an error on a radios group is on the group as GOV.UK marks it, and the kit raises nothing", async () => {
    const person = await open(`${QUAY}&add=item&type=Person`);
    const wrong = await submit(person, { button: "Add to board" }, { label: "Tall man", "property.family_name": "Tallis", "grade.source": "B", "grade.intelligence": "2", "grade.handling": "1", source_note: "Seen at the gate" });
    expect(wrong.status).toBe(422);
    expect(wrong.html).toMatch(/<fieldset[^>]*aria-describedby="[^"]*item-marking-error/);
    // The kit once raised REQ-008 here, looking for the message on the linked radio; since batch 1's kit fix (5ae434559, in batch 2 as
    // 76f9c3c71) it finds the message through the group's fieldset, as GOV.UK marks it, so nothing is raised.
    expect(pageRuleProblems(wrong.html).map((p) => p.rule)).toEqual([]);
  });
});
