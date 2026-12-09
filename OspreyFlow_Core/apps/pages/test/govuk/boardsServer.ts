/**
 * The pages server started for the GOV.UK tree against the boards page's fixture Conduit (`boardsConduit.ts`), for the boards page's
 * keyboard and scripts-off specs (slices GG4a and GG4c; scenario BD14, BD15, BD28 and BD29). One synthetic case with two boards: one with a drawn item, a loaded
 * one and a drawn link between them, and one with nothing on it. The signed-in person made both, holds a level on the case and the right
 * to investigate, and the right to draw only in a spec that asks for it (`DRAWS`: slice GG4c's writes). The case's own routes are the cases page's fixture's (`casesConduit.ts`), so the way back to the case lands on its real
 * page: one address in front of both fixtures sends each request to the one that models its route, unchanged.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { request as forward, createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { boardsConduit } from "./boardsConduit.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Board, Item, Link, SavedView } from "./boardsConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const UNIT = "keyboard-unit";
const ME = "acct-k";
const CASE = "k-harbour";
const assertion = (item: string, label: string): NonNullable<Item["drawn"]> => ({
  label,
  grading: { scheme: "5x5x5", source: "B", intelligence: "2", handling: "1" },
  source_note: "Seen from the quay",
  source_document: null,
  asserted_by: ME,
  item_id: item,
  board_id: "k-quay",
});
const ITEMS: Item[] = [
  { id: "k-vessel", type: "Vessel", properties: { name: "Evening Tide" }, marking: "OFFICIAL" },
  { id: "k-tall", type: "Person", properties: {}, marking: "OFFICIAL", drawn: assertion("i-k-tall", "Tall man") },
  // On no board: a loaded item the matcher finds alike (slice GG4f1), in no table.
  { id: "k-mann", type: "Person", properties: { given_names: "Tom", family_name: "Mann" }, marking: "OFFICIAL" },
];
const LINKS: Link[] = [{ id: "k-boards", type: "BOARDS", source: "k-tall", target: "k-vessel", marking: "OFFICIAL", drawn: assertion("i-k-boards", "Boards at night") }];
const BOARDS: Board[] = [
  { id: "k-quay", case_id: CASE, name: "Quay sketch", created_by: ME, created_at: "2026-11-10T09:30:00Z", shared: true, references: ["k-vessel"], drawn: ["k-tall"] },
  { id: "k-empty", case_id: CASE, name: "Empty start", created_by: ME, created_at: "2026-11-11T09:30:00Z", shared: false, references: [], drawn: [] },
];

export const BOARDS_PATH = `/cases/boards?case=${CASE}`;
export const QUAY_PATH = `/cases/boards?case=${CASE}&board=k-quay`;
/** The stops of the list, in the page's own order: the skip link, the layout's sign-out, each board's link, the ways back. */
export const LIST_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Board", { submitted: true }), "a: Quay sketch", "a: Empty start", "a: Back to this case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** The stops of a board: the skip link, the sign-out, the way back to the case's boards, the way back to Home; the tables add none. */
export const BOARD_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Board", { submitted: true }), "a: Back to this case's boards", "a: Back to Home", ...FOOTER_TAB_STOPS];

/** The stops of the list and of the board not yet shared, for a person who may draw: the writes' controls in their places. */
// The helper names a stop by its own text, and a text field has none: its label is checked by name where it is typed into (BK4).
export const DRAW_LIST_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Board", { submitted: true }), "a: Quay sketch", "a: Empty start", "input: ", "button: Make the board", "a: Back to this case", "a: Back to Home", ...FOOTER_TAB_STOPS];
// The empty board offers drawing's one link that needs no item (slice GG4d), before the board's own writes.
export const DRAW_BOARD_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Board", { submitted: true }), "a: Add an item", "button: Share with the case", "a: Delete this board", "a: Back to this case's boards", "a: Back to Home", ...FOOTER_TAB_STOPS];
export const CONFIRM_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Board", { submitted: true }), "button: Delete board", "a: Cancel and go back to the board", "a: Back to Home", ...FOOTER_TAB_STOPS];
export const EMPTY_PATH = `/cases/boards?case=${CASE}&board=k-empty`;
/** The rights of a person who may make, share and delete boards. */
export const DRAWS = ["investigate", "submit_data"];

