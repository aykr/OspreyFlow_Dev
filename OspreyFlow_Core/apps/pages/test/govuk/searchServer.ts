/**
 * The pages server started for the GOV.UK tree against the search page's fixture Conduit (`searchConduit.ts`), for the search page's
 * keyboard and scripts-off specs (slice GG3a; scenario SP13 and SP14). One synthetic case with two datasets and enough results for a
 * second page; the signed-in person holds a level on it and the right to investigate.
 */
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { searchConduit } from "./searchConduit.js";
import type { Hit, SearchCase, SearchConduit } from "./searchConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";

const UNIT = "keyboard-unit";

const operator = (i: number): Hit => ({
  records: [{ id: `nd-k-${i}`, type: "Organisation", properties: { name: `Berth operator ${i}` } }],
  type: "Organisation",
  band: "name_words",
  why: "Every word of the name",
  field: "Name",
  date: "2026-04-01",
  datasets: [i % 2 === 0 ? "ds-gate" : "ds-quay"],
  clearance: 1,
  terms: ["berth"],
});

const KEYBOARD_CASE: SearchCase = {
  id: "k-harbour",
  owning_unit: UNIT,
  datasets: [
    { id: "ds-quay", name: "Quay ledger" },
    { id: "ds-gate", name: "Gate camera log" },
  ],
  hits: [
    ...Array.from({ length: 22 }, (_, i) => operator(i + 1)),
    {
      records: [{ id: "nd-k-person", type: "Person", properties: { family_name: "Berthold", given_names: "Sam" } }],
      type: "Person",
      band: "name_words",
      why: "Every word of the name",
      field: null,
      date: null,
      datasets: ["ds-quay"],
      clearance: 1,
      terms: ["berth"],
    },
  ],
};

/** The stops of the page before a search. The frame (FRM1) adds the account link after the sign-out and the footer's two links last;
 * this reader's rights open no place. */
export const FIRST_TAB_ORDER = [
  "a: Skip to main content",
  "button: Sign out",
  "a: Your account",
  "input: Words to search for",
  "input: From date",
  "input: To date",
  "button: Search",
  "a: Back to this case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];
/** The stops of the first page of results for "berth": the groups are one stop (the chosen one), each dataset a stop of its own. */
export const RESULTS_TAB_ORDER = [
  "a: Skip to main content",
  "button: Sign out",
  "a: Your account",
  "input: Words to search for",
  "input: All (23)",
  "input: Quay ledger (12)",
  "input: Gate camera log (11)",
  "input: From date",
  "input: To date",
  "button: Search",
  "a: Next page",
  "a: Back to this case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

export async function withSearch(assets: Assets, run: (base: string, conduit: SearchConduit) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await searchConduit({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { "k-harbour": "viewer" }, clearance: 1 }],
    cases: [KEYBOARD_CASE],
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
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`, conduit);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openSearch(page: Page, base: string, path = "/cases/search?case=k-harbour"): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}

/** The searches the fixture Conduit was asked (signing in records an event of its own, which is no search). */
export const searches = (conduit: SearchConduit): string[] => conduit.calls.map((call) => `${call.method} ${call.url}`).filter((call) => call.endsWith("/search"));

/** Tab through the whole page once, naming each stop by its label (a field) or its text, until focus leaves the last stop. */
export async function fieldTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el instanceof HTMLInputElement ? el.labels?.[0]?.textContent : el.textContent;
      return `${el.tagName.toLowerCase()}: ${(label ?? "").replace(/\s+/g, " ").trim()}`;
    });
    if (name === "(page)" || seen.includes(name)) break;
    seen.push(name);
  }
  return seen;
}
