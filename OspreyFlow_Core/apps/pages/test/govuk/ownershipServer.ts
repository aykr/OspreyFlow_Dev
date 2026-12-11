/**
 * The pages server started for the GOV.UK tree against the Ownership page's fixture Conduit (`ownershipConduit.ts`), for the page's
 * keyboard and scripts-off specs (slice GG4h; scenario OW17). The world is `ownershipWorld.json`'s, read by the analyst. The way in is the
 * case's own page and the way back is too, so the case's routes are answered by GR1a's fixture (`casesConduit.ts`): one front server
 * sends a trace, a KYC read and a suggestion to the one and every other path to the other, each refusing as the real routes do. The
 * signed-in person holds a level on the case and `trace_ownership`, so the case's page links to the place.
 */
import { createServer, request as httpRequest } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import { ownershipConduit, ownershipWorld } from "./ownershipConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS_LEVEL_ALONE, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

/** The frame's stops before the page's own: the reader's place, the sign-out and the account link (HM2, SI1). */
// The Ownership pages need `trace_ownership`, not investigate: their bar offers no About this case (R54 review M1).
const FRAME_TOP = [...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_LEVEL_ALONE, ...caseNavStops(null, { submitted: true })];

const WORLD = ownershipWorld();
export const CASE_ID = WORLD.case_id;

/** The find form's stops: the skip link, the layout's sign-out, the field, *Find*, the way back to the case, the way back to Home. */
export const FIND_TAB_ORDER = ["a: Skip to main content", "a: Home", ...FRAME_TOP, "input: ", "button: Find", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** A find's stops: each match's link after the form. */
export const FOUND_TAB_ORDER = ["a: Skip to main content", "a: Home", ...FRAME_TOP, "input: ", "button: Find", "a: Aegean Fiduciary Trust", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** An organisation's stops: the threshold's field and *Trace again*, then the way to find another and the ways back. */
export const ENTITY_TAB_ORDER = ["a: Skip to main content", "a: Home", ...FRAME_TOP, "input: ", "button: Trace again", "a: Find another entity", "a: Back to the case", "a: Back to Home", ...FOOTER_TAB_STOPS];

export async function withOwnership(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const owners = await ownershipConduit({ world: ownershipWorld(), tokens: { [token]: "analyst" } });
  const cases = await casesConduit(byRole({
    readers: [{ token, unit: WORLD.unit, rights: ["investigate", "trace_ownership"], levels: { [CASE_ID]: "viewer" } }],
    cases: [{ id: CASE_ID, name: "Harbour watch", created_at: "2026-08-01T09:00:00Z", created_by: "acct-analyst", owning_unit: WORLD.unit, domains: [], datasets: [], brief: { priority: "", requirements: [] } }],
  }));
  // One front: the place's own reads to its fixture, every other path to the cases fixture.
  const front: Server = createServer((req, res) => {
    const ours = /^\/v1\/investigations\/[^/]+\/(?:ownership|kyc)\/|^\/v1\/investigations\/[^/]+\/suggest$/.test((req.url ?? "").split("?")[0] ?? "");
    const target = new URL(ours ? owners.url : cases.url);
    const upstream = httpRequest({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    // The graph's module asks its own reads (`/v1/me/rights`, `/v1/ontology`) after the page is drawn; a test that ends while one is in
    // flight closes the fixtures under it, and the broken socket is an `error` with no listener, which Node throws as the test's own
    // failure (OK3's `read ECONNRESET`, reds at `15b05a145`, the same three times alone). The front drops the answer instead.
    upstream.on("error", () => res.destroy());
    res.on("error", () => upstream.destroy());
    req.on("error", () => upstream.destroy());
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
    await owners.stop();
    await cases.stop();
  }
}

export async function openCasePage(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}/cases?case=${CASE_ID}`);
}
