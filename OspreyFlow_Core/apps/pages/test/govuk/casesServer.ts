/**
 * The pages server started for the GOV.UK tree against the cases page's fixture Conduit (`casesConduit.ts`), for the cases page's
 * keyboard and scripts-off specs (slice GR1a; scenario CS12 and CS13). Two synthetic cases of one unit, one of them with a brief; the
 * signed-in person holds a level on both and the right to investigate. The case with a brief has two saved views (slice GR1d; scenario
 * CS31): the person's own, private, and another's, shared; the other case has none.
 */
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { casesConduit } from "./casesConduit.js";
import type { Case, View } from "./casesConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

const UNIT = "keyboard-unit";
export const KEYBOARD_CASES: Case[] = [
  {
    id: "k-harbour",
    name: "Harbour watch",
    created_at: "2026-10-02T09:05:00Z",
    created_by: "acct-k",
    owning_unit: UNIT,
    domains: ["fibo"],
    datasets: [{ id: "ds-k", name: "Quay ledger" }],
    brief: {
      priority: "Who moves the cargo at night?",
      requirements: [{ id: "r-k", text: "Which vessels berth after dark?", status: "open", answered_at: null, attachments: [{ kind: "trend", id: "t-k", title: "Berths" }] }],
    },
  },
  { id: "k-ferry", name: "Ferry routes", created_at: "2026-11-20T16:00:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
];

/** The saved views of the keyboard's case: the person's own, private, and another's, shared (slice GR1d). */
export const KEYBOARD_VIEWS: View[] = [
  { id: "kv-night", case_id: "k-harbour", name: "Night berths", created_by: "acct-reader", created_at: "2026-10-01T08:00:00Z", shared: false, items: [{ label: "Quay crane 4" }] },
  { id: "kv-shared", case_id: "k-harbour", name: "Shared manifests", created_by: "acct-other", created_at: "2026-10-03T08:00:00Z", shared: true, items: [{ label: "Pier office" }, { label: "Crate 1" }] },
];

/** The stops of the list, in the page's own order: the skip link, the layout's sign-out, each case's link, the way back. */
export const LIST_TAB_ORDER = ["a: Skip to main content", "button: Sign out", "a: Harbour watch", "a: Ferry routes", "a: Back to Home"];
/** The stops of a case's page with no saved view: the skip link, the sign-out, the boards link and the save form (slice GR1d), the way back
 * to the cases, the way back to Home. Each field is named by its id, as two of them share a label ("Day"). */
const FORM_STOPS = ["input#view-name: Name", "input#from-day: Day", "input#from-month: Month", "input#from-year: Year", "input#to-day: Day", "input#to-month: Month", "input#to-year: Year", "button: Save the view"];
export const CASE_TAB_ORDER = ["a: Skip to main content", "button: Sign out", "a: See this case's drawing boards", ...FORM_STOPS, "a: Back to your cases", "a: Back to Home"];
/** The stops of the keyboard's case with its two views: each view's link, then share and delete on the person's own, then the rest. */
export const VIEWS_TAB_ORDER = [
  "a: Skip to main content",
  "button: Sign out",
  "a: Night berths",
  "button: Share with the case: Night berths",
  "a: Delete Night berths",
  "a: Shared manifests",
  "a: See this case's drawing boards",
  ...FORM_STOPS,
  "a: Back to your cases",
  "a: Back to Home",
];
/** The stops of the page that asks before a delete: its one button, and the way back to the case. */
export const ASKING_TAB_ORDER = ["a: Skip to main content", "button: Sign out", "button: Delete the view", "a: No, go back to the case"];

/** What has the focus: a field by its id and its label, anything else by its text (a hidden part of a name says it in full). */
async function focusedStop(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "(page)";
    const tag = el.tagName.toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const label = (el as HTMLInputElement).labels?.[0]?.textContent ?? "";
      return `${tag}#${el.id}: ${label.replace(/\s+/g, " ").trim()}`;
    }
    const text = el.getAttribute("aria-label") ?? el.textContent ?? "";
    return `${tag}: ${text.replace(/\s+/g, " ").replace(/ ([:,.])/g, "$1").trim()}`;
  });
}

/** Tab through a case's page once, and say what each stop was, until focus leaves the page's last stop. */
export async function caseTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedStop(page);
    if (name === "(page)" || seen.includes(name)) break;
    seen.push(name);
  }
  return seen;
}

export async function withCases(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await casesConduit({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { "k-harbour": "author", "k-ferry": "viewer" }, hidden: ["k-ferry"], account: "acct-reader" }],
    cases: KEYBOARD_CASES,
    views: KEYBOARD_VIEWS,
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
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
    await conduit.stop();
  }
}

export async function openCases(page: Page, base: string, path = "/cases"): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}
