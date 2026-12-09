/**
 * The demo walkthrough and How this works by keyboard alone (`CLAUDE.md` rule 13; landing R's review), for the keyboard spec and the
 * scripts-off one, against GR1a's keyboard world (`casesServer.ts`) on a demo install (`OSPREY_PAGES_DEMO_WALKTHROUGH=1`). The reader
 * holds `investigate`, so the case's graph draws the panel with its steps. Each stop is reached by Tab and activated by Enter: no
 * `page.mouse`, no `.click()`, no `.focus()`.
 *
 * - The panel: Tab to the graph screen's first step, Enter opens it; back on the graph, Tab to *Hide the walkthrough*, Enter hides it
 *   and returns to the graph, which draws no panel now.
 * - How this works: Tab to the contents' *How data reaches a dataset*, Enter moves to that section (its own address, `#data`), and the
 *   next Tab reaches nothing before it: the in-page anchors are ordinary links to a heading on the same page.
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { KEYBOARD_CASES, KEYBOARD_DATASETS, KEYBOARD_VIEWS } from "./casesServer.js";
import { byRole, casesConduit } from "./casesConduit.js";
import type { Assets } from "./helpServer.js";
import { WALKTHROUGH, WALKTHROUGH_WORDS } from "../../server/walkthrough.js";

const CASE = "k-harbour";
const UNIT = "keyboard-unit";

/** The focused element, as the GOV.UK walks name it. */
const focusedStop = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return "(page)";
    return `${active.tagName.toLowerCase()}: ${(active.getAttribute("aria-label") ?? active.textContent ?? "").replace(/\s+/g, " ").trim()}`;
  });

async function tabTo(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press("Tab");
    if ((await focusedStop(page)) === name) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

/** The keyboard world on a demo install. */
async function withDemo(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await casesConduit(byRole({
    readers: [{ token, unit: UNIT, rights: ["investigate"], levels: { "k-harbour": "author", "k-ferry": "viewer" }, hidden: ["k-ferry"], account: "acct-reader" }],
    cases: KEYBOARD_CASES,
    datasets: KEYBOARD_DATASETS,
    views: KEYBOARD_VIEWS,
    people: [],
  }));
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: conduit.url,
      OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test",
      OSPREY_PAGES_DEMO_WALKTHROUGH: "1",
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

const GRAPH = WALKTHROUGH.find((s) => s.path === "/cases/graph");

export async function walkWalkthrough(page: Page, assets: Assets): Promise<void> {
  const first = GRAPH?.steps[0];
  if (!first) throw new Error("the graph screen has no step");
  await withDemo(assets, async (base) => {
    await page.goto(`${base}/session/sign-in`);
    await page.goto(`${base}/cases/graph?case=${CASE}`);
    await expect(page.getByRole("heading", { level: 2, name: WALKTHROUGH_WORDS.heading })).toBeVisible();
    // A step, by Tab and Enter: it opens its page.
    await tabTo(page, `a: ${first.text}`);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}${first.href.replace("{case}", CASE)}`);
    // Hide, by Tab and Enter: back on the graph, with no panel for the rest of the session.
    await page.goto(`${base}/cases/graph?case=${CASE}`);
    await tabTo(page, `button: ${WALKTHROUGH_WORDS.hide}`);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/cases/graph?case=${CASE}`);
    await expect(page.getByRole("heading", { level: 2, name: WALKTHROUGH_WORDS.heading })).toHaveCount(0);
  });
}

export async function walkExplainers(page: Page, assets: Assets): Promise<void> {
  await withDemo(assets, async (base) => {
    await page.goto(`${base}/session/sign-in`);
    await page.goto(`${base}/how-this-works`);
    await tabTo(page, "a: How data reaches a dataset");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${base}/how-this-works#data`);
    await expect(page.getByRole("heading", { level: 2, name: "How data reaches a dataset" })).toBeInViewport();
    // The next Tab starts from the section: it reaches nothing before the section's heading (the review's S3).
    await page.keyboard.press("Tab");
    const after = await page.evaluate(() => {
      const heading = document.getElementById("data-heading");
      const active = document.activeElement;
      if (!heading || !active || active === document.body) return false;
      return Boolean(heading.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(after).toBe(true);
  });
}
