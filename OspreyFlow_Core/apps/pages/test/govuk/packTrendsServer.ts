/**
 * What the GOV.UK tree's Playwright cases for trends shown together share (slice GR4a; scenario TS11 and TS12): the pages service
 * started in the case for the `govuk` tree, against the fixture Conduit that answers and refuses as the real pack routes do
 * (`packsConduit.ts`), with a pack of two trends and a note, of which the person may read one trend and the note. Synthetic throughout.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { reportTabStops } from "../support/placeTree.js";
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { RECORD_ASSESSMENT, figures, packItem, packsConduit } from "./packsConduit.js";
import { goldenConduit } from "../support/goldenConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

export const CASE = "case-estuary";
export const PACK = "pack-estuary";
export const ADDRESS = `/packs/trends?case=${CASE}&pack=${PACK}`;

/** The stops of the page, in its own order: the skip link, the layout's sign-out and the way back. A chart and a table add none. */
// 0.7.5 batch 4: the Reports places (Figures alone: this Conduit answers no rights read) and the way back to the pack. Batch 9: the places
// are Rules and alerts' tree, Packs current, its Reports leaves Figures alone.
export const TRENDS_TAB_ORDER = ["a: Skip to main content", "a: Home", "input: ", "button: Search", "a: Your account", "button: Sign out", ...reportTabStops(CASE, "packs", []), "a: Back to the pack", "a: Back to Home", ...FOOTER_TAB_STOPS];

export async function withTrends(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await packsConduit({
    readers: [{ token, rights: [RECORD_ASSESSMENT], cases: { [CASE]: "viewer" } }],
    cases: [CASE],
    packs: [
      {
        id: PACK,
        case_id: CASE,
        title: "Estuary movements",
        created_by: "someone-synthetic",
        created_at: "2026-11-01T09:00:00Z",
        updated_at: "2026-11-02T12:00:00Z",
        items: [
          { item: packItem({ id: "k-harbour", kind: "trend", trend: figures({ title: "Harbour meetings", points: [{ period_start: "2026-10-05T00:00:00Z", value: 3 }] }) }) },
          { item: packItem({ id: "k-ferry", kind: "trend", trend: figures({ title: "Ferry crossings", points: [] }) }), hiddenFrom: [token] },
          { item: packItem({ id: "k-note", kind: "note", note: "A note that is not a trend." }) },
        ],
      },
    ],
  });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-trends", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openTrends(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ADDRESS}`);
}

// ------------------------------------------------------------------------------------------------ arranging (slice GR4b; TS28, TS29)

/** The pack of three trends and two notes the official editor moves, over the pack routes' goldens (`pack-routes`, world `order`). */
export const ORDER_ADDRESS = `/packs/trends?case=${CASE}&pack=pack-order`;

/** The order pack's stops: the skip link, the sign-out, each trend's moves in the page's order (the first with no move up and the last
 * with no move down), and the way back. */
export const ORDER_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  // The frame (FRM1): the reader's places (HM2) and the account link (SI1); the footer last. This reader holds the gate.
  "a: Analyse networks",
  "a: Rules and alerts",
  "input: ", "button: Search",
  "a: Your account", "button: Sign out",
  // 0.7.5 batch 4: the Reports places this reader's rights hold (Packs, the place the page is under, said and not linked), then the moves
  // and the way back to the pack. Batch 9: the places are Rules and alerts' tree, every Reports leaf for this reader.
  ...reportTabStops(CASE, "packs", ["trends", "published", "feeds", "dashboards"]),
  "button: Move 'Harbour meetings' down",
  "button: Move 'Ferry crossings' up",
  "button: Move 'Ferry crossings' down",
  "button: Move 'Toll payments' up",
  "a: Back to the pack",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

/** The pages service for the GOV.UK tree over the golden Conduit, signed in as the official editor of the order world. A request no
 * golden answers fails the case. */
export async function withOrderTrends(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  await withPackGoldens(assets, "official-editor", run);
}

/** The pages service for the GOV.UK tree over the pack routes' goldens, signed in as one golden reader (the Packs page's cases, slice
 * GR5a1, share it). A request no golden answers fails the case. */
export async function withPackGoldens(assets: Assets, reader: string, run: (base: string) => Promise<void>): Promise<void> {
  const readers = ["official-editor", "secret-editor", "official-viewer", "reports-reader", "outsider", "no-right"] as const;
  const conduit = await goldenConduit("pack-routes", Object.fromEntries(readers.map((r) => [r, bearer()])));
  const token = conduit.tokens[reader] as string;
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
    },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-order", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
    const missed = conduit.misses.map((m) => `${m.method} ${m.path} ${m.body}`);
    if (missed.length > 0) throw new Error(`asked of the golden Conduit and answered by no golden: ${missed.join("; ")}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openOrderTrends(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${ORDER_ADDRESS}`);
}
