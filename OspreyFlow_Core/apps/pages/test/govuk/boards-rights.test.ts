/**
 * A refusal for want of a right, on the boards pages (0.7.5 batch 3, REQ-044; the F1 look of 2 December 2026, finding 3): where the
 * Conduit refuses with `403 {"detail": {"error": "right_required", "right": <right>}}`, the page says which right is needed, in words,
 * and to ask an administrator. It does not say "Page not found". The right is checked by the route before the case's gate, so the same
 * refusal comes for a case that exists and one that does not: saying it tells nothing of a case (rule 3), and RR1 holds that.
 *
 * A case or a board the person may not see stays the not-found page (BD5); a level too low on the case says the level and whom to ask.
 *
 * Which test fails if this is broken (rule 15):
 *  - a read refused for the right said as a missing page, or naming the right's code         -> RR1, RR2 (shown red against the page
 *                                                                                              that turned every 4xx into the 404)
 *  - the form left out with no word of why, for a person without the right to draw            -> RR3
 *  - a write refused for the right or the level said with no next step                         -> RR4, RR5
 *  - drawing's and promotion's writes refused for the right said as a missing page or "cannot"  -> RR6
 */
import { afterEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import { closeAll, openPage } from "../kit/page.js";
import type { OpenedPage } from "../kit/page.js";
import { checkPage } from "../kit/pageRules.js";
import { submit } from "../kit/scriptsOff.js";
import { csrfFromPage, request } from "../support/http.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Board, BoardsConduit, BoardsConduitOptions, Item } from "./boardsConduit.js";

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

async function open(path: string, rights: string[], over: Partial<BoardsConduitOptions> & { viewerCases?: string[] } = {}): Promise<{ page: OpenedPage; conduit: BoardsConduit }> {
  const token = bearer();
  const { viewerCases, ...rest } = over;
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights, cases: [CASE], viewerCases: viewerCases ?? [], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: [],
    ...rest,
  });
  conduits.push(conduit);
  const page = await openPage(path, {
    recording: { answers: [] },
    app: { identityProvider: providerFor(token), forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 } },
  });
  return { page, conduit };
}

const h1 = (html: string): string => (new JSDOM(html).window.document.querySelector("main h1")?.textContent ?? "").trim();
const mainText = (html: string): string => (new JSDOM(html).window.document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim();
const NOT_FOUND = "Page not found";
const ASK = "Ask an administrator to give it to you.";

/** A post by hand, as a browser with no script would send the form, with this session's anti-forgery token. */
async function postAs(page: OpenedPage, path: string, fields: Record<string, string>): Promise<{ status: number; text: string }> {
  const res = await request(page.app).post(path).set("Cookie", page.cookie).type("form").send(new URLSearchParams({ _csrf: csrfFromPage(page.html), ...fields }).toString());
  return { status: res.status, text: res.text };
}

// The kit\'s accessibility check is slow on a busy machine: each case has a minute.
describe("a refusal for want of a right says the right (REQ-044)", { timeout: 60_000 }, () => {
  it("RR1: the case's boards, read without the right to investigate, say the right and to ask an administrator, never a missing page", async () => {
    const { page } = await open(LIST, []);
    expect(page.status).toBe(403);
    expect(h1(page.html)).toBe("You cannot see this case's boards");
    expect(mainText(page.html)).toContain(`You need the right to investigate. ${ASK}`);
    expect(page.text).not.toContain(NOT_FOUND);
    expect(page.html).not.toMatch(/right_required|"investigate"/);
    await checkPage(page);
    // The route checks the right before the case: a case that does not exist is refused alike, so the page tells nothing of a case.
    const none = await open("/cases/boards?case=c-no-such-case", []);
    expect(none.page.status).toBe(403);
    expect(mainText(none.page.html).replace(/c-no-such-case/g, CASE)).toBe(mainText(page.html));
  });

  it("RR2: a board read without the right to investigate is told the same", async () => {
    const { page } = await open(BOARD, []);
    expect(page.status).toBe(403);
    expect(h1(page.html)).toBe("You cannot see this case's boards");
    expect(mainText(page.html)).toContain(`You need the right to investigate. ${ASK}`);
    await checkPage(page);
  });

  it("RR3: a person without the right to draw on boards is told why there is no new-board form, and whom to ask", async () => {
    const { page } = await open(LIST, ["investigate"]);
    expect(page.status).toBe(200);
    expect(new JSDOM(page.html).window.document.querySelector("main form:not([data-case-bar])")).toBeNull(); // the case bar is the frame's (0.7.5 batch 8)
    expect(mainText(page.html)).toContain(`To make a board here, you need the right to draw on boards. ${ASK}`);
    await checkPage(page);
  });

  it("RR4: a make refused by the route for the right says the right, with a way back", async () => {
    // The rights read said both; the route refuses (the right was taken away since): the route decides.
    const { page } = await open(LIST, ["investigate"], { rights_answer: { status: 200, body: { rights: ["draw_on_boards", "investigate"] } } });
    const refused = await submit(page, { button: "Make the board" }, { name: "Supply routes" });
    expect(refused.status).toBe(403);
    expect(h1(refused.html)).toBe("You cannot make boards in this case");
    expect(mainText(refused.html)).toContain(`You need the right to draw on boards. ${ASK}`);
    expect(refused.text).toContain("Back to this case's boards");
    await checkPage(refused);
  });

  it("RR5: a make refused for the case's level says the level and whom to ask", async () => {
    const { page } = await open(LIST, ["investigate", "draw_on_boards"], { viewerCases: [CASE] });
    const refused = await submit(page, { button: "Make the board" }, { name: "Supply routes" });
    expect(refused.status).toBe(403);
    expect(h1(refused.html)).toBe("You cannot make boards in this case");
    expect(mainText(refused.html)).toContain("You need the Editor level on this case. Ask the case's Author to give it to you.");
    expect(refused.html).not.toMatch(/editor access is needed|this account has/);
    await checkPage(refused);
  });

  it("RR6: drawing's and promotion's writes refused for the right say the right, never a missing page", async () => {
    const { page } = await open(BOARD, ["investigate"]);
    expect(page.status).toBe(200);
    const drawn = await postAs(page, BOARD, { action: "withdraw", item: "i-tall" });
    expect(drawn.status).toBe(403);
    expect(h1(drawn.text)).toBe("You cannot draw on this board");
    expect(mainText(drawn.text)).toContain(`You need the right to draw on boards. ${ASK}`);
    await checkPage({ html: drawn.text, url: BOARD });
    const promoted = await postAs(page, BOARD, { action: "promote", item: "d-tall" });
    expect(promoted.status).toBe(403);
    expect(mainText(promoted.text)).toContain(`You need the right to promote to a dataset. ${ASK}`);
    expect(promoted.text).not.toContain(NOT_FOUND);
    await checkPage({ html: promoted.text, url: BOARD });
  });
});
