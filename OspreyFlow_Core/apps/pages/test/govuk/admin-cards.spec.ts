// N5 of the 0.7.5 patterns (the owner's "compare: 1", R241; compare REPORT 14, the prototype): the Admin index's cards are not bordered boxes. Each is a 4px
// top rule in the text colour, its title, and a grey strip (the band token) holding the summary. Colours are compared with the tokens, drawn by a probe,
// so a colour outside the tokens fails. Measured as the browser draws it (the pack's stylesheet joined in), at 1440, in the Admin keyboard's world.
// Which test fails if it is broken: a box border back on the card, the rule not 4px, or the summary not on the band -> AC1.
import { expect, test } from "@playwright/test";

import { buildPackedAssets, viaProxy } from "./helpServer.js";
import type { Assets } from "./helpServer.js";
import { MANAGE_PEOPLE, account, adminConduit } from "./adminPeopleConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { generateSecret } from "../support/secret.js";
import { bearer } from "../support/studioWorld.js";

let assets: Assets;
test.beforeAll(async () => {
  assets = await buildPackedAssets();
});
test.beforeEach(async ({ context }) => {
  await viaProxy(context);
});

async function withAdmin(run: (base: string) => Promise<void>): Promise<void> {
  const token = bearer();
  const conduit = await adminConduit({
    readers: [{ token, rights: [MANAGE_PEOPLE, "administer_system"] }],
    people: [account({ id: "k-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"] })],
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


test("AC1 (N5): an Admin card has a 4px top rule in the text colour and no other border, and its summary sits on the grey band", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withAdmin(async (base) => {
    await page.goto(`${base}/session/sign-in`);
    await page.goto(`${base}/admin`);
    const card = await page.evaluate(() => {
      const probe = (decl: string): string => {
        const el = document.createElement("span");
        el.style.cssText = decl;
        document.body.append(el);
        const colour = decl.startsWith("background") ? getComputedStyle(el).backgroundColor : getComputedStyle(el).color;
        el.remove();
        return colour;
      };
      const all = Array.from(document.querySelectorAll<HTMLElement>(".app-card"));
      const withLine = all.find((c) => c.querySelector(".app-card__line:not(:has(strong))")) ?? null;
      if (!withLine) return null;
      const s = getComputedStyle(withLine);
      const line = getComputedStyle(withLine.querySelector(".app-card__line") as HTMLElement);
      return {
        cards: all.length,
        top: [s.borderTopWidth, s.borderTopStyle, s.borderTopColor],
        others: [s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
        rule: probe("color: var(--text-primary)"),
        band: probe("background: var(--surface-band)"),
        lineBackground: line.backgroundColor,
      };
    });
    expect(card, "a card with a summary line").not.toBeNull();
    if (!card) return;
    expect(card.cards).toBeGreaterThan(3);
    expect(card.top).toEqual(["4px", "solid", card.rule]);
    expect(card.others).toEqual(["0px", "0px", "0px"]);
    expect(card.lineBackground).toBe(card.band);
  });
});
