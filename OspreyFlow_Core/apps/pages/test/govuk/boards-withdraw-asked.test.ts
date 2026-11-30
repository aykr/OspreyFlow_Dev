/**
 * What a withdrawal's banner names when more than one withdrawal has been asked about (slice GG4d, question 7 (a); scenario BD,
 * the withdrawal's rows). The banner's names come from the confirmation page's own read, kept in the session, because the post
 * makes one call and reads nothing. One person may hold two confirmation pages open, in two tabs: each withdrawal is still said
 * by its own item's name, and a link its confirmation's read showed is named, never said to be "on another board".
 */
import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { boardsConduit } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, Item, Link } from "./boardsConduit.js";

const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BOARD = `/cases/boards?case=${CASE}&board=b-quay`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (item: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Seen from the wall", source_document: null, asserted_by: ALEX, item_id: item, board_id: "b-quay" });

const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy("i-tall", "Tall man") },
  { id: "d-lark", type: "Person", properties: { family_name: "Lark" }, marking: "OFFICIAL", drawn: drawnBy("i-lark", "Lark") },
  { id: "n-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "d-crane", type: "Person", properties: { family_name: "Crane" }, marking: "OFFICIAL", drawn: { ...drawnBy("i-crane", "Crane driver"), board_id: "b-yard" } },
];
const LINKS: Link[] = [
  { id: "l-boards", type: "OWNS", source: "d-tall", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy("i-boards", "Boards at night") },
  { id: "l-minds", type: "OWNS", source: "d-lark", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy("i-minds", "Minds the boat") },
  { id: "l-cab", type: "OWNS", source: "d-crane", target: "n-vessel", marking: "OFFICIAL", drawn: { ...drawnBy("i-cab", "Watches from the cab"), board_id: "b-yard" } },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: false, references: ["n-vessel"], drawn: ["d-tall", "d-lark"] },
  { id: "b-yard", case_id: CASE, name: "Yard sketch", created_by: ALEX, created_at: "2026-11-11T09:30:00Z", shared: false, references: ["n-vessel"], drawn: ["d-crane"] },
];
const YARD = `/cases/boards?case=${CASE}&board=b-yard`;

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

async function world() {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ALEX, unit: UNIT, rights: ["investigate", "draw_on_boards"], cases: [CASE], viewerCases: [], clearance: "OFFICIAL-SENSITIVE" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: BOARDS,
    items: ITEMS,
    links: LINKS,
  });
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const csrf = csrfFromPage((await request(app).get("/").set("Cookie", cookie)).text);
  const get = (path: string) => request(app).get(path).set("Cookie", cookie);
  const withdraw = (item: string, board = BOARD) =>
    request(app).post(board).set("Cookie", cookie).type("form").send(new URLSearchParams({ _csrf: csrf, action: "withdraw", item }).toString());
  /** The notification banner's one sentence, as the board's next view says it. */
  const banner = async (board = BOARD): Promise<string> => textOf(/<p class="govuk-notification-banner__heading">([\s\S]*?)<\/p>/.exec((await get(board)).text.split("<main")[1] ?? "")?.[1] ?? "");
  return { get, withdraw, banner };
}

describe("two withdrawals asked about before either is made (slice GG4d, question 7 (a))", () => {
  it("each is said by its own item's name and its own links, whichever page was opened last", async () => {
    const w = await world();
    expect((await w.get(`${BOARD}&withdraw=i-tall`)).status).toBe(200);
    expect((await w.get(`${BOARD}&withdraw=i-lark`)).status).toBe(200);

    expect((await w.withdraw("i-tall")).status).toBe(303);
    expect(await w.banner()).toBe("Tall man withdrawn, with 1 link drawn to it (Boards at night). It is kept in the audit.");

    expect((await w.withdraw("i-lark")).status).toBe(303);
    expect(await w.banner()).toBe("Lark withdrawn, with 1 link drawn to it (Minds the boat). It is kept in the audit.");
  });

  it("a confirmation opened on another board takes nothing from the first board's: each is said by its own name and links", async () => {
    const w = await world();
    expect((await w.get(`${BOARD}&withdraw=i-tall`)).status).toBe(200);
    expect((await w.get(`${YARD}&withdraw=i-crane`)).status).toBe(200);

    expect((await w.withdraw("i-tall")).status).toBe(303);
    expect(await w.banner()).toBe("Tall man withdrawn, with 1 link drawn to it (Boards at night). It is kept in the audit.");

    expect((await w.withdraw("i-crane", YARD)).status).toBe(303);
    expect(await w.banner(YARD)).toBe("Crane driver withdrawn, with 1 link drawn to it (Watches from the cab). It is kept in the audit.");
  });
});
