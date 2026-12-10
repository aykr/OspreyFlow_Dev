/**
 * The pages server started for the GOV.UK tree against the cases page's fixture Conduit (`casesConduit.ts`), for the cases page's
 * keyboard and scripts-off specs (slices GR1a, GR1e, GR1b and GR1d; scenario CS12, CS13, CS25 and CS60, and for New case CS40 and
 * CS41). Two synthetic cases of one unit, one of them with a brief and a history of two steps (one a brief edit); the signed-in person
 * holds a level on both and the right to investigate. The case with a brief has two saved views: the person's own, private, and
 * another's, shared; the other case has none. For New case a creator holds the right to make a case too, and the unit has two datasets.
 */
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Case, CasesConduitOptions, UnitDataset, View } from "./casesConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { partTexts } from "../support/caseParts.js";
import { CASE_BAR_STOPS_BY_ID, NAV_SEARCH_STOPS_BY_ID, caseNavStops } from "../support/caseBar.js";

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
    history: [
      { id: "hk-seed", label: "Seeded", created_at: "2026-10-02T09:10:00Z" },
      { id: "hk-brief", label: "Edited the brief", created_at: "2026-10-03T10:00:00Z" },
    ],
  },
  { id: "k-ferry", name: "Ferry routes", created_at: "2026-11-20T16:00:00Z", created_by: "acct-k", owning_unit: UNIT, domains: [], datasets: [], brief: { priority: "", requirements: [] } },
];

export const KEYBOARD_DATASETS: UnitDataset[] = [
  { id: "ds-k", name: "Quay ledger", owning_unit: UNIT },
  { id: "ds-k-gate", name: "Gate camera log", owning_unit: UNIT },
];

/** The saved views of the keyboard's case: the person's own, private, and another's, shared (slice GR1d). */
export const KEYBOARD_VIEWS: View[] = [
  { id: "kv-night", case_id: "k-harbour", name: "Night berths", created_by: "acct-reader", created_at: "2026-10-01T08:00:00Z", shared: false, items: [{ label: "Quay crane 4" }] },
  { id: "kv-shared", case_id: "k-harbour", name: "Shared manifests", created_by: "acct-other", created_at: "2026-10-03T08:00:00Z", shared: true, items: [{ label: "Pier office" }, { label: "Crate 1" }] },
];

/** The stops of the list, in the page's own order: the skip link, the layout's sign-out, each case's link, the way back. */
// Each case's name opens its graph, and About this case beside it opens its page (R54).
export const LIST_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Harbour watch", "a: About this case for Harbour watch", "a: Ferry routes", "a: About this case for Ferry routes", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** The stops after the contents of a case's page: the drawing boards, timeline, Explore and Find connections links with the case's facts (slices GG4a, GG3c and GG4g), its settings (GR1f1) and its assessment (AE1),
 * the way back to the cases, the way back to Home. FC1 (C-0154 Q1 (a)) took the views' list and R146 (Q2) the save form, so no field. */
const CONTENTS_STOPS = [
  "a: Case details",
  "a: What you can do in this case",
  "a: Brief",
  "a: History",
  "a: Settings and access",
  // Every page the case has (slice C1), as the service started here serves them.
  ...partTexts("k-harbour", ALL_PAGES).map((words) => `a: ${words}`),
];
const END_STOPS = ["a: Back to your cases", "a: Back to Home", ...FOOTER_TAB_STOPS];
export const CASE_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS_BY_ID, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_BY_ID, ...caseNavStops(null, { submitted: true }), ...CONTENTS_STOPS, ...END_STOPS];
/** The stops of the keyboard's case, whose Author the reader is: its brief's page among the rest. FC1 (C-0154, Q1 (a)): its two views are
 * listed nowhere, so no view's link, share or delete. */
