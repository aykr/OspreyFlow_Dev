// The Dashboards page's keyboard and scripts-off specs' one server (0.7.5 batch 4): the real page service started for the GOV.UK tree
// over the kit's recorded Conduit (`../kit/page.ts`), answering from `test/recorded/reports-dashboards-two.json` and Home's recording
// (the way back), and the tab orders the two specs walk. The dashboards' own address is never reached: each spec answers it in the
// browser with a stand-in page (`STAND_IN`), so no request leaves the machine.
import { withHomeReads } from "../support/homeReads.js";
import { FOOTER_TAB_STOPS } from "../support/footerStops.js";
import { reportTabStops } from "../support/placeTree.js";
import { generateSecret } from "../support/secret.js";
import { recordedConduit, recording } from "../kit/page.js";
import type { Recording } from "../kit/page.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import type { Assets } from "./helpServer.js";

export const DASHBOARDS_CASE = "c-harbour";
export const DASHBOARDS_ORIGIN = "https://dashboards.example.test";
export const DASHBOARD_ID = "0b6c1f2e-5d3a-4c8e-9f10-2a3b4c5d6e7f";
/** The recording's pass: shaped as the route's are (a JWT, which the SDK reads for its lapse), signed by nothing. */
export const PASS = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJ0eXBlIjoiZ3Vlc3QiLCJleHAiOjE3OTUwMDAwMDAsIm5vdGUiOiJzeW50aGV0aWMtcGFzcy1uZXZlci1pbi10aGUtcGFnZSJ9.synthetic";

/** The frame's stops, before the page's own: the skip link, the reader's place (HM2), sign-out and the account link (SI1). */
// The frame (FRAME_SKETCH_v3): the Generic header's home link, the place, the account, then the context bar's Search (no case page).
const FRAME_STOPS = ["a: Skip to main content", "a: Home", "a: Analyse networks", "a: Search", "input: ", "button: Search", "a: Your account", "button: Sign out", "a: Analyse networks", "a: AI Ask AI about this case"];
/** the case's Reports tab row (owner, 5 December 2026, 14:55: Reports is the case's, not Rules and alerts'): Dashboards current, the tabs the reader holds the rights of (Reports, the canvas list, for investigate: FC12; Figures; Published). */
const TREE_STOPS = reportTabStops(DASHBOARDS_CASE, "dashboards", ["canvas", "published"]);
/** The list from a case: the tree, each dashboard, the way back. */
export const LIST_TAB_ORDER = [...FRAME_STOPS, ...TREE_STOPS, "a: Harbour weekly figures", "a: Compliance board", "a: Back to Home", ...FOOTER_TAB_STOPS];
/** One dashboard chosen, scripts off: the tree, the figures drawn without a script, the other dashboard, the list, the way back. */
export const CHOSEN_TAB_ORDER = [...FRAME_STOPS, ...TREE_STOPS, "a: See this case's figures, drawn without a script", "a: Compliance board", "a: See all your dashboards", "a: Back to Home", ...FOOTER_TAB_STOPS];

/**
 * A stand-in for the dashboards' embedded page: it takes the port the SDK sends on load, and writes each message the SDK sends over it
 * into its own body (the pass among them), where the spec reads it. It draws nothing else.
 */
export const STAND_IN = `<!doctype html><html lang="en"><head><title>Stand-in dashboard</title></head><body><p id="said"></p><script>
window.addEventListener("message", function (event) {
  var port = event.ports && event.ports[0];
  if (!port) return;
  port.onmessage = function (m) { document.getElementById("said").textContent += JSON.stringify(m.data) + "\\n"; };
  port.start();
});
</script></body></html>`;

function recordingForSpecs(): Recording {
  const answers = [...recording("reports-dashboards-two").answers];
  for (const answer of recording("home").answers) if (!answers.some((a) => a.request === answer.request)) answers.push(answer);
  return { about: "The Dashboards page's specs: its own recording, then Home's for the way back.", answers: withHomeReads(answers) };
}

export async function withDashboards(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
  const token = `kbd-${generateSecret(24)}`;
  const conduit = await recordedConduit(recordingForSpecs(), token);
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
    await conduit.close();
  }
  if (conduit.unrecorded.length > 0) throw new Error(`asked of the recorded Conduit and answered by no recording: ${conduit.unrecorded.join(", ")}`);
}
