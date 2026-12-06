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

/** The stops of the count over time: the skip link, the sign-out, the other view, the way back to the case, the way back to Home. */
// GG3h: the window form's two boxes and Show come after the other view's link. The frame (FRM1) draws the place the reader's rights
// open before the sign-out, the account link after it, and the footer's two links last.
const WINDOW_STOPS = ["input: From", "input: To", "button: Show"];
export const TIME_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Timeline"), "a: By weekday and hour", ...WINDOW_STOPS, "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** The grid's: the same, with the other view's link the count over time. */
export const WEEK_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Timeline"), "a: Over time", ...WINDOW_STOPS, "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** A case with no events: the case named as holding them is a stop in the sentence, before the ways back. */
export const ELSEWHERE_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops("Timeline"), "a: By weekday and hour", ...WINDOW_STOPS, "a: Harbour watch", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

const EVENTS = ["2026-03-02T09:00:00Z", "2026-03-02T09:30:00Z", "2026-03-04T14:00:00Z", "2026-03-07T22:00:00Z", "2026-03-08T07:00:00Z"].map((at) => ({ at }));

export async function withTimeline(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const levels = { [CASE_ID]: "viewer" as const, [EMPTY_ID]: "viewer" as const };
  const timeline = await timelineConduit({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels, clearance: 0 }],
    cases: [
      { id: CASE_ID, name: "Harbour watch", owning_unit: UNIT, datasets: ["k-ds"], events: EVENTS },
      { id: EMPTY_ID, name: "Harbour reader", owning_unit: UNIT, datasets: ["k-ds"], events: [] },
    ],
  });
  const caseOf = (id: string, name: string) => ({ id, name, created_at: "2026-10-02T09:05:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } });
  const cases = await casesConduit(byRole({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels }],
    cases: [caseOf(CASE_ID, "Harbour watch"), caseOf(EMPTY_ID, "Harbour reader")],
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

export const timelinePath = (id: string, view?: "time" | "week"): string => `/cases/timeline?case=${id}${view === undefined ? "" : `&view=${view}`}`;

export async function openTimeline(page: Page, base: string, id: string, view?: "time" | "week"): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${timelinePath(id, view)}`);
}
