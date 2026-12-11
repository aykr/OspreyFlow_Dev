// N9 (R242 and R246), the live proof of the pages app's own states: drawn in a real browser with the real stylesheet, the states stand as the
// prototype's `#errors` screen draws them: a column 640 pixels wide, a paragraph's own space between one line of words and the next (the design's
// reset makes every paragraph's margin 0, so a state page that adds nothing runs its sentences together), and a button clear of the words above it.
// First found when the live captures were put beside the prototype's: the 404's two help lines and "Go to Home" touched, and Signed out's
// button sat against its sentence, in a column as wide as the page.
//
// Which test fails if it is broken (rule 12):
//  - a state page with no column (its words run as wide as the page)                                  -> EL1, EL2
//  - paragraphs with no space between them (the reset left alone)                                     -> EL1, EL2
// The Signed out and Problem pages share the column by the same class; `error-pages.test.ts` (N9h) holds that each of the four carries it.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { buildScratchAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildScratchAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function serve(run: (base: string) => Promise<void>): Promise<void> {
  const io = { log: () => undefined, error: () => undefined, exit: () => undefined };
  const running: Running | undefined = await main(
    { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "govuk", OSPREY_PAGES_CONDUIT_URL: "http://127.0.0.1:9", OSPREY_PAGES_PUBLIC_ORIGIN: "https://osprey.test" },
    io,
    {
      store: new MemorySessionStore(),
      host: "127.0.0.1",
      assets,
      identityProvider: {
        async signIn() {
          return { subject: "sub-layout", displayName: "Alex Example", accessToken: bearer(), refreshToken: "not-used", idpSessionExpiresAt: Date.now() + 3_600_000 };
        },
      },
    },
  );
  if (!running) throw new Error("the pages server did not start");
  try {
    await run(`http://127.0.0.1:${running.port}`);
  } finally {
    await running.stop();
  }
}

/** The column the state's words are in, and the space between each paragraph and the next, as drawn. */
async function measured(page: Page): Promise<{ column: number; gaps: number[] }> {
  return page.evaluate(() => {
    const column = document.querySelector("main .app-state");
    const paragraphs = [...document.querySelectorAll("main .app-state p")];
    const gaps = paragraphs.slice(1).map((p, i) => p.getBoundingClientRect().top - (paragraphs[i] as Element).getBoundingClientRect().bottom);
    return { column: column ? column.getBoundingClientRect().width : -1, gaps };
  });
}

test.describe("the service's own states, as the prototype draws them", () => {
  for (const [id, path, heading] of [["EL1", "/no-such-page", "Page not found"], ["EL2", "/sign-in-help", "Help with signing in"]] as const) {
    test(`${id}: ${heading} is a column no wider than 640 pixels with space between its paragraphs, at 1440 and 390`, async ({ page }) => {
      await serve(async (base) => {
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base + path);
          await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
          const { column, gaps } = await measured(page);
          expect(column, `${heading} at ${width}: the state's column`).toBeGreaterThan(0);
          expect(column, `${heading} at ${width}: the column's width`).toBeLessThanOrEqual(640);
          expect(gaps.length, `${heading} at ${width}: its paragraphs`).toBeGreaterThanOrEqual(2);
          for (const gap of gaps) expect(gap, `${heading} at ${width}: the space between two paragraphs`).toBeGreaterThanOrEqual(8);
        }
      });
    });
  }
});
