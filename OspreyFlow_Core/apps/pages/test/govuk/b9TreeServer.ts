/**
 * What the GOV.UK tree's Playwright walks of Rules and alerts' tree share (0.7.5 batch 9, part T; R52): the pages service started for the
 * `govuk` tree against the recorded Conduit (`test/recorded/b9-tree-walk.json`: one case, the queue, All alert rules, Screening lists, the
 * new-rule editor and Figures). Synthetic throughout. Any request the recording does not hold fails the walk.
 */
import { generateSecret } from "../support/secret.js";
import { recordedConduit, recording } from "../kit/page.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import type { Recording } from "../kit/page.js";
import type { Assets } from "./helpServer.js";

export const TREE_CASE = "case-b4";
export const QUEUE = `/alert-queue?case=${TREE_CASE}`;

/** The walk's recording, then Home's for what the sign-in's own Home render reads (as `dashboardsServer.ts` does). */
function recordingForSpecs(): Recording {
  const answers = [...recording("b9-tree-walk").answers];
  for (const answer of recording("home").answers) if (!answers.some((a) => a.request === answer.request)) answers.push(answer);
  return { about: "Rules and alerts' tree walks: the place's pages, then Home's.", answers };
}

export async function withTree(assets: Assets, run: (base: string) => Promise<void>): Promise<void> {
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
