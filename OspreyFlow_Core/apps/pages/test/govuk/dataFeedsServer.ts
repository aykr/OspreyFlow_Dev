// The Data feeds page's keyboard and scripts-off specs' one server (slice GR6b; scenario DF8): the real page service started for the
// GOV.UK tree over the golden Conduit (`../support/goldenConduit.ts`), the data feeds route's and the rights route's own answers for
// the official editor, and the tab order the two specs walk.
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { NO_GATE, treeStops } from "../support/placeTree.js";
import { generateSecret } from "../support/secret.js";
import { goldenConduit } from "../support/goldenConduit.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import type { Assets } from "./helpServer.js";

export const FEEDS_CASE = "case-wing";

// GR6a1's Published place comes before Data feeds once its page is served (the REP1 review: the two streams met).
/** The page's own stops, in its own order: the skip link, the layout's sign-out, Rules and alerts' tree (batch 9; Data feeds current, the
 * Reports leaves the reader's rights hold), the way back. */
/** With the frame's stops (FRM1): the reader's place (HM2), the account link (SI1) and the footer. */
export const FEEDS_TAB_ORDER = ["a: Skip to main content", "a: Home", "a: Analyse networks", "a: Rules and alerts", "a: Your account", "button: Sign out", "input: ", "button: Search", ...treeStops(FEEDS_CASE, "feeds", ["figures", "published", "dashboards"], NO_GATE), "a: Back to Home", ...FOOTER_TAB_STOPS];

const READERS = ["secret-editor", "official-viewer", "colleague", "no-right", "outsider", "analyst", "data-engineer"];

export async function withFeeds(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  // The Figures' routes too: DK2 follows the Figures place to its page.
  const conduit = await goldenConduit(["data-feeds", "me-rights", "report-route", "alert-queue", "report-feed"], { "official-editor": token, ...Object.fromEntries(READERS.map((r) => [r, `kbd-${generateSecret(24)}`])) });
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
          return { subject: "sub-keyboard", displayName: "Alex Example", accessToken: token, refreshToken: `r-${token}`, idpSessionExpiresAt: Date.now() + 3_600_000 };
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
  if (conduit.misses.length > 0) throw new Error(`asked of the golden Conduit and answered by no golden: ${conduit.misses.map((m) => m.path).join(", ")}`);
}