/** The boards, items and links the service is started against. */
export interface BoardsWorld {
  boards: Board[];
  items: Item[];
  links: Link[];
  /** GG4e2: the layout route's answer in place of its own, and each body it was sent. */
  layout_answer?: { status: number; body: unknown };
  layout_calls?: string[];
  /** The suggestions the matches route sends (slice GG4f1): none unless given. */
  matches?: { drawn: string; loaded: string; score: number; why: string }[];
  /** The case's saved views a new board may start from (REQ-071, 0.7.5): when given, the views' list is the boards fixture's, which
   * also makes a board from one; otherwise the cases fixture's, which holds none. */
  views?: SavedView[];
}
/** The keyboard world with one saved view of the loaded vessel (REQ-071). */
export const VIEW_WORLD = (): BoardsWorld => ({ ...KEYBOARD_WORLD, views: [{ id: "k-night", case_id: CASE, name: "Night berths", created_by: ME, shared: false, node_ids: ["k-vessel"] }] });
export const KEYBOARD_WORLD: BoardsWorld = { boards: BOARDS, items: ITEMS, links: LINKS, matches: [{ drawn: "k-tall", loaded: "k-mann", score: 0.8, why: "a name alike" }] };
export const KEYBOARD_CASE = CASE;
export const KEYBOARD_PERSON = ME;

export async function withBoards(assets: Assets, run: (base: string) => Promise<void>, rights: string[] = ["investigate"], world: BoardsWorld = KEYBOARD_WORLD): Promise<void> {
  const token = bearer();
  const conduit = await boardsConduit({
    readers: [{ token, id: ME, unit: UNIT, rights, cases: [CASE], clearance: "OFFICIAL" }],
    cases: [{ id: CASE, owning_unit: UNIT }],
    boards: world.boards,
    items: world.items,
    links: world.links,
    ...(world.layout_answer ? { layout_answer: world.layout_answer } : {}),
    ...(world.layout_calls ? { layout_calls: world.layout_calls } : {}),
    matches: world.matches ?? [],
    ...(world.views ? { views: world.views } : {}),
  });
  const cases = await casesConduit(byRole({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { [CASE]: "author" } }],
    cases: [{ id: CASE, name: "Harbour watch", created_at: "2026-10-02T09:05:00Z", created_by: ME, owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
  }));
  // Each request to whichever fixture models its route: the boards' routes to the boards fixture, every other to the cases fixture.
  const front = createServer((req, res) => {
    // Drawing's routes too (slice GG4d): a drawn item's own (`board-items`) and the model (`/v1/ontology`).
    const views = world.views !== undefined && /^\/v1\/investigations\/[^/]+\/views$/.test(req.url ?? "");
    // FC9: the person's own id (`/v1/me`), an item's own read and a link's ends, which its chooser reads, are the boards fixture's too.
    const target = new URL(views || /^\/v1\/(?:investigations\/[^/]+\/(?:boards|board-items)(?:\/|$|\?)|investigations\/[^/]+\/nodes\/[^/]+\/documents$|investigations\/[^/]+\/links\/[^/]+\/ends$|me$|me\/rights$|ontology$)/.test(req.url ?? "") ? conduit.url : cases.url);
    const onward = forward({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  const frontUrl = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: frontUrl,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await new Promise<void>((resolve) => front.close(() => resolve()));
    await cases.stop();
    await conduit.stop();
  }
}

export async function openBoards(page: Page, base: string, path = BOARDS_PATH): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}
