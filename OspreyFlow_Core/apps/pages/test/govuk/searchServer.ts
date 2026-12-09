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
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { CRUMB_STOP, SEARCH_PAGE_BAR_STOPS, caseNavStops } from "../support/caseBar.js";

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

/** REQ-013: each date of the filter is three stops, its day, month and year, each named with the date's legend. */
const DATE_STOPS = ["From date", "To date"].flatMap((legend) => ["Day", "Month", "Year"].map((part) => `input: ${legend}: ${part}`));

/** The stops of the page before a search. */
export const FIRST_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  // The governing prototype (6 December 2026): the words are the frame's Search's, in the service navigation row, on this page too.
  "input: Search this case",
  "button: Search",
  "a: Your account",
  "button: Sign out", ...SEARCH_PAGE_BAR_STOPS.filter((stop) => stop !== CRUMB_STOP), ...caseNavStops(null, { submitted: true, investigate: false }),
  // The filters, beside the results: their own form, which keeps the words.
  ...DATE_STOPS,
  "button: Filter",
  "a: Back to this case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];
/** The stops of the first page of results for "berth": the groups are one stop (the chosen one), each dataset a stop of its own. */
export const RESULTS_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  "input: Search this case",
  "button: Search",
  "a: Your account",
  "button: Sign out", ...SEARCH_PAGE_BAR_STOPS.filter((stop) => stop !== CRUMB_STOP), ...caseNavStops(null, { submitted: true, investigate: false }),
  "input: All (23)",
  "input: Quay ledger (12)",
  "input: Gate camera log (11)",
  ...DATE_STOPS,
  "button: Filter",
  // FE5 (R97): How are these connected?, then each result's Choose box before its row's own stops.
  "button: How are these connected?",
  // Slice DS: each result of the first page links to its item's documents.
  ...Array.from({ length: 20 }, (_, i) => [`input: Choose Berth operator ${i + 1}`, `a: Documents that mention Berth operator ${i + 1}`]).flat(),
  "a: Next page",
  "a: Back to this case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

export async function withSearch(assets: Assets, run: (base: string, conduit: SearchConduit) => Promise<void>, level: "viewer" | "editor" = "viewer", added: string[] = []): Promise<void> {
  const token = bearer();
  // GG2f1b: an Editor is offered Add to the case's graph on each hit; the fixture records each node it adds.
  const conduit = await searchConduit({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { "k-harbour": level }, clearance: 1 }],
    cases: [KEYBOARD_CASE],
    added,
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
  // Room for the results page's every stop, the case bar's Ask among them (0.7.5 batch 8): forty was its count before; FE5's Choose
  // boxes and its button add twenty-one.
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 100; i += 1) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "(page)";
      const label = el instanceof HTMLInputElement ? el.labels?.[0]?.textContent : el.textContent;
      // A date's day, month and year (REQ-013) share their labels with the other date's: each is named with its group's legend too.
      const legend = el instanceof HTMLInputElement && el.type === "text" ? el.closest("fieldset")?.querySelector("legend")?.textContent : undefined;
      const said = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();
      return `${el.tagName.toLowerCase()}: ${legend ? `${said(legend)}: ` : ""}${said(label)}`;
    });
    // The element itself, not its name, says the walk has come round: the breadcrumb's place shares the navigation's name.
    const again = await page.evaluate((token) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return true;
      if (el.getAttribute("data-tab-walked") === token) return true;
      el.setAttribute("data-tab-walked", token);
      return false;
    }, walkToken);
    if (name === "(page)" || again) break;
    seen.push(name);
  }
  return seen;
}
