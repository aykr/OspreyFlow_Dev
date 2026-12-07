/**
 * The new-board form (0.7.5 batch 3; the workbook's rows for Boards, 1 December 2026, built now by the owner's ruling DEC-14):
 *
 *  - REQ-071: a board started from a saved view. Built in batch 3, then taken away with the views by FC1 (the owner's R96; the
 *    conductor's ruling C-0154, Q1 (a)): a board starts blank, the form reads and offers no saved view, and a `view` posted by hand is the
 *    page of a path nothing serves.
 *  - REQ-008: a field missing shows the error summary and the field's own message.
 *  - REQ-005 and REQ-002: the pack's labelled fields, a legend for the grouped choice, one main (green) button.
 *  - REQ-054: who can see a new board is said on its own, apart from its name.
 *  - REQ-036: "New drawing as a case of its own" is not shown: the pages service does not offer it (`POST /v1/drawings` has no page).
 *
 * Every page goes through the kit (`openPage`, `submit`, `checkPage`), against the boards page's fixture Conduit (`boardsConduit.ts`),
 * which records each body sent and refuses what the real route refuses.
 *
 * Which test fails if this is broken (rule 15):
 *  - a saved view offered or read by the form                                    -> NB1, NB5
 *  - anything but the name and a blank start sent                                -> NB2, NB6
 *  - a name missing said only in the summary, or the views read to redraw it      -> NB3
 *  - a `view` posted by hand still sent                                           -> NB4
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { BoardsConduit, BoardsConduitOptions, Item, SavedView } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const LIST = `/cases/boards?case=${CASE}`;

const ITEMS: Item[] = [
  { id: "n-tide", type: "Vessel", properties: { name: "Evening Tide" }, marking: "OFFICIAL" },
  { id: "n-crane", type: "Vessel", properties: { name: "Night Crane" }, marking: "OFFICIAL" },
];
const VIEWS: SavedView[] = [
  { id: "v-night", case_id: CASE, name: "Night berths", created_by: ALEX, shared: false, node_ids: ["n-tide"] },
  { id: "v-shift", case_id: CASE, name: "Shift change", created_by: BLAKE, shared: true, node_ids: ["n-crane"] },
  // Neither is the reader's to see in this case: never offered.
  { id: "v-blake", case_id: CASE, name: "Blake's own", created_by: BLAKE, shared: false, node_ids: ["n-crane"] },
  { id: "v-other", case_id: "c-other", name: "Another case's", created_by: ALEX, shared: false, node_ids: ["n-crane"] },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  await closeAll();
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface Opened {
  page: OpenedPage;
  conduit: BoardsConduit;
}

/** The case's boards, opened through the kit by a person who may make boards, against the boards page's fixture. */
async function open(over: Partial<BoardsConduitOptions> = {}, rights = ["investigate", "draw_on_boards"]): Promise<Opened> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE, "c-other"], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [
      { id: CASE, owning_unit: UNIT },
      { id: "c-other", owning_unit: UNIT },
    ],
    boards: [],
    items: ITEMS,
    links: [],
    views: VIEWS,
    ...over,
  });
  conduits.push(conduit);
  const page = await openPage(LIST, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
  return { page, conduit };
}

function domOf(html: string): Document {
  return new JSDOM(html).window.document;
}

/** The writes the page sent (the sign-in's own report, `POST /v1/session-events`, is not the page's). */
const posts = (conduit: BoardsConduit): { url: string; body: unknown }[] =>
  conduit.calls.filter((c) => c.method === "POST" && c.url !== "/v1/session-events").map((c) => ({ url: c.url, body: JSON.parse(c.body) as unknown }));

/** The page with a `view` field planted in the new-board form, as a hand post would send one (no form draws it since FC1). */
const withViewField = (page: OpenedPage, view: string): OpenedPage => {
  const html = page.html.replace('<input type="hidden" name="action" value="make">', `<input type="hidden" name="action" value="make"><input type="hidden" name="view" value="${view}">`);
  expect(html, "the plant's anchor is in the page").not.toBe(page.html);
  return { ...page, html };
};

const MAKE = "Make the board";
const VISIBLE = "Only you can see a new board until you share it with the case.";

