/**
 * *Promote…* from a board, scripts off, and *Promotions from this board*, GOV.UK tree (slice GG4f3; ADR-143 decisions 8 and 10; ADR-145
 * decision 8; ADR-152 decisions 5, 6 and 12; FUNCTIONS row `drawing-boards`; scenario BD86 onward, written first from GG4f3's draft on the
 * owner's standing (a), D274, and his ruling on its question 8b: the deployment's highest marking is never named).
 *
 * The proof is the real service started for the GOV.UK tree against the boards fixture Conduit, which answers the sheet, the promotion and
 * the board's promotions as the routes do, in their order. The words are written here; the shared ones (`STATUS_WORDS`, `addsInWords`,
 * `startingTicks`) are the shared package's, imported by the page and never written again.
 *
 * Which test fails if the invariant is broken (rule 12):
 *  - a proposer's or reviewer's name, a reason, a revert command or an id drawn               -> BD95
 *  - a field in the wrong census list, or an answer that is not one drawn                     -> BD98
 *  - a fixture that grants what the real routes refuse, the sheet's routes still answered     -> BD100
 *  - Promote… offered on a board, or its sheet still a page                                   -> FB3 (`boards-fc8.test.ts`)
 * Each check is red against the real page with one thing changed (BD101, rule 15). The *Promote…* sheet, its post and their cases
 * (BD86 to BD94, BD96, BD97, BD99) went with `promote_to_dataset` (FC8; R127 Q3): each item drawn is submitted data. A promotion
 * already in flight is still listed here and decided in Load data (R127 Q2).
 */
import { CASE_FRAME_READS, FRAME_READS } from "../support/frameRead.js";
import type { Express } from "express";
import { afterEach, describe, expect, it } from "vitest";

import * as Real from "@ospreyflow/glass-shared";
import { utcStampOf } from "@ospreyflow/glass-shared";

import type * as Stub from "../../server/types/glassShared.js";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { PROMOTION_CENSUS } from "../../server/views/boardsWords.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor, textOf } from "../support/studioWorld.js";
import { NOT_CREATOR, boardsConduit, promotionOf, rightRefusal } from "./boardsConduit.js";
import type { Assertion, Board, BoardsConduit, BoardsConduitOptions, Call, Item, Link, PromotionRecord, Reader } from "./boardsConduit.js";
import { withoutCaseBar } from "../support/caseBar.js";

// The compiled service is checked against `server/types/glassShared.d.ts`; this holds each declaration promotion added to the package's
// own type, so that a shape the package changes and the declaration still has as it was fails `npm run typecheck`.
type Conforms<R, S> = R extends S ? true : never;
export const PROMOTION_STUB_CONFORMS_TO_THE_PACKAGE: [
  Conforms<typeof Real.STATUS_WORDS, typeof Stub.STATUS_WORDS>,
  Conforms<typeof Real.addsInWords, typeof Stub.addsInWords>,
  Conforms<typeof Real.startingTicks, typeof Stub.startingTicks>,
] = [true, true, true];

const NONE_YET = "Nothing has been promoted from this board yet.";

const PATH = "/cases/boards";
const NOWHERE = "/nothing-is-served-here";
const CASE = "c-harbour";
const UNIT = "harbour-unit";
const ALEX = "acct-alex";
const BLAKE = "acct-blake";
const boardOf = (boardId = "b-quay"): string => `${PATH}?case=${CASE}&board=${encodeURIComponent(boardId)}`;
const base = `/v1/investigations/${CASE}`;

