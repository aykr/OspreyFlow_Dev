/**
 * The pages server started for the GOV.UK tree against the query builder's fixture Conduit (`patternsConduit.ts`), for the page's keyboard
 * and scripts-off specs (slice GG4i1; scenario PQ17). The world is `patternsWorld.json`'s, read by the analyst, who holds the case at the
 * Editor level, so the add and the save are offered. The fixture refuses as the real routes do.
 */
import type { Page } from "@playwright/test";

import type { Assets } from "./helpServer.js";
import { patternsConduit, patternsWorld } from "./patternsConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { GLASS_PLACE_STOPS } from "../support/frameRead.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";
import { CASE_BAR_STOPS, NAV_SEARCH_STOPS, caseNavStops } from "../support/caseBar.js";

const WORLD = patternsWorld();
export const CASE_ID = WORLD.case_id;
export const BUILDER = `/cases/patterns?case=${CASE_ID}`;

/** The question the keyboard and scripts-off cases ask (slice GA1f): the world's own, whose proposal the real route made. */
export const ASKED = (WORLD.asks["lines"] as { question: string }).question;

/** The empty builder's stops: the skip link, the layout's sign-out, the ask's question and its button (slice GA1f: the analyst holds
 * `ask_model`, so the form is offered above the pattern; GG4i1's list gained these two), the part's type and its button, the find's words
 * and its button, each saved pattern's *Load*, the way to start again, the way back to the case and the way back to Home. The frame's
 * own stops come around them: the reader's place and the account link after the skip link (HM2, SI1), the footer's last (S3). */
export const EMPTY_TAB_ORDER = [
  // The frame's stops, as every other GOV.UK page's walk lists them since the 0.7.5 foundation (batch 2 brings this list up to date).
  "a: Skip to main content",
  // The Generic header's home link (FRAME_SKETCH_v3, layer 2).
  "a: Home",
  ...GLASS_PLACE_STOPS,
  ...NAV_SEARCH_STOPS, "a: Your account",
  "button: Sign out", ...CASE_BAR_STOPS, ...caseNavStops(null, { submitted: true }),
  "input: ",
  "button: Propose a pattern",
  // Batch 2 (0.7.5, REQ-006): three types are radios; the group is one stop, its chosen radio.
  "input: ",
  "button: Add the part",
  "input: ",
  "button: Find",
  "a: Load Common contacts",
  "a: Start again",
  "a: Back to the case",
  "a: Back to Home",
  ...FOOTER_TAB_STOPS,
];

/** Tab through the builder once and say each stop as `helpServer.ts`'s `tabOrder` says it, stopping when focus leaves the page or comes back
 * to a stop already seen. Told apart by the element, not by its words (slice GA1f): the ask's empty question and the find's empty words are
 * both "input: ", which the shared walk, stopping at a name seen before, would take for the walk coming round again. */
export async function patternTabOrder(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el.hasAttribute("data-tab-walked")) return null;
      el.setAttribute("data-tab-walked", "");
      const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
      return `${el.tagName.toLowerCase()}: ${label.replace(/\s+/g, " ").trim()}`;
    });
    if (stop === null) break;
    seen.push(stop);
  }
  return seen;
}

export async function withPatterns(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const fixture = await patternsConduit({ world: patternsWorld(), tokens: { [token]: "analyst" } });
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    {
      OSPREY_PAGES_PORT: "0",
      OSPREY_PAGES_SESSION_SECRET: generateSecret(48),
      OSPREY_PAGES_TREE: "govuk",
      OSPREY_PAGES_CONDUIT_URL: fixture.url,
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
    await fixture.stop();
  }
}

export async function openBuilder(page: Page, base: string, path: string = BUILDER): Promise<void> {
  await page.goto(`${base}/session/sign-in`);
  await page.goto(`${base}${path}`);
}
