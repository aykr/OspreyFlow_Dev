/**
 * The new-board form (0.7.5 batch 3; the workbook's rows for Boards, 1 December 2026, built now by the owner's ruling DEC-14):
 *
 *  - REQ-071 (fault to confirm): "From a view of this case" and the choice of view beside it work. Confirmed: the pages service's form
 *    had no such choice at all (only "Make a blank board"), so a board could not start from a view without a script or by any means.
 *    The reading built: one control, "What the board starts with", whose choices are a blank board and each saved view the reader may
 *    see; radios for a short list and a select past six views (REQ-006), so there is no second control to leave out of step with the
 *    first.
 *  - REQ-008: a field missing shows the error summary and the field's own message.
 *  - REQ-005 and REQ-002: the pack's labelled fields, a legend for the grouped choice, one main (green) button.
 *  - REQ-054: who can see a new board is said on its own, apart from its name.
 *  - REQ-036: "New drawing as a case of its own" is not shown: the pages service does not offer it (`POST /v1/drawings` has no page).
 *
 * Every page goes through the kit (`openPage`, `submit`, `checkPage`), against the boards page's fixture Conduit (`boardsConduit.ts`),
 * which records each body sent and refuses what the real route refuses (a view that is not the reader's is 404 `view_not_found`).
 *
 * Which test fails if this is broken (rule 15):
 *  - the view chosen not sent, or sent as a blank board                           -> NB2 (shown red against the form with no choice)
 *  - a name missing said only in the summary, or the choice typed lost            -> NB3
 *  - a short list drawn as a select, or a long one as radios with no blank first   -> NB1, NB4
 *  - a view gone since the form was drawn said as a missing page or as made       -> NB6
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage, pageRuleProblems } from "../kit/pageRules.js";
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

/** The choices of "What the board starts with", by their words, as radios or as a select's options. */
function startChoices(html: string): { kind: "radios" | "select" | "none"; choices: { value: string; text: string; chosen: boolean }[] } {
  const doc = domOf(html);
  const radios = Array.from(doc.querySelectorAll<HTMLInputElement>("main input[type=radio][name=view]"));
  if (radios.length > 0) {
    return { kind: "radios", choices: radios.map((r) => ({ value: r.value, text: (doc.querySelector(`label[for="${r.id}"]`)?.textContent ?? "").trim(), chosen: r.checked })) };
  }
  const select = doc.querySelector<HTMLSelectElement>("main select[name=view]");
  if (select) return { kind: "select", choices: Array.from(select.options).map((o) => ({ value: o.value, text: o.text.trim(), chosen: o.selected })) };
  return { kind: "none", choices: [] };
}

/** The writes the page sent (the sign-in's own report, `POST /v1/session-events`, is not the page's). */
const posts = (conduit: BoardsConduit): { url: string; body: unknown }[] =>
  conduit.calls.filter((c) => c.method === "POST" && c.url !== "/v1/session-events").map((c) => ({ url: c.url, body: JSON.parse(c.body) as unknown }));

const START_LEGEND = "What the board starts with";
const BLANK = "A blank board";
const fromView = (name: string): string => `The items in the saved view ${name}`;
const MAKE = "Make the board";
const VISIBLE = "Only you can see a new board until you share it with the case.";

