/**
 * The pages server started for the GOV.UK tree against the timeline page's fixture Conduit (`timelineConduit.ts`), for the timeline's
 * keyboard and scripts-off specs (slice GG3c; scenario TL6). Synthetic throughout: a case with events on a few days and hours, a case
 * with none of its own whose dataset's events are held by the first, both of one unit. The way back to a case is followed too, so the
 * cases' own routes are answered by GR1a's fixture (`casesConduit.ts`): one front server sends the analytics and holders paths to the one
 * and every other path to the other, each refusing as the real routes do. The signed-in person holds a level on both cases and the
 * right to investigate. Every port is a free one the system gives (port 0).
 */
import { createServer, request as httpRequest } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import { timelineConduit } from "./timelineConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const UNIT = "keyboard-unit";
export const CASE_ID = "k-harbour";
export const EMPTY_ID = "k-reader";
/** FC6: a case of 60 events in one week, so the List view has a second page. */
export const BUSY_ID = "k-busy";

/** The stops of the count over time: the skip link, the sign-out, the other view, the way back to the case, the way back to Home. */
// GG3h: the window form's two boxes and Show come after the other view's link. The frame (FRM1) draws the place the reader's rights
// open before the sign-out, the account link after it, and the footer's two links last.
const WINDOW_STOPS = ["input: From", "input: To", "button: Show"];
/** FC6 part 4: the kinds' form after the window's: a box a kind (the case's two, Called and Met), then Show these kinds. */
const kindStops = (n: number): string[] => [...Array.from({ length: n }, () => "input: "), "button: Show these kinds"];
const KINDS = kindStops(2);
/** FC6 part 5: Save as a trend, where the page has a length to count back over: the title, then Save as a trend. */
const TREND = ["input: ", "button: Save as a trend"];
const TOP = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Timeline", { submitted: true })];
const FOOT = ["a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
// FC6: List is the third view; on the count over time, Show one week at a time follows the window form.
export const TIME_TAB_ORDER = [...TOP, "a: By weekday and hour", "a: List", ...WINDOW_STOPS, ...KINDS, "a: Show one week at a time", ...TREND, ...FOOT];
/** FC6 part 3: the count over time with scripts on: the module shows the player after the title, so Play and the checked speed come first. */
export const TIME_SCRIPTED_TAB_ORDER = [...TOP, "button: Play", "input: ", "a: By weekday and hour", "a: List", ...WINDOW_STOPS, ...KINDS, "a: Show one week at a time", ...TREND, ...FOOT];
/** The grid's: the same, with the other views' links the count over time and the list, and no week by week. */
export const WEEK_TAB_ORDER = [...TOP, "a: Over time", "a: List", ...WINDOW_STOPS, ...KINDS, ...FOOT];
/** A case with no events: the case named as holding them is a stop in the sentence, before the ways back. */
export const ELSEWHERE_TAB_ORDER = [...TOP, "a: By weekday and hour", "a: List", ...WINDOW_STOPS, "a: Harbour watch", ...FOOT];
/** FC6: the List view of the case's five events, each event's words a stop, newest first (the fixture names each end by its place). */
export const LIST_TAB_ORDER = [...TOP, "a: Over time", "a: By weekday and hour", ...WINDOW_STOPS, ...KINDS, ...[4, 3, 2, 1, 0].map((i) => `a: Caller ${i} to Number ${i}`), ...FOOT];
/** FC6: an event chosen on the List view: its items and Show on the graph come before the window form's list of events. */
export const CHOSEN_TAB_ORDER = [...TOP, "a: Over time", "a: By weekday and hour", ...WINDOW_STOPS, ...KINDS, "a: Caller 2", "a: Number 2", "a: Only events with Caller 2", "a: Only events with Number 2", "a: Show on the graph", ...[4, 3, 2, 1, 0].map((i) => `a: Caller ${i} to Number ${i}`), ...FOOT];
/** FC6: the week of 2 to 8 March on the count over time: the weeks either side, then the week's five events, before the chart's table. */
export const THIS_WEEK_TAB_ORDER = [...TOP, "a: By weekday and hour", "a: List", ...WINDOW_STOPS, "a: Show the whole case", "a: Show these dates on the graph", ...KINDS, "a: Previous week", "a: Next week", ...[4, 3, 2, 1, 0].map((i) => `a: Caller ${i} to Number ${i}`), ...TREND, ...FOOT];

// FC6 part 4: the fourth (the 7th's, at 22:00) is a meeting, so the case has two kinds; the rest are calls.
const EVENTS = ["2026-03-02T09:00:00Z", "2026-03-02T09:30:00Z", "2026-03-04T14:00:00Z", "2026-03-07T22:00:00Z", "2026-03-08T07:00:00Z"].map((at, i) => ({ at, ...(i === 3 ? { edge_type: "MET" } : {}) }));
/** Sixty events from 2 to 8 March, a minute apart from 09:00 each day. */
const BUSY = Array.from({ length: 60 }, (_, i) => ({ at: `2026-03-0${2 + (i % 7)}T09:${String(Math.floor(i / 7)).padStart(2, "0")}:00Z` }));

export async function withTimeline(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const levels = { [CASE_ID]: "viewer" as const, [EMPTY_ID]: "viewer" as const, [BUSY_ID]: "viewer" as const };
  const timeline = await timelineConduit({
    readers: [{ token, unit: UNIT, rights: ["investigate", "run_analysis"], levels, clearance: 0 }],
    cases: [
      { id: CASE_ID, name: "Harbour watch", owning_unit: UNIT, datasets: ["k-ds"], events: EVENTS },
      { id: EMPTY_ID, name: "Harbour reader", owning_unit: UNIT, datasets: ["k-ds"], events: [] },
      { id: BUSY_ID, name: "Busy quay", owning_unit: UNIT, datasets: ["k-busy-ds"], events: BUSY },
    ],
  });
  const caseOf = (id: string, name: string) => ({ id, name, created_at: "2026-10-02T09:05:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } });
  const cases = await casesConduit(byRole({
    readers: [{ token, unit: UNIT, rights: ["investigate", "run_analysis"], levels }],
    cases: [caseOf(CASE_ID, "Harbour watch"), caseOf(EMPTY_ID, "Harbour reader"), caseOf(BUSY_ID, "Busy quay")],
  }));
  // One front: the analytics and the holders to the timeline's fixture, every other path to the cases fixture.
  const front: Server = createServer((req, res) => {
    const ours = /^\/v1\/(?:analytics\/|investigations\/[^/]+\/events\/holders)/.test(req.url ?? "");
    const target = new URL(ours ? timeline.url : cases.url);
    const upstream = httpRequest({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    req.pipe(upstream);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: `http://127.0.0.1:${(front.address() as AddressInfo).port}`,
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
    front.closeAllConnections();
    await new Promise<void>((resolve) => front.close(() => resolve()));
    await timeline.stop();
    await cases.stop();
  }
}

/** The page's address; `more` is the rest of its query as written (`&from=…&to=…`, `&event=…`, `&page=…`). */
export const timelinePath = (id: string, view?: "time" | "week" | "list", more = ""): string => `/cases/timeline?case=${id}${view === undefined ? "" : `&view=${view}`}${more}`;

export async function openTimeline(page: Page, base: string, id: string, view?: "time" | "week" | "list", more = ""): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${timelinePath(id, view, more)}`);
}
