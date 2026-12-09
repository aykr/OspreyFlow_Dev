/**
 * The pages server started for the GOV.UK tree against the Explore and Find connections fixture (`exploreConduit.ts`), for the two
 * pages' keyboard and scripts-off specs (slice GG4g; scenario EX18). Synthetic throughout (`exploreWorld.ts`'s cases, under the
 * keyboard's own ids). The way back to a case is followed too, so the case's own routes are answered by GR1a's fixture
 * (`casesConduit.ts`): one front server sends the Explore reads, the suggest and the connections to the one and every other path to the
 * other, each refusing as the real routes do. The signed-in person holds a level on the case and the right to investigate. Every port
 * is a free one the system gives (port 0).
 */
import { createServer, request as httpRequest } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import { exploreConduit } from "./exploreConduit.js";
import { depotCase, routeCase } from "./exploreWorld.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, CASE_BAR_STOPS_LEVEL_ALONE, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const UNIT = "north-unit";
export const CASE_ID = "k-depot";
export const ROUTE_ID = "k-route";

/** The Explore page's stops: the skip link, the sign-out, each block's next link and each type, the ways back. */
// The frame's stops as every GOV.UK walk lists them since the 0.7.5 foundation, and (batch 2, REQ-065) each of the ten most connected,
// a link that opens it in the Inspector.
export const EXPLORE_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  ...GLASS_PLACE_STOPS,
  ...NAV_SEARCH_STOPS, "a: Your account",
  "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }),
  "a: Build a query of your own in the query builder",
  "a: Ashby Packaging · Supplier · 3,201 links",
  "a: Northgate Depot · Site · 1,601 links",
  ...[2, 4, 6, 8, 10, 12, 14, 16].map((n) => `a: Order ${String(n).padStart(4, "0")} · Order · 2 links`),
  "a: Show the next 10 most connected",
  "a: Order · 3,200",
  "a: Endpoint · 2",
  "a: Site · 1",
  "a: Supplier · 1",
  "a: Show the next 10 busiest links",
  "a: Show the next 2 busiest days",
  "a: Find paths",
  "a: Back to the case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];
/** Find connections' first step: the two names and Find matches, then the ways back. */
// Find connections' form is answered on the case's level alone: its bar offers no About this case (R54 review M1).
export const CONNECTIONS_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_LEVEL_ALONE, ...caseNavStops(null, { submitted: true }), "input: From", "input: To", "button: Find matches", "a: Find paths", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

export async function withExplore(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const levels = { [CASE_ID]: "viewer" as const, [ROUTE_ID]: "viewer" as const };
  // The depot's figures for Explore, and the supplier routes for Find connections, each a case of its own.
  const explore = await exploreConduit({ readers: [{ token, unit: UNIT, rights: ["investigate"], levels, clearance: 2 }], cases: [depotCase({ id: CASE_ID }), routeCase({ id: ROUTE_ID })] });
  const cases = await casesConduit(byRole({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels }],
    cases: [CASE_ID, ROUTE_ID].map((id) => ({ id, name: id === CASE_ID ? "Depot deliveries" : "Supplier routes", created_at: "2026-10-02T09:05:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } })),
  }));
  const front: Server = createServer((req, res) => {
    const ours = /^\/v1\/investigations\/[^/]+\/(?:explore\/|suggest$|connections$)/.test((req.url ?? "").split("?")[0] ?? "");
    const target = new URL(ours ? explore.url : cases.url);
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
    await explore.stop();
    await cases.stop();
  }
}

export async function openPage(page: Page, base: string, path: "explore" | "connections"): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/cases/${path}?case=${path === "explore" ? CASE_ID : ROUTE_ID}`);
}