// The kit\'s accessibility check is slow on a busy machine: each case has a minute.
describe("the new-board form (REQ-071, REQ-008, REQ-005, REQ-002, REQ-054, REQ-036)", { timeout: 60_000 }, () => {
  it("NB1: the form asks the name and what the board starts with, each saved view the reader may see a choice, blank chosen first", async () => {
    const { page, conduit } = await open();
    expect(page.status).toBe(200);
    const doc = domOf(page.html);
    // REQ-005: a labelled field with its hint, and the grouped choice with a visible legend.
    expect(doc.querySelector("label[for=board-name]")?.textContent?.trim()).toBe("Board name");
    expect(Array.from(doc.querySelectorAll("main legend")).map((l) => l.textContent?.trim())).toContain(START_LEGEND);
    expect(startChoices(page.html)).toEqual({
      kind: "radios",
      choices: [
        { value: "", text: BLANK, chosen: true },
        { value: "v-night", text: fromView("Night berths"), chosen: false },
        { value: "v-shift", text: fromView("Shift change"), chosen: false },
      ],
    });
    // REQ-054: who sees a new board, said on its own.
    expect(page.text).toContain(VISIBLE);
    // REQ-002: one button, the main action, green (not secondary).
    const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>("main form:not([data-case-bar]) button"));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([MAKE]);
    expect(buttons[0]?.className).toMatch(/\bgovuk-button\b/);
    expect(buttons[0]?.className).not.toMatch(/secondary|warning/);
    // REQ-036: the drawing as a case of its own is not offered here.
    expect(page.text).not.toMatch(/case of its own/i);
    // The views are read once, after the list and the rights.
    expect(conduit.calls.filter((c) => c.url.endsWith("/views")).length).toBe(1);
    await checkPage(page);
  });

  it("NB2 (REQ-071): choosing a saved view and making the board, with scripts off, sends that view and shows its items on the board", async () => {
    const { page, conduit } = await open();
    const made = await submit(page, { button: MAKE }, { name: "From the berths", view: "v-night" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "From the berths", start: "view", view_id: "v-night" } }]);
    expect(made.status).toBe(200);
    expect(made.url).toBe(`${LIST}&board=b-made-1`);
    expect(domOf(made.html).querySelector("main h1")?.textContent?.trim()).toBe("From the berths");
    expect(made.text).toContain("Evening Tide");
    expect(made.text).not.toContain("Night Crane");
    // Blank stays blank: no view is sent.
    const again = await open();
    await submit(again.page, { button: MAKE }, { name: "A clean start" });
    expect(posts(again.conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "A clean start", start: "blank" } }]);
  });

  it("NB3 (REQ-008): a name missing shows the error summary and the field's own message, the choice made kept, and sends nothing", async () => {
    const { page, conduit } = await open();
    const wrong = await submit(page, { button: MAKE }, { name: "", view: "v-shift" });
    expect(wrong.status).toBe(422);
    expect(posts(conduit)).toEqual([]);
    const doc = domOf(wrong.html);
    const summary = Array.from(doc.querySelectorAll(".govuk-error-summary a")).map((a) => ({ href: a.getAttribute("href"), text: a.textContent?.trim() }));
    expect(summary).toEqual([{ href: "#board-name", text: "Enter a board name of 1 to 200 characters" }]);
    expect(doc.getElementById("board-name-error")?.textContent).toContain("Enter a board name of 1 to 200 characters");
    expect(startChoices(wrong.html).choices.find((c) => c.chosen)?.value).toBe("v-shift");
    expect(wrong.text).toContain(VISIBLE);
    await checkPage(wrong);
    // Corrected on the same page, it is made from the view kept.
    const made = await submit(wrong, { button: MAKE }, { name: "Shift board" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Shift board", start: "view", view_id: "v-shift" } }]);
    expect(made.text).toContain("Night Crane");
  });

  it("NB4: past six views the choice is a select, a blank board first, and it works the same", async () => {
    const many: SavedView[] = Array.from({ length: 7 }, (_, i) => ({ id: `v-${i + 1}`, case_id: CASE, name: `View ${i + 1}`, created_by: ALEX, shared: false, node_ids: i === 6 ? ["n-crane"] : [] }));
    const { page, conduit } = await open({ views: many });
    const choices = startChoices(page.html);
    expect(choices.kind).toBe("select");
    expect(choices.choices[0]).toEqual({ value: "", text: BLANK, chosen: true });
    expect(choices.choices.map((c) => c.value)).toEqual(["", ...many.map((v) => v.id)]);
    expect(domOf(page.html).querySelector("label[for=board-view]")?.textContent?.trim()).toBe(START_LEGEND);
    await checkPage(page);
    const made = await submit(page, { button: MAKE }, { name: "Seventh", view: "v-7" });
    expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Seventh", start: "view", view_id: "v-7" } }]);
    expect(made.text).toContain("Night Crane");
  });

  it("NB5: with no saved view, or views that cannot be read, the form says it starts blank and still makes one", async () => {
    const cases: [Partial<BoardsConduitOptions>, string][] = [
      [{ views: [] }, "A new board starts blank: this case has no saved views to start one from."],
      [{ views_answer: { status: 500, body: {} } }, "The case's saved views could not be read just now, so a new board starts blank."],
      [{ views_answer: { status: 200, body: [{ id: "v-x" }] } }, "The case's saved views could not be read just now, so a new board starts blank."],
    ];
    for (const [over, says] of cases) {
      const { page, conduit } = await open(over);
      expect(page.status).toBe(200);
      expect(startChoices(page.html).kind).toBe("none");
      expect(page.text).toContain(says);
      await checkPage(page);
      await submit(page, { button: MAKE }, { name: "Blank one" });
      expect(posts(conduit)).toEqual([{ url: `/v1/investigations/${CASE}/boards`, body: { name: "Blank one", start: "blank" } }]);
    }
  });

  it("NB6: a view gone since the form was drawn is said on its choice, nothing is made, and the form is drawn again", async () => {
    const many: SavedView[] = Array.from({ length: 8 }, (_, i) => ({ id: `v-${i + 1}`, case_id: CASE, name: `View ${i + 1}`, created_by: ALEX, shared: false, node_ids: [] }));
    const { page, conduit } = await open({ views: many });
    // Deleted after the form was drawn: the route refuses it as one that is not the reader's (the fixture reads the same list).
    many.splice(7, 1);
    const gone = await submit(page, { button: MAKE }, { name: "Too late", view: "v-8" });
    expect(gone.status).toBe(422);
    expect(conduit.audits).toEqual([]);
    const doc = domOf(gone.html);
    const message = "That saved view is no longer one you can see: choose another, or a blank board";
    expect(Array.from(doc.querySelectorAll(".govuk-error-summary a")).map((a) => [a.getAttribute("href"), a.textContent?.trim()])).toEqual([["#board-view", message]]);
    expect(doc.getElementById("board-view-error")?.textContent).toContain(message);
    expect((doc.getElementById("board-name") as HTMLInputElement | null)?.value).toBe("Too late");
    expect(startChoices(gone.html).choices.map((c) => c.value)).not.toContain("v-8");
    await checkPage(gone);
    // With fewer views, the same message on the radios' fieldset (GOV.UK's own markup: the summary links to the first radio and the
    // fieldset names the message). The kit's REQ-008 check once looked for the message on the linked input alone and flagged this
    // shape; since batch 1's kit fix (5ae434559, in batch 2 as 76f9c3c71) it reads the fieldset, so the page raises no rule at all.
    const few = VIEWS.slice(0, 2).map((v) => ({ ...v }));
    const short = await open({ views: few });
    few.splice(1, 1);
    const refused = await submit(short.page, { button: MAKE }, { name: "Too late", view: "v-shift" });
    expect(refused.status).toBe(422);
    expect(short.conduit.audits).toEqual([]);
    const fieldset = domOf(refused.html).querySelector("main form fieldset");
    expect(fieldset?.getAttribute("aria-describedby") ?? "").toMatch(/\bboard-view-error\b/);
    expect(domOf(refused.html).getElementById("board-view-error")?.textContent).toContain(message);
    expect(startChoices(refused.html).choices.map((c) => c.value)).toEqual(["", "v-night"]);
    expect(pageRuleProblems(refused.html).map((p) => p.rule)).toEqual([]);
  });
});