const GRADE = { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" };
const drawnBy = (author: string, item: string, board: string, label: string): Assertion => ({ label, grading: GRADE, source_note: "Gate log", source_document: null, asserted_by: author, item_id: item, board_id: board });
const ITEMS: Item[] = [
  { id: "d-tall", type: "Person", properties: { family_name: "Unknown" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tall", "b-quay", "Tall man") },
  { id: "d-van", type: "Vehicle", properties: { name: "Grey van" }, marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-van", "b-quay", "Grey van") },
  { id: "n-vessel", type: "Vessel", properties: { name: "Morning Star" }, marking: "OFFICIAL" },
  { id: "n-rory", type: "Person", properties: { given_names: "Rory", family_name: "Halloran" }, marking: "OFFICIAL" },
  { id: "d-crew", type: "Person", properties: { family_name: "Crew" }, marking: "OFFICIAL", drawn: drawnBy(BLAKE, "i-crew", "b-shift", "Night crew") },
];
const LINKS: Link[] = [
  { id: "l-boards", type: "OWNS", source: "d-tall", target: "n-vessel", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-boards", "b-quay", "Boards at night") },
  { id: "l-tallvan", type: "KNOWS", source: "d-tall", target: "d-van", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-tallvan", "b-quay", "Drives") },
  { id: "l-same", type: "SAME_AS", source: "d-tall", target: "n-rory", marking: "OFFICIAL", drawn: drawnBy(ALEX, "i-same", "b-quay", "Same as Rory") },
];
const BOARDS: Board[] = [
  { id: "b-quay", case_id: CASE, name: "Quay sketch", created_by: ALEX, created_at: "2026-11-10T09:30:00Z", shared: true, references: ["n-vessel", "n-rory"], drawn: ["d-tall", "d-van"] },
  { id: "b-shift", case_id: CASE, name: "Night shift", created_by: BLAKE, created_at: "2026-10-21T22:15:00Z", shared: true, references: [], drawn: ["d-crew"] },
];
const PAST: PromotionRecord[] = [
  { id: "p-old", board_id: "b-quay", status: "committed", nodes: 2, links: 1, marking: "OFFICIAL", left_out: [], proposed_at: "2026-11-20T09:00:00Z", dataset_name: "Port records" },
  { id: "p-rejected", board_id: "b-quay", status: "rejected", nodes: 1, links: 0, marking: "OFFICIAL", left_out: [], proposed_at: "2026-11-21T09:00:00Z", dataset_name: "Port records" },
  { id: "p-secret", board_id: "b-quay", status: "committed", nodes: 1, links: 0, marking: "SECRET", left_out: [], proposed_at: "2026-11-22T09:00:00Z", dataset_name: "Sealed records" },
];

const conduits: BoardsConduit[] = [];
afterEach(async () => {
  while (conduits.length > 0) await conduits.pop()?.stop();
});

interface World {
  app: Express;
  conduit: BoardsConduit;
  options: BoardsConduitOptions;
  reader: Reader;
  cookie: string;
  csrf: string;
}
interface WorldOptions extends Partial<Omit<BoardsConduitOptions, "readers">> {
  rights?: string[];
  editorCases?: string[];
  as?: string;
}
const READS = ["investigate", "submit_data"];

async function world(options: WorldOptions = {}): Promise<World> {
  const token = bearer();
  const { rights, editorCases, as, ...rest } = options;
  const reader: Reader = { token, id: as ?? ALEX, unit: UNIT, rights: rights ?? READS, cases: [CASE], editorCases: editorCases ?? [], clearance: "OFFICIAL-SENSITIVE" };
  const conduitOptions: BoardsConduitOptions = { readers: [reader], cases: [{ id: CASE, owning_unit: UNIT }], boards: BOARDS, items: ITEMS, links: LINKS, promotions: PAST, ...rest };
  const conduit = await boardsConduit(conduitOptions);
  conduits.push(conduit);
  const app = createApp({
    store: new MemorySessionStore({ clock: testClock() }),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 4096, upstreamTimeoutSeconds: 2 },
  });
  const res = await request(app).get("/session/sign-in");
  const cookie = cookieFrom(res);
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, options: conduitOptions, reader, cookie, csrf: csrfFromPage(home.text) };
}

const getAs = (w: World, path: string) => request(w.app).get(path).set("Cookie", w.cookie);

// The case bar is the frame's, as the sign-out is (0.7.5 batch 8): this page's own checks are of its own content.
const strip = (html: string): string => withoutCaseBar(html).replace(/<!--[\s\S]*?-->/g, "");
const unescape = (s: string): string => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const mainText = (html: string): string => unescape(textOf(mainOf(html)));
const withoutNonce = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"');
/** The *Promotions from this board* table's rows: what it added, its status, the dataset, when. */
const promotionRows = (html: string): string[][] => {
  const table = /<caption\b[^>]*>Promotions from this board<\/caption>([\s\S]*?)<\/table>/.exec(mainOf(html))?.[1] ?? "";
  return [...table.matchAll(/<tr\b[^>]*>\s*<th scope="row"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)].map((r) => [unescape(textOf(r[1] as string)).trim(), ...[...(r[2] as string).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => unescape(textOf(c[1] as string)).trim())]);
};
const notFoundProblems = (res: { status: number; text: string }, unknown: { status: number; text: string }): string[] =>
  res.status === 404 && unknown.status === 404 && withoutNonce(res.text) === withoutNonce(unknown.text) ? [] : ["not the page of a path nothing serves"];

// ------------------------------------------------------------------------------------------------ the checks (BD101 plants on each)

/** The board's promotions: never a name, a reason, a command or an id. */
function promotionsProblems(html: string): string[] {
  // A load's id is matched where a word starts: FE3's drop form posts `action=upload-picture`, whose "upload-picture" holds "load-p".
  const main = mainOf(html);
  return ["Pat Proposer", "Robin Reviewer", "acct-", "ospreyflow revert-load", "load-p", "Not graded enough", "p-old", "ds-port"]
    .filter((word) => (word === "load-p" ? /(?<![A-Za-z])load-p/.test(main) : main.includes(word)))
    .map((word) => `the page shows ${word}`);
}

// ------------------------------------------------------------------------------------------------ the cases

describe("Promotions from this board, GOV.UK tree (scenario BD, slice GG4f3; FC8)", () => {
  it("BD95: the board's promotions, for any reader, in the route's order: what, status, dataset, when; no name, reason, command or id", async () => {
    const w = await world({ as: BLAKE });
    const res = await getAs(w, boardOf());
    expect(promotionRows(res.text)).toEqual([
      ["2 items and 1 link", "Committed", "Port records", utcStampOf("2026-11-20T09:00:00Z")],
      ["1 item", "Rejected", "Port records", utcStampOf("2026-11-21T09:00:00Z")],
    ]);
    expect(promotionsProblems(res.text)).toEqual([]);
    expect(mainText(res.text)).not.toContain("Sealed records");
    const none = await world({ promotions: [] });
    const page = await getAs(none, boardOf());
    expect(mainText(page.text)).toContain(NONE_YET);
    expect(promotionRows(page.text)).toEqual([]);
  });

  it("BD98: each census field where it belongs, and an answer that is not the route's is could-not-be-read", async () => {
    const w = await world();
    const list = (await (await fetch(`${w.conduit.url}${base}/boards/b-quay/promotions`, { headers: { Authorization: `Bearer ${w.reader.token}` } })).json()) as { promotions: Record<string, unknown>[] };
    const pageOf = async (options: WorldOptions): Promise<string> => mainOf((await getAs(await world(options), boardOf())).text).replace(/name="_csrf" value="[^"]*"/g, 'name="_csrf" value="T"');
    const real = await pageOf({ promotions_answer: { status: 200, body: list } });
    const OTHER: Record<string, unknown> = { id: "p-x", load_id: "load-x", trigger: "layer_merge", dataset_id: "ds-x", dataset_name: "Other records", case_id: "c-x", case_name: "Other case", board_id: "b-other", proposed_by: "acct-x", proposed_by_name: "Someone", reviewed_by: "acct-y", reviewed_by_name: "Another", reviewed_at: "2026-11-23T09:00:00Z", reason: "A reason.", proposed_at: "2026-11-24T09:00:00Z", status: "awaiting_review", nodes: 7, links: 3, left_out: [{ item_id: "i-x", label: "Other", why: "A why." }], revert_command: "ospreyflow revert-load load-x", may_review: true, why_not: "Why not." };
    const found: string[] = [];
    const lists = PROMOTION_CENSUS.Promotion;
    const drawn: readonly string[] = lists.drawn;
    const checked: readonly string[] = lists.checked;
    const left: readonly string[] = lists.left;
    for (const field of [...drawn, ...checked, ...left]) {
      const l = structuredClone(list);
      (l.promotions[0] as Record<string, unknown>)[field] = OTHER[field];
      const changed = await pageOf({ promotions_answer: { status: 200, body: l } });
      const unread = /could not be read just now/.test(changed) && !/could not be read just now/.test(real);
      if (drawn.includes(field) && (changed === real || unread)) found.push(`Promotion.${field} is drawn but changes no page that is still drawn`);
      if (checked.includes(field) && !unread) found.push(`Promotion.${field} is checked but the page still draws from it`);
      if (left.includes(field) && changed !== real) found.push(`Promotion.${field} is left out but changes the page`);
    }
    expect(found).toEqual([]);
    expect(Object.keys(PROMOTION_CENSUS)).toEqual(["Promotion", "LeftOut"]);
    expect(await pageOf({ promotions_answer: { status: 200, body: { promotions: [{ status: "committed" }] } } })).toContain("The promotions from this board could not be read just now.");
  }, 30_000);

  it("BD100: the fixture refuses as the routes do: the sheet's path is the router's 404 and a post the router's 405; the list asks investigate and lists only what the reader is cleared for", async () => {
    const w = await world();
    const t = w.reader.token;
    const ask = async (token: string, method: string, path: string): Promise<{ status: number; body: unknown }> => {
      const res = await fetch(`${w.conduit.url}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
      return { status: res.status, body: JSON.parse((await res.text()) || "null") as unknown };
    };
    const listPath = `${base}/boards/b-quay/promotions`;
    expect((await ask(t, "GET", `${base}/boards/b-quay/promotion-sheet`)).status).toBe(404);
    expect(await ask(t, "POST", listPath)).toEqual({ status: 405, body: { detail: "Method Not Allowed" } });
    const unrighted = await world({ rights: ["submit_data"] });
    const refused = await fetch(`${unrighted.conduit.url}${listPath}`, { headers: { Authorization: `Bearer ${unrighted.reader.token}` } });
    expect([refused.status, await refused.json()]).toEqual([403, rightRefusal("investigate")]);
    const listed = (await ask(t, "GET", listPath)).body as { promotions: { id: string }[] };
    expect(listed.promotions.map((p) => p.id)).toEqual(["p-old", "p-rejected"]);
    expect(w.conduit.audits).toEqual([]);
  });

  it("BD101: the promotions' check fails for a name or a command drawn", async () => {
    const w = await world();
    const real = (await getAs(w, boardOf())).text;
    expect(promotionsProblems(real)).toEqual([]);
    expect(promotionsProblems(real.replace("</main>", "<p>Pat Proposer</p></main>"))).not.toEqual([]);
    expect(promotionsProblems(real.replace("</main>", "<p>ospreyflow revert-load load-p-old</p></main>"))).not.toEqual([]);
    // FE3 review M2: a load's id alone, in the shapes a page would carry it, caught by "load-p" and by nothing else.
    expect(promotionsProblems(real.replace("</main>", "<p>load-p7</p></main>"))).toEqual(["the page shows load-p"]);
    expect(promotionsProblems(real.replace("</main>", '<p><a href="/promotions?load=load-p7">The load</a></p></main>'))).toEqual(["the page shows load-p"]);
  });
});