// The kit's accessibility check is slow on a busy machine: each case has a minute.
describe("the new-board form (REQ-008, REQ-005, REQ-002, REQ-054, REQ-036; REQ-071's view went with FC1)", { timeout: 60_000 }, () => {
  it("NB1: the form asks the board's name alone, offers no saved view, and reads none", async () => {
    const { page, conduit } = await open();
    expect(page.status).toBe(200);
    const doc = domOf(page.html);
    // REQ-005: a labelled field with its hint.
    expect(doc.querySelector("label[for=board-name]")?.textContent?.trim()).toBe("Board name");
    // FC1 (C-0154, Q1 (a)): no choice of what the board starts with, and no saved view by name.
    expect(doc.querySelectorAll("main [name=view]").length).toBe(0);
    expect(page.text).not.toMatch(/What the board starts with|saved view|Night berths|Shift change/);
    // REQ-054: who sees a new board, said on its own.
    expect(page.text).toContain(VISIBLE);
    // REQ-002: one button, the main action, green (not secondary).
    const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>("main form:not([data-case-bar]) button"));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([MAKE]);
    expect(buttons[0]?.className).toMatch(/\bgovuk-button\b/);
    expect(buttons[0]?.className).not.toMatch(/secondary|warning/);
    // REQ-036: the drawing as a case of its own is not offered here.
    expect(page.text).not.toMatch(/case of its own/i);
    expect(conduit.calls.filter((c) => c.url.includes("/views")).length).toBe(0);
    await checkPage(page);
  });

  it("NB2: making the board, with scripts off, sends its name and a blank start alone, and lands on the new board", async () => {
    const { page, conduit } = await open();
    const made = await submit(page, { button: MAKE }, { name: "A clean start" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "A clean start", start: "blank" } }]);
    expect(made.status).toBe(200);
    expect(made.url).toBe(`${LIST}&board=b-made-1`);
    expect(domOf(made.html).querySelector("main h1")?.textContent?.trim()).toBe("A clean start");
    expect(made.text).not.toContain("Evening Tide");
  });

  it("NB3 (REQ-008): a name missing shows the error summary and the field's own message, and sends and reads nothing", async () => {
    const { page, conduit } = await open();
    conduit.calls.splice(0);
    const wrong = await submit(page, { button: MAKE }, { name: "" });
    expect(wrong.status).toBe(422);
    expect(posts(conduit)).toEqual([]);
    expect(conduit.calls.filter((c) => c.url.includes("/views"))).toEqual([]);
    const doc = domOf(wrong.html);
    const summary = Array.from(doc.querySelectorAll(".govuk-error-summary a")).map((a) => ({ href: a.getAttribute("href"), text: a.textContent?.trim() }));
    expect(summary).toEqual([{ href: "#board-name", text: "Enter a board name of 1 to 200 characters" }]);
    expect(doc.getElementById("board-name-error")?.textContent).toContain("Enter a board name of 1 to 200 characters");
    expect(wrong.text).toContain(VISIBLE);
    await checkPage(wrong);
    const made = await submit(wrong, { button: MAKE }, { name: "Shift board" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Shift board", start: "blank" } }]);
    expect(made.status).toBe(200);
  });

  it("NB4: a saved view named by hand (a `view` field) is the page of a path nothing serves, and nothing is made", async () => {
    const { page, conduit } = await open();
    const refused = await submit(withViewField(page, "v-night"), { button: MAKE }, { name: "From the berths" });
    expect(refused.status).toBe(404);
    expect(posts(conduit)).toEqual([]);
    expect(conduit.audits).toEqual([]);
  });

  it("NB5: views that cannot be read change nothing: the form never reads them, and makes a blank board", async () => {
    for (const over of [{ views: [] }, { views_answer: { status: 500, body: {} } }] as Partial<BoardsConduitOptions>[]) {
      const { page, conduit } = await open(over);
      expect(page.status).toBe(200);
      expect(page.text).not.toMatch(/saved views? could not be read|no saved views/);
      await submit(page, { button: MAKE }, { name: "Blank one" });
      expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Blank one", start: "blank" } }]);
    }
  });

  it("NB6: an empty `view`, as the old form sent for a blank board, still makes a blank board", async () => {
    const { page, conduit } = await open();
    await submit(withViewField(page, ""), { button: MAKE }, { name: "Old form" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Old form", start: "blank" } }]);
  });
});