export const AUTHOR_CASE_TAB_ORDER = [
  "a: Skip to main content",
  "a: Home",
  ...GLASS_PLACE_STOPS,
  ...NAV_SEARCH_STOPS_BY_ID, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_BY_ID, ...caseNavStops(null, { submitted: true }),
  ...CONTENTS_STOPS,
  // The brief's page, for the case's Author (slice GR1g1): the keyboard's reader is k-harbour's.
  "a: Change the brief",
  ...END_STOPS,
];
/** The stops of a case's settings page (slice GR1f1): no control of its own, only the ways back. */
export const SETTINGS_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS_BY_ID, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_BY_ID, ...caseNavStops(null, { submitted: true }), "a: Back to the case", "a: Back to your cases", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** The stops of the list for a creator: *New case* comes before the table's links. */
export const CREATOR_LIST_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, "input: ", "button: Search", "a: Your account", "button: Sign out", "a: New case", "a: Harbour watch", "a: About this case for Harbour watch", "a: Ferry routes", "a: About this case for Ferry routes", "a: Back to Home", ...FOOTER_TAB_STOPS];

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
  // 80: a case page's stops with the case bar's (R50 B, R54) are more than 60.
  const walkToken = `walk-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedStop(page);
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

/** Tab from the top of a page just opened until `stop` has the focus (the review's S1 of 03:46: a stop reached by Tab, never `.focus()`,
 * where no other step proves its place); the stops passed before it, in `caseTabOrder`'s words. Throws when the walk never reaches it. */
export async function tabFromTop(page: Page, stop: string): Promise<string[]> {
  const passed: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    const name = await focusedStop(page);
    if (name === stop) return passed;
    passed.push(name);
  }
  throw new Error(`Tab never reached ${stop}: ${JSON.stringify(passed)}`);
}

/** The stops of a case's page before its contents, where the sentence saying a view was saved puts its link (FC1, CS47). */
export const BEFORE_CONTENTS = (order: readonly string[]): string[] => order.slice(0, order.indexOf("a: Case details"));

/** What the focused element is called: a control by its label, anything else by its text. */
export async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as (HTMLElement & { labels?: NodeListOf<HTMLLabelElement> | null }) | null;
    if (!el || el === document.body) return "(page)";
    const name = el.labels?.[0]?.textContent ?? el.textContent ?? "";
    return `${el.tagName.toLowerCase()}: ${name.replace(/\s+/g, " ").trim()}`;
  });
}

/** The rights each keyboard reader holds: the creator may make a case (GR1b), the sharer may change what a case reads (GR1f3). */
const KEYBOARD_RIGHTS = { reader: ["investigate"], creator: ["create_case", "investigate"], sharer: ["investigate", "work_cases"],
  // R223 P2: every place and Admin in the service row (Analyse networks, Load data, Rules and alerts, Admin): the fullest header.
  everywhere: ["investigate", "edit_pipelines", "read_alert_queue", "triage_alerts", "administer_system"] } as const;
/** The stops of the settings page for the case's Author holding the right to share cases (slice GR1f3): the change's checked radio
 * (a radio group is one stop), its button, and the ways back. */
export const SHARER_SETTINGS_TAB_ORDER = ["a: Skip to main content", "a: Home", ...GLASS_PLACE_STOPS, ...NAV_SEARCH_STOPS_BY_ID, "a: Your account", "button: Sign out", ...CASE_BAR_STOPS_BY_ID, ...caseNavStops(null, { submitted: true }), "a: Change name", "a: Hand over the case", "input#dataset-2: Quay ledger · ds-k", "button: Change the dataset", "a: Back to the case", "a: Back to your cases", "a: Back to Home", ...FOOTER_TAB_STOPS];

export async function withCases(
  assets: Assets,
  run: (base: string) => Promise<void>,
  who: "reader" | "creator" | "sharer" | "everywhere" = "reader",
  more: Partial<CasesConduitOptions> = {},
): Promise<void> {
  const token = bearer();
  const conduit = await casesConduit(byRole({
    // R90: the sharer holds work_cases, so is an Editor of the unit's other case; the others hold no role but investigate, so are given
    // read_cases (`byRole`) and are its Viewer.
    readers: [{ token, unit: UNIT, rights: [...KEYBOARD_RIGHTS[who]], levels: { "k-harbour": "author", "k-ferry": who === "sharer" ? "editor" : "viewer" }, hidden: ["k-ferry"], account: "acct-reader" }],
    cases: KEYBOARD_CASES,
    datasets: KEYBOARD_DATASETS,
    views: KEYBOARD_VIEWS,
    // Who may be the Author (R90's Hand over): one Analyst of the unit, an account id apart from the name.
    people: [{ id: "acct-alex", name: "Alex Analyst", unit: UNIT, works_cases: true, enabled: true }],
    // R201's walk alone gives the case a ranking (`most_connected`): every other walk's graph is drawn as before.
    ...more,
  }));
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
      // R223 P2: the fullest header carries the longest service name a deployment uses (the capture's), which is what wrapped it at 1024.
      ...(who === "everywhere" ? { OSPREY_PAGES_SERVICE_NAME: "Analyse crime intelligence" } : {}),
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
